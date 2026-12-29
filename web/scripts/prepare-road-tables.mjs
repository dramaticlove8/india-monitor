// Official road tables by state, for the "Roads and highways" panel on state pages:
//   1. national highway length (MoRTH)    2. road accidents, cases / injured / died (NCRB).
//   in:  map-source/roads/nh-length/*.csv   data.gov.in resource "State/UT-wise Details of Length of National
//                                           Highways (NHs) in the Country as on 30-06-2024" (CSV, downloaded
//                                           by hand: the portal's download form has a CAPTCHA)
//   out: public/data/nh-length.json         { _note, source, asOf, totalKm, states: { code: km } }
//   in:  map-source/roads/accidents/*.csv   data.gov.in resource "State/UTs/City-wise Number of Cases Reported and Persons
//                                           Injured & Died due to Traffic Accidents during 2022" (NCRB, ADSI 2022; CSV by hand)
//   out: public/data/road-accidents.json    { _note, source, year, total, states: { code: { cases, injured, died } } }
// Run with:  npm run road-tables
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
  'dadra and nicoabr haveli and daman and diu': 'DH', // spelled so in NCRB's ADSI 2022 table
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

/** Lines of the first CSV in a folder, or null. The portal's files use old Mac line ends (\r). */
function csvLines(dir) {
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.csv')) : [];
  if (!files.length) return null;
  return readFileSync(new URL(files[0], dir), 'utf8').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).filter((l) => l.trim());
}

const lines = csvLines(DIR);
if (!lines) throw new Error('No CSV in map-source/roads/nh-length/: see SOURCE.md there');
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
    '(web/scripts/prepare-road-tables.mjs). Source: Ministry of Road Transport and Highways, Rajya Sabha unstarred question 271 (24 July 2024). ' +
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

// ---------- 2. road accidents by state (NCRB, ADSI 2022) ----------
const ACC_DIR = new URL('../map-source/roads/accidents/', import.meta.url);
const ACC_OUT = new URL('../public/data/road-accidents.json', import.meta.url);
const acc = csvLines(ACC_DIR);
if (!acc) {
  console.log('road-accidents.json: skipped (no CSV in map-source/roads/accidents/)');
} else {
  const h = cells(acc[0]).map((x) => x.toLowerCase());
  const nCol = h.findIndex((x) => /state/.test(x));
  const col = (re) => h.findIndex((x) => /road/.test(x) && re.test(x));
  const cCol = col(/case/);
  const iCol = col(/injur/);
  const dCol = col(/died|death|killed/);
  if ([nCol, cCol, iCol, dCol].some((i) => i < 0)) throw new Error(`Unexpected accident columns: ${h.join(' | ')}`);
  const num = (v) => Number(String(v ?? '').replace(/,/g, ''));
  const states = {};
  let total = null;
  const unknownAcc = [];
  for (const l of acc.slice(1)) {
    const c = cells(l);
    const name = key(c[nCol] ?? '');
    if (!name) continue;
    const row = { cases: num(c[cCol]), injured: num(c[iCol]), died: num(c[dCol]) };
    // The table lists states, a states total, UTs, a UTs total, the all-India total, then cities: stop there.
    if (/total/.test(name) && /(all india|india)/.test(name)) { total = row; break; }
    if (/total/.test(name)) continue;
    const code = CODES[name];
    if (!code) { unknownAcc.push(c[nCol]); continue; }
    if (states[code]) for (const k of Object.keys(row)) states[code][k] += row[k]; // old UTs listed apart
    else states[code] = row;
  }
  if (unknownAcc.length) throw new Error(`Unknown state names in the accidents table (add them to CODES): ${unknownAcc.join(', ')}`);
  const sumDied = Object.values(states).reduce((a, r) => a + r.died, 0);
  if (total && Math.abs(total.died - sumDied) > 2) console.warn(`All-India deaths ${total.died} differ from the sum of states ${sumDied}`);
  const out = {
    _note:
      'Road accidents by State/UT in 2022 (cases, persons injured, persons died), copied from data.gov.in by India Monitor ' +
      '(web/scripts/prepare-road-tables.mjs). Source: National Crime Records Bureau, Accidental Deaths & Suicides in India 2022, as reported by States/UTs. ' +
      'Government Open Data License - India.',
    source: {
      name: 'National Crime Records Bureau (ADSI 2022), via data.gov.in',
      detail: 'Accidental Deaths & Suicides in India 2022, as reported by States/UTs',
      url: 'https://www.data.gov.in/resource/stateutscity-wise-number-cases-reported-and-persons-injured-died-due-traffic-accidents',
      licence: 'Government Open Data License – India',
      licenceUrl: 'https://www.data.gov.in/Godl',
      attribution:
        'National Crime Records Bureau, 2024, State/UTs/City-wise Number of Cases Reported and Persons Injured & Died due to Traffic Accidents during 2022, ' +
        'Open Government Data Platform India, 23/04, https://www.data.gov.in/resource/stateutscity-wise-number-cases-reported-and-persons-injured-died-due-traffic-accidents. ' +
        'Published under Government Open Data License - India: https://www.data.gov.in/Godl.',
    },
    year: 2022,
    total: total ?? undefined,
    states,
  };
  writeFileSync(ACC_OUT, JSON.stringify(out, null, 1) + '\n');
  console.log(`road-accidents.json: ${Object.keys(states).length} states/UTs, ${(total?.died ?? sumDied).toLocaleString('en-IN')} died in all`);
}
