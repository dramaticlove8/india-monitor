// Internet outages job: where internet access in India is down or disrupted → web/public/data/outages.json
//
//   node pipeline/outages.mjs                   read both sources live and write the file
//   node pipeline/outages.mjs --offline <dir> [--out <file>] [--now <ISO time>]
//                                               test on files already on disk: <dir> holds
//                                               sflc-list.html, sflc-active.html (optional), sflc-<id>.html (entry pages) and
//                                               cloudflare.json (an API answer); a missing file = that source fails;
//                                               sflc-list-<n>.html (list page n, for the history),
//                                               cloudflare-traffic.json and cloudflare-anomalies.json (traffic trend)
//   node pipeline/outages.mjs --full-history    also read every page of the SFLC.in list (94 pages in Dec 2026,
//                                               about 3.7 MB, one every 1.5 s) to rebuild outages-history.json.
//                                               Without it, only new pages are read (usually just page 1).
//   node pipeline/outages.mjs --full-durations  also read the page of every history entry that has no length yet
//                                               (936 pages in Dec 2026, about 14 MB, one every 1.5 s, cached in
//                                               pipeline/.cache/sflc/). Without it, only new entries' pages are read.
//
// Sources (terms checked on each source's own pages, 28 Dec 2026; see docs/outage-sources.md):
//   - SFLC.in Internet Shutdowns Tracker (internetshutdowns.in): shutdowns ordered in India, with
//     state and district. CC BY-NC-SA 4.0 (sflc.in/terms-and-conditions). robots.txt allows all.
//     No API: the job reads page 1 of the public list (newest first), the list filtered to
//     "Active", and the pages of recent
//     entries, one at a time with a pause. Ended entries are saved in pipeline/.cache/sflc/
//     so they are read only once. Because of share-alike, outages.json is CC BY-NC-SA 4.0 too.
//   - SFLC.in history → web/public/data/outages-history.json: every entry on the list since 2012
//     (state, date listed, connection type, nature), plus SFLC.in's own year-by-year totals from the
//     list page. Kept between runs (the workflow restores it from the data branch).
//   - Cloudflare Radar traffic (netflows timeseries + verified traffic anomalies for India, 7 days):
//     a relative traffic line for the panel and the dips Cloudflare flagged. A dip is shown only as
//     "traffic lower than usual", never as a shutdown.
//   - Cloudflare Radar outage annotations (api.cloudflare.com/client/v4/radar/annotations/outages):
//     outages Cloudflare has confirmed, mostly per country and network. CC BY-NC 4.0
//     (developers.cloudflare.com/radar). Needs a free read-only API token in the environment
//     variable CLOUDFLARE_RADAR_TOKEN (a GitHub Actions secret; never in code). Without it this
//     source is skipped.
//
// Rules this job keeps:
//   - Never states a cause. Only the source's own wording (description, "Preventive"/"Reactive",
//     Cloudflare's own cause label) is copied, unchanged.
//   - A state is given only when the source names it. Cloudflare outages that name no state are
//     national or network notices.
//   - Keeps what is ongoing, or ended in the last 7 days. SFLC.in entries still marked "Active" more
//     than 14 days after they were listed (some date from 2021) get `stale: true`: the site shows
//     them greyed as "marked Active, not updated", never as "down now". If a source fails, its events from the
//     last run are kept and the failure is noted in `sources`.
// Uses only Node 20+ built-ins: no packages.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const USER_AGENT = 'IndiaMonitor-outages/0.1 (+https://github.com/dramaticlove8/india-monitor)';
const KEEP_DAYS = 7;
/** An SFLC.in entry still marked "Active" this long after it was listed is shown as "not updated" (greyed). */
const STALE_DAYS = 14;
const DAY = 86400000;
const SFLC_BASE = 'https://internetshutdowns.in';
const SFLC_LIST = `${SFLC_BASE}/india-shutdowns/`;
const SFLC_GAP_MS = 1500;
const CF_BASE = 'https://api.cloudflare.com/client/v4/radar';
/** SFLC.in entries still "Active" but listed more than a year ago leave the map: they stay in the history. */
const MAP_MAX_AGE_DAYS = 365;
const HISTORY_MAX_PAGES = 150;

const SOURCES = {
  sflc: {
    id: 'sflc',
    name: 'SFLC.in Internet Shutdowns Tracker',
    url: SFLC_LIST,
    licence: 'CC BY-NC-SA 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
    terms: 'https://sflc.in/terms-and-conditions/',
  },
  cloudflare: {
    id: 'cloudflare',
    name: 'Cloudflare Radar',
    url: 'https://radar.cloudflare.com/outage-center',
    licence: 'CC BY-NC 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
    terms: 'https://developers.cloudflare.com/radar/',
  },
};

// ---------- command line

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const toUrl = (p) => new URL(`file:///${p.replace(/\\/g, '/').replace(/^\/+/, '')}`);
const offlineDir = opt('--offline') ? toUrl(opt('--offline').replace(/[\\/]*$/, '/')) : null;
const outFile = opt('--out') ? toUrl(opt('--out')) : new URL('web/public/data/outages.json', ROOT);
const now = opt('--now') ? new Date(opt('--now')) : new Date();
const historyFile = opt('--history') ? toUrl(opt('--history')) : new URL('web/public/data/outages-history.json', ROOT);
const FULL_HISTORY = args.includes('--full-history');
const FULL_DURATIONS = args.includes('--full-durations');
const CACHE_ONLY = args.includes('--cache-only');
/** Entry pages read per normal run for the history (new entries, and recent ones without a length yet). */
const DURATION_PAGES_PER_RUN = 15;
const trafficFile = opt('--traffic-out') ? toUrl(opt('--traffic-out')) : new URL('web/public/data/outages-traffic.json', ROOT);
/**
 * The four big mobile companies, by their networks (AS numbers). Several AS numbers of one company are
 * asked together, so Cloudflare gives one line for the company.
 */
const COMPANIES = [
  { id: 'jio', name: 'Jio', asns: [55836] },
  { id: 'airtel', name: 'Airtel', asns: [9498, 45609, 24560] },
  { id: 'vi', name: 'Vi (Vodafone Idea)', asns: [38266, 55410] },
  { id: 'bsnl', name: 'BSNL', asns: [9829] },
];
const CACHE = new URL('pipeline/.cache/sflc/', ROOT);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- states

/** State names → code, from the site's own list, plus the other spellings SFLC.in uses. */
function loadStateNames() {
  const src = readFileSync(new URL('web/src/data/states.ts', ROOT), 'utf8');
  const map = new Map();
  for (const m of src.matchAll(/code: '([A-Z]{2})', name: \{ en: '([^']+)'/g)) map.set(norm(m[2]), m[1]);
  const EXTRA = {
    'jammu & kashmir': 'JK', 'j&k': 'JK', 'nct of delhi': 'DL', 'new delhi': 'DL', uttrakhand: 'UK', uttaranchal: 'UK',
    orissa: 'OD', pondicherry: 'PY', 'andaman & nicobar islands': 'AN', 'andaman and nicobar': 'AN',
    'dadra and nagar haveli': 'DH', 'daman and diu': 'DH',
  };
  for (const [k, v] of Object.entries(EXTRA)) map.set(k, v);
  return map;
}
function norm(s) {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}
const STATE_NAMES = loadStateNames();

/** Every state named in a free text (Cloudflare's `scope`), longest names first. */
function statesInText(text) {
  if (!text) return [];
  let rest = ` ${text.toLowerCase()} `;
  const found = new Set();
  for (const [name, code] of [...STATE_NAMES].sort((a, b) => b[0].length - a[0].length)) {
    const re = new RegExp(`(^|[^a-z])${name.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')}(?=$|[^a-z])`);
    if (re.test(rest)) {
      found.add(code);
      rest = rest.replace(re, '$1 ');
    }
  }
  return [...found];
}

// ---------- small HTML helpers

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—' };
function text(html) {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
/** "13 Dec 2026" or "13 Dec 2026 17:00", India time (SFLC.in gives no zone; it is an Indian site). */
function parseIst(s) {
  const m = s?.match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (!m || MONTHS[m[2].toLowerCase()] === undefined) return null;
  const utc = Date.UTC(+m[3], MONTHS[m[2].toLowerCase()], +m[1], +(m[4] ?? 0), +(m[5] ?? 0)) - 5.5 * 3600000;
  return new Date(utc);
}

// ---------- SFLC.in

async function getText(url) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

/** Rows of the list page: [{id, path, state, districts, network, nature, published, status, orderUrl, description}] */
function readList(html) {
  const rows = [];
  const re = /<tr class="expandable-row"[^>]*>([\s\S]*?)<\/tr>\s*<tr class="description-row"[^>]*>([\s\S]*?)<\/tr>/g;
  for (const m of html.matchAll(re)) {
    const cells = [...m[1].matchAll(/<td>([\s\S]*?)<\/td>/g)].map((c) => c[1]);
    const link = cells[0]?.match(/href="(\/india-shutdowns\/(\d+)\/[^"]*)"/);
    if (!link || cells.length < 7) continue;
    const order = cells[6].match(/href="([^"]+)"/);
    rows.push({
      id: link[2],
      path: link[1],
      state: text(cells[0]),
      districts: text(cells[1]),
      network: text(cells[2]),
      nature: text(cells[3]),
      published: text(cells[4]),
      status: text(cells[5]),
      orderUrl: order ? new URL(order[1], SFLC_BASE).href : null,
      description: text(m[2]),
    });
  }
  return rows;
}

/** From an entry page: the shutdown window and duration, exactly as written. */
/** SFLC.in's "District(s)" as a plain comma list (a few entries are written like ['A', 'B']). */
function cleanDistricts(v) {
  return v.replace(/[[\]'"]/g, ' ').split(',').map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => x && x !== '-').join(', ');
}

function readEntry(html) {
  const field = (label) => {
    const m = html.match(new RegExp(`<th>\\s*${label}\\s*</th>\\s*<td>([\\s\\S]*?)</td>`, 'i'));
    return m ? text(m[1]) : '';
  };
  const window = field('Shutdown Window');
  const [from, to] = window.split(/\s+-\s+/);
  // Some entries have no times at all ("- - Present"): then there is no window to show.
  const hasTime = /\d/.test(window);
  // The official order, when SFLC.in links one (a PDF it hosts under /media/).
  const src = html.match(/<th>\s*Source\s*<\/th>\s*<td>([\s\S]*?)<\/td>/i)?.[1] ?? '';
  const order = src.match(/href="(\/media\/[^"]+\.pdf)"/i)?.[1] ?? null;
  return { window: hasTime ? window : '', from: hasTime ? from?.trim() || '' : '', to: hasTime ? to?.trim() || '' : '', duration: field('Duration \\(hours\\)'), status: field('Status'), districts: cleanDistricts(field('District\\(s\\)')), order };
}

async function entryPage(row, live, stale) {
  const name = `sflc-${row.id}.html`;
  if (offlineDir) {
    const f = new URL(name, offlineDir);
    return existsSync(f) ? readFileSync(f, 'utf8') : null;
  }
  // The cache name includes the status, so an entry is read again when SFLC.in changes it to "Ended".
  const cached = new URL(`sflc-${row.id}-${/active/i.test(row.status) ? 'active' : 'ended'}.html`, CACHE);
  if (existsSync(cached)) return readFileSync(cached, 'utf8');
  await sleep(SFLC_GAP_MS);
  const html = await getText(new URL(row.path, SFLC_BASE).href);
  // Ended entries do not change any more, and old "Active" ones have not been updated in weeks,
  // so both are kept; recent active ones are read again next time.
  if (!/active/i.test(row.status) || stale) {
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(cached, html);
  }
  live.fetched++;
  return html;
}

let sflcPage1 = null;

async function fromSflc() {
  const live = { fetched: 0 };
  let html;
  if (offlineDir) {
    const f = new URL('sflc-list.html', offlineDir);
    if (!existsSync(f)) throw new Error('sflc-list.html not found');
    html = readFileSync(f, 'utf8');
  } else {
    html = await getText(SFLC_LIST);
    live.fetched++;
  }
  sflcPage1 = html;
  const rows = readList(html);
  if (!rows.length) throw new Error('no rows found on the list page (page layout changed?)');
  // Older entries still marked active are not on page 1: SFLC.in's own "Active" filter lists them.
  let activeHtml = null;
  if (offlineDir) {
    const f = new URL('sflc-active.html', offlineDir);
    if (existsSync(f)) activeHtml = readFileSync(f, 'utf8');
  } else {
    await sleep(SFLC_GAP_MS);
    activeHtml = await getText(`${SFLC_LIST}?status=active`);
    live.fetched++;
  }
  if (activeHtml) for (const r of readList(activeHtml)) if (!rows.some((x) => x.id === r.id)) rows.push(r);
  const events = [];
  const cutoff = now.getTime() - KEEP_DAYS * DAY;
  for (const row of rows) {
    const published = parseIst(row.published);
    const active = /active/i.test(row.status);
    // The list is newest first. Entries published more than 60 days ago can only matter if still active.
    if (!active && published && published.getTime() < now.getTime() - 60 * DAY) continue;
    // Still "Active" but listed over a year ago: not shown on the map any more (it is in the history).
    if (active && published && published.getTime() < now.getTime() - MAP_MAX_AGE_DAYS * DAY) continue;
    const stale = active && !!published && published.getTime() < now.getTime() - STALE_DAYS * DAY;
    const page = await entryPage(row, live, stale);
    const entry = page ? readEntry(page) : { window: '', from: '', to: '', duration: '', status: '' };
    // Start time only from the shutdown window. Without one, only the date it was listed is known.
    const start = parseIst(entry.from);
    const end = active ? null : parseIst(entry.to);
    const ongoing = active || /active/i.test(entry.status);
    // Keep: ongoing, or ended in the last 7 days. With no end time, the published date decides.
    const lastSeen = end ?? (ongoing ? now : published);
    if (!ongoing && (!lastSeen || lastSeen.getTime() < cutoff)) continue;
    const code = STATE_NAMES.get(norm(row.state));
    events.push({
      id: `sflc-${row.id}`,
      source: 'sflc',
      kind: 'shutdown',
      scope: code ? 'state' : 'national',
      states: code ? [code] : [],
      stateText: row.state,
      places: row.districts && !/^na$/i.test(row.districts) ? row.districts : null,
      start: start?.toISOString() ?? null,
      end: end?.toISOString() ?? null,
      listedOn: published ? new Date(published.getTime() + 5.5 * 3600000).toISOString().slice(0, 10) : null, // the date in India
      ongoing,
      // Still "Active" at SFLC.in, but listed more than 14 days ago and not updated since: shown greyed.
      stale: ongoing && stale,
      windowText: entry.window || null,
      durationText: entry.duration || null,
      network: row.network && !/^na$/i.test(row.network) ? row.network : null,
      nature: row.nature || null,
      cause: null,
      text: row.description,
      url: new URL(row.path, SFLC_BASE).href,
      orderUrl: row.orderUrl,
    });
  }
  console.log(`SFLC.in: ${rows.length} rows on page 1, ${live.fetched} pages read, ${events.length} kept`);
  return events;
}

// ---------- Cloudflare Radar

const CF_TYPES = new Set(['NATIONWIDE', 'REGIONAL', 'NETWORK', 'PLATFORM']);

/** One Cloudflare Radar API answer (or, with --offline, the file standing in for it). */
async function cfGet(path, offlineName) {
  let body;
  if (offlineDir) {
    const f = new URL(offlineName, offlineDir);
    if (!existsSync(f)) throw new Error(`${offlineName} not found`);
    body = JSON.parse(readFileSync(f, 'utf8'));
  } else {
    const token = process.env.CLOUDFLARE_RADAR_TOKEN;
    if (!token) throw new Error('skipped: no CLOUDFLARE_RADAR_TOKEN');
    const res = await fetch(`${CF_BASE}${path}`, { headers: { Authorization: `Bearer ${token}`, 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    body = await res.json();
  }
  if (body.success === false) throw new Error(`API error: ${JSON.stringify(body.errors ?? []).slice(0, 200)}`);
  return body;
}

const asnName = (d) => (d?.name ? `${d.name} (AS${d.asn})` : `AS${d.asn}`);

/** One netflows answer → [[time, 0–1], …] (hourly, 7 days). */
function seriesPoints(answer) {
  const r = answer.result ?? {};
  const s = r.serie_0 ?? Object.values(r).find((v) => v && Array.isArray(v.timestamps));
  if (!s || !Array.isArray(s.timestamps) || !Array.isArray(s.values)) throw new Error('no time series in the traffic answer');
  const points = [];
  s.timestamps.forEach((t, i) => {
    const v = Number(s.values[i]);
    const d = new Date(t);
    if (Number.isFinite(v) && !Number.isNaN(d.getTime())) points.push([d.toISOString(), Math.round(v * 1000) / 1000]);
  });
  if (points.length < 24) throw new Error(`only ${points.length} traffic points`);
  return points;
}
const NETFLOWS = '/netflows/timeseries?dateRange=7d&aggInterval=1h&normalization=MIN0_MAX&format=json';

/** India's internet traffic over 7 days (relative, 0–1), per mobile company, and the dips Cloudflare verified. */
async function trafficFromCloudflare() {
  const points = seriesPoints(await cfGet(`${NETFLOWS}&location=IN`, 'cloudflare-traffic.json'));
  // Per company: one line each. A company that fails is left out; the rest still show.
  const networks = [];
  for (const c of COMPANIES) {
    try {
      await sleep(300);
      networks.push({ id: c.id, name: c.name, asns: c.asns, points: seriesPoints(await cfGet(`${NETFLOWS}&asn=${c.asns.join(',')}`, `cloudflare-traffic-${c.id}.json`)) });
    } catch (err) {
      console.log(`Cloudflare traffic ${c.name}: ${String(err.message ?? err)}`);
    }
  }
  await sleep(500);
  const an = await cfGet('/traffic_anomalies?location=IN&dateRange=7d&status=VERIFIED&limit=50&format=json', 'cloudflare-anomalies.json');
  const dips = [];
  for (const a of an.result?.trafficAnomalies ?? []) {
    const loc = a.locationDetails?.code ?? a.asnDetails?.location?.code ?? null;
    if (loc && String(loc).toUpperCase() !== 'IN') continue;
    if (!a.startDate) continue;
    dips.push({
      start: new Date(a.startDate).toISOString(),
      end: a.endDate ? new Date(a.endDate).toISOString() : null,
      type: a.type || null,
      network: a.asnDetails ? asnName(a.asnDetails) : null,
      region: a.originDetails?.name || null,
    });
  }
  dips.sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
  console.log(`Cloudflare traffic: ${points.length} points, ${networks.length}/${COMPANIES.length} companies, ${dips.length} verified dips`);
  return { points, dips, networks };
}

/**
 * Traffic per state: Cloudflare's regions for India (GeoNames ADM1 ids from /radar/geolocations), one
 * netflows line each. Written to outages-traffic.json (values only, hourly from `start`), read by the
 * Internet panel's chooser and the state pages. States Cloudflare has no line for are left out.
 */
async function stateTrafficFromCloudflare() {
  const geo = await cfGet('/geolocations?location=IN&limit=100&format=json', 'cloudflare-geolocations.json');
  const regions = (geo.result?.geolocations ?? []).filter((g) => g.type === 'ADM1' && g.geoId);
  if (!regions.length) throw new Error('Cloudflare lists no regions for India');
  const states = {};
  const unmatched = [];
  let start = null;
  for (const g of regions) {
    const code = STATE_NAMES.get(norm(g.name ?? '')) ?? statesInText(g.name)[0];
    if (!code) {
      unmatched.push(g.name);
      continue;
    }
    try {
      await sleep(300);
      const pts = seriesPoints(await cfGet(`${NETFLOWS}&geoId=${g.geoId}`, `cloudflare-traffic-geo-${g.geoId}.json`));
      start ??= pts[0][0];
      // Align on the shared start hour: values only, one per hour (null where an hour is missing).
      const t0 = Date.parse(start);
      const vals = [];
      for (const [tm, v] of pts) {
        const i = Math.round((Date.parse(tm) - t0) / 3600000);
        if (i >= 0 && i < 24 * 8) vals[i] = v;
      }
      states[code] = { name: g.name, geoId: String(g.geoId), values: Array.from(vals, (v) => (v === undefined ? null : v)) };
    } catch (err) {
      console.log(`  ${g.name}: ${String(err.message ?? err)}`);
    }
  }
  if (!Object.keys(states).length) throw new Error('no state line could be read');
  console.log(`Cloudflare state traffic: ${Object.keys(states).length} states${unmatched.length ? `; not matched: ${unmatched.join(', ')}` : ''}`);
  return { start, stepMinutes: 60, states };
}

async function fromCloudflare() {
  const body = await cfGet(`/annotations/outages?location=IN&dateRange=${KEEP_DAYS}d&limit=100&format=json`, 'cloudflare.json');
  const list = body.result?.annotations ?? [];
  const cutoff = now.getTime() - KEEP_DAYS * DAY;
  const events = [];
  for (const a of list) {
    const locs = (a.locations ?? []).map((l) => String(l).toUpperCase());
    if (locs.length && !locs.includes('IN')) continue;
    const end = a.endDate ? new Date(a.endDate) : null;
    if (end && end.getTime() < cutoff) continue;
    const type = CF_TYPES.has(a.outage?.outageType) ? a.outage.outageType : null;
    const states = statesInText(a.scope);
    const networks = (a.asnsDetails ?? []).map(asnName);
    events.push({
      id: `cf-${a.id}`,
      source: 'cloudflare',
      kind: 'outage',
      scope: states.length ? 'state' : type === 'NETWORK' || type === 'PLATFORM' ? 'network' : 'national',
      states,
      stateText: a.scope || null,
      places: null,
      start: a.startDate ? new Date(a.startDate).toISOString() : null,
      end: end?.toISOString() ?? null,
      ongoing: !end,
      windowText: null,
      durationText: null,
      network: networks.length ? networks.join(', ') : null,
      outageType: type,
      nature: null,
      // Cloudflare's own label, copied as given (e.g. GOVERNMENT_DIRECTED, POWER_OUTAGE, UNKNOWN).
      cause: a.outage?.outageCause || null,
      text: a.description || '',
      url: a.linkedUrl || SOURCES.cloudflare.url,
      orderUrl: null,
    });
  }
  console.log(`Cloudflare Radar: ${list.length} annotations, ${events.length} kept`);
  return events;
}

/** Cloudflare's confirmed outages for India over the last 12 months (its own words and labels only). */
async function pastFromCloudflare() {
  const start = new Date(now.getTime() - 365 * DAY).toISOString().slice(0, 19) + 'Z';
  const body = await cfGet(`/annotations/outages?location=IN&dateStart=${start}&limit=500&format=json`, 'cloudflare-past.json');
  const list = body.result?.annotations ?? [];
  const past = [];
  for (const a of list) {
    const locs = (a.locations ?? []).map((l) => String(l).toUpperCase());
    if (locs.length && !locs.includes('IN')) continue;
    past.push({
      id: `cf-${a.id}`,
      start: a.startDate ? new Date(a.startDate).toISOString() : null,
      end: a.endDate ? new Date(a.endDate).toISOString() : null,
      scope: a.scope || null,
      states: statesInText(a.scope),
      networks: (a.asnsDetails ?? []).map(asnName),
      type: CF_TYPES.has(a.outage?.outageType) ? a.outage.outageType : null,
      cause: a.outage?.outageCause || null,
      text: a.description || '',
      url: a.linkedUrl || null,
    });
  }
  past.sort((x, y) => Date.parse(y.start ?? 0) - Date.parse(x.start ?? 0));
  console.log(`Cloudflare past outages: ${past.length} in the last 12 months`);
  return past;
}

/** Cloudflare's speed-test summary for India (median download/upload in Mbps, latency and jitter in ms). */
async function qualityFromCloudflare() {
  const body = await cfGet('/quality/speed/summary?location=IN&format=json', 'cloudflare-quality.json');
  const sum = body.result?.summary_0 ?? {};
  const num = (k) => (sum[k] !== undefined && Number.isFinite(Number(sum[k])) ? Math.round(Number(sum[k]) * 10) / 10 : null);
  const q = {
    download: num('bandwidthDownload'),
    upload: num('bandwidthUpload'),
    latency: num('latencyIdle'),
    latencyLoaded: num('latencyLoaded'),
    jitter: num('jitterIdle'),
    from: body.result?.meta?.dateRange?.[0]?.startTime ?? null,
    to: body.result?.meta?.dateRange?.[0]?.endTime ?? null,
  };
  if (q.download === null && q.latency === null) throw new Error('no speed figures in the answer');
  console.log(`Cloudflare quality: ${q.download} Mbps down, ${q.upload} up, ${q.latency} ms`);
  return q;
}

// ---------- main

let previous = null;
try {
  previous = JSON.parse(readFileSync(outFile, 'utf8'));
} catch {
  /* first run */
}

const sources = [];
const events = [];
for (const [id, run] of [['sflc', fromSflc], ['cloudflare', fromCloudflare]]) {
  const info = { ...SOURCES[id], ok: true, checkedAt: now.toISOString() };
  try {
    events.push(...(await run()));
  } catch (err) {
    info.ok = false;
    info.error = String(err.message ?? err);
    console.log(`${SOURCES[id].name}: ${info.error}`);
    // Keep this source's events from the last real run (never sample ones), still within 7 days.
    if (previous && previous.sample === false) {
      const keep = (previous.events ?? []).filter((e) => e.source === id && (e.ongoing || (e.end && Date.parse(e.end) >= now.getTime() - KEEP_DAYS * DAY)));
      events.push(...keep);
      const prevInfo = (previous.sources ?? []).find((s) => s.id === id);
      if (prevInfo?.ok) info.checkedAt = prevInfo.checkedAt;
      if (keep.length) console.log(`  kept ${keep.length} from the last run`);
    }
  }
  sources.push(info);
}

// ---------- SFLC.in history

/** SFLC.in's own chart numbers, embedded in the list page as JSON. */
function chartData(html, id) {
  const m = html.match(new RegExp(`<script id="${id}" type="application/json">([\\s\\S]*?)</script>`));
  if (!m) return null;
  try {
    const j = JSON.parse(m[1]);
    if (Array.isArray(j.labels) && Array.isArray(j.values) && j.labels.length === j.values.length) return j.labels.map((l, i) => [String(l), Number(j.values[i])]);
  } catch {
    /* layout changed */
  }
  return null;
}
const clean = (v) => (v && !/^na$/i.test(v) ? v : null);
/**
 * One history row: [id, state code or null, state as written, date listed (India), connection, nature, hours].
 * hours (7th value): the shutdown's length as SFLC.in gives it ("Duration (hours)", else worked out from its
 * window); null = the page was read but gives no length; missing = the page has not been read yet.
 * order (8th): the path of the order PDF SFLC.in hosts (/media/...), or null. districts (9th): SFLC.in's
 * "District(s)" as written, or null. A row shorter than 9 has not had its page read since these were added.
 */
function histRow(r) {
  const p = parseIst(r.published);
  return [Number(r.id), STATE_NAMES.get(norm(r.state)) ?? null, r.state, p ? new Date(p.getTime() + 5.5 * 3600000).toISOString().slice(0, 10) : null, clean(r.network), clean(r.nature)];
}

/** The length in hours from an entry page, or null. Only SFLC.in's own figures: its duration, else its window. */
function hoursOf(entry) {
  const d = entry.duration || '';
  let m = d.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/i);
  if (m) return Number(m[1]);
  m = d.match(/(\d+(?:\.\d+)?)\s*days?\b/i);
  if (m) return Number(m[1]) * 24;
  if (/^\s*\d+(?:\.\d+)?\s*$/.test(d)) return Number(d);
  const a = parseIst(entry.from);
  const b = /present/i.test(entry.to || '') ? null : parseIst(entry.to);
  if (a && b && b > a && b - a < 400 * DAY) return Math.round(((b - a) / 3600000) * 10) / 10;
  return null;
}

/** An entry's own page, for the history (cached; SFLC.in redirects /india-shutdowns/<id>/x/ to the right address). */
async function historyEntryPage(id) {
  if (offlineDir) {
    const f = new URL(`sflc-${id}.html`, offlineDir);
    return existsSync(f) ? readFileSync(f, 'utf8') : null;
  }
  const cached = new URL(`hist-${id}.html`, CACHE);
  if (existsSync(cached)) return readFileSync(cached, 'utf8');
  await sleep(SFLC_GAP_MS);
  const html = await getText(`${SFLC_LIST}${id}/x/`);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(cached, html);
  return html;
}

async function buildHistory(page1) {
  let prev = null;
  try {
    prev = JSON.parse(readFileSync(historyFile, 'utf8'));
    if (prev.sample !== false) prev = null;
  } catch {
    /* first run */
  }
  const known = new Map((prev?.rows ?? []).map((r) => [r[0], r]));
  const pages = Number(page1.match(/Page \d+ of (\d+)/)?.[1]) || 1;
  const total = Number(page1.match(/Showing ([\d,]+) events/)?.[1]?.replace(/,/g, '')) || null;
  const full = FULL_HISTORY || !prev;
  const add = (html) => {
    let fresh = 0;
    for (const r of readList(html)) {
      const id = Number(r.id);
      const old = known.get(id);
      if (!old) fresh++;
      const row = histRow(r);
      if (old && old.length > 6) row.push(...old.slice(6, 9)); // keep the length, order and districts already read
      known.set(id, row);
    }
    return fresh;
  };
  let fresh = add(page1);
  let read = 1;
  for (let p = 2; p <= Math.min(pages, HISTORY_MAX_PAGES); p++) {
    if (!full && fresh === 0) break; // the last page read had nothing new: the rest is known
    let html = null;
    if (offlineDir) {
      const f = new URL(`sflc-list-${p}.html`, offlineDir);
      if (!existsSync(f)) break;
      html = readFileSync(f, 'utf8');
    } else {
      await sleep(SFLC_GAP_MS);
      html = await getText(`${SFLC_LIST}?page=${p}`);
    }
    read++;
    fresh = add(html);
  }
  const rows = [...known.values()].sort((a, b) => b[0] - a[0]);
  // Lengths: read the pages of entries without one. Normally only new entries (and those listed in the last
  // 30 days whose page gave no length yet); with --full-durations, every entry not read before.
  const recent = new Date(now.getTime() - 30 * DAY).toISOString().slice(0, 10);
  const todo = rows.filter((r) => r.length < 9 || (r[6] === null && r[3] && r[3] >= recent));
  // --cache-only: fill from pages already saved on this computer, never fetching (used once to add orders and districts).
  const batch = FULL_DURATIONS ? todo : CACHE_ONLY ? todo.filter((r) => existsSync(new URL(`hist-${r[0]}.html`, CACHE))) : todo.slice(0, DURATION_PAGES_PER_RUN);
  let pagesRead = 0;
  for (const r of batch) {
    try {
      const html = await historyEntryPage(r[0]);
      if (!html) continue;
      const e = readEntry(html);
      r.length = 6;
      r.push(hoursOf(e), e.order, e.districts || null);
      pagesRead++;
    } catch (err) {
      console.log(`  entry ${r[0]}: ${String(err.message ?? err)}`);
      if (!FULL_DURATIONS) break; // try again next run
    }
  }
  if (pagesRead) console.log(`SFLC.in history: ${pagesRead} entry pages read for lengths, ${rows.filter((r) => r.length < 9).length} still without`);
  const out = {
    sample: false,
    generatedAt: now.toISOString(),
    licence: SOURCES.sflc.licence,
    credit: 'SFLC.in Internet Shutdowns Tracker (CC BY-NC-SA 4.0)',
    source: { name: SOURCES.sflc.name, url: SFLC_LIST, licenceUrl: SOURCES.sflc.licenceUrl, terms: SOURCES.sflc.terms },
    // SFLC.in's own totals, as shown on its list page.
    total,
    yearTotals: chartData(page1, 'year-graph-data') ?? prev?.yearTotals ?? null,
    topStates: chartData(page1, 'state-graph-data') ?? prev?.topStates ?? null,
    // Our copy of the list: complete when it holds (nearly) every entry SFLC.in counts.
    complete: total ? rows.length >= total * 0.98 : false,
    columns: ['id', 'state', 'stateText', 'listedOn', 'connection', 'nature', 'hours', 'order', 'districts'],
    orderBase: SFLC_BASE,
    rows,
  };
  writeFileSync(historyFile, `${JSON.stringify(out)}\n`);
  console.log(`SFLC.in history: ${read} list pages read, ${rows.length} entries (SFLC.in counts ${total ?? '?'})`);
}

if (sflcPage1) {
  try {
    await buildHistory(sflcPage1);
  } catch (err) {
    console.log(`SFLC.in history: ${String(err.message ?? err)} (previous file kept)`);
  }
}

// ---------- Cloudflare traffic

let traffic = { ok: true, checkedAt: now.toISOString(), points: [], dips: [], networks: [] };
try {
  traffic = { ...traffic, ...(await trafficFromCloudflare()) };
} catch (err) {
  const error = String(err.message ?? err);
  console.log(`Cloudflare traffic: ${error}`);
  const p = previous?.sample === false ? previous.traffic : null;
  // Keep the last good line (with its own time) so the panel can say how old it is.
  traffic = p?.points?.length ? { ...p, ok: false, error } : { ok: false, error, checkedAt: now.toISOString(), points: [], dips: [], networks: [] };
}

// ---------- Cloudflare extras (own file, so outages.json stays small): traffic per state, past outages, quality.
// Each part is kept from the last file when a run cannot read it; each carries its own time.

let extra = null;
try {
  extra = JSON.parse(readFileSync(trafficFile, 'utf8'));
  if (extra.sample !== false) extra = null;
} catch {
  /* first run */
}
extra = { ...(extra ?? {}), sample: false, licence: SOURCES.cloudflare.licence, credit: 'Cloudflare Radar (CC BY-NC 4.0)' };
let extraOk = false;
try {
  const st = await stateTrafficFromCloudflare();
  Object.assign(extra, { generatedAt: now.toISOString(), ok: true, note: 'Relative traffic per state: 1 = the busiest hour of these 7 days in that state. Not user counts. A dip is not proof of a shutdown.', ...st });
  extraOk = true;
} catch (err) {
  console.log(`Cloudflare state traffic: ${String(err.message ?? err)}${extra.states ? ' (previous kept)' : ''}`);
}
try {
  extra.past = { checkedAt: now.toISOString(), items: await pastFromCloudflare() };
  extraOk = true;
} catch (err) {
  console.log(`Cloudflare past outages: ${String(err.message ?? err)}${extra.past ? ' (previous kept)' : ''}`);
}
try {
  extra.quality = { checkedAt: now.toISOString(), ...(await qualityFromCloudflare()) };
  extraOk = true;
} catch (err) {
  console.log(`Cloudflare quality: ${String(err.message ?? err)}${extra.quality ? ' (previous kept)' : ''}`);
}
if (extraOk) writeFileSync(trafficFile, `${JSON.stringify(extra)}\n`);

events.sort((a, b) => Number(b.ongoing) - Number(a.ongoing) || (Date.parse(b.start ?? b.listedOn ?? 0) || 0) - (Date.parse(a.start ?? a.listedOn ?? 0) || 0));

const out = {
  sample: false,
  generatedAt: now.toISOString(),
  windowDays: KEEP_DAYS,
  licence: 'CC BY-NC-SA 4.0 (because SFLC.in data is share-alike); Cloudflare Radar data CC BY-NC 4.0',
  credit: 'SFLC.in Internet Shutdowns Tracker (CC BY-NC-SA 4.0); Cloudflare Radar (CC BY-NC 4.0)',
  sources,
  events,
  traffic,
};
writeFileSync(outFile, `${JSON.stringify(out, null, 1)}\n`);
console.log(`Wrote ${events.length} events to ${outFile.pathname}`);
