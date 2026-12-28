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
// 3. Keeps sources in India and the plumes tied to them. Only the sharp satellites (EMIT,
//    EnMAP, PRISMA, Landsat, Sentinel-2) tie a plume to a source; coarse Sentinel-5P/TROPOMI
//    plumes have no source and only approximate positions, so they are left out (owner's
//    choice, 28 Dec 2026).
// 4. Gives each source its state and district on our map (point-in-polygon on
//    web/public/data/india-districts.json; offshore sources get the nearest district and
//    the distance).
// 5. Writes web/public/data/methane.json: one row per source with its plumes, newest first.
//
// Terms (docs/methane-sources.md, checked 28 Dec 2026): CC BY-NC-SA 4.0, no commercial use;
// credit UNEP's IMEO with a link to the Eye on Methane platform and say what we changed.
// methane.json is therefore also CC BY-NC-SA 4.0.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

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
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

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
  if (previous?.sourceFileTime && previous.sources?.length) headers['If-Modified-Since'] = new Date(previous.sourceFileTime).toUTCString();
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

// ---------- unzip (central directory → local header → raw deflate) ----------

function unzip(buf, wanted) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a zip file');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Bad zip directory');
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (name !== wanted) continue;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    if (method === 0) return data.toString('utf8');
    if (method === 8) return inflateRawSync(data).toString('utf8');
    throw new Error(`Zip method ${method} not supported`);
  }
  throw new Error(`${wanted} not found in the zip`);
}

// ---------- CSV (quoted fields, commas and new lines inside quotes) ----------

function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const head = rows.shift();
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, k) => [h.trim(), (r[k] ?? '').trim()])));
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
const km = (lon1, lat1, lon2, lat2) => {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
};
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

// ---------- read and filter ----------

const plumes = parseCsv(unzip(zip, PLUMES));
const sources = parseCsv(unzip(zip, SOURCES));
console.log(`IMEO: ${plumes.length} plumes, ${sources.length} sources worldwide.`);

const SECTOR = { 'Oil and Gas': 'oilgas', Waste: 'waste', Steel: 'steel', 'Met Coal': 'coal', 'Thermal Coal': 'coal', 'Thermal and Met Coal': 'coal', Coal: 'coal' };
const sectorOf = (v) => SECTOR[v] ?? 'other';
const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const yesNo = (v) => (/^(yes|true)$/i.test(v) ? 1 : 0);

const bySource = new Map();
for (const p of plumes) {
  if (p.country !== COUNTRY || !p.source_id) continue;
  if (!bySource.has(p.source_id)) bySource.set(p.source_id, []);
  bySource.get(p.source_id).push(p);
}

const satellites = [];
const satIndex = (name) => {
  let i = satellites.indexOf(name);
  if (i < 0) i = satellites.push(name) - 1;
  return i;
};

let outside = 0;
const out = [];
for (const s of sources) {
  if (s.country !== COUNTRY) continue;
  const lat = num(s.lat);
  const lon = num(s.lon);
  if (lat == null || lon == null) continue;
  const where = districtOf(lon, lat);
  if (!where || where.km > OFFSHORE_KM) {
    outside++;
    continue;
  }
  const list = (bySource.get(s.source_id) ?? [])
    .map((p) => ({ t: Date.parse(p.plume_date_utc + (/[zZ]|[+-]\d\d:?\d\d$/.test(p.plume_date_utc) ? '' : 'Z')), p }))
    .filter((x) => !Number.isNaN(x.t))
    .sort((a, b) => b.t - a.t);
  if (!list.length) continue;
  const rates = list.map((x) => num(x.p.ch4_fluxrate)).filter((v) => v != null);
  out.push({
    id: s.source_id,
    lat: Math.round(lat * 1e5) / 1e5,
    lon: Math.round(lon * 1e5) / 1e5,
    st: where.s.st,
    district: where.s.name,
    ...(where.km ? { offshoreKm: Math.round(where.km) } : {}),
    sector: sectorOf(s.sector),
    type: s.source_type || null,
    persistency: num(s.persistency),
    persistencyCat: s.persistency_category ? s.persistency_category.toLowerCase() : null,
    status: s.emission_status || null,
    notified: s.notified || null,
    feedback: s.feedback || null,
    n: list.length,
    maxRate: rates.length ? Math.max(...rates) : null,
    // Each plume: [time UTC, satellite index, kg/h, kg/h uncertainty (1 standard deviation), wind east m/s, wind north m/s, 1 = notified]
    plumes: list.map(({ t, p }) => [
      iso(t),
      satIndex(p.satellite),
      num(p.ch4_fluxrate) == null ? null : Math.round(num(p.ch4_fluxrate)),
      num(p.ch4_fluxrate_std) == null ? null : Math.round(num(p.ch4_fluxrate_std)),
      num(p.wind_u),
      num(p.wind_v),
      yesNo(p.notified),
    ]),
  });
}
if (!out.length) {
  console.error('No India sources found; methane.json left unchanged.');
  process.exit(1);
}
// Biggest first: they get the room on the map first.
out.sort((a, b) => (b.maxRate ?? 0) - (a.maxRate ?? 0));

const result = {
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
    'Changed by India Monitor: only sources in India and the plumes tied to them (sharp satellites; Sentinel-5P/TROPOMI plumes left out), our state and district added, fields shortened.',
  satellites,
  plumeColumns: ['time', 'satellite', 'kgPerHour', 'kgPerHourSd', 'windEast', 'windNorth', 'notified'],
  sources: out,
};

// One source per line block, one plume per line: readable, small diffs.
const text = JSON.stringify(result, null, 1).replace(/\[\n\s+([^\[\]{}]*?)\n\s+\]/g, (_, inner) => `[${inner.replace(/,\n\s+/g, ',')}]`);
writeFileSync(outFile, text + '\n');
const bySector = out.reduce((m, s) => ((m[s.sector] = (m[s.sector] ?? 0) + 1), m), {});
console.log(
  `methane.json: ${out.length} sources (${Object.entries(bySector).map(([k, v]) => `${k} ${v}`).join(', ')}), ` +
    `${out.reduce((n, s) => n + s.n, 0)} plumes; ${outside} India sources too far outside our map.`,
);
