// Shared by pipeline/fires.mjs (every run) and pipeline/fires-backfill.mjs (one-off history fill):
// our district map, reading FIRMS CSV, "likely industrial" site tags, and the daily history file.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url);
export const DATA = (name) => new URL(`web/public/data/${name}`, ROOT);

// ---------- districts: decode the TopoJSON once, then point-in-polygon ----------

const DISTRICTS = new URL('web/public/data/india-districts.json', ROOT);
const dist = JSON.parse(readFileSync(DISTRICTS, 'utf8'));
const topo = dist.topo;
const [sx, sy] = topo.transform.scale;
const [tx, ty] = topo.transform.translate;
const arcs = topo.arcs.map((arc) => {
  let x = 0;
  let y = 0;
  return arc.map(([dx, dy]) => {
    x += dx;
    y += dy;
    return [x * sx + tx, y * sy + ty];
  });
});
const arcPoints = (i) => (i >= 0 ? arcs[i] : arcs[~i].slice().reverse());
const ring = (ids) => ids.flatMap((i, k) => (k ? arcPoints(i).slice(1) : arcPoints(i)));

export const shapes = topo.objects.districts.geometries.map((g, i) => {
  const polys = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : [];
  const rings = polys.flatMap((p) => p.map(ring));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const [x, y] of r) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const [name, st] = dist.labels[i];
  return { i, name, st, rings, box: [x0, y0, x1, y1] };
});

export const bbox = topo.bbox.map((v, k) => (k < 2 ? Math.floor(v * 10) / 10 : Math.ceil(v * 10) / 10));

function inRings(rings, x, y) {
  let inside = false; // even-odd over all rings, so holes work
  for (const r of rings) {
    for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
      const [xa, ya] = r[a];
      const [xb, yb] = r[b];
      if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) inside = !inside;
    }
  }
  return inside;
}

export function districtOf(lon, lat) {
  for (const s of shapes) {
    const [x0, y0, x1, y1] = s.box;
    if (lon < x0 || lon > x1 || lat < y0 || lat > y1) continue;
    if (inRings(s.rings, lon, lat)) return s;
  }
  return null;
}

// ---------- reading FIRMS CSV ----------

export function parseCsv(text, mask) {
  const lines = text.trim().split(/\r?\n/);
  const head = lines.shift()?.split(',').map((h) => h.trim()) ?? [];
  if (!head.includes('latitude') || !head.includes('acq_time')) {
    // FIRMS answers errors as plain text (e.g. "Invalid MAP_KEY."); never echo the key.
    throw new Error(`not a FIRMS CSV: ${text.slice(0, 80).replaceAll(mask || '\u0000', '***')}`);
  }
  return lines.filter(Boolean).map((l) => {
    const cells = l.split(',');
    return Object.fromEntries(head.map((h, k) => [h, cells[k]?.trim() ?? '']));
  });
}

/** "2026-12-28" + "0745" (UTC) → ms */
export function acqTime(date, hhmm) {
  const t = hhmm.padStart(4, '0');
  return Date.parse(`${date}T${t.slice(0, 2)}:${t.slice(2)}:00Z`);
}

/** VIIRS gives l / n / h; MODIS gives 0–100 (%). Kept as given. */
export function confidence(v) {
  const s = v.toLowerCase();
  if (s === 'l' || s === 'low') return 'l';
  if (s === 'n' || s === 'nominal') return 'n';
  if (s === 'h' || s === 'high') return 'h';
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

// ---------- "likely industrial": detections next to a known plant, mine or field ----------
//
// Heat spots that sit on a steel, cement or chemical plant, a coal/gas/biomass power plant,
// an operating coal mine or an onshore oil & gas field are most likely industrial heat
// (furnaces, flares, burning coal seams), not fires in forests or fields. The sites come
// from Global Energy Monitor files the site already shows (CC BY 4.0; credited in those
// layers): industry.json, powerplants.json, coal.json, oil-gas.json. Only operating sites,
// and only those GEM places exactly (approximate places can be kilometres off).
// NASA's own "static thermal anomalies" mask is experimental and has no download (Dec 2026).
// Since 30 Dec 2026 also oil refineries and kilns (mostly brick kilns) mapped on OpenStreetMap
// (pipeline/data/fire-places.json, ODbL; made by web/scripts/prepare-fire-places.mjs).

const SITE_KM = { steel: 1.5, cement: 1.5, chem: 1.5, coal: 1.5, gas: 1.5, bio: 1.5, mine: 3, oilgas: 3, refinery: 3, kiln: 0.7 };
const PLACES = new URL('pipeline/data/fire-places.json', ROOT);
const places = existsSync(PLACES) ? JSON.parse(readFileSync(PLACES, 'utf8')) : { parks: [], sites: [] };

function readJson(name) {
  const f = DATA(name);
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
}

/** Operating sites as { name, kind, st, lat, lon, km }; a missing file is skipped. */
export function loadSites() {
  const out = [];
  const add = (name, kind, st, lat, lon) => {
    if (Number.isFinite(lat) && Number.isFinite(lon)) out.push({ name, kind, st: st ?? '', lat, lon, km: SITE_KM[kind] });
  };
  for (const p of readJson('industry.json')?.plants ?? [])
    if (p.status === 'operating' && p.accuracy === 'exact') add(p.name, p.sector, p.st, p.lat, p.lon);
  for (const p of readJson('powerplants.json')?.plants ?? [])
    if (p.status === 'operating' && ['coal', 'gas', 'bio'].includes(p.fuel)) add(p.name, p.fuel, p.st, p.lat, p.lon);
  for (const m of readJson('coal.json')?.mines ?? [])
    if (m.status === 'operating' && m.accuracy === 'exact') add(m.name, 'mine', m.st, m.lat, m.lon);
  for (const f of readJson('oil-gas.json')?.sites ?? [])
    if (f.status === 'operating' && f.setting !== 'offshore' && f.accuracy !== 'approximate') add(f.name, 'oilgas', '', f.lat, f.lon);
  for (const [name, kind, lat, lon] of places.sites) add(name, kind, districtOf(lon, lat)?.st ?? '', lat, lon);
  return out;
}

// ---------- parks: is a fire inside (or within 2 km of) a national park, sanctuary or tiger reserve? ----------
//
// Outlines from OpenStreetMap (pipeline/data/fire-places.json, ODbL), simplified to about 200 m.
// When several overlap (a national park inside a tiger reserve), the smallest one is named.

const NEAR_KM = 2;
// Outlines are simplified to about 200 m, so "inside" needs the point at least this far in from the edge;
// closer to the edge it counts as near.
const EDGE_KM = 0.25;
const ringArea = (r) => Math.abs(r.reduce((s, [x, y], i) => { const [x2, y2] = r[(i + 1) % r.length]; return s + x * y2 - x2 * y; }, 0)) / 2;
/** Distance in km from a point to the nearest outline edge (flat-earth, fine at a few km). */
function edgeKm(rings, lon, lat) {
  const kx = 111.2 * Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  for (const r of rings)
    for (let i = 1; i < r.length; i++) {
      const ax = (r[i - 1][0] - lon) * kx;
      const ay = (r[i - 1][1] - lat) * 111.2;
      const bx = (r[i][0] - lon) * kx;
      const by = (r[i][1] - lat) * 111.2;
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  return best;
}

/** The parks list, and a finder: (lat, lon) → { i, inside } or null. */
export function parkFinder() {
  const parks = places.parks.map(([name, kind, bb, rings]) => ({ name, kind, bb, rings, area: rings.reduce((s, r) => s + ringArea(r), 0) }));
  const pad = NEAR_KM / 100; // degrees, a little more than 2 km
  return {
    parks,
    find(lat, lon) {
      let best = null;
      for (let i = 0; i < parks.length; i++) {
        const p = parks[i];
        const [x0, y0, x1, y1] = p.bb;
        if (lon < x0 - pad || lon > x1 + pad || lat < y0 - pad || lat > y1 + pad) continue;
        const km = edgeKm(p.rings, lon, lat);
        const inside = inRings(p.rings, lon, lat) && km >= EDGE_KM;
        if (!inside && km > NEAR_KM && !inRings(p.rings, lon, lat)) continue;
        // inside beats near; then the smaller area
        if (!best || (inside && !best.inside) || (inside === best.inside && p.area < parks[best.i].area)) best = { i, inside };
      }
      return best;
    },
  };
}

/** Nearest site within its distance, or -1. A 0.1° grid keeps it fast. */
export function siteFinder(sites) {
  const grid = new Map();
  const cell = (lat, lon) => `${Math.floor(lat * 10)},${Math.floor(lon * 10)}`;
  sites.forEach((s, i) => {
    const k = cell(s.lat, s.lon);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  });
  return (lat, lon) => {
    let best = -1;
    let bestKm = Infinity;
    const cy = Math.floor(lat * 10);
    const cx = Math.floor(lon * 10);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        for (const i of grid.get(`${cy + dy},${cx + dx}`) ?? []) {
          const s = sites[i];
          const km = Math.hypot((s.lat - lat) * 111.2, (s.lon - lon) * 111.2 * Math.cos((lat * Math.PI) / 180));
          if (km <= s.km && km < bestKm) {
            best = i;
            bestKm = km;
          }
        }
    return best;
  };
}

// ---------- daily history: detections per state per day (IST) ----------
//
// web/public/data/fires-history.json (kept on the data branch, like fires.json):
//   days: { "2026-12-29": { done: true, st: { "PB": [all, industrial], ... } }, ... }
// A day is "done" once a run's 48-hour window covers all of it; later runs still rewrite
// it while it is inside the window (late detections), then it stays as it is.

const IST = 5.5 * 3600_000;
const DAY = 86400_000;
const KEEP_DAYS = 800; // two crop-burning seasons and more, so one season can be set beside the one before
export const istDay = (ms) => new Date(ms + IST).toISOString().slice(0, 10);
const dayStart = (day) => Date.parse(`${day}T00:00:00Z`) - IST;

export function readHistory() {
  return readJson('fires-history.json') ?? { days: {} };
}

// ---------- district daily counts (web/public/data/fires-districts.json) ----------
// Like fires-history.json, but per district (our map's district index) for the last 90 days, so
// state pages can show rising districts and the map's district card a 7-day chart. Same counting.

export const DIST_KEEP = 90;
export function readDistricts() {
  return readJson('fires-districts.json') ?? { days: {} };
}
export function mergeDistricts(hist, dets, from, to) {
  return mergeHistory(hist, dets, from, to, (d) => String(d.di), DIST_KEEP);
}
export function writeDistricts(hist, generatedAt, credit) {
  const used = new Set();
  for (const v of Object.values(hist.days)) for (const k of Object.keys(v.st)) used.add(Number(k));
  const out = {
    _note: 'Satellite fire detections per district per day (IST), last 90 days, from NASA FIRMS (VIIRS NOAA-20/21, MODIS Aqua). st here = district index in india-districts.json → [all, likely industrial]; names: index → [state code, district name].',
    generatedAt,
    credit,
    names: Object.fromEntries([...used].sort((a, b) => a - b).map((i) => [i, [shapes[i]?.st ?? '', shapes[i]?.name ?? '']])),
    days: hist.days,
  };
  writeFileSync(DATA('fires-districts.json'), JSON.stringify(out).replace(/("\d{4}-\d{2}-\d{2}":)/g, '\n$1') + '\n');
}

// pipeline/data/fires-history-fill.json: days the live history (on the data branch) is missing,
// filled by hand later (fires-backfill.mjs --fill), and Delhi's PM2.5 before the live job had it.
// The live job copies an entry from here only where its own history has none.
const FILL = new URL('pipeline/data/fires-history-fill.json', ROOT);
export function readFill() {
  const f = existsSync(FILL) ? JSON.parse(readFileSync(FILL, 'utf8')) : {};
  return { ...f, days: f.days ?? {}, delhiPm25: f.delhiPm25 ?? {} };
}
export function writeFill(fill, generatedAt) {
  const out = {
    _note: 'Entries for fires-history.json that the live history is missing: days NASA had no data for at the first fill (fires-backfill.mjs --fill), and Delhi PM2.5 daily means since Sep 2025 (CAMS via Open-Meteo, CC BY 4.0). The live job copies an entry only where its own history has none.',
    generatedAt,
    days: fill.days,
    delhiPm25: fill.delhiPm25,
  };
  writeFileSync(FILL, JSON.stringify(out).replace(/("\d{4}-\d{2}-\d{2}":)/g, '\n$1') + '\n');
}
export function applyFill(hist) {
  const fill = readFill();
  const oldest = Object.keys(hist.days).sort()[0] ?? '';
  let n = 0;
  for (const [d, v] of Object.entries(fill.days)) if (!hist.days[d] && d >= oldest) { hist.days[d] = v; n++; }
  hist.delhiPm25 ??= {};
  for (const [d, v] of Object.entries(fill.delhiPm25)) if (hist.delhiPm25[d] == null) { hist.delhiPm25[d] = v; n++; }
  return n;
}

/**
 * Puts counts from detections into the history. `from`..`to` is the time the detections
 * cover: days fully inside are done; the day `to` falls in is partial (unless at its end).
 * Each detection: { t, st, ind } (ind = true next to a known industrial site).
 */
export function mergeHistory(hist, dets, from, to, keyOf = (d) => d.st, keepDays = KEEP_DAYS) {
  const counts = new Map();
  for (const d of dets) {
    if (d.t < from || d.t > to) continue;
    const day = istDay(d.t);
    if (!counts.has(day)) counts.set(day, {});
    const c = counts.get(day);
    const k = keyOf(d);
    c[k] ??= [0, 0];
    c[k][0]++;
    if (d.ind) c[k][1]++;
  }
  for (let day = istDay(from); dayStart(day) <= to; day = istDay(dayStart(day) + DAY + 3600_000)) {
    const start = dayStart(day);
    if (start < from) continue; // only part of this day is covered: keep what we had
    const done = start + DAY <= to;
    const old = hist.days[day];
    if (old?.done && !done) continue;
    hist.days[day] = { done, st: counts.get(day) ?? {} };
  }
  const keep = Object.keys(hist.days).sort().slice(-keepDays);
  hist.days = Object.fromEntries(keep.map((k) => [k, hist.days[k]]));
  if (hist.delhiPm25) {
    const k2 = Object.keys(hist.delhiPm25).sort().slice(-KEEP_DAYS);
    hist.delhiPm25 = Object.fromEntries(k2.map((k) => [k, hist.delhiPm25[k]]));
  }
  return hist;
}

export function writeHistory(hist, generatedAt, credit, sample = false) {
  const out = {
    _note: 'Satellite fire detections per state per day (IST), from NASA FIRMS (VIIRS NOAA-20/21, MODIS Aqua) inside our district map. [all, next to a known industrial site]. done = the whole day was covered.',
    sample,
    generatedAt,
    credit,
    // Delhi PM2.5, daily mean (IST) in µg/m³: CAMS global model estimate for the 0.4° square over
    // central Delhi, via Open-Meteo (CC BY 4.0). A model estimate, not a measurement.
    delhiPm25Source: { name: 'Open-Meteo Air Quality API (CAMS global)', url: 'https://open-meteo.com/', licence: 'CC BY 4.0' },
    delhiPm25: hist.delhiPm25 ?? {},
    days: hist.days,
  };
  const text = JSON.stringify(out).replace(/("\d{4}-\d{2}-\d{2}":)/g, '\n$1');
  writeFileSync(DATA('fires-history.json'), text + '\n');
}

// ---------- always-hot spots (pipeline/data/fires-hot.json) ----------
//
// Our own version of NASA's experimental "static thermal anomalies" mask, which has no download.
// For every square of 0.01° (about 1.1 km) we keep the IST nights, in the last HOT_KEEP days, on
// which a satellite saw heat there at night. Crop burning happens by day and moves from field to
// field; a forest fire burns for days, not months. Heat seen at the same spot on many nights,
// spread over the months, is almost always a furnace, kiln, flare or plant missing from our
// site lists. A detection is "always hot" when its square and the 8 around it together had heat
// on at least HOT_NIGHTS nights, in at least HOT_BLOCKS of the three 30-day blocks.
// The file is not served to visitors; it lives on the data branch (seeded once from main).

const HOT_FILE = new URL('pipeline/data/fires-hot.json', ROOT);
export const HOT_KEEP = 90;
export const HOT_NIGHTS = 10;
export const HOT_BLOCKS = 3;
export const istNight = (ms) => Math.floor((ms + IST - 12 * 3600_000) / DAY); // a night belongs to the evening it starts on
const cellKey = (lat, lon) => `${Math.round(lat * 100)},${Math.round(lon * 100)}`;

export function readHot() {
  if (!existsSync(HOT_FILE)) return { cells: {} };
  try {
    return JSON.parse(readFileSync(HOT_FILE, 'utf8'));
  } catch {
    return { cells: {} };
  }
}

/** Adds night detections ({ lat, lon, t, night }) and drops nights older than HOT_KEEP before `now`. */
export function addHot(hot, dets, now) {
  const oldest = istNight(now) - HOT_KEEP + 1;
  for (const d of dets) {
    if (!d.night) continue;
    const n = istNight(d.t);
    if (n < oldest) continue;
    const k = cellKey(d.lat, d.lon);
    const list = (hot.cells[k] ??= []);
    if (!list.includes(n)) list.push(n);
  }
  for (const [k, list] of Object.entries(hot.cells)) {
    const kept = list.filter((n) => n >= oldest).sort((a, b) => a - b);
    if (kept.length) hot.cells[k] = kept;
    else delete hot.cells[k];
  }
  return hot;
}

/** (lat, lon) → nights hot in the 3×3 block if it passes the rule, else 0. */
export function hotFinder(hot, now) {
  const last = istNight(now);
  return (lat, lon) => {
    const y = Math.round(lat * 100);
    const x = Math.round(lon * 100);
    const nights = new Set();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const n of hot.cells[`${y + dy},${x + dx}`] ?? []) nights.add(n);
    if (nights.size < HOT_NIGHTS) return 0;
    const blocks = new Set([...nights].map((n) => Math.min(2, Math.floor((last - n) / 30))));
    return blocks.size >= HOT_BLOCKS ? nights.size : 0;
  };
}

export function writeHot(hot, generatedAt, firstNight) {
  const out = {
    _note: 'Always-hot spots: for each 0.01° square (key: round(lat*100),round(lon*100)), the IST nights (days since 1970-01-01, a night counted on the evening it starts) on which NASA FIRMS saw heat there at night, last 90 nights. Read only by pipeline/fires.mjs.',
    generatedAt,
    firstNight: hot.firstNight ?? firstNight,
    cells: hot.cells,
  };
  writeFileSync(HOT_FILE, JSON.stringify(out).replace(/("-?\d+,-?\d+":)/g, '\n$1') + '\n');
}
