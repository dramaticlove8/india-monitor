// Airport visibility now (fog, mist, haze, smoke) at India's main airports, from the
// latest METAR reports, via the US National Weather Service's Aviation Weather Center
// Data API (https://aviationweather.gov/data/api/). US Government data, no licence
// restrictions; credited as "NOAA / NWS Aviation Weather Center (METAR)".
//
// Rules we follow: one request per run (all airports in one call, far under the
// 100 requests/minute limit), a custom User-Agent naming this project.
//
// Writes `airports`, `airportsSource` and `airportsUpdatedAt` into web/public/data/weather.json
// and leaves everything else in that file as it is. On any failure the file is not changed.
//
//   node pipeline/airport-weather.mjs

import { readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const OUT = new URL('web/public/data/weather.json', ROOT);
const API = 'https://aviationweather.gov/api/data/metar';
const USER_AGENT = 'IndiaMonitor/1.0 (+https://github.com/dramaticlove8/india-monitor)';

/** ICAO code, city name (English, Hindi). */
const AIRPORTS = [
  ['VIDP', 'Delhi', 'दिल्ली'], ['VABB', 'Mumbai', 'मुंबई'], ['VOBL', 'Bengaluru', 'बेंगलुरु'], ['VECC', 'Kolkata', 'कोलकाता'],
  ['VOMM', 'Chennai', 'चेन्नई'], ['VOHS', 'Hyderabad', 'हैदराबाद'], ['VAAH', 'Ahmedabad', 'अहमदाबाद'], ['VAPO', 'Pune', 'पुणे'],
  ['VOCI', 'Kochi', 'कोच्चि'], ['VOTV', 'Thiruvananthapuram', 'तिरुवनंतपुरम'], ['VOGA', 'Goa (Mopa)', 'गोवा (मोपा)'], ['VILK', 'Lucknow', 'लखनऊ'],
  ['VIJP', 'Jaipur', 'जयपुर'], ['VIAR', 'Amritsar', 'अमृतसर'], ['VICG', 'Chandigarh', 'चंडीगढ़'], ['VIDN', 'Dehradun', 'देहरादून'],
  ['VISR', 'Srinagar', 'श्रीनगर'], ['VIBN', 'Varanasi', 'वाराणसी'], ['VEPT', 'Patna', 'पटना'], ['VERC', 'Ranchi', 'रांची'],
  ['VEBS', 'Bhubaneswar', 'भुवनेश्वर'], ['VEGT', 'Guwahati', 'गुवाहाटी'], ['VEBD', 'Bagdogra', 'बागडोगरा'], ['VAID', 'Indore', 'इंदौर'],
  ['VANP', 'Nagpur', 'नागपुर'], ['VABP', 'Bhopal', 'भोपाल'], ['VIGR', 'Gwalior', 'ग्वालियर'], ['VEIM', 'Imphal', 'इंफाल'],
];

/** Visibility in metres: India reports it in metres in the raw METAR (9999 = 10 km or more). */
function visibilityM(m) {
  const raw = String(m.rawOb ?? '');
  // After "VIDP 290530Z 00000KT" (and an optional variable-wind group) comes the visibility group.
  const g = raw.match(/\b\d{6}Z\s+(?:AUTO\s+)?(?:\S+KT\s+)?(?:\d{3}V\d{3}\s+)?(\d{4})(?:NDV)?\b/);
  if (g) return Number(g[1]);
  if (/\bCAVOK\b/.test(raw)) return 9999;
  const sm = parseFloat(String(m.visib).replace('+', ''));
  return Number.isFinite(sm) ? Math.round((sm * 1609) / 50) * 50 : null;
}

/** The weather group, simplified: fog, mist, haze, smoke, dust, rain, thunder, or none. */
function what(wx = '') {
  if (/FG/.test(wx)) return 'fog';
  if (/TS/.test(wx)) return 'thunder';
  if (/BR/.test(wx)) return 'mist';
  if (/FU/.test(wx)) return 'smoke';
  if (/HZ/.test(wx)) return 'haze';
  if (/DU|SA|DS|SS/.test(wx)) return 'dust';
  if (/RA|DZ|SH/.test(wx)) return 'rain';
  return 'none';
}

const ids = AIRPORTS.map((a) => a[0]).join(',');
const res = await fetch(`${API}?ids=${ids}&format=json`, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
if (!res.ok) {
  console.error(`Aviation Weather Center ${res.status}: weather.json left as it was.`);
  process.exit(1);
}
const reports = await res.json();
const byId = new Map(reports.map((m) => [m.icaoId, m]));
const airports = [];
for (const [id, en, hi] of AIRPORTS) {
  const m = byId.get(id);
  if (!m) continue;
  const visM = visibilityM(m);
  if (visM == null) continue;
  airports.push({ id, name: { en, hi }, visM, wx: what(m.wxString ?? ''), wxCode: m.wxString ?? '', obs: new Date(m.obsTime * 1000).toISOString(), raw: m.rawOb ?? '' });
}
if (!airports.length) {
  console.error('No airport reports: weather.json left as it was.');
  process.exit(1);
}

const data = JSON.parse(readFileSync(OUT, 'utf8'));
data.airports = airports;
data.airportsSource = { name: 'NOAA / NWS Aviation Weather Center (METAR)', url: 'https://aviationweather.gov/' };
data.airportsUpdatedAt = new Date(Date.now() + 5.5 * 3600e3).toISOString().replace(/\.\d+Z$/, '+05:30');
// Same layout as the other weather jobs: district rows one per line.
const { districts, ...rest } = data;
let text = JSON.stringify(rest, null, 1);
if (districts) text = text.replace(/\n}$/, `,\n "districts": [\n${districts.map((r) => `  ${JSON.stringify(r)}`).join(',\n')}\n ]\n}`);
writeFileSync(OUT, text + '\n');
console.log(`Airports: ${airports.length} of ${AIRPORTS.length} reports; lowest visibility ${Math.min(...airports.map((a) => a.visM))} m.`);
