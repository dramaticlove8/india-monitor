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
//    Also, worked out by us: total rain in the next 24 hours (for the rain map) and a
//    3-day outlook (by IST calendar day: today, tomorrow and the day after, or from tomorrow
//    once less than 12 hours of today are left, so a late-night row never shows one or two hours):
//    low, high, total rain and the sky for the afternoon.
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

// "complete" (not "compact"): same terms, and it carries the clear-sky UV index for the first ~60 hours.
const API = 'https://api.met.no/weatherapi/locationforecast/2.0/complete';
const ROOT = new URL('..', import.meta.url);
const CACHE = new URL('pipeline/.cache/met-complete/', ROOT); // own folder: older compact answers lack UV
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
// --cache-only: test with the forecasts already in pipeline/.cache/met (no request at all);
// "now" is then the time the cached forecasts were made, and the file is not changed.
const cacheOnly = args.includes('--cache-only');
let NOW = Date.now();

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
  if (cached && (cacheOnly || Date.parse(cached.expires) > Date.now())) return { body: cached.body, fetched: false };
  if (cacheOnly) throw new Error('not in cache');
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

const IST_MS = 5.5 * 3600e3;
/** The IST calendar day of a time, as YYYY-MM-DD. */
const istDay = (ms) => new Date(ms + IST_MS).toISOString().slice(0, 10);
const SKY_RANK = { clear: 0, partly: 1, haze: 2, cloudy: 3, fog: 4, rain: 5, snow: 6, thunder: 7 };

/**
 * Rain in each step, without counting any hour twice: MET Norway gives hourly steps
 * (next_1_hours) for the first ~2.5 days, then 6-hourly steps (next_6_hours).
 */
function rainSteps(series) {
  return series.map((e) => {
    const t = Date.parse(e.time);
    if (e.data.next_1_hours) return { t, h: 1, mm: e.data.next_1_hours.details?.precipitation_amount ?? 0 };
    if (e.data.next_6_hours) return { t, h: 6, mm: e.data.next_6_hours.details?.precipitation_amount ?? 0 };
    return null;
  }).filter(Boolean);
}
const r1 = (v) => Math.round(v * 10) / 10;

/** 3 days by IST calendar day: today's remaining hours, tomorrow, the day after. */
function outlook(series, fromMs, days) {
  const steps = rainSteps(series);
  return days.map((day) => {
    const temps = series.filter((e) => Date.parse(e.time) >= fromMs && istDay(Date.parse(e.time)) === day)
      .map((e) => e.data.instant.details.air_temperature);
    const rain = steps.filter((s) => s.t >= fromMs && istDay(s.t) === day).reduce((a, s) => a + s.mm, 0);
    // Sky: the most significant sky between 11:30 and 17:30 IST (06–12 UTC).
    const syms = series.filter((e) => Date.parse(e.time) >= fromMs && istDay(Date.parse(e.time)) === day)
      .map((e) => ({ hUtc: new Date(e.time).getUTCHours(), c: condition(e.data.next_1_hours?.summary?.symbol_code ?? e.data.next_6_hours?.summary?.symbol_code) }));
    // A day with rain (0.5 mm or more) shows its wettest sky, so the icon never says "clear" next to a rain amount.
    const afternoon = syms.filter((x) => x.hUtc >= 6 && x.hUtc < 12);
    const pickFrom = rain >= 0.5 || !afternoon.length ? syms : afternoon;
    const sky = pickFrom.reduce((top, x) => (SKY_RANK[x.c] > SKY_RANK[top] ? x.c : top), pickFrom[0]?.c ?? 'clear');
    if (!temps.length) return null;
    return [Math.round(Math.min(...temps)), Math.round(Math.max(...temps)), r1(rain), sky];
  });
}

/**
 * "Feels like" temperature, °C. Hot and humid: the US National Weather Service heat index
 * (Rothfusz regression with its published adjustments). Cold and windy: the wind chill index
 * used by the NWS and Environment Canada. Otherwise the air temperature.
 */
function feelsLike(tC, rh, windKph) {
  if (tC >= 27 && rh >= 40) {
    const T = tC * 9 / 5 + 32;
    let hi = 0.5 * (T + 61 + (T - 68) * 1.2 + rh * 0.094);
    if ((hi + T) / 2 >= 80) {
      hi = -42.379 + 2.04901523 * T + 10.14333127 * rh - 0.22475541 * T * rh - 0.00683783 * T * T
        - 0.05481717 * rh * rh + 0.00122874 * T * T * rh + 0.00085282 * T * rh * rh - 0.00000199 * T * T * rh * rh;
      if (rh < 13 && T >= 80 && T <= 112) hi -= ((13 - rh) / 4) * Math.sqrt((17 - Math.abs(T - 95)) / 17);
      else if (rh > 85 && T >= 80 && T <= 87) hi += ((rh - 85) / 10) * ((87 - T) / 5);
    }
    return Math.max(tC, (hi - 32) * 5 / 9);
  }
  if (tC <= 10 && windKph > 4.8) {
    const v = windKph ** 0.16;
    return Math.min(tC, 13.12 + 0.6215 * tC - 11.37 * v + 0.3965 * tC * v);
  }
  return tC;
}

/** Next 24 hours in 3-hour steps: [IST hour, temperature °C, rain in those 3 hours mm]. */
function hourly(series, fromMs) {
  const steps = rainSteps(series).filter((x) => x.h === 1);
  const out = [];
  for (let n = 0; n < 8; n++) {
    const t = fromMs + n * 3 * 3600e3;
    const e = series.find((x) => Date.parse(x.time) === t);
    if (!e) break;
    const rain = steps.filter((x) => x.t >= t && x.t < t + 3 * 3600e3).reduce((a, x) => a + x.mm, 0);
    out.push([new Date(t + IST_MS).getUTCHours(), Math.round(e.data.instant.details.air_temperature), r1(rain)]);
  }
  return out;
}

/** Highest clear-sky UV index in the next 24 hours (complete forecast only), or undefined. */
function uvPeak(series, fromMs) {
  const v = series.filter((e) => Date.parse(e.time) >= fromMs && Date.parse(e.time) < fromMs + 24 * 3600e3)
    .map((e) => e.data.instant.details.ultraviolet_index_clear_sky).filter((x) => typeof x === 'number');
  return v.length ? r1(Math.max(...v)) : undefined;
}

/**
 * Which 3 days the outlook covers: today unless less than 12 hours of it are left.
 * Late in the day, "today" would cover only the last few hours (e.g. 15° / 15° at night,
 * next to a card high/low of 22° / 13°), so the outlook starts from tomorrow instead.
 */
function outlookDays(now) {
  const today = istDay(now);
  const day = (n) => istDay(Date.parse(`${today}T12:00:00+05:30`) + n * 86400e3);
  const leftToday = Date.parse(`${day(1)}T00:00:00+05:30`) - now;
  return leftToday < 12 * 3600e3 ? [day(1), day(2), day(3)] : [today, day(1), day(2)];
}

/** The numbers our card shows, from one forecast. */
function summarise(body) {
  const series = body?.properties?.timeseries ?? [];
  const now = NOW;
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
    rain24Mm: r1(rainSteps(series).filter((s) => s.t >= Date.parse(cur.time) && s.t + s.h * 3600e3 <= Date.parse(cur.time) + 24 * 3600e3 + 1).reduce((a, s) => a + s.mm, 0)),
    days: outlook(series, Date.parse(cur.time), DAYS),
    feelsC: Math.round(feelsLike(d.air_temperature, d.relative_humidity, d.wind_speed * 3.6)),
    hourly: hourly(series, Date.parse(cur.time)),
    windDeg: Math.round(d.wind_from_direction),
    uv: uvPeak(series, Date.parse(cur.time)),
  };
}
let DAYS = outlookDays(NOW);

let fetchedCount = 0;
let failed = 0;
let done = 0;
async function get(lat, lon, what) {
  if (done >= limit) return null;
  done++;
  try {
    const { body, fetched } = await forecast(lat, lon);
    if (fetched) fetchedCount++;
    if (cacheOnly && done === 1) {
      // Pretend "now" is when the cached forecasts were made.
      NOW = Date.parse(body.properties.meta.updated_at) + 30 * 60e3;
      DAYS = outlookDays(NOW);
    }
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
  if (w) rows.push([st, name, w.tempC, w.minC, w.maxC, w.condition, w.rainMm, w.humidity, w.windKph, w.windDir, w.rain24Mm, w.days, w.feelsC, w.hourly, w.windDeg, w.uv ?? null]);
}

if (cities.length === 0 && rows.length === 0) {
  console.error('No forecasts at all: weather.json left as it was.');
  process.exit(1);
}
// A partial test run (--limit) keeps the old file's other places, so it is never half real, half SAMPLE.
if (limit !== Infinity || cacheOnly) {
  if (cacheOnly && args.includes('--write-test')) {
    // Local test file only (never committed by the job): same shape as a real run.
    writeOut(true);
    console.log('Cache-only test: wrote the file from cached forecasts.');
    process.exit(0);
  }
  console.log(`Test run: ${cities.length} cities, ${rows.length} districts fetched (${fetchedCount} new requests). File not changed.`);
  console.log(JSON.stringify({ city: cities[0], district: rows[0] }, null, 1));
  process.exit(0);
}

writeOut(false);
console.log(`Wrote ${cities.length} cities and ${rows.length} districts (${fetchedCount} new requests to MET Norway, ${failed} failed).`);

function writeOut() {
const ist = new Date(NOW + 5.5 * 3600e3).toISOString().slice(0, 19) + '+05:30';
data.sample = false;
data.generatedAt = ist;
data.source = { name: 'MET Norway', url: 'https://api.met.no/' };
data.credit = 'Data from MET Norway (CC BY 4.0)';
data.highLowNote = 'High and low, 24-hour rain, "feels like", the 24-hour chart and the 3-day outlook: worked out by India Monitor from MET Norway\'s forecast (not the responsibility of MET Norway).';
data.outlookDays = DAYS;
data.cities = cities;
data.districts = rows;
data._note = 'Weather for city badges and every map district, from MET Norway (pipeline/weather-forecast.mjs); do not edit by hand. '
  + 'cities: tempC now, minC/maxC = next 24 h low/high (worked out by us), condition (clear | partly | cloudy | haze | fog | rain | thunder | snow), rainMm = rain expected in the next 6 hours, humidity %, windKph, windDir (where the wind comes from). '
  + 'rain24Mm = rain expected in the next 24 hours; days = 3-day outlook for the dates in outlookDays (IST), each [minC, maxC, rainMm, condition] or null (worked out by us). '
  + 'feelsC = feels-like °C (NWS heat index when hot and humid, wind chill when cold and windy, else tempC; worked out by us); hourly = next 24 h in 3-hour steps, each [IST hour, tempC, rain mm in those 3 h]; windDeg = where the wind comes from, degrees; uv = highest clear-sky UV index in the next 24 hours (MET Norway; not adjusted for cloud). '
  + 'districts: [state, district, tempC, minC, maxC, condition, rainMm, humidity, windKph, windDir, rain24Mm, days, feelsC, hourly, windDeg, uv]. '
  + 'warnings: official weather warnings copied exactly as issued (pipeline/weather-warnings.mjs); warningsSample says whether they are SAMPLE.';

const { districts: dRows, ...rest } = data;
let text = JSON.stringify(rest, null, 1);
text = text.replace(/\n}$/, `,\n "districts": [\n${dRows.map((r) => `  ${JSON.stringify(r)}`).join(',\n')}\n ]\n}`);
writeFileSync(outFile, text + '\n');
}
