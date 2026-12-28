// Makes the data for the map's "Railways and flights" layer.
//   in:  map-source/rail/raw/osm-rail-lines.json     (OpenStreetMap, one Overpass download: railway=rail, usage=main|branch)
//        map-source/rail/raw/osm-rail-stations.json  (OpenStreetMap, one Overpass download: railway=station|halt)
//        map-source/rail/raw/airports.csv            (OurAirports, public domain)
//        public/data/india-states.topo.json          (our India outline: only what is inside it is kept)
//        public/data/places.json                     (our city list: gives "city stations", see STATIONS below)
//   out: public/data/rail.json
// Run with:  npm run rail
// The raw downloads are big (about 80 MB) and stay out of git; see map-source/rail/SOURCE.md.
//
// FIXED PLACES ONLY: railway lines, stations and airports. No live trains, delays or flights
// (no source allows it; docs/rail-flight-sources.md). Nothing is filled in from memory.
//
// LINES: OSM ways tagged railway=rail + usage=main or branch, without a service tag (sidings,
//   yards, crossovers and spurs are left out). Grouped by kind (main / branch / freight corridor),
//   gauge and electrified, joined end to end, simplified (~300 m) and cut to India's outline.
// STATIONS (rule, not picked by hand): mainline railway stations (not metro) inside India whose
//   OSM name says Junction, Central, Terminus or Terminal, plus "city stations": a station whose
//   name is exactly the name of a capital or major city on our map (e.g. "New Delhi").
// AIRPORTS: OurAirports rows for India marked large, medium or small airport with scheduled service.

import { readFileSync, writeFileSync } from 'node:fs';
import { feature, merge } from 'topojson-client';
import { geoContains } from 'd3-geo';

const RAW = new URL('../map-source/rail/raw/', import.meta.url);
const STATES = new URL('../public/data/india-states.topo.json', import.meta.url);
const PLACES = new URL('../public/data/places.json', import.meta.url);
const OUT = new URL('../public/data/rail.json', import.meta.url);

const topo = JSON.parse(readFileSync(STATES, 'utf8'));
const india = merge(topo, topo.objects.states.geometries);
const stateFeats = feature(topo, topo.objects.states).features;
const inIndia = (lon, lat) => geoContains(india, [lon, lat]);
const stateOf = (lon, lat) => stateFeats.find((f) => geoContains(f, [lon, lat]))?.properties.code;

// ---------- lines
const linesRaw = JSON.parse(readFileSync(new URL('osm-rail-lines.json', RAW), 'utf8'));
const osmBase = linesRaw.osm3s?.timestamp_osm_base;

const gaugeOf = (g = '') => {
  if (/1676/.test(g)) return 'broad';
  if (/^1000/.test(g)) return 'metre';
  if (/^(610|762)/.test(g)) return 'narrow';
  if (/^143[45]/.test(g)) return 'standard';
  return 'unknown';
};
const kindOf = (t) => (/DFCC/i.test(t.operator ?? '') || /dedicated freight/i.test(t.name ?? '') ? 'freight' : t.usage === 'main' ? 'main' : 'branch');
const elecOf = (t) => (t.electrified && t.electrified !== 'no' && t.electrified !== 'construction' ? 'yes' : t.electrified === 'construction' ? 'building' : 'no');

const Q = 1e4; // join ends on a ~10 m grid
const key = ([lon, lat]) => `${Math.round(lon * Q)},${Math.round(lat * Q)}`;
const groups = new Map();
for (const w of linesRaw.elements) {
  const t = w.tags ?? {};
  if (w.type !== 'way' || !w.geometry || t.service) continue;
  const g = `${kindOf(t)}|${gaugeOf(t.gauge)}|${elecOf(t)}`;
  if (!groups.has(g)) groups.set(g, []);
  groups.get(g).push(w.geometry.map((p) => [p.lon, p.lat]));
}

/** Joins lines that share an end into longer lines (greedy). */
function joinLines(lines) {
  const ends = new Map();
  const addEnd = (k, i) => (ends.get(k) ?? ends.set(k, []).get(k)).push(i);
  lines.forEach((l, i) => { addEnd(key(l[0]), i); addEnd(key(l.at(-1)), i); });
  const used = new Uint8Array(lines.length);
  const takeAt = (k) => {
    const list = ends.get(k) ?? [];
    for (const i of list) if (!used[i]) { used[i] = 1; return lines[i]; }
    return null;
  };
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    let chain = lines[i].slice();
    for (const dir of ['end', 'start']) {
      for (;;) {
        const k = key(dir === 'end' ? chain.at(-1) : chain[0]);
        const next = takeAt(k);
        if (!next) break;
        const fwd = key(next[0]) === k;
        const seg = fwd ? next : next.slice().reverse();
        if (dir === 'end') chain = chain.concat(seg.slice(1));
        else chain = (fwd ? next.slice().reverse() : next).slice(0, -1).concat(chain);
      }
    }
    out.push(chain);
  }
  return out;
}

/** Douglas-Peucker in degrees (lon scaled by cos(lat)). */
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const c = Math.cos((pts[a][1] * Math.PI) / 180);
    const ax = pts[a][0] * c, ay = pts[a][1], bx = pts[b][0] * c, by = pts[b][1];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] * c - ax, py = pts[i][1] - ay;
      let d;
      if (len2 === 0) d = px * px + py * py;
      else {
        const u = Math.max(0, Math.min(1, (px * dx + py * dy) / len2));
        d = (px - u * dx) ** 2 + (py - u * dy) ** 2;
      }
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol * tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Keeps the parts of a line inside India (a line is cut where it leaves). */
function clip(pts) {
  const parts = [];
  let cur = [];
  for (const p of pts) {
    if (inIndia(p[0], p[1])) cur.push(p);
    else { if (cur.length > 1) parts.push(cur); cur = []; }
  }
  if (cur.length > 1) parts.push(cur);
  return parts;
}

const TOL = 0.003;
const r3 = (v) => Math.round(v * 1000);
let pointCount = 0;
let kmTotal = { main: 0, branch: 0, freight: 0 };
const hav = ([lo1, la1], [lo2, la2]) => {
  const R = 6371, d = Math.PI / 180;
  const a = Math.sin(((la2 - la1) * d) / 2) ** 2 + Math.cos(la1 * d) * Math.cos(la2 * d) * Math.sin(((lo2 - lo1) * d) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};
const lineGroups = [];
for (const [g, lines] of groups) {
  const [kind, gauge, elec] = g.split('|');
  const parts = joinLines(lines).flatMap((l) => clip(l)).map((l) => simplify(l, TOL));
  const enc = [];
  for (const l of parts) {
    for (let i = 1; i < l.length; i++) kmTotal[kind] += hav(l[i - 1], l[i]);
    // Delta-coded thousandths of a degree: [lon0, lat0, dlon1, dlat1, ...]
    const flat = [];
    let px = 0, py = 0;
    for (const [lon, lat] of l) {
      const x = r3(lon), y = r3(lat);
      if (flat.length && x === px && y === py) continue;
      flat.push(x - px, y - py);
      px = x; py = y;
    }
    if (flat.length >= 4) { enc.push(flat); pointCount += flat.length / 2; }
  }
  if (enc.length) lineGroups.push({ kind, gauge, elec, lines: enc });
}
const order = { freight: 0, branch: 1, main: 2 };
lineGroups.sort((a, b) => order[a.kind] - order[b.kind]);

// ---------- stations
const places = JSON.parse(readFileSync(PLACES, 'utf8'));
const cityNames = new Set(places.cities.filter((c) => c[4] <= 2).map((c) => c[0].toLowerCase()));
const stRaw = JSON.parse(readFileSync(new URL('osm-rail-stations.json', RAW), 'utf8')).elements;
const BIG = /\b(Junction|Jn\.?|Central|Terminus|Terminal|Terminals)\b/i;
const TERM = /\b(Central|Terminus|Terminal|Terminals)\b/i;
const seen = new Set();
const stations = [];
for (const s of stRaw) {
  const t = s.tags ?? {};
  const name = t['name:en'] || t.name;
  if (t.railway !== 'station' || !name || s.lat == null) continue;
  if (t.station && !['junction', 'terminal', 'primary_terminal', 'regular', 'rail', 'train'].includes(t.station)) continue; // metro, monorail, light rail
  if (/metro/i.test(`${t.network ?? ''} ${t.operator ?? ''}`)) continue;
  const city = cityNames.has(name.toLowerCase());
  if (!BIG.test(name) && !city) continue;
  // A "city station" must carry an Indian Railways station code (keeps out new high-speed or private stations).
  if (!BIG.test(name) && !(t.ref && /^[A-Z]{1,5}$/.test(t.ref))) continue;
  if (!inIndia(s.lon, s.lat)) continue;
  const dup = `${name.toLowerCase()}|${Math.round(s.lat * 20)}|${Math.round(s.lon * 20)}`;
  if (seen.has(dup)) continue;
  seen.add(dup);
  const hi = /[\u0900-\u097F]/.test(t['name:hi'] ?? '') ? t['name:hi'] : undefined; // Devanagari only
  stations.push({
    osm: `node/${s.id}`,
    name,
    ...(hi ? { hi } : {}),
    ...(t.ref && /^[A-Z]{1,5}$/.test(t.ref) ? { code: t.ref } : {}),
    kind: TERM.test(name) ? 'terminus' : city && !BIG.test(name) ? 'city' : 'junction',
    ...(t.operator ? { operator: t.operator } : {}),
    st: stateOf(s.lon, s.lat),
    lat: +s.lat.toFixed(4),
    lon: +s.lon.toFixed(4),
  });
}
stations.sort((a, b) => a.name.localeCompare(b.name));

// ---------- airports (OurAirports CSV, quoted fields)
function parseCsv(text) {
  const rows = [];
  let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { f += '"'; i++; }
      else if (ch === '"') q = false;
      else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (ch !== '\r') f += ch;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const csv = parseCsv(readFileSync(new URL('airports.csv', RAW), 'utf8'));
const head = csv[0];
const col = Object.fromEntries(head.map((h, i) => [h, i]));
const SIZE = { large_airport: 'large', medium_airport: 'medium', small_airport: 'small' };
const airports = [];
for (const r of csv.slice(1)) {
  if (r[col.iso_country] !== 'IN' || r[col.scheduled_service] !== 'yes' || !SIZE[r[col.type]]) continue;
  const lat = +r[col.latitude_deg], lon = +r[col.longitude_deg];
  if (!inIndia(lon, lat)) continue;
  airports.push({
    id: r[col.ident],
    name: r[col.name],
    size: SIZE[r[col.type]],
    ...(r[col.iata_code] ? { iata: r[col.iata_code] } : {}),
    ...(r[col.icao_code] ? { icao: r[col.icao_code] } : {}),
    ...(r[col.municipality] ? { city: r[col.municipality] } : {}),
    st: stateOf(lon, lat),
    lat: +lat.toFixed(4),
    lon: +lon.toFixed(4),
    ...(r[col.elevation_ft] ? { elevFt: +r[col.elevation_ft] } : {}),
    ...(r[col.wikipedia_link] ? { wiki: r[col.wikipedia_link] } : {}),
  });
}
const sizeOrder = { large: 0, medium: 1, small: 2 };
airports.sort((a, b) => sizeOrder[a.size] - sizeOrder[b.size] || a.name.localeCompare(b.name));

const out = {
  _note: 'Made by web/scripts/prepare-rail.mjs. FIXED places only: railway lines, stations and airports; no live trains, delays or flights. Lines: OpenStreetMap railway=rail usage=main|branch (no sidings), simplified ~300 m, cut to India; each line is delta-coded thousandths of a degree [lon0,lat0,dlon,dlat,...]. Stations: names with Junction/Central/Terminus/Terminal, or exactly a big city name. Airports: OurAirports, scheduled service.',
  sources: {
    osm: { name: 'OpenStreetMap', credit: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright', licence: 'ODbL 1.0', licenceUrl: 'https://opendatacommons.org/licenses/odbl/1-0/', dataDate: osmBase?.slice(0, 10) },
    ourairports: { name: 'OurAirports', credit: 'OurAirports', url: 'https://ourairports.com/data/', licence: 'Public domain', dataDate: '2026-12-27' },
  },
  generatedAt: new Date().toISOString(),
  lineGroups,
  stations,
  airports,
};
writeFileSync(OUT, JSON.stringify(out));
const size = Buffer.byteLength(JSON.stringify(out));
console.log(`rail.json: ${(size / 1024).toFixed(0)} KB · ${lineGroups.length} line groups, ${pointCount} points, km of track drawn (double lines counted twice) ${JSON.stringify(Object.fromEntries(Object.entries(kmTotal).map(([k, v]) => [k, Math.round(v)])))} · ${stations.length} stations (${stations.filter((s) => s.kind === 'terminus').length} termini, ${stations.filter((s) => s.kind === 'city').length} city) · ${airports.length} airports`);
