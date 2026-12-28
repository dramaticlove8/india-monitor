import type { Bilingual, Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/roads.css';

// The "Roads and highways" map layer: India's national highways and expressways
// as lines, from public/data/roads.json (main roads) and roads-spurs.json (NH spurs
// and short expressway pieces), made by `npm run roads` from OpenStreetMap (ODbL).
// These are MAPPED ROADS, simplified to about 1 km: not live traffic, closures or works
// (no open source for those was found; see docs/road-sources.md).
// The main file is fetched when the visitor first switches the layer on; the spurs
// file only when they zoom in far enough to see spurs.
// liveMap.ts calls place() on every redraw (lines are drawn once, the zoom scales them),
// placeNames() after all other labels (road number signs go only where there is room),
// and tip()/card() for hover and tap.

export type RoadKind = 'ex' | 'nh';

export interface Road {
  kind: RoadKind;
  /** 1 = expressways (30 km or longer) and main NHs (one or two digits); 2 = NH spurs and short expressway pieces. */
  tier: 1 | 2;
  /** "NH 44", "NE 4"; missing for some expressways known only by name. */
  ref?: string;
  /** Expressway name from OpenStreetMap ("Samruddhi Mahamarg"). */
  name?: string;
  nameHi?: string;
  /** Other OSM names used along much of the road ("Grand Trunk Road"). */
  alsoNames?: string[];
  /** Mapped length in India, rounded (from the simplified OSM lines). */
  km: number;
  /** State codes the line passes through. */
  states: string[];
  /** Each line: [x0, y0, dx1, dy1, ...] in grid steps (x = lon/grid, y = lat/grid). */
  lines: number[][];
}

export interface RoadsData {
  part: 'main' | 'spurs';
  source: { name: string; credit: string; url: string; licence: string; licenceUrl: string; osmBase: string };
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

/** The three kinds shown in the key, each also a switch. */
type Cls = 'ex' | 'nh' | 'spur';
const CLASSES: Cls[] = ['ex', 'nh', 'spur'];
const clsOf = (r: Road): Cls => (r.kind === 'ex' ? 'ex' : r.tier === 1 ? 'nh' : 'spur');
/** Which kinds are shown (switches in the key). Kept while the visitor moves between pages. */
export const roadsShow: Record<Cls, boolean> = { ex: true, nh: true, spur: true };

/** Zoom at which the spurs file is fetched and spurs are drawn. */
const SPUR_AT = 2;
/** Zoom at which road number signs and expressway names may appear. */
const SIGN_AT: Record<Cls, number> = { nh: 1.8, ex: 2.6, spur: 3.6 };
const SIGN_PX = 9.5;

// This layer's own words (kept here, not in lib/i18n.ts).
const W = {
  layer: { en: 'Roads and highways', hi: 'सड़कें और राजमार्ग' },
  notLive: { en: 'Mapped roads, not live traffic', hi: 'नक़्शे पर सड़कें, लाइव यातायात नहीं' },
  keyEx: { en: 'Expressways', hi: 'एक्सप्रेसवे' },
  keyNh: { en: 'Main national highways', hi: 'मुख्य राष्ट्रीय राजमार्ग' },
  keySpur: { en: 'NH spurs (zoom in)', hi: 'NH शाखाएं (ज़ूम करें)' },
  switchHint: { en: 'Tap to hide or show on the map', hi: 'नक़्शे पर छिपाने या दिखाने के लिए टैप करें' },
  note: {
    en: 'National highways and expressways as mapped by OpenStreetMap volunteers, simplified to about 1 km. Not live: no closures, works or traffic (no open source for those was found).',
    hi: 'OpenStreetMap स्वयंसेवकों के बनाए नक़्शे से राष्ट्रीय राजमार्ग और एक्सप्रेसवे, लगभग 1 किमी तक सरल किए गए। लाइव नहीं: बंद रास्ते, काम या यातायात नहीं (इनका कोई खुला स्रोत नहीं मिला)।',
  },
  share: {
    en: 'Our road files are built from OSM data and offered under the same licence (ODbL).',
    hi: 'हमारी सड़क फ़ाइलें OSM डेटा से बनी हैं और उसी लाइसेंस (ODbL) के तहत उपलब्ध हैं।',
  },
  roadsCount: { en: 'roads', hi: 'सड़कें' },
  spursLater: { en: 'spurs load when you zoom in', hi: 'शाखाएं ज़ूम करने पर दिखेंगी' },
  loadError: { en: 'Road data could not be loaded.', hi: 'सड़कों का डेटा लोड नहीं हो सका।' },
  typeEx: { en: 'Expressway', hi: 'एक्सप्रेसवे' },
  typeExPart: { en: 'Expressway section', hi: 'एक्सप्रेसवे हिस्सा' },
  typeNh: { en: 'National highway (main)', hi: 'राष्ट्रीय राजमार्ग (मुख्य)' },
  typeSpur: { en: 'National highway (spur or link)', hi: 'राष्ट्रीय राजमार्ग (शाखा या जोड़)' },
  nh: { en: 'National Highway', hi: 'राष्ट्रीय राजमार्ग' },
  type: { en: 'Type', hi: 'प्रकार' },
  number: { en: 'Number', hi: 'संख्या' },
  length: { en: 'Mapped length', hi: 'नक़्शे पर लंबाई' },
  about: { en: 'about', hi: 'लगभग' },
  also: { en: 'Also called', hi: 'दूसरे नाम' },
  states: { en: 'States', hi: 'राज्य' },
  cardNote: {
    en: 'Simplified line from OpenStreetMap: it can be up to about 1 km off, and some stretches may be missing or carry an old number. Length is what is mapped in India. Not live traffic or closures.',
    hi: 'OpenStreetMap से सरल की गई रेखा: यह लगभग 1 किमी तक हटकर हो सकती है, और कुछ हिस्से छूटे हो सकते हैं या उन पर पुरानी संख्या हो सकती है। लंबाई भारत में नक़्शे पर जितनी है, उतनी। लाइव यातायात या बंद रास्ते नहीं।',
  },
} satisfies Record<string, Bilingual>;
const w = (k: keyof typeof W, lang: Lang) => pick(W[k], lang);

const link = (url: string, text: string) =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(text)} ↗</a>`;

/** OSM's credit and the licence, both linked (OSMF attribution guidelines). */
function credit(d: RoadsData): string {
  return `${link(d.source.url, d.source.credit)} · <a href="${esc(safeUrl(d.source.licenceUrl))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(d.source.licence)}</a>`;
}

/** Short text on the map: the number sign ("NH 44"), or the expressway's name. */
const signText = (r: Road) => (r.kind === 'ex' && r.name ? r.name.replace(/\s+Expressway$/i, ' Expy') : r.ref ?? '');

/** Title on the card. */
function title(r: Road, lang: Lang): string {
  if (r.kind === 'ex') return (lang === 'hi' && r.nameHi) || r.name || `${r.ref} (${w('typeExPart', lang)})`;
  return lang === 'hi' ? `${w('nh', lang)} ${r.ref!.slice(3)} (${r.ref})` : `${r.ref} · ${w('nh', lang)} ${r.ref!.slice(3)}`;
}

const typeText = (r: Road, lang: Lang) =>
  r.kind === 'ex' ? w(r.name ? 'typeEx' : 'typeExPart', lang) : w(r.tier === 1 ? 'typeNh' : 'typeSpur', lang);

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(s: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return s.length * 6;
  measureCtx.font = `700 ${SIGN_PX}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(s).width);
}

/** Key, note and source under the map (shown while the layer is on). */
export function roadsShell(lang: Lang): string {
  const sw = (c: Cls, label: keyof typeof W) =>
    `<li><button type="button" class="rd-sw" data-rds="${c}" aria-pressed="${roadsShow[c]}" title="${esc(w('switchHint', lang))}">
      <svg viewBox="0 -4 22 8" aria-hidden="true">${c === 'ex' ? '<path class="rd-l rd-l--ex-case" d="M1 0H21"/><path class="rd-l rd-l--ex" d="M1 0H21"/>' : `<path class="rd-l rd-l--${c}" d="M1 0H21"/>`}</svg>${esc(w(label, lang))}</button></li>`;
  return `
      <div class="livemap__rd" hidden>
        <span class="livemap__rdhead">${esc(w('layer', lang))}:</span>
        <ul>${sw('ex', 'keyEx')}${sw('nh', 'keyNh')}${sw('spur', 'keySpur')}</ul>
        <p class="livemap__rdnote">${esc(w('note', lang))}</p>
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
  type Sign = { r: Road; el: SVGGElement; w: number; pts: [number, number][] };
  let signs: Sign[] = [];
  let lastToScreen: ((x: number, y: number) => [number, number]) | null = null;
  let lastScale = '';
  let lastView = { w: 0, h: 0 };
  let lastK = 1;

  function applyShow() {
    for (const c of CLASSES) group.classList.toggle(`rd-hide-${c}`, !roadsShow[c]);
  }
  applyShow();
  section.querySelector('.livemap__rd')?.addEventListener('click', (e) => {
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

  function draw(d: RoadsData) {
    const start = roads.length;
    const parts = d.roads.map((r) => pointsOf(r, d.grid));
    const pathOf = (pp: [number, number][][]) => pp.map((l) => 'M' + l.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')).join('');
    const paths = parts.map(pathOf);
    roads.push(...d.roads);
    // Smaller roads first, so the bigger ones are drawn (and tapped) on top.
    const order = d.roads.map((r, i) => ({ r, i: start + i, dd: paths[i] })).reverse();
    const target = group.querySelector(`.rd-part--${d.part}`)!;
    target.innerHTML = `
      <g class="rd-lines">${order
        .map(({ r, dd }) => (clsOf(r) === 'ex'
          ? `<path class="rd-l rd-l--ex-case rd-c-ex" d="${dd}"/><path class="rd-l rd-l--ex rd-c-ex" d="${dd}"/>`
          : `<path class="rd-l rd-l--${clsOf(r)} rd-c-${clsOf(r)}" d="${dd}"/>`))
        .join('')}</g>
      <g class="rd-hits">${order
        .map(({ r, i, dd }) => `<path class="rd-hit rd-c-${clsOf(r)}" data-rd="${i}" d="${dd}" tabindex="0" role="button" aria-label="${esc(`${title(r, lang)} (${typeText(r, lang)})`)}"/>`)
        .join('')}</g>`;
    // Number signs (and expressway names): tried along the road until one has room.
    const signG = group.querySelector('.rd-signs')!;
    const html = d.roads
      .map((r) => {
        const s = signText(r);
        const wd = textWidth(s) + 8;
        return `<g class="rd-sign rd-sign--${clsOf(r)} rd-c-${clsOf(r)}" display="none"><rect x="${-wd / 2}" y="-7" width="${wd}" height="14" rx="${r.kind === 'ex' ? 7 : 2.5}"/><text text-anchor="middle" dy="0.35em">${esc(s)}</text></g>`;
      })
      .join('');
    signG.insertAdjacentHTML('beforeend', html);
    const signEls = [...signG.querySelectorAll<SVGGElement>('.rd-sign')].slice(start);
    signs.push(...d.roads.map((r, i) => ({ r, el: signEls[i], w: textWidth(signText(r)) + 8, pts: parts[i].flat() })));
    signs.sort((a, b) => a.r.tier - b.r.tier || (a.r.kind === 'nh' ? 0 : 1) - (b.r.kind === 'nh' ? 0 : 1) || b.r.km - a.r.km);
    sourceLine();
    o.redraw();
  }

  function sourceLine() {
    if (!main) return;
    const n = roads.length;
    section.querySelector('.livemap__rdsrc')!.innerHTML =
      `${esc(w('layer', lang))}: ${credit(main)} · ${n} ${esc(w('roadsCount', lang))}${spurs ? '' : ` (${esc(w('spursLater', lang))})`} · <span>${esc(w('share', lang))}</span>`;
  }

  function load(file: string, done: (d: RoadsData) => void, fail: () => void) {
    fetch(`./data/${file}`)
      .then((r) => {
        if (!r.ok) throw new Error(`${file}: ${r.status}`);
        return r.json() as Promise<RoadsData>;
      })
      .then((d) => {
        if (section.isConnected) done(d);
      })
      .catch((err) => {
        console.error(err);
        fail();
        section.querySelector('.livemap__rdsrc')!.textContent = w('loadError', lang);
      });
  }

  function ensureMain() {
    if (!layerOn.roads || mainRequested) return;
    mainRequested = true;
    load('roads.json', (d) => { main = d; draw(d); ensureSpurs(); }, () => (mainRequested = false));
  }
  function ensureSpurs() {
    if (!layerOn.roads || !main || spursRequested || lastK < SPUR_AT || !roadsShow.spur) return;
    spursRequested = true;
    load('roads-spurs.json', (d) => { spurs = d; draw(d); }, () => (spursRequested = false));
  }

  function sync() {
    section.querySelector<HTMLElement>('.livemap__rd')!.hidden = !layerOn.roads;
    ensureMain();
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
      if (toScreen && layerOn.roads && roadsShow[c] && p.k >= SIGN_AT[c] && (c !== 'spur' || p.k >= SPUR_AT) && signText(s.r)) {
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
  const kmText = (r: Road) => `${w('about', lang)} ${r.km.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')} km`;

  function tip(target: Element): string {
    const r = roadOf(target);
    if (!r || !layerOn.roads) return '';
    return `<strong>${esc(title(r, lang))}</strong><span>${esc([typeText(r, lang), kmText(r)].join(' · '))}</span>`;
  }

  const row = (label: keyof typeof W, value: string | undefined, attrs = '') =>
    value ? `<li><span>${esc(w(label, lang))}</span><b${attrs}>${esc(value)}</b></li>` : '';

  function roadCard(r: Road, d: RoadsData): string {
    const states = r.states.map((c) => (getState(c) ? pick(getState(c)!.name, lang) : c)).join(', ');
    return `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips"><span>${esc(w('layer', lang))}</span><span>${esc(w('notLive', lang))}</span></div>
      <h3>${esc(title(r, lang))}</h3>
      <p class="pop__place"><span class="rd-st rd-st--${clsOf(r)}">${esc(typeText(r, lang))}</span>${r.kind === 'ex' && r.ref && r.name ? ` · <span lang="en">${esc(r.ref)}</span>` : ''}</p>
      <ul class="pop__og">
        ${r.kind === 'ex' ? row('number', r.ref, ' lang="en"') : ''}
        ${row('length', kmText(r))}
        ${row('also', r.alsoNames?.join(', '), ' lang="en"')}
      </ul>
      ${states ? `<p class="rd-states"><span>${esc(w('states', lang))}:</span> ${esc(states)}</p>` : ''}
      <p class="pop__note">${esc(w('cardNote', lang))}</p>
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
