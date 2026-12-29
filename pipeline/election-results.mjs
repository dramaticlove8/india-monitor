// Elections layer, results part (run by hand, once after each state election):
// seats won by each party in each assembly's latest general election → pipeline/election-results.json
//
//   node pipeline/election-results.mjs <dir>
//       <dir>/perf/<CODE>.xlsx     ECI Statistical Report "5 - Performance of Political Parties"
//       <dir>/parties/<CODE>.xlsx  ECI Statistical Report "3 - List Of Political Parties Participated"
//       <dir>/highlight/<CODE>.xlsx ECI Statistical Report "4 - Highlight(s)" (turnout; optional)
//       <dir>/ls2024/party-state.xlsx  Lok Sabha 2024 report "18. Party Wise Seat Won And Valid Votes Polled In Each State"
//       <dir>/ls2024/turnout.xlsx      Lok Sabha 2024 report "12. State Wise Voters Turn Out"
//       (ECI serves these two as old .xls files: save them as .xlsx first, e.g. with Excel, macros off.)
//       (CODE = our state code, e.g. UP, TS, CG). Needs the `unzip` command.
//
// Source: Election Commission of India, Statistical Reports (www.eci.gov.in/statistical-reports).
// Terms: see docs/election-sources.md. We keep only facts (seats contested and won, vote share,
// party names exactly as ECI writes them) and link every state to its ECI report page.
// Nothing here says who formed a government or which parties were allied: ECI does not report that.

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'election-results.json');
const NEW = 'https://www.eci.gov.in';
const OLD = 'https://old.eci.gov.in/files/file';

/** The latest general election to each assembly, and its ECI report page (read 28 Dec 2026). */
const ELECTIONS = {
  AP: { year: 2024, url: `${NEW}/statistical-report/ae/2024/2` },
  AR: { year: 2024, url: `${NEW}/statistical-report/ae/2024/3` },
  AS: { year: 2026, url: `${NEW}/statistical-report/ae/2026/23` },
  BR: { year: 2025, url: `${NEW}/statistical-report/ae/2025/16` },
  CG: { year: 2023, url: `${NEW}/chhattisgarh-legislative-election-2023-statistical-report` },
  DL: { year: 2025, url: `${NEW}/statistical-report/ae/2025/10` },
  GA: { year: 2022, url: `${OLD}/14168-goa-general-legislative-election-2022/` },
  GJ: { year: 2022, url: `${OLD}/14750-gujarat-general-legislative-election-2022/` },
  HR: { year: 2024, url: `${NEW}/statistical-report/ae/2024/6` },
  HP: { year: 2022, url: `${OLD}/14751-himachal-pradesh-general-legislative-election-2022/` },
  JK: { year: 2024, url: `${NEW}/statistical-report/ae/2024/7` },
  JH: { year: 2024, url: `${NEW}/statistical-report/ae/2024/9` },
  KA: { year: 2023, url: `${OLD}/15163-karnataka-2023/` },
  KL: { year: 2026, url: `${NEW}/statistical-report/ae/2026/24` },
  MP: { year: 2023, url: `${NEW}/mp-legislative-election-2023-statistical-report` },
  MH: { year: 2024, url: `${NEW}/statistical-report/ae/2024/8` },
  MN: { year: 2022, url: `${OLD}/14166-manipur-general-legislative-election-2022/` },
  ML: { year: 2023, url: `${OLD}/15053-meghalaya-general-legislative-election-2023-including-ac-23/` },
  MZ: { year: 2023, url: `${NEW}/mizoram-legislative-election-2023-statistical-report` },
  NL: { year: 2023, url: `${OLD}/14874-nagaland-general-legislative-election-2023/` },
  OD: { year: 2024, url: `${NEW}/statistical-report/ae/2024/4` },
  PY: { year: 2026, url: `${NEW}/statistical-report/ae/2026/25` },
  PB: { year: 2022, url: `${OLD}/14165-punjab-general-legislative-election-2022/` },
  RJ: { year: 2023, url: `${NEW}/rajasthan-legislative-election-2023-including-statistical-report` },
  SK: { year: 2024, url: `${NEW}/statistical-report/ae/2024/5` },
  TN: { year: 2026, url: `${NEW}/statistical-report/ae/2026/26` },
  TS: { year: 2023, url: `${NEW}/telangana-legislative-election-2023-statistical-report` },
  TR: { year: 2023, url: `${OLD}/14875-tripura-general-legislative-election-2023/` },
  UP: { year: 2022, url: `${OLD}/14185-uttar-pradesh-general-legislative-election-2022/` },
  UK: { year: 2022, url: `${OLD}/14169-uttarakhand-general-legislative-election-2022/` },
  WB: { year: 2026, url: `${NEW}/statistical-report/ae/2026/28` },
};

// ---- a tiny XLSX reader (first sheet only): unzip + the sheet's XML
function rows(file) {
  const read = (p) => { try { return execFileSync('unzip', ['-p', file, p], { encoding: 'utf8', maxBuffer: 1e8 }); } catch { return ''; } };
  const dec = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
  const shared = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => dec([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join('')));
  const col = (ref) => [...ref.replace(/\d+/g, '')].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const out = [];
  for (const r of read('xl/worksheets/sheet1.xml').matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const c of r[1].matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const type = (c[2].match(/t="(\w+)"/) || [])[1];
      const inner = c[3] || '';
      let v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      if (type === 's') v = shared[+v];
      else if (type === 'inlineStr') v = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => dec(x[1])).join('');
      else if (v != null) v = dec(v);
      row[col(c[1])] = (v ?? '').toString().trim();
    }
    out.push(Array.from(row, (x) => x ?? ''));
  }
  return out;
}

const clean = (s) => s.replace(/\s+/g, ' ').trim();
const TYPE = [
  [/^NATIONAL PARTIES/i, 'national'],
  [/^STATE PARTIES\s*-\s*OTHER/i, 'state-other'],
  [/^STATE PARTIES/i, 'state'],
  [/^REGISTERED/i, 'registered'],
  [/^INDEPENDENTS/i, 'independent'],
];

/** Party abbreviation → full name, from report 3. */
function partyNames(file) {
  const names = new Map();
  for (const r of rows(file)) {
    if (/^\d+(\.0)?$/.test(r[0] ?? '') && r[1] && r[2]) names.set(clean(r[1]), clean(r[2]));
  }
  return names;
}

function results(code, dir) {
  const perf = rows(join(dir, 'perf', `${code}.xlsx`));
  const names = partyNames(join(dir, 'parties', `${code}.xlsx`));
  // Header row: the one with "Won"; "Contested" is the column before it, votes come after "FD".
  const head = perf.find((r) => r.some((c) => /^won$/i.test(c)));
  if (!head) throw new Error(`${code}: no "Won" column`);
  const iWon = head.findIndex((c) => /^won$/i.test(c));
  const iCont = head.findIndex((c) => /^contested$/i.test(c));
  const iVotes = head.findIndex((c) => /^votes( polled)?$/i.test(c));
  const iPct = iVotes + 1;
  let type = null;
  const parties = [];
  let totalWon = null;
  let excluded = null;
  for (const r of perf) {
    const first = clean(r[0] ?? '');
    // e.g. Arunachal Pradesh 2024: "*The Report is based on ... excluding data of 10 ACs ... due to unopposed election"
    const ex = first.match(/excluding data of (\d+) ACs/i);
    if (ex) { excluded = { seats: Number(ex[1]), unopposed: /unopposed/i.test(first) }; continue; }
    const t = TYPE.find(([re]) => re.test(first));
    if (t) { type = t[1]; continue; }
    if (/^grand total/i.test(first)) { totalWon = Number(r[iWon]); continue; }
    if (!/^\d+$/.test(first) || !r[1]) continue;
    const abbr = clean(r[1]);
    if (abbr === 'NOTA') continue;
    const won = Number(r[iWon]);
    if (!Number.isFinite(won)) throw new Error(`${code}: bad seat count for ${abbr}`);
    const pct = parseFloat(String(r[iPct]).replace('%', ''));
    parties.push({
      abbr,
      name: abbr === 'IND' ? null : (names.get(abbr) ?? null),
      type,
      contested: Number(r[iCont]),
      won,
      votePct: Number.isFinite(pct) ? Math.round(pct * 100) / 100 : null,
    });
  }
  const sum = parties.reduce((a, p) => a + p.won, 0);
  if (totalWon != null && sum !== totalWon) throw new Error(`${code}: seats add up to ${sum}, ECI total says ${totalWon}`);
  const missing = parties.filter((p) => p.abbr !== 'IND' && !p.name).map((p) => p.abbr);
  if (missing.length) console.warn(`${code}: no full name for ${missing.join(', ')} (abbreviation shown)`);
  return { seats: sum, ...(excluded ? { notCounted: excluded } : {}), parties: parties.filter((p) => p.won > 0).sort((a, b) => b.won - a.won || b.votePct - a.votePct) };
}

/**
 * Turnout from report 4 ("Highlight"): the row "Polling Percentage (Excluding Postal Ballots)", which every
 * report since 2022 has (newer ones also give a state figure with postal votes; we use the common one so states compare).
 */
function turnout(code, dir) {
  const file = join(dir, 'highlight', `${code}.xlsx`);
  if (!existsSync(file)) return null;
  const all = rows(file);
  const num = (v) => { const n = Number(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) && String(v ?? '').trim() !== '' ? n : null; };
  const find = (re) => all.find((r) => r.some((c) => re.test(c)));
  // Male | Female | Third Gender | Total come right after the label cell.
  const after = (r, re) => { const i = r.findIndex((c) => re.test(c)); return r.slice(i + 1, i + 5).map(num); };
  const pctRow = find(/^Polling Percentage\s*\(Excluding Postal/i);
  const elRow = find(/^NO\. OF ELECTORS/i);
  const winRow = find(/^Elected/i);
  if (!pctRow || !elRow) throw new Error(`${code}: highlight report without turnout rows`);
  const [pm, pf, , pt] = after(pctRow, /^Polling Percentage/i);
  const [, , , electors] = after(elRow, /^NO\. OF ELECTORS/i);
  const [, womenElected, , elected] = winRow ? after(winRow, /^Elected/i) : [];
  if (pt == null || pt <= 0 || pt > 100) throw new Error(`${code}: turnout ${pt} out of range`);
  return { pct: pt, men: pm, women: pf, electors, womenElected: womenElected ?? null, elected: elected ?? null };
}

// ---- Lok Sabha 2024: seats won and vote share by party in each state and UT
const LS_URL = `${NEW}/statistical-report/ge/2024/1`;
const LS_STATES = {
  'andaman & nicobar islands': 'AN', 'andhra pradesh': 'AP', 'arunachal pradesh': 'AR', assam: 'AS', bihar: 'BR', chandigarh: 'CH',
  chhattisgarh: 'CG', 'dadra & nagar haveli and daman & diu': 'DH', goa: 'GA', gujarat: 'GJ', haryana: 'HR', 'himachal pradesh': 'HP',
  'jammu and kashmir': 'JK', jharkhand: 'JH', karnataka: 'KA', kerala: 'KL', ladakh: 'LA', lakshadweep: 'LD', 'madhya pradesh': 'MP',
  maharashtra: 'MH', manipur: 'MN', meghalaya: 'ML', mizoram: 'MZ', 'nct of delhi': 'DL', nagaland: 'NL', odisha: 'OD', puducherry: 'PY',
  punjab: 'PB', rajasthan: 'RJ', sikkim: 'SK', 'tamil nadu': 'TN', telangana: 'TS', tripura: 'TR', 'uttar pradesh': 'UP', uttarakhand: 'UK',
  'west bengal': 'WB',
};
const lsCode = (name) => LS_STATES[clean(name).toLowerCase()];
function lokSabha(dir) {
  const pFile = join(dir, 'ls2024', 'party-state.xlsx');
  const tFile = join(dir, 'ls2024', 'turnout.xlsx');
  if (!existsSync(pFile)) return null;
  const states = {};
  const unknown = new Set();
  for (const r of rows(pFile)) {
    const won = Number(r[5]);
    if (!r[0] || !r[2] || !Number.isFinite(won) || /^party name$/i.test(r[0])) continue;
    const code = lsCode(r[2]);
    if (!code) { unknown.add(r[2]); continue; }
    const pct = Number(r[7]);
    (states[code] ??= { seats: 0, parties: [] }).parties.push({
      name: /^independent$/i.test(clean(r[0])) ? null : clean(r[0]),
      won,
      votePct: Number.isFinite(pct) ? Math.round(pct * 100) / 100 : null,
    });
    states[code].seats += won;
  }
  if (unknown.size) throw new Error(`Lok Sabha: unknown state names: ${[...unknown].join(', ')}`);
  if (existsSync(tFile)) {
    for (const r of rows(tFile)) {
      const code = lsCode(r[0] ?? '');
      const pct = Number(r[8]);
      if (code && states[code] && Number.isFinite(pct)) states[code].turnout = Math.round(pct * 100) / 100;
    }
  }
  // ECI's note: the reports leave out PC-24 Surat (Gujarat), won unopposed.
  if (states.GJ) states.GJ.notCounted = { seats: 1, unopposed: true, note: 'PC-24 Surat' };
  for (const v of Object.values(states)) v.parties.sort((a, b) => b.won - a.won || (b.votePct ?? 0) - (a.votePct ?? 0));
  const total = Object.values(states).reduce((a, v) => a + v.seats, 0);
  if (total !== 542) throw new Error(`Lok Sabha: seats add up to ${total}, ECI's reports cover 542`);
  return { year: 2024, url: LS_URL, states };
}

// ---- Bye-elections since each assembly's general election: one ECI "Index Card" report per seat
// (old.eci.gov.in half-year pages; ECI's newest is July–Dec 2024). Files: <dir>/bye/<page id>-<nn>-<STATE>.xlsx.
// We keep the seat, the date the result was declared and the winning party, never candidate names.
const BYE_PAGES = {
  14395: `${OLD}/14395-bye-elections-2022-parliamentary-and-assemblies/`,
  14777: `${OLD}/14777-bye-elections-2022-july-to-december-2022parliamentary-and-assemblies/`,
  15328: `${OLD}/15328-bye-elections-2023-jan-to-june2023/`,
  15610: `${OLD}/15610-bye-elections-2023-july-to-december2023/`,
  15621: `${OLD}/15621-bye-elections-2024-jan-to-june2024/`,
  15622: `${OLD}/15622-bye-elections-july-to-dec-2024/`,
};
/** Date each assembly's latest general election was declared: a bye-election before it belongs to the old house. */
const DECLARED = {
  UK: '2022-03-10', UP: '2022-03-10', PB: '2022-03-10', GA: '2022-03-10', MN: '2022-03-10', GJ: '2022-12-08', HP: '2022-12-08',
  TR: '2023-03-02', ML: '2023-03-02', NL: '2023-03-02', KA: '2023-05-13', MP: '2023-12-03', RJ: '2023-12-03', CG: '2023-12-03',
  TS: '2023-12-03', MZ: '2023-12-04', AP: '2024-06-04', OD: '2024-06-04', AR: '2024-06-02', SK: '2024-06-02', HR: '2024-10-08',
  JK: '2024-10-08', MH: '2024-11-23', JH: '2024-11-23', DL: '2025-02-08', BR: '2025-11-14',
  AS: '2026-05-01', KL: '2026-05-01', PY: '2026-05-01', TN: '2026-05-01', WB: '2026-05-01',
};
function byeElections(dir) {
  const bd = join(dir, 'bye');
  if (!existsSync(bd)) return null;
  const dmy = (v) => { const m = clean(String(v ?? '')).match(/(\d{1,2})[-./](\d{1,2})[-./](\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
  const out = [];
  for (const f of readdirSync(bd).filter((x) => x.endsWith('.xlsx')).sort()) {
    const [, page, state] = f.match(/^(\d+)-\d+-([A-Z]{2})\.xlsx$/) ?? [];
    if (!BYE_PAGES[page]) throw new Error(`bye/${f}: unknown page`);
    const r = rows(join(bd, f)).map((x) => x.map((c) => clean(String(c ?? ''))));
    const line = r.map((x) => x.join(' ')).find((l) => /Name of Assembly/i.test(l)) ?? '';
    const m = line.replace(/^.*?Constitu\w*\s*:?\s*/i, '').match(/^(\d+)\s*(?:-\s*)?(?:\((?:GEN|SC|ST)\)\s*)?(.+?)\s*(?:\((?:GEN|SC|ST)\))?$/i);
    if (!m) throw new Error(`bye/${f}: no seat line`);
    const last = (re) => { const x = r.find((y) => re.test(y.join(' '))); return x ? x.filter(Boolean).pop() : null; };
    const date = dmy(last(/Date Of Declaration/i)) ?? dmy(last(/Date\(s\) Of counting/i));
    const head = r.findIndex((x) => x.some((c) => /party/i.test(c)) && x.some((c) => /votes/i.test(c)));
    const iParty = r[head]?.findIndex((c) => /party/i.test(c)) ?? -1;
    if (!date || iParty < 0) throw new Error(`bye/${f}: no date or candidate table`);
    const cands = [];
    for (const x of r.slice(head + 1)) {
      if (!/^\d+(\.0)?$/.test(x[0])) { if (cands.length && /total/i.test(x.join(' '))) break; continue; }
      const nums = x.map((c, i) => (i > iParty && c !== '' && Number.isFinite(Number(c)) ? Number(c) : null)).filter((n) => n != null);
      cands.push({ party: x[iParty], votes: nums[nums.length - 1] ?? 0 });
    }
    if (!cands.length) throw new Error(`bye/${f}: no candidates`);
    cands.sort((a, b) => b.votes - a.votes);
    if (DECLARED[state] && date <= DECLARED[state]) continue; // the house that was later re-elected
    const ac = m[2].replace(/\s*-\s*/g, ' - ').replace(/\s+/g, ' ').trim();
    out.push({ state, no: Number(m[1]), ac: ac === ac.toUpperCase() ? ac.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase()) : ac,
      date, party: cands[0].party, ...(cands.length === 1 ? { unopposed: true } : {}), url: BYE_PAGES[page] });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.state.localeCompare(b.state) || a.no - b.no);
}

const dir = process.argv[2];
if (!dir || !existsSync(dir)) {
  console.error('usage: node pipeline/election-results.mjs <dir with perf/ and parties/>');
  process.exit(1);
}
const states = {};
for (const [code, e] of Object.entries(ELECTIONS)) {
  const r = results(code, dir);
  const t = turnout(code, dir);
  states[code] = { year: e.year, url: e.url, ...r, ...(t ? { turnout: t } : {}) };
  const top = r.parties[0];
  console.log(`${code} ${e.year}: ${r.seats} seats; most: ${top.abbr} ${top.won}${t ? `; turnout ${t.pct}% (women ${t.women}%)` : ''}`);
}
const ls = lokSabha(dir);
const byes = byeElections(dir);
if (byes) console.log(`Bye-elections: ${byes.length} seats (${byes.filter((b) => b.unopposed).length} unopposed)`);
if (ls) console.log(`Lok Sabha ${ls.year}: ${Object.keys(ls.states).length} states and UTs`);
const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
writeFileSync(OUT, `${JSON.stringify({
  source: 'Election Commission of India, Statistical Reports: "Performance of Political Parties", "List Of Political Parties Participated", "Highlight" and bye-election "Index Card" reports',
  sourceUrl: 'https://www.eci.gov.in/statistical-reports',
  readOn: prev?.readOn && JSON.stringify(prev.states) === JSON.stringify(states) && JSON.stringify(prev.lokSabha ?? null) === JSON.stringify(ls ?? prev.lokSabha ?? null) && JSON.stringify(prev.byeElections ?? null) === JSON.stringify(byes ?? prev.byeElections ?? null) ? prev.readOn : new Date().toISOString().slice(0, 10),
  note: 'Seats won in the latest general election to each assembly, as ECI reports them. Party names as ECI writes them. Bye-elections since then are not counted.',
  states,
  lokSabha: ls ?? prev?.lokSabha ?? null,
  byeElections: byes ?? prev?.byeElections ?? null,
}, null, 1)}\n`);
console.log(`wrote ${OUT}`);
