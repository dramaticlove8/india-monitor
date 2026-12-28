// Floods and cyclones job: GDACS cyclone tracks and flood events near India, plus official
// flood alerts from SACHET (NDMA) → web/public/data/floods.json
//
//   node pipeline/floods.mjs                       read GDACS and SACHET and write the file
//   node pipeline/floods.mjs --offline <dir> [--out <file>] [--now <ISO time>]
//        test on files already on disk: <dir>/rss_tc.xml, <dir>/rss_fl.xml, <dir>/geom-<eventid>.json,
//        and CAP files in <dir>/cap/ (all optional)
//
// What it does, step by step:
//   1. GDACS (EU Joint Research Centre): reads the 7-day cyclone and flood lists. Keeps events whose
//      box touches the area around India (BOX) and that were still going in the last 2 days.
//   2. For each cyclone kept: reads its map data from the GDACS geometry service: track (past and
//      forecast, by strength), track points with times, forecast cone, and the areas with winds of
//      60/90/120 km/h. Shapes are rounded and simplified so the file stays small.
//   3. SACHET: reads the same all-India list of official alerts as the weather and ports jobs, and the
//      same CAP files (pipeline/.cache/cap/, normally already fetched by the weather job). Keeps flood
//      alerts (flood, flash flood, inundation, dam water release, cloudburst, glacial lake outburst)
//      that are "Actual", for the public, and not expired; the weather layer leaves these out on purpose.
//      Avalanche and landslide alerts are kept too (kind "avalanche" / "landslide"), for their own marker.
//      Text is copied exactly as issued, with issuer, link and end time.
//   4. If GDACS cannot be read, the cyclones and floods from the last run are kept (and marked); same
//      for SACHET's alerts. If both fail, the job fails and the old file stays.
//
// Terms: docs/flood-sources.md. GDACS = CC BY 4.0, credit GDACS; its alerts are automatic and not
// official warnings, so the site says to follow IMD and state warnings. Node 20+ built-ins only.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const GDACS = {
  name: 'GDACS, Global Disaster Alert and Coordination System (European Union)',
  url: 'https://www.gdacs.org/',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  terms: 'https://www.gdacs.org/About/termofuse.aspx',
};
const SACHET = { name: 'SACHET, National Disaster Management Authority (official CAP alerts)', url: 'https://sachet.ndma.gov.in/' };
const TC_FEED = 'https://www.gdacs.org/xml/rss_tc_7d.xml';
const FL_FEED = 'https://www.gdacs.org/xml/rss_fl_7d.xml';
const GEOM_URL = (id, ep) => `https://www.gdacs.org/gdacsapi/api/polygons/getgeometry?eventtype=TC&eventid=${id}&episodeid=${ep}`;
const SACHET_LIST = 'https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml';
const CAP_URL = (n) => `https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=${n}`;
const USER_AGENT = 'IndiaMonitor-floods/0.1 (+https://github.com/dramaticlove8/india-monitor)';
const CACHE = new URL('pipeline/.cache/cap/', ROOT);
const LGD_MAP = new URL('web/map-source/lgd/lgd-to-map.json', ROOT);
const LGD_CSV = new URL('web/map-source/lgd/lgd-districts.csv', ROOT);

/** Area around India: [lon min, lat min, lon max, lat max]. Bay of Bengal, Arabian Sea, neighbours. */
const BOX = [55, 0, 100, 38];
/** Floods: only in India and its neighbours (GDACS's first country code), inside BOX. */
const NEAR_COUNTRIES = new Set(['IND', 'PAK', 'NPL', 'BGD', 'BTN', 'LKA', 'MMR', 'MDV', 'AFG', 'CHN']);
/** An event that ended more than this long ago is left out. */
const ENDED_MS = 2 * 24 * 3600_000;
/** Flood alerts from SACHET: checked against the event name and the headline. */
const FLOOD = /flood|inundat|water release|release of water|dam (?:break|burst|breach|overflow)|cloud ?burst|glacial lake|glof|बाढ़|जलभराव/i;
/** Avalanche and landslide alerts (user's choice, 28 Dec 2026): shown with their own marker. */
const AVALANCHE = /avalanche|हिमस्खलन/i;
const LANDSLIDE = /land ?slide|mud ?slide|debris flow|भूस्खलन/i;
/** Which hazard an alert is about: the event name decides first, then the headline. */
function kindOf(alert) {
  for (const words of [[alert.event.en, alert.event.hi], [alert.text.en, alert.text.hi]].map((w) => w.filter(Boolean).join(' '))) {
    if (AVALANCHE.test(words)) return 'avalanche';
    if (LANDSLIDE.test(words)) return 'landslide';
    if (FLOOD.test(words)) return 'flood';
  }
  return null;
}

// ---------- command line

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const fileUrl = (p) => new URL(`file:///${p.replace(/\\/g, '/')}`);
const offlineDir = opt('--offline') ? fileUrl(opt('--offline').replace(/\\/g, '/').replace(/\/?$/, '/')) : null;
const outFile = opt('--out') ? fileUrl(opt('--out')) : new URL('web/public/data/floods.json', ROOT);
const now = opt('--now') ? new Date(opt('--now')) : new Date();

// ---------- small helpers

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DEVANAGARI = /[\u0900-\u097F]/;
function decode(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&')
    .trim();
}
function tags(xml, name) {
  const re = new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${name}>`, 'g');
  return [...xml.matchAll(re)].map((m) => m[1]);
}
const tag = (xml, name) => {
  const v = tags(xml, name)[0];
  return v === undefined ? '' : decode(v);
};
/** An attribute of the first <prefix:name …> tag. */
const attr = (xml, name, a) => (xml.match(new RegExp(`<(?:\\w+:)?${name}\\s[^>]*\\b${a}="([^"]*)"`)) ?? [])[1];
const tidyName = (s) => s.replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
function byScript(values) {
  const out = {};
  for (const v of values) {
    if (!v) continue;
    out[DEVANAGARI.test(v) ? 'hi' : 'en'] ??= v;
  }
  return Object.keys(out).length ? out : undefined;
}
const iso = (s) => {
  const t = Date.parse(s);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');
};
const r2 = (v) => Math.round(v * 100) / 100;

async function get(url, { json = false } = {}) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return json ? res.json() : res.text();
}
function readOffline(name, json = false) {
  const f = new URL(name, offlineDir);
  if (!existsSync(f)) return null;
  const s = readFileSync(f, 'utf8');
  return json ? JSON.parse(s) : s;
}

// ---------- shapes

/** Douglas–Peucker on [lon, lat] points; tolerance in degrees. */
function simplify(pts, tol) {
  if (pts.length <= 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1e-9;
    let far = -1;
    let farD = tol;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / len;
      if (d > farD) (farD = d), (far = i);
    }
    if (far >= 0) {
      keep[far] = 1;
      stack.push([a, far], [far, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
/** Polygon or MultiPolygon → list of outer rings, rounded and simplified. Holes are dropped. */
function rings(geom, tol = 0.03) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
  return polys
    .map((p) => {
      // A closed ring starts and ends on the same point: simplify it open, then close it again.
      const open = p[0].slice(0, -1).map(([x, y]) => [r2(x), r2(y)]);
      const half = Math.floor(open.length / 2);
      const r = [...simplify(open.slice(0, half + 1), tol), ...simplify(open.slice(half), tol).slice(1)];
      return [...r, r[0]];
    })
    .filter((r) => r.length >= 4);
}
function centroid(ring) {
  let x = 0;
  let y = 0;
  for (const [a, b] of ring) (x += a), (y += b);
  return [r2(x / ring.length), r2(y / ring.length)];
}

// ---------- GDACS lists

function readItems(xml) {
  return tags(xml, 'item').map((it) => {
    const bbox = tag(it, 'bbox').split(/\s+/).map(Number);
    const [lat, lon] = tag(it, 'point').split(/\s+/).map(Number);
    return {
      type: tag(it, 'eventtype'),
      id: +tag(it, 'eventid'),
      episode: +tag(it, 'episodeid'),
      name: tag(it, 'eventname') || undefined,
      alert: tag(it, 'alertlevel') || undefined,
      title: tag(it, 'title'),
      description: tag(it, 'description'),
      from: iso(tag(it, 'fromdate')),
      to: iso(tag(it, 'todate')),
      updated: iso(tag(it, 'datemodified')),
      current: tag(it, 'iscurrent') === 'true',
      countries: tag(it, 'country') || undefined,
      iso3: tag(it, 'iso3') || undefined,
      severityKmh: Number(attr(it, 'severity', 'value')) || undefined,
      severityText: tag(it, 'severity') || undefined,
      population: tag(it, 'population') || undefined,
      lat,
      lon,
      bbox: bbox.length === 4 && bbox.every(Number.isFinite) ? bbox : [lon, lon, lat, lat],
      url: `https://www.gdacs.org/report.aspx?eventtype=${tag(it, 'eventtype')}&eventid=${tag(it, 'eventid')}`,
    };
  });
}
/** Still going, or ended in the last 2 days (and already started, for tests with --now). */
const recent = (e) => (!e.to || Date.parse(e.to) >= now.getTime() - ENDED_MS) && (!e.from || Date.parse(e.from) <= now.getTime());
/** GDACS's point (a cyclone's latest position, a flood's centre) is inside BOX. */
const near = (e) => e.lon >= BOX[0] && e.lon <= BOX[2] && e.lat >= BOX[1] && e.lat <= BOX[3];

/** GDACS geometry for one cyclone → track, points, cone and wind areas. */
function cycloneShape(geo, item) {
  const year = (item.from ?? now.toISOString()).slice(0, 4);
  const segments = [];
  const points = [];
  let cone = [];
  const wind = [];
  for (const f of geo.features ?? []) {
    const p = f.properties ?? {};
    const g = f.geometry;
    if (!g) continue;
    const cls = String(p.Class ?? '');
    const label = String(p.polygonlabel ?? '');
    if (g.type === 'LineString' && /^Line_/.test(cls)) {
      const c = g.coordinates.map(([x, y]) => [r2(x), r2(y)]);
      if (c.length >= 2) segments.push({ c, cat: label || undefined, forecast: p.forecast === true });
    } else if (/^Point_Polygon_Point_/.test(cls)) {
      // Each track point is a small circle drawn as a polygon; "01/11 06:00 UTC" = day/month time.
      const r = rings(g, 0)[0];
      const m = label.match(/(\d{2})\/(\d{2}) (\d{2}):(\d{2})/);
      if (r && m) points.push({ at: centroid(r), t: `${year}-${m[2]}-${m[1]}T${m[3]}:${m[4]}:00Z`, n: +cls.split('_').pop() });
    } else if (cls === 'Poly_Cones') {
      cone = rings(g, 0.04);
    } else if (/^Poly_(Green|Orange|Red)$/.test(cls) && /^\d+ km\/h$/.test(label)) {
      wind.push({ kmh: parseInt(label, 10), rings: rings(g, 0.04) });
    }
  }
  points.sort((a, b) => a.n - b.n);
  // A track that runs over New Year: a point earlier than the first one is in the next year.
  for (let i = 1; i < points.length; i++) {
    if (points[i].t < points[i - 1].t) points[i].t = points[i].t.replace(/^\d{4}/, String(+year + 1));
  }
  // Which points are forecasts: those that only lie on forecast segments.
  const key = ([x, y]) => `${x},${y}`;
  const onActual = new Set(segments.filter((s) => !s.forecast).flatMap((s) => s.c.map(key)));
  const onForecast = new Set(segments.filter((s) => s.forecast).flatMap((s) => s.c.map(key)));
  // Points sit on the line ends only roughly (their circles are drawn around them), so match by nearest end.
  const ends = segments.flatMap((s) => s.c.map((c) => ({ c, forecast: s.forecast && !onActual.has(key(c)) && onForecast.has(key(c)) })));
  const track = points.map((pt) => {
    let best = null;
    let bestD = Infinity;
    for (const e of ends) {
      const d = Math.hypot(e.c[0] - pt.at[0], e.c[1] - pt.at[1]);
      if (d < bestD) (bestD = d), (best = e);
    }
    return { lon: pt.at[0], lat: pt.at[1], t: pt.t, forecast: best && bestD < 0.3 ? best.forecast : false };
  });
  // Where it is now: the last point that is not a forecast (else GDACS's own point).
  const actual = track.filter((p) => !p.forecast);
  const pos = actual.length ? actual[actual.length - 1] : { lon: item.lon, lat: item.lat, t: item.updated };
  wind.sort((a, b) => a.kmh - b.kmh);
  return { segments, track, cone, wind, pos: { lon: pos.lon, lat: pos.lat, t: pos.t } };
}

async function gdacs() {
  const tcXml = offlineDir ? readOffline('rss_tc.xml') ?? '' : await get(TC_FEED);
  const flXml = offlineDir ? readOffline('rss_fl.xml') ?? '' : await get(FL_FEED);
  if (!offlineDir && (!/<item>/.test(tcXml) && !/<channel>/.test(tcXml))) throw new Error('GDACS cyclone list looks empty or broken');
  const tcs = readItems(tcXml).filter((e) => e.type === 'TC' && near(e) && recent(e));
  const fls = readItems(flXml).filter((e) => e.type === 'FL' && near(e) && NEAR_COUNTRIES.has(e.iso3 ?? '') && recent(e));
  const cyclones = [];
  for (const e of tcs) {
    let shape = { segments: [], track: [], cone: [], wind: [], pos: { lon: e.lon, lat: e.lat, t: e.updated } };
    try {
      const geo = offlineDir ? readOffline(`geom-${e.id}.json`, true) : await get(GEOM_URL(e.id, e.episode), { json: true });
      if (geo) shape = cycloneShape(geo, e);
      if (!offlineDir) await sleep(500);
    } catch (err) {
      console.warn(`  cyclone ${e.name ?? e.id}: no track (${err.message})`);
    }
    const { bbox, type, title, lat, lon, ...rest } = e;
    cyclones.push({ ...rest, ...shape });
  }
  const floods = fls.map(({ bbox, type, name, severityKmh, severityText, ...rest }) => rest);
  console.log(`GDACS: ${cyclones.length} cyclone(s), ${floods.length} flood event(s) near India`);
  return { cyclones, floods };
}

// ---------- SACHET flood alerts (same list and CAP cache as pipeline/weather-warnings.mjs)

const lgdToMap = JSON.parse(readFileSync(LGD_MAP, 'utf8'));
const lgdNames = new Map(
  readFileSync(LGD_CSV, 'utf8').trim().split(/\r?\n/).slice(1).map((line) => {
    const cells = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, ''));
    return [+cells[2], cells[3]];
  }),
);

function parseCap(xml, numericId) {
  const identifier = tag(xml, 'identifier');
  const infos = tags(xml, 'info');
  if (!identifier || infos.length === 0) return null;
  const first = infos[0];
  const refParts = tag(xml, 'references').split(/[\s,]+/).filter(Boolean);
  const sender = tidyName(tag(xml, 'sender'));
  const originator = refParts.length >= 3 ? tidyName(refParts[0]) : '';
  const codes = new Set();
  for (const info of infos) for (const g of tags(info, 'geocode')) if (/LGD/i.test(tag(g, 'valueName'))) codes.add(+tag(g, 'value'));
  const districts = [];
  const seen = new Set();
  const unmapped = [];
  for (const c of codes) {
    const d = lgdToMap[c];
    if (d) {
      const k = d.join('|');
      if (!seen.has(k)) districts.push(d), seen.add(k);
    } else {
      unmapped.push(lgdNames.get(c) ?? `LGD ${c}`);
    }
  }
  const num = numericId ?? (identifier.match(/(\d{8,})/) ?? [])[1];
  return {
    identifier,
    status: tag(xml, 'status'),
    msgType: tag(xml, 'msgType'),
    scope: tag(xml, 'scope'),
    sent: tag(xml, 'sent'),
    sender,
    originator: originator || sender,
    original: refParts.length >= 3 ? refParts[1] : '',
    alert: {
      id: identifier,
      severity: tag(first, 'severity') || undefined,
      event: byScript(infos.map((i) => tag(i, 'event'))) ?? { en: '' },
      text: byScript(infos.map((i) => tag(i, 'headline'))) ?? { en: '' },
      description: byScript(infos.map((i) => tag(i, 'description'))),
      instruction: byScript(infos.map((i) => tag(i, 'instruction'))),
      issuedBy: originator && originator !== sender ? `${originator}, via ${sender}` : sender || originator,
      url: num ? CAP_URL(num) : SACHET.url,
      issuedAt: tag(xml, 'sent'),
      validFrom: tag(first, 'effective') || tag(first, 'onset') || tag(xml, 'sent'),
      expiresAt: tag(first, 'expires'),
      areaDesc: tag(first, 'areaDesc') || undefined,
      districts,
      ...(unmapped.length ? { unmappedDistricts: unmapped } : {}),
    },
  };
}

async function sachetFiles() {
  if (offlineDir) {
    const dir = new URL('cap/', offlineDir);
    if (!existsSync(dir)) return [];
    const { readdirSync } = await import('node:fs');
    return readdirSync(dir).filter((f) => f.endsWith('.xml')).map((f) => ({ xml: readFileSync(new URL(f, dir), 'utf8'), id: f.replace(/\.xml$/, '') }));
  }
  const list = await get(SACHET_LIST);
  const ids = [...new Set([...list.matchAll(/FetchXMLFile\?identifier=(\d+)/g)].map((m) => m[1]))];
  if (ids.length === 0) throw new Error('SACHET list had no alerts');
  mkdirSync(CACHE, { recursive: true });
  const out = [];
  let fetched = 0;
  for (const id of ids) {
    const file = new URL(`${id}.xml`, CACHE);
    let xml;
    if (existsSync(file)) {
      xml = readFileSync(file, 'utf8');
    } else {
      try {
        xml = await get(CAP_URL(id));
        if (!/<(?:\w+:)?alert[\s>]/.test(xml)) throw new Error('not a CAP alert');
        writeFileSync(file, xml);
        fetched++;
        await sleep(300); // be gentle with the government server
      } catch (err) {
        console.warn(`  skipped ${id}: ${err.message}`);
        continue;
      }
    }
    out.push({ xml, id });
  }
  console.log(`SACHET list: ${ids.length} alerts (${fetched} new files fetched, rest from cache)`);
  return out;
}

async function sachet() {
  const parsed = (await sachetFiles()).map(({ xml, id }) => parseCap(xml, id)).filter(Boolean);
  const latest = new Map();
  for (const a of parsed.sort((x, y) => new Date(x.sent) - new Date(y.sent))) latest.set(`${a.original || a.identifier}|${a.sender}`, a);
  const kept = [];
  for (const a of latest.values()) {
    if (a.status !== 'Actual' || (a.scope && a.scope !== 'Public') || a.msgType === 'Cancel') continue;
    const kind = kindOf(a.alert);
    if (!kind) continue;
    a.alert = { kind, ...a.alert };
    const exp = Date.parse(a.alert.expiresAt);
    if (Number.isNaN(exp) || exp <= now.getTime()) continue;
    if (Date.parse(a.alert.issuedAt) > now.getTime()) continue; // only for tests with --now
    if (a.alert.districts.length === 0 && !a.alert.unmappedDistricts) continue;
    kept.push(a);
  }
  // Same warning from IMD/CWC directly and via the state agency: keep the newest copy.
  const unique = new Map();
  for (const a of kept) {
    const k = [a.originator, (a.alert.event.en ?? a.alert.event.hi ?? '').toLowerCase(), a.alert.districts.map((d) => d.join('|')).sort().join(',')].join('#');
    const prev = unique.get(k);
    if (!prev || a.alert.issuedAt > prev.alert.issuedAt) unique.set(k, a);
  }
  const alerts = [...unique.values()].map((a) => a.alert).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  const n = (k) => alerts.filter((a) => a.kind === k).length;
  console.log(`SACHET: ${n('flood')} flood, ${n('avalanche')} avalanche, ${n('landslide')} landslide alert(s) active`);
  return alerts;
}

// ---------- main

const old = existsSync(outFile) ? JSON.parse(readFileSync(outFile, 'utf8')) : null;
const out = {
  generatedAt: now.toISOString().replace(/\.\d+Z$/, 'Z'),
  sample: false,
  box: BOX,
  sources: {
    gdacs: { ...GDACS, ok: true },
    sachet: { ...SACHET, ok: true },
  },
  cyclones: [],
  floods: [],
  alerts: [],
};
let failures = 0;
try {
  Object.assign(out, await gdacs());
} catch (err) {
  failures++;
  console.error(`GDACS failed: ${err.message}. Keeping the last cyclones and floods.`);
  out.sources.gdacs.ok = false;
  out.cyclones = old?.cyclones ?? [];
  out.floods = old?.floods ?? [];
}
try {
  out.alerts = await sachet();
} catch (err) {
  failures++;
  console.error(`SACHET failed: ${err.message}. Keeping the last alerts that have not ended.`);
  out.sources.sachet.ok = false;
  out.alerts = (old?.alerts ?? []).filter((a) => Date.parse(a.expiresAt) > now.getTime());
}
if (failures === 2) {
  console.error('Both sources failed: the old file is kept.');
  process.exit(1);
}
// One line per cyclone, flood and alert keeps the file small and readable.
const { cyclones, floods, alerts, ...head } = out;
const list = (name, rows, last = false) => `"${name}": [${rows.length ? `\n${rows.map((r) => ` ${JSON.stringify(r)}`).join(',\n')}\n` : ''}]${last ? '' : ','}`;
writeFileSync(outFile, `${JSON.stringify(head, null, 1).replace(/\n}$/, ',')}\n${list('cyclones', cyclones)}\n${list('floods', floods)}\n${list('alerts', alerts, true)}\n}\n`);
console.log(`Wrote ${decodeURIComponent(outFile.pathname)}: ${cyclones.length} cyclones, ${floods.length} floods, ${alerts.length} alerts`);
