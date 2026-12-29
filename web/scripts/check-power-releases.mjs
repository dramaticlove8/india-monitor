// Checks whether Global Energy Monitor or Climate TRACE have published newer data than the
// "Power plants" layer uses, so the owner knows when to download again.
//   in:  public/data/powerplants.json   (the release each source was taken from)
//        each GEM tracker's project page  (one request each; robots.txt allows /projects/)
//        Climate TRACE's India package     (HEAD request only: its date, nothing downloaded)
//   out: a line per source; exit code 1 if anything is newer (the weekly GitHub job then
//        fails, and GitHub emails the repository owner)
// Run with:  npm run powerplants:check
// Nothing is downloaded or changed: a new release still needs the owner's OK to download.

import { readFileSync } from 'node:fs';

const DATA = new URL('../public/data/powerplants.json', import.meta.url);
const CT_PACKAGE = 'https://downloads.climatetrace.org/latest/country_packages/co2e_100yr/IND.zip';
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
if (ct?.fileDate) {
  try {
    const res = await fetch(CT_PACKAGE, { method: 'HEAD', headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const theirs = new Date(res.headers.get('last-modified') ?? '');
    const ours = new Date(`${ct.fileDate}T23:59:59Z`);
    if (Number.isNaN(theirs.getTime())) throw new Error('no date on the file');
    const isNewer = theirs > ours;
    console.log(`Climate TRACE India package: we use ${ct.release} (file of ${ct.fileDate}), server file is from ${theirs.toISOString().slice(0, 10)}: ${isNewer ? 'NEWER FILE' : 'up to date'}`);
    if (isNewer) newer.push(`Climate TRACE India package: file of ${theirs.toISOString().slice(0, 10)} (we use ${ct.release}) - https://climatetrace.org/data`);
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
