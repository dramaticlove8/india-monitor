// Makes the list of India's big steel, cement and chemical plants for the "Heavy industry" map layer.
//   in:  map-source/gem/industry/*.xlsx   (GEM downloads, not in git; see map-source/gem/SOURCE.md)
//          Plant-level data - Global Iron and Steel Tracker - *.xlsx
//          Plant-level data - Global Cement and Concrete Tracker - *.xlsx
//          Plant-level-data-Global-Chemicals-Tracker-*.xlsx
//        or, when they are missing, the India rows made from them by this script:
//          map-source/gem/gist-india-plants.csv, gist-india-capacities.csv,
//          gcct-india.csv, gct-india-plants.csv, gct-india-capacities.csv
//        public/data/india-states.topo.json   (to find the state each plant is in)
//   out: the five CSVs above (India rows, some columns left out, values unchanged)
//        public/data/industry.json            { _note, sources, generatedAt, plants: [...] }
// Run with:  npm run industry
//
// Sources: Global Energy Monitor's Global Iron and Steel Tracker (December 2026 V1),
// Global Cement and Concrete Tracker (July 2026 V1) and Global Chemicals Tracker
// (November 2026 V1), all CC BY 4.0. Nothing is made up: names, owners, status,
// capacities, years and positions are kept as GEM gives them.
// Shown (owner's choice, 28 Dec 2026): operating, under construction and announced
// plants. Cancelled, retired and mothballed ones are left out.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { feature } from 'topojson-client';
import { geoBounds, geoContains } from 'd3-geo';

const GEM_DIR = new URL('../map-source/gem/', import.meta.url);
const DL_DIR = new URL('industry/', GEM_DIR);
const STATES = new URL('../public/data/india-states.topo.json', import.meta.url);
const OUT = new URL('../public/data/industry.json', import.meta.url);
const POWER = new URL('../public/data/powerplants.json', import.meta.url);
const ORE_OUT = new URL('../public/data/iron-ore.json', import.meta.url);

const LICENCE = { licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/' };
const SOURCES = {
  steel: {
    name: 'Global Energy Monitor', dataset: 'Global Iron and Steel Tracker', release: 'December 2026, V1',
    citation: 'Global Energy Monitor, Global Iron and Steel Tracker, December 2026 (V1) release.',
    url: 'https://globalenergymonitor.org/projects/global-iron-steel-tracker/', ...LICENCE,
  },
  cement: {
    name: 'Global Energy Monitor', dataset: 'Global Cement and Concrete Tracker', release: 'July 2026, V1',
    citation: 'Global Energy Monitor, Global Cement and Concrete Tracker, July 2026 (V1) release.',
    url: 'https://globalenergymonitor.org/projects/global-cement-concrete-tracker/', ...LICENCE,
  },
  ore: {
    name: 'Global Energy Monitor', dataset: 'Global Iron Ore Mines Tracker', release: 'September 2026, V1',
    citation: 'Global Energy Monitor, Global Iron Ore Mines Tracker, September 2026 (V1) release.',
    url: 'https://globalenergymonitor.org/projects/global-iron-ore-mines-tracker/', ...LICENCE,
  },
  chem: {
    name: 'Global Energy Monitor', dataset: 'Global Chemicals Tracker', release: 'November 2026, V1',
    citation: 'Global Energy Monitor, Global Chemicals Tracker, November 2026 (V1) release.',
    url: 'https://globalenergymonitor.org/projects/global-chemicals-tracker/', ...LICENCE,
  },
};

// The columns we keep from each GEM sheet (same names in the CSVs).
const FILES = {
  gistPlants: {
    csv: 'gist-india-plants.csv', file: /^Plant-level data - Global Iron and Steel Tracker.*\.xlsx$/i, sheet: 'Plant data', country: 'Country/area',
    cols: ['GEM plant ID', 'Plant name (English)', 'Other plant names (English)', 'Owner', 'Parent (English)', 'SOE status', 'Municipality',
      'Subnational unit', 'Country/area', 'Coordinates', 'Coordinate accuracy', 'GEM wiki page', 'Start date', 'Category steel product',
      'Steel products', 'Workforce size', 'Main production equipment', 'Power source', 'Iron ore source', 'Met coal source'],
  },
  gistCaps: {
    csv: 'gist-india-capacities.csv', file: /^Plant-level data - Global Iron and Steel Tracker.*\.xlsx$/i, sheet: 'Plant capacities and status', country: 'Country/area',
    cols: ['GEM plant ID', 'Plant name (English)', 'Country/area', 'Main production equipment', 'Status', 'Start date',
      'Nominal crude steel capacity (ttpa)', 'Nominal iron capacity (ttpa)'],
  },
  gcct: {
    csv: 'gcct-india.csv', file: /^Plant-level data - Global Cement and Concrete Tracker.*\.xlsx$/i, sheet: 'Final data', country: 'Country/area',
    cols: ['GEM plant ID', 'Plant name (English)', 'Other plant names (English)', 'Owner (English)', 'Parent', 'Municipality', 'Subnational unit',
      'Country/area', 'Coordinates', 'Coordinate accuracy', 'GEM wiki page', 'Cement capacity (million metric tonnes per annum)',
      'Clinker capacity (million metric tonnes per annum)', '2024-2025 Cement production (million metric tonnes)', 'Majority cement type',
      'Operating status', 'Start date', 'Plant type', 'Number of existing kilns', 'Number of developing kilns'],
  },
  gctPlants: {
    csv: 'gct-india-plants.csv', file: /^Plant-level-data-Global-Chemicals-Tracker.*\.xlsx$/i, sheet: 'Plant Data', country: 'Country/Area',
    cols: ['GEM Plant ID', 'Plant Name (English)', 'Other Plant Names (English)', 'Owner (English)', 'Parent (English)', 'Municipality',
      'Subnational Unit', 'Country/Area', 'Coordinates', 'Coordinates | Accuracy', 'GEM Wiki Page', 'Operating Status', 'Start Date | Year',
      'Plant Type', 'Primary Products', 'Secondary Products', 'Feedstock'],
  },
  ironOre: {
    csv: 'giomt-india.csv', file: /^Global Iron Ore Mines Tracker.*\.xlsx$/i, sheet: 'Main Data', country: 'Country/area',
    cols: ['GEM asset ID', 'Asset name (English)', 'Asset name (other language)', 'GEM wiki page', 'Coordinates', 'Coordinate accuracy',
      'Municipality', 'Subnational unit', 'Country/area', 'Production 2025 (ttpa)', 'Production 2024 (ttpa)', 'Production 2023 (ttpa)',
      'Production 2022 (ttpa)', 'Design capacity (ttpa)', 'Total reserves (proven and probable, thousand metric tonnes)',
      'Total resource (inferred, indicated and measured, thousand metric tonnes)', 'Operating status', 'Start date', 'Owner (English)', 'Parent (English)'],
  },
  gctCaps: {
    csv: 'gct-india-capacities.csv', file: /^Plant-level-data-Global-Chemicals-Tracker.*\.xlsx$/i, sheet: 'Chemical Capacities', country: null,
    cols: ['GEM Plant ID', 'Product Group', 'Product', 'Capacity Status', 'Capacity (ttpa)', 'Planned Start Date | Year'],
  },
};

// ---------- reading the xlsx (a zip of XML files) with Node's own tools ----------

function unzip(buf) {
  // Find the end-of-central-directory record, then each file's entry.
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('not a zip file');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    files.set(name, () => {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + size);
      return (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&');
const texts = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unxml(m[1])).join('');

function colIndex(ref) {
  let n = 0;
  for (const ch of ref.match(/^[A-Z]+/)[0]) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

/** Sheet name → rows (arrays of strings). */
function readXlsx(file) {
  const zip = unzip(readFileSync(file));
  const shared = [...zip.get('xl/sharedStrings.xml')().matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  const wb = zip.get('xl/workbook.xml')();
  const rels = zip.get('xl/_rels/workbook.xml.rels')();
  const sheets = new Map();
  for (const [, name, rid] of wb.matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)) {
    const target = rels.match(new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`))?.[1]
      ?? rels.match(new RegExp(`Target="([^"]+)"[^>]*Id="${rid}"`))?.[1];
    const path = `xl/${target.replace(/^\/?xl\//, '')}`;
    const rows = [];
    for (const [, row] of zip.get(path)().matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const vals = [];
      for (const [, attrs, body] of row.matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attrs.match(/r="([A-Z]+)\d+"/)[1];
        const type = attrs.match(/t="(\w+)"/)?.[1];
        const v = body?.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        let val = '';
        if (type === 'inlineStr') val = texts(body ?? '');
        else if (v == null) continue;
        else if (type === 's') val = shared[+v];
        else val = unxml(v);
        vals[colIndex(ref)] = val;
      }
      rows.push(Array.from(vals, (x) => x ?? ''));
    }
    sheets.set(name.trim(), rows);
  }
  return sheets;
}

// ---------- CSV ----------

const csvCell = (s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// ---------- 1. India rows: from the xlsx files if present, else the CSVs made earlier ----------

const dl = existsSync(DL_DIR) ? readdirSync(DL_DIR) : [];
const books = new Map();
/** Rows of one sheet as objects keyed by our column names (India rows only). */
function table(spec) {
  const file = dl.find((f) => spec.file.test(f));
  let rows;
  if (file) {
    if (!books.has(file)) {
      console.log(`Reading ${file}`);
      books.set(file, readXlsx(new URL(file, DL_DIR)));
    }
    const [head, ...body] = books.get(file).get(spec.sheet) ?? [];
    if (!head) throw new Error(`sheet missing: ${spec.sheet} in ${file}`);
    const idx = spec.cols.map((c) => {
      const i = head.indexOf(c);
      if (i < 0) throw new Error(`column missing: ${c} in ${spec.sheet}`);
      return i;
    });
    rows = body.map((r) => idx.map((i) => (r[i] ?? '').trim()));
    if (spec.country) {
      const ci = spec.cols.indexOf(spec.country);
      rows = rows.filter((r) => r[ci] === 'India');
    }
    return rows;
  }
  const csv = new URL(spec.csv, GEM_DIR);
  if (!existsSync(csv)) throw new Error(`neither the GEM download nor map-source/gem/${spec.csv} is here`);
  console.log(`GEM download not found: using map-source/gem/${spec.csv}`);
  const [head, ...body] = parseCsv(readFileSync(csv, 'utf8'));
  return body.filter((r) => r.length > 1).map((r) => spec.cols.map((c) => r[head.indexOf(c)] ?? ''));
}
const asObjects = (spec, rows) => rows.map((r) => Object.fromEntries(spec.cols.map((c, i) => [c, r[i] ?? ''])));
function writeCsv(spec, rows) {
  writeFileSync(new URL(spec.csv, GEM_DIR), [spec.cols, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n');
}

const raw = {};
for (const [key, spec] of Object.entries(FILES)) raw[key] = table(spec);
// Chemical capacities have no country column: keep the rows of India's plants.
const chemIds = new Set(raw.gctPlants.map((r) => r[0]));
raw.gctCaps = raw.gctCaps.filter((r) => chemIds.has(r[0]));
if (dl.length) {
  for (const [key, spec] of Object.entries(FILES)) {
    writeCsv(spec, raw[key]);
    console.log(`Wrote map-source/gem/${spec.csv} (${raw[key].length} India rows)`);
  }
}
const T = Object.fromEntries(Object.entries(FILES).map(([k, spec]) => [k, asObjects(spec, raw[k])]));

// ---------- 2. state each plant is in ----------

const topo = JSON.parse(readFileSync(STATES, 'utf8'));
const shapes = feature(topo, topo.objects.states).features.map((f) => ({ code: f.properties.code, f, b: geoBounds(f) }));
function stateIn(lon, lat) {
  for (const s of shapes) {
    const [[w, so], [e, n]] = s.b;
    if (lon < w || lon > e || lat < so || lat > n) continue;
    if (geoContains(s.f, [lon, lat])) return s.code;
  }
  return null;
}
/** GEM's state names → our codes, from src/data/states.ts (for coastal plants just outside our outlines). */
const STATE_CODES = new Map(
  [...readFileSync(new URL('../src/data/states.ts', import.meta.url), 'utf8').matchAll(/code: '([A-Z]{2})', name: \{ en: '([^']+)'/g)]
    .map(([, code, en]) => [en.toLowerCase().replace(/&/g, 'and'), code]),
);
const codeOf = (name) => STATE_CODES.get(name.toLowerCase().replace(/&/g, 'and'));

// ---------- 3. helpers ----------

/** GEM leaves many fields as "unknown", "N/A" or blank: those are dropped. */
const val = (s) => (s && !/^(unknown|n\/a|not found|none|-|nan)$/i.test(s.trim()) ? s.trim() : undefined);
const num = (s) => {
  const v = val(s);
  return v != null && !Number.isNaN(+v) ? +v : undefined;
};
/** A year from "2003", "2003.0", "2003-05" or an Excel day number (37742 = 2003). */
function yearOf(s) {
  const v = val(s);
  if (!v) return undefined;
  if (/^\d{4}(\.0+)?$/.test(v) || /^\d{4}-\d{2}/.test(v)) return Number(v.slice(0, 4));
  if (/^\d{5}(\.\d+)?$/.test(v)) return new Date(Date.UTC(1899, 11, 30) + Number(v) * 864e5).getUTCFullYear();
  return undefined;
}
const r2 = (n) => Math.round(n * 100) / 100;
const fix4 = (n) => Math.round(n * 1e4) / 1e4;
function coords(s) {
  const m = (s ?? '').match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  return m ? [fix4(+m[2]), fix4(+m[1])] : null; // [lon, lat]
}
/** "Birla Corporation Ltd [100.0%]" → "Birla Corporation Ltd"; shares are kept when there are several owners. */
const owner = (s) => {
  const v = val(s);
  if (!v) return undefined;
  const parts = v.split(/;\s*/);
  return parts.length === 1 ? parts[0].replace(/\s*\[100(\.0+)?%\]$/, '') : parts.join('; ');
};

const plants = [];
const skipped = [];
const left = { steel: {}, cement: {}, chem: {} };
const countLeft = (sector, why) => (left[sector][why] = (left[sector][why] ?? 0) + 1);
function base(sector, id, name, other, own, parent, place, stateName, coord, acc, wiki) {
  const ll = coords(coord);
  if (!ll) {
    skipped.push(`${sector}: ${name} (no coordinates)`);
    return null;
  }
  const [lon, lat] = ll;
  const p = { id, sector, name, lat, lon };
  if (val(other)) p.otherNames = val(other);
  if (owner(own)) p.owner = owner(own);
  if (owner(parent) && owner(parent) !== p.owner) p.parent = owner(parent);
  if (val(place)) p.place = val(place);
  if (val(stateName)) p.stateName = val(stateName);
  p.st = stateIn(lon, lat) ?? (val(stateName) ? codeOf(val(stateName)) : undefined);
  if (val(acc)) p.accuracy = val(acc);
  if (val(wiki)) p.wiki = val(wiki);
  return p;
}

// ---------- 4. steel (GIST): status is kept per capacity row; the plant shows its most advanced one ----------

const STEEL_STATUS = { operating: 'operating', 'operating pre-retirement': 'operating', construction: 'construction', announced: 'announced' };
const capsByPlant = new Map();
for (const c of T.gistCaps) capsByPlant.set(c['GEM plant ID'], [...(capsByPlant.get(c['GEM plant ID']) ?? []), c]);
for (const r of T.gistPlants) {
  const caps = capsByPlant.get(r['GEM plant ID']) ?? [];
  const sum = { operating: 0, construction: 0, announced: 0 };
  const iron = { operating: 0, construction: 0, announced: 0 };
  const units = [];
  for (const c of caps) {
    const s = STEEL_STATUS[c.Status];
    if (!s) continue;
    const steel = num(c['Nominal crude steel capacity (ttpa)']);
    const ir = num(c['Nominal iron capacity (ttpa)']);
    if (steel) sum[s] += steel;
    if (ir) iron[s] += ir;
    units.push({ status: s, gemStatus: c.Status !== s ? c.Status : undefined, equipment: val(c['Main production equipment']), steelMt: steel ? r2(steel / 1000) : undefined, ironMt: ir ? r2(ir / 1000) : undefined, started: yearOf(c['Start date']) });
  }
  const status = ['operating', 'construction', 'announced'].find((s) => units.some((u) => u.status === s));
  if (!status) {
    countLeft('steel', caps.map((c) => c.Status).join('/') || 'no capacity rows');
    continue;
  }
  const p = base('steel', r['GEM plant ID'], r['Plant name (English)'], r['Other plant names (English)'], r.Owner, r['Parent (English)'],
    r.Municipality, r['Subnational unit'], r.Coordinates, r['Coordinate accuracy'], r['GEM wiki page']);
  if (!p) continue;
  p.status = status;
  const mt = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v > 0).map(([k, v]) => [k, r2(v / 1000)]));
  p.steelMt = mt(sum);
  p.ironMt = mt(iron);
  p.equipment = val(r['Main production equipment']);
  p.started = yearOf(r['Start date']);
  p.products = val(r['Steel products']) ?? val(r['Category steel product']);
  p.workforce = num(r['Workforce size']);
  p.powerSource = val(r['Power source']);
  p.oreSource = val(r['Iron ore source']);
  p.coalSource = val(r['Met coal source']);
  if (val(r['SOE status']) && !/^(no|n\/a)$/i.test(r['SOE status'])) p.soe = val(r['SOE status']);
  p.units = units.sort((a, b) => ['operating', 'construction', 'announced'].indexOf(a.status) - ['operating', 'construction', 'announced'].indexOf(b.status));
  // Size on the map: operating steel capacity, else what is being built or planned.
  p.size = r2((sum.operating || sum.construction || sum.announced || iron.operating || iron.construction || iron.announced) / 1000);
  plants.push(p);
}

// ---------- 5. cement (GCCT) ----------

const CEMENT_STATUS = { operating: 'operating', construction: 'construction', announced: 'announced' };
for (const r of T.gcct) {
  const status = CEMENT_STATUS[r['Operating status']];
  if (!status) {
    countLeft('cement', r['Operating status']);
    continue;
  }
  const p = base('cement', r['GEM plant ID'], r['Plant name (English)'], r['Other plant names (English)'], r['Owner (English)'], r.Parent,
    r.Municipality, r['Subnational unit'], r.Coordinates, r['Coordinate accuracy'], r['GEM wiki page']);
  if (!p) continue;
  p.status = status;
  p.plantType = val(r['Plant type']);
  p.cementMt = num(r['Cement capacity (million metric tonnes per annum)']);
  p.clinkerMt = num(r['Clinker capacity (million metric tonnes per annum)']);
  p.productionMt = num(r['2024-2025 Cement production (million metric tonnes)']);
  p.cementType = val(r['Majority cement type']);
  p.kilns = num(r['Number of existing kilns']);
  p.kilnsDeveloping = num(r['Number of developing kilns']);
  p.started = yearOf(r['Start date']);
  p.size = p.cementMt ?? p.clinkerMt ?? 0;
  plants.push(p);
}

// ---------- 6. chemicals (GCT) ----------

const CHEM_STATUS = { operating: 'operating', construction: 'construction', announced: 'announced' };
const CHEM_CAP_STATUS = { operating: 'operating', construction: 'construction', developing: 'announced', announced: 'announced' };
const chemCaps = new Map();
for (const c of T.gctCaps) chemCaps.set(c['GEM Plant ID'], [...(chemCaps.get(c['GEM Plant ID']) ?? []), c]);
for (const r of T.gctPlants) {
  const status = CHEM_STATUS[r['Operating Status']];
  if (!status) {
    countLeft('chem', r['Operating Status']);
    continue;
  }
  const p = base('chem', r['GEM Plant ID'], r['Plant Name (English)'], r['Other Plant Names (English)'], r['Owner (English)'], r['Parent (English)'],
    r.Municipality, r['Subnational Unit'], r.Coordinates, r['Coordinates | Accuracy'], r['GEM Wiki Page']);
  if (!p) continue;
  p.status = status;
  p.plantType = val(r['Plant Type']);
  p.chemProducts = val(r['Primary Products']);
  p.secondary = val(r['Secondary Products']);
  p.feedstock = val(r.Feedstock);
  p.started = yearOf(r['Start Date | Year']);
  p.capacities = (chemCaps.get(r['GEM Plant ID']) ?? [])
    .filter((c) => CHEM_CAP_STATUS[c['Capacity Status']])
    .map((c) => ({ product: c.Product, status: CHEM_CAP_STATUS[c['Capacity Status']], gemStatus: c['Capacity Status'] !== CHEM_CAP_STATUS[c['Capacity Status']] ? c['Capacity Status'] : undefined, kt: num(c['Capacity (ttpa)']), planned: yearOf(c['Planned Start Date | Year']) }));
  // Size on the map: total tonnes of the plant's products (thousand tonnes → million).
  const tot = (s) => p.capacities.filter((c) => c.status === s).reduce((a, c) => a + (c.kt ?? 0), 0);
  p.size = r2((tot('operating') || tot('construction') || tot('announced')) / 1000);
  plants.push(p);
}

// ---------- 7. power plants within 3 km (from the Power plants layer's file, also GEM CC BY 4.0) ----------

const NEAR_KM = 3;
if (existsSync(POWER)) {
  const pp = JSON.parse(readFileSync(POWER, 'utf8')).plants ?? [];
  const km = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lon - b.lon) * 111.2 * Math.cos((a.lat * Math.PI) / 180));
  let linked = 0;
  // Only plants GEM places exactly: an approximate point can be kilometres off.
  for (const p of plants.filter((x) => x.accuracy === 'exact')) {
    const near = pp
      .filter((q) => Number.isFinite(q.lat) && Math.abs(q.lat - p.lat) < 0.05 && km(p, q) <= NEAR_KM)
      .map((q) => ({ name: q.name, fuel: q.fuel, mw: q.mw, status: q.status, km: Math.round(km(p, q) * 10) / 10 }))
      .sort((a, b) => a.km - b.km)
      .slice(0, 4);
    if (near.length) {
      p.nearPower = near;
      linked++;
    }
  }
  console.log(`Power plants within ${NEAR_KM} km: ${linked} plants have one or more`);
} else {
  console.log('public/data/powerplants.json not found: no nearby power plants');
}

// ---------- 7b. iron ore mines (Iron ore mines layer: public/data/iron-ore.json) ----------
// Shown: operating and proposed (owner's choice, 29 Dec 2026); mothballed, retired, shelved and cancelled left out.
// Steel plants name their mines with GEM asset IDs, "Tata Steel Noamundi Mine (P100000128489)": those IDs
// link plants and mines exactly (no guessing by name).

const mines = [];
const oreLeft = {};
const mineById = new Map();
for (const r of T.ironOre) {
  const status = val(r['Operating status'])?.toLowerCase();
  if (status !== 'operating' && status !== 'proposed') {
    oreLeft[status ?? 'unknown'] = (oreLeft[status ?? 'unknown'] ?? 0) + 1;
    continue;
  }
  const c = coords(r['Coordinates']);
  if (!c) { skipped.push(`mine ${r['Asset name (English)']}: no coordinates`); continue; }
  const [lon, lat] = c;
  const kt = (k) => num(r[k]);
  const years = [2025, 2024, 2023, 2022].map((y) => [y, kt(`Production ${y} (ttpa)`)]).filter(([, v]) => v != null && v > 0);
  const capMt = kt('Design capacity (ttpa)') != null ? r2(kt('Design capacity (ttpa)') / 1000) : undefined;
  const gemState = val(r['Subnational unit']);
  const m = {
    name: r['Asset name (English)'],
    otherNames: val(r['Asset name (other language)']),
    owner: owner(r['Owner (English)']),
    parent: owner(r['Parent (English)']),
    place: val(r['Municipality']),
    st: undefined,
    stateName: gemState,
    lat, lon,
    accuracy: val(r['Coordinate accuracy'])?.toLowerCase(),
    wiki: val(r['GEM wiki page'])?.replace(/^https:\/\/www\.gem\.wiki\//, ''),
    status,
    started: yearOf(r['Start date']),
    /** Latest yearly output GEM has: [year, million tonnes]. */
    output: years.length ? [years[0][0], r2(years[0][1] / 1000)] : undefined,
    capMt,
    reservesMt: kt('Total reserves (proven and probable, thousand metric tonnes)') ? Math.round(kt('Total reserves (proven and probable, thousand metric tonnes)') / 1000) : undefined,
    resourcesMt: kt('Total resource (inferred, indicated and measured, thousand metric tonnes)') ? Math.round(kt('Total resource (inferred, indicated and measured, thousand metric tonnes)') / 1000) : undefined,
  };
  // State: from the point; if GEM names another state, GEM's point is wrong somewhere: keep GEM's state,
  // mark the mine offMap (listed on its state page, not drawn at a place we know is wrong).
  const atPoint = stateIn(lon, lat);
  const named = gemState ? codeOf(gemState) : undefined;
  m.st = named ?? atPoint ?? undefined;
  // Within about 10 km of the named state counts as a border difference between outlines, not an error.
  const nearNamed = () => [[0.09, 0], [-0.09, 0], [0, 0.09], [0, -0.09], [0.065, 0.065], [-0.065, 0.065], [0.065, -0.065], [-0.065, -0.065]]
    .some(([dx, dy]) => stateIn(lon + dx, lat + dy) === named);
  if (atPoint && named && atPoint !== named && !nearNamed()) {
    m.offMap = true;
    console.log(`  ${m.name}: GEM's point is in ${atPoint} but GEM names ${gemState}: listed in ${named}, not drawn on the map`);
  }
  /** Million tonnes a year used for the marker size: design capacity, else the latest output. */
  m.size = capMt ?? (years.length ? r2(years[0][1] / 1000) : 0);
  mines.push(m);
  mineById.set(r['GEM asset ID'], m);
}
// Links: the mines each steel plant names, and the steel plants each mine supplies.
let oreLinks = 0;
for (const p of plants.filter((x) => x.sector === 'steel' && x.oreSource)) {
  const named = [...p.oreSource.matchAll(/\((P\d{6,})\)/g)].map((x) => mineById.get(x[1])).filter(Boolean);
  if (!named.length) continue;
  p.oreMines = named.map((m) => m.name);
  for (const m of named) (m.feeds ??= []).push(p.name);
  oreLinks += named.length;
}
console.log(`Iron ore: ${mines.length} mines shown (${mines.filter((m) => m.status === 'operating').length} working, ${mines.filter((m) => m.status === 'proposed').length} proposed); left out ${JSON.stringify(oreLeft)}; ${oreLinks} plant-mine links`);

// ---------- 8. smaller file: GEM.wiki links without their common start, no repeated state name ----------

for (const p of plants) {
  if (p.wiki?.startsWith('https://www.gem.wiki/')) p.wiki = p.wiki.slice('https://www.gem.wiki/'.length);
  if (p.st) delete p.stateName;
  delete p.id;
}

// ---------- 9. write ----------

for (const p of plants) for (const k of Object.keys(p)) if (p[k] === undefined || (typeof p[k] === 'object' && p[k] && !Array.isArray(p[k]) && !Object.keys(p[k]).length)) delete p[k];
for (const p of plants) for (const u of [...(p.units ?? []), ...(p.capacities ?? [])]) for (const k of Object.keys(u)) if (u[k] === undefined) delete u[k];
plants.sort((a, b) => b.size - a.size);

const out = {
  _note: 'Made by web/scripts/prepare-industry.mjs from GEM GIST, GCCT and GCT (CC BY 4.0). Fixed plant locations, not live output. sector: steel | cement | chem. status: the plant\'s most advanced status (steel: from its capacity rows; GEM "operating pre-retirement" counts as operating; chemicals "developing" capacity counts as announced). Shown: operating, construction, announced. steelMt/ironMt: million tonnes a year by status; cementMt/clinkerMt/productionMt: million tonnes; capacities[].kt: thousand tonnes a year. size: million tonnes a year used for the marker size. st: our state code from the position (stateName = GEM\'s state, kept only when st is missing). accuracy: exact | approximate as GEM gives it. wiki: page name on https://www.gem.wiki/. powerSource/oreSource/coalSource: GEM\'s own words (steel). nearPower: power plants within 3 km in powerplants.json (km = distance), worked out by India Monitor. oreMines: iron ore mines (iron-ore.json) the steel plant names, by GEM asset ID.',
  sources: { steel: SOURCES.steel, cement: SOURCES.cement, chem: SOURCES.chem },
  generatedAt: new Date().toISOString(),
  plants,
};
writeFileSync(OUT, JSON.stringify(out) + '\n');
const by = (s) => plants.filter((p) => p.sector === s);
for (const s of ['steel', 'cement', 'chem']) {
  const ps = by(s);
  const st = Object.fromEntries(['operating', 'construction', 'announced'].map((x) => [x, ps.filter((p) => p.status === x).length]));
  console.log(`${s}: ${ps.length} shown ${JSON.stringify(st)}; left out ${JSON.stringify(left[s])}; approximate ${ps.filter((p) => p.accuracy === 'approximate').length}; no state ${ps.filter((p) => !p.st).map((p) => p.name).join(', ') || 0}`);
}
for (const m of mines) {
  if (m.st) delete m.stateName;
  for (const k of Object.keys(m)) if (m[k] === undefined) delete m[k];
}
mines.sort((a, b) => b.size - a.size || (b.output?.[1] ?? 0) - (a.output?.[1] ?? 0));
writeFileSync(ORE_OUT, JSON.stringify({
  _note: 'Made by web/scripts/prepare-industry.mjs from GEM\'s Global Iron Ore Mines Tracker (CC BY 4.0). Fixed mine locations with GEM\'s figures, not live output. status: operating | proposed (GEM: proposed = any stage of development). output: [year, million tonnes] = latest yearly production GEM lists. capMt: design capacity, million tonnes a year. reservesMt / resourcesMt: million tonnes. size: million tonnes a year for the marker size (capacity, else output). st: our state code (GEM\'s state; position used only when GEM names none). offMap: GEM\'s point lies in another state than GEM names, so it is not drawn. feeds: steel plants that name this mine in GEM\'s Global Iron and Steel Tracker. wiki: page name on https://www.gem.wiki/.',
  source: SOURCES.ore,
  generatedAt: new Date().toISOString(),
  mines,
}) + '\n');
console.log(`Wrote public/data/iron-ore.json (${mines.length} mines, ${Math.round(readFileSync(ORE_OUT).length / 1024)} KB)`);
if (skipped.length) console.log(`Skipped: ${skipped.join('; ')}`);
console.log(`Wrote public/data/industry.json (${plants.length} plants, ${Math.round(readFileSync(OUT).length / 1024)} KB)`);
