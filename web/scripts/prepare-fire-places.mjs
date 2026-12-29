// Fires layer: makes pipeline/data/fire-places.json from two saved OpenStreetMap downloads
// (web/map-source/fires/raw/, see web/map-source/fires/SOURCE.md). Run once by hand:
//   node web/scripts/prepare-fire-places.mjs
// Output (read only by pipeline/fires.mjs, not sent to the website):
//   parks: [name, kind, [minLon, minLat, maxLon, maxLat], rings] — kind np = national park,
//          ws = wildlife / bird sanctuary, tr = tiger reserve, cr = conservation or community reserve;
//          rings = simplified outlines (outer and inner, even-odd rule), [[lon, lat], ...], 4 decimals.
//   sites: [name, kind, lat, lon] — kind refinery or kiln (brick kilns and other kilns).
// Data © OpenStreetMap contributors, ODbL 1.0: this file is a derived database under the ODbL too.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const RAW = new URL('web/map-source/fires/raw/', ROOT);
const OUT = new URL('pipeline/data/fire-places.json', ROOT);
const parksRaw = JSON.parse(readFileSync(new URL('osm-parks-raw.json', RAW), 'utf8'));
const indRaw = JSON.parse(readFileSync(new URL('osm-industry-raw.json', RAW), 'utf8'));

// ---------- which protected areas, and what kind ----------
// Kept: named national parks, wildlife and bird sanctuaries, tiger reserves, conservation and community
// reserves. Left out: eco-sensitive zones (buffer belts around parks), corridors, wetland "zones of
// influence", reserved forests (patchily mapped), unnamed areas and small city "nature reserves".
const SKIP = /eco[- ]?sensitive|\besz\b|corridor|zone of influence|buffer|reserved? forest|biodiversity heritage|city forest|nagar van|amusement|zoo|botanical/i;
function kindOf(t) {
  const name = t.name ?? '';
  const title = `${t.protection_title ?? ''} ${name}`;
  if (!name || SKIP.test(t.protection_title ?? '') || /eco[- ]?sensitive|\besz\b|corridor/i.test(name)) return null;
  if (/tiger reserve/i.test(title)) return 'tr';
  if (t.boundary === 'national_park' || t.protect_class === '2' || /national ?park|\bnp\b/i.test(title)) return 'np';
  if (/sanctuary|\bwls\b|wildlife|bird/i.test(title) || t.protect_class === '4') return 'ws';
  if (/conservation reserve|community reserve/i.test(title)) return 'cr';
  return null;
}

// ---------- outlines ----------
const key = (p) => `${p.lon},${p.lat}`;
/** Joins way pieces into closed rings (pieces that never close are dropped). */
function rings(pieces) {
  const out = [];
  const left = pieces.filter((g) => g?.length > 1).map((g) => [...g]);
  while (left.length) {
    let ring = left.shift();
    let grew = true;
    while (key(ring[0]) !== key(ring.at(-1)) && grew) {
      grew = false;
      for (let i = 0; i < left.length; i++) {
        const g = left[i];
        const end = key(ring.at(-1));
        if (key(g[0]) === end) ring = ring.concat(g.slice(1));
        else if (key(g.at(-1)) === end) ring = ring.concat([...g].reverse().slice(1));
        else continue;
        left.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (key(ring[0]) === key(ring.at(-1)) && ring.length >= 4) out.push(ring.map((p) => [p.lon, p.lat]));
  }
  return out;
}
/** Douglas–Peucker in degrees (0.002° ≈ 200 m: far finer than a 375 m VIIRS pixel). */
function simplify(pts, tol = 0.002) {
  if (pts.length < 5) return pts;
  const keep = new Uint8Array(pts.length);
  // A closed ring starts and ends on the same point, so it is kept as two halves split at the middle.
  const mid = pts.length >> 1;
  keep[0] = keep[mid] = keep[pts.length - 1] = 1;
  const stack = [[0, mid], [mid, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1e-12;
    let far = -1;
    let at = 0;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / len;
      if (d > far) [far, at] = [d, i];
    }
    if (far > tol) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const ringArea = (r) => Math.abs(r.reduce((s, [x, y], i) => { const [x2, y2] = r[(i + 1) % r.length]; return s + x * y2 - x2 * y; }, 0)) / 2;

const parks = [];
const seen = new Set();
let dropped = 0;
const why = { kind: 0, rings: 0, small: 0 };
for (const e of parksRaw.elements) {
  const t = e.tags ?? {};
  const kind = kindOf(t);
  if (!kind) { dropped++; why.kind++; continue; }
  const pieces = e.type === 'way' ? [e.geometry] : (e.members ?? []).filter((m) => m.type === 'way').map((m) => m.geometry);
  const rs = rings(pieces).map((r) => simplify(r).map(([x, y]) => [r4(x), r4(y)])).filter((r) => r.length >= 4);
  if (!rs.length) { dropped++; why.rings++; continue; }
  const area = rs.reduce((s, r) => s + ringArea(r), 0);
  if (area < 0.0004) { dropped++; why.small++; continue; } // under about 5 km²: city parks and islets
  const name = t['name:en'] || t.name;
  const id = `${name}|${kind}`;
  if (seen.has(id)) continue; // same park mapped twice (way and relation)
  seen.add(id);
  const xs = rs.flat().map((p) => p[0]);
  const ys = rs.flat().map((p) => p[1]);
  parks.push([name, kind, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(r4), rs]);
}

// ---------- refineries and kilns ----------
const sites = [];
for (const e of indRaw.elements) {
  const t = e.tags ?? {};
  const lat = e.lat ?? e.center?.lat;
  const lon = e.lon ?? e.center?.lon;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
  const name = t['name:en'] || t.name || '';
  let kind = null;
  if (t.man_made === 'kiln' || t.industrial === 'brickworks' || t.industrial === 'brick_kiln' || t.industrial === 'brickyard' || t.craft === 'brick_maker') kind = 'kiln';
  else if (/refiner/i.test(name) && !/gold|silver|tank ?farm|terminal|power plant/i.test(name)) kind = 'refinery';
  else if (t.industrial === 'refinery' && !/gold|silver/i.test(name)) kind = 'refinery';
  if (kind) sites.push([name, kind, r4(lat), r4(lon)]);
}

mkdirSync(new URL('.', OUT), { recursive: true });
const out = {
  _note: 'Made by web/scripts/prepare-fire-places.mjs from OpenStreetMap (see web/map-source/fires/SOURCE.md); read by pipeline/fires.mjs to say a fire is inside or near a park, and to mark heat at refineries and kilns as likely industrial. Do not edit by hand.',
  source: { name: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', licence: 'ODbL 1.0', credit: '© OpenStreetMap contributors', osmBase: parksRaw.osm3s?.timestamp_osm_base },
  parks,
  sites,
};
writeFileSync(OUT, `${JSON.stringify(out).replace(/\],\["/g, '],\n["')}\n`);
const count = (k) => parks.filter((p) => p[1] === k).length;
console.log(`parks: ${parks.length} (np ${count('np')}, ws ${count('ws')}, tr ${count('tr')}, cr ${count('cr')}); ${dropped} left out ${JSON.stringify(why)}`);
console.log(`sites: ${sites.filter((s) => s[1] === 'refinery').length} refineries, ${sites.filter((s) => s[1] === 'kiln').length} kilns`);
