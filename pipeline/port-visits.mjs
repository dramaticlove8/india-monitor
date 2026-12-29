// Recent ship visits at India's ports → web/public/data/port-visits.json
//
//   GFW_TOKEN=… node pipeline/port-visits.mjs [--pages N] [--limit N] [--test]
//                                                 --test: read everything but mark the file complete: false,
//                                                 so the site does not show it (to check a run first)
//                                                 ask Global Fishing Watch and write the file
//   node pipeline/port-visits.mjs --offline <file> [--out <file>] [--now <ISO time>]
//                                                 test on an answer already on disk (no token needed)
//
// Source (terms read on its own pages, 28 Dec 2026; notes in docs/ports-sources.md):
//   - Global Fishing Watch Events API, dataset public-global-port-visits-events
//     (https://globalfishingwatch.org/our-apis/documentation/docs/v3/events).
//     Non-commercial use only (CC BY-NC 4.0); pages that use it must say "Powered by Global
//     Fishing Watch" with a link to https://globalfishingwatch.org. The token is personal: it is
//     kept as the GitHub secret GFW_TOKEN, never in the website or the repository.
//     Port visits are worked out by GFW from ships' AIS position signals, for all vessel types,
//     usually about 3 days behind; a visit can be wrong when the signal is noisy, so only
//     high-confidence visits (confidence 4) are asked for.
//
// What it does, step by step:
//   1. Reads the ports from web/public/data/ports.json (lighthouses are not ports: left out).
//   2. Asks for the high-confidence port visits of the last 14 days inside a box around
//      India's coasts (POST /v3/events with a GeoJSON polygon), page by page (--pages, --limit).
//   3. GFW also returns visits that began long before but overlap the 14 days (boats moored for
//      months): only visits that STARTED within the 14 days are kept.
//      Then keeps visits whose anchorage GFW lists under India (flag "IND") and gives each to our
//      nearest port within 10 km of the anchorage. Others are counted as "not matched".
//   4. For each port: how many visits started in the last 7 days of data, and the 5 latest
//      (ship name as broadcast, arrival time, hours in port). Nothing is invented.
//   5. complete = false when not all pages were read (e.g. a small test run); the site then
//      shows nothing from the file.
//   6. If GFW cannot be reached or the token is missing, the old file is kept and the job fails.
// Uses only Node 20+ built-ins: no packages.

import { readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const PORTS = new URL('web/public/data/ports.json', ROOT);
const USER_AGENT = 'IndiaMonitor-port-visits/0.1 (+https://github.com/dramaticlove8/india-monitor)';
const API = 'https://gateway.api.globalfishingwatch.org/v3/events';
const DATASET = 'public-global-port-visits-events:latest';
const DAYS = 14;
const COUNT_DAYS = 7;
const MATCH_KM = 10;
const LATEST = 5;

const SOURCE = {
  name: 'Global Fishing Watch',
  url: 'https://globalfishingwatch.org',
  docs: 'https://globalfishingwatch.org/our-apis/documentation/docs/v3/events',
  licence: { name: 'CC BY-NC 4.0', url: 'https://creativecommons.org/licenses/by-nc/4.0/' },
  credit: 'Powered by Global Fishing Watch',
};

// A box around India's coasts and islands (Gujarat to Bengal, Lakshadweep, Andaman and Nicobar).
// It also covers neighbouring countries' ports; those are dropped by the anchorage flag.
const BOX = {
  type: 'Polygon',
  coordinates: [[[66, 5], [98, 5], [98, 25], [66, 25], [66, 5]]],
};

// ---------- command line

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const offlineFile = opt('--offline');
const outFile = opt('--out') ? new URL(`file:///${opt('--out').replace(/\\/g, '/')}`) : new URL('web/public/data/port-visits.json', ROOT);
const now = opt('--now') ? new Date(opt('--now')) : new Date();
const maxPages = Number(opt('--pages') ?? 40); // about 10,000 visits in 14 days = 20 pages of 500
const limit = Number(opt('--limit') ?? 500);
const testRun = args.includes('--test');

const ports = JSON.parse(readFileSync(PORTS, 'utf8')).ports;
const day = (d) => d.toISOString().slice(0, 10);

// ---------- ask GFW

let entries = [];
let complete = true;
let total = null;
if (offlineFile) {
  const a = JSON.parse(readFileSync(offlineFile, 'utf8'));
  entries = a.entries ?? [];
  total = a.total ?? entries.length;
  console.log(`Offline: ${offlineFile}`);
} else {
  const token = process.env.GFW_TOKEN;
  if (!token) throw new Error('GFW_TOKEN is not set: keeping the old file');
  const body = JSON.stringify({
    datasets: [DATASET],
    startDate: day(new Date(now.getTime() - DAYS * 86_400_000)),
    endDate: day(now),
    confidences: ['4'],
    geometry: BOX,
  });
  let offset = 0;
  for (let page = 0; ; page++) {
    if (page >= maxPages) {
      complete = false;
      break;
    }
    const res = await fetch(`${API}?offset=${offset}&limit=${limit}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
      body,
      signal: AbortSignal.timeout(120_000),
    });
    // Never print the token; the answer text is safe to show.
    if (!res.ok) throw new Error(`GFW: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    const a = await res.json();
    entries.push(...(a.entries ?? []));
    total = a.total ?? total;
    if (a.nextOffset == null || !(a.entries ?? []).length) break;
    offset = a.nextOffset;
    await new Promise((r) => setTimeout(r, 1000));
  }
}

// ---------- match visits to our ports

const km = (a, b) => {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return 6371 * Math.hypot(x, y);
};
const iso = (s) => new Date(s).toISOString().replace(/\.\d+Z$/, 'Z');

const byPort = new Map();
let foreign = 0;
let unmatched = 0;
let newest = 0; // newest end of a visit: GFW lists a visit only once the ship has left
let older = 0;
const since = now.getTime() - DAYS * 86_400_000;
for (const e of entries) {
  if (!(Date.parse(e.start) >= since)) {
    older++;
    continue;
  }
  const pv = e.port_visit ?? {};
  const anc = pv.intermediateAnchorage ?? pv.startAnchorage;
  if (!anc || typeof anc.lat !== 'number') continue;
  if (anc.flag !== 'IND') {
    foreign++;
    continue;
  }
  let best = null;
  let bestKm = MATCH_KM;
  for (const p of ports) {
    const k = km(anc, p);
    if (k <= bestKm) (best = p), (bestKm = k);
  }
  if (!best) {
    unmatched++;
    continue;
  }
  const end = Date.parse(e.end);
  if (Number.isFinite(end)) newest = Math.max(newest, end);
  if (!byPort.has(best.id)) byPort.set(best.id, []);
  byPort.get(best.id).push({
    ship: e.vessel?.name || null,
    arrived: iso(e.start),
    left: e.end ? iso(e.end) : null,
    hours: typeof pv.durationHrs === 'number' ? Math.round(pv.durationHrs) : null,
    anchorage: anc.name || anc.topDestination || null,
  });
}

// Ships LEAVING each day (India time), for the count and the chart in the card. GFW lists a visit only once
// the ship has left, so counting arrivals makes the last days look too quiet (ships that arrived then and are
// still in port are missing). Departures are complete for every whole day before the newest departure in the
// data: the 7 whole days (COUNT_DAYS) before that day. (GFW is about 3 days behind.)
const out = {};
const IST = 5.5 * 3600_000;
const DAY = 86_400_000;
const istDay = (t) => Math.floor((t + IST) / DAY); // day number in India time
const lastDay = newest ? istDay(newest) - 1 : 0;
const firstDay = lastDay - COUNT_DAYS + 1;
const dayStr = (d) => new Date(d * DAY).toISOString().slice(0, 10);
for (const [id, list] of byPort) {
  list.sort((a, b) => b.arrived.localeCompare(a.arrived));
  const perDay = Array(COUNT_DAYS).fill(0);
  for (const v of list) {
    if (!v.left) continue;
    const d = istDay(Date.parse(v.left)) - firstDay;
    if (d >= 0 && d < COUNT_DAYS) perDay[d]++;
  }
  out[id] = {
    visits7d: perDay.reduce((a, b) => a + b, 0),
    perDay,
    latest: list.slice(0, LATEST),
  };
}

const data = {
  _note:
    'Recent ship visits at India\'s ports for the Ports layer (pipeline/port-visits.mjs); do not edit by hand. ' +
    'Port visits worked out by Global Fishing Watch from AIS ship signals (high confidence only), matched to the nearest ' +
    `port within ${MATCH_KM} km by India Monitor. perDay = ships that left on each day (India time) from daysFrom to daysTo; visits7d = their sum. dataUntil = the newest departure. ` +
    'complete = false: not all pages were read, do not show.',
  sample: false,
  complete: complete && !testRun,
  test: testRun || undefined,
  generatedAt: new Date(now.getTime() + 5.5 * 3600_000).toISOString().replace(/\.\d+Z$/, '+05:30'),
  dataUntil: newest ? iso(newest) : null,
  // perDay[i] = ships that left on day i (India time) from daysFrom to daysTo, both included.
  daysFrom: newest ? dayStr(firstDay) : null,
  daysTo: newest ? dayStr(lastDay) : null,
  source: SOURCE,
  counts: { asked: total, read: entries.length, startedBefore: older, otherCountries: foreign, notMatched: unmatched },
  ports: out,
};
if (complete && byPort.size === 0) throw new Error('No recent port visits matched our ports: keeping the old file');
writeFileSync(outFile, JSON.stringify(data) + '\n');
console.log(
  `Port visits: read ${entries.length} of ${total ?? '?'} (${complete ? 'all' : 'NOT all'} pages); ` +
    `${older} started before the ${DAYS} days, ${foreign} at other countries' ports, ${unmatched} not near our ports; ${byPort.size} ports with visits. ` +
    `Wrote ${decodeURIComponent(outFile.pathname)}`,
);
