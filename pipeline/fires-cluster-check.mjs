// One-off check for the fires layer's "big fire" status-bar rule: on a few busy past days, how
// many open (not likely industrial) detections fall inside one ~11 km square (0.1°) within a day?
// Needs FIRMS_MAP_KEY in your own terminal (never written or printed). 6 requests to NASA FIRMS.
//   node pipeline/fires-cluster-check.mjs
// Prints the busiest squares per day; nothing is saved.

import { acqTime, bbox, districtOf, loadSites, parkFinder, parseCsv, siteFinder } from './fire-common.mjs';

const KEY = process.env.FIRMS_MAP_KEY?.trim();
if (!KEY) {
  console.error('FIRMS_MAP_KEY is not set in this terminal.');
  process.exit(1);
}
const mask = (s) => String(s).replaceAll(KEY, '***');
const DAYS = ['2026-04-21', '2026-03-12', '2025-11-12'];
const SOURCES = ['VIIRS_NOAA20_SP', 'VIIRS_NOAA21_SP'];
const siteNear = siteFinder(loadSites());
const { parks, find } = parkFinder();

for (const day of DAYS) {
  const cells = new Map();
  let all = 0;
  for (const src of SOURCES) {
    const url = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${encodeURIComponent(KEY)}/${src}/${bbox.join(',')}/1/${day}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'india-monitor-fires-layer/1.0 (one-off check)' } });
    const text = await res.text();
    if (!res.ok) {
      console.error(`${day} ${src}: FIRMS answered ${res.status}: ${mask(text.slice(0, 80))}`);
      continue;
    }
    for (const r of parseCsv(text, mask)) {
      const lat = Number(r.latitude);
      const lon = Number(r.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(acqTime(r.acq_date, r.acq_time))) continue;
      const d = districtOf(lon, lat);
      if (!d || siteNear(lat, lon) >= 0) continue;
      all++;
      const k = `${Math.floor(lat * 10)},${Math.floor(lon * 10)}`;
      const c = cells.get(k) ?? { n: 0, frp: 0, strong: 0, d: d.name, st: d.st, lat, lon };
      c.n++;
      const frp = Number(r.frp) || 0;
      c.frp += frp;
      if (frp >= 20) c.strong++;
      cells.set(k, c);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  const top = [...cells.values()].sort((a, b) => b.n - a.n);
  const over = (n) => top.filter((c) => c.n >= n).length;
  console.log(`\n${day}: ${all} open detections in India; squares with >=20: ${over(20)}, >=30: ${over(30)}, >=40: ${over(40)}, >=60: ${over(60)}`);
  for (const c of top.slice(0, 10)) {
    const p = find(c.lat, c.lon);
    console.log(`  ${String(c.n).padStart(3)} spots, ${String(c.strong).padStart(3)} strong (>=20 MW), FRP sum ${Math.round(c.frp)} MW  ${c.d} (${c.st})${p ? `  ${p.inside ? 'in' : 'near'} ${parks[p.i].name}` : ''}`);
  }
}
