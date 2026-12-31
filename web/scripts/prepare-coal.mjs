// Makes the list of India's coal mines and coal terminals for the "Coal mines & terminals" map layer.
//   in:  map-source/gem/coal/Global Coal Mine Tracker, *.xlsx            (GEM download; not in git)
//        map-source/gem/coal/Global-Coal-Terminals-Tracker-*.xlsx        (GEM download; not in git)
//        or, when those are missing, the India extracts below (made from them by this script)
//   out: map-source/gem/gcmt-india.csv    India rows of GEM's "Non-closed mines" sheet, kept columns, values unchanged
//        map-source/gem/gctt-india.csv    India rows of GEM's "Terminals" sheet, kept columns, values unchanged
//        public/data/coal.json            { _note, source, terminalSource, generatedAt, mines: [...], terminals: [...] }
// Run with:  npm run coal
//
// Sources: Global Energy Monitor, Global Coal Mine Tracker (GCMT), August 2026
// release, and Global Coal Terminals Tracker (GCTT), December 2024 release; both
// CC BY 4.0 (each file's own README/About sheet). Nothing is made up: names,
// owners, status, capacity, production, years and positions are kept as GEM gives them.
//
// Shown (same rule as the pipelines layer, owner's choice 28 Dec 2026): operating,
// under construction and proposed. GEM's mine tracker has no "construction" status:
// its "Proposed" includes mines being built (Status Detail says which).

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { feature } from 'topojson-client';
import { geoBounds, geoContains } from 'd3-geo';

const GEM_DIR = new URL('../map-source/gem/', import.meta.url);
const DL_DIR = new URL('coal/', GEM_DIR);
const MINE_CSV = new URL('gcmt-india.csv', GEM_DIR);
const TERM_CSV = new URL('gctt-india.csv', GEM_DIR);
const OUT = new URL('../public/data/coal.json', import.meta.url);
const STATES = new URL('../public/data/india-states.topo.json', import.meta.url);

const SOURCE = {
  name: 'Global Energy Monitor',
  dataset: 'Global Coal Mine Tracker',
  release: 'August 2026',
  citation: 'Global Energy Monitor, Global Coal Mine Tracker, August 2026 release',
  url: 'https://globalenergymonitor.org/projects/global-coal-mine-tracker/',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
};
const TERM_SOURCE = {
  name: 'Global Energy Monitor',
  dataset: 'Global Coal Terminals Tracker',
  release: 'December 2024',
  citation: 'Global Energy Monitor, Global Coal Terminals Tracker, December 2024 release',
  url: 'https://globalenergymonitor.org/projects/global-coal-terminals-tracker/',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
};

// Columns kept in the India extracts.
const MINE_COLS = [
  'GEM Mine ID', 'Country / Area', 'Mine Name', 'Mine Name AKAs', 'Complex Name', 'GEM Wiki Page (ENG)', 'Status', 'Status Detail',
  'Project Type', 'Owners', 'Parent Company', 'Capacity (Mtpa)', 'Production (Mtpa)', 'Year of Production', 'Mine Type',
  'Mining Method', 'Workforce Size', 'Coal Type', 'Coal Grade', 'Total Reserves (Proven and Probable, Mt)', 'Opening Year',
  'Coalfield', 'Location', 'Prefecture, District', 'State, Province', 'Latitude', 'Longitude', 'Location Accuracy',
  'Primary Consumer, Destination', 'Primary Consumer, Destination Name',
];
const TERM_COLS = [
  'GEM Terminal ID', 'GEM Unit/Phase ID', 'Coal Terminal Name', 'Coal Terminal Name (detail or other)', 'Parent Port Name',
  'Wiki URL', 'Status', 'Project Type', 'Owner', 'Capacity (Mt)', 'Product Type', 'Terminal Type', 'Start Year',
  'Retired Year', 'Location', 'State/Province', 'Country/Area', 'Latitude', 'Longitude', 'Location Accuracy', 'Coal Source',
];

// ---------- reading zip files (and the xlsx inside) with Node's own tools ----------

function unzip(buf) {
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

/** Rows (arrays of strings) of one sheet of an xlsx. */
function readSheet(file, sheetName) {
  const zip = unzip(readFileSync(file));
  const sharedXml = zip.get('xl/sharedStrings.xml');
  const shared = sharedXml ? [...sharedXml().matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1])) : [];
  const wb = zip.get('xl/workbook.xml')();
  const rels = zip.get('xl/_rels/workbook.xml.rels')();
  for (const [, name, rid] of wb.matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)) {
    if (unxml(name).trim() !== sheetName) continue;
    const target = rels.match(new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`))?.[1]
      ?? rels.match(new RegExp(`Target="([^"]+)"[^>]*Id="${rid}"`))?.[1];
    const rows = [];
    for (const [, row] of zip.get(`xl/${target.replace(/^\/?xl\//, '')}`)().matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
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
    return rows;
  }
  throw new Error(`sheet missing: ${sheetName}`);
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

const findDl = (re) => (existsSync(DL_DIR) ? readdirSync(DL_DIR).filter((f) => re.test(f)).sort().pop() : undefined);

/** India rows of one GEM sheet (kept columns), from the xlsx when present, else from the extract. */
function indiaRows(re, sheet, countryCol, cols, csv, label) {
  const file = findDl(re);
  let rows;
  if (file) {
    console.log(`Reading ${file}`);
    const [head, ...body] = readSheet(new URL(file, DL_DIR), sheet);
    const at = (r, c) => {
      const i = head.findIndex((h) => h.trim() === c);
      if (i < 0) throw new Error(`${label}: column missing: ${c}`);
      return r[i] ?? '';
    };
    rows = body.filter((r) => at(r, countryCol).trim() === 'India').map((r) => cols.map((c) => at(r, c)));
    writeFileSync(csv, [cols, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n');
    console.log(`Wrote map-source/gem/${csv.pathname.split('/').pop()} (${rows.length} India rows)`);
  } else {
    console.log(`GEM ${label} xlsx not found: using map-source/gem/${csv.pathname.split('/').pop()}`);
    rows = parseCsv(readFileSync(csv, 'utf8')).slice(1).filter((r) => r.length > 1);
  }
  return rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i] ?? ''])));
}

const mineRows = indiaRows(/^Global Coal Mine Tracker.*\.xlsx$/i, 'Non-closed mines', 'Country / Area', MINE_COLS, MINE_CSV, 'coal mine');
const termRows = indiaRows(/^Global-Coal-Terminals-Tracker-.*\.xlsx$/i, 'Terminals', 'Country/Area', TERM_COLS, TERM_CSV, 'coal terminal');

// ---------- helpers ----------

const blank = (s) => {
  const v = s != null ? String(s).trim() : '';
  return v && v !== '-' && v !== '*' ? v : undefined;
};
const num = (s) => (blank(s) && !Number.isNaN(+s) ? +s : undefined);
const year = (s) => (s && /^\d{4}(\.0+)?$/.test(String(s).trim()) ? Number(String(s).trim().slice(0, 4)) : undefined);
const r2 = (x) => (x == null ? undefined : Math.round(x * 100) / 100);
const r4 = (x) => Math.round(x * 1e4) / 1e4;
/** "Western Coalfields Ltd [100.0%]" → "Western Coalfields Ltd"; "A [49.0%]; B [51.0%]" → "A (49%), B (51%)". */
const owners = (s) => blank(s)?.split(/;\s*/).map((o) => o.replace(/\s*\[100(\.0*)?%\]/, '').replace(/\s*\[([\d.]+)%\]/, (_, p) => ` (${+p}%)`)).join(', ');

// ---------- states ----------

const topo = JSON.parse(readFileSync(STATES, 'utf8'));
const stateShapes = feature(topo, topo.objects.states).features.map((f) => ({ code: f.properties.code, f, b: geoBounds(f) }));
function stateIn(lon, lat) {
  for (const s of stateShapes) {
    const [[w, so], [e, n]] = s.b;
    if (lon < w || lon > e || lat < so || lat > n) continue;
    if (geoContains(s.f, [lon, lat])) return s.code;
  }
  return null;
}
/** GEM's state names → our codes (GEM writes "Chattisgarh" once). */
const STATE_CODES = {
  jharkhand: 'JH', 'madhya pradesh': 'MP', chhattisgarh: 'CG', chattisgarh: 'CG', 'west bengal': 'WB', maharashtra: 'MH',
  odisha: 'OD', telangana: 'TS', gujarat: 'GJ', rajasthan: 'RJ', 'uttar pradesh': 'UP', 'tamil nadu': 'TN', assam: 'AS',
  meghalaya: 'ML', 'arunachal pradesh': 'AR', nagaland: 'NL', bihar: 'BR', kerala: 'KL', karnataka: 'KA', goa: 'GA',
  'andhra pradesh': 'AP', puducherry: 'PY',
};
const stCode = (name, lon, lat) => STATE_CODES[blank(name)?.toLowerCase() ?? ''] ?? stateIn(lon, lat) ?? undefined;

// ---------- 1. mines ----------

const MINE_SHOWN = ['operating', 'proposed'];
const mines = [];
const noPlaceMines = [];
const leftOut = {};
for (const v of mineRows) {
  const status = blank(v.Status)?.toLowerCase();
  if (!MINE_SHOWN.includes(status)) { leftOut[status] = (leftOut[status] ?? 0) + 1; continue; }
  const lat = num(v.Latitude);
  const lon = num(v.Longitude);
  if (lat == null || lon == null) { noPlaceMines.push(v['Mine Name']); continue; }
  const type = blank(v['Mine Type'])?.toLowerCase();
  const owner = owners(v.Owners);
  const parent = owners(v['Parent Company']);
  mines.push({
    id: v['GEM Mine ID'],
    name: blank(v['Mine Name']),
    aka: blank(v['Mine Name AKAs']),
    status,
    /** GEM's status detail for proposed mines: Announced, Pre-Permit, Permitted, Construction, Test Operation. */
    detail: blank(v['Status Detail']),
    /** New, Expansion or Extension (GEM's project type, for proposed mines). */
    project: blank(v['Project Type']),
    owner,
    parent: parent !== owner ? parent : undefined,
    /** Million tonnes a year: the most the mine may produce, and what it did produce in `year`. */
    capacity: r2(num(v['Capacity (Mtpa)'])),
    production: r2(num(v['Production (Mtpa)'])),
    year: year(v['Year of Production']),
    /** surface, underground or both */
    type: type === 'surface' ? 'surface' : type === 'underground' ? 'underground' : type ? 'both' : undefined,
    method: blank(v['Mining Method']),
    coal: blank(v['Coal Type']),
    grade: blank(v['Coal Grade']),
    workforce: num(v['Workforce Size']) != null ? Math.round(num(v['Workforce Size'])) : undefined,
    reserves: r2(num(v['Total Reserves (Proven and Probable, Mt)'])),
    opened: year(v['Opening Year']),
    coalfield: blank(v.Coalfield),
    district: blank(v['Prefecture, District']),
    state: blank(v['State, Province']),
    st: stCode(v['State, Province'], lon, lat),
    lat: r4(lat),
    lon: r4(lon),
    /** "exact" or "approximate", as GEM marks it. */
    accuracy: blank(v['Location Accuracy'])?.toLowerCase(),
    /** Main buyer, e.g. a power station. */
    buyer: blank(v['Primary Consumer, Destination Name']),
    wiki: blank(v['GEM Wiki Page (ENG)']),
  });
}
// Biggest first (production, else capacity): the map places mines in this order.
const size = (m) => m.production ?? m.capacity ?? 0;
mines.sort((a, b) => MINE_SHOWN.indexOf(a.status) - MINE_SHOWN.indexOf(b.status) || size(b) - size(a) || a.name.localeCompare(b.name));
// ---------- 1b. coalfields: mines grouped for the all-India view (one badge per coalfield) ----------
// GEM spells some coalfields in more than one way ("Mand Raigarh" / "Mand-Raigarh", "Johila" / "Johilla"):
// names are compared without spaces, dashes and words like "Valley", and a few known variants are joined.
// A mine without a coalfield joins the nearest coalfield within 25 km. Only coalfields of 3 or more mines get a badge.

const FIELD_ALIAS = {
  aurangar: 'auranga', bisharampur: 'bisrampur', godavarai: 'godavari', jhilimli: 'jhilimili', johila: 'johilla',
  ranigan: 'raniganj', ranjganj: 'raniganj', sendurgar: 'sendurgarh', westbakaro: 'westbokaro', penchakanhan: 'penchkanhan',
  chupperbitarajmahal: 'rajmahal', umrernandbander: 'umrer', dhanbad: 'jharia', jamadoba: 'jharia', ib: 'ibvalley',
};
const fieldKey = (name) => {
  if (!name) return null;
  const k = name.toLowerCase().replace(/\(.*?\)/g, '').replace(/\b(basin|valley|areas?)\b/g, '').replace(/[^a-z]/g, '');
  return FIELD_ALIAS[k] ?? k;
};
const kmBetween = (la1, lo1, la2, lo2) => {
  const r = Math.PI / 180;
  return 6371 * Math.hypot((lo2 - lo1) * r * Math.cos(((la1 + la2) / 2) * r), (la2 - la1) * r);
};
const groups = new Map();
mines.forEach((m, i) => {
  const k = fieldKey(m.coalfield);
  if (!k) return;
  if (!groups.has(k)) groups.set(k, { names: {}, members: [] });
  const g = groups.get(k);
  g.names[m.coalfield] = (g.names[m.coalfield] ?? 0) + 1;
  g.members.push(i);
});
const centre = (idx) => [idx.reduce((s, i) => s + mines[i].lat, 0) / idx.length, idx.reduce((s, i) => s + mines[i].lon, 0) / idx.length];
for (const g of groups.values()) g.c = centre(g.members);
mines.forEach((m, i) => {
  if (fieldKey(m.coalfield)) return;
  let best = null;
  let bestKm = 25;
  for (const g of groups.values()) {
    const km = kmBetween(m.lat, m.lon, g.c[0], g.c[1]);
    if (km < bestKm) { bestKm = km; best = g; }
  }
  if (best) best.members.push(i);
});
const fields = [];
for (const g of groups.values()) {
  if (g.members.length < 3) continue;
  // The spelling used for most of its mines, without a trailing "Valley" GEM adds only sometimes.
  const name = Object.entries(g.names).sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0].replace(/\s*\(.*?\)\s*/g, '').trim();
  const [lat, lon] = centre(g.members);
  const sts = [...new Set(g.members.map((i) => mines[i].st).filter(Boolean))];
  const f = fields.length;
  for (const i of g.members) mines[i].f = f;
  fields.push({ name, lat: r4(lat), lon: r4(lon), st: sts });
}

// ---------- 1c. main buyer: the power plant on the power plants layer, where GEM names one we can find ----------
// powerplants.json is made by `npm run powerplants`. A name matches when it is the same without words like
// "Super Thermal Power Station" (coal often goes by rail to plants far away, so any distance), or when one name
// starts with the other and the plant is within 300 km of the mine.

const PLANTS_FILE = new URL('../public/data/powerplants.json', import.meta.url);
const INDUSTRY_FILE = new URL('../public/data/industry.json', import.meta.url);
/** GEM buyer names that are spelt differently on our layers (checked by hand, 30 Dec 2026). */
const BUYER_ALIAS = {
  'Darlipalli Super Thermal Power Station': { layer: 'power', name: 'Darlipali power station' },
  'Tanda-II': { layer: 'power', name: 'Tanda power station' },
  'JSPL Chhattisgarh steel plant': { layer: 'industry', name: 'Jindal Steel Raigarh steel plant' },
  'Sunflag Iron and Steel plant': { layer: 'industry', name: 'Sunflag Iron and Steel plant' },
  'NMDC Nagarnar steel plant': { layer: 'industry', name: 'NMDC Nagarnar steel plant' },
};
const plantKey = (s) => s.toLowerCase().replace(/\(.*?\)/g, '')
  .replace(/super thermal|thermal|power station|power project|power plant|ultra mega|integrated|\bstation\b|\bstage\b.*$/g, ' ')
  .replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
let buyersFound = 0;
const buyersMissed = [];
if (existsSync(PLANTS_FILE)) {
  const plants = JSON.parse(readFileSync(PLANTS_FILE, 'utf8')).plants.filter((p) => p.fuel === 'coal');
  const industry = existsSync(INDUSTRY_FILE) ? JSON.parse(readFileSync(INDUSTRY_FILE, 'utf8')).plants : [];
  for (const m of mines) {
    if (!m.buyer) continue;
    const alias = BUYER_ALIAS[m.buyer];
    if (alias) {
      const hit = alias.layer === 'power' ? plants.find((x) => x.name === alias.name) : industry.find((x) => x.name === alias.name);
      if (!hit) throw new Error(`BUYER_ALIAS: "${alias.name}" is no longer on the ${alias.layer} layer`);
      buyersFound++;
      const km = Math.round(kmBetween(m.lat, m.lon, hit.lat, hit.lon));
      m.plant = alias.layer === 'power'
        ? { name: hit.name, mw: hit.mw, status: hit.status, lat: hit.lat, lon: hit.lon, km }
        : { name: hit.name, kind: hit.sector, status: hit.status, lat: hit.lat, lon: hit.lon, km };
      continue;
    }
    const b = plantKey(m.buyer);
    const near = (p) => kmBetween(m.lat, m.lon, p.lat, p.lon) < 300;
    const p = plants.find((x) => plantKey(x.name) === b)
      ?? (b.length >= 6 ? plants.find((x) => { const k = plantKey(x.name); return (k.startsWith(b) || b.startsWith(k)) && k.length >= 6 && near(x); }) : undefined);
    if (!p) { buyersMissed.push(m.buyer); continue; }
    buyersFound++;
    m.plant = { name: p.name, mw: p.mw, status: p.status, lat: p.lat, lon: p.lon, km: Math.round(kmBetween(m.lat, m.lon, p.lat, p.lon)) };
  }
} else {
  console.warn('  powerplants.json not found: main buyers are not linked to power plants (run `npm run powerplants` first)');
}

for (const m of mines) for (const k of Object.keys(m)) if (m[k] === undefined) delete m[k];

// ---------- 1d. official state production (Coal Controller's Organisation), for the state page panel ----------
// map-source/cco/state-production.json holds the figures typed in from the Coal Directory of India
// (the PDF itself is not in git). The states must add up to the all-India totals (to 0.01 MT, for rounding).

const CCO_FILE = new URL('../map-source/cco/state-production.json', import.meta.url);
let official;
if (existsSync(CCO_FILE)) {
  const c = JSON.parse(readFileSync(CCO_FILE, 'utf8'));
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  for (const [k, total] of [['coal', c.india.coal], ['coalPrev', c.india.coalPrev], ['coking', c.india.coking], ['lignite', c.india.lignite]]) {
    if (Math.abs(sum(c[k]) - total) > 0.01) throw new Error(`state-production.json: ${k} states add up to ${sum(c[k]).toFixed(3)}, not ${total}`);
  }
  // Ten years by state (coal and lignite): each year must add up too, and the last two years must match coal / coalPrev.
  for (const [k, totals] of [['history', c.india.history], ['ligniteHistory', c.india.ligniteHistory]]) {
    totals.forEach((total, y) => {
      const s = Object.values(c[k]).reduce((a, v) => a + (v[y] ?? 0), 0);
      if (Math.abs(s - total) > 0.01) throw new Error(`state-production.json: ${k} ${c.years[y]} adds up to ${s.toFixed(3)}, not ${total}`);
    });
  }
  for (const [st, v] of Object.entries(c.coal)) {
    if (c.history[st]?.at(-1) !== v || c.history[st]?.at(-2) !== c.coalPrev[st]) throw new Error(`state-production.json: history for ${st} does not end with coalPrev, coal`);
  }
  // Import countries add up to India's imports; royalty, DMF and pit-head stock by state add up to India's figures.
  const near = (x, y) => Math.abs(x - y) <= 0.02;
  if (!near(c.imports.countries.reduce((a, [, v]) => a + v, 0), c.imports.total)) throw new Error('state-production.json: import countries do not add up to imports.total');
  const roy = Object.entries(c.royalty).filter(([k]) => k !== 'unit');
  if (!near(roy.reduce((a, [, v]) => a + v[0], 0), c.india.royalty) || !near(roy.reduce((a, [, v]) => a + v[1], 0), c.india.dmf)) throw new Error('state-production.json: royalty or DMF by state does not add up');
  const stk = Object.values(c.stock);
  if (!near(stk.reduce((a, v) => a + v[1], 0), c.india.stock) || !near(stk.reduce((a, v) => a + v[0], 0), c.india.stockPrev)) throw new Error('state-production.json: pit-head stock by state does not add up');
  const { _match, ...companies } = c.companies;
  const cil = Object.values(companies).filter((x) => x.cil).reduce((a, x) => a + x.mt, 0);
  if (Math.abs(cil - c.india.cil) > 0.01) throw new Error(`state-production.json: Coal India companies add up to ${cil.toFixed(3)}, not ${c.india.cil}`);
  for (const name of Object.keys(companies)) if (!mines.some((m) => m.owner === name)) throw new Error(`state-production.json: no mine has owner "${name}"`);
  const { _note, ...rest } = c;
  official = { ...rest, companies };
} else {
  console.warn('  map-source/cco/state-production.json not found: no official state figures');
}

// ---------- 2. terminals: GEM lists parts (phases, expansions); group them by terminal ----------

const TERM_SHOWN = ['operating', 'construction', 'proposed'];
const byId = new Map();
for (const v of termRows) {
  const id = v['GEM Terminal ID'];
  if (!byId.has(id)) byId.set(id, []);
  byId.get(id).push(v);
}
const terminals = [];
for (const [id, all] of byId) {
  const parts = all.filter((u) => TERM_SHOWN.includes(u.Status.trim().toLowerCase()));
  if (!parts.length) continue;
  // The first part that is not an expansion names the terminal (else the first part).
  const first = parts.find((u) => !/expansion/i.test(u['Project Type'])) ?? parts[0];
  const lat = num(first.Latitude);
  const lon = num(first.Longitude);
  if (lat == null || lon == null) continue;
  const status = TERM_SHOWN.find((s) => parts.some((u) => u.Status.trim().toLowerCase() === s));
  const cap = (s) => r2(parts.filter((u) => u.Status.trim().toLowerCase() === s).reduce((t, u) => t + (num(u['Capacity (Mt)']) ?? 0), 0)) || undefined;
  const t = {
    id,
    name: blank(first['Coal Terminal Name']),
    port: blank(first['Parent Port Name']),
    status,
    owner: blank(first.Owner),
    /** "Coal" (coal only) or "All Cargo" (coal among other goods). */
    cargo: blank(first['Product Type']),
    /** "Imports" or "Exports" */
    trade: blank(first['Terminal Type']),
    /** Million tonnes a year, summed over the shown parts of each status. */
    capOperating: cap('operating'),
    capConstruction: cap('construction'),
    capProposed: cap('proposed'),
    place: blank(first.Location),
    state: blank(first['State/Province']),
    st: stCode(first['State/Province'], lon, lat),
    lat: r4(lat),
    lon: r4(lon),
    accuracy: blank(first['Location Accuracy'])?.toLowerCase(),
    /** Countries the coal comes from, where GEM names them. */
    from: blank(first['Coal Source']),
    parts: parts.map((u) => ({
      name: blank(u['Coal Terminal Name (detail or other)']),
      status: u.Status.trim().toLowerCase(),
      expansion: /expansion/i.test(u['Project Type']) || undefined,
      cap: r2(num(u['Capacity (Mt)'])),
      year: year(u['Start Year']),
    })),
    wiki: blank(first['Wiki URL']),
  };
  for (const p of t.parts) for (const k of Object.keys(p)) if (p[k] === undefined) delete p[k];
  for (const k of Object.keys(t)) if (t[k] === undefined) delete t[k];
  terminals.push(t);
}
terminals.sort((a, b) => TERM_SHOWN.indexOf(a.status) - TERM_SHOWN.indexOf(b.status) || (b.capOperating ?? 0) - (a.capOperating ?? 0) || a.name.localeCompare(b.name));

// ---------- 3. write ----------

const out = {
  _note: 'Made by web/scripts/prepare-coal.mjs from GEM GCMT (August 2026) and GCTT (December 2024), both CC BY 4.0. Fixed places with the latest yearly figures GEM gives, not live output. Mines: operating and proposed (GEM\'s "proposed" includes mines being built). Terminals: operating, construction, proposed. capacity/production in million tonnes a year.',
  source: SOURCE,
  terminalSource: TERM_SOURCE,
  generatedAt: new Date().toISOString(),
  mines,
  terminals,
  /** Coalfields of 3 or more mines (each mine's `f` is its coalfield's index here), for the all-India view. */
  fields,
  /** Official coal and lignite production by state (Coal Controller's Organisation), million tonnes. */
  official,
};
writeFileSync(OUT, JSON.stringify(out) + '\n');

const count = (list, s) => list.filter((x) => x.status === s).length;
console.log(`Wrote public/data/coal.json (${Math.round(JSON.stringify(out).length / 1024)} KB)`);
console.log(`  mines ${mines.length}: ${MINE_SHOWN.map((s) => `${s} ${count(mines, s)}`).join(', ')}; exact ${mines.filter((m) => m.accuracy === 'exact').length}`);
console.log(`  mines left out: ${Object.entries(leftOut).map(([s, n]) => `${s} ${n}`).join(', ')}`);
if (noPlaceMines.length) console.log(`  left out (no coordinates): ${noPlaceMines.join('; ')}`);
if (official) console.log(`  official state production ${official.year}: ${Object.keys(official.coal).length} coal states, ${Object.keys(official.lignite).length} lignite states`);
console.log(`  coalfields with a badge: ${fields.length}; mines in them ${mines.filter((m) => m.f != null).length}`);
console.log(`  main buyer linked to a power plant: ${buyersFound}; not found: ${buyersMissed.length}${buyersMissed.length ? ` (${[...new Set(buyersMissed)].join('; ')})` : ''}`);
console.log(`  terminals ${terminals.length}: ${TERM_SHOWN.map((s) => `${s} ${count(terminals, s)}`).join(', ')}`);
for (const m of mines) if (!m.st) console.log(`  no state code for mine: ${m.name}`);
for (const t of terminals) if (!t.st) console.log(`  no state code for terminal: ${t.name}`);
// Official coal imports by customs port (ten biggest, Coal Directory): each must match a terminal's port or name.
if (official?.imports) {
  for (const pt of official.imports.ports) {
    if (!terminals.some((t) => pt.match.includes(t.port) || pt.match.includes(t.name))) throw new Error(`state-production.json: import port "${pt.name}" matches no terminal`);
  }
}
const states = {};
for (const m of mines) states[m.st] = (states[m.st] ?? 0) + 1;
console.log(`  mines by state: ${Object.entries(states).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} ${n}`).join(', ')}`);
