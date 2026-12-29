// Official national highway length by state, for the "Roads and highways" panel on state pages.
//   in:  map-source/roads/nh-length/*.csv   data.gov.in resource "State/UT-wise Details of Length of National
//                                           Highways (NHs) in the Country as on 30-06-2024" (CSV, downloaded
//                                           by hand: the portal's download form has a CAPTCHA)
//   out: public/data/nh-length.json         { _note, source, asOf, totalKm, states: { code: km } }
// Run with:  npm run nh-length
//
// Source: Ministry of Road Transport and Highways, answer to Rajya Sabha unstarred question 271
// (24 July 2024), published on data.gov.in under the Government Open Data License – India (GODL):
// free use with credit. Numbers are copied as published; nothing is added or estimated.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const DIR = new URL('../map-source/roads/nh-length/', import.meta.url);
const OUT = new URL('../public/data/nh-length.json', import.meta.url);

const CODES = {
  'andhra pradesh': 'AP', 'arunachal pradesh': 'AR', assam: 'AS', bihar: 'BR', chandigarh: 'CH', chhattisgarh: 'CG',
  delhi: 'DL', 'nct of delhi': 'DL', goa: 'GA', gujarat: 'GJ', haryana: 'HR', 'himachal pradesh': 'HP',
  'jammu and kashmir': 'JK', 'jammu & kashmir': 'JK', jharkhand: 'JH', karnataka: 'KA', kerala: 'KL', ladakh: 'LA',
  'madhya pradesh': 'MP', maharashtra: 'MH', manipur: 'MN', meghalaya: 'ML', mizoram: 'MZ', nagaland: 'NL',
  odisha: 'OD', orissa: 'OD', puducherry: 'PY', pondicherry: 'PY', punjab: 'PB', rajasthan: 'RJ', sikkim: 'SK',
  'tamil nadu': 'TN', telangana: 'TS', tripura: 'TR', 'uttar pradesh': 'UP', uttarakhand: 'UK', 'west bengal': 'WB',
  'andaman and nicobar islands': 'AN', 'andaman & nicobar islands': 'AN', lakshadweep: 'LD',
  'dadra and nagar haveli and daman and diu': 'DH', 'dadra & nagar haveli and daman & diu': 'DH',
  'dnh and dd': 'DH', 'daman and diu': 'DH', 'dadra and nagar haveli': 'DH',
};
const key = (s) => s.toLowerCase().replace(/\*/g, '').replace(/\s+/g, ' ').trim();

/** Splits one CSV line, with "quoted, fields". */
function cells(line) {
  const out = [];
  let cur = '';
  let q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === ',' && !q) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

const files = existsSync(DIR) ? readdirSync(DIR).filter((f) => f.toLowerCase().endsWith('.csv')) : [];
if (!files.length) throw new Error('No CSV in map-source/roads/nh-length/: see SOURCE.md there');
const lines = readFileSync(new URL(files[0], DIR), 'utf8').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).filter((l) => l.trim()); // the portal's file uses old Mac line ends (\r)
const head = cells(lines[0]).map((h) => h.toLowerCase());
const nameCol = head.findIndex((h) => /state/.test(h));
const kmCol = head.findIndex((h) => /length/.test(h));
if (nameCol < 0 || kmCol < 0) throw new Error(`Unexpected columns: ${head.join(' | ')}`);

const states = {};
let totalKm = null;
const unknown = [];
for (const l of lines.slice(1)) {
  const c = cells(l);
  const name = c[nameCol] ?? '';
  const km = Number(String(c[kmCol]).replace(/,/g, ''));
  if (!name || !Number.isFinite(km)) continue;
  if (/^total/i.test(key(name))) { totalKm = km; continue; }
  const code = CODES[key(name)];
  if (!code) { unknown.push(name); continue; }
  states[code] = (states[code] ?? 0) + km; // two old UTs listed apart would be added together
}
if (unknown.length) throw new Error(`Unknown state names (add them to CODES): ${unknown.join(', ')}`);
const sum = Object.values(states).reduce((a, b) => a + b, 0);
if (totalKm != null && Math.abs(totalKm - sum) > 2) console.warn(`Total row ${totalKm} differs from the sum of states ${sum}`);

const json = {
  _note:
    'Existing national highway length by State/UT (km) as on 30 June 2024, copied from data.gov.in by India Monitor ' +
    '(web/scripts/prepare-nh-length.mjs). Source: Ministry of Road Transport and Highways, Rajya Sabha unstarred question 271 (24 July 2024). ' +
    'Government Open Data License - India.',
  source: {
    name: 'Ministry of Road Transport and Highways, via data.gov.in',
    detail: 'Rajya Sabha unstarred question 271, answered 24 July 2024',
    url: 'https://www.data.gov.in/resource/stateut-wise-details-length-national-highways-nhs-country-30-06-2024',
    licence: 'Government Open Data License – India',
    licenceUrl: 'https://www.data.gov.in/Godl',
    // GODL section 5: "[Provider], [Year], [Name of Data], [Repository], [Date of publication (dd/mm)], [URL]. Published under [Licence]: [URL]."
    attribution:
      'Ministry of Road Transport and Highways, 2024, State/UT-wise Details of Length of National Highways (NHs) in the Country as on 30-06-2024, ' +
      'Open Government Data Platform India, 09/09, https://www.data.gov.in/resource/stateut-wise-details-length-national-highways-nhs-country-30-06-2024. ' +
      'Published under Government Open Data License - India: https://www.data.gov.in/Godl.',
  },
  asOf: '2024-06-30',
  totalKm: totalKm ?? sum,
  states,
};
writeFileSync(OUT, JSON.stringify(json, null, 1) + '\n');
console.log(`nh-length.json: ${Object.keys(states).length} states/UTs, ${json.totalKm} km in all${totalKm == null ? ' (sum; no total row)' : ''}`);
