// Tells whether Global Energy Monitor has published newer releases of the two trackers the
// Oil & gas pipelines layer uses. Reads GEM's two tracker pages (one request each) and
// compares the release named in their citation with the one in public/data/gas-routes.json.
// Prints a warning only; changes no data and never fails the run (exit 0).
// Run with:  node web/scripts/check-gem-release.mjs
import { readFileSync } from 'node:fs';

const d = JSON.parse(readFileSync(new URL('../public/data/gas-routes.json', import.meta.url), 'utf8'));
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const asNum = (s) => {
  const m = String(s).toLowerCase().match(/(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})/);
  return m ? Number(m[2]) * 12 + MONTHS.indexOf(m[1]) : null;
};

for (const src of [d.source, d.oilSource].filter(Boolean)) {
  try {
    const res = await fetch(src.url, { headers: { 'User-Agent': 'IndiaMonitor-gem-check/0.1 (+https://github.com/dramaticlove8/india-monitor)' }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) { console.log(`::warning::${src.dataset}: page answered ${res.status}, not checked`); continue; }
    const html = await res.text();
    // GEM's pages say "<Month Year> release" in the citation, or "The most recent release of this data was in <Month Year>".
    const M = '(January|February|March|April|May|June|July|August|September|October|November|December)\\s+(\\d{4})';
    const text = html.replace(/<[^>]*>/g, ' ');
    const found = [
      ...text.matchAll(new RegExp(`${M}\\s+release`, 'gi')),
      ...text.matchAll(new RegExp(`most recent release[^.]{0,40}?\\bin\\s+${M}`, 'gi')),
    ].map((m) => `${m[m.length - 2]} ${m[m.length - 1]}`);
    const newest = found.sort((a, b) => asNum(b) - asNum(a))[0];
    const ours = asNum(src.release);
    if (!newest) console.log(`${src.dataset}: no release date found on the page (ours: ${src.release})`);
    else if (asNum(newest) > ours) console.log(`::warning::${src.dataset}: GEM names a newer release (${newest}; ours: ${src.release}). Download it through GEM's form and run npm run gasroutes.`);
    else console.log(`${src.dataset}: up to date (${src.release})`);
  } catch (e) {
    console.log(`::warning::${src.dataset}: could not check (${e.message})`);
  }
}
