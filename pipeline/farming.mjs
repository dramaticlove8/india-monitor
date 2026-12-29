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
 * `forPrices` = read only for the prices layer.
 */
const CROPS = [
  { id: 'wheat', query: 'Wheat', names: ['Wheat'] },
  { id: 'paddy', query: 'Paddy(Dhan)(Common)', names: ['Paddy(Common)', 'Paddy(Fine/Superfine/Grade A)', 'Paddy(Basmati)'] },
  { id: 'rice', query: 'Rice', names: ['Rice', 'Rice(Fine/Superfine/Grade A)'] },
  { id: 'maize', query: 'Maize', names: ['Maize'] },
  { id: 'bajra', query: 'Bajra(Pearl Millet/Cumbu)', names: ['Bajra(Pearl Millet/Cumbu)'] },
  { id: 'jowar', query: 'Jowar(Sorghum)', names: ['Jowar(Sorghum)'] },
  { id: 'gram', query: 'Bengal Gram(Gram)(Whole)', names: ['Bengal Gram(Gram)(Whole)'] },
  { id: 'tur', query: 'Arhar (Tur/Red Gram)(Whole)', names: ['Red gram/Arhar/Tur(whole)', 'Arhar (Tur/Red Gram)(Whole)'] },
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

const oldest = new Date(now - MAX_AGE_DAYS * 86400e3).toISOString().slice(0, 10);
const left = { noPrice: 0, old: 0, noState: 0, other: 0 };
const unknownStates = new Set();
/** code → crop id → market key → newest record of that market */
const byState = new Map();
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
  if (!byState.has(code)) byState.set(code, new Map());
  const crops = byState.get(code);
  if (!crops.has(crop.id)) crops.set(crop.id, new Map());
  const markets = crops.get(crop.id);
  // One row per market and variety; a market's newest day wins.
  const mk = `${norm(r.district)}|${norm(r.market)}|${norm(r.variety)}`;
  const row = { market: title(r.market), district: title(r.district), variety: title(r.variety), date, modal, min: min ?? modal, max: max ?? modal };
  const had = markets.get(mk);
  if (!had || had.date < date) markets.set(mk, row);
}

const states = {};
let newest = null;
for (const [code, crops] of [...byState].sort(([a], [b]) => a.localeCompare(b))) {
  const out = {};
  for (const c of CROPS) {
    const rows = [...(crops.get(c.id)?.values() ?? [])];
    if (!rows.length) continue;
    const mid = Math.round(median(rows.map((x) => x.modal)));
    // Example mandis: newest day first, then those closest to the state price (typical, not extreme).
    rows.sort((a, b) => b.date.localeCompare(a.date) || Math.abs(a.modal - mid) - Math.abs(b.modal - mid));
    const date = rows[0].date;
    if (!newest || date > newest) newest = date;
    out[c.id] = {
      modal: mid,
      min: Math.min(...rows.map((x) => x.min)),
      max: Math.max(...rows.map((x) => x.max)),
      markets: new Set(rows.map((x) => `${x.district}|${x.market}`)).size,
      varieties: new Set(rows.map((x) => x.variety)).size,
      date,
      top: rows.slice(0, TOP_MARKETS).map((x) => [x.market, x.district, x.variety, x.modal, x.date]),
    };
  }
  if (Object.keys(out).length) states[code] = out;
}

// A crop whose request failed this run keeps its prices from the last file (each keeps its own date,
// and the site leaves out prices older than maxAgeDays).
const failedIds = new Set(failed);
if (failedIds.size && previous?.sample === false) {
  for (const [code, crops] of Object.entries(previous.states ?? {})) {
    for (const id of failedIds) {
      if (crops[id] && crops[id].date >= oldest && !states[code]?.[id]) (states[code] ??= {})[id] = crops[id];
    }
  }
}

if (!offline && Object.keys(states).length === 0) {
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
  states,
};
writeFileSync(outFile, JSON.stringify(out).replace(/\},"(\w\w)":\{"/g, '},\n"$1":{"') + '\n');

const cropCount = Object.values(states).reduce((n, s) => n + Object.keys(s).length, 0);
console.log(
  `Farming: ${records.length} records → ${Object.keys(states).length} states, ${cropCount} state-crop prices ` +
    `(left out: ${left.noPrice} no price, ${left.old} older than ${MAX_AGE_DAYS} days, ${left.noState} unknown state, ${left.other} other crops).`,
);
if (unknownStates.size) console.log('State names not matched:', [...unknownStates].join(', '));
if (failed.length) console.log('Commodities not read this run:', failed.join(', '));
