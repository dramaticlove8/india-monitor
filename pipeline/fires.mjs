// Satellite fire hotspots over India from NASA FIRMS (Fire Information for Resource
// Management System): https://firms.modaps.eosdis.nasa.gov/api/area/
//
//   node pipeline/fires.mjs                 (needs the FIRMS_MAP_KEY environment variable)
//   node pipeline/fires.mjs --offline <dir> [--sample] [--out <file>] [--now <iso>]
//
// 1. Asks FIRMS for the last 2 days of near-real-time detections inside India's bounding
//    box, once per satellite source (3 requests; the limit is 5000 per 10 minutes).
//    FIRMS's "by country" request is not available, so step 2 does the India part.
// 2. Keeps only points inside one of our map's districts (web/public/data/india-districts.json),
//    detected in the last 48 hours. Each point gets its state and district.
// 3. Writes web/public/data/fires.json: one short row per point, plus a count per district,
//    the source, the credit NASA asks for, and the time.
//
// Terms (docs/fire-sources.md, checked 28 Dec 2026): NASA promotes full and open sharing;
// cite "NASA FIRMS"; when passing LANCE data on, use the LANCE acknowledgement. Data are
// "as is" and not meant for local or tactical decisions.
//
// The MAP_KEY is a personal key: it comes only from the environment (a GitHub Actions
// secret), is never written to a file, and is never printed.
//
// --offline <dir> reads <SOURCE>.csv files from a folder instead (e.g. VIIRS_NOAA20_NRT.csv).
// --sample marks the output as SAMPLE (for made-up test files). Without it, offline output
// is only for checking and goes to --out.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const API = 'https://firms.modaps.eosdis.nasa.gov/api/area/csv';
const ROOT = new URL('..', import.meta.url);
const DISTRICTS = new URL('web/public/data/india-districts.json', ROOT);
const SOURCES = [
  { id: 'VIIRS_NOAA20_NRT', sat: 'NOAA-20', inst: 'VIIRS' },
  { id: 'VIIRS_NOAA21_NRT', sat: 'NOAA-21', inst: 'VIIRS' },
  { id: 'MODIS_NRT', sat: 'Aqua', inst: 'MODIS' },
];
const DAYS = 2;
const KEEP_MS = 48 * 3600_000;
const MAX_POINTS = 8000; // keeps the file small in the crop-burning season; counts still cover all
const USER_AGENT = 'IndiaMonitor-fires/0.1 https://github.com/dramaticlove8/india-monitor';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const offline = opt('--offline');
const sample = args.includes('--sample');
const now = opt('--now') ? Date.parse(opt('--now')) : Date.now();
const outFile = opt('--out') ?? new URL('web/public/data/fires.json', ROOT);
if (offline && !sample && !opt('--out')) {
  console.error('Offline runs need --out <file> (or --sample for a SAMPLE file), so test data never replaces the real file.');
  process.exit(1);
}
const KEY = process.env.FIRMS_MAP_KEY?.trim();
if (!offline && !KEY) {
  console.error('FIRMS_MAP_KEY is not set. Add it as a GitHub Actions secret (or set it in your own terminal).');
  process.exit(1);
}

// ---------- districts: decode the TopoJSON once, then point-in-polygon ----------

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

const shapes = topo.objects.districts.geometries.map((g, i) => {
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

const bbox = topo.bbox.map((v, k) => (k < 2 ? Math.floor(v * 10) / 10 : Math.ceil(v * 10) / 10));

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

function districtOf(lon, lat) {
  for (const s of shapes) {
    const [x0, y0, x1, y1] = s.box;
    if (lon < x0 || lon > x1 || lat < y0 || lat > y1) continue;
    if (inRings(s.rings, lon, lat)) return s;
  }
  return null;
}

// ---------- reading FIRMS CSV ----------

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const head = lines.shift()?.split(',').map((h) => h.trim()) ?? [];
  if (!head.includes('latitude') || !head.includes('acq_time')) {
    // FIRMS answers errors as plain text (e.g. "Invalid MAP_KEY."); never echo the key.
    throw new Error(`not a FIRMS CSV: ${text.slice(0, 80).replaceAll(KEY ?? '\u0000', '***')}`);
  }
  return lines.filter(Boolean).map((l) => {
    const cells = l.split(',');
    return Object.fromEntries(head.map((h, k) => [h, cells[k]?.trim() ?? '']));
  });
}

async function readSource(src) {
  if (offline) {
    const file = join(offline, `${src.id}.csv`);
    if (!existsSync(file)) throw new Error(`missing ${file}`);
    return parseCsv(readFileSync(file, 'utf8'));
  }
  const url = `${API}/${encodeURIComponent(KEY)}/${src.id}/${bbox.join(',')}/${DAYS}`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  const text = await res.text();
  if (!res.ok) throw new Error(`FIRMS answered ${res.status}`);
  return parseCsv(text);
}

/** "2026-12-28" + "0745" (UTC) → ms */
function acqTime(date, hhmm) {
  const t = hhmm.padStart(4, '0');
  return Date.parse(`${date}T${t.slice(0, 2)}:${t.slice(2)}:00Z`);
}

/** VIIRS gives l / n / h; MODIS gives 0–100 (%). Kept as given. */
function confidence(v) {
  const s = v.toLowerCase();
  if (s === 'l' || s === 'low') return 'l';
  if (s === 'n' || s === 'nominal') return 'n';
  if (s === 'h' || s === 'high') return 'h';
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

// ---------- run ----------

const points = [];
const failed = [];
let outside = 0;
let old = 0;
for (const [si, src] of SOURCES.entries()) {
  let rows;
  try {
    rows = await readSource(src);
  } catch (e) {
    console.error(`${src.id}: ${e.message}`);
    failed.push(src.id);
    continue;
  }
  let kept = 0;
  for (const r of rows) {
    const lat = Number(r.latitude);
    const lon = Number(r.longitude);
    const t = acqTime(r.acq_date, r.acq_time);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(t)) continue;
    if (now - t > KEEP_MS || t > now + 3600_000) {
      old++;
      continue;
    }
    const d = districtOf(lon, lat);
    if (!d) {
      outside++;
      continue;
    }
    const frp = Number(r.frp);
    points.push({
      lat: Math.round(lat * 1000) / 1000, // ~100 m; a VIIRS pixel is 375 m
      lon: Math.round(lon * 1000) / 1000,
      t,
      s: si,
      c: confidence(r.confidence ?? ''),
      frp: Number.isFinite(frp) ? Math.round(frp * 10) / 10 : null,
      night: (r.daynight ?? '').toUpperCase() === 'N',
      d: d.i,
    });
    kept++;
  }
  console.log(`${src.id}: ${rows.length} rows, ${kept} kept in India`);
}

if (failed.length === SOURCES.length) {
  console.error('No source could be read; fires.json left unchanged.');
  process.exit(1);
}

// Counts per district cover every point, even when the list below is cut.
const byDistrict = new Map();
for (const p of points) {
  const c = byDistrict.get(p.d) ?? { n: 0, frp: 0, last: 0 };
  c.n++;
  if (p.frp && p.frp > c.frp) c.frp = p.frp;
  if (p.t > c.last) c.last = p.t;
  byDistrict.set(p.d, c);
}

points.sort((a, b) => b.t - a.t);
const shown = points.slice(0, MAX_POINTS);
const base = shown.length ? Math.min(...shown.map((p) => p.t)) : now;

const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
const out = {
  sample,
  generatedAt: iso(now),
  windowHours: 48,
  source: { name: 'NASA FIRMS', url: 'https://firms.modaps.eosdis.nasa.gov/map/', terms: 'https://www.earthdata.nasa.gov/data/tools/firms/faq' },
  credit:
    "NASA FIRMS. We acknowledge the use of data and/or imagery from NASA's Land, Atmosphere Near real-time Capability for Earth observations (LANCE) (https://earthdata.nasa.gov/lance), part of NASA's Earth Science Data and Information System (ESDIS).",
  satellites: SOURCES.map((s) => ({ id: s.id, satellite: s.sat, instrument: s.inst, ok: !failed.includes(s.id) })),
  total: points.length,
  truncated: points.length > shown.length,
  // Each point: [lat, lon, minutes after timeBase, satellite index, confidence (l/n/h or %), FRP MW or null, 1 = night, district index]
  timeBase: iso(base),
  columns: ['lat', 'lon', 'min', 'sat', 'conf', 'frp', 'night', 'district'],
  points: shown.map((p) => [p.lat, p.lon, Math.round((p.t - base) / 60000), p.s, p.c, p.frp, p.night ? 1 : 0, p.d]),
  // Each district: [state code, district name, district index, detections, highest FRP, latest detection]
  districts: [...byDistrict.entries()]
    .sort((a, b) => b[1].n - a[1].n)
    .map(([i, c]) => [shapes[i].st, shapes[i].name, i, c.n, c.frp, iso(c.last)]),
};

// One point per line keeps the file readable and the diffs small.
const text = JSON.stringify(out, null, 1)
  .replace(/\[\n\s+([^\[\]{}]*?)\n\s+\]/g, (_, inner) => `[${inner.replace(/,\n\s+/g, ',')}]`);
writeFileSync(outFile, text + '\n');
console.log(
  `${points.length} detections in India (${shown.length} written), ${byDistrict.size} districts; ${outside} outside India, ${old} older than 48 h.` +
    (failed.length ? ` Failed: ${failed.join(', ')}.` : ''),
);
