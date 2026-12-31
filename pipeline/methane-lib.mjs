// Pure helpers for pipeline/methane.mjs (no network, no files), so they can be tested:
// node --test pipeline/test/
//
// unzip()      one file out of a zip (central directory → local header → raw deflate)
// parseCsv()   quoted fields, commas and new lines inside quotes
// checkColumns() throws when IMEO's tables lose a column we read (a format change must
//               fail loudly, not quietly empty the layer)
// buildMethane() IMEO rows → the sources and coarse plumes written to methane.json

import { inflateRawSync } from 'node:zlib';

export function unzip(buf, wanted) {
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

export function parseCsv(text) {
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
  const head = (rows.shift() ?? []).map((h) => h.trim());
  const out = rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, k) => [h, (r[k] ?? '').trim()])));
  out.columns = head;
  return out;
}

/** The columns buildMethane() reads. */
export const PLUME_COLUMNS = ['source_id', 'satellite', 'plume_date_utc', 'lat', 'lon', 'notified', 'country', 'sector', 'detection_institution', 'ch4_fluxrate', 'ch4_fluxrate_std', 'wind_u', 'wind_v'];
export const SOURCE_COLUMNS = ['source_id', 'lon', 'lat', 'country', 'sector', 'source_type', 'persistency', 'persistency_category', 'emission_status', 'notified', 'feedback'];

export function checkColumns(rows, wanted, table) {
  const have = new Set(rows.columns ?? Object.keys(rows[0] ?? {}));
  const missing = wanted.filter((c) => !have.has(c));
  if (missing.length) throw new Error(`IMEO ${table} table changed: missing column(s) ${missing.join(', ')}`);
}

export const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
export const km = (lon1, lat1, lon2, lat2) => {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
};

const SECTOR = { 'Oil and Gas': 'oilgas', Waste: 'waste', Steel: 'steel', 'Met Coal': 'coal', 'Thermal Coal': 'coal', 'Thermal and Met Coal': 'coal', Coal: 'coal' };
export const sectorOf = (v) => SECTOR[v] ?? 'other';
const num = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const yesNo = (v) => (/^(yes|true)$/i.test(v) ? 1 : 0);
const timeOf = (v) => Date.parse(v + (/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? '' : 'Z'));
/** Coarse satellites: no source, positions only roughly right (pixels of about 7 km). */
export const isCoarse = (satellite) => /TROPOMI|Sentinel-5/i.test(satellite ?? '');

/**
 * How far a known site may be from a source for its name to be shown as the nearest
 * known site: plants and mines are tight; oil and gas fields are big and GEM puts them
 * at about their middle.
 */
export const NAME_KM = { steel: 2, coal: 5, oilgas: 5 };

/**
 * Version of what methane.mjs writes. Raise it whenever the job's output changes (new fields,
 * other rules), so the next run rebuilds methane.json even if IMEO's file has not changed.
 * 2: coarse plumes, site names, coal mine id and owner (31 Dec 2026).
 */
export const METHANE_FORMAT = 2;

/** Short fingerprint of the named sites a run used (names, positions, owners), to notice when they change. */
export function sitesKey(sites) {
  let h = 2166136261; // FNV-1a, 32 bit
  for (const sector of Object.keys(NAME_KM).sort()) {
    for (const x of sites[sector] ?? []) {
      const line = `${sector}|${x.id ?? ''}|${x.name}|${x.lat}|${x.lon}|${sector === 'coal' ? (x.owner ?? '') : ''}\n`;
      for (let i = 0; i < line.length; i++) h = Math.imul(h ^ line.charCodeAt(i), 16777619);
    }
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * @param o.plumes, o.sources  IMEO rows (parseCsv)
 * @param o.country            'India'
 * @param o.districtOf         (lon, lat) => { s: { name, st }, km } | null
 * @param o.offshoreKm         keep a point outside every district only this close to one
 * @param o.sites              { coal: [{name, lat, lon}], steel: [...], oilgas: [...] } named sites from our other layers
 */
export function buildMethane(o) {
  const { plumes, sources, country, districtOf, offshoreKm, sites = {} } = o;
  const bySource = new Map();
  const coarseRows = [];
  for (const p of plumes) {
    if (p.country !== country) continue;
    if (p.source_id) {
      if (!bySource.has(p.source_id)) bySource.set(p.source_id, []);
      bySource.get(p.source_id).push(p);
    } else if (isCoarse(p.satellite)) coarseRows.push(p);
  }

  const satellites = [];
  const satIndex = (name) => {
    let i = satellites.indexOf(name);
    if (i < 0) i = satellites.push(name) - 1;
    return i;
  };

  const nearestSite = (sector, lon, lat) => {
    const list = sites[sector];
    const limit = NAME_KM[sector];
    if (!list || !limit) return null;
    let best = null;
    for (const x of list) {
      if (x.lat == null || x.lon == null) continue;
      const d = km(lon, lat, x.lon, x.lat);
      if (d <= limit && (!best || d < best.km)) {
        best = { name: x.name, km: Math.round(d * 10) / 10, layer: sector === 'steel' ? 'industry' : sector };
        // Coal mines: the mine's id (so the card can open it on the Coal layer) and its owner.
        if (sector === 'coal') Object.assign(best, x.id ? { id: x.id } : {}, x.owner ? { owner: x.owner } : {});
      }
    }
    return best;
  };

  let outside = 0;
  const out = [];
  for (const s of sources) {
    if (s.country !== country) continue;
    const lat = num(s.lat);
    const lon = num(s.lon);
    if (lat == null || lon == null) continue;
    const where = districtOf(lon, lat);
    if (!where || where.km > offshoreKm) {
      outside++;
      continue;
    }
    const list = (bySource.get(s.source_id) ?? [])
      .map((p) => ({ t: timeOf(p.plume_date_utc), p }))
      .filter((x) => !Number.isNaN(x.t))
      .sort((a, b) => b.t - a.t);
    if (!list.length) continue;
    const rates = list.map((x) => num(x.p.ch4_fluxrate)).filter((v) => v != null);
    const sector = sectorOf(s.sector);
    const site = nearestSite(sector, lon, lat);
    out.push({
      id: s.source_id,
      lat: Math.round(lat * 1e5) / 1e5,
      lon: Math.round(lon * 1e5) / 1e5,
      st: where.s.st,
      district: where.s.name,
      ...(where.km ? { offshoreKm: Math.round(where.km) } : {}),
      sector,
      type: s.source_type || null,
      ...(site ? { site } : {}),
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
  // Biggest first: they get the room on the map first.
  out.sort((a, b) => (b.maxRate ?? 0) - (a.maxRate ?? 0));

  // Coarse plumes (Sentinel-5P/TROPOMI): no source; kept as their own list for the
  // "rough areas" switch. [time UTC, lat, lon, kg/h or null, sector, state, detected by]
  const coarseSectors = [];
  const institutions = [];
  const idx = (arr, v) => {
    let i = arr.indexOf(v);
    if (i < 0) i = arr.push(v) - 1;
    return i;
  };
  let coarseOutside = 0;
  const coarse = [];
  for (const p of coarseRows) {
    const lat = num(p.lat);
    const lon = num(p.lon);
    const t = timeOf(p.plume_date_utc);
    if (lat == null || lon == null || Number.isNaN(t)) continue;
    const where = districtOf(lon, lat);
    if (!where || where.km > offshoreKm) {
      coarseOutside++;
      continue;
    }
    const r = num(p.ch4_fluxrate);
    coarse.push([iso(t), Math.round(lat * 1e3) / 1e3, Math.round(lon * 1e3) / 1e3, r == null ? null : Math.round(r), idx(coarseSectors, sectorOf(p.sector)), where.s.st, idx(institutions, p.detection_institution || '–')]);
  }
  coarse.sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0));
  return { sources: out, satellites, outside, coarse, coarseSectors, institutions, coarseOutside };
}
