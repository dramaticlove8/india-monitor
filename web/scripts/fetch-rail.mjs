// Downloads the raw files for the "Railways and flights" layer again (a refresh), into
// web/map-source/rail/raw/ (not in git). Then run `npm run rail` to remake rail.json and rail-metro.json.
//   npm run rail:fetch
// Run it by hand about once a quarter, not from the site or on every data run: the Overpass API's
// usage policy (wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances) asks that
// public servers are not used as an app's live backend. One query at a time, with a pause between.
// Sources and terms: docs/rail-flight-sources.md and map-source/rail/SOURCE.md.

import { writeFileSync, mkdirSync } from 'node:fs';

const RAW = new URL('../map-source/rail/raw/', import.meta.url);
mkdirSync(RAW, { recursive: true });
const UA = 'india-monitor-map-build/1.0 (one-time extract)';
const OVERPASS = 'https://overpass-api.de/api/interpreter';
const B = '(6.0,68.0,37.5,97.6)'; // India and its neighbours; the build keeps only what is inside India

const overpass = [
  ['osm-rail-lines.json', `[out:json][timeout:600];way["railway"="rail"]["usage"~"^(main|branch)$"]${B};out tags geom qt;`],
  ['osm-rail-stations.json', `[out:json][timeout:300];(node["railway"="station"]${B};node["railway"="halt"]["name"]${B};);out body qt;`],
  ['osm-rail-station-areas.json', `[out:json][timeout:300];(way["railway"="station"]${B};relation["railway"="station"]${B};way["public_transport"="station"]["train"="yes"]${B};relation["public_transport"="station"]["train"="yes"]${B};);out tags center qt;`],
  ['osm-rail-construction.json', `[out:json][timeout:600];way["railway"="construction"]${B};out tags geom qt;`],
  ['osm-rail-metro.json', `[out:json][timeout:600];(way["railway"~"^(subway|light_rail|monorail)$"]${B};node["railway"="station"]["station"~"^(subway|light_rail|monorail)$"]${B};node["railway"="station"]["subway"="yes"]${B};);out tags geom qt;`],
];
const plain = [
  ['airports.csv', 'https://davidmegginson.github.io/ourairports-data/airports.csv'],
  ['runways.csv', 'https://davidmegginson.github.io/ourairports-data/runways.csv'],
];
const WIKIDATA_Q = 'SELECT ?s ?code ?classLabel ?plat WHERE { ?s wdt:P5696 ?code . OPTIONAL { ?s wdt:P5606 ?class . } OPTIONAL { ?s wdt:P1103 ?plat . } SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }';

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function save(file, res) {
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(new URL(file, RAW), buf);
  console.log(`${file}: ${(buf.length / 1048576).toFixed(1)} MB`);
}

for (const [file, q] of overpass) {
  await save(file, await fetch(OVERPASS, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(q)}` }));
  await pause(20000);
}
for (const [file, url] of plain) await save(file, await fetch(url, { headers: { 'User-Agent': UA } }));
await save('wikidata-ir-stations.csv', await fetch(`https://query.wikidata.org/sparql?query=${encodeURIComponent(WIKIDATA_Q)}`, { headers: { 'User-Agent': UA, Accept: 'text/csv' } }));
console.log('Done. Now run: npm run rail');
