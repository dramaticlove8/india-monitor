// Sea and coast alerts for ports: official CAP alerts from SACHET (NDMA) → web/public/data/port-alerts.json
//
//   node pipeline/port-alerts.mjs                 read SACHET's list and write the file
//   node pipeline/port-alerts.mjs --offline <dir> [--out <file>] [--now <ISO time>]
//                                                 test on CAP files already on disk
//
// Why this job: the weather warnings job (weather-warnings.mjs) keeps only weather warnings,
// so alerts about the sea (high waves, swell surge, tsunami, storm surge, warnings for
// fishermen) are left out there. INCOIS and IMD send such alerts through SACHET, and SACHET
// says agencies reading its feed may pass the alerts on to the public
// (https://sachet.ndma.gov.in/). We do not read INCOIS or IMD directly: their sites gave no
// terms or blocked automated reading (docs/ports-sources.md).
//
// What it does, step by step:
//   1. Reads SACHET's all-India list of recent alerts (the same list the weather job reads).
//      Each alert's CAP file is taken from pipeline/.cache/cap/ when the weather job already
//      fetched it, so most runs fetch only the list.
//   2. Keeps alerts about the sea or coast (words such as high wave, swell, tsunami, storm
//      surge, sea, fishermen, cyclone, port) that are "Actual", for the public, and not expired.
//   3. Finds the ports each alert covers: the port's district is one of the alert's districts
//      (LGD codes, as in the weather job), or the port lies inside the alert's polygon or circle.
//   4. Keeps only alerts that cover at least one port. Text is copied exactly as issued, with
//      the issuer, the official link and the end time. Nothing is rewritten or translated.
//   5. If SACHET cannot be read, the file from the last run is kept and the job fails.
// Uses only Node 20+ built-ins: no packages.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const FEED_URL = 'https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml';
const CAP_URL = (n) => `https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=${n}`;
const SOURCE = { name: 'SACHET, National Disaster Management Authority (official CAP alerts)', url: 'https://sachet.ndma.gov.in/' };
const USER_AGENT = 'IndiaMonitor-port-alerts/0.1 (+https://github.com/dramaticlove8/india-monitor)';
const CACHE = new URL('pipeline/.cache/cap/', ROOT);
const LGD_MAP = new URL('web/map-source/lgd/lgd-to-map.json', ROOT);
const PORTS = new URL('web/public/data/ports.json', ROOT);

/** About the sea or the coast. Checked against the event name and the headline. */
const SEA = /high wave|swell|tsunami|storm surge|tidal|rip current|\bsea\b|ocean|coast|fisher|cyclon|deep depression|\bport\b|harbou?r|marine|squally/i;

// ---------- command line

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const offlineDir = opt('--offline');
const outFile = opt('--out') ? new URL(`file:///${opt('--out').replace(/\\/g, '/')}`) : new URL('web/public/data/port-alerts.json', ROOT);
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
const tidyName = (s) => s.replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
function byScript(values) {
  const out = {};
  for (const v of values) {
    if (!v) continue;
    out[DEVANAGARI.test(v) ? 'hi' : 'en'] ??= v;
  }
  return Object.keys(out).length ? out : undefined;
}

// ---------- places

const lgdToMap = JSON.parse(readFileSync(LGD_MAP, 'utf8'));
const ports = JSON.parse(readFileSync(PORTS, 'utf8')).ports;

/** CAP polygon "lat,lon lat,lon …" → [[lon, lat], …]. */
const polygonOf = (s) => s.trim().split(/\s+/).map((pair) => pair.split(',').map(Number).reverse()).filter((c) => c.every(Number.isFinite));
function inPolygon([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function km([lon1, lat1], [lon2, lat2]) {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

// ---------- reading one CAP alert

function parseCap(xml, numericId) {
  const identifier = tag(xml, 'identifier');
  const infos = tags(xml, 'info');
  if (!identifier || infos.length === 0) return null;
  const first = infos[0];
  const refParts = tag(xml, 'references').split(/[\s,]+/).filter(Boolean);
  const sender = tidyName(tag(xml, 'sender'));
  const originator = refParts.length >= 3 ? tidyName(refParts[0]) : '';
  const districts = new Set();
  const polygons = [];
  const circles = [];
  for (const info of infos) {
    for (const area of tags(info, 'area')) {
      for (const g of tags(area, 'geocode')) {
        if (/LGD/i.test(tag(g, 'valueName'))) {
          const d = lgdToMap[+tag(g, 'value')];
          if (d) districts.add(d.join('|'));
        }
      }
      for (const p of tags(area, 'polygon')) polygons.push(polygonOf(decode(p)));
      for (const c of tags(area, 'circle')) {
        const [ll, r] = decode(c).split(/\s+/);
        const [lat, lon] = ll.split(',').map(Number);
        if ([lat, lon, +r].every(Number.isFinite)) circles.push({ at: [lon, lat], km: +r });
      }
    }
  }
  const portIds = ports
    .filter((p) => districts.has(`${p.st}|${p.dt}`)
      || polygons.some((poly) => poly.length >= 3 && inPolygon([p.lon, p.lat], poly))
      || circles.some((c) => km(c.at, [p.lon, p.lat]) <= c.km))
    .map((p) => p.id);
  const num = numericId ?? (identifier.match(/(\d{8,})/) ?? [])[1];
  return {
    status: tag(xml, 'status'),
    msgType: tag(xml, 'msgType'),
    scope: tag(xml, 'scope'),
    sent: tag(xml, 'sent'),
    sender,
    original: refParts.length >= 3 ? refParts[1] : '',
    identifier,
    alert: {
      id: identifier,
      severity: tag(first, 'severity') || undefined,
      event: byScript(infos.map((i) => tag(i, 'event'))) ?? { en: '' },
      text: byScript(infos.map((i) => tag(i, 'headline'))) ?? { en: '' },
      description: byScript(infos.map((i) => tag(i, 'description'))),
      instruction: byScript(infos.map((i) => tag(i, 'instruction'))),
      issuedBy: originator && originator !== sender ? `${originator}, via ${sender}` : sender || originator,
      url: num ? CAP_URL(num) : SOURCE.url,
      issuedAt: tag(xml, 'sent'),
      validFrom: tag(first, 'effective') || tag(first, 'onset') || tag(xml, 'sent'),
      expiresAt: tag(first, 'expires'),
      areaDesc: tag(first, 'areaDesc') || undefined,
      ports: portIds,
    },
  };
}

// ---------- getting the alerts

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

async function liveAlerts() {
  const feed = await get(FEED_URL);
  const ids = [...new Set([...feed.matchAll(/FetchXMLFile\?identifier=(\d+)/g)].map((m) => m[1]))];
  if (ids.length === 0) throw new Error('SACHET list had no alerts: keeping the old file');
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

function offlineAlerts(dir) {
  const base = new URL(`file:///${dir.replace(/\\/g, '/').replace(/\/?$/, '/')}`);
  const files = readdirSync(base).filter((f) => f.endsWith('.xml'));
  console.log(`Offline: ${files.length} CAP files from ${dir}`);
  return files.map((f) => ({ xml: readFileSync(new URL(f, base), 'utf8'), id: f.match(/(\d{8,})/)?.[1] }));
}

// ---------- main

const raw = offlineDir ? offlineAlerts(offlineDir) : await liveAlerts();
const parsed = raw.map(({ xml, id }) => parseCap(xml, id)).filter(Boolean);

// Newest version per (original alert, sender) wins; a Cancel removes it.
const latest = new Map();
for (const a of parsed.sort((x, y) => new Date(x.sent) - new Date(y.sent))) latest.set(`${a.original || a.identifier}|${a.sender}`, a);

const reasons = { notActual: 0, cancelled: 0, notSea: 0, expired: 0, noPort: 0 };
const kept = [];
for (const a of latest.values()) {
  if (a.status !== 'Actual' || (a.scope && a.scope !== 'Public')) { reasons.notActual++; continue; }
  if (a.msgType === 'Cancel') { reasons.cancelled++; continue; }
  const words = `${Object.values(a.alert.event).join(' ')} ${Object.values(a.alert.text).join(' ')}`;
  if (!SEA.test(words)) { reasons.notSea++; continue; }
  if (!a.alert.expiresAt || !(Date.parse(a.alert.expiresAt) > now.getTime())) { reasons.expired++; continue; }
  if (a.alert.ports.length === 0) { reasons.noPort++; continue; }
  kept.push(a.alert);
}
kept.sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));

const data = {
  _note:
    'Official sea and coast alerts that cover a port, for the Ports layer (pipeline/port-alerts.mjs); do not edit by hand. ' +
    'Text exactly as issued. ports = ids from ports.json whose district (or position) the alert covers. Weather warnings are in weather.json.',
  sample: false,
  updatedAt: new Date(now.getTime() + 5.5 * 3600_000).toISOString().replace(/\.\d+Z$/, '+05:30'),
  source: SOURCE,
  alerts: kept,
};
writeFileSync(outFile, JSON.stringify(data, null, 1) + '\n');
console.log(`Kept ${kept.length} sea/coast alerts covering ports. Left out:`, reasons);
console.log(`Wrote ${decodeURIComponent(outFile.pathname)}`);
