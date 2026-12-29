// Oil & gas pipelines layer: India's oil refineries, added to public/data/gas-routes.json as `refineries`.
//
// Names, companies, the year each refinery was commissioned and its capacity (million tonnes of crude
// a year, as on 1 April) come from the Ministry of Petroleum and Natural Gas tables on data.gov.in
// (Government Open Data License - India), saved by the owner in web/map-source/refineries/:
//   PNG_Statistics_2020-21_Table3.1_0.csv   capacity 2017-2021 (main table: names, years, 2021 capacity)
//   Table-2020_11.csv                        capacity 2014-2020
//   III.1_chapter_iii_2017.csv               capacity 2011-2017
//   Petroleum_Refining_Capacity_in_India.csv capacity 2009-2015
// Positions: Global Energy Monitor's Global Chemicals Tracker (CC BY 4.0, already in industry.json) where
// it has the refinery; else Wikidata (CC0); else the refinery's town (GeoNames / Wikidata), marked approximate.
// Two refineries not in the 2021 table (Pachpadra being built, Rasayani planned) come from GEM's tracker.
//
// Run: node scripts/prepare-refineries.mjs   (also run by `npm run gasroutes`)

import { readFileSync, writeFileSync } from 'node:fs';

const DIR = new URL('../map-source/refineries/', import.meta.url);
const OUT = new URL('../public/data/gas-routes.json', import.meta.url);

/** Small CSV reader (quoted fields, commas inside quotes). */
function csv(name) {
  const text = readFileSync(new URL(name, DIR), 'utf8').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

// Our key for each refinery: town (+ a second key for Jamnagar SEZ and the two Mumbai refineries).
// Matched against the "Refinery Location & Year of Commissioning" cell of every table.
const REF = [
  // key, match, company (short), company (full), town, state, place source
  ['digboi', /Digboi/, 'IOCL', 'Indian Oil Corporation Ltd.', 'Digboi', 'AS', { wd: 'Q5275564', lat: 27.39083333, lon: 95.61861111, acc: 'exact', src: 'Wikidata' }],
  ['guwahati', /Guwahati/, 'IOCL', 'Indian Oil Corporation Ltd.', 'Guwahati (Noonmati)', 'AS', { lat: 26.18, lon: 91.8, acc: 'approximate', src: 'Wikidata (Noonmati, the refinery\u2019s area)' }],
  ['barauni', /Barauni/, 'IOCL', 'Indian Oil Corporation Ltd.', 'Barauni', 'BR', { wd: 'Q4858511', lat: 25.466, lon: 85.987, acc: 'exact', src: 'Wikidata' }],
  ['koyali', /Koyali/, 'IOCL', 'Indian Oil Corporation Ltd.', 'Koyali, Vadodara', 'GJ', { lat: 22.3072, lon: 73.1812, acc: 'approximate', src: 'GeoNames (Vadodara city; the refinery is at Koyali, near it)' }],
  ['haldia', /Haldia/, 'IOCL', 'Indian Oil Corporation Ltd.', 'Haldia', 'WB', { wd: 'Q5641276', lat: 22.03333333, lon: 88.13333333, acc: 'exact', src: 'Wikidata' }],
  ['mathura', /Mathura/, 'IOCL', 'Indian Oil Corporation Ltd.', 'Mathura', 'UP', { gem: 'Indian Oil Mathura refinery' }],
  ['panipat', /Panipat/, 'IOCL', 'Indian Oil Corporation Ltd.', 'Panipat', 'HR', { gem: 'Indian Oil Panipat refinery and chemical plant' }],
  ['bongaigaon', /Bongaigaon/, 'IOCL', 'Indian Oil Corporation Ltd.', 'Bongaigaon', 'AS', { wd: 'Q4941822', lat: 26.51583333, lon: 90.53166667, acc: 'exact', src: 'Wikidata' }],
  ['paradip', /Paradip/, 'IOCL', 'Indian Oil Corporation Ltd.', 'Paradip', 'OD', { gem: 'Indian Oil Paradip refinery and chemical plant' }],
  ['bpcl-mumbai', /Mumbai, Maharashtra - 1955/, 'BPCL', 'Bharat Petroleum Corporation Ltd.', 'Mumbai (Mahul)', 'MH', { gem: 'BPCL Mumbai refinery' }],
  ['kochi', /Kochi/, 'BPCL', 'Bharat Petroleum Corporation Ltd.', 'Kochi', 'KL', { gem: 'BPCL Kochi refinery' }],
  ['hpcl-mumbai', /Mumbai, Maharashtra - 1954/, 'HPCL', 'Hindustan Petroleum Corporation Ltd.', 'Mumbai (Mahul)', 'MH', { wd: 'Q6935320', lat: 19.011939, lon: 72.860086, acc: 'approximate', src: 'Wikidata ("Mumbai Refinery Mahul"; the HPCL and BPCL refineries are next to each other)' }],
  ['visakh', /Visakh/, 'HPCL', 'Hindustan Petroleum Corporation Ltd.', 'Visakhapatnam', 'AP', { gem: 'HPCL Visakhapatnam refinery' }],
  ['manali', /Manali/, 'CPCL', 'Chennai Petroleum Corporation Ltd.', 'Manali, Chennai', 'TN', { gem: 'Chennai Petroleum Corporation Manali refinery and chemical plant' }],
  ['narimanam', /Narimanam/, 'CPCL', 'Chennai Petroleum Corporation Ltd.', 'Narimanam, Nagapattinam', 'TN', { lat: 10.7672, lon: 79.8449, acc: 'approximate', src: 'GeoNames (Nagapattinam town; the refinery is at Narimanam, near it)' }],
  ['numaligarh', /Numaligarh/, 'NRL', 'Numaligarh Refinery Ltd.', 'Numaligarh', 'AS', { lat: 26.6225, lon: 93.7223, acc: 'approximate', src: 'GeoNames (Numaligarh)' }],
  ['tatipaka', /Tatipaka/, 'ONGC', 'Oil & Natural Gas Corporation Ltd.', 'Tatipaka', 'AP', { wd: 'Q16901286', lat: 16.50482, lon: 81.87895, acc: 'approximate', src: 'Wikidata (Tatipaka village)' }],
  ['mangalore', /Mangalore/, 'MRPL', 'Mangalore Refinery & Petrochemicals Ltd.', 'Mangaluru', 'KA', { gem: 'MRPL Mangaluru refinery' }],
  ['jamnagar', /Jamnagar, Gujarat - 1999/, 'RIL', 'Reliance Industries Ltd.', 'Jamnagar', 'GJ', { gem: 'Reliance Jamnagar refinery and chemical plant' }],
  ['jamnagar-sez', /Jamnagar \( SEZ\)/, 'RIL', 'Reliance Industries Ltd.', 'Jamnagar (SEZ)', 'GJ', { gem: 'Reliance Jamnagar refinery and chemical plant', nudge: [0.012, 0.012] }],
  ['vadinar', /Vadinar/, 'NEL', 'Nayara Energy Ltd.', 'Vadinar', 'GJ', { wd: 'Q12417189', lat: 22.33166667, lon: 69.74722222, acc: 'exact', src: 'Wikidata' }],
  ['bina', /Bina/, 'BORL', 'Bharat Oman Refinery Ltd.', 'Bina', 'MP', { gem: 'BPCL Bina refinery and chemical plant' }],
  ['bathinda', /Bathinda|Bhatinda/, 'HMEL', 'HPCL Mittal Energy Ltd.', 'Bathinda', 'PB', { gem: 'HMEL Bathinda refinery and chemical plant' }],
];

const num = (s) => {
  const v = parseFloat(String(s).replace(/,/g, ''));
  return Number.isFinite(v) ? v : null;
};

// Capacity by year from all four tables (newer tables win where they overlap).
const TABLES = [
  ['Petroleum_Refining_Capacity_in_India.csv', 2, (h) => num(h.match(/(\d{4})/)?.[1])],
  ['III.1_chapter_iii_2017.csv', 1, (h) => num(h.match(/(\d{4})/)?.[1])],
  ['Table-2020_11.csv', 2, (h) => num(h)],
  ['PNG_Statistics_2020-21_Table3.1_0.csv', 0, (h) => num(h)],
];
const cap = Object.fromEntries(REF.map(([k]) => [k, {}]));
const opened = {};
for (const [file, nameCol, yearOf] of TABLES) {
  const [head, ...rows] = csv(file);
  const years = head.map((h) => yearOf(h));
  for (const r of rows) {
    const cell = r[nameCol] ?? '';
    const ref = REF.find(([, re]) => re.test(cell));
    if (!ref) continue;
    const y = cell.match(/-\s*(\d{4})\s*$/);
    if (y) opened[ref[0]] = Number(y[1]);
    years.forEach((yr, i) => {
      if (yr == null || yr < 1990 || yr > 2100) return;
      const v = num(r[i]);
      if (v != null) cap[ref[0]][yr] = v;
    });
  }
}

const gemPlants = JSON.parse(readFileSync(new URL('../public/data/industry.json', import.meta.url), 'utf8')).plants;
const gemAt = (name) => {
  const p = gemPlants.find((x) => x.name === name);
  if (!p) throw new Error(`GEM chemicals tracker has no "${name}"`);
  return p;
};

const refineries = REF.map(([key, , co, company, town, st, place]) => {
  let pos;
  if (place.gem) {
    const p = gemAt(place.gem);
    const [dlat, dlon] = place.nudge ?? [0, 0];
    pos = { lat: +(p.lat + dlat).toFixed(4), lon: +(p.lon + dlon).toFixed(4), accuracy: place.nudge ? 'approximate' : p.accuracy, place: 'Global Energy Monitor, Global Chemicals Tracker' };
  } else {
    pos = { lat: place.lat, lon: place.lon, accuracy: place.acc, place: place.src };
  }
  const c = cap[key];
  const years = Object.keys(c).map(Number).sort((a, b) => a - b);
  if (!years.length) throw new Error(`no capacity found for ${key}`);
  const last = years[years.length - 1];
  return {
    id: `ref-${key}`,
    name: `${co} ${town.replace(/\s*\((?:Noonmati|Mahul)\)/, '').replace(/,.*$/, '').replace(' (SEZ)', ' SEZ')} refinery`,
    company,
    town,
    st,
    status: 'operating',
    opened: opened[key],
    mtpa: c[last],
    mtpaYear: last,
    history: years.map((y) => [y, c[y]]),
    ...pos,
  };
});

// Not in the 2021 table: from GEM's Global Chemicals Tracker (CC BY 4.0).
for (const [name, key, town, st, status, company] of [
  ['HRRL Pachpadra refinery and chemical plant', 'pachpadra', 'Pachpadra, Barmer', 'RJ', 'construction', 'HPCL Rajasthan Refinery Ltd.'],
  ['BPCL Rasayani refinery and chemical plant', 'rasayani', 'Rasayani', 'MH', 'proposed', 'Bharat Petroleum Corporation Ltd.'],
]) {
  const p = gemAt(name);
  refineries.push({
    id: `ref-${key}`, name: name.replace(' and chemical plant', ''), company, town, st, status,
    lat: p.lat, lon: p.lon, accuracy: p.accuracy, place: 'Global Energy Monitor, Global Chemicals Tracker', fromGem: true,
  });
}

const out = JSON.parse(readFileSync(OUT, 'utf8'));
out.refineries = refineries;
out.refinerySource = {
  name: 'Ministry of Petroleum and Natural Gas, via data.gov.in',
  dataset: 'Petroleum Refining Capacity in India (PNG Statistics 2020-21, Table 3.1, and earlier tables)',
  release: 'capacity as on 1 April 2021',
  url: 'https://www.data.gov.in/',
  licence: 'Government Open Data License - India',
  licenceUrl: 'https://www.data.gov.in/Godl',
  places: 'Global Energy Monitor, Global Chemicals Tracker (CC BY 4.0); Wikidata (CC0); GeoNames (CC BY 4.0)',
};
writeFileSync(OUT, JSON.stringify(out));
const total = refineries.filter((r) => r.mtpaYear === 2021).reduce((a, r) => a + r.mtpa, 0);
console.log(`refineries: ${refineries.length} (${refineries.filter((r) => r.accuracy === 'exact').length} exact places); 2021 capacity ${total.toFixed(2)} million tonnes a year (table total 249.22)`);
for (const r of refineries) console.log(`  ${r.name.padEnd(36)} ${String(r.mtpa ?? '-').padStart(6)} ${r.opened ?? ''} ${r.accuracy} ${r.history ? r.history[0][0] + '-' + r.history.at(-1)[0] : r.status}`);
