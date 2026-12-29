import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/roads.css';

// The "Roads and highways" map layer: India's national highways and expressways
// as lines, from public/data/roads.json (main roads) and roads-spurs.json (NH spurs
// and short pieces), made by `npm run roads` from OpenStreetMap (ODbL).
// These are MAPPED ROADS, simplified to about 1 km: not live traffic, closures or works
// (no open source for those was found; see docs/road-sources.md). Roads that OSM marks
// as under construction are drawn dashed.
// The main file is fetched when the visitor first switches the layer on; the spurs
// file when they zoom in far enough to see spurs, or search for a road.
// liveMap.ts calls place() on every redraw (lines are drawn once, the zoom scales them),
// placeNames() after all other labels (road number signs go only where there is room),
// and tip()/card() for hover and tap. The site is English only (rule 12).

/** ex = expressway, nh = national highway, uc = expressway or highway under construction. */
export type RoadKind = 'ex' | 'nh' | 'uc';

export interface Road {
  kind: RoadKind;
  /** 1 = expressways and roads being built (30 km or longer) and main NHs (one or two digits); 2 = NH spurs and short pieces. */
  tier: 1 | 2;
  /** "NH 44", "NE 4"; missing for some expressways known only by name. */
  ref?: string;
  /** Expressway name from OpenStreetMap ("Samruddhi Mahamarg"). */
  name?: string;
  /** Other OSM names used along much of the road ("Grand Trunk Road"). */
  alsoNames?: string[];
  /** Start and end towns of the NH route, as OSM's route has them. */
  from?: string;
  to?: string;
  /** OSM route relation id (NHs). */
  osmRel?: number;
  /** Under construction: what it will be. */
  builds?: 'ex' | 'nh';
  /** Under construction: OSM's opening_date tag, as tagged ("2027", "2026-06"). */
  opening?: string;
  /** Mapped length in India, rounded (from the simplified OSM lines). */
  km: number;
  /** State codes the line passes through. */
  states: string[];
  /** Each line: [x0, y0, dx1, dy1, ...] in grid steps (x = lon/grid, y = lat/grid). */
  lines: number[][];
}

export interface RoadsData {
  part: 'main' | 'spurs';
  source: { name: string; credit: string; url: string; licence: string; licenceUrl: string; osmBase: string; ucBase?: string };
  generatedAt: string;
  grid: number;
  roads: Road[];
}

type Box = [number, number, number, number];
/** The map's box grid (liveMap.ts BoxGrid): labels and markers never overlap what is in it. */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}

/** The kinds shown in the key, each also a switch. */
type Cls = 'ex' | 'nh' | 'spur' | 'uc';
const CLASSES: Cls[] = ['ex', 'nh', 'spur', 'uc'];
const clsOf = (r: Road): Cls => (r.kind === 'uc' ? 'uc' : r.kind === 'ex' ? 'ex' : r.tier === 1 ? 'nh' : 'spur');
/** Which kinds are shown (switches in the key). Kept while the visitor moves between pages. */
export const roadsShow: Record<Cls, boolean> = { ex: true, nh: true, spur: true, uc: true };

/** Zoom at which the spurs file is fetched and spurs are drawn. */
const SPUR_AT = 2;
/** Zoom at which road number signs and expressway names may appear. */
const SIGN_AT: Record<Cls, number> = { nh: 1.8, ex: 2.6, spur: 3.6, uc: 3 };
const SIGN_PX = 9.5;
/** A short tier-2 road (spur, short piece) is hidden below SPUR_AT. */
const hiddenBelowSpurZoom = (r: Road) => r.tier === 2;

const NOTE =
  'National highways and expressways as mapped by OpenStreetMap volunteers, simplified to about 1 km. Dashed: being built (as OSM marks it). Not live: no closures, works or traffic (no open source for those was found).';
const SHARE = 'Our road files are built from OSM data and offered under the same licence (ODbL).';
const CARD_NOTE =
  'Simplified line from OpenStreetMap: it can be up to about 1 km off, and some stretches may be missing or carry an old number. Length is what is mapped in India. Not live traffic or closures.';
const UC_NOTE =
  'Shown as OpenStreetMap volunteers mark it: "under construction" can mean anything from early works to nearly open, and some parts may already be open. Opening dates, where shown, are as mapped, not official.';

/** Each data file is fetched once per visit (map layer and state panel share it). */
const files = new Map<string, Promise<unknown>>();
function getJson<T>(file: string): Promise<T> {
  let p = files.get(file);
  if (!p) {
    p = fetch(`./data/${file}`).then((r) => {
      if (!r.ok) throw new Error(`${file}: ${r.status}`);
      return r.json();
    });
    p.catch(() => files.delete(file)); // a failed fetch is tried again next time
    files.set(file, p);
  }
  return p as Promise<T>;
}

/** A road the visitor asked for on a state page ("NH 44"), found once the map's layer has loaded. */
let pendingFind = '';
export function findRoadOnMap(q: string): void {
  pendingFind = q;
}

const link = (url: string, text: string) =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`;

/** OSM's credit and the licence, both linked (OSMF attribution guidelines). */
function credit(d: RoadsData): string {
  return `${link(d.source.url, d.source.credit)} · <a href="${esc(safeUrl(d.source.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(d.source.licence)}</a>`;
}

/** "2026-12-28T15:41:19Z" → "28 Dec 2026". */
const dateText = (iso: string | undefined) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '';
};

/** Short text on the map: the number sign ("NH 44"), or the expressway's name. */
const signText = (r: Road) => (r.kind !== 'nh' && r.name ? r.name.replace(/\s+Expressway$/i, ' Expy') : r.ref ?? '');

/** Title on the card. */
function title(r: Road): string {
  if (r.kind !== 'nh') return r.name || `${r.ref} (${r.kind === 'uc' ? 'being built' : 'expressway section'})`;
  return `${r.ref} · National Highway ${r.ref!.slice(3)}`;
}

function typeText(r: Road): string {
  if (r.kind === 'uc') return r.builds === 'nh' ? 'Highway under construction' : 'Expressway under construction';
  if (r.kind === 'ex') return r.name ? 'Expressway' : 'Expressway section';
  return r.tier === 1 ? 'National highway (main)' : 'National highway (spur or link)';
}

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(s: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return s.length * 6;
  measureCtx.font = `700 ${SIGN_PX}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(s).width);
}

/** "nh48", "NH-48", "48", "ne 4" → "NH 48" / "NE 4"; anything else → null. */
function refQuery(q: string): string | null {
  const m = q.trim().match(/^(?:(N\s*[HE])\s*-?\s*)?(\d{1,3}[A-Z]{0,2})$/i);
  if (!m) return null;
  return `${(m[1] ?? 'NH').replace(/\s+/g, '').toUpperCase()} ${m[2].toUpperCase()}`;
}

/** Key, search, note and source under the map (shown while the layer is on). */
export function roadsShell(_lang: Lang): string {
  const sw = (c: Cls, label: string) =>
    `<li><button type="button" class="rd-sw" data-rds="${c}" aria-pressed="${roadsShow[c]}" title="Tap to hide or show on the map">
      <svg viewBox="0 -4 22 8" aria-hidden="true">${c === 'ex' ? '<path class="rd-l rd-l--ex-case" d="M1 0H21"/><path class="rd-l rd-l--ex" d="M1 0H21"/>' : `<path class="rd-l rd-l--${c}" d="M1 0H21"/>`}</svg>${esc(label)}</button></li>`;
  return `
      <div class="livemap__rd" hidden>
        <span class="livemap__rdhead">Roads and highways:</span>
        <ul>${sw('ex', 'Expressways')}${sw('nh', 'Main national highways')}${sw('spur', 'NH spurs (zoom in)')}${sw('uc', 'Being built')}</ul>
        <form class="rd-find" role="search">
          <label class="rd-find__label" for="rd-find-q">Find a road</label>
          <input id="rd-find-q" class="rd-find__q" type="search" list="rd-find-list" placeholder="NH 48, Yamuna Expressway…" autocomplete="off" enterkeyhint="search">
          <datalist id="rd-find-list"></datalist>
          <button type="submit" class="rd-find__go">Find</button>
          <span class="rd-find__msg" role="status" aria-live="polite"></span>
        </form>
        <p class="livemap__rdnote">${esc(NOTE)}</p>
        <p class="livemap__rdsrc"></p>
      </div>`;
}

export function createRoadsLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
  /** Zooms the map to show a box in map units; minK = at least this zoom. */
  focusBox?: (x0: number, y0: number, x1: number, y1: number, minK: number) => void;
  /** Opens a card in the map's pop-up, with an element to mark active. */
  openPop?: (html: string, el: Element | null) => void;
}) {
  const { section, svgEl, project, lang } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-roads')!;
  // Roads go under every other layer (pipelines included) and under all labels.
  const firstLayer = svgEl.querySelector('.zoomable > .layer');
  if (firstLayer && firstLayer !== group) firstLayer.before(group);
  group.innerHTML = `<g class="rd-part rd-part--spurs"></g><g class="rd-part rd-part--main"></g><path class="rd-sel" d=""/><g class="rd-signs"></g>`;
  const sel = group.querySelector<SVGPathElement>('.rd-sel')!;

  let main: RoadsData | null = null;
  let spurs: RoadsData | null = null;
  let mainRequested = false;
  let spursRequested = false;
  let roads: Road[] = [];
  /** Projected points of each road (same index as roads), for search zoom. */
  let roadPts: [number, number][][] = [];
  type Sign = { r: Road; el: SVGGElement; w: number; pts: [number, number][] };
  let signs: Sign[] = [];
  let lastToScreen: ((x: number, y: number) => [number, number]) | null = null;
  let lastScale = '';
  let lastView = { w: 0, h: 0 };
  let lastK = 1;
  /** Callbacks waiting for both files (a search typed before they loaded). */
  let waiting: (() => void)[] = [];

  function applyShow() {
    for (const c of CLASSES) group.classList.toggle(`rd-hide-${c}`, !roadsShow[c]);
  }
  applyShow();
  const box = section.querySelector<HTMLElement>('.livemap__rd')!;
  box.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.rd-sw');
    if (!b) return;
    const c = b.dataset.rds as Cls;
    roadsShow[c] = !roadsShow[c];
    b.setAttribute('aria-pressed', String(roadsShow[c]));
    applyShow();
    o.redraw();
  });

  /** Decodes one road's lines to projected map points. */
  function pointsOf(r: Road, grid: number): [number, number][][] {
    return r.lines.map((l) => {
      const out: [number, number][] = [];
      let x = 0;
      let y = 0;
      for (let i = 0; i + 1 < l.length; i += 2) {
        x += l[i];
        y += l[i + 1];
        out.push(project(x * grid, y * grid));
      }
      return out;
    });
  }

  function lineEl(r: Road, dd: string): string {
    const c = clsOf(r);
    const t2 = r.tier === 2 ? ' rd-t2' : '';
    if (c === 'ex') return `<path class="rd-l rd-l--ex-case rd-c-ex${t2}" d="${dd}"/><path class="rd-l rd-l--ex rd-c-ex${t2}" d="${dd}"/>`;
    return `<path class="rd-l rd-l--${c} rd-c-${c}${t2}" d="${dd}"/>`;
  }

  function draw(d: RoadsData) {
    const start = roads.length;
    const parts = d.roads.map((r) => pointsOf(r, d.grid));
    const pathOf = (pp: [number, number][][]) => pp.map((l) => 'M' + l.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')).join('');
    const paths = parts.map(pathOf);
    roads.push(...d.roads);
    roadPts.push(...parts.map((p) => p.flat()));
    // Smaller roads first, so the bigger ones are drawn (and tapped) on top; roads being built under open ones.
    const order = d.roads
      .map((r, i) => ({ r, i: start + i, dd: paths[i] }))
      .reverse()
      .sort((a, b) => (a.r.kind === 'uc' ? 0 : 1) - (b.r.kind === 'uc' ? 0 : 1));
    const target = group.querySelector(`.rd-part--${d.part}`)!;
    target.innerHTML = `
      <g class="rd-lines">${order.map(({ r, dd }) => lineEl(r, dd)).join('')}</g>
      <g class="rd-hits">${order
        .map(({ r, i, dd }) => `<path class="rd-hit rd-c-${clsOf(r)}${r.tier === 2 ? ' rd-t2' : ''}" data-rd="${i}" d="${dd}" tabindex="0" role="button" aria-label="${esc(`${title(r)} (${typeText(r)})`)}"/>`)
        .join('')}</g>`;
    // Number signs (and expressway names): tried along the road until one has room.
    const signG = group.querySelector('.rd-signs')!;
    const html = d.roads
      .map((r) => {
        const s = signText(r);
        const wd = textWidth(s) + 8;
        return `<g class="rd-sign rd-sign--${clsOf(r)} rd-c-${clsOf(r)}" display="none"><rect x="${-wd / 2}" y="-7" width="${wd}" height="14" rx="${r.kind !== 'nh' ? 7 : 2.5}"/><text text-anchor="middle" dy="0.35em">${esc(s)}</text></g>`;
      })
      .join('');
    signG.insertAdjacentHTML('beforeend', html);
    const signEls = [...signG.querySelectorAll<SVGGElement>('.rd-sign')].slice(start);
    signs.push(...d.roads.map((r, i) => ({ r, el: signEls[i], w: textWidth(signText(r)) + 8, pts: parts[i].flat() })));
    const rank = (r: Road) => (r.kind === 'nh' ? 0 : r.kind === 'ex' ? 1 : 2);
    signs.sort((a, b) => a.r.tier - b.r.tier || rank(a.r) - rank(b.r) || b.r.km - a.r.km);
    sourceLine();
    fillList();
    o.redraw();
    if (main && spurs) {
      const w = waiting;
      waiting = [];
      w.forEach((f) => f());
    }
  }

  function sourceLine() {
    if (!main) return;
    const n = roads.length;
    const as = dateText(main.source.osmBase);
    section.querySelector('.livemap__rdsrc')!.innerHTML =
      `Roads and highways: ${credit(main)}${as ? ` · map data as of ${esc(as)}` : ''} · ${n} roads${spurs ? '' : ' (spurs load when you zoom in)'} · <span>${esc(SHARE)}</span>`;
  }

  /** Suggestions for the search box: every expressway name and road number. */
  function fillList() {
    const list = section.querySelector('#rd-find-list');
    if (!list) return;
    const names = new Set<string>();
    for (const r of roads) {
      if (r.name) names.add(r.name);
      if (r.ref && r.kind === 'nh') names.add(r.ref);
    }
    list.innerHTML = [...names]
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      .map((n) => `<option value="${esc(n)}"></option>`)
      .join('');
  }

  function load(file: string, done: (d: RoadsData) => void, fail: () => void) {
    getJson<RoadsData>(file)
      .then((d) => {
        if (section.isConnected) done(d);
      })
      .catch((err) => {
        console.error(err);
        fail();
        section.querySelector('.livemap__rdsrc')!.textContent = 'Road data could not be loaded.';
        msg('');
      });
  }

  function ensureMain() {
    if (!layerOn.roads || mainRequested) return;
    mainRequested = true;
    load('roads.json', (d) => { main = d; draw(d); ensureSpurs(); }, () => (mainRequested = false));
  }
  /** Set by a search: the spurs file is wanted at any zoom, as soon as the main file is in. */
  let wantSpurs = false;
  function ensureSpurs(force = false) {
    if (force) wantSpurs = true;
    if (!layerOn.roads || !main || spursRequested || (!wantSpurs && (lastK < SPUR_AT || !roadsShow.spur))) return;
    spursRequested = true;
    load('roads-spurs.json', (d) => { spurs = d; draw(d); }, () => (spursRequested = false));
  }

  // ---- find a road
  const form = box.querySelector<HTMLFormElement>('.rd-find')!;
  const input = form.querySelector<HTMLInputElement>('.rd-find__q')!;
  const msgEl = form.querySelector<HTMLElement>('.rd-find__msg')!;
  const msg = (s: string) => (msgEl.textContent = s);

  /** Best matches first: the exact number, then names starting with the words, then names containing them. */
  function matches(q: string): number[] {
    const ref = refQuery(q);
    const low = q.trim().toLowerCase();
    const score = (r: Road): number => {
      if (ref && r.ref === ref) return r.kind === 'nh' ? 0 : 1;
      const names = [r.name, ...(r.alsoNames ?? [])].filter(Boolean).map((s) => s!.toLowerCase());
      if (names.some((n) => n === low)) return 2;
      if (names.some((n) => n.startsWith(low))) return 3;
      if (low.length >= 3 && names.some((n) => n.includes(low))) return 4;
      return 9;
    };
    return roads
      .map((r, i) => ({ i, s: score(r) }))
      .filter((x) => x.s < 9)
      .sort((a, b) => a.s - b.s || roads[b.i].km - roads[a.i].km)
      .map((x) => x.i);
  }

  /** Zooms to a road, marks it and opens its card. */
  function show(i: number) {
    const r = roads[i];
    const c = clsOf(r);
    if (!roadsShow[c]) {
      roadsShow[c] = true;
      box.querySelector(`.rd-sw[data-rds="${c}"]`)?.setAttribute('aria-pressed', 'true');
      applyShow();
    }
    const pts = roadPts[i];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    o.focusBox?.(x0, y0, x1, y1, hiddenBelowSpurZoom(r) ? SPUR_AT : 1);
    const hit = group.querySelector(`.rd-hit[data-rd="${i}"]`);
    sel.setAttribute('d', hit?.getAttribute('d') ?? '');
    if (main) o.openPop?.(roadCard(r, main), sel);
  }

  function find() {
    const q = input.value.trim();
    if (!q) return;
    if (!main || !spurs) {
      msg('Loading roads…');
      waiting.push(find);
      ensureSpurs(true);
      return;
    }
    const m = matches(q);
    if (!m.length) {
      msg(`No road found for “${q}”. Try a number such as NH 48, or an expressway name.`);
      return;
    }
    const r = roads[m[0]];
    msg(m.length > 1 ? `${m.length} roads match; showing ${title(r)}.` : `Showing ${title(r)}.`);
    show(m[0]);
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    find();
  });
  // Start loading the spurs as soon as the visitor starts typing, so the search covers them.
  input.addEventListener('focus', () => ensureSpurs(true), { once: true });

  function sync() {
    box.hidden = !layerOn.roads;
    ensureMain();
    // Asked for from a state page: search for it once both files are in.
    if (pendingFind && layerOn.roads) {
      input.value = pendingFind;
      pendingFind = '';
      find();
    }
  }

  /** Every redraw: spurs only from SPUR_AT, and the spurs file when first needed. */
  function place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; k: number }) {
    lastToScreen = p.toScreen;
    lastScale = p.scale;
    lastView = { w: p.viewW, h: p.viewH };
    lastK = p.k;
    group.classList.toggle('rd-zoomed', p.k >= SPUR_AT);
    ensureSpurs();
  }

  /** After all other labels: road number signs, only where nothing else is. */
  function placeNames(p: { k: number; taken: Boxes; dotBoxes: Boxes }) {
    const toScreen = lastToScreen;
    const h = 14;
    for (const s of signs) {
      const c = clsOf(s.r);
      let at: [number, number] | undefined;
      if (toScreen && layerOn.roads && roadsShow[c] && p.k >= SIGN_AT[c] && (s.r.tier === 1 || p.k >= SPUR_AT) && signText(s.r)) {
        const boxAt = ([x, y]: [number, number]): Box => {
          const [sx, sy] = toScreen(x, y);
          return [sx - s.w / 2 - 2, sy - h / 2 - 1, sx + s.w / 2 + 2, sy + h / 2 + 1];
        };
        const inView = s.pts.filter((pt) => {
          const b = boxAt(pt);
          return b[0] >= 0 && b[2] <= lastView.w && b[1] >= 0 && b[3] <= lastView.h;
        });
        const tries = [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9].map((f) => inView[Math.round(f * (inView.length - 1))]).filter(Boolean);
        at = tries.find((pt) => {
          const b = boxAt(pt);
          if (p.taken.hits(...b) || p.dotBoxes.hits(...b)) return false;
          p.taken.add(...b);
          return true;
        });
      }
      if (at) {
        s.el.setAttribute('transform', `translate(${at[0]},${at[1]}) ${lastScale}`);
        s.el.removeAttribute('display');
      } else {
        s.el.setAttribute('display', 'none');
      }
    }
  }

  const roadOf = (target: Element): Road | null => {
    const el = target.closest('.rd-hit');
    return el ? (roads[Number(el.getAttribute('data-rd'))] ?? null) : null;
  };
  const kmText = (r: Road) => `about ${r.km.toLocaleString('en-IN')} km`;

  function tip(target: Element): string {
    const r = roadOf(target);
    if (!r || !layerOn.roads) return '';
    return `<strong>${esc(title(r))}</strong><span>${esc([typeText(r), kmText(r)].join(' · '))}</span>`;
  }

  const row = (label: string, value: string | undefined) => (value ? `<li><span>${esc(label)}</span><b>${esc(value)}</b></li>` : '');

  /** Link to the road on openstreetmap.org: the NH route, else the map at the road's middle. */
  function osmLink(r: Road, d: RoadsData): string {
    if (r.osmRel) return link(`https://www.openstreetmap.org/relation/${r.osmRel}`, 'See this route on OpenStreetMap');
    const l = r.lines[0];
    let x = 0;
    let y = 0;
    const mid = Math.floor(l.length / 4) * 2;
    for (let i = 0; i <= mid && i + 1 < l.length; i += 2) {
      x += l[i];
      y += l[i + 1];
    }
    return link(`https://www.openstreetmap.org/#map=11/${(y * d.grid).toFixed(3)}/${(x * d.grid).toFixed(3)}`, 'See it on OpenStreetMap');
  }

  function roadCard(r: Road, d: RoadsData): string {
    const states = r.states.map((c) => (getState(c) ? pick(getState(c)!.name, lang) : c)).join(', ');
    const asOf = dateText(r.kind === 'uc' ? d.source.ucBase || d.source.osmBase : d.source.osmBase);
    return `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips"><span>Roads and highways</span><span>${r.kind === 'uc' ? 'Being built' : 'Mapped roads, not live traffic'}</span></div>
      <h3>${esc(title(r))}</h3>
      <p class="pop__place"><span class="rd-st rd-st--${clsOf(r)}">${esc(typeText(r))}</span>${r.kind !== 'nh' && r.ref && r.name ? ` · <span>${esc(r.ref)}</span>` : ''}</p>
      <ul class="pop__og">
        ${r.kind !== 'nh' ? row('Number', r.ref) : ''}
        ${row('Runs', r.from && r.to ? `${r.from} to ${r.to}` : undefined)}
        ${row(r.kind === 'uc' ? 'Mapped length being built' : 'Mapped length', kmText(r))}
        ${row('Opening (as mapped)', r.opening)}
        ${row('Also called', r.alsoNames?.join(', '))}
        ${row('Map data as of', asOf)}
      </ul>
      ${states ? `<p class="rd-states"><span>States:</span> ${esc(states)}</p>` : ''}
      <p class="pop__note">${esc(r.kind === 'uc' ? UC_NOTE : CARD_NOTE)}</p>
      <p class="rd-osm">${osmLink(r, d)}</p>
      <div class="pop__meta">${credit(d)}</div>`;
  }

  /** Tap on a road: the card, and the element to mark active. */
  function card(target: Element): { html: string; el: Element | null } | null {
    if (!main || !layerOn.roads) return null;
    const r = roadOf(target);
    if (!r) return null;
    sel.setAttribute('d', target.closest('.rd-hit')!.getAttribute('d') ?? '');
    return { html: roadCard(r, main), el: sel };
  }

  return { sync, place, placeNames, tip, card };
}

// ---- "Roads and highways" panel on state pages (filled by main.ts after render)

interface NhLength {
  source: { name: string; detail: string; url: string; licence: string; licenceUrl: string; attribution: string };
  asOf: string;
  totalKm: number;
  states: Record<string, number>;
}

const numSort = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

export function fillRoadsStateDash(root: HTMLElement, _lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-rd]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  Promise.all([
    getJson<RoadsData>('roads.json'),
    getJson<RoadsData>('roads-spurs.json'),
    getJson<NhLength>('nh-length.json').catch(() => null), // the official table is optional
  ])
    .then(([main, spurs, official]) => {
      if (!panel.isConnected) return;
      const here = [...main.roads, ...spurs.roads].filter((r) => r.states.includes(code));
      const km = official?.states[code];
      if (!here.length && km == null) return; // nothing to show: the panel stays hidden
      const nhMain = here.filter((r) => r.kind === 'nh' && r.tier === 1).map((r) => r.ref!).sort(numSort);
      const nhSpur = here.filter((r) => r.kind === 'nh' && r.tier === 2).length;
      // One chip per name: a name-only road split into far-apart pieces appears once (the longest piece).
      const byName = (list: Road[]) => [...new Map([...list].sort((a, b) => a.km - b.km).map((r) => [r.name!, r])).values()].sort((a, b) => b.km - a.km);
      const ex = byName(here.filter((r) => r.kind === 'ex' && r.name && r.tier === 1));
      const uc = byName(here.filter((r) => r.kind === 'uc' && r.name));
      const rank = official && km != null ? Object.values(official.states).filter((v) => v > km).length + 1 : 0;
      const count = official ? Object.keys(official.states).length : 0;
      const chip = (q: string, text = q) =>
        `<li><button type="button" class="rd-sd__chip" data-action="show-roads" data-road-q="${esc(q)}">${esc(text)}</button></li>`;
      const asOf = dateText(main.source.osmBase);
      panel.innerHTML = `
        <header class="panel__head"><h2 id="sd-rd">Roads and highways</h2></header>
        <div class="panel__body rd-sd">
          ${km != null ? `<p class="rd-sd__big"><b>${km.toLocaleString('en-IN')} km</b> of national highways
            <span>official length on ${esc(dateText(official!.asOf + 'T12:00:00Z'))} · ${rank === 1 ? 'longest' : `${rank}${['th', 'st', 'nd', 'rd'][rank % 10 > 3 || [11, 12, 13].includes(rank % 100) ? 0 : rank % 10]} longest`} of ${count} states and UTs · ${((km / official!.totalKm) * 100).toFixed(1)}% of India's ${official!.totalKm.toLocaleString('en-IN')} km</span></p>` : ''}
          ${nhMain.length ? `<h3 class="rd-sd__h">Main national highways on our map · ${nhMain.length}</h3><ul class="rd-sd__chips">${nhMain.map((r) => chip(r)).join('')}</ul>` : ''}
          ${nhSpur ? `<p class="rd-sd__line">Plus ${nhSpur} NH spurs and links (three-digit numbers).</p>` : ''}
          ${ex.length ? `<h3 class="rd-sd__h">Expressways · ${ex.length}</h3><ul class="rd-sd__chips">${ex.map((r) => chip(r.name!)).join('')}</ul>` : ''}
          ${uc.length ? `<h3 class="rd-sd__h">Being built (as OpenStreetMap marks it) · ${uc.length}</h3><ul class="rd-sd__chips rd-sd__chips--uc">${uc
            .slice(0, 8)
            .map((r) => chip(r.name!, r.opening ? `${r.name} (opening ${r.opening}, as mapped)` : r.name))
            .join('')}</ul>` : ''}
          <p class="sdash__note">Road lists come from OpenStreetMap volunteers' map and can miss stretches or carry old numbers${km != null ? '; the length is the government\'s own figure' : ''}. Mapped roads only: not live traffic or closures. Tap a road to see it on the map.</p>
          <p class="sdash__src">Roads: ${credit(main)}${asOf ? ` · map data as of ${esc(asOf)}` : ''}</p>
          ${official ? `<p class="sdash__src">Length: ${esc(official.source.attribution)} ${link(official.source.url, 'data.gov.in')} (${esc(official.source.detail)})</p>` : ''}
          <button type="button" class="wpanel__map" data-action="show-roads">Show roads on the map →</button>
        </div>`;
      panel.hidden = false;
    })
    .catch((err) => console.error(err));
}
