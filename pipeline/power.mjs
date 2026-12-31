// Power cuts job: yesterday's electricity shortage in each state → web/public/data/power.json
//
//   node pipeline/power.mjs                       read Vidyut PRAVAH and write the file (skips if already fresh)
//   node pipeline/power.mjs --force               read even if the file is fresh
//   node pipeline/power.mjs --offline <folder> [--out <file>] [--now <ISO time>]
//                                                 test on saved pages (home.html, <slug>.html)
//
// Source (terms read on its own pages, 28 Dec 2026; full notes in docs/power-cut-sources.md):
//   - Vidyut PRAVAH, Ministry of Power, Government of India (https://vidyutpravah.in/).
//     Each state's page gives "Shortage for yesterday": shortage during the peak (MW, % of
//     requirement) and energy shortage over the day (MU, %), as reported by the states.
//     The site has a "for information purposes only" disclaimer and no licence or copyright
//     notice; robots.txt does not exist. The owner agreed to read it once a day, slowly,
//     and to show it with credit.
//   - Grid-India's daily PSP report is NOT used: its website policy needs written consent first.
//
// What it does, step by step:
//   1. If power.json already holds a complete read for yesterday (India time), it stops:
//      the figures change once a day. A failed or partial read is tried again at most every 3 hours.
//   2. Reads the home page (All India figures and the date), then each state page, 4 seconds apart,
//      with a User-Agent that names this project.
//   3. Copies the MW, MU and % figures exactly as the pages give them. Nothing is worked out
//      except which day "yesterday" is (the page's own date minus one day).
//   4. A state whose page cannot be read keeps last run's figures only if they are for the same day;
//      otherwise it is left out (shown as "no data"). If the home page fails, the old file is kept.
//   5. Keeps the last 30 days in `history` (newest first): each day's All India and state figures,
//      as [peak MW, peak %, energy MU, energy %]. A day the job could not read is simply missing.
//      The site has no other way to get past days: Vidyut PRAVAH shows only yesterday.
//   6. Marks `sameAsDayBefore` when every figure (All India and each state read on both days) is
//      exactly the same as on the last day read before it, even if days in between were missed:
//      the source may not have updated, and the site says so. `sameSince` is the first day of that
//      run of identical days.
//
// Where it runs: Vidyut PRAVAH refuses requests from outside India, so GitHub's servers cannot
// read it. pipeline/power-local.mjs runs this job on the owner's computer (in India) every day
// and saves power.json on the `power-data` branch; the workflow takes it from there.
// Uses only Node 20+ built-ins: no packages.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const USER_AGENT = 'IndiaMonitor-power/0.1 (free non-commercial site; +https://github.com/dramaticlove8/india-monitor)';
const BASE = 'https://vidyutpravah.in';
const GAP_MS = 4000;
const RETRY_HOURS = 3;
const HISTORY_DAYS = 30;

/** Vidyut PRAVAH page slug → the map's state code. Andaman & Nicobar, Lakshadweep, Ladakh and
 *  Dadra & Nagar Haveli and Daman & Diu have no page. "jammu-kashmir" is shown on Jammu and Kashmir only. */
const STATES = {
  'himachal-pradesh': 'HP', delhi: 'DL', assam: 'AS', 'uttar-pradesh': 'UP', rajasthan: 'RJ',
  chhattisgarh: 'CG', 'madhya-pradesh': 'MP', Odisha: 'OD', maharashtra: 'MH', telangana: 'TS',
  'andhra-pradesh': 'AP', puducherry: 'PY', uttarakhand: 'UK', jharkhand: 'JH', 'tamil-nadu': 'TN',
  kerala: 'KL', punjab: 'PB', karnataka: 'KA', 'west-bengal': 'WB', tripura: 'TR', sikkim: 'SK',
  nagaland: 'NL', mizoram: 'MZ', manipur: 'MN', meghalaya: 'ML', 'jammu-kashmir': 'JK', haryana: 'HR',
  goa: 'GA', gujarat: 'GJ', chandigarh: 'CH', bihar: 'BR', 'arunachal-pradesh': 'AR',
};

const SOURCE = {
  name: 'Vidyut PRAVAH, Ministry of Power, Government of India',
  url: `${BASE}/`,
  note: 'Peak demand shortage and energy shortage as reported by the states. For information only.',
};

// ---------- command line

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const toUrl = (p) => new URL(`file:///${p.replace(/\\/g, '/').replace(/^\/+/, '')}`);
const offline = opt('--offline');
const outFile = opt('--out') ? toUrl(opt('--out')) : new URL('web/public/data/power.json', ROOT);
const now = opt('--now') ? new Date(opt('--now')) : new Date();
const force = args.includes('--force');

// ---------- dates (India time)

const IST_MS = 5.5 * 3600000;
const istDay = (d) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);
const dayBefore = (ymd) => new Date(Date.parse(`${ymd}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };

// ---------- reading pages

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getPage(slug) {
  if (offline) {
    const f = toUrl(`${offline}/${slug || 'home'}.html`);
    if (!existsSync(f)) throw new Error(`no saved page ${slug || 'home'}.html`);
    return readFileSync(f, 'utf8');
  }
  const url = slug ? `${BASE}/state-data/${slug}` : `${BASE}/`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

const clean = (s) => s.replace(/&nbsp;/g, ' ').replace(/<[^>]*>/g, ' ').replace(/,/g, '').replace(/\s+/g, ' ').trim();

/** "DATED  28 DEC 2026" → "2026-12-28" (the page's own day). */
function pageDay(html) {
  const m = clean(html).match(/DATED\s+(\d{1,2})\s+([A-Z]{3})\s+(\d{4})/);
  if (!m || !MONTHS[m[2]]) return null;
  return `${m[3]}-${String(MONTHS[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

/** "850 MW (3.70 %)" → { v: 850, pct: 3.7 }; also "943 MW [0.50 %]". */
function amount(text, unit) {
  const m = clean(text).match(new RegExp(`(-?[\\d.]+)\\s*${unit}\\s*[([]\\s*(-?[\\d.]+)\\s*%`));
  return m ? { v: Number(m[1]), pct: Number(m[2]) } : null;
}

/** The text inside the first span with this class. */
function spanText(html, cls) {
  const i = html.indexOf(cls);
  if (i < 0) return null;
  const end = html.indexOf('</td>', i);
  return html.slice(i, end > 0 ? end : i + 400);
}

function parseState(html) {
  const peak = amount(spanText(html, 'value_PeakDemand_en') ?? '', 'MW');
  const energy = amount(spanText(html, 'value_TotalEnergy_en') ?? '', 'MU');
  if (!peak || !energy) throw new Error('shortage figures not found');
  return {
    peakMW: peak.v, peakPct: peak.pct,
    energyMU: energy.v, energyPct: energy.pct,
  };
}

/** All India: the home page's "DURING PEAK 943 MW [0.50 %] ENERGY 45 MU [1.00 %]". */
function parseIndia(html) {
  const text = clean(html);
  const peak = text.match(/DURING PEAK\s+([\d.]+)\s*MW\s*\[\s*([\d.]+)\s*%\s*\]/);
  const energy = text.match(/ENERGY\s+([\d.]+)\s*MU\s*\[\s*([\d.]+)\s*%\s*\]/);
  if (!peak || !energy) throw new Error('All India shortage not found on the home page');
  return { peakMW: Number(peak[1]), peakPct: Number(peak[2]), energyMU: Number(energy[1]), energyPct: Number(energy[2]) };
}

// ---------- main

const row = (f) => [f.peakMW, f.peakPct, f.energyMU, f.energyPct];

/** The last HISTORY_DAYS days, newest first, with today's read in place of any earlier one. */
function history(old, forDate, india, states) {
  let past = [];
  if (old && !old.sample) {
    past = Array.isArray(old.history) ? old.history
      // files written before history existed: their own day is the first entry
      : old.forDate ? [{ d: old.forDate, india: row(old.india), s: Object.fromEntries(old.states.map((x) => [x.code, row(x)])) }] : [];
  }
  const oldest = new Date(Date.parse(`${forDate}T00:00:00Z`) - (HISTORY_DAYS - 1) * 86400000).toISOString().slice(0, 10);
  const today = { d: forDate, india: row(india), s: Object.fromEntries(states.map((x) => [x.code, row(x)])) };
  return [today, ...past.filter((h) => h.d !== forDate && h.d >= oldest && h.d < forDate)]
    .sort((a, b) => b.d.localeCompare(a.d))
    .slice(0, HISTORY_DAYS);
}

/** True when two history days have the same figures (All India and every state read on both days). */
function sameDay(a, b) {
  const eq = (x, y) => x && y && x.every((v, i) => v === y[i]);
  const common = Object.keys(a.s).filter((c) => b.s[c]);
  return eq(a.india, b.india) && common.length > 0 && common.every((c) => eq(a.s[c], b.s[c]));
}

/** The first day of the run of identical days that ends with the newest day, or null if it has none. */
function sameSince(hist) {
  let i = 0;
  while (hist[i + 1] && sameDay(hist[i], hist[i + 1])) i++;
  return i > 0 ? hist[i].d : null;
}

function readOld() {
  try {
    return JSON.parse(readFileSync(outFile, 'utf8'));
  } catch {
    return null;
  }
}

async function main() {
  const old = readOld();
  const yesterday = dayBefore(istDay(now));
  if (!force && !offline && old && !old.sample) {
    if (old.forDate === yesterday && old.complete) {
      console.log(`power.json already has every state for ${yesterday}: nothing to do`);
      return;
    }
    const tried = Date.parse(old.checkedAt ?? '');
    if (old.forDate === yesterday && now - tried < RETRY_HOURS * 3600000) {
      console.log(`power.json was read ${Math.round((now - tried) / 60000)} min ago (partly): next try after ${RETRY_HOURS} hours`);
      return;
    }
  }

  const home = await getPage('');
  const day = pageDay(home);
  if (!day) throw new Error('the page date was not found on the home page');
  const forDate = dayBefore(day);
  const india = parseIndia(home);

  const oldByCode = new Map((old?.forDate === forDate ? old.states : []).map((s) => [s.code, s]));
  const states = [];
  const failed = [];
  for (const [slug, code] of Object.entries(STATES)) {
    if (!offline) await sleep(GAP_MS);
    try {
      states.push({ code, ...parseState(await getPage(slug)), url: `${BASE}/state-data/${slug}` });
    } catch (err) {
      console.warn(`${slug}: ${err.message}`);
      failed.push(code);
      const keep = oldByCode.get(code);
      if (keep) states.push(keep);
    }
  }
  if (!states.length) throw new Error('no state page could be read');

  const out = {
    sample: false,
    generatedAt: now.toISOString(),
    checkedAt: now.toISOString(),
    forDate,
    complete: failed.length === 0,
    source: SOURCE,
    india,
    noPage: ['AN', 'LD', 'LA', 'DH'],
    failed,
    states: states.sort((a, b) => b.peakPct - a.peakPct || b.energyPct - a.energyPct || a.code.localeCompare(b.code)),
    history: history(old, forDate, india, states),
  };
  out.sameSince = sameSince(out.history);
  out.sameAsDayBefore = out.sameSince !== null;
  writeFileSync(outFile, JSON.stringify(out, null, 1) + '\n');
  const short = states.filter((s) => s.peakMW > 0 || s.energyMU > 0).length;
  if (out.sameAsDayBefore) console.warn(`every figure is the same as on ${out.history[1].d} (identical since ${out.sameSince}): the source may not have updated`);
  console.log(`power.json: ${states.length} states for ${forDate}, ${short} with a shortage; All India peak ${india.peakMW} MW (${india.peakPct} %)${failed.length ? `; not read: ${failed.join(', ')}` : ''}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
