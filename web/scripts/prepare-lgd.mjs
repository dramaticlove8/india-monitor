// Makes the table that turns official LGD district codes into districts on our map.
//   in:  map-source/lgd/lgd-districts.csv            (official LGD list, see map-source/lgd/SOURCE.md)
//        map-source/india-states-districts.topo.json  (our map; districts carry Census 2011 codes)
//        public/data/india-districts.json             (the site's district list, same order as the map)
//   out: map-source/lgd/lgd-to-map.json               { "<LGD code>": [stateCode, districtName] }
// Run with:  npm run lgd
//
// Why: official alerts (SACHET / CAP) name districts only by LGD code. Our map
// uses 2011 Census districts. Matching goes:
//   1. same Census 2011 code (and same state)
//   2. same name in the same state (ignoring spaces, dots, case)
//   3. FIXES below: spelling differences, and districts our map draws as one
// Districts created after 2011 whose parent district we have not confirmed from
// an official source are left out (listed when the script runs). Their alerts
// still show in full in the card; they are just not shaded on the map.

import { readFileSync, writeFileSync } from 'node:fs';

const CSV = new URL('../map-source/lgd/lgd-districts.csv', import.meta.url);
const TOPO = new URL('../map-source/india-states-districts.topo.json', import.meta.url);
const SITE = new URL('../public/data/india-districts.json', import.meta.url);
const OUT = new URL('../map-source/lgd/lgd-to-map.json', import.meta.url);

/** LGD code → our map's district name (same state). Only names we are sure of. */
const FIXES = {
  // spelling differs
  645: 'Gariaband', 650: 'Bametara', 644: 'Baloda Bazar', 649: 'Balrampur', // Chhattisgarh
  653: 'Sipahijala', 655: 'Unokoti', // Tripura
  668: 'Chhota Udaipur', 672: 'Aravalli', // Gujarat
  681: 'Jagtial', 689: 'Jangaon', 699: 'Komaram Bheem', // Telangana
  707: 'South Salmara Mankachar', // Assam
  267: 'Saiha', // Mizoram
  463: 'Daman', 464: 'Diu', 465: 'Dadra and Nagar Haveli', // state name differs only
  // our map draws these as one district
  483: 'Mumbai', // Mumbai Suburban
  77: 'Delhi', 78: 'Delhi', 79: 'Delhi', 80: 'Delhi', 81: 'Delhi', 82: 'Delhi', 83: 'Delhi',
  84: 'Delhi', 85: 'Delhi', 670: 'Delhi', 794: 'Delhi', 795: 'Delhi', 796: 'Delhi',
  // Ladakh's districts created in 2024, drawn as their parent district
  797: 'Leh', 798: 'Leh', 799: 'Leh', // Sham, Changthang, Nubra
  800: 'Kargil', 801: 'Kargil', 802: 'Kargil', // Zanskar, Drass, Sankoo
};

const norm = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/\(.*?\)/g, '').replace(/[^a-z]/g, '');
const stateKey = (s) => (/dadra|daman/i.test(s) ? 'dnhdd' : norm(s.replace(/^the /i, '')));

const lgd = readFileSync(CSV, 'utf8').trim().split(/\r?\n/).slice(1).map((line) => {
  const cells = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));
  return { state: cells[1], code: +cells[2], name: cells[3], census: +cells[5] };
});
const geoms = JSON.parse(readFileSync(TOPO, 'utf8')).objects.districts.geometries;
const labels = JSON.parse(readFileSync(SITE, 'utf8')).labels;
if (!geoms.every((g, i) => g.properties.district === labels[i][0])) throw new Error('Site district list is out of date: run npm run map first');

const byCensus = new Map();
const byName = new Map();
geoms.forEach((g, i) => {
  const c = +g.properties.dt_code;
  if (c && !byCensus.has(c)) byCensus.set(c, i);
  byName.set(`${stateKey(g.properties.st_nm)}|${norm(g.properties.district)}`, i);
});

const out = {};
const left = [];
const how = { census: 0, name: 0, fixed: 0 };
for (const d of lgd) {
  const sk = stateKey(d.state);
  let i = d.census > 0 ? byCensus.get(d.census) : undefined;
  if (i !== undefined && stateKey(geoms[i].properties.st_nm) !== sk) i = undefined;
  if (i !== undefined) how.census++;
  else if ((i = byName.get(`${sk}|${norm(d.name)}`)) !== undefined) how.name++;
  else if (FIXES[d.code] && (i = byName.get(`${sk}|${norm(FIXES[d.code])}`)) !== undefined) how.fixed++;
  if (i === undefined) left.push(d);
  else out[d.code] = [labels[i][1], labels[i][0]];
}

writeFileSync(OUT, JSON.stringify(out) + '\n');
console.log(`Wrote ${OUT.pathname}: ${Object.keys(out).length} of ${lgd.length} LGD districts`, how);
console.log(`Not on our map yet (${left.length}, created after 2011, parent not confirmed):`);
console.log(left.map((d) => `  ${d.code} ${d.name} (${d.state})`).join('\n'));
