// Makes the list of India's oil and gas fields for the "Oil & gas" map layer.
//   in:  map-source/gem/Global-Oil-and-Gas-Extraction-Tracker-*.xlsx   (GEM download, not in git; see map-source/gem/SOURCE.md)
//        or, when that file is missing, map-source/gem/goget-india.csv (India rows only, made from it by this script)
//        public/data/india-states.topo.json                            (to find the state each field is in or off)
//        public/data/gas-routes.json  (optional; the pipelines layer's file, to name the nearest pipeline)
//   out: map-source/gem/goget-india.csv   India rows of GEM's two "main data" sheets, values unchanged
//        map-source/gem/goget-india-volumes.csv  India rows of GEM's production and reserves sheets, values unchanged
//        public/data/oil-gas.json         { _note, source, generatedAt, sites: [...] }
// Run with:  npm run oilgas
//
// Source: Global Energy Monitor, Global Oil and Gas Extraction Tracker (GOGET),
// March 2026 release, CC BY 4.0. Nothing is made up: names, operators, status,
// years and positions are kept as GEM gives them. A row without coordinates is
// left out (listed when the script runs). Positions are rounded to 4 decimals
// (about 11 m), far finer than GEM's "middle of the field" points.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { feature } from 'topojson-client';
import { geoBounds, geoContains, geoDistance } from 'd3-geo';

const GEM_DIR = new URL('../map-source/gem/', import.meta.url);
const CSV = new URL('goget-india.csv', GEM_DIR);
const VOL_CSV = new URL('goget-india-volumes.csv', GEM_DIR);
const STATES = new URL('../public/data/india-states.topo.json', import.meta.url);
const OUT = new URL('../public/data/oil-gas.json', import.meta.url);
/** The pipelines layer's file (made by `npm run gas` from GEM's gas and oil infrastructure trackers). Optional. */
const PIPES = new URL('../public/data/gas-routes.json', import.meta.url);

const SOURCE = {
  name: 'Global Energy Monitor',
  dataset: 'Global Oil and Gas Extraction Tracker',
  release: 'March 2026',
  citation: 'Global Oil and Gas Extraction Tracker, Global Energy Monitor, March 2026 Release',
  url: 'https://globalenergymonitor.org/projects/global-oil-gas-extraction-tracker/',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
};

// The columns we keep from each GEM sheet (same names in the CSV).
const COLS = [
  'Sheet', 'ID', 'Name', 'Fuel type', 'Country/Area', 'Subnational unit', 'Status', 'Discovery year',
  'Production start year', 'Operator', 'Owner(s)', 'Latitude', 'Longitude', 'Location accuracy',
  'Onshore/Offshore', 'Basin', 'Wiki URL',
];
// The columns we keep from GEM's production and reserves sheets (field and project level).
const VOL_COLS = [
  'Sheet', 'Table', 'ID', 'Name', 'Fuel description', 'Reserves classification', 'Quantity', 'Units',
  'Quantity (converted)', 'Units (converted)', 'Data Year',
];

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

const year = (s) => (s && /^\d{4}(\.0+)?$/.test(s) ? Number(s.slice(0, 4)) : undefined);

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

// ---------- 1. India rows: from the xlsx if present, else the CSV made earlier ----------

const xlsx = existsSync(GEM_DIR) ? readdirSync(GEM_DIR).find((f) => /^Global-Oil-and-Gas-Extraction-Tracker.*\.xlsx$/i.test(f)) : undefined;
let rows;
let volRows;
if (xlsx) {
  console.log(`Reading ${xlsx}`);
  const sheets = readXlsx(new URL(xlsx, GEM_DIR));
  // Production and reserves: India rows of GEM's four volume sheets, values unchanged.
  volRows = [];
  for (const [sheet, kind, table, idCol, nameCol] of [
    ['Field-level production data', 'field', 'production', 'Unit ID', 'Unit Name'],
    ['Field-level reserves data', 'field', 'reserves', 'Unit ID', 'Unit Name'],
    ['Project-level production data', 'project', 'production', 'Project ID', 'Project Name'],
    ['Project-level reserves data', 'project', 'reserves', 'Project ID', 'Project Name'],
  ]) {
    const [head, ...body] = sheets.get(sheet) ?? [];
    if (!head) throw new Error(`sheet missing: ${sheet}`);
    const at = (r, col) => (head.indexOf(col) >= 0 ? r[head.indexOf(col)] ?? '' : '');
    for (const r of body) {
      if (!/\bIndia\b/.test(at(r, 'Country/Area'))) continue;
      volRows.push(VOL_COLS.map((c) =>
        c === 'Sheet' ? kind : c === 'Table' ? table : c === 'ID' ? at(r, idCol) : c === 'Name' ? at(r, nameCol)
          : c === 'Quantity' ? at(r, 'Quantity') || at(r, 'Quantity (original)') : c === 'Units' ? at(r, 'Units') || at(r, 'Units (original)') : at(r, c)));
    }
  }
  writeFileSync(VOL_CSV, [VOL_COLS, ...volRows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n');
  console.log(`Wrote map-source/gem/goget-india-volumes.csv (${volRows.length} India rows)`);
  rows = [];
  for (const [sheet, kind, idCol, nameCol, wikiCol] of [
    ['Field-level main data', 'field', 'Unit ID', 'Unit Name', 'Wiki URL (field)'],
    ['Project-level main data', 'project', 'Project ID', 'Project Name', 'Wiki URL (project)'],
  ]) {
    const [head, ...body] = sheets.get(sheet) ?? [];
    if (!head) throw new Error(`sheet missing: ${sheet}`);
    const at = (r, col) => r[head.indexOf(col)] ?? '';
    for (const r of body) {
      if (!/\bIndia\b/.test(at(r, 'Country/Area'))) continue;
      rows.push(COLS.map((c) =>
        c === 'Sheet' ? kind : c === 'ID' ? at(r, idCol) : c === 'Name' ? at(r, nameCol) : c === 'Wiki URL' ? at(r, wikiCol) : at(r, c)));
    }
  }
  writeFileSync(CSV, [COLS, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n');
  console.log(`Wrote map-source/gem/goget-india.csv (${rows.length} India rows)`);
} else {
  console.log('GEM xlsx not found: using map-source/gem/goget-india.csv and goget-india-volumes.csv');
  rows = parseCsv(readFileSync(CSV, 'utf8')).slice(1).filter((r) => r.length > 1);
  volRows = parseCsv(readFileSync(VOL_CSV, 'utf8')).slice(1).filter((r) => r.length > 1);
}

// ---------- 1b. production and reserves per site ----------

/** GEM's reserves wording → four plain groups. In-place amounts are not all recoverable, so they are kept apart. */
function reserveKind(cls) {
  const c = cls.toLowerCase();
  if (/remaining/.test(c)) return 'remaining';
  if (/^eur$|recoverable/.test(c)) return 'recoverable';
  if (/in place|giip|oiip|discovered resources/.test(c)) return 'inPlace';
  if (/probable|2p/.test(c)) return 'probable';
  return null;
}
const sig3 = (n) => Number(Number(n).toPrecision(3));
/** Site id → { production: [...], reserves: [...] }. Amounts in GEM's converted units: million bbl (oil) or million m³ (gas), per year for production. */
const volumes = new Map();
const unplaced = [];
for (const r of volRows) {
  const v = Object.fromEntries(VOL_COLS.map((c, i) => [c, r[i] ?? '']));
  const amount = Number(v['Quantity (converted)']);
  const unit = v['Units (converted)'];
  const fuel = /bbl/.test(unit) ? 'oil' : /m³|m3|m\u00b3/.test(unit) ? 'gas' : null;
  if (!fuel || !Number.isFinite(amount) || amount <= 0) { unplaced.push(`${v.Name} (${v.Table}: unclear unit "${unit}")`); continue; }
  const entry = { fuel, amount: sig3(amount) };
  if (/condensate/i.test(v['Fuel description'])) entry.condensate = true;
  const y = year(v['Data Year']);
  if (y) entry.year = y;
  if (v.Table === 'reserves') {
    const kind = reserveKind(v['Reserves classification']);
    if (!kind) { unplaced.push(`${v.Name} (reserves: unknown class "${v['Reserves classification']}")`); continue; }
    entry.kind = kind;
    entry.gemClass = v['Reserves classification'];
  }
  const site = volumes.get(v.ID) ?? { production: [], reserves: [], name: v.Name };
  site[v.Table].push(entry);
  volumes.set(v.ID, site);
}

// ---------- 2. state each site is in (onshore) or off (offshore) ----------

const topo = JSON.parse(readFileSync(STATES, 'utf8'));
const states = feature(topo, topo.objects.states).features.map((f) => ({ code: f.properties.code, f, b: geoBounds(f) }));
const COASTAL = new Set(['GJ', 'MH', 'GA', 'KA', 'KL', 'TN', 'PY', 'AP', 'OR', 'WB', 'DD', 'DN', 'DH']);

function stateIn(lon, lat) {
  for (const s of states) {
    const [[w, so], [e, n]] = s.b;
    if (lon < w || lon > e || lat < so || lat > n) continue;
    if (geoContains(s.f, [lon, lat])) return s.code;
  }
  return null;
}
/** Nearest coastal state, by distance to the corners of its outline. */
function nearestCoastalState(lon, lat) {
  let best = null;
  let bestD = Infinity;
  for (const s of states) {
    if (!COASTAL.has(s.code)) continue;
    const g = s.f.geometry;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    for (const poly of polys) for (const ring of poly) for (const pt of ring) {
      const d = geoDistance([lon, lat], pt);
      if (d < bestD) { bestD = d; best = s.code; }
    }
  }
  return { code: best, km: Math.round(bestD * 6371) };
}

// ---------- 2b. nearest operating pipeline (from the pipelines layer's file) ----------

/** Only pipelines this close are named in a card: farther ones say nothing useful about the field. */
const NEAR_PIPE_KM = 50;
const pipes = existsSync(PIPES) ? JSON.parse(readFileSync(PIPES, 'utf8')).pipelines.filter((p) => p.status === 'operating' && p.lines?.length) : [];
if (!pipes.length) console.log('No gas-routes.json (or no operating pipelines): cards will name no nearby pipeline');
/** km from a point to a line piece, on a flat local projection (good enough within ~100 km). */
function segKm([lon, lat], [ax, ay], [bx, by]) {
  const k = Math.cos((lat * Math.PI) / 180);
  const x1 = (ax - lon) * k, y1 = ay - lat, x2 = (bx - lon) * k, y2 = by - lat;
  const dx = x2 - x1, dy = y2 - y1;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / len)) : 0;
  return Math.hypot(x1 + t * dx, y1 + t * dy) * 111.32;
}
function nearestPipe(lon, lat) {
  let best = null;
  for (const p of pipes) for (const line of p.lines) for (let i = 1; i < line.length; i++) {
    const km = segKm([lon, lat], line[i - 1], line[i]);
    if (!best || km < best.km) best = { id: p.id, name: p.name, fuel: p.fuel, km };
  }
  return best && best.km <= NEAR_PIPE_KM ? { ...best, km: Math.round(best.km) } : undefined;
}

// ---------- 3. sites ----------

/** GEM's "Subnational unit" names → our state codes (only the ones GEM uses for India). */
const STATE_CODES = { gujarat: 'GJ', assam: 'AS', rajasthan: 'RJ', maharashtra: 'MH', 'tamil nadu': 'TN', 'andhra pradesh': 'AP' };

const SUFFIX = /\s+(Oil and Gas|Gas|Oil)\s+(Field|Project|Asset)$/i;
/** Map label: GEM's name without the country part and the "Oil and Gas Field" ending. The full name stays in `fullName`. */
const shortName = (name) => name.replace(/\s*\([^()]*(India|Mumbai|Gujarat|Assam|Rajasthan|Mahrashtra)[^()]*\)\s*$/i, '').replace(SUFFIX, '').trim();
const fix4 = (s) => Math.round(Number(s) * 1e4) / 1e4;
const blank = (s) => (s && s.trim() ? s.trim() : undefined);

const sites = [];
const skipped = [];
for (const r of rows) {
  const v = Object.fromEntries(COLS.map((c, i) => [c, r[i] ?? '']));
  if (!v.Latitude || !v.Longitude || Number.isNaN(+v.Latitude) || Number.isNaN(+v.Longitude)) {
    skipped.push(v.Name);
    continue;
  }
  const lat = fix4(v.Latitude);
  const lon = fix4(v.Longitude);
  const setting = v['Onshore/Offshore'].toLowerCase() === 'offshore' ? 'offshore' : v['Onshore/Offshore'].toLowerCase() === 'onshore' ? 'onshore' : undefined;
  // GEM's own state first. Otherwise the state the point falls in, but only for an
  // "exact" position: an approximate point near a border could name the wrong state.
  const gemState = STATE_CODES[v['Subnational unit'].trim().toLowerCase()];
  const inState = stateIn(lon, lat);
  let state = gemState ?? (v['Location accuracy'] === 'exact' || setting === 'offshore' ? inState : null);
  let offKm;
  if (!inState && setting !== 'onshore') {
    const near = nearestCoastalState(lon, lat);
    state = near.code;
    offKm = near.km;
  }
  sites.push({
    id: v.ID,
    name: shortName(v.Name),
    fullName: v.Name,
    kind: v.Sheet === 'project' ? 'project' : 'field',
    fuel: blank(v['Fuel type']),
    status: blank(v.Status),
    operator: blank(v.Operator),
    owners: blank(v['Owner(s)']) !== blank(v.Operator) ? blank(v['Owner(s)']) : undefined,
    discovered: year(v['Discovery year']),
    started: year(v['Production start year']),
    setting,
    lat,
    lon,
    accuracy: blank(v['Location accuracy']),
    basin: blank(v.Basin),
    state: state ?? undefined,
    /** Offshore: km from the nearest point of that state's coast (rounded). */
    offKm,
    wiki: blank(v['Wiki URL']),
    /** Nearest operating pipeline within NEAR_PIPE_KM, from GEM's mapped routes. Not necessarily connected to the field. */
    nearPipe: nearestPipe(lon, lat),
    production: volumes.get(v.ID)?.production.length ? volumes.get(v.ID).production : undefined,
    reserves: volumes.get(v.ID)?.reserves.length ? volumes.get(v.ID).reserves : undefined,
  });
}
sites.sort((a, b) => (a.setting === b.setting ? 0 : a.setting === 'offshore' ? -1 : 1) || (a.kind === b.kind ? 0 : a.kind === 'project' ? -1 : 1) || a.name.localeCompare(b.name));

const out = {
  _note: 'Made by web/scripts/prepare-oil-gas.mjs from GEM GOGET (CC BY 4.0). Fixed locations of oil and gas fields, not live tracking. kind: field = one field; project = a group of fields GEM tracks together. Positions = about the middle of the field; accuracy as GEM gives it. nearPipe: nearest operating pipeline within 50 km (GEM gas/oil infrastructure trackers, via gas-routes.json), not necessarily connected. production/reserves: GEM figures, amount in million barrels (oil) or million cubic metres (gas), production per year; year = GEM data year (missing at project level); reserves kind: remaining | recoverable (expected total) | inPlace (in the ground, not all recoverable) | probable, gemClass = GEM wording.',
  source: SOURCE,
  generatedAt: new Date().toISOString(),
  sites,
};
writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');

const count = (f) => sites.filter(f).length;
console.log(`Wrote public/data/oil-gas.json: ${sites.length} sites`);
console.log(`  offshore ${count((s) => s.setting === 'offshore')} (groups ${count((s) => s.setting === 'offshore' && s.kind === 'project')}), onshore ${count((s) => s.setting === 'onshore')}`);
console.log(`  exact ${count((s) => s.accuracy === 'exact')}, approximate ${count((s) => s.accuracy === 'approximate')}, no accuracy given ${count((s) => !s.accuracy)}`);
const placed = new Set(sites.map((s) => s.id));
console.log(`  with a pipeline within ${NEAR_PIPE_KM} km ${count((s) => s.nearPipe)}`);
console.log(`  with production figures ${count((s) => s.production)}, with reserves figures ${count((s) => s.reserves)}`);
const lost = [...volumes].filter(([id]) => !placed.has(id)).map(([, v]) => v.name);
if (lost.length) console.log(`  figures not shown (site has no coordinates): ${lost.join('; ')}`);
if (unplaced.length) console.log(`  figures left out: ${unplaced.join('; ')}`);
if (skipped.length) console.log(`  left out (no coordinates in GEM's file): ${skipped.join('; ')}`);
for (const s of sites) console.log(`  ${s.setting?.padEnd(8)} ${s.kind.padEnd(7)} ${s.name.padEnd(28)} ${String(s.state).padEnd(3)} ${s.offKm != null ? `${s.offKm} km off` : ''}`);
