// Sea conditions at each port: wave and swell forecast → web/public/data/port-sea.json
//
//   node pipeline/port-sea.mjs                    ask Open-Meteo once for all ports and write the file
//   node pipeline/port-sea.mjs --offline <file> [--out <file>] [--now <ISO time>]
//                                                 test on an Open-Meteo answer already on disk
//
// Source (terms read on its own pages, 28 Dec 2026; notes in docs/ports-sources.md):
//   - Open-Meteo Marine Weather API (https://open-meteo.com/en/docs/marine-weather-api).
//     Free for non-commercial use (no ads, no subscriptions), fewer than 10,000 calls a day,
//     no key. Data under CC BY 4.0: credit "Open-Meteo.com" with a link next to the data.
//     The wave models behind it are credited too (Météo-France MFWAM via the E.U. Copernicus
//     Marine Service, ECMWF, NOAA NCEP, DWD). Open-Meteo says the data is not for coastal
//     navigation; the site says so on every card.
//
// What it does, step by step:
//   1. Reads the ports from web/public/data/ports.json (made by `npm run ports` in web/).
//   2. Sends ONE request with every port's position (Open-Meteo takes a list), asking for
//      the hourly forecast of the next 2 days. Open-Meteo picks the nearest sea grid cell.
//   3. For each port keeps the hour nearest to now (wave height, swell height, wind-wave
//      height, direction the waves come from, wave period, sea temperature) and the highest
//      wave height of the next 24 hours with its time (worked out by us, labelled so), and the
//      hourly wave height and sea level (tide) of the next 48 hours for the card's chart.
//      Open-Meteo warns that its sea level (tide) values are not accurate near the coast; the
//      card says so next to the chart.
//   4. Numbers are copied as given (rounded to 0.1); nothing is invented. A port with no
//      sea data is left out.
//   5. If Open-Meteo cannot be reached, the file from the last run is kept and the job fails.
// Uses only Node 20+ built-ins: no packages.

import { readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const PORTS = new URL('web/public/data/ports.json', ROOT);
const USER_AGENT = 'IndiaMonitor-port-sea/0.1 (+https://github.com/dramaticlove8/india-monitor)';
const API = 'https://marine-api.open-meteo.com/v1/marine';
const HOURLY = ['wave_height', 'wave_direction', 'wave_period', 'swell_wave_height', 'wind_wave_height', 'sea_surface_temperature', 'sea_level_height_msl'];
const SERIES_H = 48; // hours of wave and tide forecast kept for the card's chart

const SOURCE = {
  name: 'Open-Meteo Marine Weather API',
  url: 'https://open-meteo.com/',
  docs: 'https://open-meteo.com/en/docs/marine-weather-api',
  licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
  credit: 'Sea data by Open-Meteo.com (CC BY 4.0)',
  models: 'Wave models: Météo-France MFWAM (E.U. Copernicus Marine Service), ECMWF, NOAA NCEP, DWD',
};

// ---------- command line

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const offlineFile = opt('--offline');
const outFile = opt('--out') ? new URL(`file:///${opt('--out').replace(/\\/g, '/')}`) : new URL('web/public/data/port-sea.json', ROOT);
const now = opt('--now') ? new Date(opt('--now')) : new Date();

// ---------- the request

const ports = JSON.parse(readFileSync(PORTS, 'utf8')).ports;
const url = `${API}?${new URLSearchParams({
  latitude: ports.map((p) => p.lat).join(','),
  longitude: ports.map((p) => p.lon).join(','),
  hourly: HOURLY.join(','),
  forecast_days: '3', // 3 calendar days (GMT) so that 48 hours from now are always covered
  timeformat: 'unixtime',
  timezone: 'GMT',
})}`;

let answer;
if (offlineFile) {
  answer = JSON.parse(readFileSync(offlineFile, 'utf8'));
  console.log(`Offline: ${offlineFile}`);
} else {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`Open-Meteo: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  answer = await res.json();
}
// One location gives one object; several give a list in the same order as asked.
const list = Array.isArray(answer) ? answer : [answer];
if (list.length !== ports.length) throw new Error(`Open-Meteo gave ${list.length} answers for ${ports.length} ports: keeping the old file`);

// ---------- one row per port

const r1 = (x) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 10) / 10 : null);
const iso = (unix) => new Date(unix * 1000).toISOString().replace(/\.\d+Z$/, 'Z');
const nowS = now.getTime() / 1000;

const r2 = (x) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
// Hourly wave height and sea level for the next SERIES_H hours, starting at the hour nearest now.
function series(h, times, i) {
  const end = Math.min(times.length, i + SERIES_H + 1);
  const wave = [];
  const tide = [];
  for (let j = i; j < end; j++) {
    wave.push(r1(h.wave_height?.[j]));
    tide.push(r2(h.sea_level_height_msl?.[j]));
  }
  return { from: iso(times[i]), stepH: 1, waveM: wave, tideM: tide.some((v) => v !== null) ? tide : null };
}

const out = {};
let missing = 0;
list.forEach((a, n) => {
  const h = a.hourly;
  const times = h?.time ?? [];
  if (!times.length) return missing++;
  // The hour nearest to now.
  let i = 0;
  for (let j = 1; j < times.length; j++) if (Math.abs(times[j] - nowS) < Math.abs(times[i] - nowS)) i = j;
  const wave = r1(h.wave_height?.[i]);
  if (wave === null) return missing++;
  // Highest wave in the next 24 hours (worked out by us).
  let max = null;
  let maxAt = null;
  for (let j = 0; j < times.length; j++) {
    if (times[j] < times[i] || times[j] > nowS + 24 * 3600) continue;
    const v = h.wave_height?.[j];
    if (typeof v === 'number' && (max === null || v > max)) (max = v), (maxAt = times[j]);
  }
  out[ports[n].id] = {
    at: iso(times[i]),
    waveM: wave,
    swellM: r1(h.swell_wave_height?.[i]),
    windWaveM: r1(h.wind_wave_height?.[i]),
    fromDeg: typeof h.wave_direction?.[i] === 'number' ? Math.round(h.wave_direction[i]) : null,
    periodS: r1(h.wave_period?.[i]),
    seaC: r1(h.sea_surface_temperature?.[i]),
    max24M: r1(max),
    max24At: maxAt === null ? null : iso(maxAt),
    series: series(h, times, i),
    // Where the sea grid cell is (Open-Meteo picks the nearest sea cell; it can be a few km out).
    cell: [Math.round(a.latitude * 100) / 100, Math.round(a.longitude * 100) / 100],
  };
});

if (Object.keys(out).length === 0) throw new Error('No port had sea data: keeping the old file');

const data = {
  _note:
    'Sea conditions at each port for the Ports layer (pipeline/port-sea.mjs); do not edit by hand. ' +
    'Forecast model values, not measurements. waveM = significant wave height (m) at the hour nearest the run, ' +
    'swellM / windWaveM its swell and wind-wave parts, fromDeg = direction the waves come from, periodS = wave period, ' +
    'seaC = sea surface temperature. max24M / max24At = highest wave height in the next 24 hours, worked out by India Monitor. ' +
    'series = hourly wave height (waveM) and sea level incl. tides (tideM, m above mean sea level; Open-Meteo: not accurate near the coast) from series.from. ' +
    'Not for navigation.',
  sample: false,
  generatedAt: new Date(now.getTime() + 5.5 * 3600_000).toISOString().replace(/\.\d+Z$/, '+05:30'),
  source: SOURCE,
  ports: out,
};
writeFileSync(outFile, JSON.stringify(data) + "\n"); // no spacing: the 48-hour series would triple the size
console.log(`Sea data for ${Object.keys(out).length} of ${ports.length} ports (${missing} without sea data). Wrote ${decodeURIComponent(outFile.pathname)}`);
