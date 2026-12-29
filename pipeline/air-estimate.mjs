// Estimated air quality for every district (model, not measurement) → web/public/data/air-estimate.json
//
//   node pipeline/air-estimate.mjs                     ask Open-Meteo for every district and write the file
//   node pipeline/air-estimate.mjs --offline <file> [--out <file>] [--now <ISO time>]
//                                                      test on Open-Meteo answers already on disk
//                                                      (a JSON array of answers, as --save writes it)
//   node pipeline/air-estimate.mjs --save <file>       also save the raw answers, for offline tests
//
// Sources (terms read on their own pages, 29 Dec 2026; notes in docs/air-quality-sources.md):
//   - Open-Meteo Air Quality API (https://open-meteo.com/en/docs/air-quality-api). Free for
//     non-commercial use (no ads, no subscriptions), fewer than 10,000 calls a day, 5,000 an
//     hour and 600 a minute, no key. Data under CC BY 4.0: credit Open-Meteo.com with a link
//     next to the data.
//   - Behind it for India: the CAMS global atmospheric composition forecasts (0.4°, about 45 km,
//     new forecasts twice a day), Copernicus Atmosphere Monitoring Service. Released under
//     CC-BY; CAMS asks for the attribution "Generated using Copernicus Atmosphere Monitoring
//     Service information [year]. Neither the European Commission nor ECMWF is responsible for
//     any use that may be made of the Copernicus information or data it contains." and a
//     citation of the dataset (DOI 10.24381/04a0b097).
//
// What it does, step by step:
//   1. Takes one point inside each district of our own map (web/public/data/india-districts.json).
//   2. Asks Open-Meteo for the hourly model values at those points (CAMS global only), the last
//      24 hours up to now: PM2.5, PM10, NO2, SO2, O3, CO. In batches of 100 points, 12 seconds
//      apart, to stay well under the per-minute limit (about 780 points, 8 runs a day).
//   3. Works out an ESTIMATED AQI per district with CPCB's method and breakpoints: PM2.5, PM10,
//      NO2 and SO2 as 24-hour averages, O3 and CO as 8-hour averages; the AQI is the highest
//      sub-index. This is India Monitor's own calculation from model values: the site labels it
//      "estimate (model), not a measurement" everywhere it shows.
//   4. Numbers are not adjusted or "corrected"; a district whose model values are missing is
//      left out. If Open-Meteo cannot be reached, the file from the last run is kept and the
//      job fails.
// Uses only Node 20+ built-ins: no packages.

import { readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const USER_AGENT = 'IndiaMonitor-air-estimate/0.1 (+https://github.com/dramaticlove8/india-monitor)';
const API = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const HOURLY = ['pm2_5', 'pm10', 'nitrogen_dioxide', 'sulphur_dioxide', 'ozone', 'carbon_monoxide'];
const BATCH = 100;
const PAUSE_MS = 12_000;

const SOURCE = {
  name: 'Open-Meteo Air Quality API',
  url: 'https://open-meteo.com/',
  docs: 'https://open-meteo.com/en/docs/air-quality-api',
  licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
  model: 'CAMS global atmospheric composition forecasts (0.4°)',
  modelUrl: 'https://ads.atmosphere.copernicus.eu/datasets/cams-global-atmospheric-composition-forecasts',
  modelDoi: '10.24381/04a0b097',
};

// ---------- command line

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const toUrl = (p) => new URL(`file:///${p.replace(/\\/g, '/')}`);
const offlineFile = opt('--offline');
const saveFile = opt('--save');
const outFile = opt('--out') ? toUrl(opt('--out')) : new URL('web/public/data/air-estimate.json', ROOT);
const now = opt('--now') ? new Date(opt('--now')) : new Date();

// ---------- one point inside each district

const dist = JSON.parse(readFileSync(new URL('web/public/data/india-districts.json', ROOT), 'utf8'));
const topo = dist.topo;
const [tsx, tsy] = topo.transform.scale;
const [ttx, tty] = topo.transform.translate;
const arcs = topo.arcs.map((arc) => {
  let x = 0;
  let y = 0;
  return arc.map(([dx, dy]) => {
    x += dx;
    y += dy;
    return [x * tsx + ttx, y * tsy + tty];
  });
});
const arcPoints = (i) => (i >= 0 ? arcs[i] : arcs[~i].slice().reverse());
const ring = (ids) => ids.flatMap((i, k) => (k ? arcPoints(i).slice(1) : arcPoints(i)));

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

/** Area-weighted centre of a ring (flat lon/lat is fine at district size), and its area. */
function ringCentre(r) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
    a += f;
    cx += (r[j][0] + r[i][0]) * f;
    cy += (r[j][1] + r[i][1]) * f;
  }
  if (!a) return { area: 0, x: r[0][0], y: r[0][1] };
  return { area: Math.abs(a / 2), x: cx / (3 * a), y: cy / (3 * a) };
}

const points = [];
topo.objects.districts.geometries.forEach((g, i) => {
  const polys = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : [];
  if (!polys.length) return;
  // the biggest part of the district (islands and enclaves aside)
  const parts = polys.map((p) => p.map(ring));
  const best = parts.map((rings) => ({ rings, ...ringCentre(rings[0]) })).sort((a, b) => b.area - a.area)[0];
  let { x, y } = best;
  if (!inRings(best.rings, x, y)) {
    // odd shapes: walk a cross of points around the centre until one is inside
    const r0 = best.rings[0];
    const xs = r0.map((p) => p[0]);
    const ys = r0.map((p) => p[1]);
    const w = Math.max(...xs) - Math.min(...xs);
    const h = Math.max(...ys) - Math.min(...ys);
    let found = null;
    for (let k = 1; k <= 20 && !found; k++) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const px = x + (dx * w * k) / 40;
        const py = y + (dy * h * k) / 40;
        if (inRings(best.rings, px, py)) {
          found = [px, py];
          break;
        }
      }
    }
    if (!found) found = r0[0];
    [x, y] = found;
  }
  points.push({ d: i, lat: Math.round(y * 1000) / 1000, lon: Math.round(x * 1000) / 1000 });
});

// ---------- ask Open-Meteo

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchBatch(batch) {
  const q = new URLSearchParams({
    latitude: batch.map((p) => p.lat).join(','),
    longitude: batch.map((p) => p.lon).join(','),
    hourly: HOURLY.join(','),
    domains: 'cams_global',
    past_days: '1',
    forecast_days: '1',
    timezone: 'GMT',
    timeformat: 'unixtime',
  });
  const res = await fetch(`${API}?${q}`, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`Open-Meteo answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = await res.json();
  return Array.isArray(body) ? body : [body];
}

let answers;
if (offlineFile) {
  answers = JSON.parse(readFileSync(toUrl(offlineFile), 'utf8'));
} else {
  answers = [];
  for (let i = 0; i < points.length; i += BATCH) {
    if (i) await sleep(PAUSE_MS);
    answers.push(...(await fetchBatch(points.slice(i, i + BATCH))));
    console.log(`Open-Meteo: ${Math.min(i + BATCH, points.length)} of ${points.length} districts`);
  }
  if (saveFile) writeFileSync(toUrl(saveFile), JSON.stringify(answers));
}
if (answers.length !== points.length) throw new Error(`expected ${points.length} answers, got ${answers.length}`);

// ---------- CPCB AQI (National Air Quality Index breakpoints)

const AQI_STEPS = [0, 50, 100, 200, 300, 400, 500];
// concentration breakpoints per pollutant, matching AQI_STEPS (µg/m³; CO in mg/m³)
const BP = {
  pm2_5: [0, 30, 60, 90, 120, 250, 380],
  pm10: [0, 50, 100, 250, 350, 430, 510],
  nitrogen_dioxide: [0, 40, 80, 180, 280, 400, 520],
  sulphur_dioxide: [0, 40, 80, 380, 800, 1600, 2400],
  ozone: [0, 50, 100, 168, 208, 748, 1000],
  carbon_monoxide: [0, 1, 2, 10, 17, 34, 50],
};
const AVG_H = { pm2_5: 24, pm10: 24, nitrogen_dioxide: 24, sulphur_dioxide: 24, ozone: 8, carbon_monoxide: 8 };
const LABEL = { pm2_5: 'PM2.5', pm10: 'PM10', nitrogen_dioxide: 'NO2', sulphur_dioxide: 'SO2', ozone: 'O3', carbon_monoxide: 'CO' };

function subIndex(key, c) {
  const b = BP[key];
  if (c >= b[b.length - 1]) return 500;
  for (let k = 1; k < b.length; k++) {
    if (c <= b[k]) return Math.round(AQI_STEPS[k - 1] + ((c - b[k - 1]) * (AQI_STEPS[k] - AQI_STEPS[k - 1])) / (b[k] - b[k - 1]));
  }
  return 500;
}
const category = (aqi) =>
  aqi <= 50 ? 'good' : aqi <= 100 ? 'satisfactory' : aqi <= 200 ? 'moderate' : aqi <= 300 ? 'poor' : aqi <= 400 ? 'veryPoor' : 'severe';

// ---------- per district

const nowS = Math.floor(now.getTime() / 1000);
const districts = [];
let missing = 0;
let latestHour = 0;
answers.forEach((a, n) => {
  const h = a.hourly;
  if (!h || !h.time) return missing++;
  // hours up to now (the forecast part ahead of now is not used)
  const upto = h.time.reduce((last, t, k) => (t <= nowS ? k : last), -1);
  if (upto < 0) return missing++;
  latestHour = Math.max(latestHour, h.time[upto]);
  const subs = {};
  const conc = {};
  for (const key of HOURLY) {
    const want = AVG_H[key];
    const vals = (h[key] ?? []).slice(Math.max(0, upto - want + 1), upto + 1).filter((v) => typeof v === 'number');
    if (vals.length < Math.ceil(want * 0.75)) continue; // too few hours for a fair average
    let avg = vals.reduce((s, v) => s + v, 0) / vals.length;
    if (key === 'carbon_monoxide') avg /= 1000; // µg/m³ → mg/m³ (CPCB's unit for CO)
    conc[key] = avg;
    subs[key] = subIndex(key, avg);
  }
  const keys = Object.keys(subs);
  // CPCB's rule: at least 3 pollutants, one of them PM2.5 or PM10
  if (keys.length < 3 || !(subs.pm2_5 != null || subs.pm10 != null)) return missing++;
  const main = keys.sort((x, y) => subs[y] - subs[x])[0];
  const aqi = subs[main];
  districts.push({
    d: points[n].d,
    aqi,
    category: category(aqi),
    main: LABEL[main],
    pm25: conc.pm2_5 != null ? Math.round(conc.pm2_5) : null,
    pm10: conc.pm10 != null ? Math.round(conc.pm10) : null,
  });
});
if (!districts.length) throw new Error('no district got an estimate');
if (missing) console.warn(`${missing} districts without enough model values (left out)`);

const out = {
  sample: false,
  estimate: true,
  generatedAt: now.toISOString(),
  modelHour: latestHour ? new Date(latestHour * 1000).toISOString() : null,
  source: SOURCE,
  method:
    'Estimated AQI worked out by India Monitor from CAMS model values with CPCB breakpoints (PM2.5, PM10, NO2, SO2: 24-hour averages; O3, CO: 8-hour averages). Model estimate, not a measurement.',
  districts,
};
writeFileSync(outFile, JSON.stringify(out));
const cats = {};
for (const d of districts) cats[d.category] = (cats[d.category] ?? 0) + 1;
console.log(`air-estimate.json: ${districts.length} districts, model hour ${out.modelHour}`, cats);
