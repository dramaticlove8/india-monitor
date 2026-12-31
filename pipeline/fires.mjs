// Satellite fire hotspots over India from NASA FIRMS (Fire Information for Resource
// Management System): https://firms.modaps.eosdis.nasa.gov/api/area/
//
//   node pipeline/fires.mjs                 (needs the FIRMS_MAP_KEY environment variable)
//   node pipeline/fires.mjs --offline <dir> [--sample] [--out <file>] [--now <iso>]
//
// 1. Asks FIRMS for the last 3 days (UTC) of near-real-time detections inside India's bounding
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
import { acqTime, addHot, applyFill, bbox, mergeDistricts, readDistricts, writeDistricts, confidence, districtOf, hotFinder, istDay, istNight, loadSites, mergeHistory, parkFinder, parseCsv, readHistory, readHot, shapes, siteFinder, writeHistory, writeHot } from './fire-common.mjs';

const API = 'https://firms.modaps.eosdis.nasa.gov/api/area/csv';
const ROOT = new URL('..', import.meta.url);
const SOURCES = [
  { id: 'VIIRS_NOAA20_NRT', sat: 'NOAA-20', inst: 'VIIRS' },
  { id: 'VIIRS_NOAA21_NRT', sat: 'NOAA-21', inst: 'VIIRS' },
  { id: 'MODIS_NRT', sat: 'Aqua', inst: 'MODIS' },
];
// FIRMS counts DAY_RANGE in UTC calendar days (today and the days before), so 2 days start at
// 00:00 UTC yesterday and miss the night pass early on the IST morning. 3 days cover the whole
// of yesterday in IST (for fires-history.json); the map keeps only the last 48 hours.
const DAYS = 3;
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

// ---------- reading FIRMS ----------

async function readSource(src) {
  if (offline) {
    const file = join(offline, `${src.id}.csv`);
    if (!existsSync(file)) throw new Error(`missing ${file}`);
    return parseCsv(readFileSync(file, 'utf8'), KEY);
  }
  const url = `${API}/${encodeURIComponent(KEY)}/${src.id}/${bbox.join(',')}/${DAYS}`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  const text = await res.text();
  if (!res.ok) throw new Error(`FIRMS answered ${res.status}`);
  return parseCsv(text, KEY);
}

// ---------- run ----------

const sites = loadSites();
const siteNear = siteFinder(sites);
const usedSites = new Map(); // site index → index in the output list
const parkAt = parkFinder(); // national parks, sanctuaries, tiger reserves (OpenStreetMap)
const usedParks = new Map(); // park index → index in the output list
const points = [];
const histDets = [];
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
    if (t > now + 3600_000) continue;
    const d = districtOf(lon, lat);
    if (!d) {
      outside++;
      continue;
    }
    const site = siteNear(lat, lon);
    const night = (r.daynight ?? '').toUpperCase() === 'N';
    histDets.push({ t, st: d.st, di: d.i, ind: site >= 0, lat, lon, night }); // every detection of the fetch counts in the history
    if (now - t > KEEP_MS) {
      old++;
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
      night,
      d: d.i,
      site,
      park: parkAt.find(lat, lon),
    });
    kept++;
  }
  console.log(`${src.id}: ${rows.length} rows, ${kept} kept in India`);
}

if (failed.length === SOURCES.length) {
  console.error('No source could be read; fires.json left unchanged.');
  process.exit(1);
}

// Always-hot spots (fire-common.mjs): add this fetch's night detections to the grid, then mark
// detections at spots hot on many nights over the months as likely industrial too.
const hot = addHot(readHot(), histDets, now);
const hotAt = hotFinder(hot, now);
for (const p of points) p.hot = p.site < 0 ? hotAt(p.lat, p.lon) : 0;
for (const h of histDets) if (!h.ind && hotAt(h.lat, h.lon)) h.ind = true;
if (!offline || sample) writeHot(hot, new Date(now).toISOString().replace(/\.\d{3}Z$/, 'Z'), istNight(now));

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

function parkIndex(p) {
  if (!p) return -1;
  if (!usedParks.has(p.i)) usedParks.set(p.i, usedParks.size);
  return usedParks.get(p.i);
}
function siteIndex(i) {
  if (i < 0) return -1;
  if (!usedSites.has(i)) usedSites.set(i, usedSites.size);
  return usedSites.get(i);
}

const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
const out = {
  sample,
  generatedAt: iso(now),
  windowHours: 48,
  source: { name: 'NASA FIRMS', url: 'https://firms.modaps.eosdis.nasa.gov/map/', terms: 'https://www.earthdata.nasa.gov/data/tools/firms/faq' },
  credit:
    "NASA FIRMS. We acknowledge the use of data and/or imagery from NASA's Land, Atmosphere Near real-time Capability for Earth observations (LANCE) (https://earthdata.nasa.gov/lance), part of NASA's Earth Science Data and Information System (ESDIS).",
  // Points next to a known industrial site carry its index in `sites` (see fire-common.mjs).
  sites: [],
  // Points inside or within 2 km of a park carry its index in `parks`: [name, kind] (np national park,
  // ws wildlife sanctuary, tr tiger reserve, cr conservation reserve), from OpenStreetMap (ODbL).
  parks: [],
  parksCredit: '© OpenStreetMap contributors (ODbL)',
  satellites: SOURCES.map((s) => ({ id: s.id, satellite: s.sat, instrument: s.inst, ok: !failed.includes(s.id) })),
  total: points.length,
  truncated: points.length > shown.length,
  // Each point: [lat, lon, minutes after timeBase, satellite index, confidence (l/n/h or %), FRP MW or null, 1 = night, district index]
  timeBase: iso(base),
  // hot: nights (of the last 90) heat was seen within about 1 km, when that marks an always-hot spot; else 0
  columns: ['lat', 'lon', 'min', 'sat', 'conf', 'frp', 'night', 'district', 'site', 'park', 'inPark', 'hot'],
  points: shown.map((p) => [p.lat, p.lon, Math.round((p.t - base) / 60000), p.s, p.c, p.frp, p.night ? 1 : 0, p.d, siteIndex(p.site), parkIndex(p.park), p.park?.inside ? 1 : 0, p.hot]),
  // Each district: [state code, district name, district index, detections, highest FRP, latest detection]
  districts: [...byDistrict.entries()]
    .sort((a, b) => b[1].n - a[1].n)
    .map(([i, c]) => [shapes[i].st, shapes[i].name, i, c.n, c.frp, iso(c.last)]),
};

// Each site: [name, kind, state code]; kinds: steel, cement, chem, coal, gas, bio (power plants), mine, oilgas,
// refinery, kiln (the last two from OpenStreetMap; a kiln may have no name).
out.sites = [...usedSites.keys()].map((i) => [sites[i].name, sites[i].kind, sites[i].st]);
out.parks = [...usedParks.keys()].map((i) => [parkAt.parks[i].name, parkAt.parks[i].kind]);

// Daily counts per state (fires-history.json), from every detection fetched (3 UTC days), not only
// those written. The fetch starts at 00:00 UTC two days ago, so yesterday (IST) is always whole.
const fetchFrom = Date.parse(`${new Date(now - (DAYS - 1) * 86400_000).toISOString().slice(0, 10)}T00:00:00Z`);
const failedAll = failed.length > 0;
if (!failedAll || sample) {
  const before = readHistory();
  const filled = applyFill(before); // days and Delhi PM2.5 filled by hand that the live history lacks
  if (filled) console.log(`History: ${filled} entries copied from pipeline/data/fires-history-fill.json.`);
  if (!offline) await addDelhiPm25(before);
  const hist = mergeHistory(
    before,
    histDets,
    fetchFrom,
    now,
  );
  if (!offline || sample) writeHistory(hist, out.generatedAt, out.credit, sample);
  // The same per district, last 90 days (fires-districts.json).
  const dist = mergeDistricts(readDistricts(), histDets, fetchFrom, now);
  if (!offline || sample) writeDistricts(dist, out.generatedAt, out.credit);
  const today = hist.days[istDay(now)];
  console.log(`History: ${Object.keys(hist.days).length} days; today so far ${Object.values(today?.st ?? {}).reduce((s, c) => s + c[0], 0)} detections.`);
} else {
  console.log('History not updated: a satellite source failed, so day counts would be short.');
}

// Delhi PM2.5 (daily mean, IST) for the stubble-season chart: CAMS global model estimate for the
// square over central Delhi, from the Open-Meteo Air Quality API (free for non-profit sites,
// CC BY 4.0; terms in docs/air-quality-sources.md). One small request; whole past days only.
async function addDelhiPm25(hist) {
  try {
    const url = 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=28.6139&longitude=77.2090&hourly=pm2_5&timezone=Asia%2FKolkata&past_days=3&forecast_days=1';
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) throw new Error(`Open-Meteo answered ${res.status}`);
    const h = (await res.json()).hourly;
    const by = {};
    h.time.forEach((t, i) => (by[t.slice(0, 10)] ??= []).push(h.pm2_5[i]));
    const today = istDay(now);
    hist.delhiPm25 ??= {};
    let n = 0;
    for (const [d, v] of Object.entries(by)) {
      const ok = v.filter((x) => typeof x === 'number');
      if (d >= today || ok.length < 24) continue;
      hist.delhiPm25[d] = Math.round((ok.reduce((a, b) => a + b, 0) / ok.length) * 10) / 10;
      n++;
    }
    console.log(`Delhi PM2.5: ${n} whole days from Open-Meteo.`);
  } catch (e) {
    console.log(`Delhi PM2.5 not updated: ${e.message}`);
  }
}

// One point per line keeps the file readable and the diffs small.
const text = JSON.stringify(out, null, 1)
  .replace(/\[\n\s+([^\[\]{}]*?)\n\s+\]/g, (_, inner) => `[${inner.replace(/,\n\s+/g, ',')}]`);
writeFileSync(outFile, text + '\n');
console.log(
  `${points.length} detections in India (${shown.length} written), ${byDistrict.size} districts, ${points.filter((p) => p.site >= 0).length} next to industrial sites (${sites.length} sites known), ${points.filter((p) => p.park?.inside).length} inside parks, ${points.filter((p) => p.hot).length} at always-hot spots (${Object.keys(hot.cells).length} squares known); ${outside} outside India, ${old} older than 48 h.` +
    (failed.length ? ` Failed: ${failed.join(', ')}.` : ''),
);
