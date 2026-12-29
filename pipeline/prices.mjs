// Fuel and food prices: petrol and diesel in the four metro cities (Delhi, Mumbai, Kolkata,
// Chennai); onion, tomato and potato there and in 11 more big cities.
//
//  - Petrol and diesel: PPAC (Petroleum Planning & Analysis Cell, Ministry of Petroleum
//    and Natural Gas), "Retail Selling Price (RSP) of Petrol and Diesel in Metro Cities".
//    PPAC's daily PDF gives the price at Indian Oil (IOC/IOCL) outlets ("RSP of
//    Petrol/Diesel is for IOC"). Terms: ppac.gov.in/terms-conditions (free reproduction
//    with prominent credit). The PDF is read with our own small reader (pdf-text.mjs).
//  - Onion, tomato, potato: Agmarknet's "Current Daily Price of Various Commodities from
//    Various Markets (Mandi)" on data.gov.in (GODL licence, credit required). These are
//    WHOLESALE mandi prices in rupees per quintal (100 kg), not shop prices.
// DoCA's Price Monitoring Cell (fcainfoweb.nic.in) is NOT used: it needs emailed permission.
// Terms and credit: docs/price-sources.md
//
//   node pipeline/prices.mjs [--key-file <file>] [--out <file>] [--force]
//   node pipeline/prices.mjs --offline-pdf <metro.pdf> [--offline-mandi <dir> | --shared <mandi-records.json> [--any-age]] [--out <file>]
//
// The data.gov.in key comes ONLY from the DATA_GOV_IN_KEY environment variable (a GitHub
// Actions secret) or from a --key-file holding a line DATA_GOV_IN_KEY=... (keep it out of git).
//
// Requests are kept small, as the sites ask:
//  - The run is skipped when the last file was made less than MIN_HOURS ago (unless --force).
//  - PPAC: one page read; the PDF (about 3 MB) is downloaded only when its link has changed.
//  - data.gov.in: first the farming job's shared raw rows (pipeline/.cache/mandi-records.json,
//    written by pipeline/farming.mjs just before this job, onion/tomato/potato included): no
//    request of our own. Only when that file is missing, older than 7 hours, or lacks one of the
//    three: one filtered request per city district (state + district, at most 200 rows), a city's
//    next district only while a vegetable is still missing (4-7 requests).
// If one source fails, its last values are kept (with their own dates) and the other is still updated.
//
// Also written, from the same data (no extra requests):
//  - fuel.history: each metro's petrol and diesel price on each day it changed (plus the first and
//    newest day), from the same PPAC PDF (it lists about the last four months, every day), joined
//    with last run's history so it keeps growing;
//  - food.history: each city's modal price per vegetable per day, kept HISTORY_DAYS days, built up
//    run by run (Agmarknet's dataset only holds the latest days);
//  - food.india: the all-India typical price (median of all reporting mandis' modal prices) per
//    vegetable, from the farming job's shared rows (all states), with its own history.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pdfRows, pdfText } from './pdf-text.mjs';

const ROOT = new URL('..', import.meta.url);
const MIN_HOURS = 6;
/** Mandi prices older than this are dropped (a mandi that stopped reporting). */
const MANDI_MAX_DAYS = 7;
const PPAC_PAGE = 'https://ppac.gov.in/retail-selling-price-rsp-of-petrol-diesel-and-domestic-lpg/rsp-of-petrol-and-diesel-in-metro-cities-since-16-6-2017';
const PPAC_HOST = 'https://ppac.gov.in/';
const RESOURCE = '9ef84268-d588-465a-a308-a864a43d0070';
const API = `https://api.data.gov.in/resource/${RESOURCE}`;
const USER_AGENT = 'IndiaMonitor-prices/0.1 (+https://github.com/dramaticlove8/india-monitor)';
const GAP_MS = 1500;
/** The farming job's saved raw rows of the same dataset (see sharedRows). */
const SHARED_FILE = new URL('pipeline/.cache/mandi-records.json', ROOT);
/** Shared rows older than this are not used (the farming job reads every 6 hours). */
const SHARED_MAX_HOURS = 7;

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const outFile = opt('--out') ?? new URL('web/public/data/prices.json', ROOT);
const offlinePdf = opt('--offline-pdf');
const offlineMandi = opt('--offline-mandi');
const force = args.includes('--force') || !!offlinePdf;
const now = Date.now();

/**
 * The four metros (metro: true, in PPAC's column order) and 11 more big cities with vegetable prices
 * only. `markets`: the main wholesale mandis, best first. `strict`: only those markets (never another
 * market of the district, which may be a far-off town). The other cities' markets were chosen from
 * the rows of 28 Dec 2026 (docs/price-sources.md). Lucknow, Patna, Thiruvananthapuram, Bhubaneswar
 * and Chandigarh had no main-market rows that day, so they are not listed. Kochi is left out: its
 * Ernakulam markets reported prices several times the wholesale level (potato ₹66 a kg against an
 * all-India ₹14), so they look like retail markets, not mandis.
 */
const CITIES = [
  { id: 'delhi', metro: true, st: 'DL', name: { en: 'Delhi', hi: 'Delhi' }, lat: 28.6139, lon: 77.209, state: 'NCT of Delhi', districts: ['Delhi'], markets: [/azadpur/i, /keshopur/i, /gazipur|shahdara/i] },
  { id: 'mumbai', metro: true, st: 'MH', name: { en: 'Mumbai', hi: 'Mumbai' }, lat: 19.076, lon: 72.8777, state: 'Maharashtra', districts: ['Mumbai', 'Thane'], markets: [/vashi|mumbai/i] },
  // Chennai's wholesale market (Koyambedu) does not report to Agmarknet (checked 28 Dec 2026), so
  // Chennai uses farmers' markets (Uzhavar Sandhai) INSIDE the city only (strict: no other market in
  // those districts): Ambattur (Thiruvallur district), then Pallavaram, Nanganallur, Medavakkam,
  // Jameenrayapettai (Chengalpet district). The card says these are farmers' markets, not mandis.
  { id: 'chennai', metro: true, st: 'TN', name: { en: 'Chennai', hi: 'Chennai' }, lat: 13.0827, lon: 80.2707, state: 'Tamil Nadu', districts: ['Chennai', 'Thiruvallur', 'Chengalpet'], strict: true,
    markets: [/koyambedu/i, /^chennai/i, /ambattur/i, /pallavaram/i, /nanganallur/i, /medavakkam/i, /jameenrayapettai/i] },
  { id: 'kolkata', metro: true, st: 'WB', name: { en: 'Kolkata', hi: 'Kolkata' }, lat: 22.5726, lon: 88.3639, state: 'West Bengal', districts: ['Kolkata'], markets: [/bara bazar|posta/i, /sealdah|koley/i] },
  // Vegetables only (PPAC's daily table covers the four metros).
  { id: 'bengaluru', st: 'KA', name: { en: 'Bengaluru', hi: 'Bengaluru' }, lat: 12.9716, lon: 77.5946, state: 'Karnataka', districts: ['Bengaluru'], strict: true, markets: [/^bengaluru apmc/i, /binny mill/i] },
  { id: 'hyderabad', st: 'TG', name: { en: 'Hyderabad', hi: 'Hyderabad' }, lat: 17.385, lon: 78.4867, state: 'Telangana', districts: ['Hyderabad'], strict: true, markets: [/bowenpally/i, /gudimalkapur/i, /mahboob manison/i] },
  { id: 'ahmedabad', st: 'GJ', name: { en: 'Ahmedabad', hi: 'Ahmedabad' }, lat: 23.0225, lon: 72.5714, state: 'Gujarat', districts: ['Ahmedabad'], strict: true, markets: [/^ahmedabad\(chimanbhai/i, /^ahmedabad/i] },
  { id: 'pune', st: 'MH', name: { en: 'Pune', hi: 'Pune' }, lat: 18.5204, lon: 73.8567, state: 'Maharashtra', districts: ['Pune'], strict: true, markets: [/^pune\(manjri/i, /^pune\(/i] },
  { id: 'nagpur', st: 'MH', name: { en: 'Nagpur', hi: 'Nagpur' }, lat: 21.1458, lon: 79.0882, state: 'Maharashtra', districts: ['Nagpur'], strict: true, markets: [/^apmc nagpur/i] },
  { id: 'jaipur', st: 'RJ', name: { en: 'Jaipur', hi: 'Jaipur' }, lat: 26.9124, lon: 75.7873, state: 'Rajasthan', districts: ['Jaipur'], strict: true, markets: [/^jaipur \(f&v\)/i] },
  { id: 'indore', st: 'MP', name: { en: 'Indore', hi: 'Indore' }, lat: 22.7196, lon: 75.8577, state: 'Madhya Pradesh', districts: ['Indore'], strict: true, markets: [/^indore/i] },
  { id: 'bhopal', st: 'MP', name: { en: 'Bhopal', hi: 'Bhopal' }, lat: 23.2599, lon: 77.4126, state: 'Madhya Pradesh', districts: ['Bhopal'], strict: true, markets: [/^bhopal/i] },
  { id: 'guwahati', st: 'AS', name: { en: 'Guwahati', hi: 'Guwahati' }, lat: 26.1445, lon: 91.7362, state: 'Assam', districts: ['Kamrup', 'Kamrup Metro'], strict: true, markets: [/pamohi|garchuk/i] },
  { id: 'dehradun', st: 'UK', name: { en: 'Dehradun', hi: 'Dehradun' }, lat: 30.3165, lon: 78.0322, state: 'Uttarakhand', districts: ['Dehradoon', 'Dehradun'], strict: true, markets: [/^dehra?doo?n apmc/i] },
  { id: 'jammu', st: 'JK', name: { en: 'Jammu', hi: 'Jammu' }, lat: 32.7266, lon: 74.857, state: 'Jammu and Kashmir', districts: ['Jammu'], strict: true, markets: [/narwal/i] },
];
const METROS = CITIES.filter((c) => c.metro);
/** Days of vegetable price history kept in prices.json. */
const HISTORY_DAYS = 60;
/** All-India typical price: only when at least this many mandis reported that day. */
const INDIA_MIN_MARKETS = 20;
/** Commodities, as Agmarknet names them exactly ("Onion Green" is a different one). */
const FOODS = [
  ['onion', 'Onion'],
  ['tomato', 'Tomato'],
  ['potato', 'Potato'],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null);

const old = readJson(outFile);
// Skipped only when BOTH sources were read in the last MIN_HOURS (a failed source is tried again next run).
const fresh = (at) => !!at && now - Date.parse(at) < MIN_HOURS * 3600e3;
// A file in an older layout (other cities, no history) is always rewritten.
const sameLayout = old?.cities?.length === CITIES.length && !!old?.food?.history;
if (!force && sameLayout && !old?.sample && fresh(old?.fuel?.readAt) && fresh(old?.food?.readAt)) {
  console.log(`prices.json: both sources read under ${MIN_HOURS} hours ago: nothing to do.`);
  process.exit(0);
}

// ---------- fuel (PPAC)

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** "28-Dec-26" → "2026-12-28". */
function ppacDate(s) {
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{2})$/.exec(String(s).trim());
  if (!m || !MONTHS[m[2].toLowerCase()]) return null;
  return `20${m[3]}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}
const price = (s) => {
  const n = Number(s);
  return Number.isFinite(n) && n > 30 && n < 300 ? n : null; // rupees per litre; anything else is a misread
};

/** [date, petrol, diesel] points, oldest first → the first, the last, and each day either price changed. */
function squeeze(pts) {
  const out = [];
  pts.forEach((p, k) => {
    const q = out.at(-1);
    if (!q || k === pts.length - 1 || q[1] !== p[1] || q[2] !== p[2]) out.push(p);
  });
  return out;
}
/** Joins last run's fuel history with this PDF's: the PDF covers about four months, the file keeps all. */
function mergeFuelHistory(fuel, prev) {
  if (!fuel?.history) return fuel;
  for (const h of fuel.history) {
    const before = prev?.history?.find((x) => x.id === h.id)?.points ?? [];
    const first = h.points[0]?.[0] ?? '9999';
    h.points = squeeze([...before.filter(([d]) => d < first), ...h.points]);
  }
  fuel.since = fuel.history.map((h) => h.points[0]?.[0]).filter(Boolean).sort()[0] ?? fuel.since;
  return fuel;
}

/** Reads PPAC's metro table: the newest day, and for each city the day the price last changed. */
export function readMetroPdf(buf) {
  const pages = pdfText(buf);
  if (!pages.length) throw new Error('PPAC PDF: no pages');
  const rows = pdfRows(pages[0]);
  const head = rows.find((r) => r.join(' ').includes('Delhi Mumbai Chennai Kolkata Delhi Mumbai Chennai Kolkata'));
  if (!head) throw new Error('PPAC PDF: city heading not found (has the table changed?)');
  if (!rows.some((r) => /Petrol/.test(r[0] ?? '') && /Diesel/.test(r[1] ?? ''))) throw new Error('PPAC PDF: petrol/diesel heading not found');
  const posted = ppacDate(rows.find((r) => /Table Posted/i.test(r[0] ?? ''))?.[1] ?? '');
  const days = [];
  for (const r of rows) {
    if (r.length !== 10) continue;
    const d1 = ppacDate(r[0]);
    const d2 = ppacDate(r[5]);
    if (!d1 || d1 !== d2) continue;
    const petrol = r.slice(1, 5).map(price);
    const diesel = r.slice(6, 10).map(price);
    if ([...petrol, ...diesel].some((v) => v == null)) continue;
    days.push({ date: d1, petrol, diesel });
  }
  if (!days.length) throw new Error('PPAC PDF: no price rows found');
  days.sort((a, b) => b.date.localeCompare(a.date));
  const last = days[0];
  const notes = pages.at(-1).map((x) => x.s).join(' ');
  const forIoc = /RSP of Petrol\/Diesel is for IOC/i.test(notes);
  // Each metro's price history, oldest first: the first day, every day a price changed, the newest day.
  const asc = [...days].reverse();
  const history = METROS.map((c, i) => ({ id: c.id, points: squeeze(asc.map((d) => [d.date, d.petrol[i], d.diesel[i]])) }));
  const cities = METROS.map((c, i) => {
    // The first older day with another price: the price "changed on" the day after it.
    const since = (kind) => {
      const k = days.findIndex((d) => d[kind][i] !== last[kind][i]);
      return k > 0 ? { since: days[k - 1].date, prev: days[k][kind][i] } : { sinceAtLeast: days.at(-1).date };
    };
    return { id: c.id, petrol: last.petrol[i], diesel: last.diesel[i], petrolChange: since('petrol'), dieselChange: since('diesel') };
  });
  return { date: last.date, posted, forIoc, cities, history, since: asc[0].date };
}

async function get(url, as = 'text') {
  const r = await fetch(url, { headers: { 'user-agent': USER_AGENT } });
  if (!r.ok) throw new Error(`${url.replace(/api-key=[^&]+/, 'api-key=***')}: HTTP ${r.status}`);
  return as === 'buffer' ? Buffer.from(await r.arrayBuffer()) : as === 'json' ? r.json() : r.text();
}

async function readFuel() {
  if (offlinePdf) return mergeFuelHistory({ ...readMetroPdf(readFileSync(offlinePdf)), pdfUrl: null, readAt: new Date(now).toISOString() }, old?.fuel);
  const html = await get(PPAC_PAGE);
  const m = /href="(https:\/\/ppac\.gov\.in\/uploads\/page-images\/[\w.-]*DailyPriceMSHSD_Metro[\w.-]*\.pdf)"/i.exec(html);
  if (!m) throw new Error('PPAC: link to the daily metro PDF not found on the page');
  const pdfUrl = m[1];
  if (!pdfUrl.startsWith(PPAC_HOST)) throw new Error('PPAC: PDF link is not on ppac.gov.in');
  if (old?.fuel?.pdfUrl === pdfUrl && old.fuel.cities?.length) {
    console.log('PPAC: same PDF as last time, not downloaded again');
    return { ...old.fuel, readAt: new Date(now).toISOString() };
  }
  const buf = await get(pdfUrl, 'buffer');
  console.log(`PPAC: read ${pdfUrl} (${Math.round(buf.length / 1024)} KB)`);
  return mergeFuelHistory({ ...readMetroPdf(buf), pdfUrl, readAt: new Date(now).toISOString() }, old?.fuel);
}

// ---------- food (Agmarknet on data.gov.in)

function apiKey() {
  if (process.env.DATA_GOV_IN_KEY) return process.env.DATA_GOV_IN_KEY.trim();
  const f = opt('--key-file');
  if (f && existsSync(f)) {
    const line = readFileSync(f, 'utf8').split(/\r?\n/).find((l) => l.startsWith('DATA_GOV_IN_KEY='));
    if (line) return line.slice('DATA_GOV_IN_KEY='.length).trim().replace(/^"|"$/g, '');
  }
  return null;
}

/** "28/12/2026" → "2026-12-28". */
const mandiDate = (s) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s ?? '').trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};
const rupees = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n < 100000 ? n : null; // per quintal
};

const median = (a) => {
  const v = [...a].sort((x, y) => x - y);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

/**
 * All-India typical price per vegetable: on the newest day with at least INDIA_MIN_MARKETS mandis,
 * the median of the mandis' modal prices (a mandi with several varieties counts once, with its own
 * middle value). Only from the shared rows, which cover every state.
 */
function indiaTypical(records) {
  const out = {};
  for (const [id, name] of FOODS) {
    const byDay = new Map();
    for (const r of records) {
      if (String(r.commodity).trim() !== name) continue;
      const date = mandiDate(r.arrival_date);
      const modal = rupees(r.modal_price);
      if (!date || !modal) continue;
      const key = `${String(r.state).trim()}|${String(r.district).trim()}|${String(r.market).trim()}`;
      if (!byDay.has(date)) byDay.set(date, new Map());
      const m = byDay.get(date);
      if (!m.has(key)) m.set(key, []);
      m.get(key).push(modal);
    }
    const dates = [...byDay.keys()].sort().reverse();
    const date = dates.find((d) => byDay.get(d).size >= INDIA_MIN_MARKETS);
    if (!date) continue;
    const perMarket = [...byDay.get(date).values()].map(median);
    out[id] = { date, modal: Math.round(median(perMarket)), markets: perMarket.length, states: new Set([...byDay.get(date).keys()].map((k) => k.split('|')[0])).size };
  }
  return out;
}

/** Picks, for one city, each food's record at its main mandi (else another mandi in the city). */
function pickFoods(city, records) {
  const out = {};
  for (const [id, name] of FOODS) {
    const rows = records
      .filter((r) => String(r.commodity).trim() === name && city.districts.some((d) => String(r.district).trim().toLowerCase() === d.toLowerCase()))
      .map((r) => ({ r, date: mandiDate(r.arrival_date), min: rupees(r.min_price), max: rupees(r.max_price), modal: rupees(r.modal_price) }))
      .filter((x) => x.date && x.modal);
    const rank = (x) => {
      const i = city.markets.findIndex((re) => re.test(x.r.market));
      return i < 0 ? city.markets.length : i;
    };
    // strict: only the listed markets (Chennai: farmers' markets inside the city, never farther ones).
    if (city.strict) rows.splice(0, rows.length, ...rows.filter((x) => rank(x) < city.markets.length));
    if (!rows.length) continue;
    rows.sort((a, b) => b.date.localeCompare(a.date) || rank(a) - rank(b));
    const best = rows.filter((x) => x.date === rows[0].date).sort((a, b) => rank(a) - rank(b))[0];
    // A market can report several varieties the same day: one price for the market, the middle
    // of their modal prices, with the lowest min and highest max.
    const same = rows.filter((x) => x.date === best.date && String(x.r.market).trim() === String(best.r.market).trim());
    const varieties = [...new Set(same.map((x) => String(x.r.variety ?? '').trim()).filter(Boolean))];
    const mins = same.map((x) => x.min).filter((v) => v != null);
    const maxs = same.map((x) => x.max).filter((v) => v != null);
    out[id] = {
      market: String(best.r.market).trim(),
      district: String(best.r.district).trim(),
      variety: varieties.length === 1 ? varieties[0] : undefined,
      varieties: varieties.length > 1 ? varieties.length : undefined,
      grade: same.length === 1 ? String(best.r.grade ?? '').trim() || undefined : undefined,
      date: best.date,
      min: mins.length ? Math.min(...mins) : null,
      max: maxs.length ? Math.max(...maxs) : null,
      modal: Math.round(median(same.map((x) => x.modal))),
      mainMandi: rank(best) < city.markets.length,
      // Uzhavar Sandhai: Tamil Nadu's farmers' markets (farmers sell direct), not wholesale mandis.
      farmersMarket: /uzhavar\s*sandhai/i.test(best.r.market) || undefined,
    };
  }
  return out;
}

/**
 * The farming job's shared raw rows (pipeline/farming.mjs writes pipeline/.cache/mandi-records.json
 * just before this job runs, from the same dataset, onion, tomato and potato included). Used when it
 * is fresh and onion, tomato and potato were all read; otherwise null and we ask data.gov.in ourselves.
 */
function sharedRows() {
  const f = opt('--shared') ?? SHARED_FILE;
  let d;
  try {
    d = readJson(f);
  } catch (err) {
    console.log(`Shared mandi rows unreadable (${err.message}): asking data.gov.in.`);
    return null;
  }
  if (!d || !Array.isArray(d.records) || !d.readAt) {
    console.log('No shared mandi rows from the farming job: asking data.gov.in.');
    return null;
  }
  const hours = (now - Date.parse(d.readAt)) / 3600e3;
  // --any-age: tests with an older saved file (its real read time is still shown).
  if (!args.includes('--any-age') && !(hours >= 0 && hours < SHARED_MAX_HOURS)) {
    console.log(`Shared mandi rows are ${hours.toFixed(1)} h old: asking data.gov.in.`);
    return null;
  }
  const missed = FOODS.filter(([id]) => (d.failed ?? []).includes(id)).map(([id]) => id);
  if (missed.length) {
    console.log(`The farming job could not read ${missed.join(', ')}: asking data.gov.in.`);
    return null;
  }
  console.log(`Using the farming job's shared mandi rows (${d.records.length} rows, read ${d.readAt}).`);
  return d;
}

async function readFood() {
  // 1. The farming job's shared rows: no request of our own.
  const shared = offlineMandi ? null : sharedRows();
  if (shared) {
    const cities = CITIES.map((c) => {
      const rows = shared.records.filter((r) => String(r.state).trim() === c.state);
      return { id: c.id, items: pickFoods(c, rows) };
    });
    return { cities, india: indiaTypical(shared.records), readAt: shared.readAt, from: 'shared' };
  }
  // 2. Our own small filtered requests: the four metros only (the other cities keep their last
  //    values for up to MANDI_MAX_DAYS days, and come back with the next shared rows).
  const key = offlineMandi ? null : apiKey();
  if (!offlineMandi && !key) throw new Error('DATA_GOV_IN_KEY is not set: food prices not read');
  const cities = [];
  for (const c of METROS) {
    let records = [];
    for (const district of c.districts) {
      let d;
      if (offlineMandi) {
        const f = `${offlineMandi}/${c.id}-${district}.json`;
        d = readJson(f) ?? { records: [] };
      } else {
        const q = new URLSearchParams({ 'api-key': key, format: 'json', limit: '200' });
        q.set('filters[state.keyword]', c.state);
        q.set('filters[district]', district);
        d = await get(`${API}?${q}`, 'json');
        await sleep(GAP_MS);
      }
      if (!Array.isArray(d.records)) throw new Error(`data.gov.in: no records list for ${c.id} (${d.message ?? 'unknown answer'})`);
      console.log(`data.gov.in: ${c.id} / ${district}: ${d.records.length} rows`);
      records = records.concat(d.records);
      // The next district (Mumbai: Thane; Chennai: Thiruvallur, then Chengalpet) is read only
      // while a vegetable is still missing.
      if (Object.keys(pickFoods(c, records)).length === FOODS.length) break;
    }
    cities.push({ id: c.id, items: pickFoods(c, records) });
  }
  return { cities, readAt: new Date(now).toISOString(), from: offlineMandi ? 'offline' : 'own' };
}

/**
 * Keeps last run's food item when a mandi did not report today (and it is not too old), the last
 * all-India price when this run could not work one out, and adds today's prices to the history.
 */
function mergeFood(food, prev) {
  const isoDay = (ms) => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 10);
  const cutoff = isoDay(now - MANDI_MAX_DAYS * 86400e3);
  food.cities = CITIES.map((c) => food.cities.find((x) => x.id === c.id) ?? { id: c.id, items: {} });
  for (const c of food.cities) {
    const p = prev?.cities?.find((x) => x.id === c.id);
    for (const [id] of FOODS) {
      const keep = p?.items?.[id];
      if (!c.items[id] && keep && keep.date >= cutoff) c.items[id] = keep;
      if (c.items[id] && c.items[id].date < cutoff) delete c.items[id];
    }
  }
  food.india ??= {};
  for (const [id] of FOODS) {
    const keep = prev?.india?.[id];
    if (!food.india[id] && keep && keep.date >= cutoff) food.india[id] = keep;
  }
  // History: { cityId | 'india': { onion: [[date, modal], ...] } }, one value per day, oldest first.
  const histCut = isoDay(now - HISTORY_DAYS * 86400e3);
  const history = structuredClone(prev?.history ?? {});
  const put = (key, id, it) => {
    if (!it) return;
    history[key] ??= {};
    const list = (history[key][id] ??= []);
    const i = list.findIndex(([d]) => d === it.date);
    if (i >= 0) list[i] = [it.date, it.modal];
    else list.push([it.date, it.modal]);
    list.sort((a, b) => a[0].localeCompare(b[0]));
  };
  for (const c of food.cities) for (const [id] of FOODS) put(c.id, id, c.items[id]);
  for (const [id] of FOODS) put('india', id, food.india[id]);
  for (const key of Object.keys(history)) {
    if (key !== 'india' && !CITIES.some((c) => c.id === key)) delete history[key];
    else for (const id of Object.keys(history[key] ?? {})) history[key][id] = history[key][id].filter(([d]) => d >= histCut);
  }
  food.history = history;
  return food;
}

// ---------- write

const SOURCES = {
  fuel: {
    name: 'Petroleum Planning & Analysis Cell (PPAC), Ministry of Petroleum and Natural Gas, Government of India',
    short: 'PPAC',
    dataset: 'Retail Selling Price (RSP) of Petrol and Diesel in Metro Cities',
    url: PPAC_PAGE,
    terms: 'https://ppac.gov.in/terms-conditions',
  },
  food: {
    name: 'Agmarknet, Directorate of Marketing & Inspection, Ministry of Agriculture and Farmers Welfare',
    short: 'Agmarknet',
    dataset: 'Current Daily Price of Various Commodities from Various Markets (Mandi)',
    repository: 'Open Government Data Platform India (data.gov.in)',
    url: 'https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi',
    licence: 'Government Open Data License – India (GODL)',
    licenceUrl: 'https://www.data.gov.in/Godl',
  },
};

let fuel = old?.fuel ?? null;
let food = old?.food ?? null;
let failed = 0;
try {
  fuel = await readFuel();
} catch (err) {
  failed++;
  console.error(`Fuel prices not updated: ${err.message}`);
}
try {
  food = mergeFood(await readFood(), old?.food);
} catch (err) {
  failed++;
  console.error(`Food prices not updated: ${err.message}`);
}

if (!fuel && !food) {
  console.error('No prices at all: prices.json not written.');
  process.exit(1);
}

const result = {
  sample: false,
  generatedAt: new Date(now).toISOString(),
  sources: SOURCES,
  cities: CITIES.map(({ id, st, name, lat, lon, metro }) => ({ id, st, name, lat, lon, metro: !!metro })),
  fuel,
  food,
};
writeFileSync(outFile, JSON.stringify(result, null, 1) + '\n');
console.log(`Wrote ${outFile instanceof URL ? outFile.pathname : outFile}: fuel ${fuel?.date ?? 'none'}, food ${food?.cities.map((c) => `${c.id} ${Object.keys(c.items).length}`).join(', ') ?? 'none'}`);
if (failed === 2) process.exit(1);
