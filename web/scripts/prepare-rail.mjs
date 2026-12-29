// Makes the data for the map's "Railways and flights" layer.
//   in:  map-source/rail/raw/osm-rail-lines.json     (OpenStreetMap, one Overpass download: railway=rail, usage=main|branch)
//        map-source/rail/raw/osm-rail-stations.json  (OpenStreetMap, one Overpass download: railway=station|halt)
//        map-source/rail/raw/osm-rail-station-areas.json (OpenStreetMap: stations drawn as areas, with their centre)
//        map-source/rail/raw/osm-rail-construction.json  (OpenStreetMap: railway=construction lines)
//        map-source/rail/raw/osm-rail-metro.json      (OpenStreetMap: metro, light rail and monorail lines and stations)
//        map-source/rail/raw/wikidata-ir-stations.csv (Wikidata, CC0: platform counts by Indian Railways station code)
//        map-source/rail/raw/airports.csv, runways.csv (OurAirports, public domain)
//        public/data/india-states.topo.json          (our India outline: only what is inside it is kept)
//        public/data/places.json                     (our city list: gives "city stations", see STATIONS below)
//   out: public/data/rail.json, public/data/rail-metro.json (metro, fetched only when its switch is on)
// Run with:  npm run rail
// The raw downloads are big (about 80 MB) and stay out of git; see map-source/rail/SOURCE.md.
//
// FIXED PLACES ONLY: railway lines, stations and airports. No live trains, delays or flights
// (no source allows it; docs/rail-flight-sources.md). Nothing is filled in from memory.
//
// LINES: OSM ways tagged railway=rail + usage=main or branch, without a service tag (sidings,
//   yards, crossovers and spurs are left out). Grouped by kind (main / branch / freight corridor),
//   gauge and electrified, joined end to end, simplified (~300 m) and cut to India's outline.
// STATIONS (rules, not picked by hand): mainline railway stations (not metro) inside India, drawn
//   as points or areas, that pass one of these tests:
//   - any of its OSM names (name, English, alternative, international, short, official, old or
//     local name) says Junction, Central, Terminus or Terminal: so renamed stations such as
//     "Puratchi Thalaivar Dr. M. G. Ramachandran Central" (alt name Chennai Central) still count;
//   - it has 8 or more platforms (OSM `platforms`, or Wikidata's platform count for its station code);
//   - its Indian Railways grade in OSM (IR:stn_cat) is NSG-1, NSG-2 or NSG-3;
//   - "city station": its name is exactly the name of a capital or major city on our map, with a
//     station code (e.g. "New Delhi").
//   A long official name is shown on the map by a shorter name OSM gives (e.g. "Chennai Central").
// AIRPORTS: OurAirports rows for India marked large, medium or small airport with scheduled service.

import { readFileSync, writeFileSync } from 'node:fs';
import { feature, merge } from 'topojson-client';
import { geoContains } from 'd3-geo';

const RAW = new URL('../map-source/rail/raw/', import.meta.url);
const STATES = new URL('../public/data/india-states.topo.json', import.meta.url);
const PLACES = new URL('../public/data/places.json', import.meta.url);
const OUT = new URL('../public/data/rail.json', import.meta.url);
const METRO_OUT = new URL('../public/data/rail-metro.json', import.meta.url);

const topo = JSON.parse(readFileSync(STATES, 'utf8'));
const india = merge(topo, topo.objects.states.geometries);
const stateFeats = feature(topo, topo.objects.states).features;
// Inside India? Cached on a ~200 m grid (the outline test is slow and is asked for every line point).
const inCache = new Map();
const inIndia = (lon, lat) => {
  const k = `${Math.round(lon * 500)},${Math.round(lat * 500)}`;
  let v = inCache.get(k);
  if (v === undefined) inCache.set(k, (v = geoContains(india, [lon, lat])));
  return v;
};
const stateOf = (lon, lat) => stateFeats.find((f) => geoContains(f, [lon, lat]))?.properties.code;

// ---------- lines
const linesRaw = JSON.parse(readFileSync(new URL('osm-rail-lines.json', RAW), 'utf8'));
const osmBase = linesRaw.osm3s?.timestamp_osm_base;

const cleanName = (n) => n.replace(/\s+(railway|train)\s+station$/i, '').replace(/\s+station$/i, '').trim();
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

/** Joins, cuts to India, simplifies and delta-codes a set of lines; returns the coded lines and their point count. */
function encodeLines(lines, tol) {
  const enc = [];
  let n = 0;
  for (const l of joinLines(lines).flatMap((x) => clip(x)).map((x) => simplify(x, tol))) {
    const flat = [];
    let px = 0, py = 0;
    for (const [lon, lat] of l) {
      const x = r3(lon), y = r3(lat);
      if (flat.length && x === px && y === py) continue;
      flat.push(x - px, y - py);
      px = x; py = y;
    }
    if (flat.length >= 4) { enc.push(flat); n += flat.length / 2; }
  }
  return { enc, n };
}

// ---------- lines under construction (OSM railway=construction): high-speed, freight corridor, other rail, metro
const consRaw = JSON.parse(readFileSync(new URL('osm-rail-construction.json', RAW), 'utf8'));
const consKind = (t) => {
  const c = (t.construction ?? '').toLowerCase();
  const text = `${t.name ?? ''} ${t.operator ?? ''} ${t.description ?? ''}`;
  if (/proposed|abandoned|dismantled/i.test(text)) return null;
  if (['station', 'platform', 'funicular', 'tram', 'train_station'].includes(c)) return null;
  if (['subway', 'light_rail', 'monorail'].includes(c) || /metro/i.test(text)) return 'metro';
  if (t.highspeed === 'yes' || /high[\s-]?speed|MAHSR|bullet/i.test(text) || /NHSRCL/i.test(text)) return 'hsr';
  if (/DFCC|dedicated freight/i.test(text)) return 'freight';
  return 'rail';
};
const consSets = new Map(); // "kind|name" → lines
for (const w of consRaw.elements) {
  const t = w.tags ?? {};
  if (w.type !== 'way' || !w.geometry || t.service) continue;
  const kind = consKind(t);
  if (!kind) continue;
  // A name is kept only for long projects (so cards can say which line it is); short pieces join their kind.
  const name = (t.name ?? '').replace(/\s*\((u\/c|under construction)\)\s*/i, '').trim();
  const k = `${kind}|${name}`;
  (consSets.get(k) ?? consSets.set(k, []).get(k)).push(w.geometry.map((p) => [p.lon, p.lat]));
}
const construction = [];
for (const [k, lines] of consSets) {
  const [kind, name] = k.split('|');
  const { enc, n } = encodeLines(lines, TOL);
  if (!enc.length) continue;
  pointCount += n;
  construction.push({ kind, ...(name ? { name } : {}), lines: enc });
}
// Unnamed pieces of a kind go in one group.
construction.sort((a, b) => a.kind.localeCompare(b.kind) || (a.name ?? '').localeCompare(b.name ?? ''));

// ---------- metro, light rail and monorail (own file: rail-metro.json)
const metroRaw = JSON.parse(readFileSync(new URL('osm-rail-metro.json', RAW), 'utf8')).elements;
// One name per network (OSM spells some several ways, or uses the operator's name).
const NET_ALIAS = [
  [/^(delhi metro|DMRC)/i, 'Delhi Metro'], [/^(maha ?metro)$/i, 'MahaMetro'], [/NMRC|noida metro/i, 'Noida Metro'],
  [/NCRTC|RapidX|national capital region transport/i, 'RapidX (Namo Bharat)'], [/^MMRDA$|^mumbai metro/i, 'Mumbai Metro'],
  [/uttar pradesh metro|UPMRC/i, 'UP Metro (UPMRC)'], [/^MPMRCL$|madhya pradesh metro/i, 'Madhya Pradesh Metro'],
  [/sector-v to airport|^kolkata metro/i, 'Kolkata Metro'], [/^PMRDA$|^pune metro/i, 'Pune Metro'],
];
const netName = (t) => {
  const n = (t.network || t.operator || '').replace(/\s+(Red|Green|Blue|Pink|Yellow|Purple|Aqua|Orange|Violet|Magenta|Grey|Gray)\s+Line$/i, '').trim();
  return NET_ALIAS.find(([re]) => re.test(n))?.[1] ?? n;
};
const metroSets = new Map();
for (const w of metroRaw) {
  const t = w.tags ?? {};
  if (w.type !== 'way' || !w.geometry || t.service) continue;
  const net = netName(t) || 'Metro';
  (metroSets.get(net) ?? metroSets.set(net, []).get(net)).push(w.geometry.map((p) => [p.lon, p.lat]));
}
const metroLines = [];
let metroPoints = 0;
const metroCells = new Set();
for (const [net, lines] of metroSets) {
  const { enc, n } = encodeLines(lines, 0.0006);
  if (!enc.length) continue;
  metroPoints += n;
  metroLines.push({ net, lines: enc });
  for (const l of lines) for (const [lon, lat] of l) metroCells.add(`${Math.round(lon * 200)},${Math.round(lat * 200)}`);
}
const nearMetroLine = (lon, lat) => {
  const cx = Math.round(lon * 200), cy = Math.round(lat * 200);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (metroCells.has(`${cx + dx},${cy + dy}`)) return true;
  return false;
};
const metroStations = [];
const metroSeen = new Set();
for (const s of metroRaw) {
  const t = s.tags ?? {};
  if (s.type !== 'node' || t.railway !== 'station') continue;
  const name = cleanName(t['name:en'] || t.name || '');
  if (!name || t.disused || t.construction) continue;
  // Only stations on a drawn line (keeps out planned stations already on the map).
  if (!inIndia(s.lon, s.lat) || !nearMetroLine(s.lon, s.lat)) continue;
  const k = `${name.toLowerCase()}|${Math.round(s.lat * 100)}|${Math.round(s.lon * 100)}`;
  if (metroSeen.has(k)) continue;
  metroSeen.add(k);
  metroStations.push({ name, ...(netName(t) ? { net: netName(t) } : {}), lat: +s.lat.toFixed(4), lon: +s.lon.toFixed(4) });
}

// ---------- stations
const places = JSON.parse(readFileSync(PLACES, 'utf8'));
const cityNames = new Set(places.cities.filter((c) => c[4] <= 2).map((c) => c[0].toLowerCase()));
const stRaw = [
  ...JSON.parse(readFileSync(new URL('osm-rail-stations.json', RAW), 'utf8')).elements,
  ...JSON.parse(readFileSync(new URL('osm-rail-station-areas.json', RAW), 'utf8')).elements,
];
const stationsDate = JSON.parse(readFileSync(new URL('osm-rail-station-areas.json', RAW), 'utf8')).osm3s?.timestamp_osm_base;
// Wikidata (CC0): number of platforms by Indian Railways station code (P5696 → P1103).
const wdPlatforms = new Map();
for (const line of readFileSync(new URL('wikidata-ir-stations.csv', RAW), 'utf8').trim().split(/\r?\n/).slice(1)) {
  const [, code, , plat] = line.split(',');
  if (code && plat && +plat > 0) wdPlatforms.set(code, Math.round(+plat));
}
const BIG = /\b(Junction|Jn\.?|Central|Terminus|Terminal|Terminals)\b/i;
const TERM = /\b(Central|Terminus|Terminal|Terminals)\b/i;
const NAME_KEYS = ['name:en', 'name', 'int_name', 'alt_name', 'alt_name:en', 'short_name', 'official_name:en', 'official_name', 'loc_name:en', 'loc_name', 'old_name'];
const IR_CODE = /^[A-Z]{1,5}$/;
const GRADE = /^NSG-[123]$/;

// Tracks at each station: gauge and electrification of the lines within ~600 m (from the line download).
const CELL = 0.01;
const lineCells = new Map();
for (const w of linesRaw.elements) {
  const t = w.tags ?? {};
  if (w.type !== 'way' || !w.geometry) continue;
  const g = gaugeOf(t.gauge), e = elecOf(t);
  for (const p of w.geometry) {
    const k = `${Math.floor(p.lon / CELL)},${Math.floor(p.lat / CELL)}`;
    (lineCells.get(k) ?? lineCells.set(k, []).get(k)).push([p.lon, p.lat, g, e]);
  }
}
function tracksAt(lon, lat) {
  const gauges = new Set();
  let elec = false, any = false;
  const cx = Math.floor(lon / CELL), cy = Math.floor(lat / CELL);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    for (const [x, y, g, e] of lineCells.get(`${cx + dx},${cy + dy}`) ?? []) {
      if (hav([lon, lat], [x, y]) > 0.6) continue;
      any = true;
      if (g !== 'unknown') gauges.add(g);
      if (e === 'yes') elec = true;
    }
  }
  return any ? { gauges: [...gauges].sort(), elec } : null;
}

const candidates = [];
for (const s of stRaw) {
  const t = s.tags ?? {};
  const lat = s.lat ?? s.center?.lat, lon = s.lon ?? s.center?.lon;
  const osmName = t['name:en'] || t.name;
  if (!osmName || lat == null) continue;
  if (t.railway !== 'station' && !(t.public_transport === 'station' && t.train === 'yes')) continue;
  if (t.station && !['junction', 'terminal', 'primary_terminal', 'regular', 'rail', 'train'].includes(t.station)) continue; // metro, monorail, light rail
  if (/metro/i.test(`${t.network ?? ''} ${t.operator ?? ''}`)) continue;
  if (t.disused || t.abandoned || t['disused:railway'] || t['abandoned:railway']) continue;
  if (t.construction || t.proposed || /high[\s-]?speed|\bHSR\b|bullet/i.test(osmName)) continue; // not open, or the planned high-speed line
  const names = [...new Set(NAME_KEYS.flatMap((k) => (t[k] ? t[k].split(';') : [])).map((n) => n.trim()).filter(Boolean))];
  const code = IR_CODE.test(t.ref ?? '') ? t.ref : IR_CODE.test(t['railway:ref'] ?? '') ? t['railway:ref'] : undefined;
  const platforms = Math.max(+t.platforms || 0, (code && wdPlatforms.get(code)) || 0) || undefined;
  const grade = GRADE.test(t['IR:stn_cat'] ?? '') ? t['IR:stn_cat'] : undefined;
  const bigName = names.some((n) => BIG.test(n));
  const city = !!code && names.some((n) => cityNames.has(cleanName(n).toLowerCase()));
  const why = bigName ? 'name' : platforms >= 8 ? 'platforms' : grade ? 'grade' : city ? 'city' : null;
  if (!why || !inIndia(lon, lat)) continue;
  // The map shows a short name; the card also shows the full official name when it differs.
  const titleCase = (n) => (n === n.toUpperCase() ? n.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : n);
  let name = titleCase(cleanName(osmName));
  if (name.length > 26) {
    const short = [t.int_name, t.short_name, t['alt_name:en'], t.alt_name].map((n) => n?.split(';')[0].trim()).find((n) => n && n.length <= 26);
    if (short) name = cleanName(short);
  }
  const full = cleanName(t['official_name:en'] || t.official_name || osmName);
  candidates.push({
    osm: `${s.type}/${s.id}`,
    name,
    ...(full.toLowerCase() !== name.toLowerCase() ? { full } : {}),
    ...(code ? { code } : {}),
    kind: names.some((n) => TERM.test(n)) ? 'terminus' : bigName ? 'junction' : 'city',
    why,
    ...(t['IR:zone'] || t.operator ? { zone: (t['IR:zone'] || t.operator).split(/[;:]/)[0] } : {}),
    ...(t['IR:div'] ? { div: t['IR:div'] } : {}),
    ...(grade ? { grade } : {}),
    ...(platforms ? { platforms } : {}),
    ...(t.wikipedia && /^en:/.test(t.wikipedia) ? { wiki: `https://en.wikipedia.org/wiki/${encodeURIComponent(t.wikipedia.slice(3).replace(/ /g, '_'))}` } : {}),
    st: stateOf(lon, lat),
    lat: +lat.toFixed(4),
    lon: +lon.toFixed(4),
    point: s.type === 'node',
  });
}
// One entry per station: the same code (or the same name) within ~5 km is one station; a point beats an area.
candidates.sort((a, b) => Number(b.point) - Number(a.point));
const stations = [];
for (const c of candidates) {
  const same = stations.find((s) => (c.code && s.code === c.code) || s.name.toLowerCase() === c.name.toLowerCase());
  if (same && hav([same.lon, same.lat], [c.lon, c.lat]) < 5) {
    for (const k of ['full', 'zone', 'div', 'grade', 'platforms', 'wiki', 'code']) if (same[k] == null && c[k] != null) same[k] = c[k];
    continue;
  }
  stations.push(c);
}
for (const s of stations) {
  delete s.point;
  const tr = tracksAt(s.lon, s.lat);
  if (tr) { if (tr.gauges.length) s.gauges = tr.gauges; s.elec = tr.elec; }
}
stations.sort((a, b) => a.name.localeCompare(b.name));
// Stations that must be there (a check, not a list that adds them): the build stops if one is missing.
const MUST = ['NDLS', 'HWH', 'MAS', 'CSMT', 'MMCT', 'SBC', 'SC', 'SDAH', 'BSB', 'PNBE', 'ADI', 'PUNE', 'JP', 'TVC'];
const missing = MUST.filter((c) => !stations.some((s) => s.code === c));
if (missing.length) {
  console.error(`Big stations missing from rail.json: ${missing.join(', ')}. Check the station rules.`);
  process.exit(1);
}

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
// Runways (OurAirports runways.csv): count of open runways, the longest one's length and surface.
const rwCsv = parseCsv(readFileSync(new URL('runways.csv', RAW), 'utf8'));
const rc = Object.fromEntries(rwCsv[0].map((h, i) => [h, i]));
const SURF = [[/^(ASP|ASPH|BIT|BITUMEN|BLACKTOP)/i, 'asphalt'], [/^(CON|CONC|PEM)/i, 'concrete'], [/^(GRS|GRASS|TURF)/i, 'grass'], [/^(GRV|GVL|GRAVEL)/i, 'gravel'], [/^(DIRT|SAND|SOIL|CLAY)/i, 'earth']];
const runways = new Map();
for (const r of rwCsv.slice(1)) {
  if (r[rc.closed] === '1' || !r[rc.length_ft]) continue;
  const id = r[rc.airport_ident];
  const len = +r[rc.length_ft];
  const cur = runways.get(id) ?? { n: 0, len: 0, surf: '' };
  cur.n++;
  if (len > cur.len) { cur.len = len; cur.surf = SURF.find(([re]) => re.test(r[rc.surface] ?? ''))?.[1] ?? ''; }
  runways.set(id, cur);
}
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
    ...(/^https?:\/\//.test(r[col.home_link] ?? '') ? { home: r[col.home_link] } : {}),
    ...(runways.has(r[col.ident]) ? { rwy: runways.get(r[col.ident]).n, rwyM: Math.round(runways.get(r[col.ident]).len * 0.3048), ...(runways.get(r[col.ident]).surf ? { rwySurf: runways.get(r[col.ident]).surf } : {}) } : {}),
  });
}
const sizeOrder = { large: 0, medium: 1, small: 2 };
airports.sort((a, b) => sizeOrder[a.size] - sizeOrder[b.size] || a.name.localeCompare(b.name));

const out = {
  _note: 'Made by web/scripts/prepare-rail.mjs. FIXED places only: railway lines, stations and airports; no live trains, delays or flights. Lines: OpenStreetMap railway=rail usage=main|branch (no sidings), simplified ~300 m, cut to India; each line is delta-coded thousandths of a degree [lon0,lat0,dlon,dlat,...]. construction: OpenStreetMap railway=construction, same coding. Stations: any OSM name with Junction/Central/Terminus/Terminal, 8+ platforms (OSM or Wikidata), Indian Railways grade NSG-1 to 3, or exactly a big city name. Airports: OurAirports, scheduled service, with runways.',
  sources: {
    osm: { name: 'OpenStreetMap', credit: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright', licence: 'ODbL 1.0', licenceUrl: 'https://opendatacommons.org/licenses/odbl/1-0/', dataDate: osmBase?.slice(0, 10), stationsDate: stationsDate?.slice(0, 10) },
    ourairports: { name: 'OurAirports', credit: 'OurAirports', url: 'https://ourairports.com/data/', licence: 'Public domain', dataDate: '2026-12-29' },
    wikidata: { name: 'Wikidata', credit: 'Wikidata', url: 'https://www.wikidata.org/', licence: 'CC0', note: 'platform counts' },
  },
  generatedAt: new Date().toISOString(),
  lineGroups,
  construction,
  stations,
  airports,
};
writeFileSync(OUT, JSON.stringify(out));
const metro = {
  _note: 'Made by web/scripts/prepare-rail.mjs. Metro, light rail and monorail lines (OpenStreetMap railway=subway|light_rail|monorail, simplified ~60 m, cut to India, delta-coded thousandths of a degree) and their stations. Fixed map, no live trains.',
  source: { ...out.sources.osm, dataDate: JSON.parse(readFileSync(new URL('osm-rail-metro.json', RAW), 'utf8')).osm3s?.timestamp_osm_base?.slice(0, 10) },
  generatedAt: out.generatedAt,
  lines: metroLines,
  stations: metroStations.sort((a, b) => a.name.localeCompare(b.name)),
};
writeFileSync(METRO_OUT, JSON.stringify(metro));
const kb = (o) => (Buffer.byteLength(JSON.stringify(o)) / 1024).toFixed(0);
console.log(`rail.json: ${kb(out)} KB · ${lineGroups.length} line groups, ${construction.length} construction groups, ${pointCount} points · ${stations.length} stations (${stations.filter((s) => s.kind === 'terminus').length} termini, ${stations.filter((s) => s.kind === 'city').length} main city) · ${airports.length} airports (${airports.filter((a) => a.rwy).length} with runways)`);
console.log(`rail-metro.json: ${kb(metro)} KB · ${metroLines.length} networks, ${metroPoints} points, ${metroStations.length} stations`);
