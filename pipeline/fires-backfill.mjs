// One-off: fills web/public/data/fires-history.json with daily detections per state for past
// days, from NASA FIRMS, so the history charts do not have to wait months. Run by hand:
//
//   node pipeline/fires-backfill.mjs --from 2025-09-01 [--to 2026-12-27]
//
// (needs FIRMS_MAP_KEY in your own terminal; never written to a file or printed)
//
// Same satellites and the same counting as pipeline/fires.mjs: VIIRS on NOAA-20 and NOAA-21
// and MODIS on Aqua, inside our district map, tagged "next to a known industrial site" the
// same way. For each 5-day chunk it uses the standard (SP, final) data where FIRMS has it,
// else near-real-time (NRT); /api/data_availability says which. MODIS dates before Terra
// ended keep Terra too (MODIS_* holds both); only Aqua is used for the live layer, so MODIS
// rows are kept only when the satellite column says Aqua.
//
// Terms: as pipeline/fires.mjs (docs/fire-sources.md). Days already counted by the live job
// are rewritten only if this run covers them fully.

import { acqTime, districtOf, loadSites, mergeHistory, parseCsv, readHistory, siteFinder, writeHistory } from './fire-common.mjs';
import { bbox } from './fire-common.mjs';

const API = 'https://firms.modaps.eosdis.nasa.gov/api';
const USER_AGENT = 'IndiaMonitor-fires/0.1 https://github.com/dramaticlove8/india-monitor';
const CREDIT =
  "NASA FIRMS. We acknowledge the use of data and/or imagery from NASA's Land, Atmosphere Near real-time Capability for Earth observations (LANCE) (https://earthdata.nasa.gov/lance), part of NASA's Earth Science Data and Information System (ESDIS).";
const FAMILIES = [
  { name: 'VIIRS NOAA-20', sp: 'VIIRS_NOAA20_SP', nrt: 'VIIRS_NOAA20_NRT' },
  { name: 'VIIRS NOAA-21', sp: 'VIIRS_NOAA21_SP', nrt: 'VIIRS_NOAA21_NRT' },
  { name: 'MODIS Aqua', sp: 'MODIS_SP', nrt: 'MODIS_NRT', aquaOnly: true },
];

const args = process.argv.slice(2);
const opt = (n) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : undefined;
};
const DAY = 86400_000;
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const from = opt('--from');
const to = opt('--to') ?? day(Date.now() - 2 * DAY);
if (!/^\d{4}-\d{2}-\d{2}$/.test(from ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
  console.error('Usage: node pipeline/fires-backfill.mjs --from YYYY-MM-DD [--to YYYY-MM-DD]');
  process.exit(1);
}
const KEY = process.env.FIRMS_MAP_KEY?.trim();
if (!KEY) {
  console.error('FIRMS_MAP_KEY is not set in this terminal.');
  process.exit(1);
}
const mask = (s) => String(s).replaceAll(KEY, '***');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(path) {
  const res = await fetch(`${API}/${path}`, { headers: { 'User-Agent': USER_AGENT } });
  const text = await res.text();
  if (!res.ok) throw new Error(`FIRMS answered ${res.status}: ${mask(text.slice(0, 80))}`);
  return text;
}

// Which dates each source has.
const avail = new Map();
for (const line of (await get(`data_availability/csv/${encodeURIComponent(KEY)}/ALL`)).trim().split(/\r?\n/).slice(1)) {
  const [id, min, max] = line.split(',').map((s) => s.trim());
  avail.set(id, { min, max });
}
const has = (id, d0, d1) => {
  const a = avail.get(id);
  return a && a.min <= d0 && a.max >= d1;
};

const sites = loadSites();
const siteNear = siteFinder(sites);
const dets = [];
const start = Date.parse(`${from}T00:00:00Z`);
const end = Date.parse(`${to}T00:00:00Z`) + DAY;
let gaps = 0;
const skip = new Set(); // IST days a chunk could not cover: left as they were
for (let t = start; t < end; t += 5 * DAY) {
  const n = Math.min(5, Math.round((end - t) / DAY));
  const d0 = day(t);
  const d1 = day(t + (n - 1) * DAY);
  for (const f of FAMILIES) {
    const id = has(f.sp, d0, d1) ? f.sp : has(f.nrt, d0, d1) ? f.nrt : null;
    if (!id) {
      console.log(`${d0}..${d1} ${f.name}: no data at FIRMS for these dates`);
      gaps++;
      for (let k = 0; k <= n; k++) skip.add(day(t + k * DAY));
      continue;
    }
    let rows;
    try {
      rows = parseCsv(await get(`area/csv/${encodeURIComponent(KEY)}/${id}/${bbox.join(',')}/${n}/${d0}`), KEY);
    } catch (e) {
      console.log(`${d0}..${d1} ${id}: ${mask(e.message)}`);
      gaps++;
      for (let k = 0; k <= n; k++) skip.add(day(t + k * DAY));
      continue;
    }
    let kept = 0;
    for (const r of rows) {
      if (f.aquaOnly && r.satellite && !/^a/i.test(r.satellite)) continue; // Terra: not in the live layer
      const lat = Number(r.latitude);
      const lon = Number(r.longitude);
      const at = acqTime(r.acq_date, r.acq_time);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(at)) continue;
      const dist = districtOf(lon, lat);
      if (!dist) continue;
      dets.push({ t: at, st: dist.st, ind: siteNear(lat, lon) >= 0 });
      kept++;
    }
    console.log(`${d0}..${d1} ${id}: ${rows.length} rows, ${kept} in India`);
    await sleep(1500); // gentle on FIRMS (limit: 5000 transactions per 10 minutes)
  }
}

if (gaps) console.log(`${gaps} chunk(s) missing: those days will be counted short or empty.`);
const before = readHistory();
const kept = Object.fromEntries([...skip].map((d) => [d, before.days[d]]));
const hist = mergeHistory(before, dets, start, end);
for (const [d, v] of Object.entries(kept)) {
  if (v) hist.days[d] = v;
  else delete hist.days[d];
}
writeHistory(hist, new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), CREDIT);
console.log(`fires-history.json: ${Object.keys(hist.days).length} days (${dets.length} detections added from ${from} to ${to}).`);
