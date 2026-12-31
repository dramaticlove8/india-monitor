// Crop prices in the mandis (wholesale markets), by state, from Agmarknet's
// "Current Daily Price of Various Commodities from Various Markets (Mandi)" on the
// Open Government Data Platform India (data.gov.in):
// https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi
// Licence: Government Open Data License – India (GODL), https://www.data.gov.in/Godl
// Terms and credit: docs/farming-sources.md
//
//   node pipeline/farming.mjs [--key-file <file>] [--out <file>] [--force]
//   node pipeline/farming.mjs --offline <saved records.json> [--out <file>] [--now <iso>]
//
// The API key comes ONLY from the DATA_GOV_IN_KEY environment variable (a GitHub
// Actions secret) or from a file named with --key-file that holds a line
// DATA_GOV_IN_KEY=... (keep that file out of git). It is never written anywhere.
//
// Gentle on data.gov.in (it has blocked heavy use before):
//  - runs at most once every MIN_GAP_HOURS (the last read time is kept in farming.json);
//    --force reads anyway
//  - one small filtered request per commodity (filters[commodity]=…), one at a time,
//    GAP_MS apart, at most MAX_PAGES pages of PAGE records each
//
// SHARED WITH THE PRICES LAYER: the same dataset also feeds the "Fuel and food prices" layer
// (onion, tomato, potato). This script reads those commodities too and saves every raw
// record it read (no key) to pipeline/.cache/mandi-records.json as { resource, readAt,
// failed, records }. pipeline/prices.mjs reads that file first (when readAt is under 7 h old
// and `failed` has no onion/tomato/potato) and calls the API itself only otherwise.
// Keep stable: the path, those fields, the crop ids in `failed`, the raw field names, and
// this job's step running before the prices step in update-data.yml.
//
// 1. For each commodity: reads its records (state, district, market, variety, arrival
//    date, min / max / modal price in ₹ per quintal).
// 2. Leaves out records without a usable price, with min > max, or older than MAX_AGE_DAYS.
// 3. Per state and crop: the median of the markets' modal prices, the lowest min and
//    highest max, how many markets, the newest arrival date, and up to TOP_MARKETS
//    example markets (newest first, then closest to the state price). Varieties of one crop are taken together; the card says so.
// 4. Writes web/public/data/farming.json with sample: false, the source, the credit GODL
//    asks for, and the read time. Prices are shown exactly as reported.
// If the API cannot be read at all, the old file is kept and the job fails.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const RESOURCE = '9ef84268-d588-465a-a308-a864a43d0070';
const API = `https://api.data.gov.in/resource/${RESOURCE}`;
const PAGE = 1000;
const MAX_PAGES = 4;
const GAP_MS = 1500;
const MIN_GAP_HOURS = 6;
const MAX_AGE_DAYS = 7;
/** An all-India price from the last file is kept over a much thinner new one while at most this many days older. */
const NATIONAL_KEEP_DAYS = 2;
const TOP_MARKETS = 4;
const ROOT = new URL('..', import.meta.url);
const STATES_TS = new URL('web/src/data/states.ts', ROOT);
const CACHE_DIR = new URL('pipeline/.cache/', ROOT);
const CACHE_FILE = new URL('mandi-records.json', CACHE_DIR);
const USER_AGENT = 'IndiaMonitor-farming/0.1 (+https://github.com/dramaticlove8/india-monitor)';

/**
 * Crops for this layer. `query` = what we ask data.gov.in for: its filter is a loose word
 * match, so one query also brings related commodities (e.g. "Onion" → also "Onion Green").
 * `names` = the commodity names kept for the crop, exactly as the dataset writes them
 * (checked against a live read on 28 Dec 2026; several names = taken together).
 * `forPrices` = read only for the prices layer. `sameThing` = its names are one grade spelled two ways.
 */
const CROPS = [
  { id: 'wheat', query: 'Wheat', names: ['Wheat'] },
  { id: 'paddy', query: 'Paddy(Dhan)(Common)', names: ['Paddy(Common)', 'Paddy(Fine/Superfine/Grade A)', 'Paddy(Basmati)'] },
  { id: 'rice', query: 'Rice', names: ['Rice', 'Rice(Fine/Superfine/Grade A)'] },
  { id: 'maize', query: 'Maize', names: ['Maize'] },
  { id: 'bajra', query: 'Bajra(Pearl Millet/Cumbu)', names: ['Bajra(Pearl Millet/Cumbu)'] },
  { id: 'jowar', query: 'Jowar(Sorghum)', names: ['Jowar(Sorghum)'] },
  { id: 'gram', query: 'Bengal Gram(Gram)(Whole)', names: ['Bengal Gram(Gram)(Whole)'] },
  { id: 'tur', query: 'Arhar (Tur/Red Gram)(Whole)', names: ['Red gram/Arhar/Tur(whole)', 'Arhar (Tur/Red Gram)(Whole)'], sameThing: true },
  { id: 'mustard', query: 'Mustard', names: ['Mustard'] },
  { id: 'soybean', query: 'Soyabean', names: ['Soyabean'] },
  { id: 'groundnut', query: 'Groundnut', names: ['Groundnut'] },
  { id: 'cotton', query: 'Cotton', names: ['Cotton'] },
  // Read only for the "Fuel and food prices" layer (shared fetch, see above).
  { id: 'onion', query: 'Onion', names: ['Onion'], forPrices: true },
  { id: 'potato', query: 'Potato', names: ['Potato'], forPrices: true },
  { id: 'tomato', query: 'Tomato', names: ['Tomato'], forPrices: true },
];

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const offline = opt('--offline');
const force = args.includes('--force');
const outFile = opt('--out') ?? new URL('web/public/data/farming.json', ROOT);
const now = opt('--now') ? Date.parse(opt('--now')) : Date.now();

// State names → our two-letter codes, from the site's own list (as in air-quality.mjs).
const norm = (s) => String(s ?? '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');
const STATE_CODE = new Map();
for (const m of readFileSync(STATES_TS, 'utf8').matchAll(/code: '(\w\w)', name: \{ en: '([^']+)'/g)) {
  STATE_CODE.set(norm(m[2]), m[1]);
}
for (const [alias, code] of Object.entries({
  orissa: 'OD', pondicherry: 'PY', jammuandkashmir: 'JK', andamanandnicobar: 'AN', andamanandnicobarislands: 'AN',
  dadraandnagarhaveli: 'DH', damananddiu: 'DH', dadraandnagarhavelianddamananddiu: 'DH', keralam: 'KL', nctofdelhi: 'DL', uttrakhand: 'UK', chattisgarh: 'CG',
})) {
  STATE_CODE.set(alias, code);
}

// ---------- skip when the last read is recent ----------
let previous = null;
try {
  if (existsSync(outFile)) previous = JSON.parse(readFileSync(outFile, 'utf8'));
} catch {
  previous = null;
}
if (!offline && !force && previous?.sample === false && previous.readAt) {
  const hours = (now - Date.parse(previous.readAt)) / 3600e3;
  if (hours >= 0 && hours < MIN_GAP_HOURS) {
    console.log(`Farming: last read ${hours.toFixed(1)} h ago (< ${MIN_GAP_HOURS} h); not reading data.gov.in this run.`);
    process.exit(0);
  }
}

// ---------- reading ----------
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FIELDS = ['state', 'district', 'market', 'commodity', 'variety', 'grade', 'arrival_date', 'min_price', 'max_price', 'modal_price'];
const NEEDED = ['state', 'district', 'market', 'commodity', 'arrival_date', 'modal_price'];
const slim = (r) => Object.fromEntries(FIELDS.map((f) => [f, r[f] ?? r[f.charAt(0).toUpperCase() + f.slice(1)] ?? '']));

async function fetchCommodity(key, name, first) {
  const out = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    if (!(first && page === 0)) await sleep(GAP_MS);
    const url = `${API}?api-key=${encodeURIComponent(key)}&format=json&limit=${PAGE}&offset=${page * PAGE}`
      + `&filters[commodity]=${encodeURIComponent(name)}`;
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`data.gov.in answered ${res.status} for ${name}`);
    const body = await res.json();
    if (!Array.isArray(body.records)) throw new Error(`data.gov.in answer for ${name} has no records list`);
    // The fields this job needs: if data.gov.in renames them, stop before writing anything.
    const r0 = body.records[0];
    if (r0) {
      const missing = NEEDED.filter((f) => r0[f] == null && r0[f.charAt(0).toUpperCase() + f.slice(1)] == null);
      if (missing.length) throw Object.assign(new Error(`data.gov.in records for ${name} have no ${missing.join(', ')} (format changed?)`), { format: true });
    }
    out.push(...body.records.map(slim));
    const total = Number(body.total) || 0;
    if (body.records.length < PAGE || out.length >= total) break;
  }
  return out;
}

let records = [];
let readAt = new Date(now).toISOString();
const failed = [];
if (offline) {
  const saved = JSON.parse(readFileSync(offline, 'utf8'));
  records = saved.records ?? saved;
  readAt = saved.readAt ?? readAt;
} else {
  const key = readKey();
  let first = true;
  const seen = new Set();
  for (const crop of CROPS) {
    try {
      const got = await fetchCommodity(key, crop.query, first);
      // Queries overlap (loose match), so the same record can come twice: keep it once.
      let added = 0;
      for (const r of got) {
        const id = FIELDS.map((f) => r[f]).join('|');
        if (seen.has(id)) continue;
        seen.add(id);
        records.push(r);
        added++;
      }
      console.log(`  ${crop.query}: ${got.length} records (${added} new)`);
    } catch (err) {
      if (err.format) {
        console.error(`Farming: ${err.message}. Keeping the old file; pipeline/farming.mjs needs updating.`);
        process.exit(1);
      }
      failed.push(crop.id);
      console.warn(`  ${crop.query}: ${err.message}`);
    }
    first = false;
  }
  if (records.length === 0) {
    console.error('Farming: no records read from data.gov.in; keeping the old file.');
    process.exit(1);
  }
  // The shared raw records, for the prices layer (and for --offline tests). No key in them.
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(CACHE_FILE, JSON.stringify({ resource: RESOURCE, readAt, failed, records }));
}
if (opt('--save')) writeFileSync(opt('--save'), JSON.stringify({ readAt, records }));

// ---------- grouping ----------
const nameToCrop = new Map();
for (const c of CROPS) for (const n of c.names) nameToCrop.set(norm(n), c);

/** "28/12/2026" or "28-12-2026" or "2026-12-28" → "2026-12-28". */
function isoDate(s) {
  const v = String(s ?? '').trim();
  let m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(v);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}
const price = (v) => {
  const n = Number(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const title = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);

// ---------- MSP (typed in from the government's releases: pipeline/farming-msp.json) ----------
const MSP = JSON.parse(readFileSync(new URL('pipeline/farming-msp.json', ROOT), 'utf8'));
/** The MSP grade a record belongs to, where the government sets more than one ('' = the crop's main grade). */
function mspGrade(cropId, r) {
  if (cropId === 'paddy') {
    const c = norm(r.commodity);
    if (c.includes('basmati')) return null; // no MSP for basmati
    return c.includes('grade') ? 'gradeA' : 'common';
  }
  if (cropId === 'jowar' && /maldandi/i.test(r.variety)) return 'maldandi';
  return '';
}
/** MSP for a crop (and grade) on a date: [₹, grade key or '', season id], or null. */
function mspFor(cropId, date, grade = '') {
  if (grade === null) return null;
  const season = MSP.seasons.find((x) => x.from <= date && date <= x.to && x.msp[cropId] != null);
  if (!season) return null;
  const m = season.msp[cropId];
  if (typeof m === 'number') return [m, '', season.id];
  const g = grade || m.main;
  return m.grades[g] != null ? [m.grades[g], g, season.id] : null;
}

// ---------- districts on our map (for district prices when zoomed in) ----------
const DISTRICTS = JSON.parse(readFileSync(new URL('web/public/data/india-districts.json', ROOT), 'utf8')).labels;
/** Lower-case letters only, without words in brackets: "Jalaun (Orai)" → "jalaun". */
const dnorm = (s) => norm(String(s ?? '').replace(/\(.*?\)/g, ''));
const DIST_ALIAS = {
  // Agmarknet spelling → our map's name, where neither the spelling nor the closeness test finds it
  'chattrapatisambhajinagar': 'aurangabad', 'ahilyanagar': 'ahmadnagar', 'dharashiv': 'osmanabad', 'narmadapuram': 'hoshangabad',
  'spsrnellore': 'nellore', 'bellary': 'ballari', 'medinipurw': 'paschimmedinipur', 'medinipure': 'purbamedinipur',
  'raebarelli': 'raebareli', 'badaun': 'budaun', 'mau': 'mau', 'thenkasi': 'tenkasi', 'pondicherry': 'puducherry',
  'gondiya': 'gondia', 'davangere': 'davanagere', 'chamarajanagar': 'chamrajnagar', 'janjgeerchampa': 'janjgirchampa',
};
const lev = (a, b) => {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length];
};
const districtCache = new Map();
/** Agmarknet district → [our map's name, lon, lat], or null (e.g. a district newer than our map). */
function findDistrict(code, name) {
  const key = `${code}|${name}`;
  if (districtCache.has(key)) return districtCache.get(key);
  const want = DIST_ALIAS[dnorm(name)] ?? dnorm(name);
  const inState = DISTRICTS.filter((l) => l[1] === code);
  let hit = inState.find((l) => dnorm(l[0]) === want);
  // Close spellings only (Amarawati/Amravati, Banaskanth/Banaskantha), never a short name.
  if (!hit && want.length >= 5) {
    const near = inState.map((l) => [l, lev(dnorm(l[0]), want)]).filter(([, n]) => n <= (want.length >= 8 ? 2 : 1)).sort((a, b) => a[1] - b[1]);
    if (near.length && (near.length === 1 || near[0][1] < near[1][1])) hit = near[0][0];
  }
  const out = hit ? [hit[0], hit[2], hit[3]] : null;
  districtCache.set(key, out);
  return out;
}

const oldest = new Date(now - MAX_AGE_DAYS * 86400e3).toISOString().slice(0, 10);
const left = { noPrice: 0, old: 0, noState: 0, other: 0, outlier: 0 };
const unknownStates = new Set();

// Pass 1: usable records.
const usable = [];
for (const r of records) {
  const crop = nameToCrop.get(norm(r.commodity));
  if (!crop || crop.forPrices) {
    left.other++;
    continue;
  }
  const modal = price(r.modal_price);
  const min = price(r.min_price);
  const max = price(r.max_price);
  if (modal == null || (min != null && max != null && min > max)) {
    left.noPrice++;
    continue;
  }
  const date = isoDate(r.arrival_date);
  if (!date || date < oldest) {
    left.old++;
    continue;
  }
  const code = STATE_CODE.get(norm(r.state));
  if (!code) {
    unknownStates.add(r.state);
    left.noState++;
    continue;
  }
  usable.push({ r, crop, code, date, modal, min: min ?? modal, max: max ?? modal });
}

// Pass 2: leave out prices far from the crop's all-India middle (OUTLIER times higher or lower):
// these are almost always typing slips (₹ per kg entered as ₹ per quintal, a missing zero).
const OUTLIER = 3;
const cropMid = new Map();
for (const c of CROPS) {
  const xs = usable.filter((u) => u.crop === c).map((u) => u.modal);
  if (xs.length) cropMid.set(c.id, median(xs));
}
/** code → crop id → market key → newest row of that market */
const byState = new Map();
/** code → crop id → date → modal prices that day (for the history) */
const daily = new Map();
for (const u of usable) {
  const mid = cropMid.get(u.crop.id);
  if (u.modal > mid * OUTLIER || u.modal < mid / OUTLIER) {
    left.outlier++;
    continue;
  }
  const { r, crop, code, date } = u;
  if (!byState.has(code)) byState.set(code, new Map());
  const crops = byState.get(code);
  if (!crops.has(crop.id)) crops.set(crop.id, new Map());
  const markets = crops.get(crop.id);
  // One row per market and variety; a market's newest day wins.
  const mk = `${norm(r.district)}|${norm(r.market)}|${norm(r.commodity)}|${norm(r.variety)}`;
  const row = {
    market: title(r.market), district: title(r.district), variety: title(r.variety), commodity: title(r.commodity),
    date, modal: u.modal, min: u.min, max: u.max, mspGrade: mspGrade(crop.id, r),
  };
  const had = markets.get(mk);
  if (!had || had.date < date) markets.set(mk, row);
  if (!daily.has(code)) daily.set(code, new Map());
  const dc = daily.get(code);
  if (!dc.has(crop.id)) dc.set(crop.id, new Map());
  const dd = dc.get(crop.id);
  if (!dd.has(date)) dd.set(date, []);
  dd.get(date).push(u.modal);
}

/** Grades shown apart when their prices differ this much (highest grade middle ÷ lowest). */
const GRADE_SPREAD = 1.4;
const MAX_GRADES = 4;
/** A grade counts when at least this share of the state's mandis sell it. */
const GRADE_SHARE = 0.1;
/** "Paddy(Fine/Superfine/Grade A)" → "Fine/Superfine/Grade A"; "Rice" → "Common". */
const commodityPart = (c) => /\((.+)\)\s*$/.exec(c)?.[1] ?? 'Common';
/** Rows split into grades when the prices of the grades are far apart: [label, rows][] or null. */
function gradesOf(crop, rows) {
  const tries = [];
  if (crop.names.length > 1 && !crop.sameThing) tries.push((x) => commodityPart(x.commodity));
  tries.push((x) => x.variety || 'Other');
  for (const keyOf of tries) {
    const groups = new Map();
    for (const x of rows) {
      const k = keyOf(x);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(x);
    }
    // Only grades sold in a fair share of the mandis count (one odd mandi does not split a state).
    const total = new Set(rows.map((x) => `${x.district}|${x.market}`)).size;
    const need = Math.max(1, Math.ceil(total * GRADE_SHARE));
    const big = [...groups].filter(([, g]) => new Set(g.map((x) => `${x.district}|${x.market}`)).size >= need);
    if (big.length < 2) continue;
    const mids = big.map(([, g]) => median(g.map((x) => x.modal)));
    if (Math.max(...mids) / Math.min(...mids) >= GRADE_SPREAD) return big;
  }
  return null;
}

const HISTORY_DAYS = 60;
const prevHistory = previous?.sample === false ? previous.history ?? {} : {};
/** [first date, values per day (null = no price that day)] → Map date → value */
function unpackHistory(h) {
  const m = new Map();
  if (!Array.isArray(h) || !Array.isArray(h[1])) return m;
  h[1].forEach((v, i) => v != null && m.set(addDays(h[0], i), v));
  return m;
}
const history = {};

const states = {};
let newest = null;
const nationalRows = new Map();
for (const [code, crops] of [...byState].sort(([a], [b]) => a.localeCompare(b))) {
  const out = {};
  for (const c of CROPS) {
    const rows = [...(crops.get(c.id)?.values() ?? [])];
    if (!rows.length) continue;
    if (!nationalRows.has(c.id)) nationalRows.set(c.id, []);
    nationalRows.get(c.id).push(...rows.map((x) => ({ ...x, code })));
    const mid = Math.round(median(rows.map((x) => x.modal)));
    // Example mandis: newest day first, then those closest to the state price (typical, not extreme).
    rows.sort((a, b) => b.date.localeCompare(a.date) || Math.abs(a.modal - mid) - Math.abs(b.modal - mid));
    const date = rows[0].date;
    if (!newest || date > newest) newest = date;
    const p = {
      modal: mid,
      min: Math.min(...rows.map((x) => x.min)),
      max: Math.max(...rows.map((x) => x.max)),
      markets: new Set(rows.map((x) => `${x.district}|${x.market}`)).size,
      varieties: new Set(rows.map((x) => x.variety)).size,
      date,
      top: rows.slice(0, TOP_MARKETS).map((x) => [x.market, x.district, x.variety, x.modal, x.date]),
    };
    // MSP: the crop's main grade (the state price may mix grades; the card says which grade).
    const msp = mspFor(c.id, date);
    if (msp) p.msp = msp;
    // Grades far apart in price: one line each (most mandis first), each with its own MSP where there is one.
    const grades = gradesOf(c, rows);
    if (grades) {
      p.grades = grades
        .map(([label, g]) => {
          const gm = Math.round(median(g.map((x) => x.modal)));
          const gd = g.reduce((a, x) => (x.date > a ? x.date : a), '');
          // The MSP grade most of the group's rows belong to.
          const counts = new Map();
          for (const x of g) counts.set(x.mspGrade, (counts.get(x.mspGrade) ?? 0) + 1);
          const mg = [...counts].sort((a, b) => b[1] - a[1])[0][0];
          const gr = mspFor(c.id, gd, mg);
          return { label, modal: gm, markets: new Set(g.map((x) => `${x.district}|${x.market}`)).size, ...(gr ? { msp: gr } : {}) };
        })
        .sort((a, b) => b.markets - a.markets || b.modal - a.modal)
        .slice(0, MAX_GRADES)
        .map((g) => [g.label, g.modal, g.markets, ...(g.msp ? [g.msp] : [])]);
    }
    // District prices (for the map when zoomed in): [map name, ₹, mandis, lon, lat].
    const byDist = new Map();
    for (const x of rows) {
      const d = findDistrict(code, x.district);
      if (!d) continue;
      if (!byDist.has(d[0])) byDist.set(d[0], { d, xs: [], m: new Set() });
      const e = byDist.get(d[0]);
      e.xs.push(x.modal);
      e.m.add(x.market);
    }
    if (byDist.size) p.dist = [...byDist.values()].map((e) => [e.d[0], Math.round(median(e.xs)), e.m.size, e.d[1], e.d[2]]);
    out[c.id] = p;
  }
  if (Object.keys(out).length) states[code] = out;
}

// A state or crop missing from this read (the source holds the current day's arrivals, so early reads
// have only the mandis that have reported so far) keeps its last price from the previous file, up to
// MAX_AGE_DAYS old. Each price keeps its own date, which the site shows and marks when old.
const freshStates = Object.keys(states).length;
let carried = 0;
if (previous?.sample === false) {
  for (const [code, crops] of Object.entries(previous.states ?? {})) {
    for (const [id, p] of Object.entries(crops)) {
      if (!CROPS.some((c) => c.id === id && !c.forPrices) || states[code]?.[id] || !(p?.date >= oldest)) continue;
      (states[code] ??= {})[id] = p;
      carried++;
    }
  }
}

// History: one value per day (the middle of that day's mandi prices), kept HISTORY_DAYS days.
// Days read again later (more mandis reported) are replaced; older days come from the last file.
for (const code of new Set([...Object.keys(prevHistory), ...daily.keys()])) {
  for (const c of CROPS) {
    const m = unpackHistory(prevHistory[code]?.[c.id]);
    for (const [date, xs] of daily.get(code)?.get(c.id) ?? []) m.set(date, Math.round(median(xs)));
    if (!m.size) continue;
    const last = [...m.keys()].sort().at(-1);
    const first = addDays(last, -(HISTORY_DAYS - 1));
    const days = [...m.keys()].filter((d) => d >= first).sort();
    if (!days.length) continue;
    const start = days[0];
    const n = Math.round((Date.parse(last) - Date.parse(start)) / 86400e3) + 1;
    (history[code] ??= {})[c.id] = [start, Array.from({ length: n }, (_, i) => m.get(addDays(start, i)) ?? null)];
  }
}
// Week change: the newest day against 7 days before it (6 or 8 days if that day has no price).
for (const [code, crops] of Object.entries(states)) {
  for (const [id, p] of Object.entries(crops)) {
    const m = unpackHistory(history[code]?.[id]);
    const last = [...m.keys()].sort().at(-1);
    if (!last) continue;
    const before = [7, 6, 8].map((n) => m.get(addDays(last, -n))).find((v) => v != null);
    if (before && !p.grades) p.wk = Math.round(((m.get(last) - before) / before) * 1000) / 10;
  }
}

// All-India middle per crop (for shading the states on the map, and the home page).
const national = {};
for (const c of CROPS) {
  const rows = nationalRows.get(c.id);
  if (!rows?.length) continue;
  const markets = new Set(rows.map((x) => `${x.code}|${x.district}|${x.market}`)).size;
  // An early read with far fewer mandis than the last file keeps the last all-India price (with its own
  // date) while that is at most NATIONAL_KEEP_DAYS older, so a morning read does not swing the shading.
  const prev = previous?.sample === false ? previous.national?.[c.id] : null;
  const newestHere = rows.reduce((a, x) => (x.date > a ? x.date : a), '');
  if (prev && prev.markets >= markets * 2 && prev.date >= addDays(newestHere, -NATIONAL_KEEP_DAYS)) {
    national[c.id] = prev;
    continue;
  }
  national[c.id] = {
    modal: Math.round(median(rows.map((x) => x.modal))),
    markets,
    states: new Set(rows.map((x) => x.code)).size,
    date: rows.reduce((a, x) => (x.date > a ? x.date : a), ''),
  };
  const msp = mspFor(c.id, national[c.id].date);
  if (msp) national[c.id].msp = msp;
}

// A crop whose request failed this run keeps its prices from the last file (each keeps its own date,
// and the site leaves out prices older than maxAgeDays).
const failedIds = new Set(failed);
if (failedIds.size && previous?.sample === false) {
  // (Their state prices were already carried over above, with every other missing price.)
  for (const id of failedIds) if (previous.national?.[id] && !national[id]) national[id] = previous.national[id];
}

if (!offline && freshStates === 0) {
  console.error(`Farming: no usable crop prices in ${records.length} records; keeping the old file.`);
  process.exit(1);
}

const out = {
  sample: false,
  generatedAt: new Date(now).toISOString(),
  readAt,
  newestArrival: newest,
  maxAgeDays: MAX_AGE_DAYS,
  unit: 'INR per quintal',
  source: {
    name: 'Directorate of Marketing and Inspection (Agmarknet), Ministry of Agriculture and Farmers Welfare',
    dataset: 'Current Daily Price of Various Commodities from Various Markets (Mandi)',
    url: 'https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi',
    repository: 'Open Government Data Platform India',
    licence: 'Government Open Data License – India',
    licenceUrl: 'https://www.data.gov.in/Godl',
  },
  crops: CROPS.filter((c) => !c.forPrices).map((c) => ({ id: c.id, names: c.names })),
  failed: failed.filter((id) => !CROPS.find((c) => c.id === id)?.forPrices),
  // MSP seasons used (id → the government release the figures were typed in from).
  msp: Object.fromEntries(MSP.seasons.map((x) => [x.id, x.source])),
  outlierFactor: OUTLIER,
  national,
  states,
  history,
};
writeFileSync(outFile, JSON.stringify(out).replace(/\]?\},"(\w\w)":\{"/g, (m) => m.replace(/,"/, ',\n"')) + '\n');

const cropCount = Object.values(states).reduce((n, s) => n + Object.keys(s).length, 0);
console.log(
  `Farming: ${records.length} records → ${Object.keys(states).length} states, ${cropCount} state-crop prices` +
    `${carried ? ` (${carried} kept from the last file: not in this read yet)` : ''} ` +
    `(left out: ${left.noPrice} no price, ${left.old} older than ${MAX_AGE_DAYS} days, ${left.noState} unknown state, ${left.other} other crops, ${left.outlier} far off the all-India price).`,
);
if (unknownStates.size) console.log('State names not matched:', [...unknownStates].join(', '));
if (failed.length) console.log('Commodities not read this run:', failed.join(', '));
