// Methane plumes over India, seen by satellites, from UNEP's International Methane
// Emissions Observatory (IMEO), Methane Alert and Response System (MARS), as published
// on its "Eye on Methane" data platform: https://methanedata.unep.org/download-dataset
//
//   node pipeline/methane.mjs
//   node pipeline/methane.mjs --zip <file> [--file-time <iso>] [--out <file>] [--now <iso>]
//     (offline, from a saved zip; --file-time = the zip's Last-Modified time, so the next live
//     run downloads only a newer file)
//
// 1. Downloads IMEO's public "Sources and plumes (CSV)" zip (about 12 MB, no key, no sign-up),
//    but only when it has changed: the request carries the Last-Modified time of the copy we
//    used last time (kept in methane.json), so an unchanged file costs one tiny 304 answer.
// 2. Unzips it with Node's own zlib (no packages) and reads the plumes and sources tables.
// 3. Checks the tables still have every column we read (a format change fails the step,
//    keeping the last methane.json), then keeps sources in India and the plumes tied to them
//    (sharp satellites: EMIT, EnMAP, PRISMA, Landsat, Sentinel-2). Coarse Sentinel-5P/TROPOMI
//    plumes have no source and only approximate positions; they go in their own list
//    ("coarse"), shown only on the layer's "rough areas" switch (owner's choice, 29 Dec 2026).
//    Each source gets the nearest known site (coal mine, steel plant, oil or gas field) from
//    our other layers' GEM data when one is close (methane-lib.mjs NAME_KM).
// 4. Gives each source its state and district on our map (point-in-polygon on
//    web/public/data/india-districts.json; offshore sources get the nearest district and
//    the distance).
// 5. Writes web/public/data/methane.json: one row per source with its plumes, newest first.
//
// Terms (docs/methane-sources.md, checked 28 Dec 2026): CC BY-NC-SA 4.0, no commercial use;
// credit UNEP's IMEO with a link to the Eye on Methane platform and say what we changed.
// methane.json is therefore also CC BY-NC-SA 4.0.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { buildMethane, checkColumns, iso, km, METHANE_FORMAT, parseCsv, PLUME_COLUMNS, SOURCE_COLUMNS, sitesKey, unzip } from './methane-lib.mjs';

const ZIP_URL = 'https://unepazeconomyadlsstorage.blob.core.windows.net/public/unep_methanedata_detected_plumes_csv.zip';
const PLUMES = 'unep_methanedata_detected_plumes.csv';
const SOURCES = 'unep_methanedata_detected_sources.csv';
const ROOT = new URL('..', import.meta.url);
const DISTRICTS = new URL('web/public/data/india-districts.json', ROOT);
const USER_AGENT = 'IndiaMonitor-methane/0.1 https://github.com/dramaticlove8/india-monitor';
const COUNTRY = 'India';
const OFFSHORE_KM = 250; // a source outside every district but this close to one is kept (offshore platforms)

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const zipFile = opt('--zip');
const now = opt('--now') ? Date.parse(opt('--now')) : Date.now();
const outFile = opt('--out') ?? new URL('web/public/data/methane.json', ROOT);

// ---------- named sites from our other layers (GEM trackers, CC BY 4.0) ----------

const readJson = (name) => {
  try {
    return JSON.parse(readFileSync(new URL(`web/public/data/${name}`, ROOT), 'utf8'));
  } catch {
    return null;
  }
};
const coalData = readJson('coal.json');
const industryData = readJson('industry.json');
const oilGasData = readJson('oil-gas.json');
const sites = {
  coal: coalData?.mines ?? [],
  steel: (industryData?.plants ?? []).filter((p) => p.sector === 'steel'),
  oilgas: oilGasData?.sites ?? [],
};

// ---------- get the zip (only when it changed) ----------

let previous = null;
try {
  if (existsSync(outFile)) previous = JSON.parse(readFileSync(outFile, 'utf8'));
} catch {
  previous = null;
}

let zip;
let lastModified = null;
if (zipFile) {
  zip = readFileSync(zipFile);
  if (opt('--file-time')) lastModified = iso(Date.parse(opt('--file-time')));
} else {
  const headers = { 'User-Agent': USER_AGENT };
  // Skip an unchanged IMEO file only when our last file was written by this version of the job
  // (METHANE_FORMAT) from the same named sites: after a change to the job or to the coal,
  // industry or oil and gas files, the zip is read again in full so methane.json catches up.
  const same = previous?.formatVersion === METHANE_FORMAT && previous?.sitesKey === sitesKey(sites);
  if (same && previous.sourceFileTime && previous.sources?.length) headers['If-Modified-Since'] = new Date(previous.sourceFileTime).toUTCString();
  else if (previous) console.log('methane.json is from an older job version or other named sites: reading the IMEO file in full.');
  const res = await fetch(ZIP_URL, { headers });
  if (res.status === 304) {
    console.log(`IMEO file unchanged since ${previous.sourceFileTime}; methane.json left as it is.`);
    process.exit(0);
  }
  if (!res.ok) {
    console.error(`IMEO download failed: HTTP ${res.status}. methane.json left unchanged.`);
    process.exit(1);
  }
  zip = Buffer.from(await res.arrayBuffer());
  const lm = res.headers.get('last-modified');
  lastModified = lm ? iso(Date.parse(lm)) : null;
  console.log(`Downloaded IMEO zip: ${(zip.length / 1e6).toFixed(1)} MB, last changed ${lastModified ?? 'unknown'}.`);
}

// ---------- districts: decode the TopoJSON once, then point-in-polygon ----------

const dist = JSON.parse(readFileSync(DISTRICTS, 'utf8'));
const topo = dist.topo;
const [scx, scy] = topo.transform.scale;
const [trx, try_] = topo.transform.translate;
const arcs = topo.arcs.map((arc) => {
  let x = 0;
  let y = 0;
  return arc.map(([dx, dy]) => {
    x += dx;
    y += dy;
    return [x * scx + trx, y * scy + try_];
  });
});
const arcPoints = (i) => (i >= 0 ? arcs[i] : arcs[~i].slice().reverse());
const ring = (ids) => ids.flatMap((i, k) => (k ? arcPoints(i).slice(1) : arcPoints(i)));
const shapes = topo.objects.districts.geometries.map((g, i) => {
  const polys = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : [];
  const rings = polys.flatMap((q) => q.map(ring));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const [x, y] of r) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const [name, st] = dist.labels[i];
  return { name, st, rings, box: [x0, y0, x1, y1] };
});

function inRings(rings, x, y) {
  let inside = false; // even-odd over all rings, so holes work
  for (const r of rings) {
    for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
      const [xa, ya] = r[a];
      const [xb, yb] = r[b];
      if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) inside = !inside;
    }
  }
  return inside;
}
/** The district the point is in, or the nearest one (by border point) with the distance in km. */
function districtOf(lon, lat) {
  for (const s of shapes) {
    const [x0, y0, x1, y1] = s.box;
    if (lon < x0 || lon > x1 || lat < y0 || lat > y1) continue;
    if (inRings(s.rings, lon, lat)) return { s, km: 0 };
  }
  let best = null;
  for (const s of shapes) for (const r of s.rings) for (const [x, y] of r) {
    const d = km(lon, lat, x, y);
    if (!best || d < best.km) best = { s, km: d };
  }
  return best;
}

// ---------- read, check and filter ----------

const plumes = parseCsv(unzip(zip, PLUMES));
const sources = parseCsv(unzip(zip, SOURCES));
checkColumns(plumes, PLUME_COLUMNS, 'plumes');
checkColumns(sources, SOURCE_COLUMNS, 'sources');
console.log(`IMEO: ${plumes.length} plumes, ${sources.length} sources worldwide.`);

const built = buildMethane({ plumes, sources, country: COUNTRY, districtOf, offshoreKm: OFFSHORE_KM, sites });
const out = built.sources;
const outside = built.outside;
if (!out.length) {
  console.error('No India sources found; methane.json left unchanged.');
  process.exit(1);
}

const result = {
  formatVersion: METHANE_FORMAT,
  sitesKey: sitesKey(sites),
  generatedAt: iso(now),
  sourceFileTime: lastModified ?? previous?.sourceFileTime ?? null,
  source: {
    name: 'UNEP International Methane Emissions Observatory (IMEO)',
    dataset: 'Methane Alert and Response System (MARS) plumes and sources, Eye on Methane data platform',
    url: 'https://methanedata.unep.org/',
    download: 'https://methanedata.unep.org/download-dataset',
    dictionary: 'https://methanedata.unep.org/dict-mars-plumes',
    terms: 'https://methanedata.unep.org/terms-of-use',
    licence: 'CC BY-NC-SA 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
  },
  changes:
    'Changed by India Monitor: only India; sources with the plumes tied to them (sharp satellites) and, separately, coarse Sentinel-5P/TROPOMI plumes; our state and district added; nearest known site from our other layers (GEM trackers) where one is close; fields shortened.',
  satellites: built.satellites,
  plumeColumns: ['time', 'satellite', 'kgPerHour', 'kgPerHourSd', 'windEast', 'windNorth', 'notified'],
  sources: out,
  sitesSource: 'Nearest known sites: Global Energy Monitor trackers (coal mines, steel plants, oil and gas fields), CC BY 4.0, as used by India Monitor\'s coal, industry and oil and gas layers.',
  coarseColumns: ['time', 'lat', 'lon', 'kgPerHour', 'sector', 'state', 'detectedBy'],
  coarseSectors: built.coarseSectors,
  coarseInstitutions: built.institutions,
  coarse: built.coarse,
};

// One source per line block, one plume per line: readable, small diffs.
const text = JSON.stringify(result, null, 1).replace(/\[\n\s+([^\[\]{}]*?)\n\s+\]/g, (_, inner) => `[${inner.replace(/,\n\s+/g, ',')}]`);
writeFileSync(outFile, text + '\n');
const bySector = out.reduce((m, s) => ((m[s.sector] = (m[s.sector] ?? 0) + 1), m), {});
console.log(
  `methane.json: ${out.length} sources (${Object.entries(bySector).map(([k, v]) => `${k} ${v}`).join(', ')}), ` +
    `${out.reduce((n, s) => n + s.n, 0)} plumes, ${out.filter((s) => s.site).length} with a nearest known site; ` +
    `${built.coarse.length} coarse TROPOMI plumes; ${outside} sources and ${built.coarseOutside} coarse plumes too far outside our map.`,
);
