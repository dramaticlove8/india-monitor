// Makes the list of India's power plants for the "Power plants" map layer.
//   in:  map-source/gem/power/*.xlsx              (seven GEM trackers, copied from GEM's data bundle; not in git)
//        or, when those are missing, map-source/gem/power-india.csv (India rows only, made from them by this script)
//        public/data/india-states.topo.json        (to find the state each plant is in)
//        map-source/climatetrace/raw/DATA/power/electricity-generation_emissions_sources_v*.csv (Climate TRACE, not in git)
//        or, when missing, map-source/climatetrace/power-india-co2.csv (its India plants with their 2025 total)
//   out: map-source/gem/power-india.csv            India unit rows of the plants shown, kept columns, values unchanged
//        map-source/climatetrace/power-india-co2.csv  (when the Climate TRACE file is there)
//        public/data/powerplants.json              { _note, sources, generatedAt, plants: [...] }
// Run with:  npm run powerplants
//
// Sources: Global Energy Monitor's Global Coal Plant Tracker (July 2026), Global Oil
// and Gas Plant Tracker (August 2026), Global Hydropower Tracker (March 2026), Global
// Nuclear Power Tracker (August 2026), Global Solar Power Tracker (February 2026),
// Global Wind Power Tracker (February 2026) and Global Bioenergy Power Tracker
// (September 2026), all CC BY 4.0. Solar rows with a "TZ" ID came from TransitionZero's
// Solar Asset Mapper and are CC BY-NC 4.0; they are kept (owner's choice, 28 Dec 2026)
// and flagged (tz: true) so the card credits TransitionZero too.
//
// Nothing is made up: names, owners, status, years, capacities and positions are kept
// as GEM gives them. We only group units into plants (GEM's location ID), add up their
// capacity by status, and round positions to 4 decimals (about 11 m).
//
// Shown (owner's choice, 28 Dec 2026): operating, under construction and proposed
// (GEM: announced, pre-permit, permitted, pre-construction). Cancelled, shelved,
// retired and mothballed units are left out. Only plants of 50 MW or more are kept
// (all nuclear sites are kept).

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { feature } from 'topojson-client';
import { geoBounds, geoContains, geoDistance } from 'd3-geo';

const GEM_DIR = new URL('../map-source/gem/', import.meta.url);
const DL_DIR = new URL('power/', GEM_DIR);
const CSV = new URL('power-india.csv', GEM_DIR);
// State totals (all sizes the trackers list, not only the plants on the map), for the state page panel.
const STATES_CSV = new URL('power-india-states.csv', GEM_DIR);
const STATES = new URL('../public/data/india-states.topo.json', import.meta.url);
const OUT = new URL('../public/data/powerplants.json', import.meta.url);

const MIN_MW = 50;
const CC_BY = { licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/' };

/** One entry per fuel: the GEM file, its sheet, and its credit. */
const TRACKERS = {
  coal: {
    file: /^Global-Coal-Plant-Tracker.*\.xlsx$/i, sheet: 'Units',
    dataset: 'Global Coal Plant Tracker', release: 'July 2026',
    citation: 'Global Energy Monitor, Global Coal Plant Tracker, July 2026 release',
    url: 'https://globalenergymonitor.org/projects/global-coal-plant-tracker/',
  },
  gas: {
    file: /^Global Oil and Gas Plant Tracker.*\.xlsx$/i, sheet: 'Gas & Oil Units',
    dataset: 'Global Oil and Gas Plant Tracker', release: 'August 2026',
    citation: 'Global Energy Monitor, Global Oil and Gas Plant Tracker, August 2026 release',
    url: 'https://globalenergymonitor.org/projects/global-oil-gas-plant-tracker/',
  },
  hydro: {
    file: /^Global-Hydropower-Tracker.*\.xlsx$/i, sheet: 'Data',
    dataset: 'Global Hydropower Tracker', release: 'March 2026',
    citation: 'Global Energy Monitor, Global Hydropower Tracker, March 2026 release',
    url: 'https://globalenergymonitor.org/projects/global-hydropower-tracker/',
  },
  nuclear: {
    file: /^Global-Nuclear-Power-Tracker.*\.xlsx$/i, sheet: 'Data',
    dataset: 'Global Nuclear Power Tracker', release: 'August 2026',
    citation: 'Global Energy Monitor, Global Nuclear Power Tracker, August 2026 release',
    url: 'https://globalenergymonitor.org/projects/global-nuclear-power-tracker/',
  },
  solar: {
    file: /^Global-Solar-Power-Tracker.*\.xlsx$/i, sheet: 'Utility-Scale (1 MW+)',
    dataset: 'Global Solar Power Tracker', release: 'February 2026',
    citation: 'Global Energy Monitor, Global Solar Power Tracker, February 2026 release',
    url: 'https://globalenergymonitor.org/projects/global-solar-power-tracker/',
  },
  wind: {
    file: /^Global-Wind-Power-Tracker.*\.xlsx$/i, sheet: 'Data',
    dataset: 'Global Wind Power Tracker', release: 'February 2026',
    citation: 'Global Energy Monitor, Global Wind Power Tracker, February 2026 release',
    url: 'https://globalenergymonitor.org/projects/global-wind-power-tracker/',
  },
  bio: {
    file: /^Global Bioenergy Power Tracker.*\.xlsx$/i, sheet: 'Data',
    dataset: 'Global Bioenergy Power Tracker', release: 'September 2026',
    citation: 'Global Energy Monitor, Global Bioenergy Power Tracker, September 2026 release',
    url: 'https://globalenergymonitor.org/projects/global-bioenergy-power-tracker/',
  },
};
/** TransitionZero rows in the solar tracker (CC BY-NC 4.0). */
const TZ_SOURCE = {
  name: 'TransitionZero', dataset: 'Solar Asset Mapper', release: 'August 2025',
  citation: 'TransitionZero, Solar Asset Mapper, August 2025 (via GEM Global Solar Power Tracker)',
  url: 'https://www.transitionzero.org/',
  licence: 'CC BY-NC 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
};

/** GEM status → ours. Anything else (cancelled, shelved, retired, mothballed) is left out. */
const STATUS = {
  operating: 'operating',
  construction: 'construction',
  announced: 'proposed',
  'pre-permit': 'proposed',
  permitted: 'proposed',
  'pre-construction': 'proposed',
};

// The columns of power-india.csv. Each GEM tracker names them its own way; the first name found wins.
const COLS = {
  Tracker: [],
  'Location ID': ['GEM location ID'],
  'Unit ID': ['GEM unit/phase ID', 'GEM unit ID', 'GEM phase ID'],
  Plant: ['Plant name', 'Project Name'],
  Unit: ['Unit name', 'Unit Name', 'Phase Name'],
  'Capacity (MW)': ['Capacity (MW)'],
  'Capacity rating': ['Capacity Rating'],
  Status: ['Status'],
  Fuel: ['Fuel', 'Coal type'],
  Technology: ['Combustion technology', 'Turbine/Engine Technology', 'Technology Type', 'Reactor Type', 'Installation Type'],
  'Start year': ['Start year', 'Start Year'],
  Owner: ['Owner', 'Owner(s)'],
  Parent: ['Parent', 'Parent(s)'],
  Operator: ['Operator', 'Operator(s)'],
  Latitude: ['Latitude'],
  Longitude: ['Longitude'],
  Accuracy: ['Location accuracy', 'Location Accuracy'],
  City: ['City', 'City 1', 'Location'],
  District: ['Major area (prefecture, district)', 'Major Area (prefecture, district)', 'Major Area 1'],
  State: ['Subnational unit (province, state)', 'State/Province', 'State/Province 1'],
  'Country 1': ['Country/Area', 'Country/Area 1'],
  'Country 2': ['Country/Area 2'],
  River: ['River / Watercourse'],
  'Other IDs': ['Other IDs (unit/phase)'],
  'Wiki URL': ['Wiki URL'],
};
const COL_NAMES = Object.keys(COLS);

// ---------- reading the xlsx (a zip of XML files) with Node's own tools ----------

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

/** One sheet of an xlsx → rows (arrays of strings). */
function readSheet(file, sheetName) {
  const zip = unzip(readFileSync(file));
  const shared = [...zip.get('xl/sharedStrings.xml')().matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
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
  throw new Error(`sheet missing: ${sheetName} in ${file}`);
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

// ---------- 1. India unit rows that are shown: from the xlsx files if present, else the CSV ----------

const files = existsSync(DL_DIR) ? readdirSync(DL_DIR) : [];
let units; // objects keyed by COL_NAMES
const fromXlsx = Object.values(TRACKERS).every((tr) => files.some((f) => tr.file.test(f)));
if (fromXlsx) {
  units = [];
  for (const [fuel, tr] of Object.entries(TRACKERS)) {
    const file = files.find((f) => tr.file.test(f));
    console.log(`Reading ${file}`);
    const [head, ...body] = readSheet(new URL(file, DL_DIR), tr.sheet);
    const idx = Object.fromEntries(COL_NAMES.map((c) => [c, COLS[c].map((n) => head.indexOf(n)).find((i) => i >= 0) ?? -1]));
    for (const r of body) {
      const u = Object.fromEntries(COL_NAMES.map((c) => [c, idx[c] >= 0 ? String(r[idx[c]] ?? '').trim() : '']));
      u.Tracker = fuel;
      if (!/\bIndia\b/.test(u['Country 1']) && !/\bIndia\b/.test(u['Country 2'])) continue;
      if (!STATUS[u.Status.toLowerCase()]) continue;
      units.push(u);
    }
  }
} else {
  console.log('GEM xlsx files not all found in map-source/gem/power/: using map-source/gem/power-india.csv');
  const [head, ...body] = parseCsv(readFileSync(CSV, 'utf8')).filter((r) => r.length > 1);
  units = body.map((r) => Object.fromEntries(head.map((c, i) => [c, r[i] ?? ''])));
}

// ---------- 2. states ----------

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
/** Offshore or on a coast just outside our outline: the nearest state, if within 60 km. */
function nearestState(lon, lat) {
  let best = null;
  let bestKm = 60;
  for (const s of stateShapes) {
    const polys = s.f.geometry.type === 'Polygon' ? [s.f.geometry.coordinates] : s.f.geometry.coordinates;
    for (const poly of polys) for (const pt of poly[0]) {
      const km = geoDistance(pt, [lon, lat]) * 6371;
      if (km < bestKm) { bestKm = km; best = s.code; }
    }
  }
  return best;
}

// ---------- 3. group units into plants ----------

const num = (s) => (s === '' || s == null || Number.isNaN(Number(s)) ? undefined : Number(s));
const year = (s) => (s && /^\d{4}(\.0+)?$/.test(String(s)) ? Number(String(s).slice(0, 4)) : undefined);
const blank = (s) => (s && !/^(n\/?a|unknown|-|not found)$/i.test(s) ? s : undefined);
const round1 = (n) => Math.round(n * 10) / 10;

/** Owners of all units, without repeats, at most 3 (with "+n more"). */
function joinList(list) {
  const seen = [];
  for (const s of list) {
    for (const part of String(s ?? '').split(/;\s*/)) {
      const p = blank(part.trim());
      if (p && !seen.includes(p)) seen.push(p);
    }
  }
  if (!seen.length) return undefined;
  return seen.length > 3 ? `${seen.slice(0, 3).join('; ')} (+${seen.length - 3})` : seen.join('; ');
}

const groups = new Map();
for (const u of units) {
  const key = `${u.Tracker}:${u['Location ID'] || `${u.Plant}|${u.Latitude}|${u.Longitude}`}`;
  groups.set(key, [...(groups.get(key) ?? []), u]);
}

// ---------- 3b. state totals: every grouped plant, whatever its size ----------
// [working MW, being built MW, planned MW, working plants]; tz = working solar MW from TransitionZero rows.
const stateTotals = {}; // code or 'IN' -> fuel -> [op, build, plan, opPlants]
const tzTotals = {}; // code or 'IN' -> MW
let noStateMw = 0;
const addTo = (code, fuel, mw, tzMw) => {
  const row = ((stateTotals[code] ??= {})[fuel] ??= [0, 0, 0, 0]);
  row[0] += mw.operating; row[1] += mw.construction; row[2] += mw.proposed;
  if (mw.operating > 0) row[3]++;
  if (tzMw) tzTotals[code] = (tzTotals[code] ?? 0) + tzMw;
};
if (fromXlsx) {
  for (const list of groups.values()) {
    const fuel = list[0].Tracker;
    const mw = { operating: 0, construction: 0, proposed: 0 };
    let tzMw = 0;
    for (const u of list) {
      const cap = num(u['Capacity (MW)']) ?? 0;
      const s = STATUS[u.Status.toLowerCase()];
      mw[s] += cap;
      if (s === 'operating' && /\bTZ:/.test(u['Other IDs'])) tzMw += cap;
    }
    addTo('IN', fuel, mw, tzMw);
    const withPos = list.find((u) => num(u.Latitude) != null && num(u.Longitude) != null);
    const lon = withPos && num(withPos.Longitude);
    const lat = withPos && num(withPos.Latitude);
    const code = withPos ? stateIn(lon, lat) ?? nearestState(lon, lat) : null;
    if (code) addTo(code, fuel, mw, tzMw);
    else noStateMw += mw.operating + mw.construction + mw.proposed;
  }
  const rows = [['state', 'fuel', 'mw_operating', 'mw_construction', 'mw_proposed', 'plants_operating', 'mw_operating_tz']];
  for (const [code, fuels] of Object.entries(stateTotals)) {
    for (const [fuel, r] of Object.entries(fuels)) rows.push([code, fuel, Math.round(r[0]), Math.round(r[1]), Math.round(r[2]), r[3], fuel === 'solar' ? Math.round(tzTotals[code] ?? 0) : 0]);
  }
  writeFileSync(STATES_CSV, rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n');
  console.log(`Wrote map-source/gem/power-india-states.csv (${rows.length - 1} rows); ${Math.round(noStateMw)} MW in plants with no place, in the India total only`);
} else {
  const [, ...body] = parseCsv(readFileSync(STATES_CSV, 'utf8')).filter((r) => r.length > 1);
  for (const [code, fuel, op, build, plan, n, tz] of body) {
    ((stateTotals[code] ??= {})[fuel] = [Number(op), Number(build), Number(plan), Number(n)]);
    if (Number(tz)) tzTotals[code] = Number(tz);
  }
}
const states = Object.fromEntries(Object.entries(stateTotals).sort(([a], [b]) => a.localeCompare(b)).map(([code, fuels]) => [code, Object.fromEntries(
  Object.entries(fuels).map(([f, r]) => [f, [Math.round(r[0]), Math.round(r[1]), Math.round(r[2]), r[3]]]),
)]));
const statesTz = Object.fromEntries(Object.entries(tzTotals).sort(([a], [b]) => a.localeCompare(b)).map(([c, v]) => [c, Math.round(v)]));

const plants = [];
const noPlace = [];
const kept = [];
for (const [key, list] of groups) {
  const fuel = list[0].Tracker;
  const mw = { operating: 0, construction: 0, proposed: 0 };
  for (const u of list) mw[STATUS[u.Status.toLowerCase()]] += num(u['Capacity (MW)']) ?? 0;
  const total = mw.operating + mw.construction + mw.proposed;
  if (total < MIN_MW && fuel !== 'nuclear') continue;
  const withPos = list.find((u) => num(u.Latitude) != null && num(u.Longitude) != null);
  if (!withPos) { noPlace.push(`${fuel}: ${list[0].Plant}`); continue; }
  const lat = Math.round(num(withPos.Latitude) * 1e4) / 1e4;
  const lon = Math.round(num(withPos.Longitude) * 1e4) / 1e4;
  const status = mw.operating > 0 ? 'operating' : mw.construction > 0 ? 'construction' : 'proposed';
  const working = list.filter((u) => STATUS[u.Status.toLowerCase()] === 'operating');
  const later = list.filter((u) => STATUS[u.Status.toLowerCase()] !== 'operating');
  const started = Math.min(...working.map((u) => year(u['Start year'])).filter(Boolean));
  const planned = Math.min(...later.map((u) => year(u['Start year'])).filter(Boolean));
  const accs = new Set(list.map((u) => u.Accuracy.toLowerCase()).filter(Boolean));
  const owner = joinList(list.map((u) => u.Owner));
  const operator = joinList(list.map((u) => u.Operator));
  const other = [list[0]['Country 1'], list[0]['Country 2']].filter((c) => c && !/\bIndia\b/.test(c));
  // Gas tracker: gas, LNG or oil (diesel, fuel oil, naphtha). Shown as one "gas & oil" fuel; the card names it.
  const fuelText = joinList(list.map((u) => u.Fuel));
  const p = {
    fuel,
    name: list[0].Plant,
    status,
    mw: round1(total),
    ...(mw.operating ? { mwOperating: round1(mw.operating) } : {}),
    ...(mw.construction ? { mwConstruction: round1(mw.construction) } : {}),
    ...(mw.proposed ? { mwProposed: round1(mw.proposed) } : {}),
    units: list.length,
    ...(Number.isFinite(started) ? { started } : {}),
    ...(Number.isFinite(planned) ? { planned } : {}),
    ...(owner ? { owner } : {}),
    ...(operator && operator !== owner ? { operator } : {}),
    ...(blank(joinList(list.map((u) => u.Technology))) ? { tech: joinList(list.map((u) => u.Technology)) } : {}),
    ...(fuel === 'gas' || fuel === 'coal' || fuel === 'bio' ? (fuelText ? { fuelText } : {}) : {}),
    ...(/^MW/i.test(list[0]['Capacity rating']) ? { rating: list[0]['Capacity rating'] } : {}),
    ...(list[0].River ? { river: list[0].River } : {}),
    ...(other.length ? { shared: other.join(', ') } : {}),
    lat,
    lon,
    ...(accs.has('approximate') ? { approx: true } : accs.has('exact') ? {} : { approx: true }),
    place: [blank(withPos.City), blank(withPos.District), blank(withPos.State)].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ') || undefined,
    st: stateIn(lon, lat) ?? nearestState(lon, lat) ?? undefined,
    ...(fuel === 'solar' && list.some((u) => /\bTZ:/.test(u['Other IDs'])) ? { tz: true } : {}),
    // Each unit or phase as GEM lists it (plants with more than one): [name, MW, o/c/p status, start year or planned year].
    ...(list.length > 1 ? { unitList: list.map((u) => [u.Unit || '', round1(num(u['Capacity (MW)']) ?? 0), STATUS[u.Status.toLowerCase()][0], year(u['Start year']) ?? null]) } : {}),
    // GEM wiki page, kept as the part after https://www.gem.wiki/ (the card adds it back).
    ...(list[0]['Wiki URL'] ? { wiki: list[0]['Wiki URL'].replace(/^https?:\/\/(www\.)?gem\.wiki\//, '') } : {}),
  };
  plants.push(p);
  kept.push(...list);
}
if (fromXlsx) {
  writeFileSync(CSV, [COL_NAMES, ...kept.map((u) => COL_NAMES.map((c) => u[c]))].map((r) => r.map(csvCell).join(',')).join('\n') + '\n');
  console.log(`Wrote map-source/gem/power-india.csv (${kept.length} India unit rows of the plants shown)`);
}
// ---------- 3c. CO2 per plant: Climate TRACE estimates for 2025 (CC BY 4.0) ----------
// Climate TRACE lists India's fossil and biomass power plants with monthly emissions (tonnes CO2e,
// 100-year warming potential). We add up the 12 months of 2025 for each, then match each Climate TRACE
// plant to one of ours: same fuel, a similar working capacity (0.6 to 1.5 times), and either a similar
// name within 15 km or a place within 1.5 km. Plants nearby that are something else (a cement or steel works'
// own plant) do not match, so a plant with no match simply shows no CO2 figure.
const CT_RAW = new URL('../map-source/climatetrace/raw/DATA/power/', import.meta.url);
const CT_CSV = new URL('../map-source/climatetrace/power-india-co2.csv', import.meta.url);
const CT_YEAR = '2025';
// Years kept for the card's trend; CT_YEAR (the last full year) is the one matched and shown in words.
const CT_YEARS = ['2021', '2022', '2023', '2024', '2025'];
const CT_SOURCE = {
  name: 'Climate TRACE', dataset: 'Emissions Inventory, power sector (electricity generation)', release: 'v5.14.0, December 2026',
  citation: 'Climate TRACE (2026), Climate TRACE Emissions Inventory v5.14.0, https://doi.org/10.5281/zenodo.25504601',
  url: 'https://climatetrace.org/', year: Number(CT_YEAR), years: CT_YEARS.map(Number),
  // From Climate TRACE's Zenodo archive (newer than its download server): the power package, Parquet, turned into
  // CSV by scripts/climatetrace-parquet-to-csv.py. check-power-releases.mjs compares this version with Zenodo's latest.
  zenodo: { concept: '15014790', record: '25504601', version: 'V5.14.0', published: '2026-12-22' },
  changes: 'monthly estimates added up to years; output shown as a share of capacity; matched to GEM plants by name, place and capacity',
  ...CC_BY,
};
let ctSources = []; // { id, name, type, lat, lon, cap, t, y: { year: { t, mwh, capMwh } } }
// The newest release present (v5_14_0 after v5_10_0: compared as numbers, not as text).
const ctVer = (f) => f.match(/_v([\d_]+)\.csv$/)[1].split('_').map(Number);
const ctFile = existsSync(CT_RAW) && readdirSync(CT_RAW).filter((f) => /^electricity-generation_emissions_sources_v[\d_]+\.csv$/.test(f))
  .sort((a, b) => { const x = ctVer(a), y = ctVer(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; }).pop();
if (ctFile) {
  const [head, ...body] = parseCsv(readFileSync(new URL(ctFile, CT_RAW), 'utf8')).filter((r) => r.length > 1);
  const ix = Object.fromEntries(head.map((k, i) => [k, i]));
  const byId = new Map();
  for (const r of body) {
    const yr = r[ix.start_time].slice(0, 4);
    if (r[ix.iso3_country] !== 'IND' || !CT_YEARS.includes(yr) || r[ix.gas] !== 'co2e_100yr') continue;
    const s = byId.get(r[ix.source_id]) ?? { id: r[ix.source_id], name: r[ix.source_name], type: r[ix.source_type], lat: Number(r[ix.lat]), lon: Number(r[ix.lon]), cap: 0, t: 0, months: 0, y: {} };
    const y = (s.y[yr] ??= { t: 0, mwh: 0, capMwh: 0 });
    const cap = Number(r[ix.capacity]) || 0;
    // Hours in the month, from the row's own start and end dates (end is the month's last day).
    const hours = ((Date.parse(`${r[ix.end_time].slice(0, 10)}T00:00:00Z`) - Date.parse(`${r[ix.start_time].slice(0, 10)}T00:00:00Z`)) / 3.6e6) + 24;
    y.t += Number(r[ix.emissions_quantity]) || 0;
    y.mwh += Number(r[ix.activity]) || 0; // estimated electricity made that month, MWh
    y.capMwh += cap * hours; // what the plant could make running flat out
    if (yr === CT_YEAR) { s.t += Number(r[ix.emissions_quantity]) || 0; s.cap = Math.max(s.cap, cap); s.months++; }
    byId.set(s.id, s);
  }
  ctSources = [...byId.values()].filter((s) => s.months === 12 && Number.isFinite(s.lat) && Number.isFinite(s.lon));
  const yearCols = CT_YEARS.flatMap((y) => [`co2e_t_${y}`, `mwh_${y}`, `capacity_mwh_${y}`]);
  const rows = [['source_id', 'source_name', 'source_type', 'lat', 'lon', 'capacity_mw', ...yearCols],
    ...ctSources.map((s) => [s.id, s.name, s.type, s.lat, s.lon, round1(s.cap),
      ...CT_YEARS.flatMap((y) => (s.y[y] ? [Math.round(s.y[y].t), Math.round(s.y[y].mwh), Math.round(s.y[y].capMwh)] : ['', '', '']))])];
  writeFileSync(CT_CSV, rows.map((r) => r.map((v) => csvCell(String(v))).join(',')).join('\n') + '\n');
  console.log(`Wrote map-source/climatetrace/power-india-co2.csv (${ctSources.length} Climate TRACE plants, ${CT_YEARS[0]}-${CT_YEAR})`);
} else if (existsSync(CT_CSV)) {
  const [head, ...body] = parseCsv(readFileSync(CT_CSV, 'utf8')).filter((r) => r.length > 1);
  const ix = Object.fromEntries(head.map((k, i) => [k, i]));
  ctSources = body.map((r) => {
    const y = {};
    for (const yr of CT_YEARS) if (r[ix[`co2e_t_${yr}`]] !== '') y[yr] = { t: Number(r[ix[`co2e_t_${yr}`]]), mwh: Number(r[ix[`mwh_${yr}`]]), capMwh: Number(r[ix[`capacity_mwh_${yr}`]]) };
    return { id: r[ix.source_id], name: r[ix.source_name], type: r[ix.source_type], lat: Number(r[ix.lat]), lon: Number(r[ix.lon]), cap: Number(r[ix.capacity_mw]), t: y[CT_YEAR]?.t ?? 0, y };
  });
}

const ctFuel = (type) => (/coal/.test(type) ? 'coal' : /biomass/.test(type) ? 'bio' : 'gas');
const STOP = new Set(['power', 'station', 'plant', 'thermal', 'project', 'super', 'energy', 'ltd', 'limited', 'captive', 'unit', 'the', 'and', 'combined', 'cycle', 'gas', 'coal', 'based', 'ultra', 'mega', 'stps', 'tps', 'phase', 'phases', 'works', 'mill']);
const words = (s) => new Set(s.toLowerCase().replace(/\(.*?\)/g, ' ').split(/[^a-z]+/).filter((w) => w.length > 2 && !STOP.has(w)));
function nameSim(a, b) {
  const A = words(a), B = words(b);
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.max(1, Math.min(A.size, B.size));
}
const kmBetween = (lat1, lon1, lat2, lon2) => geoDistance([lon1, lat1], [lon2, lat2]) * 6371;
const capOk = (r) => r >= 0.6 && r <= 1.5;
const capOff = (a, b) => Math.abs(1 - a / b);

const ctByPlant = new Map(); // plant index -> [{ s, sim }]
for (const s of ctSources) {
  const fuel = ctFuel(s.type);
  let best = null;
  for (let i = 0; i < plants.length; i++) {
    const p = plants[i];
    if (p.fuel !== fuel || !p.mwOperating) continue;
    const km = kmBetween(s.lat, s.lon, p.lat, p.lon);
    if (km > 15) continue;
    const sim = nameSim(s.name, p.name);
    // Capacities must roughly agree too: one Climate TRACE entry can cover a whole complex that GEM splits up.
    if (s.cap > 0 && !capOk(s.cap / p.mwOperating)) continue;
    if (!(sim >= 0.6 || km <= 1.5)) continue;
    const c = { i, s, sim, km, off: capOff(s.cap || 0, p.mwOperating) };
    if (!best || (c.sim >= 0.6) > (best.sim >= 0.6) || ((c.sim >= 0.6) === (best.sim >= 0.6) && (c.off < best.off || (c.off === best.off && c.km < best.km)))) best = c;
  }
  if (best) ctByPlant.set(best.i, [...(ctByPlant.get(best.i) ?? []), best]);
}
let ctMatched = 0, ctTrimmed = 0;
for (const [i, list] of ctByPlant) {
  const p = plants[i];
  let keep = list;
  // Several Climate TRACE plants on one of ours: only if together they add up to about its size.
  if (list.length > 1 && !capOk(list.reduce((a, c) => a + c.s.cap, 0) / p.mwOperating)) {
    keep = [...list].sort((a, b) => a.off - b.off).slice(0, 1).filter((c) => c.sim >= 0.6 || capOk(c.s.cap / p.mwOperating));
    ctTrimmed++;
  }
  if (!keep.length) continue;
  const t = keep.reduce((a, c) => a + c.s.t, 0);
  if (t <= 0) continue;
  p.co2 = Math.round(t / 1000) * 1000; // tonnes CO2e in CT_YEAR, to the nearest 1,000 t
  // Trend and how hard it ran, per year (same order as sources.co2.years); null where Climate TRACE has no full year.
  const sum = (yr, k) => keep.reduce((a, c) => a + (c.s.y[yr]?.[k] ?? 0), 0);
  const full = (yr) => keep.every((c) => c.s.y[yr] && c.s.y[yr].capMwh > 0);
  p.co2Years = CT_YEARS.map((yr) => (full(yr) ? Math.round(sum(yr, 't') / 1000) * 1000 : null));
  // Share of the year's possible output (capacity x hours) that Climate TRACE estimates it made, in %.
  p.loadYears = CT_YEARS.map((yr) => (full(yr) ? Math.round((sum(yr, 'mwh') / sum(yr, 'capMwh')) * 100) : null));
  ctMatched += keep.length;
}
// State totals: every Climate TRACE plant in the state, matched or not (tonnes CO2e in CT_YEAR).
const co2Totals = {};
for (const s of ctSources) {
  const code = stateIn(s.lon, s.lat) ?? nearestState(s.lon, s.lat);
  for (const k of ['IN', code].filter(Boolean)) co2Totals[k] = (co2Totals[k] ?? 0) + s.t;
}
const statesCo2 = Object.fromEntries(Object.entries(co2Totals).sort(([a], [b]) => a.localeCompare(b)).map(([c, v]) => [c, Math.round(v / 1000) * 1000]));
if (ctSources.length) {
  const all = ctSources.reduce((a, s) => a + s.t, 0);
  const used = plants.reduce((a, p) => a + (p.co2 ?? 0), 0);
  console.log(`Climate TRACE: ${ctMatched} of ${ctSources.length} plants matched to ${plants.filter((p) => p.co2).length} of ours (${Math.round((used / all) * 100)}% of the ${(all / 1e6).toFixed(0)} Mt CO2e); ${ctTrimmed} plants kept one match only`);
}

plants.sort((a, b) => b.mw - a.mw);

const sources = Object.fromEntries(Object.entries(TRACKERS).map(([fuel, tr]) => [fuel, {
  name: 'Global Energy Monitor', dataset: tr.dataset, release: tr.release, citation: tr.citation, url: tr.url, ...CC_BY,
}]));
sources.solarTz = TZ_SOURCE;
if (ctSources.length) sources.co2 = CT_SOURCE;

const out = {
  _note: 'Made by web/scripts/prepare-power-plants.mjs from seven Global Energy Monitor trackers (CC BY 4.0; solar rows flagged tz come from TransitionZero, CC BY-NC 4.0). Fixed places with nameplate capacity in MW, not live output. Units grouped into plants by GEM location ID. Shown: operating, construction, proposed; plants of 50 MW or more (all nuclear). co2 and statesCo2: Climate TRACE estimates for sources.co2.year (CC BY 4.0), tonnes CO2e.',
  sources,
  generatedAt: new Date().toISOString(),
  minMw: MIN_MW,
  plants,
  // State page panel: per state code (IN = all India), per fuel: [MW working, MW being built, MW planned, working plants].
  // Every plant the trackers list, of any size they cover (not only the map's 50 MW plants).
  states,
  statesTz,
  // Climate TRACE estimate, tonnes CO2e in sources.co2.year, all its fossil and biomass power plants in the state.
  ...(ctSources.length ? { statesCo2 } : {}),
};
writeFileSync(OUT, JSON.stringify(out));

const by = {};
for (const p of plants) {
  by[p.fuel] ??= { plants: 0, operating: 0, construction: 0, proposed: 0, mwOperating: 0 };
  by[p.fuel].plants++;
  by[p.fuel][p.status]++;
  by[p.fuel].mwOperating += p.mwOperating ?? 0;
}
console.log(`Wrote public/data/powerplants.json: ${plants.length} plants, ${Math.round(JSON.stringify(out).length / 1024)} KB`);
for (const [f, x] of Object.entries(by)) console.log(`  ${f}: ${x.plants} plants (${x.operating} operating, ${x.construction} construction, ${x.proposed} proposed), ${Math.round(x.mwOperating).toLocaleString('en-IN')} MW operating`);
if (noPlace.length) console.log(`  left out, no coordinates: ${noPlace.join('; ')}`);
const noSt = plants.filter((p) => !p.st);
if (noSt.length) console.log(`  no state code: ${noSt.map((p) => `${p.name} (${p.fuel})`).join('; ')}`);
