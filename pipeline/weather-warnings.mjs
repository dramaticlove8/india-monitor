// Weather warnings job: official alerts from SACHET (NDMA) → web/public/data/weather.json
//
//   node pipeline/weather-warnings.mjs              fetch live from SACHET and write the file
//   node pipeline/weather-warnings.mjs --offline <dir> [--out <file>] [--now <ISO time>]
//                                                   test on CAP files already on disk
//
// What it does, step by step:
//   1. Reads SACHET's all-India list of recent alerts (last ~100).
//   2. Fetches each alert's full CAP file (cached in pipeline/.cache/, so each is fetched once).
//   3. Keeps only weather warnings (CAP category "Met" AND a weather word, and not
//      avalanche/flood/landslide/stampede: SACHET files those under "Met" too) that are
//      "Actual", for the public, and not expired.
//   4. Drops older copies when an alert was updated, alerts that were cancelled, and
//      the second copy when IMD and a state agency sent the same warning.
//   5. Turns the official LGD district codes into districts on our map
//      (web/map-source/lgd/lgd-to-map.json, made by `npm run lgd` in web/).
//   6. Writes the warnings into weather.json, keeping the city numbers as they are.
//
// Rules it follows: text is copied exactly as issued (never rewritten or translated);
// every warning keeps its issuer, its official link and its end time; the site hides
// it after that time. Real alerts carry a severity word, not an IMD colour, so no
// colour is set (the official matching of words to colours is not confirmed yet).
// Uses only Node 20+ built-ins: no packages.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const FEED_URL = 'https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml';
const CAP_URL = (n) => `https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=${n}`;
const SOURCE = { name: 'SACHET, National Disaster Management Authority (official CAP alerts)', url: 'https://sachet.ndma.gov.in/' };
const USER_AGENT = 'IndiaMonitor-weather-warnings/0.1';
const CACHE = new URL('pipeline/.cache/cap/', ROOT);
const LGD_MAP = new URL('web/map-source/lgd/lgd-to-map.json', ROOT);
const LGD_CSV = new URL('web/map-source/lgd/lgd-districts.csv', ROOT);
/**
 * Weather words. SACHET files some non-weather alerts under CAP category "Met"
 * too (avalanche, flood, even temple stampedes), so a warning must name one of
 * these AND none of the NOT_WEATHER words.
 */
const WEATHER = /fog|mist|rain|drizzle|shower|thunder|lightning|hail|snow|cold|frost|heat|hot|wind|gale|squall|storm|cyclone|depression|dust|weather|monsoon|temperature/i;
/** Not weather: shown by other layers later (Floods, alerts strip). */
const NOT_WEATHER = /avalanche|flood|landslide|tsunami|earthquake|glacial|dam\b|forest fire|stampede|fair|festival/i;

// ---------- command line

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const offlineDir = opt('--offline');
const outFile = opt('--out') ? new URL(`file:///${opt('--out').replace(/\\/g, '/')}`) : new URL('web/public/data/weather.json', ROOT);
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
/** All values of a tag (with or without a namespace prefix like cap:). */
function tags(xml, name) {
  const re = new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${name}>`, 'g');
  return [...xml.matchAll(re)].map((m) => m[1]);
}
const tag = (xml, name) => {
  const v = tags(xml, name)[0];
  return v === undefined ? '' : decode(v);
};
/** "IMD-Chandigarh" → "IMD Chandigarh" (names only; alert text is never changed). */
const tidyName = (s) => s.replace(/-/g, ' ').replace(/\s+/g, ' ').trim();

/** Puts each issued text under the language it is written in (by its script). */
function byScript(values) {
  const out = {};
  for (const v of values) {
    if (!v) continue;
    const lang = DEVANAGARI.test(v) ? 'hi' : 'en';
    out[lang] ??= v;
  }
  return Object.keys(out).length ? out : undefined;
}

// ---------- district codes

const lgdToMap = JSON.parse(readFileSync(LGD_MAP, 'utf8'));
const lgdNames = new Map(
  readFileSync(LGD_CSV, 'utf8').trim().split(/\r?\n/).slice(1).map((line) => {
    const cells = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, '').replace(/^"|"$/g, ''));
    return [+cells[2], cells[3]];
  }),
);

// ---------- reading one CAP alert

function parseCap(xml, numericId) {
  const identifier = tag(xml, 'identifier');
  const infos = tags(xml, 'info');
  if (!identifier || infos.length === 0) return null;
  const first = infos[0];
  const references = tag(xml, 'references');
  const refParts = references.split(/[\s,]+/).filter(Boolean);
  const sender = tidyName(tag(xml, 'sender'));
  const originator = refParts.length >= 3 ? tidyName(refParts[0]) : '';
  const codes = new Set();
  for (const info of infos) {
    for (const g of tags(info, 'geocode')) {
      if (/LGD/i.test(tag(g, 'valueName'))) codes.add(+tag(g, 'value'));
    }
  }
  const districts = [];
  const seen = new Set();
  const unmapped = [];
  for (const c of codes) {
    const d = lgdToMap[c];
    if (d) {
      const key = d.join('|');
      if (!seen.has(key)) districts.push(d), seen.add(key);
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
    /** Who first issued it (IMD office), or the sender if it came direct. */
    originator: originator || sender,
    /** The alert this one updates or cancels (the original issuer's id), if any. */
    original: refParts.length >= 3 ? refParts[1] : '',
    category: tag(first, 'category'),
    warning: {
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
      districts,
      ...(unmapped.length ? { unmappedDistricts: unmapped } : {}),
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
  const out = files.map((f) => ({ xml: readFileSync(new URL(f, base), 'utf8'), id: undefined })).filter((a) => /<(?:\w+:)?alert[\s>]/.test(a.xml));
  console.log(`Offline: ${out.length} CAP files from ${dir}`);
  return out;
}

// ---------- main

const raw = offlineDir ? offlineAlerts(offlineDir) : await liveAlerts();
const parsed = raw.map(({ xml, id }) => parseCap(xml, id)).filter(Boolean);

// Newest version per (original alert, sender) wins; a Cancel removes it.
const latest = new Map();
for (const a of parsed.sort((x, y) => new Date(x.sent) - new Date(y.sent))) {
  latest.set(`${a.original || a.identifier}|${a.sender}`, a);
}

const reasons = { notActual: 0, notWeather: 0, cancelled: 0, noExpiry: 0, expired: 0, noDistricts: 0, duplicate: 0 };
const warnings = [];
for (const a of latest.values()) {
  if (a.status !== 'Actual' || (a.scope && a.scope !== 'Public')) { reasons.notActual++; continue; }
  if (a.msgType === 'Cancel') { reasons.cancelled++; continue; }
  const name = a.warning.event.en || a.warning.text.en || '';
  if (a.category !== 'Met' || !WEATHER.test(name) || NOT_WEATHER.test(name)) { reasons.notWeather++; continue; }
  if (!a.warning.expiresAt || Number.isNaN(Date.parse(a.warning.expiresAt))) { reasons.noExpiry++; continue; }
  if (Date.parse(a.warning.expiresAt) <= now.getTime()) { reasons.expired++; continue; }
  if (a.warning.districts.length === 0 && !a.warning.unmappedDistricts) { reasons.noDistricts++; continue; }
  warnings.push(a);
}

// The same warning can arrive twice: once straight from IMD and once passed on by
// the state disaster agency. Same original issuer + same hazard + same districts
// = one warning; keep the newest copy (often the one with Hindi too).
const unique = new Map();
for (const a of warnings) {
  const key = [a.originator, (a.warning.event.en ?? a.warning.event.hi ?? '').toLowerCase(),
    a.warning.districts.map((d) => d.join('|')).sort().join(','), (a.warning.unmappedDistricts ?? []).sort().join(',')].join('#');
  const prev = unique.get(key);
  if (!prev || a.warning.issuedAt > prev.warning.issuedAt) unique.set(key, a);
}
reasons.duplicate = warnings.length - unique.size;
const kept = [...unique.values()].map((a) => a.warning).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));

const data = JSON.parse(readFileSync(outFile, 'utf8'));
data.warnings = kept;
data.warningsSample = false;
data.warningsSource = SOURCE;
data.warningsUpdatedAt = new Date(now.getTime() + 5.5 * 3600_000).toISOString().replace(/\.\d+Z$/, '+05:30');
// District rows stay one per line, so the file stays small and easy to read.
const { districts, ...rest } = data;
let text = JSON.stringify(rest, null, 1);
if (districts) text = text.replace(/\n}$/, `,\n "districts": [\n${districts.map((r) => `  ${JSON.stringify(r)}`).join(',\n')}\n ]\n}`);
writeFileSync(outFile, text + '\n');

console.log(`Kept ${kept.length} weather warnings. Left out:`, reasons);
const unmapped = kept.flatMap((w) => w.unmappedDistricts ?? []);
if (unmapped.length) console.log(`Districts not on our map (shown in the card, not shaded): ${[...new Set(unmapped)].join(', ')}`);
console.log(`Wrote ${decodeURIComponent(outFile.pathname)}`);
