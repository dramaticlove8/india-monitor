import type { Lang, Story } from '../data/types';
import { getState } from '../data/states';
import { esc, safeUrl } from '../lib/html';
import { layerOn } from './mapLayers';
import { businessStoriesNaming, businessStoryLine } from './businessLayer';
import '../styles/ironore.css';

// The "Iron ore mines" map layer: India's iron ore mines from public/data/iron-ore.json (made by
// `npm run industry` from Global Energy Monitor's Global Iron Ore Mines Tracker, CC BY 4.0).
// FIXED PLACES with GEM's latest yearly output and capacity; not live.
// Shown: working and proposed mines (owner's choice, 29 Dec 2026); mothballed and closed left out.
// The file is fetched only when the visitor first switches the layer on (or opens a state page).
// liveMap.ts calls place() after the heavy industry layer (mines give way to every name and marker,
// and to each other; bigger mines first) and before fires, plus tip()/card() for hover and tap.
// Zoomed out, each state shows one badge with its number of mines.
// Mines whose GEM point lies in another state than GEM names (offMap) are listed on the state page only.
// English only (rule 12); `lang` is kept for the shared function shape.

export type OreStatus = 'operating' | 'proposed';
export interface OreMine {
  name: string;
  otherNames?: string;
  owner?: string;
  parent?: string;
  place?: string;
  st?: string;
  stateName?: string;
  lat: number;
  lon: number;
  accuracy?: string;
  wiki?: string;
  status: OreStatus;
  started?: number;
  /** Latest yearly output GEM lists: [year, million tonnes]. */
  output?: [number, number];
  capMt?: number;
  reservesMt?: number;
  resourcesMt?: number;
  size: number;
  /** Steel plants that name this mine (GEM's steel tracker). */
  feeds?: string[];
  offMap?: boolean;
}
type GemSource = { name: string; dataset: string; release: string; citation: string; url: string; licence: string; licenceUrl: string };
export interface OreData { source: GemSource; generatedAt: string; mines: OreMine[] }

type Box = [number, number, number, number];
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}

const STATUS_NAME: Record<OreStatus, string> = { operating: 'Working', proposed: 'Proposed' };
const STATUSES: OreStatus[] = ['operating', 'proposed'];
const NOTE =
  'Iron ore mines of every size that Global Energy Monitor tracks. Bigger sign = bigger mine (design capacity, else latest output). ' +
  'Zoomed out, each state shows one badge with its number of mines; zoom in for single mines, which give way to names and other markers.';
const CARD_NOTE = 'Output is the latest yearly figure GEM lists; capacity is what the mine was designed for. Data from Global Energy Monitor; not live.';

/** Size class from capacity (million tonnes a year): 2 big (8+), 1 middle (2+), 0 small. */
const sizeClass = (m: OreMine): 0 | 1 | 2 => (m.size >= 8 ? 2 : m.size >= 2 ? 1 : 0);
const RADIUS = [4.2, 5.4, 6.8];
const BADGES_BELOW = 1.5;
const SHOW_AT = [2.4, BADGES_BELOW, BADGES_BELOW];
const NAME_AT = [5, 3.2, 2.4];
const NAME_PX = 10;
const BADGE_H = 16;

/** Own sign: a diamond (cut ore) with a small pick-axe; drawn around 0,0 with half-size r. */
function markerSvg(r: number, approx = false): string {
  const d = `M0 ${-r}L${r} 0L0 ${r}L${-r} 0Z`;
  const k = (r / 6).toFixed(2);
  return `${approx ? `<path class="ore__approx" d="M0 ${-(r + 2.4)}L${r + 2.4} 0L0 ${r + 2.4}L${-(r + 2.4)} 0Z"/>` : ''}<path class="ore__m" d="${d}"/>` +
    `<g transform="scale(${k})"><path class="ore__sign" d="M-2.6 2.4L1.2 -1.4M-0.6 -3.2Q1.8 -2.6 3 -0.2"/></g>`;
}
function badgeSvg(text: string, w: number): string {
  const h = BADGE_H;
  return `<rect class="ore-st__box" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${h / 2}"/>` +
    `<g transform="translate(${-w / 2 + 8} 0)"><path class="ore-st__m" d="M0 -4.5L4.5 0L0 4.5L-4.5 0Z"/></g>` +
    `<text class="ore-st__n" x="${-w / 2 + 15}" dy="0.35em">${esc(text)}</text>`;
}

const link = (url: string, text: string, attrs = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${attrs}>${esc(text)} ↗</a>`;
const fmt = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const shortName = (n: string) => n.replace(/\s+(iron ore\s+)?mines?$/i, '');
const stateNameOf = (m: OreMine) => (m.st ? getState(m.st)?.name.en : undefined) ?? m.stateName;
const where = (m: OreMine) => [m.place, stateNameOf(m)].filter(Boolean).join(', ');
/** GEM writes "natural person(s)" for mines owned by private individuals. */
const ownerText = (s?: string) => s?.replace(/\bnatural person\(s\)/gi, 'private individual(s)');
const outputText = (m: OreMine) => (m.output ? `${fmt(m.output[1])} million tonnes (${m.output[0]})` : undefined);
const headline = (m: OreMine) => (m.capMt ? `${fmt(m.capMt)} Mt/yr capacity` : m.output ? `${fmt(m.output[1])} Mt mined in ${m.output[0]}` : undefined);

export const oreShowStatus: Record<OreStatus, boolean> = { operating: true, proposed: true };
const shown = (m: OreMine) => oreShowStatus[m.status] && !m.offMap;

function credit(d: OreData): string {
  const s = d.source;
  return `${link(s.url, `${s.name}, ${s.dataset} (${s.release})`)} <a href="${esc(safeUrl(s.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(s.licence)}</a>`;
}

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(str: string, weight = 600): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return str.length * 6;
  measureCtx.font = `${weight} ${NAME_PX}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(str).width);
}

let oreFile: Promise<OreData> | null = null;
function loadOre(): Promise<OreData> {
  oreFile ??= fetch('./data/iron-ore.json').then((r) => {
    if (!r.ok) throw new Error(`iron-ore.json: ${r.status}`);
    return r.json() as Promise<OreData>;
  });
  oreFile.catch(() => (oreFile = null));
  return oreFile;
}

/** "Tata Steel Ltd [100.0%]" → "Tata Steel": the names a headline would use. */
const COMPANY_TAIL = /\s+(ltd|limited|pvt|private|corp|corporation|inc|co|sa|ag|bv|plc|llc)\.?$/i;
const GENERIC = /^(india|indian|small shareholders?|government|others?|unknown|birla)$/i;
function ownerNames(m: OreMine): string[] {
  const out = new Set<string>();
  for (const part of [m.owner, m.parent].filter(Boolean).join(';').split(/;\s*/)) {
    let n = part.replace(/\[[^\]]*\]/g, '').replace(/\([^)]*\)/g, '').trim();
    for (let prev = ''; prev !== n; ) [prev, n] = [n, n.replace(COMPANY_TAIL, '').trim()];
    if (n.length >= 4 && !GENERIC.test(n)) out.add(n);
  }
  return [...out];
}

// ---------- summaries (badge card, state page) ----------

type Sum = { mines: OreMine[]; working: number; proposed: number; capMt: number; outMt: number; outYears: Set<number> };
function sumOf(list: OreMine[]): Sum {
  const s: Sum = { mines: [...list].sort((a, b) => b.size - a.size), working: 0, proposed: 0, capMt: 0, outMt: 0, outYears: new Set() };
  for (const m of list) {
    if (m.status === 'operating') {
      s.working++;
      s.capMt += m.capMt ?? 0;
      if (m.output) { s.outMt += m.output[1]; s.outYears.add(m.output[0]); }
    } else s.proposed++;
  }
  return s;
}
const yearsText = (ys: Set<number>) => {
  const a = [...ys].sort();
  return a.length ? (a.length === 1 ? String(a[0]) : `${a[0]}–${a[a.length - 1]}`) : '';
};
function sumHtml(s: Sum, india?: Sum): string {
  const share = (a: number, b?: number) => (b ? ` (${Math.round((a / b) * 1000) / 10}% of India's)` : '');
  return `<ul class="ore-sum">
    <li><b>${s.working}</b> working${s.proposed ? `, <b>${s.proposed}</b> proposed` : ''}</li>
    ${s.capMt ? `<li>Working capacity <b>${fmt(Math.round(s.capMt * 10) / 10)} Mt a year</b>${share(s.capMt, india?.capMt)}</li>` : ''}
    ${s.outMt ? `<li>Mined <b>${fmt(Math.round(s.outMt * 10) / 10)} Mt</b> in the latest year GEM lists (${yearsText(s.outYears)})${share(s.outMt, india?.outMt)}</li>` : ''}
  </ul>`;
}
const mineRow = (m: OreMine) =>
  `<li><b>${esc(shortName(m.name))}</b> · ${STATUS_NAME[m.status].toLowerCase()}${headline(m) ? ` · ${esc(headline(m)!)}` : ''}${m.owner ? ` · <small>${esc(ownerText(m.owner)!)}</small>` : ''}${m.offMap ? ' · <small>not on the map (GEM\'s point is outside this state)</small>' : ''}</li>`;

// ---------- key ----------

export function ironOreShell(_lang: Lang): string {
  const status = (x: OreStatus) =>
    `<li><button type="button" class="ore-sw" data-oret="${x}" aria-pressed="${oreShowStatus[x]}" title="Tap to hide or show">
      <svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="ore ore--${x}">${markerSvg(6)}</g></svg>${STATUS_NAME[x]}</button></li>`;
  return `
      <div class="livemap__ore" hidden>
        <span class="livemap__orehead">Iron ore mines:</span>
        <ul>${STATUSES.map(status).join('')}
          <li class="ore-keyitem"><svg viewBox="-10 -10 20 20" aria-hidden="true"><g class="ore ore--operating">${markerSvg(5, true)}</g></svg>Approximate place</li>
          <li class="ore-keyitem"><svg viewBox="-12 -9 24 18" aria-hidden="true"><g class="ore-st">${badgeSvg('9', 16)}</g></svg>Mines in a state (zoomed out)</li>
        </ul>
        <p class="livemap__orenote">${NOTE}</p>
        <p class="livemap__orehid" aria-live="polite"></p>
        <p class="livemap__oresrc"></p>
      </div>`;
}

// ---------- the map layer ----------

export function createIronOreLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  stories?: Story[];
  sample?: boolean;
  /** The state's centre on the map: a fallback spot for its badge when the mines' own area is crowded. */
  centreOf?: (code: string) => [number, number] | undefined;
  redraw: () => void;
}) {
  const { section, svgEl, project } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-ironore')!;
  let data: OreData | null = null;
  let requested = false;
  type Mark = { m: OreMine; i: number; x: number; y: number; r: number; cls: 0 | 1 | 2; el: SVGGElement; name: SVGTextElement; more: SVGTextElement; w: number; side?: string };
  let marks: Mark[] = [];
  type Badge = { st: string; el: SVGGElement; cands: [number, number][]; w: number };
  let badges: Badge[] = [];
  let badgesG: SVGGElement | null = null;
  let badgeKey = '';

  const key = section.querySelector<HTMLElement>('.livemap__ore')!;
  key.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.ore-sw');
    if (!b?.dataset.oret) return;
    const x = b.dataset.oret as OreStatus;
    oreShowStatus[x] = !oreShowStatus[x];
    b.setAttribute('aria-pressed', String(oreShowStatus[x]));
    o.redraw();
  });

  function draw(d: OreData) {
    const list = d.mines.map((m, i) => ({ m, i, cls: sizeClass(m) })).filter((x) => !x.m.offMap);
    group.innerHTML = list
      .map(({ m, cls, i }) => `<g class="ore ore--${m.status}" data-ore="${i}" display="none" tabindex="0" role="button"
          aria-label="${esc(`${m.name} (iron ore mine, ${STATUS_NAME[m.status]}${m.accuracy === 'approximate' ? ', approximate place' : ''})`)}">${markerSvg(RADIUS[cls], m.accuracy === 'approximate')}<text class="ore__name" display="none" dy="0.35em">${esc(shortName(m.name))}</text><text class="ore__more" display="none" text-anchor="end"></text></g>`)
      .reverse()
      .join('') + '<g class="ore-badges"></g>';
    badgesG = group.querySelector('.ore-badges');
    badgeKey = '';
    const byIndex = new Map<number, SVGGElement>();
    group.querySelectorAll<SVGGElement>('.ore[data-ore]').forEach((el) => byIndex.set(Number(el.dataset.ore), el));
    marks = list.map(({ m, cls, i }) => {
      const [x, y] = project(m.lon, m.lat);
      const el = byIndex.get(i)!;
      return { m, i, x, y, r: RADIUS[cls], cls, el, name: el.querySelector('.ore__name')!, more: el.querySelector('.ore__more')!, w: textWidth(shortName(m.name)) };
    });
    section.querySelector('.livemap__oresrc')!.innerHTML =
      `Iron ore mines: ${credit(d)} · ${d.mines.filter((m) => m.status === 'operating').length} working, ${d.mines.filter((m) => m.status === 'proposed').length} proposed`;
    o.redraw();
  }

  function buildBadges() {
    if (!data || !badgesG) return;
    const k = JSON.stringify(oreShowStatus);
    if (k === badgeKey) return;
    badgeKey = k;
    const byState = new Map<string, Mark[]>();
    for (const mk of marks) if (mk.m.st && shown(mk.m)) byState.set(mk.m.st, [...(byState.get(mk.m.st) ?? []), mk]);
    badges = [...byState].map(([st, ms]) => {
      const w8 = (mk: Mark) => Math.max(mk.m.size, 0.3);
      const ws = ms.reduce((a, mk) => a + w8(mk), 0);
      const mid: [number, number] = [ms.reduce((a, mk) => a + mk.x * w8(mk), 0) / ws, ms.reduce((a, mk) => a + mk.y * w8(mk), 0) / ws];
      const centre = o.centreOf?.(st);
      const cands: [number, number][] = [mid, ...ms.slice(0, 4).map((mk): [number, number] => [mk.x, mk.y]), ...(centre ? [centre] : [])];
      return { st, el: null as unknown as SVGGElement, cands, w: 22 + textWidth(String(ms.length), 700) };
    });
    badgesG.innerHTML = badges
      .map((b) => {
        const n = byState.get(b.st)!.length;
        return `<g class="ore ore-st" data-ore-st="${b.st}" display="none" tabindex="0" role="button" aria-label="${esc(`${getState(b.st)?.name.en ?? b.st}: ${n} iron ore ${n === 1 ? 'mine' : 'mines'}`)}">${badgeSvg(String(n), b.w)}</g>`;
      })
      .join('');
    badgesG.querySelectorAll<SVGGElement>('.ore-st').forEach((el, i) => (badges[i].el = el));
  }

  function ensure() {
    if (!layerOn.ironore || requested) return;
    requested = true;
    loadOre()
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw(d);
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__oresrc')!.textContent = 'Iron ore mine data could not be loaded.';
      });
  }

  function sync() {
    key.hidden = !layerOn.ironore;
    ensure();
  }

  /** After every name and marker (heavy industry included): a mine or badge shows only in free room; fires keep off it. */
  function place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; k: number; taken: Boxes; dotBoxes: Boxes; own: Boxes }) {
    const zoomedOut = p.k < BADGES_BELOW;
    if (!layerOn.ironore) {
      for (const mk of marks) mk.el.setAttribute('display', 'none');
      for (const b of badges) b.el.setAttribute('display', 'none');
      return;
    }
    const rect = svgEl.getBoundingClientRect();
    svgEl.querySelectorAll('.layer-oilgas .og, .layer-earthquakes .eq__c, .net-ic').forEach((el) => {
      if (el.closest('[display="none"]')) return;
      const r = el.getBoundingClientRect();
      if (r.width || r.height) p.own.add(r.left - rect.left, r.top - rect.top, r.right - rect.left, r.bottom - rect.top);
    });
    const inView = (b: Box) => b[2] > 0 && b[0] < p.viewW && b[3] > 0 && b[1] < p.viewH;
    const free = (b: Box) => inView(b) && !p.taken.hits(...b) && !p.dotBoxes.hits(...b) && !p.own.hits(...b);
    const placed: Box[] = [];

    buildBadges();
    const unit = 1 / Math.max(1e-9, p.toScreen(1, 0)[0] - p.toScreen(0, 0)[0]);
    const NUDGE: [number, number][] = [[0, 0], [0, -14], [0, 14], [-22, 0], [22, 0], [-18, -14], [18, -14], [-18, 14], [18, 14]];
    for (const b of badges) {
      let at: [number, number] | undefined;
      if (zoomedOut) {
        search: for (const [x, y] of b.cands) {
          const [sx0, sy0] = p.toScreen(x, y);
          for (const [dx, dy] of NUDGE) {
            const sx = sx0 + dx;
            const sy = sy0 + dy;
            const box: Box = [sx - b.w / 2 - 1, sy - BADGE_H / 2 - 1, sx + b.w / 2 + 1, sy + BADGE_H / 2 + 1];
            if (!free(box)) continue;
            p.own.add(...box);
            placed.push(box);
            at = [x + dx * unit, y + dy * unit];
            break search;
          }
        }
      }
      if (at) {
        b.el.setAttribute('transform', `translate(${at[0]},${at[1]}) ${p.scale}`);
        b.el.removeAttribute('display');
      } else b.el.setAttribute('display', 'none');
    }

    const R = (mk: Mark) => mk.r + (mk.m.accuracy === 'approximate' ? 3 : 1);
    const visible: Mark[] = [];
    /** Mines in view that had no room: counted on the nearest shown mine ("+3") and in the key. */
    const crowded: [number, number][] = [];
    for (const mk of marks) {
      let show = !zoomedOut && shown(mk.m) && p.k >= SHOW_AT[mk.cls];
      if (show) {
        const [sx, sy] = p.toScreen(mk.x, mk.y);
        const r = R(mk);
        const box: Box = [sx - r, sy - r, sx + r, sy + r];
        const inner = r * 0.6;
        const there = inView(box);
        show = there && !p.taken.hits(...box) && !p.dotBoxes.hits(...box) && !p.own.hits(sx - inner, sy - inner, sx + inner, sy + inner);
        if (show) { p.own.add(...box); placed.push(box); visible.push(mk); }
        else if (there) crowded.push([sx, sy]);
      } else if (!zoomedOut && shown(mk.m)) {
        const [sx, sy] = p.toScreen(mk.x, mk.y);
        if (sx > 0 && sx < p.viewW && sy > 0 && sy < p.viewH) crowded.push([sx, sy]);
      }
      if (show) {
        mk.el.setAttribute('transform', `translate(${mk.x},${mk.y}) ${p.scale}`);
        mk.el.removeAttribute('display');
      } else mk.el.setAttribute('display', 'none');
    }
    const more = new Map<Mark, number>();
    const near = visible.map((mk) => [mk, ...p.toScreen(mk.x, mk.y)] as const);
    for (const [cx, cy] of crowded) {
      let best: Mark | undefined;
      let bd = 40 * 40; // only within about 40 px
      for (const [mk, sx, sy] of near) {
        const d = (sx - cx) ** 2 + (sy - cy) ** 2;
        if (d < bd) { bd = d; best = mk; }
      }
      if (best) more.set(best, (more.get(best) ?? 0) + 1);
    }
    for (const mk of marks) {
      const n = more.get(mk);
      if (n) {
        mk.more.textContent = `+${n}`;
        mk.more.setAttribute('x', String(-mk.r - 1));
        mk.more.setAttribute('y', String(-mk.r - 1));
        mk.more.removeAttribute('display');
      } else mk.more.setAttribute('display', 'none');
    }
    const hid = key.querySelector<HTMLElement>('.livemap__orehid');
    if (hid) {
      const n = crowded.length;
      hid.textContent = zoomedOut ? '' : n
        ? `${visible.length} of ${visible.length + n} mines in view are shown; "+3" by a mine means 3 more close by. Zoom in, or open the state page for the full list.`
        : visible.length ? `All ${visible.length} mines in view are shown.` : '';
    }
    const h = NAME_PX + 4;
    for (const mk of visible) {
      const [sx, sy] = p.toScreen(mk.x, mk.y);
      const r = R(mk);
      const boxOf = (sd: string): Box =>
        sd === 'r' ? [sx + r, sy - h / 2, sx + r + 3 + mk.w, sy + h / 2] :
        sd === 'l' ? [sx - r - 3 - mk.w, sy - h / 2, sx - r, sy + h / 2] :
        sd === 't' ? [sx - mk.w / 2 - 2, sy - r - h, sx + mk.w / 2 + 2, sy - r] : [sx - mk.w / 2 - 2, sy + r, sx + mk.w / 2 + 2, sy + r + h];
      let side: string | undefined;
      if (p.k >= NAME_AT[mk.cls]) {
        side = ['r', 'l', 'b', 't'].find((sd) => {
          const b = boxOf(sd);
          return b[0] >= 0 && b[2] <= p.viewW && !p.taken.hits(...b) && !p.dotBoxes.hits(...b) && !p.own.hits(...b);
        });
        if (side) p.taken.add(...boxOf(side));
      }
      if (!side) { mk.name.setAttribute('display', 'none'); continue; }
      if (mk.side !== side) {
        mk.side = side;
        const pos: Record<string, [number, number, string]> = { r: [r + 2, 0, 'start'], l: [-r - 2, 0, 'end'], t: [0, -r - h / 2, 'middle'], b: [0, r + h / 2, 'middle'] };
        const [x, y, anchor] = pos[side];
        mk.name.setAttribute('x', String(x));
        mk.name.setAttribute('y', String(y));
        mk.name.setAttribute('text-anchor', anchor);
      }
      mk.name.removeAttribute('display');
    }
    for (const b of placed) p.dotBoxes.add(...b);
  }

  const mineOf = (t: Element): OreMine | null => {
    const el = t.closest('.ore[data-ore]');
    return el && data ? (data.mines[Number(el.getAttribute('data-ore'))] ?? null) : null;
  };
  const badgeOf = (t: Element) => t.closest('.ore-st')?.getAttribute('data-ore-st') ?? null;

  function tip(target: Element): string {
    if (!layerOn.ironore || !data) return '';
    const st = badgeOf(target);
    if (st) return `<strong>${esc(getState(st)?.name.en ?? st)}</strong><span>${esc(target.closest('.ore-st')!.getAttribute('aria-label')!.replace(/^[^:]+:\s*/, ''))} · tap for details</span>`;
    const m = mineOf(target);
    if (!m) return '';
    return `<strong>${esc(m.name)}</strong><span>${esc(['Iron ore mine', STATUS_NAME[m.status], headline(m), where(m)].filter(Boolean).join(' · '))}</span>`;
  }

  const row = (label: string, value: string | number | undefined) =>
    value == null || value === '' ? '' : `<li><span>${label}</span><b>${esc(String(value))}</b></li>`;

  function news(m: OreMine): string {
    if (o.sample || !o.stories?.length) return '';
    const found = businessStoriesNaming(o.stories, ownerNames(m), 3);
    return found.length ? `<p class="ore-sub">In the news (owner named in today's business stories)</p>${found.map((s) => businessStoryLine(s, o.lang)).join('')}` : '';
  }

  function mineCard(m: OreMine, d: OreData): string {
    const approx = m.accuracy === 'approximate';
    return `<button type="button" class="pop__close" aria-label="Close">×</button>
      <div class="pop__chips"><span>Iron ore mines</span><span>Fixed place, not live</span></div>
      <h3 class="ore-head"><svg viewBox="-9 -9 18 18" aria-hidden="true"><g class="ore ore--${m.status}">${markerSvg(7)}</g></svg><span>${esc(m.name)}</span></h3>
      <p class="pop__place">Iron ore mine${where(m) ? ` · ${esc(where(m))}` : ''}</p>
      <ul class="pop__og">
        ${row('Status', STATUS_NAME[m.status])}
        ${row('Owner', ownerText(m.owner))}
        ${row('Parent company', m.parent === m.owner ? undefined : ownerText(m.parent))}
        ${row(m.status === 'operating' ? 'Started' : 'Planned start', m.started)}
        ${row('Iron ore mined', outputText(m))}
        ${row('Design capacity', m.capMt ? `${fmt(m.capMt)} million tonnes a year` : undefined)}
        ${row('Reserves (proven and probable)', m.reservesMt ? `${fmt(m.reservesMt)} million tonnes` : undefined)}
        ${row('Resources (all known ore)', m.resourcesMt ? `${fmt(m.resourcesMt)} million tonnes` : undefined)}
      </ul>
      ${m.feeds?.length ? `<p class="ore-sub">Supplies these steel plants (GEM; Heavy industry layer)</p><ul class="ore-list">${m.feeds.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
      ${news(m)}
      <p class="og-acc${approx ? ' og-acc--approx' : ''}">${approx ? 'Location: approximate, as GEM marks it (the faint outer ring on the map).' : 'Location: exact, as GEM marks it.'}</p>
      ${m.wiki ? `<p>${link(`https://www.gem.wiki/${m.wiki}`, 'More on GEM.wiki', ' class="og-wiki"')}</p>` : ''}
      ${m.st ? `<p><a class="pop__state" href="#/state/${esc(m.st)}">All iron ore mines in ${esc(stateNameOf(m) ?? m.st)} →</a></p>` : ''}
      <p class="pop__note">${CARD_NOTE}</p>
      <div class="pop__meta">${credit(d)}</div>`;
  }

  function stateCard(st: string, d: OreData): string {
    const mine = d.mines.filter((m) => m.st === st && shown(m));
    const name = getState(st)?.name.en ?? st;
    return `<button type="button" class="pop__close" aria-label="Close">×</button>
      <div class="pop__chips"><span>Iron ore mines</span><span>Fixed places, not live</span></div>
      <h3>${esc(name)}: ${mine.length} iron ore ${mine.length === 1 ? 'mine' : 'mines'}</h3>
      ${STATUSES.every((s) => oreShowStatus[s]) ? '' : '<p class="pop__place">Only the mines your key switches let through.</p>'}
      ${sumHtml(sumOf(mine), sumOf(d.mines.filter(shown)))}
      <p class="ore-sub">Biggest</p>
      <ul class="ore-list">${sumOf(mine).mines.slice(0, 5).map(mineRow).join('')}</ul>
      <p class="pop__note">Zoom in to see each mine on the map.</p>
      <p><a class="pop__state" href="#/state/${esc(st)}">Open ${esc(name)}'s page →</a></p>
      <div class="pop__meta">${credit(d)}</div>`;
  }

  function card(target: Element): { html: string; el: Element | null } | null {
    if (!data || !layerOn.ironore) return null;
    const st = badgeOf(target);
    if (st) return { html: stateCard(st, data), el: target.closest('.ore-st') };
    const m = mineOf(target);
    return m ? { html: mineCard(m, data), el: target.closest('.ore') } : null;
  }

  return { sync, place, tip, card };
}

// ---------- state pages: an "Iron ore mines" panel ([data-sd-io]) ----------

export function ironOreStatePanelHtml(d: OreData, code: string): string {
  const mine = d.mines.filter((m) => m.st === code);
  if (!mine.length) return '';
  const s = sumOf(mine);
  const first = s.mines.slice(0, 8).map(mineRow).join('');
  const rest = s.mines.slice(8).map(mineRow).join('');
  const feeds = [...new Set(mine.flatMap((m) => m.feeds ?? []))];
  return `
    <header class="panel__head"><h2 id="sd-io">Iron ore mines</h2>
      <span class="wpanel__count">${mine.length} ${mine.length === 1 ? 'mine' : 'mines'}</span></header>
    <div class="panel__body oresd">
      ${sumHtml(s, sumOf(d.mines))}
      <h3>Biggest mines</h3>
      <ul class="ore-list">${first}</ul>
      ${rest ? `<details><summary>Show all (${mine.length})</summary><ul class="ore-list">${rest}</ul></details>` : ''}
      ${feeds.length ? `<h3>Steel plants these mines supply (GEM)</h3><p class="oresd__feeds">${feeds.map(esc).join(' · ')}</p>` : ''}
      <p class="sdash__note">Working and proposed mines. Mt = million tonnes. Output years differ between mines; GEM lists the latest it has. Switch on Iron ore mines on the map to see them.</p>
      <p class="sdash__src">${credit(d)}</p>
    </div>`;
}

export function fillIronOreStateDash(root: HTMLElement, _lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-io]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadOre()
    .then((d) => {
      if (!panel.isConnected) return;
      const html = ironOreStatePanelHtml(d, code);
      panel.innerHTML = html;
      panel.hidden = !html;
    })
    .catch((err) => console.error(err));
}
