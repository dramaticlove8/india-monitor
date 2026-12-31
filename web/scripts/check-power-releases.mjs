// Checks whether Global Energy Monitor or Climate TRACE have published newer data than the
// "Power plants" layer uses, so the owner knows when to download again.
//   in:  public/data/powerplants.json   (the release each source was taken from)
//        each GEM tracker's project page  (one request each; robots.txt allows /projects/)
//        Climate TRACE on Zenodo           (its newest version's details only, nothing downloaded)
//   out: a line per source; exit code 1 if anything is newer (the weekly GitHub job then
//        fails, and GitHub emails the repository owner)
// Run with:  npm run powerplants:check
// Nothing is downloaded or changed: a new release still needs the owner's OK to download.

import { readFileSync } from 'node:fs';

const DATA = new URL('../public/data/powerplants.json', import.meta.url);
const UA = 'Mozilla/5.0 (compatible; IndiaMonitor power plants release check; weekly)';
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** "July 2026" -> 202607 (for comparing), or null. */
function monthNum(text) {
  const m = /([a-z]+)\s+(20\d\d)/i.exec(text ?? '');
  const i = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  return i < 0 ? null : Number(m[2]) * 100 + i + 1;
}

const d = JSON.parse(readFileSync(DATA, 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const newer = [];
const failed = [];

for (const [fuel, s] of Object.entries(d.sources)) {
  if (s.name !== 'Global Energy Monitor') continue;
  try {
    const res = await fetch(s.url, { headers: { 'User-Agent': UA }, redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = (await res.text()).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    // The page says "The most recent release of this data was in <Month Year>" and gives the citation "..., <Month Year> release".
    const found = /most recent release of this data was in ([A-Za-z]+ 20\d\d)/i.exec(text)?.[1]
      ?? /Global Energy Monitor, ([A-Za-z]+ 20\d\d) release/i.exec(text)?.[1];
    const theirs = monthNum(found);
    const ours = monthNum(s.release);
    if (!theirs || !ours) throw new Error(`release month not found on the page (ours: ${s.release})`);
    const state = theirs > ours ? 'NEWER RELEASE' : 'up to date';
    console.log(`${s.dataset} (${fuel}): we use ${s.release}, GEM page says ${found}: ${state}`);
    if (theirs > ours) newer.push(`${s.dataset}: ${found} (we use ${s.release}) - ${s.url}`);
  } catch (err) {
    console.log(`${s.dataset} (${fuel}): could not check (${err.message})`);
    failed.push(s.dataset);
  }
  await sleep(2000); // one page at a time, gently
}

const ct = d.sources.co2;
if (ct?.zenodo) {
  try {
    // Zenodo's newest version of the Climate TRACE inventory (the record of all versions).
    const res = await fetch(`https://zenodo.org/api/records/${ct.zenodo.concept}/versions/latest`, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = await res.json();
    const isNewer = String(j.id) !== ct.zenodo.record;
    console.log(`Climate TRACE (Zenodo): we use ${ct.zenodo.version}, newest is ${j.metadata?.version} of ${j.metadata?.publication_date}: ${isNewer ? 'NEWER RELEASE' : 'up to date'}`);
    if (isNewer) newer.push(`Climate TRACE ${j.metadata?.version} (we use ${ct.zenodo.version}) - ${j.links?.self_html} (power_electricity-generation.zip, then python -P scripts/climatetrace-parquet-to-csv.py)`);
  } catch (err) {
    console.log(`Climate TRACE: could not check (${err.message})`);
    failed.push('Climate TRACE');
  }
}

if (newer.length) {
  console.log('\nNewer data is out. Ask the owner before downloading it, then run npm run powerplants:');
  for (const n of newer) console.log(`  - ${n}`);
  // Shown as a warning on the GitHub job page.
  if (process.env.GITHUB_ACTIONS) for (const n of newer) console.log(`::warning title=Power plants: newer data::${n}`);
  process.exitCode = 1;
} else if (failed.length) {
  console.log(`\nNothing newer found, but these could not be checked: ${failed.join(', ')}`);
} else {
  console.log('\nAll power plant sources are up to date.');
}
