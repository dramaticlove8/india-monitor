// Health job: disease outbreaks reported officially through IDSP → web/public/data/health.json
//
//   node pipeline/health.mjs                      read IDSP's list page and newest reports live
//   node pipeline/health.mjs --offline <pdf> [<pdf> ...] [--out <file>] [--now <ISO time>]
//                                                 test on report PDFs already on disk
//                                                 (--report-url <url>: the report's address, for one PDF)
//   add --debug to print every row as it was read
//
// Source (terms checked on its own pages, 28 Dec 2026; full notes in docs/health-sources.md):
//   - Integrated Disease Surveillance Programme (IDSP), National Centre for Disease Control,
//     Ministry of Health & Family Welfare. "Weekly Outbreaks" page lists one PDF a week:
//     "Disease Alerts-Outbreaks reported and responded to by States-UTs through IDSP".
//     Copyright policy (idsp.mohfw.gov.in, Copyright Policy page): contents may be reproduced
//     when "duly & prominently acknowledging the source", not in a misleading context.
//
// What it does, step by step:
//   1. Reads the Weekly Outbreaks list page (one request, User-Agent names this project) and
//      takes the newest REPORTS reports that sit on idsp.mohfw.gov.in (Google Drive copies
//      of old years are skipped).
//   2. Downloads each report PDF once (kept in pipeline/.cache/idsp/ by its address).
//   3. Reads the outbreak tables with our own small PDF reader (pipeline/idsp-pdf.mjs):
//      "reported in the week" and "previous weeks reported late". Every field is copied as
//      written: disease, state, district, cases, deaths, dates, status, and IDSP's comment.
//      Nothing is invented: a value IDSP leaves empty stays empty.
//   4. Places each outbreak at its district's label point on our own map (matching the
//      district name; a small list of official renamings); if the district is not found,
//      at the middle of its state, marked so the card can say so.
//   5. If anything fails, the file from the last run is kept and the job exits with an error.
// Uses only Node 20+ built-ins: no packages.

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { readPdf, pageLines } from './idsp-pdf.mjs';

const ROOT = new URL('../', import.meta.url);
const USER_AGENT = 'IndiaMonitor-health/0.1 (+https://github.com/dramaticlove8/india-monitor)';
const LIST_URL = 'https://idsp.mohfw.gov.in/index4.php?lang=1&level=0&linkid=406&lid=3689';
const REPORTS = 8; // newest weekly reports kept (each is one week of outbreaks; IDSP publishes about 10 weeks late)

const SOURCE = {
  name: 'Integrated Disease Surveillance Programme (IDSP), NCDC, Ministry of Health & Family Welfare',
  home: 'https://idsp.mohfw.gov.in/',
  list: LIST_URL,
  terms: 'https://idsp.mohfw.gov.in/index1.php?lang=1&level=0&linkid=50&lid=629',
};
const CREDIT = 'Outbreak reports: Integrated Disease Surveillance Programme (IDSP), NCDC, MoHFW';

// ---------- command line

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const toUrl = (p) => new URL(`file:///${p.replace(/\\/g, '/').replace(/^\/+/, '')}`);
const offline = args.includes('--offline');
const debug = args.includes('--debug');
const outFile = opt('--out') ? toUrl(opt('--out')) : new URL('web/public/data/health.json', ROOT);
const now = opt('--now') ? new Date(opt('--now')) : new Date();
const offlineFiles = offline
  ? args.slice(args.indexOf('--offline') + 1).filter((a, i, all) => !a.startsWith('--') && !(i > 0 && ['--out', '--now', '--report-url'].includes(all[i - 1])))
  : [];

// ---------- states and districts (our own map, so the map and the job always agree)

const STATE_NAMES = {
  AN: ['andaman and nicobar islands', 'andaman & nicobar islands', 'andaman and nicobar', 'a&n islands'],
  AP: ['andhra pradesh'], AR: ['arunachal pradesh'], AS: ['assam'], BR: ['bihar'],
  CG: ['chhattisgarh', 'chattisgarh'], CH: ['chandigarh'],
  DH: ['dadra and nagar haveli and daman and diu', 'dadra and nagar haveli', 'daman and diu', 'dnh and dd', 'dnh & dd'],
  DL: ['delhi', 'nct of delhi'], GA: ['goa'], GJ: ['gujarat'], HP: ['himachal pradesh'], HR: ['haryana'],
  JH: ['jharkhand'], JK: ['jammu and kashmir', 'jammu & kashmir'], KA: ['karnataka'], KL: ['kerala'],
  LA: ['ladakh'], LD: ['lakshadweep'], MH: ['maharashtra'], ML: ['meghalaya'], MN: ['manipur'],
  MP: ['madhya pradesh'], MZ: ['mizoram'], NL: ['nagaland'], OD: ['odisha', 'orissa'], PB: ['punjab'],
  PY: ['puducherry', 'pondicherry'], RJ: ['rajasthan'], SK: ['sikkim'], TN: ['tamil nadu'],
  TR: ['tripura'], TS: ['telangana'], UK: ['uttarakhand', 'uttaranchal'], UP: ['uttar pradesh'],
  WB: ['west bengal'],
};
// IDSP's own two-letter codes (first part of the Unique ID) that differ from ours.
const IDSP_CODE = { TG: 'TS', UT: 'UK', OR: 'OD', CT: 'CG', DN: 'DH', DD: 'DH' };

// Official renamings and common other spellings → the name on our map, per state.
const DISTRICT_ALIAS = {
  MH: { dharashiv: 'Osmanabad', 'chhatrapati sambhajinagar': 'Aurangabad', 'ahilyanagar': 'Ahmednagar', 'ahmadnagar': 'Ahmednagar' },
  OD: { keonjhar: 'Kendujhar', 'jajpur': 'Jajapur', 'deogarh': 'Debagarh', sonepur: 'Subarnapur', subarnapur: 'Subarnapur' },
  BR: { 'purbi champaran': 'East Champaran', 'purba champaran': 'East Champaran', 'pashchim champaran': 'West Champaran', 'paschim champaran': 'West Champaran' },
  GJ: { kachchh: 'Kutch', kachh: 'Kutch' },
  CG: { kawardha: 'Kabeerdham', kabirdham: 'Kabeerdham' },
  KA: { bengaluru: 'Bengaluru Urban', bangalore: 'Bengaluru Urban', 'bengaluru rural': 'Bengaluru Rural', mysore: 'Mysuru', belgaum: 'Belagavi', gulbarga: 'Kalaburagi', 'bijapur': 'Vijayapura' },
  UP: { allahabad: 'Prayagraj', faizabad: 'Ayodhya' },
  WB: { burdwan: 'Purba Bardhaman', 'paschim burdwan': 'Paschim Bardhaman' },
};

// Districts newer than our map: shown in the district they were formed from, and the card says so.
// Each line is from the new district's official website (checked 29 Dec 2026).
const NEW_DISTRICTS = {
  SK: {
    pakyong: { parent: 'East Sikkim', year: 2021, source: 'https://pakyongdistrict.nic.in/' },
    soreng: { parent: 'West Sikkim', year: 2021, source: 'https://soreng.nic.in/history/' },
  },
  NL: { noklak: { parent: 'Tuensang', year: 2017, source: 'https://noklak.nic.in/' } },
  ML: { easternwestkhasihills: { parent: 'West Khasi Hills', year: 2021, source: 'https://easternwestkhasihills.meghalaya.gov.in/' } },
  AP: {
    srisathyasai: { parent: 'Anantapur', year: 2022, source: 'https://srisathyasai.ap.gov.in/history/' },
    // formed from part of West Godavari and 8 mandals of Krishna; Eluru town is in the old West Godavari
    eluru: { parent: 'West Godavari', year: 2022, source: 'https://eluru.ap.gov.in/about-district/', alsoFrom: 'Krishna' },
  },
};

function loadDistricts() {
  const d = JSON.parse(readFileSync(new URL('web/public/data/india-districts.json', ROOT), 'utf8'));
  return d.labels.map(([name, st, lon, lat], i) => ({ i, name, st, lon, lat, key: norm(name) }));
}
const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z]/g, '');

function lev(a, b) {
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

function stateCode(name, idCode) {
  const n = (name || '').toLowerCase().replace(/\s+/g, ' ').replace(/-/g, ' ').trim();
  for (const [code, names] of Object.entries(STATE_NAMES)) if (names.includes(n)) return code;
  for (const [code, names] of Object.entries(STATE_NAMES)) if (names.some((x) => n.startsWith(x))) return code;
  const c = IDSP_CODE[idCode] || idCode;
  return STATE_NAMES[c] ? c : null;
}

function findDistrict(districts, st, name) {
  if (!st || !name) return null;
  const inState = districts.filter((d) => d.st === st);
  // compared without spaces, so a name broken across lines ("Sambhajinag" + "ar") still finds its alias
  const alias = Object.entries(DISTRICT_ALIAS[st] ?? {}).find(([k]) => norm(k) === norm(name))?.[1];
  const key = norm(alias || name);
  if (!key) return null;
  let hit = inState.find((d) => d.key === key);
  if (hit) return hit;
  // "Kamrup" vs "Kamrup Metropolitan": prefer the exact start only when one district fits
  const starts = inState.filter((d) => d.key.startsWith(key) || key.startsWith(d.key));
  if (starts.length === 1) return starts[0];
  // small spelling differences (Kabeerdham / Kabirdham); only for longer names
  if (key.length >= 6) {
    const close = inState.map((d) => ({ d, k: lev(d.key, key) })).filter((x) => x.k <= 2).sort((a, b) => a.k - b.k);
    if (close.length && (close.length === 1 || close[0].k < close[1].k)) return close[0].d;
  }
  return null;
}

// ---------- reading one report

const ID_RE = /^([A-Z]{2})\/([A-Z]{2,4})\/(\d{4})\/(\d{1,2})\/(\d+)$/;

// Words a Word table breaks inside (narrow disease column): "Gastroente" + "ritis".
const DISEASE_WORDS = new Set(
  ('salmonellosis amoebiasis giardiasis acute diarrhoeal diarrheal disease gastroenteritis fever with rash measles dengue chikungunya malaria cholera ' +
    'hepatitis food poisoning chickenpox varicella mumps leptospirosis scrub typhus typhoid enteric diphtheria pertussis ' +
    'encephalitis syndrome japanese rubella anthrax rabies nipah influenza mushroom jaundice viral only days dysentery ' +
    'zika kyasanur forest brucellosis melioidosis leishmaniasis shigellosis bacillary amoebic suspected and of the ' +
    'respiratory illness infection meningitis conjunctivitis hand foot mouth pneumonia unknown poison toxicity ' +
    'acute flaccid paralysis sari ili kfd aes ad fwr hfmd monkeypox mpox west nile chandipura crimean congo haemorrhagic hemorrhagic')
    .split(' '),
);

function joinCell(parts, column) {
  let out = '';
  for (const raw of parts) {
    const p = raw.replace(/\s+/g, ' ').trim();
    if (!p) continue;
    if (!out) {
      out = p;
      continue;
    }
    // a place name broken inside a narrow cell: the next line starts in lower case ("Champara" + "n")
    if (column === 'date' || /[-/]$/.test(out) || (column === 'name' && /^[a-z]/.test(p))) {
      out += p;
      continue;
    }
    if (column === 'disease') {
      const last = out.split(' ').pop().toLowerCase();
      const first = p.split(' ')[0].toLowerCase();
      const joined = (last + first).replace(/[^a-z]/g, '');
      if (!DISEASE_WORDS.has(last.replace(/[^a-z]/g, '')) && DISEASE_WORDS.has(joined)) {
        out += p;
        continue;
      }
    }
    out += ' ' + p;
  }
  return out.replace(/\s+([,.;:])/g, '$1').trim();
}

// Cells of one line. Word tags each table cell's text as its own marked-content piece
// (MCID), so pieces with the same MCID, in drawing order, are one cell; this also keeps
// stretched (justified) text in narrow cells together. PDFs without tags: pieces closer
// than 3 points are one cell.
function lineCells(line) {
  const cells = [];
  const tagged = line.runs.every((r) => r.mc != null);
  if (tagged) {
    const byOrder = [...line.runs].sort((a, b) => a.n - b.n);
    let cur = null;
    for (const r of byOrder) {
      if (cur && cur.mc === r.mc) {
        cur.text += r.text;
        cur.x = Math.min(cur.x, r.x);
        cur.end = Math.max(cur.end, r.x + r.w);
      } else cells.push((cur = { mc: r.mc, x: r.x, end: r.x + r.w, text: r.text }));
    }
  } else {
    let cur = null;
    for (const r of line.runs) {
      if (cur && r.x - cur.end < 3) {
        cur.text += r.text;
        cur.end = r.x + r.w;
      } else cells.push((cur = { x: r.x, end: r.x + r.w, text: r.text }));
    }
  }
  return cells
    .filter((c) => c.text.trim() !== '')
    .map((c) => ({ x: c.x, w: c.end - c.x, text: c.text.replace(/\s+/g, ' ') }))
    .sort((a, b) => a.x - b.x);
}

const HEAD_KEYS = [
  ['id', /unique/i], ['state', /state/i], ['district', /district/i], ['disease', /disease|illness/i],
  ['cases', /cases/i], ['deaths', /deaths/i], ['start', /start/i], ['reported', /reporting/i],
  ['status', /status/i], ['comments', /comments|action/i],
];

// Column limits from a table's header lines. Cell text is centred, so a cell belongs to
// the column whose header starts last at or before the half-way point to the next header.
function columnsFrom(headerCells) {
  const cols = [];
  for (const [key, re] of HEAD_KEYS) {
    const c = headerCells.find((h) => re.test(h.text) && !(key === 'disease' && /district/i.test(h.text)) && !cols.some((k) => k.x === h.x));
    if (c) cols.push({ key, x: c.x });
  }
  cols.sort((a, b) => a.x - b.x);
  for (let i = 0; i < cols.length; i++) cols[i].max = cols[i + 1] ? (cols[i].x + cols[i + 1].x) / 2 : Infinity;
  return cols;
}
const colOf = (cols, cell) => (cols.find((c) => cell.x < c.max) || cols[cols.length - 1]).key;

function readReport(buf, url) {
  const pages = readPdf(buf);
  if (!pages.length) throw new Error('report has no pages');

  // Week and dates from the first page: "(5th October 2026 to 11th October 2026)", "41st week 2026".
  const firstText = pageLines(pages[0]).map((l) => l.runs.map((r) => r.text).join('')).join('\n');
  const all = pages.map((p) => pageLines(p).map((l) => l.runs.map((r) => r.text).join('')).join('\n')).join('\n');
  const WK = /reported\s+in\s+the\s+(\d{1,2})\s*(?:st|nd|rd|th)?\s+week\s+(?:of\s+)?(\d{4})/i;
  const wk = WK.exec(firstText) || WK.exec(all);
  const range = /\(\s*(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+),?\s+(\d{4})\s+to\s+(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+),?\s+(\d{4})\s*\)/i.exec(firstText);
  const report = {
    week: wk ? Number(wk[1]) : null,
    year: wk ? Number(wk[2]) : null,
    from: range ? isoDay(range[1], range[2], range[3]) : null,
    to: range ? isoDay(range[4], range[5], range[6]) : null,
    url,
  };
  const states = /States-UT'?s Submitted outbreak report \(including NIL report\)\s*(\d+)/i.exec(all.replace(/\s+/g, ' '));
  if (states) report.statesReporting = Number(states[1]);

  const rows = [];
  let cols = null;
  let late = false;
  let row = null;
  const finish = () => {
    if (row) rows.push(row);
    row = null;
  };

  for (const page of pages) {
    const lines = pageLines(page);
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const cells = lineCells(line);
      if (!cells.length) continue;
      const text = cells.map((c) => c.text).join(' ');
      // page number line "4 | Page" at the top
      if (line.y < 48 && /\|\s*Page/i.test(text)) continue;
      if (/reported\s+late/i.test(text) && /previous/i.test(text)) {
        finish();
        late = true;
        cols = null;
        continue;
      }
      if (/^unique\s*id/i.test(cells[0].text.trim()) || (cells.some((c) => /^unique/i.test(c.text.trim())) && cells.some((c) => /comments/i.test(c.text)))) {
        finish();
        // header lines: this one and the ones within ~20 points above/below
        const head = lines.filter((l) => Math.abs(l.y - line.y) <= 20).flatMap(lineCells);
        cols = columnsFrom(head);
        while (li + 1 < lines.length && lines[li + 1].y - line.y <= 20) li++;
        continue;
      }
      if (!cols) continue;
      // The Unique ID is often drawn in two pieces, "BH/SUP/2026/42/" and "1709"; the number
      // can start just past the ID column's limit (week 42 of 2026), so join the two first.
      for (let ci = 0; ci + 1 < cells.length; ci++) {
        if (/^[A-Z]{2}\/[A-Z]{2,4}\/\d{4}\/\d{1,2}\/\s*$/.test(cells[ci].text) && /^\s*\d+\s*$/.test(cells[ci + 1].text)) {
          const a = cells[ci], b = cells.splice(ci + 1, 1)[0];
          cells[ci] = { x: a.x, w: b.x + b.w - a.x, text: a.text.trim() + b.text.trim() };
        }
      }
      // one text per column on this line; a cell Word drew in two pieces is joined back
      const perCol = new Map();
      let prevEnd = new Map();
      let prevKey = null;
      for (const cell of cells) {
        // a lone "-", "/" or "." belongs with the piece before it: in "09-10-" the last "-"
        // can sit just past the Start column's limit (week 42 of 2026)
        const key = prevKey && /^\s*[-/.]\s*$/.test(cell.text) ? prevKey : colOf(cols, cell);
        prevKey = key;
        const had = perCol.get(key);
        const gap = cell.x - (prevEnd.get(key) ?? -1e9);
        perCol.set(key, had == null ? cell.text : had + (gap > 4 && !/\s$/.test(had) && !/^\s/.test(cell.text) ? ' ' : '') + cell.text);
        prevEnd.set(key, cell.x + cell.w);
      }
      const idText = (perCol.get('id') || '').replace(/\s+/g, '');
      const idMatch = ID_RE.exec(idText);
      if (idMatch) {
        finish();
        row = { id: idText, idState: idMatch[1], late, url, parts: {} };
        perCol.delete('id');
      } else if (/^[A-Z0-9][A-Z0-9 \-,.]{10,}$/.test(text.trim()) && !/\d{1,2}[/-]\d{1,2}/.test(text)) {
        // a heading in capitals (e.g. "COVID-19 STATUS") ends the table
        finish();
        cols = null;
        continue;
      }
      if (!row) continue;
      for (const [key, t] of perCol) if (t.trim()) (row.parts[key] ||= []).push(t.replace(/\s+/g, ' ').trim());
    }
  }
  finish();

  // Self-check: every Unique ID printed anywhere in the report must have become a row.
  // A layout change that merges rows (week 42 of 2026 hid 32) then stops the job instead
  // of publishing a short list.
  const printed = new Set((all.match(/\b[A-Z]{2}\/[A-Z]{2,4}\/\d{4}\/\d{1,2}\/\s*\d+/g) || []).map((s) => s.replace(/\s+/g, '')));
  const read = new Set(rows.map((r) => r.id));
  const missing = [...printed].filter((id) => !read.has(id));
  return { report, rows, missing, printed: printed.size };
}

function isoDay(d, monthName, y) {
  const m = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(monthName.slice(0, 3).toLowerCase());
  if (m < 0) return null;
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
// IDSP writes dates day first: 2/10/2026, 19-09-2026, 09.10.2026
function isoDate(s) {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec((s || '').replace(/\s+/g, ''));
  if (!m) return null;
  const y = m[3].length === 2 ? `20${m[3]}` : m[3];
  const mo = Number(m[2]);
  const d = Number(m[1]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
// Numbers only when IDSP gives a plain number; anything else stays as written (or empty).
function count(s) {
  const t = (s || '').trim();
  if (/^\d{1,7}$/.test(t)) return Number(t);
  return t || null;
}

function toItem(r, districts) {
  const P = (k, kind) => joinCell(r.parts[k] || [], kind);
  let stateText = P('state');
  let distText = P('district', 'name');
  // a state name broken across lines whose end landed in the District column ("Nagalan" + "d Noklak",
  // "Uttarakh" + "and Nainital"): give the piece back to the state
  const firstDist = (r.parts.district || [])[0]?.trim().split(' ')[0] ?? '';
  if (firstDist && /^[a-z]/.test(firstDist) && Object.values(STATE_NAMES).flat().includes(norm(stateText + firstDist) && (stateText + firstDist).toLowerCase())) {
    stateText = stateText + firstDist;
    r.parts.district[0] = r.parts.district[0].trim().slice(firstDist.length).trim();
    if (!r.parts.district[0]) r.parts.district.shift();
    distText = P('district', 'name');
  }
  const st = stateCode(stateText, r.idState);
  const comment = P('comments');
  // district left empty in the table: take it from IDSP's own comment ("District: Nashik")
  let distFrom = 'table';
  if (!distText) {
    const m = /District\s*:?\s*([A-Z][A-Za-z.\- ]{2,30}?)(?:[.,;]|\s+District|\s+RRT|$)/.exec(comment);
    if (m) {
      distText = m[1].trim();
      distFrom = 'comment';
    }
  }
  let hit = findDistrict(districts, st, distText);
  // a name broken across two lines of a narrow cell ("Churachandp" + "ur")
  const dp = (r.parts.district || []).map((x) => x.trim()).filter(Boolean);
  if (hit && dp.length > 1 && norm(distText) === hit.key && /\s/.test(distText) && !/\s/.test(hit.name)) distText = dp.join('');
  if (!hit && dp.length > 1) {
    const joined = dp.join('');
    const alt = findDistrict(districts, st, joined);
    if (alt) {
      hit = alt;
      distText = joined;
    }
  }
  const item = {
    id: r.id,
    st,
    state: stateText || null,
    district: distText || null,
    disease: P('disease', 'disease') || null,
    cases: count(P('cases')),
    deaths: count(P('deaths')),
    start: isoDate(P('start', 'date')),
    reported: isoDate(P('reported', 'date')),
    status: P('status') || null,
    note: comment || null,
    late: r.late || undefined,
    url: r.url,
  };
  if (distFrom === 'comment') item.districtFrom = 'comment';
  // a district newer than our map: the district it was formed from
  const nd = !hit && st ? NEW_DISTRICTS[st]?.[norm(distText || '')] : null;
  if (nd) {
    hit = districts.find((d) => d.st === st && d.name === nd.parent) ?? null;
    if (hit) item.newDistrict = { parent: nd.parent, year: nd.year, source: nd.source, ...(nd.alsoFrom ? { alsoFrom: nd.alsoFrom } : {}) };
  }
  if (hit) {
    item.d = hit.i;
    item.lon = hit.lon;
    item.lat = hit.lat;
  } else if (st) {
    const ds = districts.filter((d) => d.st === st);
    if (ds.length) {
      item.lon = round(ds.reduce((a, d) => a + d.lon, 0) / ds.length);
      item.lat = round(ds.reduce((a, d) => a + d.lat, 0) / ds.length);
      item.atState = true;
    }
  }
  return item;
}
const round = (v) => Math.round(v * 1000) / 1000;

// ---------- the list page

async function fetchText(url) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

// The page has one table row per year: <td>2026</td><td> <a title="41st week of 2026" href="…pdf">41st</a> …
function listReports(html) {
  const out = [];
  const rowRe = /<tr[\s\S]*?<\/tr>/gi;
  let m;
  while ((m = rowRe.exec(html))) {
    const tds = m[0].split(/<td[^>]*>/i).slice(1);
    if (tds.length < 2) continue;
    const yearM = /\b(20\d\d)\b/.exec(tds[0].replace(/<[^>]+>/g, ' '));
    if (!yearM) continue;
    const year = Number(yearM[1]);
    const aRe = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let a;
    while ((a = aRe.exec(tds.slice(1).join(' ')))) {
      const label = a[2].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
      const wk = /^(\d{1,2})\s*(?:st|nd|rd|th)?\b/.exec(label);
      let href = a[1].replace(/&amp;/g, '&');
      if (!wk) continue;
      href = new URL(href, LIST_URL).href;
      if (new URL(href).hostname !== 'idsp.mohfw.gov.in' || !/\.pdf$/i.test(href)) continue;
      out.push({ year, week: Number(wk[1]), url: href });
    }
  }
  // newest first; the same week twice keeps the first link
  const seen = new Set();
  return out
    .sort((a, b) => b.year - a.year || b.week - a.week)
    .filter((r) => {
      const k = `${r.year}-${r.week}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

const CACHE_DIR = new URL('pipeline/.cache/idsp/', ROOT);
const cacheName = (url) => createHash('sha1').update(url).digest('hex').slice(0, 16) + '.pdf';

// Old reports drop out of the cache once they are no longer among the newest.
function pruneCache(keepUrls) {
  if (!existsSync(CACHE_DIR)) return;
  const keep = new Set(keepUrls.map(cacheName));
  for (const f of readdirSync(CACHE_DIR)) if (f.endsWith('.pdf') && !keep.has(f)) unlinkSync(new URL(f, CACHE_DIR));
}

async function getPdf(url) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const file = new URL(cacheName(url), CACHE_DIR);
  if (existsSync(file)) return readFileSync(file);
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.subarray(0, 5).toString('latin1').startsWith('%PDF-')) throw new Error(`${url}: not a PDF`);
  writeFileSync(file, buf);
  return buf;
}

// ---------- main

async function main() {
  const districts = loadDistricts();
  let inputs;
  if (offline) {
    if (!offlineFiles.length) throw new Error('--offline needs at least one PDF file');
    const one = offlineFiles.length === 1 ? opt('--report-url') : undefined;
    inputs = offlineFiles.map((f) => ({ buf: readFileSync(toUrl(f)), url: one || SOURCE.list, wanted: null }));
  } else {
    const list = listReports(await fetchText(LIST_URL));
    if (!list.length) throw new Error('no reports found on the Weekly Outbreaks page (page layout changed?)');
    inputs = [];
    for (const r of list.slice(0, REPORTS)) inputs.push({ buf: await getPdf(r.url), url: r.url, wanted: r });
    pruneCache(list.slice(0, REPORTS).map((r) => r.url));
  }

  const reports = [];
  const items = [];
  const problems = [];
  for (const inp of inputs) {
    const { report, rows, missing, printed } = readReport(inp.buf, inp.url);
    if (missing.length) {
      throw new Error(
        `${inp.url}: ${missing.length} of ${printed} outbreak IDs printed in the report were not read as rows ` +
          `(${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ', …' : ''}); the PDF layout may have changed. Keeping the last file.`,
      );
    }
    if (inp.wanted) {
      report.week ??= inp.wanted.week;
      report.year ??= inp.wanted.year;
    }
    const got = rows.map((r) => toItem(r, districts));
    report.count = got.length;
    reports.push(report);
    for (const it of got) {
      it.week = report.week;
      it.year = report.year;
      if (!it.disease || !it.st) problems.push(`${it.id}: missing ${!it.disease ? 'disease' : 'state'}`);
      if (debug) console.log(JSON.stringify(it));
    }
    items.push(...got);
    if (!got.length) problems.push(`week ${report.week}/${report.year}: no outbreak rows read`);
  }

  // one row per Unique ID (a late report may repeat in a later week: keep the newest copy)
  const byId = new Map();
  for (const it of items) if (!byId.has(it.id)) byId.set(it.id, it);
  const kept = [...byId.values()].sort((a, b) => (b.reported || b.start || '').localeCompare(a.reported || a.start || ''));

  if (!kept.length) throw new Error('no outbreaks read from any report: keeping the last file');

  const out = {
    updated: now.toISOString(),
    source: SOURCE,
    credit: CREDIT,
    reports,
    items: kept,
  };
  writeFileSync(outFile, JSON.stringify(out, null, 0).replace(/\},\{"id"/g, '},\n{"id"') + '\n');
  const placed = kept.filter((i) => i.d != null).length;
  console.log(
    `health.json: ${kept.length} outbreaks from ${reports.length} report(s) (weeks ${reports.map((r) => `${r.week}/${r.year}`).join(', ')}); ` +
      `${placed} at their district, ${kept.filter((i) => i.atState).length} at state level`,
  );
  const unplaced = kept.filter((i) => i.d == null).map((i) => `${i.id} ${i.state} / ${i.district}`);
  if (unplaced.length) console.log('Not matched to a district on our map:\n  ' + unplaced.join('\n  '));
  if (problems.length) console.log('Check these rows:\n  ' + problems.join('\n  '));
}

main().catch((err) => {
  console.error(`Health job failed: ${err.message}`);
  process.exit(1);
});
