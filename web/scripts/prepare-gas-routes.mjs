// Makes the list of India's gas, oil and LPG pipelines and LNG terminals for the "Oil & gas pipelines" map layer.
//   in:  map-source/gem/ggit/GEM-GGIT-Gas-Pipelines-*.zip        (GEM download with the GeoJSON routes; not in git)
//        map-source/gem/ggit/GEM-GGIT-LNG-Terminals-*.xlsx       (GEM download; not in git)
//        map-source/gem/goit/GEM-GOIT-Oil-NGL-Pipelines-*.zip    (GEM download with the GeoJSON routes; not in git)
//        or, when those are missing, the India extracts below (made from them by this script)
//   out: map-source/gem/ggit-india-pipelines.geojson   India gas pipelines from GEM's GeoJSON: kept columns, values and routes unchanged
//        map-source/gem/goit-india-pipelines.geojson   India oil and LPG (NGL) pipelines, the same way
//        map-source/gem/ggit-india-lng.csv             India rows of GEM's "LNG Terminals" sheet, values unchanged
//        public/data/gas-routes.json                   { _note, source, generatedAt, pipelines: [...], terminals: [...] }
// Run with:  npm run gasroutes
//
// Sources: Global Energy Monitor, Global Gas Infrastructure Tracker (GGIT),
// October 2026 release, and Global Oil Infrastructure Tracker (GOIT), Oil/NGL
// Pipelines, June 2026 release; both CC BY 4.0. Nothing is made up: names, owners, status,
// years, capacities, routes and positions are kept as GEM gives them. Routes are
// only made lighter for the web (points rounded to about 100 m, and points that
// change the line by less than about 300 m dropped). A pipeline without a route
// is left out (listed when the script runs).
//
// Shown (owner's choice, 28 Dec 2026): operating, under construction and proposed.
// Cancelled, shelved, retired, idled and mothballed ones are left out.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { feature } from 'topojson-client';
import { geoBounds, geoContains } from 'd3-geo';

const GEM_DIR = new URL('../map-source/gem/', import.meta.url);
const DL_DIR = new URL('ggit/', GEM_DIR);
const PIPE_EXTRACT = new URL('ggit-india-pipelines.geojson', GEM_DIR);
const OIL_DIR = new URL('goit/', GEM_DIR);
const OIL_EXTRACT = new URL('goit-india-pipelines.geojson', GEM_DIR);
const LNG_CSV = new URL('ggit-india-lng.csv', GEM_DIR);
const OUT = new URL('../public/data/gas-routes.json', import.meta.url);
const STATES = new URL('../public/data/india-states.topo.json', import.meta.url);

const SOURCE = {
  name: 'Global Energy Monitor',
  dataset: 'Global Gas Infrastructure Tracker',
  release: 'October 2026',
  citation: 'Global Energy Monitor, Global Gas Infrastructure Tracker, October 2026 release',
  url: 'https://globalenergymonitor.org/projects/global-gas-infrastructure-tracker/',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
};

const OIL_SOURCE = {
  name: 'Global Energy Monitor',
  dataset: 'Global Oil Infrastructure Tracker',
  release: 'June 2026',
  citation: 'Global Energy Monitor, Global Oil Infrastructure Tracker - Oil/NGL Pipelines, June 2026 release',
  url: 'https://globalenergymonitor.org/projects/global-oil-infrastructure-tracker/',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
};

const SHOWN = ['operating', 'construction', 'proposed'];

// Columns kept in the India extracts.
const PIPE_COLS = [
  'ProjectID', 'PipelineName', 'SegmentName', 'Wiki', 'Status', 'Fuel', 'CountriesOrAreas', 'Owner', 'Parent',
  'StartYear1', 'Capacity', 'CapacityUnits', 'CapacityBcm/y', 'LengthKnownKm', 'LengthEstimateKm', 'LengthMergedKm',
  'StartLocation', 'StartState/Province', 'EndLocation', 'EndState/Province', 'RouteAccuracy', 'RouteType', 'LastUpdated',
];
const LNG_COLS = [
  'ProjectID', 'UnitID', 'Country/Area', 'Wiki', 'TerminalName', 'UnitName', 'FacilityType', 'Status', 'Owner', 'Parent',
  'Operator', 'Capacity', 'CapacityUnits', 'CapacityinMtpa', 'TotImportLNGTerminalCapacityinMtpa', 'ActualStartYear',
  'LatestPlannedStartYear', 'Location', 'State/Province', 'Latitude', 'Longitude', 'Accuracy', 'Offshore', 'Floating',
  'FloatingVesselName', 'LastUpdated',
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

const findDl = (re, dir = DL_DIR) => (existsSync(dir) ? readdirSync(dir).filter((f) => re.test(f)).sort().pop() : undefined);
const isIndia = (s) => /\bIndia\b/.test(s ?? '');

// ---------- 1. India pipelines: from GEM's zip if present, else the extract ----------

/** India pipelines from a GEM pipelines zip (its GeoJSON) in `dir`, saved to `extract`; or the extract when the zip is missing. */
function indiaPipelines(dir, zipRe, extract, source, label) {
  const name = findDl(zipRe, dir);
  if (!name) {
    console.log(`GEM ${label} zip not found: using map-source/gem/${extract.pathname.split('/').pop()}`);
    return JSON.parse(readFileSync(extract, 'utf8')).features;
  }
  console.log(`Reading ${name}`);
  const zip = unzip(readFileSync(new URL(name, dir)));
  const entry = [...zip.keys()].find((k) => /\.geojson$/i.test(k) && !k.startsWith('__MACOSX/'));
  if (!entry) throw new Error(`no .geojson in ${name}`);
  const features = JSON.parse(zip.get(entry)()).features
    .filter((f) => isIndia(f.properties.CountriesOrAreas))
    .map((f) => ({ type: 'Feature', properties: Object.fromEntries(PIPE_COLS.map((c) => [c, f.properties[c] ?? ''])), geometry: f.geometry }));
  writeFileSync(extract, JSON.stringify({ type: 'FeatureCollection', _source: source.citation + ', CC BY 4.0. India rows only, routes unchanged.', features }) + '\n');
  console.log(`Wrote map-source/gem/${extract.pathname.split('/').pop()} (${features.length} India pipelines)`);
  return features;
}
const pipeFeatures = [
  ...indiaPipelines(DL_DIR, /^GEM-GGIT-Gas-Pipelines-.*\.zip$/i, PIPE_EXTRACT, SOURCE, 'gas pipelines'),
  ...indiaPipelines(OIL_DIR, /^GEM-GOIT-Oil-NGL-Pipelines-.*\.zip$/i, OIL_EXTRACT, OIL_SOURCE, 'oil pipelines'),
];

// ---------- 2. India LNG terminal units: from GEM's xlsx if present, else the CSV ----------

let lngRows;
const lngXlsx = findDl(/^GEM-GGIT-LNG-Terminals-.*\.xlsx$/i);
if (lngXlsx) {
  console.log(`Reading ${lngXlsx}`);
  const [head, ...body] = readSheet(new URL(lngXlsx, DL_DIR), 'LNG Terminals');
  const at = (r, c) => r[head.indexOf(c)] ?? '';
  lngRows = body.filter((r) => isIndia(at(r, 'Country/Area'))).map((r) => LNG_COLS.map((c) => at(r, c)));
  writeFileSync(LNG_CSV, [LNG_COLS, ...lngRows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n');
  console.log(`Wrote map-source/gem/ggit-india-lng.csv (${lngRows.length} India unit rows)`);
} else {
  console.log('GEM LNG xlsx not found: using map-source/gem/ggit-india-lng.csv');
  lngRows = parseCsv(readFileSync(LNG_CSV, 'utf8')).slice(1).filter((r) => r.length > 1);
}

// ---------- helpers ----------

const blank = (s) => (s != null && String(s).trim() ? String(s).trim() : undefined);
const num = (s) => (blank(s) && !Number.isNaN(+s) ? +s : undefined);
const year = (s) => (s && /^\d{4}(\.0+)?$/.test(String(s).trim()) ? Number(String(s).trim().slice(0, 4)) : undefined);
const r3 = (x) => Math.round(x * 1e3) / 1e3;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
/** "GAIL Ltd [100.00%]" → "GAIL Ltd"; "A [50%]; B [50%]" → "A (50%), B (50%)". */
const owners = (s) => (blank(s) === '--' ? undefined : blank(s))?.split(/;\s*/).map((o) => o.replace(/\s*\[100(\.0*)?%\]/, '').replace(/\s*\[([\d.]+)%\]/, (_, p) => ` (${+p}%)`)).join(', ');

/** Douglas-Peucker on [lon, lat] points, tolerance in degrees. */
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let best = -1;
    let bestD = 0;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
      if (d > bestD) { bestD = d; best = i; }
    }
    if (bestD > tol) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

function lightLine(coords) {
  const pts = [];
  for (const [x, y] of coords) {
    const p = [r3(x), r3(y)];
    const last = pts[pts.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
  }
  return simplify(pts, 0.003);
}

// ---------- states (for the state pages) ----------
// Which states a pipeline's mapped route passes through, worked out by us from
// GEM's route points (routes can be approximate, so this can be too).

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
/** GEM's state names (as used for India's LNG terminals) → our codes. */
const STATE_CODES = {
  gujarat: 'GJ', maharashtra: 'MH', karnataka: 'KA', kerala: 'KL', 'tamil nadu': 'TN', puducherry: 'PY',
  'andhra pradesh': 'AP', odisha: 'OD', 'west bengal': 'WB', 'andaman and nicobar islands': 'AN', goa: 'GA',
};
/** Great-circle length of a segment in km. */
function segKm([lon1, lat1], [lon2, lat2]) {
  const R = 6371;
  const toR = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * toR) / 2) ** 2 + Math.cos(lat1 * toR) * Math.cos(lat2 * toR) * Math.sin(((lon2 - lon1) * toR) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
/** Length of the mapped route in each state (km, rounded), each segment counted in the state of its middle.
 *  Worked out by India Monitor from GEM's route; routes can be approximate, so these are too. */
function routeKmByState(lines) {
  const km = {};
  for (const l of lines) {
    for (let i = 1; i < l.length; i++) {
      const c = stateIn((l[i - 1][0] + l[i][0]) / 2, (l[i - 1][1] + l[i][1]) / 2);
      if (c) km[c] = (km[c] ?? 0) + segKm(l[i - 1], l[i]);
    }
  }
  for (const c of Object.keys(km)) km[c] = Math.round(km[c]);
  return km;
}
/** Adds the points halfway along each segment, so short state crossings are not missed. */
function routeStates(lines) {
  const seen = [];
  for (const l of lines) {
    for (let i = 0; i < l.length; i++) {
      const pts = i ? [[(l[i - 1][0] + l[i][0]) / 2, (l[i - 1][1] + l[i][1]) / 2], l[i]] : [l[i]];
      for (const [lon, lat] of pts) {
        const c = stateIn(lon, lat);
        if (c && !seen.includes(c)) seen.push(c);
      }
    }
  }
  return seen;
}

// ---------- 3. pipelines ----------

const pipelines = [];
const noRoute = [];
let pointsIn = 0;
let pointsOut = 0;
for (const f of pipeFeatures) {
  const p = f.properties;
  const status = blank(p.Status)?.toLowerCase();
  if (!SHOWN.includes(status)) continue;
  const g = f.geometry;
  if (!g) { noRoute.push(p.PipelineName + (p.SegmentName ? ` (${p.SegmentName})` : '')); continue; }
  const parts = g.type === 'MultiLineString' ? g.coordinates : g.type === 'LineString' ? [g.coordinates] : [];
  const lines = [];
  for (const part of parts) {
    pointsIn += part.length;
    const l = lightLine(part);
    if (l.length >= 2) { lines.push(l); pointsOut += l.length; }
  }
  if (!lines.length) { noRoute.push(p.PipelineName); continue; }
  // GGIT rows say "Gas"; GOIT rows "Oil" or "NGL" (in India: LPG lines).
  const fuel = /^oil/i.test(p.Fuel) ? 'oil' : /^ngl/i.test(p.Fuel) ? 'ngl' : 'gas';
  pipelines.push({
    id: p.ProjectID,
    name: blank(p.PipelineName),
    segment: blank(p.SegmentName),
    fuel,
    status,
    owner: owners(p.Owner),
    parent: owners(p.Parent) !== owners(p.Owner) ? owners(p.Parent) : undefined,
    countries: blank(p.CountriesOrAreas) !== 'India' ? blank(p.CountriesOrAreas) : undefined,
    from: blank([blank(p.StartLocation), blank(p['StartState/Province'])].filter(Boolean).join(', ')),
    to: blank([blank(p.EndLocation), blank(p['EndState/Province'])].filter(Boolean).join(', ')),
    km: num(p.LengthMergedKm) != null ? Math.round(num(p.LengthMergedKm)) : undefined,
    /** true when GEM only estimated the length (no known length given). */
    kmEstimated: num(p.LengthKnownKm) == null && num(p.LengthMergedKm) != null ? true : undefined,
    capacity: num(p.Capacity),
    capacityUnits: blank(p.CapacityUnits),
    started: year(p.StartYear1),
    /** GEM's route accuracy: high, medium, low, or "very low (straight line/schematic)". */
    routeAccuracy: blank(p.RouteAccuracy),
    wiki: blank(p.Wiki),
    /** States the mapped route passes through (worked out by India Monitor from the route), in route order. */
    states: routeStates(lines),
    /** Mapped route length (km) per state, worked out by India Monitor; see routeKmByState. */
    stateKm: routeKmByState(lines),
    lines,
  });
}
const STATUS_ORDER = (s) => SHOWN.indexOf(s);
pipelines.sort((a, b) => STATUS_ORDER(a.status) - STATUS_ORDER(b.status) || a.name.localeCompare(b.name));

// ---------- 4. terminals: GEM lists units (phases, expansions); group them by project ----------

const byProject = new Map();
for (const r of lngRows) {
  const v = Object.fromEntries(LNG_COLS.map((c, i) => [c, r[i] ?? '']));
  if (!byProject.has(v.ProjectID)) byProject.set(v.ProjectID, []);
  byProject.get(v.ProjectID).push(v);
}
const terminals = [];
const noPlace = [];
for (const [id, all] of byProject) {
  const units = all.filter((u) => SHOWN.includes(u.Status.trim().toLowerCase()));
  if (!units.length) continue;
  const first = units[0];
  if (!num(first.Latitude) || !num(first.Longitude)) { noPlace.push(first.TerminalName); continue; }
  const status = SHOWN.find((s) => units.some((u) => u.Status.trim().toLowerCase() === s));
  const mtpa = (s) => units.filter((u) => u.Status.trim().toLowerCase() === s).reduce((t, u) => t + (num(u.CapacityinMtpa) ?? 0), 0);
  const round2 = (x) => (x ? Math.round(x * 100) / 100 : undefined);
  terminals.push({
    id,
    name: blank(first.TerminalName),
    type: blank(first.FacilityType),
    status,
    owner: owners(first.Owner),
    operator: blank(first.Operator),
    place: blank([blank(first.Location), blank(first['State/Province'])].filter(Boolean).join(', ')),
    state: blank(first['State/Province']),
    /** Our state code: GEM's state name, else the state the point falls in. */
    st: STATE_CODES[blank(first['State/Province'])?.toLowerCase() ?? ''] ?? stateIn(+first.Longitude, +first.Latitude) ?? undefined,
    lat: r4(+first.Latitude),
    lon: r4(+first.Longitude),
    accuracy: blank(first.Accuracy),
    floating: units.some((u) => /^(1|true|yes)$/i.test(u.Floating.trim())) || undefined,
    /** Capacity in million tonnes a year, summed over the shown units of each status. */
    mtpaOperating: round2(mtpa('operating')),
    mtpaConstruction: round2(mtpa('construction')),
    mtpaProposed: round2(mtpa('proposed')),
    started: Math.min(...units.map((u) => year(u.ActualStartYear) ?? Infinity)) || undefined,
    units: units.map((u) => ({
      name: blank(u.UnitName),
      status: u.Status.trim().toLowerCase(),
      mtpa: num(u.CapacityinMtpa),
      started: year(u.ActualStartYear),
      planned: year(u.LatestPlannedStartYear),
    })),
    wiki: blank(first.Wiki),
  });
}
for (const t of terminals) if (t.started === Infinity) delete t.started;
terminals.sort((a, b) => STATUS_ORDER(a.status) - STATUS_ORDER(b.status) || a.name.localeCompare(b.name));

// ---------- 5. write ----------

const out = {
  _note: 'Made by web/scripts/prepare-gas-routes.mjs from GEM GGIT and GOIT (CC BY 4.0). Mapped pipeline routes and fixed terminal locations, not live flows. fuel: gas, oil (crude) or ngl (LPG). Routes are as accurate as GEM marks them (routeAccuracy); lines are lightly simplified. Shown: operating, construction, proposed.',
  source: SOURCE,
  oilSource: OIL_SOURCE,
  generatedAt: new Date().toISOString(),
  pipelines,
  terminals,
};
writeFileSync(OUT, JSON.stringify(out) + '\n');

const count = (list, s) => list.filter((x) => x.status === s).length;
console.log(`Wrote public/data/gas-routes.json (${Math.round(JSON.stringify(out).length / 1024)} KB)`);
for (const f of ['gas', 'oil', 'ngl']) console.log(`  ${f}: ${pipelines.filter((p) => p.fuel === f).length} pipelines`);
console.log(`  pipelines ${pipelines.length}: ${SHOWN.map((s) => `${s} ${count(pipelines, s)}`).join(', ')}; route points ${pointsIn} -> ${pointsOut}`);
console.log(`  terminals ${terminals.length}: ${SHOWN.map((s) => `${s} ${count(terminals, s)}`).join(', ')}`);
if (noRoute.length) console.log(`  left out (no route in GEM's file): ${noRoute.join('; ')}`);
if (noPlace.length) console.log(`  left out (no coordinates in GEM's file): ${noPlace.join('; ')}`);
for (const p of pipelines) if (!p.states.length) console.log(`  no state found for: ${p.name}`);
for (const t of terminals) if (!t.st) console.log(`  no state code for terminal: ${t.name}`);
for (const t of terminals) console.log(`  ${t.status.padEnd(12)} ${t.name.padEnd(34)} ${String(t.mtpaOperating ?? '').padEnd(5)} ${t.accuracy}`);
