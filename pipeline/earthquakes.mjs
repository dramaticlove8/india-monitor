// Earthquakes job: recent quakes in and around India → web/public/data/earthquakes.json
//
//   node pipeline/earthquakes.mjs                 read the USGS feed live and write the file
//   node pipeline/earthquakes.mjs --offline <file> [--out <file>] [--now <ISO time>]
//                                                 test on a feed file already on disk
//
// Source (terms checked on its own pages, 28 Dec 2026; full notes in docs/earthquake-sources.md):
//   - U.S. Geological Survey (USGS) real-time GeoJSON feed, quakes of magnitude 2.5 and up
//     in the last 30 days, updated every minute. "USGS-authored or produced data and
//     information are considered to be in the U.S. Public Domain"; USGS asks for credit
//     (usgs.gov/information-policies-and-instructions/copyrights-and-credits).
//     USGS says automated applications should use these feeds rather than its search API.
//   - INCOIS (Indian National Centre for Ocean Information Services), India's tsunami warning
//     centre: its "API/RSS Feeds" file of quakes it assessed in the last 90 days, and the
//     newest bulletin for recent ones. INCOIS's disclaimer forbids only commercial
//     reproduction; bulletins are copied exactly as issued, with credit. If INCOIS cannot be
//     read, the tsunami part of the last earthquakes.json is kept and the quakes still update.
//   - India's National Center for Seismology is NOT used: its terms disagree with each other
//     and it has no feed. We only link to its page.
//
// What it does, step by step:
//   1. Reads the one 30-day feed (one request, with a User-Agent that names this project).
//   2. Keeps quakes inside the box 0–42° N, 60–100° E (India and its neighbours and seas).
//   3. Decides "inside India" with the site's own India outline (india-states.topo.json,
//      India's official boundaries), not with the feed's place text, and notes the state.
//   4. Keeps magnitude 3 and up inside India, 4.5 and up around it (agreed with the user).
//   5. Copies magnitude, depth, place text exactly as given, time, position, the link to
//      the official USGS event page, and (when USGS has them) the number of "Did You Feel It?"
//      reports and the shaking level, reported (cdi) or estimated by ShakeMap (mmi);
//      nothing is changed or invented. Newest first.
//   6. INCOIS: reads the 90-day list, then the bulletin of the newest event and of any event
//      from the last 3 days (at most 5 bulletins). Bulletin text is copied word for word.
//   7. If the USGS feed cannot be read, the file from the last run is kept and the job fails.
// Uses only Node 20+ built-ins: no packages.

import { readFileSync, writeFileSync } from 'node:fs';
import { get as httpsGet } from 'node:https';
import { rootCertificates } from 'node:tls';

const ROOT = new URL('../', import.meta.url);
const USER_AGENT = 'IndiaMonitor-earthquakes/0.1 (+https://github.com/dramaticlove8/india-monitor)';
const FEED_URL = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_month.geojson';
const BOX = { west: 60, south: 0, east: 100, north: 42 };
const MIN_MAG = { india: 3, around: 4.5 };
const KEEP_DAYS = 30; // the map lets visitors pick 1, 3, 7, 15 or 30 days

const SOURCE = {
  name: 'U.S. Geological Survey',
  home: 'https://earthquake.usgs.gov/earthquakes/',
  feed: FEED_URL,
  terms: 'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',
};
const CREDIT = 'Earthquake data: U.S. Geological Survey (public domain)';

const INCOIS = {
  name: 'Indian National Centre for Ocean Information Services (INCOIS), Ministry of Earth Sciences',
  home: 'https://tsunami.incois.gov.in/TEWS/',
  feed: 'https://tsunami.incois.gov.in/itews/DSSProducts/OPR/past90days.json',
  terms: 'https://incois.gov.in/site/disclaimer.jsp',
};
const INCOIS_CREDIT = 'Tsunami bulletins: INCOIS, Ministry of Earth Sciences (shown as issued)';
const INCOIS_RECENT_DAYS = 3;
const INCOIS_MAX_BULLETINS = 5;

// ---------- command line

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const toUrl = (p) => new URL(`file:///${p.replace(/\\/g, '/').replace(/^\/+/, '')}`);
const offlineFile = opt('--offline');
// --incois-offline <list file>: bulletins are read from the same folder, by their file names.
const incoisOffline = opt('--incois-offline');
const outFile = opt('--out') ? toUrl(opt('--out')) : new URL('web/public/data/earthquakes.json', ROOT);
const now = opt('--now') ? new Date(opt('--now')) : new Date();

// ---------- India outline (the site's own map, so the map and the job always agree)

function loadIndia() {
  const t = JSON.parse(readFileSync(new URL('web/public/data/india-states.topo.json', ROOT), 'utf8'));
  const [sx, sy] = t.transform.scale;
  const [tx, ty] = t.transform.translate;
  const arcs = t.arcs.map((a) => {
    let x = 0;
    let y = 0;
    return a.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [x * sx + tx, y * sy + ty];
    });
  });
  const ring = (ids) =>
    ids.flatMap((i, k) => {
      const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i];
      return k ? a.slice(1) : a;
    });
  const polygons = [];
  for (const g of t.objects.states.geometries) {
    const parts = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : [];
    for (const p of parts) polygons.push({ code: g.properties.code, rings: p.map(ring) });
  }
  return polygons;
}
function inRing(x, y, r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** State code of the point, or null when it is outside India. */
function stateAt(polygons, lon, lat) {
  for (const p of polygons) {
    if (inRing(lon, lat, p.rings[0]) && !p.rings.slice(1).some((h) => inRing(lon, lat, h))) return p.code;
  }
  return null;
}

// ---------- read the feed

async function readFeed() {
  if (offlineFile) return JSON.parse(readFileSync(toUrl(offlineFile), 'utf8'));
  const res = await fetch(FEED_URL, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/geo+json, application/json' } });
  if (!res.ok) throw new Error(`USGS feed answered ${res.status} ${res.statusText}`);
  return res.json();
}

// ---------- INCOIS tsunami bulletins

const MONTHS = { January: 1, February: 2, March: 3, April: 4, May: 5, June: 6, July: 7, August: 8, September: 9, October: 10, November: 11, December: 12 };
const pad = (n) => String(n).padStart(2, '0');
/** "2026-12-18 18:24:00" (IST, as INCOIS writes it) → ISO time. */
function istToIso(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(s ?? '').trim());
  return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? '00'}+05:30`).toISOString() : null;
}
/** "1836 IST Friday 18 December 2026" → ISO time. */
function issueToIso(s) {
  const m = /^(\d{2})(\d{2})\s*IST\s+\w+\s+(\d{1,2})\s+(\w+)\s+(\d{4})/.exec(String(s ?? '').trim());
  if (!m || !MONTHS[m[4]]) return null;
  return new Date(`${m[5]}-${pad(MONTHS[m[4]])}-${pad(m[3])}T${m[1]}:${m[2]}:00+05:30`).toISOString();
}
const text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

async function readIncois(url) {
  if (incoisOffline) {
    const dir = toUrl(incoisOffline);
    const file = url === INCOIS.feed ? dir : new URL(url.split('/').pop(), dir);
    return JSON.parse(readFileSync(file, 'utf8'));
  }
  return JSON.parse(await httpsText(url));
}

// tsunami.incois.gov.in sends only its own certificate, not GlobalSign's intermediate one, so
// Node cannot build the chain ("unable to verify the first certificate"); browsers fetch the
// missing piece themselves. We supply GlobalSign's public intermediate (pipeline/certs/) for
// INCOIS requests only. The chain is still fully checked against the trusted GlobalSign root.
const INCOIS_CA = [...rootCertificates, readFileSync(new URL('pipeline/certs/globalsign-rsa-ov-ssl-ca-2018.pem', ROOT), 'utf8')];

function httpsText(url) {
  return new Promise((resolve, reject) => {
    const req = httpsGet(url, { ca: INCOIS_CA, headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, timeout: 20000 }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`INCOIS answered ${res.statusCode} for ${url}`));
      }
      res.setEncoding('utf8');
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve(body));
    });
    req.on('timeout', () => req.destroy(new Error('timed out')));
    req.on('error', reject);
  });
}

/** The tsunami part of earthquakes.json, or null if INCOIS could not be read. */
async function readTsunami() {
  const list = await readIncois(INCOIS.feed);
  if (!Array.isArray(list?.datasets)) throw new Error('INCOIS list had no "datasets"');
  const events = list.datasets
    .map((e) => ({
      eventId: text(e.EVID),
      time: istToIso(e.ORIGINTIME),
      mag: typeof e.MAGNITUDE === 'number' ? e.MAGNITUDE : Number(e.MAGNITUDE) || null,
      depthKm: typeof e.DEPTH === 'number' ? e.DEPTH : Number(e.DEPTH) || null,
      lat: Number(e.LATITUDE),
      lon: Number(e.LONGITUDE),
      region: text(e.REGIONNAME),
      bulletinNumber: Number(e.BULNO) || null,
      detail: text(e.detail),
    }))
    .filter((e) => e.eventId && e.time)
    .sort((a, b) => b.time.localeCompare(a.time));
  const since = now.getTime() - INCOIS_RECENT_DAYS * 24 * 3600 * 1000;
  const wanted = events.filter((e, i) => e.detail?.startsWith('https://tsunami.incois.gov.in/') && (i === 0 || new Date(e.time).getTime() >= since)).slice(0, INCOIS_MAX_BULLETINS);
  const bulletins = [];
  for (const e of wanted) {
    try {
      const doc = await readIncois(e.detail);
      const b = (Array.isArray(doc) ? doc[0] : doc)?.event_info?.[0];
      if (!b) continue;
      bulletins.push({
        eventId: e.eventId,
        region: text(b.Location) ?? e.region,
        mag: e.mag,
        depthKm: e.depthKm,
        lat: e.lat,
        lon: e.lon,
        time: e.time,
        number: Number(b.bulletinNumber) || e.bulletinNumber,
        type: text(b.bulletinType), // "I" = information; anything else is shown as an alert
        title: text(b.bulletinTitle),
        issued: issueToIso(b.bulletinIssueTime),
        evaluation: text(b.evaluation), // word for word, never re-worded
        advice: text(b.advice),
        updates: text(b.updates),
        url: e.detail,
      });
    } catch (err) {
      console.error(`Could not read INCOIS bulletin ${e.eventId}: ${err.message}`);
    }
  }
  return {
    readAt: now.toISOString(),
    source: INCOIS,
    credit: INCOIS_CREDIT,
    listGeneratedAt: num(list.metadata?.generated) !== null ? new Date(list.metadata.generated).toISOString() : null,
    eventsIn90Days: events.length,
    bulletins,
  };
}

/** Last run's tsunami part, kept when INCOIS cannot be read. */
function previousTsunami() {
  try {
    return JSON.parse(readFileSync(outFile, 'utf8')).tsunami ?? null;
  } catch {
    return null;
  }
}

// ---------- main

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

async function main() {
  let feed;
  try {
    feed = await readFeed();
  } catch (err) {
    console.error(`Could not read the USGS feed: ${err.message}. The last earthquakes.json is kept.`);
    process.exit(1);
  }
  if (!feed || !Array.isArray(feed.features)) {
    console.error('The USGS feed had no list of quakes. The last earthquakes.json is kept.');
    process.exit(1);
  }

  const india = loadIndia();
  const since = now.getTime() - KEEP_DAYS * 24 * 3600 * 1000;
  const quakes = [];
  let inBox = 0;
  for (const f of feed.features) {
    const p = f.properties ?? {};
    const [lon, lat, depth] = f.geometry?.coordinates ?? [];
    const mag = num(p.mag);
    if (num(lon) === null || num(lat) === null || mag === null || num(p.time) === null) continue;
    if (lat < BOX.south || lat > BOX.north || lon < BOX.west || lon > BOX.east) continue;
    if (p.type && p.type !== 'earthquake') continue; // quarry blasts, explosions…
    if (p.time < since || p.time > now.getTime() + 5 * 60 * 1000) continue;
    inBox++;
    const state = stateAt(india, lon, lat);
    if (mag < (state ? MIN_MAG.india : MIN_MAG.around)) continue;
    quakes.push({
      id: f.id,
      mag,
      magType: p.magType ?? null,
      depthKm: num(depth),
      place: p.place ?? null, // exactly as USGS gives it
      time: new Date(p.time).toISOString(),
      updated: num(p.updated) !== null ? new Date(p.updated).toISOString() : null,
      lat,
      lon,
      inIndia: Boolean(state),
      state, // our own map's state code, or null outside India
      status: p.status ?? null, // "automatic" or "reviewed"
      tsunami: p.tsunami === 1,
      felt: num(p.felt), // number of "Did You Feel It?" reports sent to USGS
      cdi: num(p.cdi), // shaking reported by those people (Community Decimal Intensity, MMI scale)
      mmi: num(p.mmi), // shaking estimated by USGS ShakeMap (MMI scale), only for bigger quakes
      url: p.url ?? null, // official USGS event page
      net: p.net ?? null,
    });
  }
  quakes.sort((a, b) => b.time.localeCompare(a.time));

  let tsunami;
  try {
    tsunami = await readTsunami();
    console.log(`INCOIS: ${tsunami.eventsIn90Days} events in 90 days; ${tsunami.bulletins.length} bulletin(s) read.`);
  } catch (err) {
    tsunami = previousTsunami();
    console.error(`Could not read INCOIS: ${err.message}. ${tsunami ? 'The last tsunami part is kept.' : 'No tsunami part.'}`);
  }

  const out = {
    generatedAt: now.toISOString(),
    sample: false,
    source: SOURCE,
    credit: CREDIT,
    feedGeneratedAt: num(feed.metadata?.generated) !== null ? new Date(feed.metadata.generated).toISOString() : null,
    box: [BOX.west, BOX.south, BOX.east, BOX.north],
    minMag: MIN_MAG,
    days: KEEP_DAYS,
    quakes,
    tsunami,
  };
  writeFileSync(outFile, JSON.stringify(out, null, 1) + '\n');
  const inside = quakes.filter((q) => q.inIndia).length;
  console.log(`USGS feed: ${feed.features.length} quakes worldwide, ${inBox} in the box; kept ${quakes.length} (${inside} inside India, ${quakes.length - inside} around).`);
}

main();
