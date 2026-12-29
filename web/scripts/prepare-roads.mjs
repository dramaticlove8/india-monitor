// Makes the list of India's national highways and expressways for the "Roads and highways" map layer.
//   in:  map-source/roads/raw/ways-*.json       OpenStreetMap ways tagged highway=motorway or highway=trunk
//                                              inside India (Overpass answers, not in git: about 150 MB)
//        map-source/roads/raw/nh-relations.json OpenStreetMap national highway routes (route=road, network=IN:NH*)
//        public/data/india-states.topo.json     our state outlines (to keep only roads inside India)
//   out: public/data/roads.json                 expressways and main NHs: { _note, part, source, generatedAt, grid, roads: [...] }
//        public/data/roads-spurs.json           NH spurs (three-digit numbers), the same shape
// Run with:  npm run roads
//
// Source: © OpenStreetMap contributors, Open Database License (ODbL 1.0).
// roads.json is made from OpenStreetMap data, so it is offered under the ODbL too
// (see docs/road-sources.md). Nothing is made up: road numbers and names are OSM's
// own tags. Lines are only made lighter for the web:
//   - points snapped to a 0.01° grid (about 1 km), so a road's two carriageways
//     and its many small pieces become one line;
//   - then points that change the line by less than about 500 m are dropped.
// So lines are right at India and state zoom, and can be off by up to about 1 km
// when zoomed in close.
//
// Kept: every motorway (expressway) piece with a name or number, and trunk roads
// with a national highway number (NH ...), from the way's own ref or from an
// NH route it belongs to. Unnumbered trunk roads and ramps are left out.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import { geoBounds, geoContains } from 'd3-geo';

const RAW = new URL('../map-source/roads/raw/', import.meta.url);
const OUT = new URL('../public/data/roads.json', import.meta.url);
const OUT_SPURS = new URL('../public/data/roads-spurs.json', import.meta.url);
const STATES = new URL('../public/data/india-states.topo.json', import.meta.url);

/** Grid step in degrees; coordinates in roads.json are whole grid steps (lon×100, lat×100). */
const GRID = 0.01;
/** Douglas-Peucker tolerance, in grid steps. */
const TOL = 0.75;

if (!existsSync(RAW)) throw new Error('map-source/roads/raw/ is missing: see web/map-source/roads/SOURCE.md');

// ---------- 1. read the Overpass answers ----------

const ways = new Map();
let osmBase = '';
for (const f of readdirSync(RAW).filter((n) => /^ways-\d+\.json$/.test(n)).sort()) {
  const j = JSON.parse(readFileSync(new URL(f, RAW), 'utf8'));
  if (j.remark) console.warn(`${f}: ${j.remark}`);
  osmBase ||= j.osm3s?.timestamp_osm_base ?? '';
  for (const e of j.elements) {
    if (ways.has(e.id)) continue; // a way across two tiles comes twice
    const g = e.geometry;
    const coords = g?.type === 'LineString' ? g.coordinates : g?.type === 'MultiLineString' ? g.coordinates.flat() : null;
    if (!coords || coords.length < 2) continue;
    const t = e.tags ?? {};
    ways.set(e.id, { id: e.id, highway: t.highway, ref: t.ref || '', name: t.name || '', coords });
  }
}
console.log(`OSM ways read: ${ways.size} (OSM data as of ${osmBase})`);

// Expressways and highways being built: OSM highway=construction with construction=motorway|trunk
// (raw/construction.json, one extra query). Roads open to traffic but with works on them
// (highway=motorway + construction=...) stay normal roads.
const ucFile = new URL('construction.json', RAW);
let ucBase = '';
let ucCount = 0;
if (existsSync(ucFile)) {
  const j = JSON.parse(readFileSync(ucFile, 'utf8'));
  ucBase = j.osm3s?.timestamp_osm_base ?? '';
  for (const e of j.elements) {
    const t = e.tags ?? {};
    if (t.highway !== 'construction' || ways.has(e.id)) continue;
    const g = e.geometry;
    const coords = g?.type === 'LineString' ? g.coordinates : g?.type === 'MultiLineString' ? g.coordinates.flat() : null;
    if (!coords || coords.length < 2) continue;
    ways.set(e.id, { id: e.id, highway: 'construction', builds: t.construction, ref: t.ref || '', name: t.name || '', opening: t.opening_date || '', coords });
    ucCount++;
  }
  console.log(`Under construction: ${ucCount} OSM ways (OSM data as of ${ucBase})`);
}

/** "NH44", "NH-44", "NH 148N;AH1" → ["NH 44"], ["NH 148N"]; "NE-4" → ["NE 4"]. */
function nhRefs(s) {
  const out = [];
  for (const m of String(s).matchAll(/\bN\s*([HE])\s*-?\s*(\d{1,3}[A-Z]{0,2})\b/gi)) {
    const r = `N${m[1].toUpperCase()} ${m[2].toUpperCase()}`;
    if (!out.includes(r)) out.push(r);
  }
  return out;
}

const cleanEnd = (s) => String(s).replace(/\s+/g, ' ').trim().slice(0, 60);

// NH routes: way id → the NH numbers of the routes it belongs to.
// Most NH routes in OSM have a bare number as ref ("44", "148N"), with network=IN:NH
// saying it is a national highway; some have "NH44". State highways (ref "SH-…") and
// old-numbering routes (ref:old only, no ref) are left out.
const relRefs = new Map();
/** NH number → the route's own from/to tags (start and end towns), where OSM has them. */
const relEnds = new Map();
/** NH number → OSM route relation id. */
const relIds = new Map();
const relFile = new URL('nh-relations.json', RAW);
const routeRefs = (t) => {
  const ref = String(t.ref ?? '').trim();
  if (!/^IN:NH\b/.test(t.network ?? '') || !ref || /^SH/i.test(ref)) return nhRefs(ref);
  return ref.split(/\s*[;,/]\s*/).flatMap((x) => (/^\d{1,3}[A-Z]{0,2}$/i.test(x) ? [`NH ${x.toUpperCase()}`] : nhRefs(x)));
};
if (existsSync(relFile)) {
  const j = JSON.parse(readFileSync(relFile, 'utf8'));
  let n = 0;
  for (const r of j.elements) {
    const refs = routeRefs(r.tags ?? {});
    if (!refs.length) continue;
    n++;
    const { from, to } = r.tags;
    if (from && to && refs.length === 1 && !relEnds.has(refs[0])) relEnds.set(refs[0], { from: cleanEnd(from), to: cleanEnd(to) });
    // The biggest route per number, for the card's "see it on OpenStreetMap" link.
    const size = (r.members ?? []).length;
    for (const x of refs) if (!relIds.has(x) || relIds.get(x).size < size) relIds.set(x, { id: r.id, size });
    for (const m of r.members ?? []) {
      if (m.type !== 'way') continue;
      const list = relRefs.get(m.ref) ?? [];
      for (const x of refs) if (!list.includes(x)) list.push(x);
      relRefs.set(m.ref, list);
    }
  }
  console.log(`NH routes read: ${n}, ways in them: ${relRefs.size}`);
}

// ---------- 2. states (to keep only roads inside India, and for the card) ----------

const topo = JSON.parse(readFileSync(STATES, 'utf8'));
const stateShapes = feature(topo, topo.objects.states).features.map((f) => ({ code: f.properties.code, f, b: geoBounds(f) }));
function stateIn(lon, lat) {
  for (const s of stateShapes) {
    const [[w, so], [e, n]] = s.b;
    if (lon < w || lon > e || lat < so || lat > n) continue;
    if (geoContains(s.f, [lon, lat])) return s.code;
  }
  return null;
}

// ---------- 3. group the ways into roads ----------

/** Spaces tidied, and brackets balanced ("Nagpur Goa Expressway(Shatipeeth Express Way" → "… (Shatipeeth Express Way)"). */
const cleanName = (s) => {
  let t = s.replace(/\s+/g, ' ').replace(/\s*\(\s*/g, ' (').replace(/\s+\)/g, ')').trim();
  const open = (t.match(/\(/g) ?? []).length;
  const close = (t.match(/\)/g) ?? []).length;
  if (open > close) t += ')'.repeat(open - close);
  else if (close > open) t = t.replace(/\)+$/, (m) => m.slice(0, Math.max(0, m.length - (close - open))));
  return t.replace(/^\(/, '').trim();
};
const isExName = (s) => /expressway|एक्सप्रेसवे/i.test(s);
const groups = new Map();
let outside = 0;
let unnumbered = 0;
for (const w of ways.values()) {
  const own = nhRefs(w.ref);
  const refs = own.length ? own : (relRefs.get(w.id) ?? []).filter((r) => r.startsWith('NH'));
  let key;
  let kind;
  if (w.highway === 'motorway') {
    kind = 'ex';
    const name = cleanName(w.name);
    if (isExName(name)) key = `ex:${name}`;
    else if (own.find((r) => r.startsWith('NE'))) key = `ex:${own.find((r) => r.startsWith('NE'))}`;
    else if (refs.length) key = `ex:${refs[0]}`;
    else if (name) key = `ex:${name}`;
  } else if (w.highway === 'trunk') {
    kind = 'nh';
    const nh = refs.find((r) => r.startsWith('NH'));
    if (nh) key = `nh:${nh}`;
  } else if (w.highway === 'construction') {
    // Grouped by expressway name, else by number. Unnamed, unnumbered pieces are left out.
    kind = 'uc';
    const name = cleanName(w.name).replace(/\s*\(?(under construction|proposed)\)?\s*$/i, '');
    if (name && !/^[\u0900-\u097F\s-]+$/.test(name) && !nhRefs(name).length) key = `uc:${name}`;
    else if (refs.length) key = `uc:${refs[0]}`;
  }
  if (!key) { unnumbered++; continue; }
  const mid = w.coords[Math.floor(w.coords.length / 2)];
  const st = stateIn(mid[0], mid[1]);
  if (!st) { outside++; continue; }
  let g = groups.get(key);
  if (!g) groups.set(key, (g = { key, kind, refs: new Set(), names: new Map(), opening: new Map(), builds: {}, ways: [] }));
  if (w.builds) g.builds[w.builds] = (g.builds[w.builds] ?? 0) + w.coords.length;
  if (w.opening) g.opening.set(w.opening, (g.opening.get(w.opening) ?? 0) + w.coords.length);
  for (const r of own) g.refs.add(r);
  for (const r of refs) g.refs.add(r);
  const len = w.coords.length;
  if (w.name) g.names.set(cleanName(w.name), (g.names.get(cleanName(w.name)) ?? 0) + len);
  g.ways.push(w.coords);
}
console.log(`Left out: ${unnumbered} trunk/motorway pieces without an NH number or name, ${outside} outside our India outline`);

// ---------- 4. snap, join and simplify each road's lines ----------

function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let best = -1;
    let bestD = 0;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
      if (d > bestD) { bestD = d; best = i; }
    }
    if (bestD > tol) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const kmOf = ([x1, y1], [x2, y2]) => {
  const R = 6371;
  const toR = Math.PI / 180;
  const a = y1 * GRID * toR;
  const b = y2 * GRID * toR;
  const h = Math.sin((b - a) / 2) ** 2 + Math.cos(a) * Math.cos(b) * Math.sin(((x2 - x1) * GRID * toR) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

/** Unique grid segments of all the ways, joined into as few lines as possible. */
function joinLines(wayList) {
  const adj = new Map();
  const segs = new Set();
  const node = (x, y) => `${x},${y}`;
  const link = (a, b) => {
    if (!adj.has(a)) adj.set(a, new Set());
    adj.get(a).add(b);
  };
  for (const coords of wayList) {
    let prev = null;
    for (const [lon, lat] of coords) {
      const p = node(Math.round(lon / GRID), Math.round(lat / GRID));
      if (prev && prev !== p) {
        const s = prev < p ? `${prev}|${p}` : `${p}|${prev}`;
        if (!segs.has(s)) { segs.add(s); link(prev, p); link(p, prev); }
      }
      prev = p;
    }
  }
  // Snapping can draw a short diagonal next to a corner (a tiny triangle): drop the diagonal.
  const used = new Set();
  const segKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const lines = [];
  let km = 0;
  const walk = (start, next) => {
    const line = [start];
    let a = start;
    let b = next;
    while (true) {
      used.add(segKey(a, b));
      line.push(b);
      const n = adj.get(b);
      if (n.size !== 2) break;
      const c = [...n].find((x) => x !== a);
      if (!c || used.has(segKey(b, c))) break;
      a = b;
      b = c;
    }
    return line;
  };
  // Start at ends and junctions first, then whatever is left (loops).
  const starts = [...adj.keys()].sort((p, q) => (adj.get(p).size === 2) - (adj.get(q).size === 2));
  for (const s of starts) {
    for (const n of adj.get(s)) {
      if (used.has(segKey(s, n))) continue;
      const pts = walk(s, n).map((p) => p.split(',').map(Number));
      for (let i = 1; i < pts.length; i++) km += kmOf(pts[i - 1], pts[i]);
      lines.push(pts);
    }
  }
  return { lines, km };
}

/** Lines whose points come within `dist` grid steps (1 step ≈ 1 km) of each other belong together. */
function clusters(lines, dist) {
  const near = (a, b) => a.some(([x, y]) => b.some(([u, v]) => Math.abs(x - u) <= dist && Math.abs(y - v) <= dist));
  const groupOf = lines.map((_, i) => i);
  const find = (i) => (groupOf[i] === i ? i : (groupOf[i] = find(groupOf[i])));
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      if (find(i) !== find(j) && near(lines[i], lines[j])) groupOf[find(i)] = find(j);
    }
  }
  const out = new Map();
  lines.forEach((l, i) => out.set(find(i), [...(out.get(find(i)) ?? []), l]));
  return [...out.values()];
}
const lineKm = (l) => l.reduce((n, p, i) => (i ? n + kmOf(l[i - 1], p) : 0), 0);

const roads = [];
let points = 0;
for (const g of groups.values()) {
  const joined = joinLines(g.ways);
  // An expressway known only by its name ("Outer Ring Road") can be several roads in
  // different cities: split it where its pieces are more than about 40 km apart (gaps in
  // one long road stay one road, shown as stretches). An NH stays one road.
  const byName = g.kind !== 'nh' && !nhRefs(g.key.slice(3)).length;
  const parts = byName ? clusters(joined.lines, 40) : [joined.lines];
  for (const lines of parts) {
  const km = byName ? lines.reduce((n, l) => n + lineKm(l), 0) : joined.km;
  // Carriageways snapped side by side leave short stubs: keep lines of 2 km or more.
  const kept = lines.map((l) => simplify(l, TOL)).filter((l) => l.length >= 2 && (l.length > 2 || kmOf(l[0], l[1]) >= 2));
  if (!kept.length || km < 3) continue;
  points += kept.reduce((n, l) => n + l.length, 0);
  // Separate mapped stretches: pieces more than about 10 km apart (gaps in the map, or a road built in parts).
  const stretches = clusters(kept, 10).length;
  // States: every point and every halfway point of the light lines; km per state from each
  // segment's two halves (each half counted in the state its middle is in).
  const states = [];
  const kmIn = new Map();
  for (const l of kept) {
    for (let i = 0; i < l.length; i++) {
      const pts = i ? [[(l[i - 1][0] + l[i][0]) / 2, (l[i - 1][1] + l[i][1]) / 2], l[i]] : [l[i]];
      for (const [x, y] of pts) {
        const c = stateIn(x * GRID, y * GRID);
        if (c && !states.includes(c)) states.push(c);
      }
      if (i) {
        const a = l[i - 1];
        const b = l[i];
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        for (const [p, q] of [[a, m], [m, b]]) {
          const c = stateIn(((p[0] + q[0]) / 2) * GRID, ((p[1] + q[1]) / 2) * GRID);
          if (c) kmIn.set(c, (kmIn.get(c) ?? 0) + kmOf(p, q));
        }
      }
    }
  }
  // Km in each state along the simplified line, rounded to 5 km (whole km under 5); same order as states.
  // (Checked on NH 44 against the ministry's state lengths: within about 10% where OSM has the whole road.)
  const lenKm = [...kmIn.values()].reduce((a, b) => a + b, 0);
  if (lenKm < 3) continue;
  const stateKm = states.map((c) => {
    const v = kmIn.get(c) ?? 0;
    return v >= 5 ? Math.round(v / 5) * 5 : Math.round(v);
  });
  // OSM names along the road, by how much of it they cover; only names on at least a fifth of it.
  const total = [...g.names.values()].reduce((a, b) => a + b, 0) || 1;
  const top = (m, n) => [...m.entries()].filter(([, v]) => v / total >= 0.2).sort((a, b) => b[1] - a[1]).slice(0, n).map(([s]) => s);
  const refs = [...g.refs].sort((a, b) => parseInt(a.slice(3)) - parseInt(b.slice(3)));
  // "Bundelkhand Expressway बुंदेलखंड एक्सप्रेसवे": English and Hindi in one OSM name; the site is English only.
  const both = g.key.slice(3).match(/^([^\u0900-\u097F]+?)\s+([\u0900-\u097F][\u0900-\u097F\s-]*)$/);
  const label = both ? both[1] : g.key.slice(3);
  const nameOnly = g.kind !== 'nh' && !nhRefs(label).length;
  const ref = g.kind === 'nh' ? label : refs.find((r) => r.startsWith('NE')) ?? refs[0];
  const digits = parseInt((ref ?? '').replace(/^\D+/, ''), 10);
  const road = {
    kind: g.kind,
    // Expressways and the main NHs (one or two digits) at every zoom; NH spurs (three digits) when zoomed in.
    // Short expressway pieces (city flyovers, links under 30 km) also wait for zoom.
    tier: (g.kind !== 'nh' ? lenKm >= 30 : digits < 100) ? 1 : 2,
    ref: ref || undefined,
    name: nameOnly ? label : undefined,
    // Most-used local names along the road (OSM name tags), by mapped length.
    alsoNames: top(g.names, 3).filter((n) => n !== label && !nhRefs(n).length).slice(0, 2),
    // Start and end towns of the NH route, as OSM's route has them (from/to tags).
    ...(g.kind === 'nh' && relEnds.get(ref) ? relEnds.get(ref) : {}),
    // OSM route id, for a "see it on OpenStreetMap" link (NHs only; other roads link to the map view).
    osmRel: g.kind === 'nh' ? relIds.get(ref)?.id : undefined,
    // Under construction: what it will be, and OSM's opening_date where mapped (as tagged, e.g. "2027" or "2026-06").
    builds: g.kind === 'uc' ? (nameOnly && isExName(label)) || ((g.builds.motorway ?? 0) >= (g.builds.trunk ?? 0)) ? 'ex' : 'nh' : undefined,
    opening: g.kind === 'uc' ? [...g.opening.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] : undefined,
    // Length in India along the simplified line. The grid-snapped line before simplifying overcounts
    // (zigzags, carriageways more than 1 km apart), so it is used only to drop tiny pieces.
    km: Math.round(lenKm / (g.kind === 'ex' ? 5 : 10)) * (g.kind === 'ex' ? 5 : 10) || Math.round(lenKm),
    states,
    stateKm,
    ...(stretches > 1 ? { stretches } : {}),
    // Each line: [x0, y0, dx1, dy1, dx2, dy2, ...] in grid steps (x = lon×100, y = lat×100).
    lines: kept.map((l) => l.flatMap(([x, y], i) => (i ? [x - l[i - 1][0], y - l[i - 1][1]] : [x, y]))),
  };
  if (!road.ref && !road.name) continue;
  if (!road.alsoNames.length) delete road.alsoNames;
  roads.push(road);
  }
}
roads.sort((a, b) => a.tier - b.tier || b.km - a.km);

// ---------- 5. toll plazas (raw/tolls.json: OSM barrier=toll_booth) ----------
// One OSM point per booth or lane is common: booths within about 600 m are one plaza.
// Each plaza is linked to the nearest open expressway or NH line within about 3 km.
const tollFile = new URL('tolls.json', RAW);
let tolls = null;
if (existsSync(tollFile)) {
  const j = JSON.parse(readFileSync(tollFile, 'utf8'));
  const plazas = [];
  for (const e of j.elements) {
    const lon = e.lon ?? e.center?.lon;
    const lat = e.lat ?? e.center?.lat;
    if (lon == null || lat == null || !stateIn(lon, lat)) continue;
    const name = cleanName(e.tags?.name ?? '');
    let p = plazas.find((q) => Math.abs(q.lon - lon) < 0.006 && Math.abs(q.lat - lat) < 0.006);
    if (!p) plazas.push((p = { lon, lat, n: 0, names: new Map(), fastag: false }));
    p.lon = (p.lon * p.n + lon) / (p.n + 1);
    p.lat = (p.lat * p.n + lat) / (p.n + 1);
    p.n++;
    // A name that is only a generic word ("Toll Plaza", "Toll Boooth", "Toll Naka") says nothing: left out.
    const generic = !name.replace(/\b(toll|tol+|b+o+t+h+s?|plaza|gate|naka|nakka|barrier|nhai|booth)\b/gi, '').replace(/[\s/,.-]+/g, '');
    if (name && !generic) p.names.set(name, (p.names.get(name) ?? 0) + 1);
    if (e.tags?.['payment:fasttag'] === 'yes' || e.tags?.['payment:fastag'] === 'yes') p.fastag = true;
  }
  // Segment index of the open roads, by 1° cell.
  const cells = new Map();
  roads.forEach((r, ri) => {
    if (r.kind === 'uc') return;
    for (const l of r.lines) {
      let x = 0;
      let y = 0;
      let prev = null;
      for (let i = 0; i + 1 < l.length; i += 2) {
        x += l[i];
        y += l[i + 1];
        if (prev) {
          const key = `${Math.floor(x / 100)},${Math.floor(y / 100)}`;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push([ri, prev[0], prev[1], x, y]);
        }
        prev = [x, y];
      }
    }
  });
  const distTo = (px, py, [, ax, ay, bx, by]) => {
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  };
  const count = new Map();
  tolls = plazas.map((p) => {
    const px = p.lon / GRID;
    const py = p.lat / GRID;
    let best = null;
    let bestD = 3; // grid steps, about 3 km
    for (let cx = Math.floor(px / 100) - 1; cx <= Math.floor(px / 100) + 1; cx++) {
      for (let cy = Math.floor(py / 100) - 1; cy <= Math.floor(py / 100) + 1; cy++) {
        for (const sg of cells.get(`${cx},${cy}`) ?? []) {
          const d = distTo(px, py, sg);
          // An NH wins over an expressway at the same distance only if clearly nearer.
          if (d < bestD) { bestD = d; best = sg[0]; }
        }
      }
    }
    if (best != null) count.set(best, (count.get(best) ?? 0) + 1);
    const name = [...p.names.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const r = best != null ? roads[best] : null;
    return {
      // Position in thousandths of a degree (about 100 m).
      x: Math.round(p.lon * 1000),
      y: Math.round(p.lat * 1000),
      ...(name ? { name } : {}),
      ...(r ? { road: r.ref && r.kind === 'nh' ? r.ref : r.name ?? r.ref } : {}),
      ...(p.fastag ? { fastag: true } : {}),
    };
  });
  for (const [ri, n] of count) roads[ri].tolls = n;
  console.log(`Toll plazas: ${tolls.length} (from ${j.elements.length} OSM booths), ${[...count.values()].reduce((a, b) => a + b, 0)} on our roads (OSM data as of ${j.osm3s?.timestamp_osm_base})`);
  tolls.osmBase = j.osm3s?.timestamp_osm_base ?? '';
}

const note =
  'National highways and expressways in India, made by India Monitor (web/scripts/prepare-roads.mjs) from OpenStreetMap. ' +
  'Lines are simplified (snapped to a 0.01 degree grid, about 1 km). Each line is [x0, y0, dx1, dy1, ...]: x = lon*100, y = lat*100, ' +
  'then steps from the point before. Mapped roads only: not live traffic, closures or works. ' +
  'Data (c) OpenStreetMap contributors, available under the Open Database License (ODbL 1.0): https://opendatacommons.org/licenses/odbl/1-0/ . ' +
  'This file is a derived database and is offered under the ODbL too.';
const head = {
  source: {
    name: 'OpenStreetMap',
    credit: '© OpenStreetMap contributors',
    url: 'https://www.openstreetmap.org/copyright',
    licence: 'ODbL 1.0',
    licenceUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
    osmBase,
    // OSM data date of the under-construction roads (one extra query, a day later).
    ucBase: ucBase || undefined,
  },
  generatedAt: new Date().toISOString(),
  grid: GRID,
};
// Two files, so a phone at India zoom loads only the main roads:
//   roads.json        expressways (30 km or longer) and main NHs (one or two digits), loaded when the layer is switched on
//   roads-spurs.json  NH spurs (three digits) and short expressway pieces, loaded only when the visitor zooms in
const write = (url, list, part) => {
  const json = JSON.stringify({ _note: note, part, ...head, roads: list });
  writeFileSync(url, json + '\n');
  return (json.length / 1024).toFixed(0);
};
const count = (k, tr) => roads.filter((r) => r.kind === k && (!tr || r.tier === tr)).length;
const mainKb = write(OUT, roads.filter((r) => r.tier === 1), 'main');
if (tolls) {
  const tj = JSON.stringify({
    _note:
      'Toll plazas in India as mapped by OpenStreetMap volunteers (barrier=toll_booth), booths within about 600 m merged into one plaza, ' +
      'made by India Monitor (web/scripts/prepare-roads.mjs). x = lon*1000, y = lat*1000. "road" is the nearest national highway or expressway on our map ' +
      '(within about 3 km). No toll fees. Data (c) OpenStreetMap contributors, ODbL 1.0; this file is offered under the ODbL too.',
    source: { ...head.source, osmBase: tolls.osmBase },
    generatedAt: head.generatedAt,
    tolls: [...tolls],
  });
  writeFileSync(new URL('../public/data/road-tolls.json', import.meta.url), tj + '\n');
  console.log(`road-tolls.json ${(tj.length / 1024).toFixed(0)} KB`);
}
const spurKb = write(OUT_SPURS, roads.filter((r) => r.tier === 2), 'spurs');
console.log(
  `roads.json ${mainKb} KB (${count('ex', 1)} expressways, ${count('nh', 1)} main NHs), ` +
  `roads-spurs.json ${spurKb} KB (${count('nh', 2)} NH spurs, ${count('ex', 2)} short expressway pieces), ` +
  `${count('uc', 1)} + ${count('uc', 2)} roads being built, ${points} points`,
);
