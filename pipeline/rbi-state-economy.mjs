// State economy figures for the Business news layer's state shading → web/public/data/state-economy.json
//
//   pdftotext -layout 19T_HSI….pdf t19.txt
//   pdftotext -layout 21T_HSI….pdf t21.txt
//   node pipeline/rbi-state-economy.mjs t19.txt t21.txt [--out web/public/data/state-economy.json]
//
// Source: Reserve Bank of India, "Handbook of Statistics on Indian States 2025-26" (published 30 Nov 2026),
//   Table 19: Per Capita Net State Domestic Product (Current Prices), in ₹
//   Table 21: Gross State Domestic Product (Current Prices), in ₹ lakh
// The tables themselves give their source as the National Statistics Office (NSO), Ministry of Statistics
// and Programme Implementation. RBI allows its material to be "reproduced accurately and without
// modification" with credit (rbi.org.in/Scripts/Disclaimer.aspx), so every figure is kept exactly as
// printed (as text, e.g. "3,17,801"); a plain number is added only to colour the map.
//
// Not run on the schedule: the handbook comes out once a year, and RBI's document server answers
// automated requests with a bot check (29 Dec 2026), so the owner downloads the two PDFs by hand.
// The PDFs have no terms of their own; the only note on them is the NSO source line.

import { writeFileSync } from 'node:fs';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const out = outIdx >= 0 ? args[outIdx + 1] : 'web/public/data/state-economy.json';
const [t19, t21] = args.filter((a, i) => !a.startsWith('--') && (outIdx < 0 || i !== outIdx + 1));
if (!t19 || !t21) {
  console.error('usage: node pipeline/rbi-state-economy.mjs t19.txt t21.txt [--out file]');
  process.exit(1);
}

const YEARS = ['2019-20', '2020-21', '2021-22', '2022-23', '2023-24', '2024-25', '2025-26'];
const CODES = {
  'Andaman & Nicobar Islands': 'AN', 'Andhra Pradesh': 'AP', 'Arunachal Pradesh': 'AR', Assam: 'AS', Bihar: 'BR',
  Chandigarh: 'CH', Chhattisgarh: 'CG', Delhi: 'DL', Goa: 'GA', Gujarat: 'GJ', Haryana: 'HR', 'Himachal Pradesh': 'HP',
  'Jammu & Kashmir': 'JK', Jharkhand: 'JH', Karnataka: 'KA', Kerala: 'KL', Ladakh: 'LA', 'Madhya Pradesh': 'MP',
  Maharashtra: 'MH', Manipur: 'MN', Meghalaya: 'ML', Mizoram: 'MZ', Nagaland: 'NL', Odisha: 'OD', Puducherry: 'PY',
  Punjab: 'PB', Rajasthan: 'RJ', Sikkim: 'SK', 'Tamil Nadu': 'TN', Telangana: 'TS', Tripura: 'TR',
  'Uttar Pradesh': 'UP', Uttarakhand: 'UK', 'West Bengal': 'WB',
};
const VALUE = /^(\d{1,3}(,\d{2})*(,\d{3})|\d{1,3}|-)$/; // Indian grouping: 3,17,801 / 46,22,13,838 / -

/** The 2019-20 … 2025-26 page ("Concld.") of one table: state name → 7 printed values. */
function parse(file) {
  const text = readFileSync(file, 'utf8');
  const start = text.indexOf('(Concld.)');
  if (start < 0) throw new Error(`${file}: no "(Concld.)" page`);
  const lines = text.slice(start).split(/\r?\n/);
  const rows = {};
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const name = Object.keys(CODES).find((n) => line.trimStart().startsWith(n));
    if (!name) continue;
    let vals = line.trim().slice(name.length).trim().split(/\s+/).filter(Boolean);
    if (vals.length === 0) {
      // Andaman & Nicobar: name alone, then the year header, then the values split over two lines,
      // the 2021-22 and 2022-23 values on the second line (they sit between the 2nd and 3rd value).
      const nums = lines.slice(i + 1, i + 6).filter((l) => /\d/.test(l) && !/20\d\d-\d\d/.test(l));
      const a = nums[0].trim().split(/\s+/);
      const b = nums[1].trim().split(/\s+/);
      if (a.length !== 5 || b.length !== 2) throw new Error(`${file}: unexpected ${name} layout`);
      const posB = nums[1].search(/\S/);
      const posA2 = nums[0].indexOf(a[1]) + a[1].length;
      const posA3 = nums[0].indexOf(a[2], posA2);
      if (!(posB > posA2 && posB < posA3)) throw new Error(`${file}: ${name} second line not between 2nd and 3rd value`);
      vals = [a[0], a[1], b[0], b[1], a[2], a[3], a[4]];
    }
    if (vals.length !== YEARS.length || !vals.every((v) => VALUE.test(v))) throw new Error(`${file}: bad row for ${name}: ${vals.join(' ')}`);
    rows[name] = vals;
  }
  const missing = Object.keys(CODES).filter((n) => !rows[n]);
  if (missing.length) throw new Error(`${file}: missing ${missing.join(', ')}`);
  return rows;
}

const pc = parse(t19);
const gsdp = parse(t21);
const toObj = (vals) => Object.fromEntries(YEARS.map((y, i) => [y, vals[i]]).filter(([, v]) => v !== '-'));
const num = (v) => Number(v.replace(/,/g, ''));

/** The year the map compares: the latest year with per capita figures for most states. */
const counts = YEARS.map((y, i) => Object.values(pc).filter((v) => v[i] !== '-').length);
const year = YEARS[counts.lastIndexOf(Math.max(...counts))];

const states = {};
for (const [name, code] of Object.entries(CODES)) {
  const yi = YEARS.indexOf(year);
  states[code] = {
    name,
    perCapita: toObj(pc[name]),
    gsdp: toObj(gsdp[name]),
    /** Plain number of the map year's per capita figure, only for the colour; null when not given. */
    mapValue: pc[name][yi] === '-' ? null : num(pc[name][yi]),
  };
}

const data = {
  sample: false,
  generatedAt: new Date().toISOString(),
  mapYear: year,
  source: {
    name: 'Reserve Bank of India',
    publication: 'Handbook of Statistics on Indian States 2025-26',
    published: '2026-11-30',
    url: 'https://www.rbi.org.in/Scripts/AnnualPublications.aspx?head=Handbook+of+Statistics+on+Indian+States',
    terms: 'https://www.rbi.org.in/Scripts/Disclaimer.aspx',
    original: 'National Statistics Office (NSO), Ministry of Statistics and Programme Implementation',
    tables: {
      perCapita: { table: 19, title: 'Per Capita Net State Domestic Product (Current Prices)', unit: '₹' },
      gsdp: { table: 21, title: 'Gross State Domestic Product (Current Prices)', unit: '₹ lakh' },
    },
    notes: [
      'Jammu & Kashmir: figures from 2019-20 relate to the Union Territory of Jammu & Kashmir.',
      'Lakshadweep and Dadra and Nagar Haveli and Daman and Diu are not in the tables.',
    ],
  },
  states,
};
writeFileSync(out, JSON.stringify(data, null, 1) + '\n');
console.log(`${out}: ${Object.keys(states).length} states/UTs, map year ${year} (${counts[YEARS.indexOf(year)]} with per capita figures)`);
