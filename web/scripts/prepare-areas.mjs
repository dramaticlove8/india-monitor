// Makes the list of main areas (towns and big localities) inside each district,
// shown on the map when zoomed in further.
//   in:  map-source/geonames/in-places-5000.tsv  (GeoNames extract, plain ASCII names; see map-source/geonames/SOURCE.md)
//        public/data/india-districts.json         (our district shapes and names)
//        public/data/places.json                  (places already on the map: not repeated)
//   out: public/data/areas.json                   { _note, source, areas: [[English, Hindi, lat, lon, stateCode, district], ...] }
// Run with:  npm run areas
//
// Each place is put in the district whose shape contains it. Per district we keep
// the biggest places by population (up to PER_DISTRICT), leaving out any that is
// already on the map, has the district's own name, or sits very close to a place
// already kept.

import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import { geoBounds, geoContains, geoDistance } from 'd3-geo';

const TSV = new URL('../map-source/geonames/in-places-5000.tsv', import.meta.url);
const DISTRICTS = new URL('../public/data/india-districts.json', import.meta.url);
const PLACES = new URL('../public/data/places.json', import.meta.url);
const OUT = new URL('../public/data/areas.json', import.meta.url);

const PER_DISTRICT = 6;
// Our map draws Delhi's 11+ districts as one, and Mumbai City + Suburban as one.
const PER_DISTRICT_MERGED = { 'DL|Delhi': 14, 'MH|Mumbai': 10 };
const MIN_GAP_KM = 4; // closer than this to a place already shown = same area
const EARTH_KM = 6371;

const d = JSON.parse(readFileSync(DISTRICTS, 'utf8'));
const shapes = feature(d.topo, d.topo.objects.districts).features.map((f, i) => ({ f, i, b: geoBounds(f) }));
const places = JSON.parse(readFileSync(PLACES, 'utf8'));
const shown = [...places.cities, ...places.landmarks].map(([en, , lat, lon]) => ({ en: en.toLowerCase(), lat, lon }));

const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
/** Letters that differ between two names (edit distance): "Bahraigh" vs "Bahraich" = 1. */
function editDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}
/** Same name, allowing a small spelling difference (1 letter in short names, 2 in long ones). */
const sameName = (a, b) => editDistance(norm(a), norm(b)) <= (Math.min(norm(a).length, norm(b).length) >= 8 ? 2 : 1);
const km = (a, b) => geoDistance([a.lon, a.lat], [b.lon, b.lat]) * EARTH_KM;

function districtOf(lon, lat) {
  for (const s of shapes) {
    const [[w, so], [e, n]] = s.b;
    if (lon < w || lon > e || lat < so || lat > n) continue;
    if (geoContains(s.f, [lon, lat])) return s.i;
  }
  return -1;
}

const rows = readFileSync(TSV, 'utf8').trim().split('\n').slice(1).map((line) => {
  const [id, name, dev, lat, lon, code, pop] = line.split('\t');
  return { id, name, hi: dev ? dev.split('|')[0] : '', lat: +lat, lon: +lon, code, pop: +pop };
});

const byDistrict = new Map();
let outside = 0;
for (const r of rows) {
  const i = districtOf(r.lon, r.lat);
  if (i < 0) { outside++; continue; }
  byDistrict.set(i, [...(byDistrict.get(i) ?? []), r]);
}

const areas = [];
let skippedShown = 0;
for (const [i, list] of byDistrict) {
  const [dname, st] = d.labels[i];
  const kept = [];
  for (const r of list.sort((a, b) => b.pop - a.pop)) {
    if (kept.length >= (PER_DISTRICT_MERGED[`${st}|${dname}`] ?? PER_DISTRICT)) break;
    if (sameName(r.name, dname)) { skippedShown++; continue; } // the district's own town, perhaps spelt differently
    if (shown.some((p) => sameName(p.en, r.name) && km(p, r) < 30 || km(p, r) < MIN_GAP_KM)) { skippedShown++; continue; }
    if (kept.some((k) => norm(k.name) === norm(r.name) || km(k, r) < MIN_GAP_KM)) continue;
    kept.push(r);
  }
  for (const r of kept) areas.push([r.name, r.hi, +r.lat.toFixed(4), +r.lon.toFixed(4), st, dname]);
}
areas.sort((a, b) => a[4].localeCompare(b[4]) || a[5].localeCompare(b[5]) || a[0].localeCompare(b[0]));

const out = {
  _note: 'Main areas inside each district, shown when zoomed in. [English, Hindi (empty if GeoNames has none), lat, lon, state code, district]. Made by web/scripts/prepare-areas.mjs from GeoNames; do not edit by hand.',
  source: { name: 'GeoNames', url: 'https://www.geonames.org/', licence: 'CC BY 4.0' },
  areas,
};
const json = JSON.stringify(out);
writeFileSync(OUT, json);
console.log(`${rows.length} places read, ${outside} outside our districts, ${skippedShown} already on the map.`);
console.log(`Wrote ${OUT.pathname}: ${areas.length} areas in ${byDistrict.size} of ${d.labels.length} districts (${(json.length / 1024).toFixed(0)} KB).`);
