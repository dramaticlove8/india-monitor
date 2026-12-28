// Government updates job: recent official press releases, placed on the state that issued them
// → web/public/data/government.json
//
//   node pipeline/government.mjs                read the sources live and write the file
//   node pipeline/government.mjs --offline <dir> [--out <file>] [--now <ISO time>]
//                                               test on files already on disk: <dir> holds
//                                               tripura.html and meghalaya.html (page 1 of each list);
//                                               a missing file = that source fails
//
// Sources (terms read on each source's own pages, 28 Dec 2026; see docs/government-sources.md):
//   - Tripura, Department of Information and Cultural Affairs: press release list
//     https://ica.tripura.gov.in/press-release (title, date, link to the release PDF).
//     https://ica.tripura.gov.in/copyright-policy: may be reproduced without requiring specific
//     permission, with the source credited.
//   - Meghalaya Government Portal: press release list https://meghalaya.gov.in/whats-new/press-releases
//     (title, release date, link to the release page). https://meghalaya.gov.in/termsofuse: may be
//     reproduced free of charge, with the source prominently acknowledged.
//   Not used: PIB (its network refuses automated readers; we never get around a block), the Gazette
//   of India (no stable list page), MyGov (terms ban bots), and states whose terms ask for permission.
//   RBI is shown by the News layer, so it is not repeated here.
//
// Rules this job keeps:
//   - Headlines are copied exactly as the source wrote them (only HTML entities and spacing are
//     cleaned). Never rewritten, translated or summarised. Every item keeps its own link.
//   - The state is the state whose government issued the release, never a guess from the text.
//   - Keeps releases dated within the last 7 days (India dates), including last run's items that
//     have moved off page 1. If a source fails, its items from the last real run are kept (still
//     within 7 days) and the failure is noted in `sources`.
//   - Reads only page 1 of each list, once per run (every 3 hours), with an honest User-Agent.
// Uses only Node 20+ built-ins: no packages.

import { readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const USER_AGENT = 'IndiaMonitor-government/0.1 (free non-commercial site; +https://github.com/dramaticlove8/india-monitor)';
const KEEP_DAYS = 7;
/** Most items kept per source (the newest), so one busy office does not fill the card. */
const MAX_PER_SOURCE = 40;
const DAY = 86400000;

const SOURCES = {
  tripura: {
    id: 'tripura',
    state: 'TR',
    name: 'Department of Information and Cultural Affairs, Government of Tripura',
    short: 'ICA Tripura',
    url: 'https://ica.tripura.gov.in/press-release',
    terms: 'https://ica.tripura.gov.in/copyright-policy',
    file: 'tripura.html',
    parse: parseTripura,
  },
  meghalaya: {
    id: 'meghalaya',
    state: 'ML',
    name: 'Meghalaya Government Portal',
    short: 'meghalaya.gov.in',
    url: 'https://meghalaya.gov.in/whats-new/press-releases',
    terms: 'https://meghalaya.gov.in/termsofuse',
    file: 'meghalaya.html',
    parse: parseMeghalaya,
  },
};

// ---------- command line

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const toUrl = (p) => new URL(`file:///${p.replace(/\\/g, '/').replace(/^\/+/, '')}`);
const offlineDir = opt('--offline') ? toUrl(opt('--offline').replace(/[\\/]*$/, '/')) : null;
const outFile = opt('--out') ? toUrl(opt('--out')) : new URL('web/public/data/government.json', ROOT);
const now = opt('--now') ? new Date(opt('--now')) : new Date();

// ---------- helpers

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
function decode(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z0-9#]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}
/** Text of an HTML snippet: tags removed, entities decoded, zero-width marks removed, spaces collapsed. */
const text = (html) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim();

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const ymd = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/** "28/12/2026" → "2026-12-28" */
function dmySlash(s) {
  const m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? ymd(m[3], m[2], m[1]) : null;
}
/** "17 Dec 2026" → "2026-12-17" */
function dMonY(s) {
  const m = s.match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})/);
  const mon = m && MONTHS[m[2].toLowerCase()];
  return mon ? ymd(m[3], mon, m[1]) : null;
}
/** Today's date in India (UTC+5:30), as YYYY-MM-DD. */
const indiaDate = (t) => new Date(t + 5.5 * 3600000).toISOString().slice(0, 10);

function absolute(href, base) {
  const u = new URL(decode(href), base);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error(`bad link ${href}`);
  return u.href;
}

/** A short stable id from the link. */
function idFor(source, url) {
  let h = 0;
  for (const c of url) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `${source}-${h.toString(36)}`;
}

// ---------- parsers (each returns [{ title, url, date }])

function parseTripura(html, base) {
  const out = [];
  // Each release: <li> … <a href="/sites/default/files/….pdf" …>Title</a> … field-date … 28/12/2026 … </li>
  const list = html.split(/<li[\s>]/i).slice(1);
  for (const li of list) {
    const a = li.match(/views-field-field-upload[\s\S]*?<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    const d = li.match(/views-field-field-date[\s\S]*?(\d{1,2}\/\d{1,2}\/\d{4})/i);
    if (!a || !d) continue;
    const title = text(a[2]);
    const date = dmySlash(d[1]);
    if (title && date) out.push({ title, url: absolute(a[1], base), date });
  }
  return out;
}

function parseMeghalaya(html, base) {
  const out = [];
  // <li><span class="views-field views-field-title">…<a href="/press/content/52578">Title</a>…
  //   <span class="views-label …">Date Release: </span><span class="field-content">17 Dec 2026</span></div></li>
  const list = html.split(/<li[\s>]/i).slice(1);
  for (const li of list) {
    const a = li.match(/views-field-title[\s\S]*?<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    const d = li.match(/views-field-field-date1[\s\S]*?field-content">([^<]+)</i);
    if (!a || !d) continue;
    const title = text(a[2]);
    const date = dMonY(d[1]);
    if (title && date) out.push({ title, url: absolute(a[1], base), date });
  }
  return out;
}

// ---------- reading

async function readSource(src) {
  let html;
  if (offlineDir) {
    html = readFileSync(new URL(src.file, offlineDir), 'utf8');
  } else {
    const res = await fetch(src.url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    html = await res.text();
  }
  const rows = src.parse(html, src.url);
  if (!rows.length) throw new Error('no releases found on the page (has the page changed?)');
  return rows;
}

// ---------- main

let previous = null;
try {
  previous = JSON.parse(readFileSync(outFile, 'utf8'));
} catch {
  /* first run */
}

const cutoff = indiaDate(now.getTime() - (KEEP_DAYS - 1) * DAY); // today and the 6 days before it
const today = indiaDate(now.getTime());
const recent = (it) => it.date >= cutoff && it.date <= today;

const sources = [];
const items = [];
for (const src of Object.values(SOURCES)) {
  const info = { id: src.id, state: src.state, name: src.name, short: src.short, url: src.url, terms: src.terms, ok: true, checkedAt: now.toISOString() };
  try {
    const rows = await readSource(src);
    const seen = new Set();
    const kept = rows
      .filter(recent)
      .filter((r) => (seen.has(r.url) ? false : (seen.add(r.url), true)))
      .slice(0, MAX_PER_SOURCE)
      .map((r) => ({ id: idFor(src.id, r.url), source: src.id, state: src.state, title: r.title, url: r.url, date: r.date }));
    // Page 1 covers only a few days at busy offices: keep last run's items that are still in the
    // window but have moved off page 1 (never sample ones).
    const older = previous?.sample === false
      ? (previous.items ?? []).filter((it) => it.source === src.id && recent(it) && !seen.has(it.url))
      : [];
    items.push(...kept, ...older.slice(0, Math.max(0, MAX_PER_SOURCE - kept.length)));
    info.latest = rows.map((r) => r.date).sort().at(-1) ?? null;
    console.log(`${src.short}: ${rows.length} on the page, ${kept.length} in the last ${KEEP_DAYS} days (newest ${info.latest}), ${older.length} kept from the last run`);
  } catch (err) {
    info.ok = false;
    info.error = String(err.message ?? err);
    console.log(`${src.short}: ${info.error}`);
    // Keep this source's items from the last real run (never sample ones), still within the window.
    if (previous && previous.sample === false) {
      const keep = (previous.items ?? []).filter((it) => it.source === src.id && recent(it));
      items.push(...keep);
      const prevInfo = (previous.sources ?? []).find((s) => s.id === src.id);
      if (prevInfo?.ok) info.checkedAt = prevInfo.checkedAt;
      if (prevInfo?.latest) info.latest = prevInfo.latest;
      if (keep.length) console.log(`  kept ${keep.length} from the last run`);
    }
  }
  sources.push(info);
}

// Newest first; within a day, keep each source's own order (its list is newest first).
items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

const out = {
  sample: false,
  generatedAt: now.toISOString(),
  windowDays: KEEP_DAYS,
  sources,
  items,
};
writeFileSync(outFile, `${JSON.stringify(out, null, 1)}\n`);
console.log(`Wrote ${items.length} releases to ${outFile.pathname}`);
