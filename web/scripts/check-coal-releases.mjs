// Tells whether newer data exists for the Coal mines & terminals layer. Prints warnings only;
// changes no data, downloads nothing and never fails the run (exit 0).
//  - Global Energy Monitor: reads the two tracker pages (one request each) and compares the release
//    named there with the one in public/data/coal.json.
//  - Coal Controller's Organisation: the Coal Directory of India comes out once a year (the 2024-25
//    edition is dated 13 Nov 2025). Reads the listing page (one request) for the next edition; if the
//    page cannot be read, prints a reminder from 1 December of the year it is due.
// Run with:  node web/scripts/check-coal-releases.mjs   (the data timer runs it on the 1st of each month)
import { readFileSync } from 'node:fs';

const d = JSON.parse(readFileSync(new URL('../public/data/coal.json', import.meta.url), 'utf8'));
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const asNum = (s) => {
  const m = String(s).toLowerCase().match(/(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})/);
  return m ? Number(m[2]) * 12 + MONTHS.indexOf(m[1]) : null;
};

for (const src of [d.source, d.terminalSource].filter(Boolean)) {
  try {
    const res = await fetch(src.url, { headers: { 'User-Agent': 'IndiaMonitor-coal-check/0.1 (+https://github.com/dramaticlove8/india-monitor)' }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) { console.log(`::warning::${src.dataset}: page answered ${res.status}, not checked`); continue; }
    const text = (await res.text()).replace(/<[^>]*>/g, ' ');
    const M = '(January|February|March|April|May|June|July|August|September|October|November|December)\\s+(\\d{4})';
    const found = [
      ...text.matchAll(new RegExp(`${M}\\s+release`, 'gi')),
      ...text.matchAll(new RegExp(`most recent release[^.]{0,40}?\\bin\\s+${M}`, 'gi')),
    ].map((m) => `${m[m.length - 2]} ${m[m.length - 1]}`);
    const newest = found.sort((a, b) => asNum(b) - asNum(a))[0];
    if (!newest) console.log(`${src.dataset}: no release date found on the page (ours: ${src.release})`);
    else if (asNum(newest) > asNum(src.release)) console.log(`::warning::${src.dataset}: GEM names a newer release (${newest}; ours: ${src.release}). Download it through GEM's form (owner's OK first), then run npm run powerplants and npm run coal.`);
    else console.log(`${src.dataset}: up to date (${src.release})`);
  } catch (e) {
    console.log(`::warning::${src.dataset}: could not check (${e.message})`);
  }
}

const off = d.official;
if (off?.year) {
  // "2024-25" → the next edition is "2025-26". Look for it on the Coal Controller's listing page; if the page
  // cannot be read (the site may refuse servers abroad), fall back to a reminder from 1 December onwards.
  const y0 = Number(off.year.slice(0, 4)) + 1;
  const next = `${y0}-${String(y0 + 1).slice(2)}`;
  const LIST = 'https://www.coalcontroller.gov.in/index.php/coal-directory-india';
  let read = false;
  try {
    const res = await fetch(LIST, { headers: { 'User-Agent': 'IndiaMonitor-coal-check/0.1 (+https://github.com/dramaticlove8/india-monitor)' }, signal: AbortSignal.timeout(30_000) });
    if (res.ok) {
      read = true;
      const text = (await res.text()).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
      if (new RegExp(`Coal Directory of India\\s*${next}`, 'i').test(text)) console.log(`::warning::Coal Directory of India ${next} is listed on ${LIST} (we show ${off.year}). Download it with the owner's OK, update web/map-source/cco/state-production.json and run npm run coal.`);
      else console.log(`Coal Directory of India: ${off.year} is the newest listed (checked ${LIST})`);
    } else console.log(`Coal Directory listing answered ${res.status}`);
  } catch (e) {
    console.log(`Coal Directory listing could not be read (${e.message})`);
  }
  if (!read && new Date() >= new Date(Date.UTC(y0 + 1, 11, 1))) console.log(`::warning::Coal Directory of India: we show ${off.year}; the ${next} edition is probably out (usually November). Look on ${LIST}.`);
}
