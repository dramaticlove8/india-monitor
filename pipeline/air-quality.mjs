// Air quality (AQI) at CPCB's monitoring stations, from the Central Pollution Control
// Board's real-time dataset on the Open Government Data Platform India (data.gov.in):
// https://www.data.gov.in/resource/real-time-air-quality-index-various-locations
// Licence: Government Open Data License – India (GODL), https://www.data.gov.in/Godl
// Terms and credit: docs/air-quality-sources.md
//
//   node pipeline/air-quality.mjs [--key-file <file>] [--out <file>]
//   node pipeline/air-quality.mjs --offline <saved answer.json> [--out <file>] [--now <iso>]
//
// The API key comes ONLY from the DATA_GOV_IN_KEY environment variable (a GitHub
// Actions secret) or from a file named with --key-file that holds a line
// DATA_GOV_IN_KEY=... (keep that file out of git). It is never written anywhere.
//
// 1. Reads every record of the dataset, 1,000 at a time. Each record is one pollutant
//    at one station: its lowest, highest and average sub-index over the last hours.
// 2. Groups the records by station. A station's AQI is its highest pollutant sub-index
//    (CPCB's method), and that pollutant is the "main pollutant". As CPCB requires, the
//    AQI is given only when at least 3 pollutants have values and one of them is PM2.5
//    or PM10. Other stations are left out.
// 3. Leaves out stations whose reading is older than MAX_AGE_HOURS. (The site also marks
//    a reading older than 3 hours as old, in case this job stops.)
// 3b. Finds each station's district on our own map (for colouring districts).
// 4. Keeps each station's readings of the last HISTORY_HOURS (from the previous file),
//    so the site can show whether the AQI went up or down. No history is ever invented:
//    a station's history starts with the first run that saw it.
// 5. Writes web/public/data/air-quality.json with sample: false, the source, the credit
//    GODL asks for, and the time. Values are shown exactly as given: the dataset says
//    live readings may have errors, and the card says so.
// If the API cannot be read, the old file is kept and the job fails.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const RESOURCE = '3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69';
const API = `https://api.data.gov.in/resource/${RESOURCE}`;
const PAGE = 1000;
const GAP_MS = 1000; // one page a second
const MAX_AGE_HOURS = 6;
const HISTORY_HOURS = 24; // trend, 24-hour chart and our 24-hour average
const ROOT = new URL('..', import.meta.url);
const STATES_TS = new URL('web/src/data/states.ts', ROOT);
const USER_AGENT = 'IndiaMonitor-airquality/0.1 (+https://github.com/dramaticlove8/india-monitor)';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const offline = opt('--offline');
const outFile = opt('--out') ?? new URL('web/public/data/air-quality.json', ROOT);
const now = opt('--now') ? Date.parse(opt('--now')) : Date.now();

/** CPCB's National AQI categories (upper bound of each band). */
const CATEGORIES = [
  [50, 'good'],
  [100, 'satisfactory'],
  [200, 'moderate'],
  [300, 'poor'],
  [400, 'veryPoor'],
  [Infinity, 'severe'],
];
const category = (aqi) => CATEGORIES.find(([max]) => aqi <= max)[1];

/** Pollutant ids as the dataset writes them → our short names. */
const POLLUTANT = { 'PM2.5': 'PM2.5', PM10: 'PM10', NO2: 'NO2', SO2: 'SO2', CO: 'CO', OZONE: 'O3', O3: 'O3', NH3: 'NH3' };

// State names → our two-letter codes, from the site's own list. Names are compared
// with spaces, underscores and case removed ("Uttar_Pradesh", "TamilNadu" both match).
const norm = (s) => String(s ?? '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');
const STATE_CODE = new Map();
for (const m of readFileSync(STATES_TS, 'utf8').matchAll(/code: '(\w\w)', name: \{ en: '([^']+)'/g)) {
  STATE_CODE.set(norm(m[2]), m[1]);
}
for (const [alias, code] of Object.entries({ orissa: 'OD', pondicherry: 'PY', jammuandkashmir: 'JK', andamanandnicobar: 'AN', dadraandnagarhaveli: 'DH', damananddiu: 'DH', nctofdelhi: 'DL' })) {
  STATE_CODE.set(alias, code);
}

/** "27-12-2026 10:00:00" (India time) → ISO time. */
function readingTime(s) {
  const m = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(s ?? '').trim());
  if (!m) return null;
  const t = Date.parse(`${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:${m[6] ?? '00'}+05:30`);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

const num = (v) => {
  const n = Number(v);
  return v === '' || v == null || !Number.isFinite(n) ? null : n;
};
const round4 = (v) => Math.round(v * 1e4) / 1e4;

async function fetchAll(key) {
  const records = [];
  let total = Infinity;
  for (let offset = 0; offset < total; offset += PAGE) {
    if (offset > 0) await new Promise((r) => setTimeout(r, GAP_MS));
    const url = `${API}?api-key=${encodeURIComponent(key)}&format=json&offset=${offset}&limit=${PAGE}`;
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`data.gov.in answered ${res.status} at offset ${offset}`);
    const body = await res.json();
    if (!Array.isArray(body.records)) throw new Error('data.gov.in answer has no records list');
    records.push(...body.records);
    total = Number(body.total) || 0;
    if (body.records.length === 0) break;
  }
  return records;
}

function readKey() {
  if (process.env.DATA_GOV_IN_KEY) return process.env.DATA_GOV_IN_KEY.trim();
  const file = opt('--key-file');
  if (file) {
    const m = /^\s*DATA_GOV_IN_KEY\s*=\s*(\S+)/m.exec(readFileSync(file, 'utf8'));
    if (m) return m[1].replace(/^["']|["']$/g, '');
  }
  console.error('No API key: set DATA_GOV_IN_KEY, or give --key-file with a DATA_GOV_IN_KEY=... line.');
  process.exit(1);
}

const records = offline ? JSON.parse(readFileSync(offline, 'utf8')).records : await fetchAll(readKey());
// --save <file>: keep the raw records (no key in them) for testing with --offline.
if (opt('--save')) writeFileSync(opt('--save'), JSON.stringify({ total: records.length, records }));

// Group by station.
const byStation = new Map();
for (const r of records) {
  const id = `${r.state}|${r.city}|${r.station}`;
  if (!byStation.has(id)) byStation.set(id, { r, values: {}, times: new Set() });
  const s = byStation.get(id);
  const p = POLLUTANT[String(r.pollutant_id ?? '').toUpperCase()] ?? POLLUTANT[r.pollutant_id];
  const avg = num(r.avg_value ?? r.pollutant_avg);
  if (p && avg != null) s.values[p] = avg;
  if (r.last_update) s.times.add(r.last_update);
}

const stations = [];
const left = { old: 0, notEnoughPollutants: 0, noPlace: 0 };
const unknownStates = new Set();
for (const { r, values, times } of byStation.values()) {
  const lat = num(r.latitude);
  const lon = num(r.longitude);
  if (lat == null || lon == null || lat < 5 || lat > 38 || lon < 67 || lon > 98) {
    left.noPlace++;
    continue;
  }
  const readingAt = [...times].map(readingTime).filter(Boolean).sort().pop() ?? null;
  if (!readingAt || now - Date.parse(readingAt) > MAX_AGE_HOURS * 3600e3) {
    left.old++;
    continue;
  }
  const names = Object.keys(values);
  if (names.length < 3 || !(names.includes('PM2.5') || names.includes('PM10'))) {
    left.notEnoughPollutants++;
    continue;
  }
  const [mainPollutant, aqi] = Object.entries(values).sort((a, b) => b[1] - a[1])[0];
  const stateCode = STATE_CODE.get(norm(r.state)) ?? null;
  if (!stateCode) unknownStates.add(r.state);
  stations.push({
    station: String(r.station).trim(),
    city: String(r.city ?? '').replace(/_/g, ' ').trim(),
    stateCode,
    lat: round4(lat),
    lon: round4(lon),
    aqi: Math.round(aqi),
    category: category(Math.round(aqi)),
    mainPollutant,
    pollutants: values,
    readingAt,
  });
}
stations.sort((a, b) => b.aqi - a.aqi);

// District of each station, from our own map's districts (web/public/data/india-districts.json),
// so the site can colour districts by their stations' average AQI. Same point-in-polygon as fires.mjs.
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
  return { i, rings, box: [x0, y0, x1, y1] };
});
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
let noDistrict = 0;
for (const s of stations) {
  const hit = shapes.find(({ box: [x0, y0, x1, y1], rings }) => s.lon >= x0 && s.lon <= x1 && s.lat >= y0 && s.lat <= y1 && inRings(rings, s.lon, s.lat));
  s.district = hit ? hit.i : null;
  if (!hit) noDistrict++;
}
if (noDistrict) console.warn(`${noDistrict} station(s) outside our district shapes (no district colour).`);

// History: [reading time in unix seconds, AQI], oldest first, from the previous file.
const stationKey = (s) => `${s.stateCode}|${s.city}|${s.station}`;
const previous = new Map();
try {
  if (existsSync(outFile)) {
    const old = JSON.parse(readFileSync(outFile, 'utf8'));
    if (old.sample === false) for (const s of old.stations ?? []) previous.set(stationKey(s), s.hist ?? [[Date.parse(s.readingAt) / 1000, s.aqi]]);
  }
} catch {
  // no usable previous file: history starts now
}
for (const s of stations) {
  const t = Date.parse(s.readingAt) / 1000;
  const since = t - HISTORY_HOURS * 3600;
  const hist = (previous.get(stationKey(s)) ?? []).filter(([ht]) => ht >= since && ht < t);
  s.hist = [...hist, [t, s.aqi]];
}

if (!offline && stations.length === 0) {
  console.error(`No usable stations in ${records.length} records; keeping the old file.`);
  process.exit(1);
}

const newest = stations.map((s) => s.readingAt).sort().pop() ?? null;
const out = {
  sample: false,
  generatedAt: new Date(now).toISOString(),
  newestReadingAt: newest,
  maxAgeHours: MAX_AGE_HOURS,
  source: {
    name: 'Central Pollution Control Board (CPCB)',
    dataset: 'Real time Air Quality Index from various locations',
    url: 'https://www.data.gov.in/resource/real-time-air-quality-index-various-locations',
    repository: 'Open Government Data Platform India',
    licence: 'Government Open Data License – India',
    licenceUrl: 'https://www.data.gov.in/Godl',
  },
  stations,
};
writeFileSync(outFile, JSON.stringify(out, null, 0).replace(/\},\{"station"/g, '},\n{"station"') + '\n');

console.log(
  `Air quality: ${records.length} records, ${byStation.size} stations → ${stations.length} shown ` +
    `(left out: ${left.old} old, ${left.notEnoughPollutants} too few pollutants, ${left.noPlace} no place).`,
);
if (unknownStates.size) console.log('State names not matched:', [...unknownStates].join(', '));
