// Makes the small map files the website loads, from the full source file.
//   in:  map-source/india-states-districts.topo.json  (states + districts, ~870 KB)
//   out: public/data/india-states.topo.json            (states, loaded first)
//        public/data/india-districts.json              (district borders + label points,
//                                                       loaded only when the map is zoomed in)
// Run with:  npm run map

import { readFileSync, writeFileSync } from 'node:fs';
import { feature, quantize } from 'topojson-client';
import { geoCentroid } from 'd3-geo';
import { topology } from 'topojson-server';
import { presimplify, simplify, quantile } from 'topojson-simplify';

const SRC = new URL('../map-source/india-states-districts.topo.json', import.meta.url);
const OUT = new URL('../public/data/india-states.topo.json', import.meta.url);
const OUT_DISTRICTS = new URL('../public/data/india-districts.json', import.meta.url);

// Source state names → our state codes (same codes as src/data/states.ts).
const CODES = {
  'Andaman and Nicobar Islands': 'AN', 'Andhra Pradesh': 'AP', 'Arunachal Pradesh': 'AR',
  Assam: 'AS', Bihar: 'BR', Chandigarh: 'CH', Chhattisgarh: 'CG',
  'Dadra and Nagar Haveli and Daman and Diu': 'DH', Delhi: 'DL', Goa: 'GA', Gujarat: 'GJ',
  Haryana: 'HR', 'Himachal Pradesh': 'HP', 'Jammu and Kashmir': 'JK', Jharkhand: 'JH',
  Karnataka: 'KA', Kerala: 'KL', Ladakh: 'LA', Lakshadweep: 'LD', 'Madhya Pradesh': 'MP',
  Maharashtra: 'MH', Manipur: 'MN', Meghalaya: 'ML', Mizoram: 'MZ', Nagaland: 'NL',
  Odisha: 'OD', Puducherry: 'PY', Punjab: 'PB', Rajasthan: 'RJ', Sikkim: 'SK',
  'Tamil Nadu': 'TN', Telangana: 'TS', Tripura: 'TR', 'Uttar Pradesh': 'UP',
  Uttarakhand: 'UK', 'West Bengal': 'WB',
};

const src = JSON.parse(readFileSync(SRC, 'utf8'));
const states = feature(src, src.objects.states);

for (const f of states.features) {
  const code = CODES[f.properties.st_nm];
  if (!code) throw new Error(`No code for state "${f.properties.st_nm}"`);
  f.properties = { code };
}
if (states.features.length !== 36) throw new Error(`Expected 36 states, got ${states.features.length}`);

// Rebuild as a states-only topology so shared borders are stored once.
// The source is already light (about 3,300 points), so keep all its detail
// for clear state borders.
const topo = topology({ states }, 1e5);

const json = JSON.stringify(topo);
writeFileSync(OUT, json);
console.log(`Wrote ${OUT.pathname} (${(json.length / 1024).toFixed(0)} KB, ${topo.arcs.length} arcs)`);

// ---- districts: borders inside each state, plus one label point per district
const districts = feature(src, src.objects.districts);
const labels = [];
for (const f of districts.features) {
  const st = CODES[f.properties.st_nm];
  if (!st) throw new Error(`No code for state "${f.properties.st_nm}" (district ${f.properties.district})`);
  const [lon, lat] = geoCentroid(f);
  labels.push([f.properties.district, st, +lon.toFixed(3), +lat.toFixed(3)]);
  f.properties = { st };
}
// Keep about two thirds of the district points (higher number = more detail).
let dtopo = presimplify(topology({ districts }, 1e5));
dtopo = quantize(simplify(dtopo, quantile(dtopo, 0.5)), 1e5);

const djson = JSON.stringify({ labels, topo: dtopo });
writeFileSync(OUT_DISTRICTS, djson);
console.log(`Wrote ${OUT_DISTRICTS.pathname} (${(djson.length / 1024).toFixed(0)} KB, ${labels.length} districts)`);

// ---- neighbouring countries (Natural Earth 1:50m, public domain, via world-atlas)
// Drawn underneath India, so India's own outline always shows on top.
const WORLD = new URL('../node_modules/world-atlas/countries-50m.json', import.meta.url);
const OUT_NEIGHBOURS = new URL('../public/data/neighbours.topo.json', import.meta.url);
const NEIGHBOURS = {
  586: 'PK', 4: 'AF', 156: 'CN', 524: 'NP', 64: 'BT', 50: 'BD', 104: 'MM', 144: 'LK',
  762: 'TJ', 764: 'TH', 360: 'ID', 462: 'MV',
};
const world = JSON.parse(readFileSync(WORLD, 'utf8'));
const countries = feature(world, world.objects.countries);
const near = {
  type: 'FeatureCollection',
  features: countries.features
    .filter((f) => NEIGHBOURS[+f.id])
    .map((f) => ({ type: 'Feature', geometry: f.geometry, properties: { code: NEIGHBOURS[+f.id] } })),
};
if (near.features.length !== Object.keys(NEIGHBOURS).length) {
  throw new Error(`Expected ${Object.keys(NEIGHBOURS).length} neighbours, found ${near.features.length}`);
}
let ntopo = presimplify(topology({ countries: near }, 1e5));
ntopo = quantize(simplify(ntopo, quantile(ntopo, 0.5)), 1e5);
const njson = JSON.stringify(ntopo);
writeFileSync(OUT_NEIGHBOURS, njson);
console.log(`Wrote ${OUT_NEIGHBOURS.pathname} (${(njson.length / 1024).toFixed(0)} KB, ${near.features.length} countries)`);
