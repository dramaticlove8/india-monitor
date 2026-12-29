// Elections job: state assembly terms, announced polls and the latest results → web/public/data/elections.json
//
//   node pipeline/elections.mjs                     read ECI live and write the file
//   node pipeline/elections.mjs --offline <dir> [--out <file>] [--now <ISO time>]
//                                                   test on saved ECI answers: <dir> holds terms.json,
//                                                   acstate.json, ac-<year>-<ECI state code>.json, bye-<year>.json
//                                                   (a missing file = that part fails)
//
// Source: Election Commission of India (www.eci.gov.in). Terms checked 28 Dec 2026: see docs/election-sources.md.
// robots.txt allows all. The job reads a handful of small JSON answers that ECI's own pages use,
// one at a time with a pause, on the 3-hourly run:
//   - get-election-data?page_seo_name=term-of-houses   "Terms of the Houses": each assembly's term and seats
//   - get-ac-election-state                            which states had or have a general assembly election, by year
//   - get-ac-election-details?iYear=&st_code=&election_id=3   the schedule (per phase) of one of those
//   - get-bye-election-details?iyear=                  bye-election schedules of a year
// and, on results.eci.gov.in, the front page and the current round's party pages (see liveResults below).
//   --results-offline <dir>   test the results-site part on saved pages (root.htm, index.htm, partywiseresult-*.htm)
// Results (seats won by party in each assembly's latest general election) come from
// pipeline/election-results.json, made by hand with pipeline/election-results.mjs from ECI's Statistical Reports.
//
// Rules this job keeps:
//   - Only ECI's own dates, numbers and wording. Party names exactly as ECI writes them.
//   - Never says who governs, who is allied, or who may win. No party colours (ECI publishes none).
//   - A state is linked to a bye-election only when ECI's title names the state.
//   - If ECI fails, the parts from the last run are kept and the failure is noted in `sources`.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_DEFAULT = join(HERE, '..', 'web', 'public', 'data', 'elections.json');
const RESULTS = join(HERE, 'election-results.json');
const API = 'https://www.eci.gov.in/eci-backend/public/api';
const USER_AGENT = 'IndiaMonitor-elections/0.1 (+https://github.com/dramaticlove8/india-monitor)';
/** Polls stay on the map this many days after counting, as "result declared". */
const RECENT_DAYS = 30;

// ECI state codes → our state codes.
const ECI_CODE = {
  S01: 'AP', S02: 'AR', S03: 'AS', S04: 'BR', S05: 'GA', S06: 'GJ', S07: 'HR', S08: 'HP', S10: 'KA', S11: 'KL',
  S12: 'MP', S13: 'MH', S14: 'MN', S15: 'ML', S16: 'MZ', S17: 'NL', S18: 'OD', S19: 'PB', S20: 'RJ', S21: 'SK',
  S22: 'TN', S23: 'TR', S24: 'UP', S25: 'WB', S26: 'CG', S27: 'JH', S28: 'UK', S29: 'TS',
  U01: 'AN', U02: 'CH', U03: 'DH', U05: 'DL', U06: 'LD', U07: 'PY', U08: 'JK', U09: 'LA',
};
// State names as ECI writes them (in tables and titles) → our codes. Lower case, "&" written "and".
const NAMES = {
  'andhra pradesh': 'AP', 'arunachal pradesh': 'AR', assam: 'AS', bihar: 'BR', chhattisgarh: 'CG', chhatisgarh: 'CG',
  goa: 'GA', gujarat: 'GJ', haryana: 'HR', 'himachal pradesh': 'HP', jharkhand: 'JH', karnataka: 'KA', kerala: 'KL',
  'madhya pradesh': 'MP', maharashtra: 'MH', manipur: 'MN', meghalaya: 'ML', mizoram: 'MZ', nagaland: 'NL',
  'nct delhi': 'DL', 'nct of delhi': 'DL', delhi: 'DL', odisha: 'OD', puducherry: 'PY', punjab: 'PB', rajasthan: 'RJ',
  sikkim: 'SK', 'tamil nadu': 'TN', telangana: 'TS', tripura: 'TR', 'uttar pradesh': 'UP', uttarakhand: 'UK',
  'ut of jammu and kashmir': 'JK', 'jammu and kashmir': 'JK', 'west bengal': 'WB',
};
const norm = (s) => s.toLowerCase().replace(/&amp;/g, '&').replace(/&/g, 'and').replace(/\s+/g, ' ').trim();

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const offlineDir = opt('--offline');
const outFile = opt('--out') ?? OUT_DEFAULT;
const now = opt('--now') ? new Date(opt('--now')) : new Date();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One ECI answer: from the API, or from a saved file in --offline mode. */
async function get(path, file) {
  if (offlineDir) {
    const p = join(offlineDir, file);
    if (!existsSync(p)) throw new Error(`offline: no ${file}`);
    return JSON.parse(readFileSync(p, 'utf8'));
  }
  await sleep(1500);
  const res = await fetch(`${API}/${path}`, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  const j = await res.json();
  if (!j || j.success === false) throw new Error(`${path}: ECI answered without success`);
  return j;
}

/** "21.05.2026" → "2026-05-21" */
const isoDate = (d) => { const m = d.match(/^(\d{2})\.(\d{2})\.(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const ymd = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d ?? '') ? d : null);

/** "Terms of the Houses" table → { code: { termFrom, termTo, seats } } */
function parseTerms(j) {
  const html = j?.cmsPagesData?.page_content ?? '';
  const out = {};
  for (const m of html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const cells = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) => x[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim());
    if (!/^\d+$/.test(cells[0] ?? '')) continue;
    const code = NAMES[norm(cells[1] ?? '')];
    if (!code) continue;
    // Some rows keep an older term in hidden cells (Delhi): the last two dates are the current term.
    const dates = cells.map(isoDate).filter(Boolean);
    if (dates.length < 2) continue;
    const lastDate = cells.map(isoDate).lastIndexOf(dates[dates.length - 1]);
    const nums = cells.slice(lastDate + 1).map((c) => Number(c));
    out[code] = { termFrom: dates[dates.length - 2], termTo: dates[dates.length - 1], seats: Number.isFinite(nums[1]) ? nums[1] : null };
  }
  if (Object.keys(out).length < 28) throw new Error(`terms: only ${Object.keys(out).length} assemblies found`);
  return out;
}

function phaseOf(x) {
  return {
    phase: typeof x.phase === 'number' ? x.phase : null,
    notification: ymd(x.date_of_gazette_notification),
    lastNomination: ymd(x.last_date_of_nominations),
    poll: ymd(x.date_of_poll),
    counting: ymd(x.date_of_counting),
    completeBy: ymd(x.date_before_which_election_shall_be_completed),
  };
}

/** Last counting day of a poll (or the date by which it must be completed). */
const endOf = (p) => p.phases.map((x) => x.counting ?? x.completeBy).filter(Boolean).sort().pop() ?? null;
const keep = (p) => { const e = endOf(p); return !e || Date.parse(e) >= now.getTime() - RECENT_DAYS * 86400000; };

async function generalPolls() {
  const states = (await get('get-ac-election-state', 'acstate.json')).message ?? {};
  const year = now.getUTCFullYear();
  const polls = [];
  for (const y of Object.keys(states).filter((y) => Number(y) >= year - 1).sort()) {
    for (const st of Object.keys(states[y])) {
      const code = ECI_CODE[st];
      if (!code) continue;
      const j = await get(`get-ac-election-details?iYear=${y}&st_code=${st}&election_id=3`, `ac-${y}-${st}.json`);
      const rows = Array.isArray(j.message) ? j.message : [];
      if (!rows.length) continue;
      const p = {
        id: `ac-${y}-${code}`,
        kind: 'general',
        title: rows[0].election_title ?? null,
        states: [code],
        phases: rows.map(phaseOf).sort((a, b) => (a.phase ?? 0) - (b.phase ?? 0)),
        url: `https://www.eci.gov.in/election-details/${y}/${st}/3`,
      };
      if (keep(p)) polls.push(p);
    }
  }
  return polls;
}

async function byePolls() {
  const year = now.getUTCFullYear();
  const polls = [];
  for (const y of [year - 1, year]) {
    let j;
    try { j = await get(`get-bye-election-details?iyear=${y}`, `bye-${y}.json`); } catch (e) { if (y === year - 1) continue; throw e; }
    const list = Object.values(j.message?.[String(y)] ?? {});
    for (const [i, x] of list.entries()) {
      const title = String(x.election_title ?? '').replace(/\s+/g, ' ').trim();
      // States named in ECI's title, longest names first so "Jammu and Kashmir" is not read as something shorter.
      // Punctuation counts as a space: ECI writes "Jharkhand,Telangana" as well as "Jharkhand, Telangana".
      const t = ` ${norm(title).replace(/[,;:()/]/g, ' ').replace(/\s+/g, ' ')} `;
      const states = [...new Set(Object.keys(NAMES).sort((a, b) => b.length - a.length)
        .filter((n) => t.includes(` ${n} `)).map((n) => NAMES[n]))];
      const p = { id: `bye-${y}-${i + 1}`, kind: 'bye', title, states, phases: [phaseOf(x)], url: 'https://www.eci.gov.in/bye-elections' };
      if (keep(p)) polls.push(p);
    }
  }
  return polls;
}

// ── ECI results site (results.eci.gov.in): counting-day results of the current round ─────────────────
// The site shows one round at a time (its front page redirects to it) and removes a round when the next
// one starts, so each by-election round's winners are copied into `byeResults` and kept from run to run.
// General elections: seats won and leading by party, per state, as Returning Officers enter them
// (ECI: "The final data for each AC/PC will be shared in Form-20"); the card labels them as such and
// stops using them once the Statistical Report for that election has been read into election-results.json.
// We keep party names, seat names and numbers only: no candidate names.
const RESULTS_SITE = 'https://results.eci.gov.in';
const resultsOffline = opt('--results-offline');

/** One page of the results site, or a saved copy in --results-offline mode (root page = root.htm). */
async function page(path) {
  if (resultsOffline) {
    const p = join(resultsOffline, path ? path.split('/').pop() : 'root.htm');
    if (!existsSync(p)) throw new Error(`results offline: no ${p}`);
    return readFileSync(p, 'utf8');
  }
  await sleep(1500);
  const res = await fetch(`${RESULTS_SITE}/${path}`, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`results ${path || '/'}: HTTP ${res.status}`);
  return res.text();
}
const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** "Last Updated at 09:55 pm On 08/10/2024" → "2024-10-08T21:55:00+05:30" */
function updatedAt(h) {
  const m = text(h).match(/Last Updated at\s*(\d{1,2}):(\d{2})\s*(am|pm)\s*On\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  if (!m) return null;
  let hr = Number(m[1]) % 12;
  if (/pm/i.test(m[3])) hr += 12;
  return `${m[6]}-${m[5]}-${m[4]}T${String(hr).padStart(2, '0')}:${m[2]}:00+05:30`;
}

/** A state's party table: "Bharatiya Janata Party - BJP | won | leading | total". */
function partyTable(h) {
  const state = NAMES[norm(text(h.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1] ?? ''))];
  const table = h.match(/<table[^>]*>([\s\S]*?)<\/table>/i)?.[1] ?? '';
  const parties = [];
  for (const m of table.matchAll(/<tr[^>]*class="tr"[^>]*>([\s\S]*?)(?=<tr|$)/gi)) {
    const cells = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)(?=<td|<\/tr|$)/gi)].map((x) => text(x[1]));
    const nm = cells[0]?.match(/^(.*\S)\s+-\s+(\S+)$/);
    if (!nm) continue;
    const won = Number(cells[1] || 0);
    const leading = Number(cells[2] || 0);
    if (!Number.isFinite(won) || !Number.isFinite(leading)) throw new Error(`results: bad numbers for ${nm[2]}`);
    parties.push({ abbr: nm[2], name: nm[2] === 'IND' ? null : nm[1], won, leading });
  }
  const tot = [...(h.match(/<th>\s*Total\s*<\/th>([\s\S]*?)<\/tr>/i)?.[1] ?? '').matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)].map((x) => Number(text(x[1])));
  return { state, parties, seats: Number.isFinite(tot[2]) ? tot[2] : parties.reduce((a, p) => a + p.won + p.leading, 0) };
}

async function liveResults() {
  const root = await page('');
  const to = root.match(/url\s*=\s*(?:https:\/\/results\.eci\.gov\.in\/)?([A-Za-z0-9]+)\/index\.htm/i)?.[1];
  if (!to) throw new Error('results: front page does not point to a round');
  const index = await page(`${to}/index.htm`);
  const title = text(index.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? '') || null;
  const round = { folder: to, title, url: `${RESULTS_SITE}/${to}/index.htm`, updated: updatedAt(index), checkedAt };
  if (/^(?:ResultAc|AcResult)Bye/i.test(to)) {
    const seats = [];
    for (const m of index.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>\s*<h4[^>]*>([\s\S]*?)<\/h4>\s*<h2[^>]*>([\s\S]*?)<\/h2>[\s\S]*?<h6[^>]*>([\s\S]*?)<\/h6>/gi)) {
      const ac = text(m[1]).match(/^(.*\S)\s*\((\d+)\)$/);
      const state = NAMES[norm(text(m[2]))];
      if (!ac || !state) continue;
      seats.push({ state, ac: ac[1], no: Number(ac[2]), status: /won/i.test(text(m[3])) ? 'won' : 'leading', party: text(m[4]) });
    }
    return { ...round, kind: 'bye', seats };
  }
  if (/^(?:ResultAc|AcResult)Gen/i.test(to)) {
    const states = {};
    const own = partyTable(index);
    if (own.state && own.parties.length) states[own.state] = own;
    // A round with several states links one party page per state.
    const links = [...new Set([...index.matchAll(/href="(partywiseresult-([SU]\d{2})\.htm)"/gi)].map((m) => m[1]))];
    for (const l of links) {
      const t = partyTable(await page(`${to}/${l}`));
      if (t.state && t.parties.length) states[t.state] = t;
    }
    return { ...round, kind: 'general', states };
  }
  return { ...round, kind: 'other' }; // e.g. a Lok Sabha round: not shown by this layer
}

const prev = existsSync(outFile) ? (() => { try { return JSON.parse(readFileSync(outFile, 'utf8')); } catch { return null; } })() : null;
const results = JSON.parse(readFileSync(RESULTS, 'utf8'));
const checkedAt = now.toISOString();
const sources = [];

async function part(id, name, url, fn, fallback) {
  try {
    const v = await fn();
    sources.push({ id, name, url, ok: true, checkedAt });
    return v;
  } catch (e) {
    console.error(`${id}: ${e.message}`);
    const old = prev?.sources?.find((s) => s.id === id);
    sources.push({ id, name, url, ok: false, error: String(e.message).slice(0, 200), checkedAt: old?.checkedAt ?? null });
    return fallback;
  }
}

const terms = await part('terms', 'ECI: Terms of the Houses', 'https://www.eci.gov.in/term-of-the-houses', async () => parseTerms(await get('get-election-data?page_seo_name=term-of-houses', 'terms.json')),
  prev ? Object.fromEntries(Object.entries(prev.states ?? {}).map(([c, s]) => [c, { termFrom: s.termFrom, termTo: s.termTo, seats: s.seats }])) : {});
const general = await part('general', 'ECI: Assembly elections', 'https://www.eci.gov.in/assembly-elections-new', generalPolls, (prev?.polls ?? []).filter((p) => p.kind === 'general' && keep(p)));
const bye = await part('bye', 'ECI: Bye-elections', 'https://www.eci.gov.in/bye-elections', byePolls, (prev?.polls ?? []).filter((p) => p.kind === 'bye' && keep(p)));

const live = await part('live', 'ECI: Results site (counting)', 'https://results.eci.gov.in/', liveResults, prev?.live ?? null);
// By-election winners: every round seen so far, newest first (the results site keeps only the current round).
const byeResults = [...(prev?.byeResults ?? [])];
if (live?.kind === 'bye') {
  for (const x of live.seats.filter((x) => x.status === 'won')) {
    const row = { round: live.folder, title: live.title, date: live.updated?.slice(0, 10) ?? null, state: x.state, ac: x.ac, no: x.no, party: x.party, url: live.url };
    const i = byeResults.findIndex((y) => y.round === row.round && y.state === row.state && y.no === row.no);
    if (i >= 0) byeResults[i] = row; else byeResults.push(row);
  }
}
byeResults.sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.state.localeCompare(b.state) || a.no - b.no);

// ECI's bye-election reports (read by election-results.mjs; newest July–Dec 2024) go in the same list:
// round 'report', title null. A seat the results site also recorded on the same date keeps the results-site row.
for (const b of results.byeElections ?? []) {
  if (byeResults.some((y) => y.state === b.state && y.no === b.no && y.date === b.date)) continue;
  byeResults.push({ round: 'report', title: null, date: b.date, state: b.state, ac: b.ac, no: b.no, party: b.party, ...(b.unopposed ? { unopposed: true } : {}), url: b.url });
}
byeResults.sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.state.localeCompare(b.state) || a.no - b.no);

const states = {};
// Union territories without an assembly (Ladakh, Chandigarh, ...) come in through the Lok Sabha results only.
for (const code of new Set([...Object.keys(terms), ...Object.keys(results.states), ...Object.keys(results.lokSabha?.states ?? {})])) {
  const r = results.states[code];
  states[code] = {
    termFrom: terms[code]?.termFrom ?? null,
    termTo: terms[code]?.termTo ?? null,
    seats: terms[code]?.seats ?? null,
    last: r ?? null,
    lokSabha: results.lokSabha?.states?.[code] ?? null,
  };
}

const data = {
  sample: false,
  generatedAt: checkedAt,
  recentDays: RECENT_DAYS,
  credit: 'Source: Election Commission of India (eci.gov.in). Party names as ECI writes them.',
  resultsReadOn: results.readOn,
  resultsSourceUrl: results.sourceUrl,
  lokSabha: results.lokSabha ? { year: results.lokSabha.year, url: results.lokSabha.url } : null,
  sources,
  states,
  polls: [...general, ...bye],
  /** The results site's current round (general: party totals per state; bye: seats). */
  live,
  byeResults,
};
writeFileSync(outFile, `${JSON.stringify(data, null, 1)}\n`);
console.log(`elections: ${Object.values(states).filter((x) => x.termTo).length} assemblies, ${Object.keys(states).length} states and UTs, ${data.polls.length} polls (${general.length} general, ${bye.length} bye); sources ${sources.map((s) => `${s.id} ${s.ok ? 'ok' : 'FAILED'}`).join(', ')}`);
