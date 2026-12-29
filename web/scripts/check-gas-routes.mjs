// Checks public/data/gas-routes.json (the Oil & gas pipelines layer) before a build.
// Fails (exit 1) when the file is broken: a pipeline without a route, an unknown status
// or fuel, a terminal without a position, or a missing GEM credit. Reads only; changes nothing.
// Run with:  npm run checkgas
import { readFileSync } from 'node:fs';

const FILE = new URL('../public/data/gas-routes.json', import.meta.url);
const STATUSES = ['operating', 'construction', 'proposed'];
const FUELS = ['gas', 'oil', 'ngl'];
const problems = [];
const bad = (msg) => problems.push(msg);

let d;
try {
  d = JSON.parse(readFileSync(FILE, 'utf8'));
} catch (e) {
  console.error(`gas-routes.json cannot be read: ${e.message}`);
  process.exit(1);
}

const credit = (s, label) => {
  if (!s || !s.name || !s.dataset || !s.release || !/^https:\/\//.test(s.url ?? '') || s.licence !== 'CC BY 4.0' || !/^https:\/\//.test(s.licenceUrl ?? '')) bad(`${label}: credit or licence missing`);
};
credit(d.source, 'source (gas)');
if (d.pipelines?.some((p) => p.fuel === 'oil' || p.fuel === 'ngl')) credit(d.oilSource, 'oilSource (oil and LPG)');

if (!Array.isArray(d.pipelines) || !d.pipelines.length) bad('no pipelines');
const ids = new Set();
for (const p of d.pipelines ?? []) {
  const who = p.name ?? p.id ?? '(no name)';
  if (!p.id || ids.has(p.id)) bad(`${who}: missing or repeated id`);
  ids.add(p.id);
  if (!p.name) bad(`${p.id}: no name`);
  if (!STATUSES.includes(p.status)) bad(`${who}: unknown status "${p.status}"`);
  if (p.fuel != null && !FUELS.includes(p.fuel)) bad(`${who}: unknown fuel "${p.fuel}"`);
  const lines = Array.isArray(p.lines) ? p.lines : [];
  if (!lines.length || lines.some((l) => !Array.isArray(l) || l.length < 2)) bad(`${who}: no route`);
  for (const l of lines) for (const pt of l) {
    const [lon, lat] = pt ?? [];
    if (!(lon >= 55 && lon <= 105 && lat >= 0 && lat <= 40)) { bad(`${who}: route point outside the region (${pt})`); break; }
  }
}
if (!Array.isArray(d.terminals)) bad('no terminals list');
for (const t of d.terminals ?? []) {
  const who = t.name ?? t.id ?? '(no name)';
  if (!STATUSES.includes(t.status)) bad(`${who}: unknown status "${t.status}"`);
  if (!(t.lon >= 60 && t.lon <= 100 && t.lat >= 5 && t.lat <= 38)) bad(`${who}: position outside India`);
}

// Refineries (Ministry of Petroleum tables on data.gov.in; places from GEM, Wikidata or GeoNames).
if (d.refineries) {
  if (!d.refinerySource?.licence || !d.refinerySource?.url) bad('refinerySource: missing credit or licence');
  for (const r of d.refineries) {
    const who = r.name ?? r.id ?? '(no name)';
    if (!STATUSES.includes(r.status)) bad(`${who}: unknown status "${r.status}"`);
    if (!(r.lon >= 60 && r.lon <= 100 && r.lat >= 5 && r.lat <= 38)) bad(`${who}: position outside India`);
    if (!r.place || !r.accuracy) bad(`${who}: position source or accuracy missing`);
    if (r.status === 'operating' && !r.fromGem && !(r.mtpa >= 0 && r.mtpaYear)) bad(`${who}: capacity missing`);
  }
  if (new Set(d.refineries.map((r) => r.id)).size !== d.refineries.length) bad('refineries: duplicate ids');
}

if (problems.length) {
  console.error(`gas-routes.json: ${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`gas-routes.json OK: ${d.pipelines.length} pipelines, ${d.terminals.length} terminals, ${d.refineries?.length ?? 0} refineries, credits present`);
