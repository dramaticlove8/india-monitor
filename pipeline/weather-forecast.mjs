// Weather for every city badge and every district, from MET Norway (Norway's national
// weather service): https://api.met.no/weatherapi/locationforecast/2.0/
//
//   node pipeline/weather-forecast.mjs --contact <public GitHub repo URL> [--out <file>] [--limit <n>]
//
// 1. Reads the places to fetch: the cities already in weather.json, and one point per
//    district from web/public/data/india-districts.json.
// 2. Fetches each place's forecast, one at a time with a pause (well under MET Norway's
//    20 requests/second limit). Every answer is cached in pipeline/.cache/met/ with its
//    Expires and Last-Modified headers: a place is not asked again before Expires, and
//    then only with If-Modified-Since. Coordinates are rounded to 2 decimals (MET Norway
//    allows at most 4).
// 3. From each forecast takes: temperature, humidity, wind (speed + where it comes from)
//    and sky right now; rain expected in the next 6 hours; and the high and low of the
//    next 24 hours (worked out by us from the hourly values, so the card says so).
// 4. Writes cities and districts into weather.json with sample: false, the source, the
//    required credit ("Data from MET Norway", CC BY 4.0) and the time. Warnings and
//    everything else in the file are kept.
//
// MET Norway's rules (docs.api.met.no/doc/TermsOfService, checked 27 Dec 2026):
// every request must name the app and a contact (here: a public GitHub repo where
// issues can be opened). Without --contact this job refuses to run. India forecasts
// update every 6 hours and the same request may not be repeated within 3 hours, so
// schedule this job every 3 hours, at a random minute.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const API = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
const ROOT = new URL('..', import.meta.url);
const CACHE = new URL('pipeline/.cache/met/', ROOT);
const DISTRICTS = new URL('web/public/data/india-districts.json', ROOT);
const GAP_MS = 250; // at most 4 requests a second

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const contact = opt('--contact');
if (!contact || !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/.test(contact)) {
  console.error('Give --contact https://github.com/<owner>/<repo> (a public repo with issues on). MET Norway requires a contact.');
  process.exit(1);
}
const USER_AGENT = `IndiaMonitor-weather/0.1 ${contact.replace(/^https:\/\//, '').replace(/\/$/, '')}`;
const outFile = opt('--out') ?? new URL('web/public/data/weather.json', ROOT);
const limit = opt('--limit') ? Number(opt('--limit')) : Infinity;

const data = JSON.parse(readFileSync(outFile, 'utf8'));
const districts = JSON.parse(readFileSync(DISTRICTS, 'utf8'));
mkdirSync(CACHE, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round2 = (v) => Math.round(v * 100) / 100;

/** One forecast, from cache when MET Norway's Expires time has not passed. */
async function forecast(lat, lon) {
  const la = round2(lat).toFixed(2);
  const lo = round2(lon).toFixed(2);
  const file = new URL(`${la}_${lo}.json`, CACHE);
  const cached = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  if (cached && Date.parse(cached.expires) > Date.now()) return { body: cached.body, fetched: false };
  const headers = { 'User-Agent': USER_AGENT, 'Accept-Encoding': 'gzip' };
  if (cached?.lastModified) headers['If-Modified-Since'] = cached.lastModified;
  await sleep(GAP_MS);
  const res = await fetch(`${API}?lat=${la}&lon=${lo}`, { headers });
  if (res.status === 304 && cached) {
    cached.expires = res.headers.get('expires') ?? cached.expires;
    writeFileSync(file, JSON.stringify(cached));
    return { body: cached.body, fetched: true };
  }
  if (!res.ok) throw new Error(`MET Norway ${res.status} for ${la},${lo}`);
  const body = await res.json();
  writeFileSync(file, JSON.stringify({ expires: res.headers.get('expires'), lastModified: res.headers.get('last-modified'), body }));
  return { body, fetched: true };
}

/** MET Norway symbol codes (e.g. "lightrainshowers_day") → our 8 sky types. */
function condition(symbol = '') {
  const s = symbol.replace(/_(day|night|polartwilight)$/, '');
  if (s.includes('thunder')) return 'thunder';
  if (s.includes('snow') || s.includes('sleet')) return 'snow';
  if (s.includes('rain')) return 'rain';
  if (s === 'fog') return 'fog';
  if (s === 'cloudy') return 'cloudy';
  if (s === 'partlycloudy' || s === 'fair') return 'partly';
  return 'clear';
}
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const compass = (deg) => DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** The numbers our card shows, from one forecast. */
function summarise(body) {
  const series = body?.properties?.timeseries ?? [];
  const now = Date.now();
  // The latest entry not in the future (the forecast's "now").
  let i = series.findIndex((e) => Date.parse(e.time) > now);
  i = i <= 0 ? 0 : i - 1;
  const cur = series[i];
  if (!cur) throw new Error('empty forecast');
  const d = cur.data.instant.details;
  const next24 = series.filter((e) => Date.parse(e.time) >= Date.parse(cur.time) && Date.parse(e.time) <= Date.parse(cur.time) + 24 * 3600e3)
    .map((e) => e.data.instant.details.air_temperature);
  const symbol = cur.data.next_1_hours?.summary?.symbol_code ?? cur.data.next_6_hours?.summary?.symbol_code;
  return {
    tempC: Math.round(d.air_temperature),
    minC: Math.round(Math.min(...next24)),
    maxC: Math.round(Math.max(...next24)),
    condition: condition(symbol),
    rainMm: Math.round((cur.data.next_6_hours?.details?.precipitation_amount ?? 0) * 10) / 10,
    humidity: Math.round(d.relative_humidity),
    windKph: Math.round(d.wind_speed * 3.6),
    windDir: compass(d.wind_from_direction),
  };
}

let fetchedCount = 0;
let failed = 0;
let done = 0;
async function get(lat, lon, what) {
  if (done >= limit) return null;
  done++;
  try {
    const { body, fetched } = await forecast(lat, lon);
    if (fetched) fetchedCount++;
    return summarise(body);
  } catch (err) {
    failed++;
    console.warn(`${what}: ${err.message}`);
    return null;
  }
}

const cities = [];
for (const c of data.cities) {
  const w = await get(c.lat, c.lon, c.name.en);
  if (w) cities.push({ name: c.name, lat: c.lat, lon: c.lon, tier: c.tier, ...w });
}
const rows = [];
for (const [name, st, lon, lat] of districts.labels) {
  const w = await get(lat, lon, `${name}, ${st}`);
  if (w) rows.push([st, name, w.tempC, w.minC, w.maxC, w.condition, w.rainMm, w.humidity, w.windKph, w.windDir]);
}

if (cities.length === 0 && rows.length === 0) {
  console.error('No forecasts at all: weather.json left as it was.');
  process.exit(1);
}
// A partial test run (--limit) keeps the old file's other places, so it is never half real, half SAMPLE.
if (limit !== Infinity) {
  console.log(`Test run: ${cities.length} cities, ${rows.length} districts fetched (${fetchedCount} new requests). File not changed.`);
  console.log(JSON.stringify({ city: cities[0], district: rows[0] }, null, 1));
  process.exit(0);
}

const ist = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 19) + '+05:30';
data.sample = false;
data.generatedAt = ist;
data.source = { name: 'MET Norway', url: 'https://api.met.no/' };
data.credit = 'Data from MET Norway (CC BY 4.0)';
data.highLowNote = 'High and low: worked out by India Monitor from MET Norway\'s hourly forecast for the next 24 hours (not the responsibility of MET Norway).';
data.cities = cities;
data.districts = rows;
data._note = 'Weather for city badges and every map district, from MET Norway (pipeline/weather-forecast.mjs); do not edit by hand. '
  + 'cities: tempC now, minC/maxC = next 24 h low/high (worked out by us), condition (clear | partly | cloudy | haze | fog | rain | thunder | snow), rainMm = rain expected in the next 6 hours, humidity %, windKph, windDir (where the wind comes from). '
  + 'districts: [state, district, tempC, minC, maxC, condition, rainMm, humidity, windKph, windDir]. '
  + 'warnings: official weather warnings copied exactly as issued (pipeline/weather-warnings.mjs); warningsSample says whether they are SAMPLE.';

const { districts: dRows, ...rest } = data;
let text = JSON.stringify(rest, null, 1);
text = text.replace(/\n}$/, `,\n "districts": [\n${dRows.map((r) => `  ${JSON.stringify(r)}`).join(',\n')}\n ]\n}`);
writeFileSync(outFile, text + '\n');
console.log(`Wrote ${cities.length} cities and ${rows.length} districts (${fetchedCount} new requests to MET Norway, ${failed} failed).`);
