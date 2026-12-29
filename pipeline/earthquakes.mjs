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
//   6. If the feed cannot be read, the file from the last run is kept and the job fails.
// Uses only Node 20+ built-ins: no packages.

import { readFileSync, writeFileSync } from 'node:fs';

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

// ---------- command line

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const toUrl = (p) => new URL(`file:///${p.replace(/\\/g, '/').replace(/^\/+/, '')}`);
const offlineFile = opt('--offline');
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
  };
  writeFileSync(outFile, JSON.stringify(out, null, 1) + '\n');
  const inside = quakes.filter((q) => q.inIndia).length;
  console.log(`USGS feed: ${feed.features.length} quakes worldwide, ${inBox} in the box; kept ${quakes.length} (${inside} inside India, ${quakes.length - inside} around).`);
}

main();
