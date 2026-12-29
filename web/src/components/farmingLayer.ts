import type { Bilingual, Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatDate, formatTime, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/farming.css';

// The "Farming and crops" map layer: crop prices in the mandis (wholesale markets),
// one leaf marker per state, from public/data/farming.json (made by pipeline/farming.mjs
// from Agmarknet's daily mandi prices on data.gov.in, GODL licence).
// Prices are ₹ per quintal, as the mandis report them; the state figure is the median
// of its reporting mandis' modal (most common) prices. Not MSP, not retail prices.
// The file is fetched only when the visitor first switches the layer on.
// liveMap.ts calls place() after all other names (state names and other markers win the
// room), and tip()/card() for hover and tap. The key has one switch per crop: with a crop
// picked, each state shows that crop's price as a small badge.

export type CropId = 'wheat' | 'paddy' | 'rice' | 'maize' | 'bajra' | 'jowar' | 'gram' | 'tur' | 'mustard' | 'soybean' | 'groundnut' | 'cotton';

export interface CropPrice {
  /** Median of the markets' modal prices, ₹ per quintal. */
  modal: number;
  min: number;
  max: number;
  markets: number;
  varieties: number;
  /** Newest arrival date, YYYY-MM-DD. */
  date: string;
  /** Up to 4 example markets, newest first, then closest to the state price: [market, district, variety, modal ₹, date]. */
  top: [string, string, string, number, string][];
}

export interface FarmingData {
  sample: boolean;
  generatedAt: string;
  readAt: string;
  newestArrival: string | null;
  maxAgeDays: number;
  unit: string;
  source: { name: string; dataset: string; url: string; repository: string; licence: string; licenceUrl: string };
  crops: { id: CropId; names: string[] }[];
  failed?: string[];
  states: Record<string, Partial<Record<CropId, CropPrice>>>;
}

/** Crops in the order shown (food grains, pulses, oilseeds, fibre). */
const CROPS: { id: CropId; name: Bilingual }[] = [
  { id: 'wheat', name: { en: 'Wheat', hi: 'गेहूं' } },
  { id: 'paddy', name: { en: 'Paddy', hi: 'धान' } },
  { id: 'rice', name: { en: 'Rice', hi: 'चावल' } },
  { id: 'maize', name: { en: 'Maize', hi: 'मक्का' } },
  { id: 'bajra', name: { en: 'Bajra', hi: 'बाजरा' } },
  { id: 'jowar', name: { en: 'Jowar', hi: 'ज्वार' } },
  { id: 'gram', name: { en: 'Gram', hi: 'चना' } },
  { id: 'tur', name: { en: 'Tur (arhar)', hi: 'अरहर (तुअर)' } },
  { id: 'mustard', name: { en: 'Mustard', hi: 'सरसों' } },
  { id: 'soybean', name: { en: 'Soybean', hi: 'सोयाबीन' } },
  { id: 'groundnut', name: { en: 'Groundnut', hi: 'मूंगफली' } },
  { id: 'cotton', name: { en: 'Cotton', hi: 'कपास' } },
];
const cropName = (id: CropId, lang: Lang) => pick(CROPS.find((c) => c.id === id)!.name, lang);

// This layer's own words (kept here, not in the shared i18n file).
const S = {
  layer: { en: 'Farming and crops', hi: 'खेती और फ़सलें' },
  chip: { en: 'Mandi prices', hi: 'मंडी भाव' },
  all: { en: 'All crops', hi: 'सभी फ़सलें' },
  keyMarker: { en: 'State with mandi prices', hi: 'मंडी भाव वाला राज्य' },
  keyHint: { en: 'Pick a crop to see its price in each state. Markers give way to place names: zoom in to see more states.', hi: 'हर राज्य में भाव देखने के लिए कोई फ़सल चुनें। निशान जगहों के नामों को जगह देते हैं: ज़्यादा राज्य देखने के लिए ज़ूम करें।' },
  note: {
    en: 'Wholesale prices in ₹ per quintal (100 kg), as the mandis report them to Agmarknet. The state price is the middle (median) of its mandis’ most common prices. Not MSP, not shop prices.',
    hi: 'थोक भाव, ₹ प्रति क्विंटल (100 किलो), जैसे मंडियां एगमार्कनेट को बताती हैं। राज्य का भाव उसकी मंडियों के सबसे आम भावों का बीच का (माध्यिका) मान है। यह MSP या दुकान का भाव नहीं है।',
  },
  perQ: { en: '/quintal', hi: '/क्विंटल' },
  markets: { en: 'mandis', hi: 'मंडियां' },
  market: { en: 'mandi', hi: 'मंडी' },
  crops: { en: 'crops', hi: 'फ़सलें' },
  crop: { en: 'crop', hi: 'फ़सल' },
  range: { en: 'Range', hi: 'दायरा' },
  latest: { en: 'Latest', hi: 'ताज़ा' },
  top: { en: 'Mandis near the state price', hi: 'राज्य के भाव के आसपास की मंडियां' },
  varieties: { en: 'varieties together', hi: 'किस्में साथ में' },
  noData: { en: 'No mandi prices for this state in the last days.', hi: 'पिछले दिनों में इस राज्य के मंडी भाव नहीं मिले।' },
  states: { en: 'states', hi: 'राज्य' },
  read: { en: 'read', hi: 'पढ़ा गया' },
  old: { en: 'Prices are old', hi: 'भाव पुराने हैं' },
  loadError: { en: 'Farming: mandi prices could not be loaded.', hi: 'खेती: मंडी भाव लोड नहीं हो सके।' },
  noFile: { en: 'Farming: no mandi prices yet (the first update has not run).', hi: 'खेती: अभी मंडी भाव नहीं हैं (पहला अपडेट नहीं चला)।' },
  licence: { en: 'Licence', hi: 'लाइसेंस' },
  sampleNote: { en: 'SAMPLE: made-up prices for testing the look, not real.', hi: 'नमूना: रूप जांचने के लिए बनाए गए भाव, असली नहीं।' },
  tapRow: { en: 'Tap a crop to see mandis near the state price.', hi: 'राज्य के भाव के आसपास की मंडियां देखने के लिए फ़सल पर टैप करें।' },
} satisfies Record<string, Bilingual>;
const s = (key: keyof typeof S, lang: Lang) => pick(S[key], lang);

type Box = [number, number, number, number];
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}

/** Leaf marker: half-size in screen pixels. */
const LEAF_R = 6.5;
const BADGE_H = 16;
const BADGE_PX = 10;
/** Prices whose newest date is older than this are marked old. */
const OLD_DAYS = 3;

/** The crop picked in the key ('' = all crops). Kept while the visitor moves between pages. */
let picked: CropId | '' = '';

const rupees = (n: number, lang: Lang) => `₹${Math.round(n).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')}`;
const daysOld = (date: string) => (Date.now() - Date.parse(`${date}T12:00:00+05:30`)) / 86400e3;

/** A leaf on a dark rounded square, lime outline. */
function leafGlyph(): string {
  const r = LEAF_R;
  return `<rect class="fm__bg" x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" rx="3.5"/>`
    + '<path class="fm__leaf" d="M-3.6 3.6C-3.9-1.6-0.8-4.1 3.9-3.9C4.1 0.8 1.6 3.9-3.6 3.6Z"/>'
    + '<path class="fm__vein" d="M-3.6 3.6L1.8-1.8"/>';
}

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(str: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return str.length * 6.5;
  measureCtx.font = `700 ${BADGE_PX}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(str).width);
}

function credit(d: FarmingData): string {
  const ist = new Date(Date.parse(d.readAt) + 5.5 * 3600e3);
  const ddmm = `${String(ist.getUTCDate()).padStart(2, '0')}/${String(ist.getUTCMonth() + 1).padStart(2, '0')}`;
  const src = d.source;
  // The credit GODL asks for: provider, year, data, repository, date, link, licence.
  return `<a href="${esc(safeUrl(src.url))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(`${src.name}, ${ist.getUTCFullYear()}, ${src.dataset}, ${src.repository}, ${ddmm}`)} ↗</a>`
    + ` <a href="${esc(safeUrl(src.licenceUrl))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(src.licence)}</a>`;
}

let loading: Promise<FarmingData> | null = null;
/** farming.json, fetched once and shared by the map layer and the state page panel.
 *  Rejects with Error('nofile') while there is no file yet (the first update has not run). */
function loadFarming(): Promise<FarmingData> {
  loading ??= fetch('./data/farming.json')
    .then((r) => {
      // No file yet: 404, or the dev server's page instead of JSON.
      if (r.status === 404 || !(r.headers.get('content-type') ?? '').includes('json')) throw new Error('nofile');
      if (!r.ok) throw new Error(`farming.json: ${r.status}`);
      return r.json() as Promise<FarmingData>;
    })
    .catch((err: Error) => {
      loading = null; // try again next time
      throw err;
    });
  return loading;
}

/** A state's crops with recent prices, in the shown order. */
function cropsIn(d: FarmingData, code: string): [CropId, CropPrice][] {
  const st = d.states[code];
  if (!st) return [];
  return CROPS.filter((c) => st[c.id] && daysOld(st[c.id]!.date) <= d.maxAgeDays + 1).map((c) => [c.id, st[c.id]!]);
}

/** One crop: state price, range, mandis, date; opens to the example mandis. */
function cropRow([id, p]: [CropId, CropPrice], lang: Lang): string {
  const old = daysOld(p.date) > OLD_DAYS;
  const tops = p.top
    .map(([market, district, variety, modal, date]) =>
      `<li><b>${esc(market)}</b>${district && district !== market ? `, ${esc(district)}` : ''}${variety ? ` · <span lang="en">${esc(variety)}</span>` : ''} · ${esc(rupees(modal, lang))} · ${esc(formatDate(date, lang))}</li>`)
    .join('');
  return `<li class="fm-row${id === picked ? ' is-picked' : ''}">
      <details>
        <summary><span class="fm-row__name">${esc(cropName(id, lang))}</span><b class="fm-row__price">${esc(rupees(p.modal, lang))}</b>
          <small class="fm-row__sub${old ? ' fm-old' : ''}">${esc(`${s('range', lang)} ${rupees(p.min, lang)}–${rupees(p.max, lang)} · ${p.markets} ${s(p.markets === 1 ? 'market' : 'markets', lang)} · ${formatDate(p.date, lang)}`)}</small></summary>
        <p class="fm-tophead">${esc(s('top', lang))}</p>
        <ul class="fm-tops">${tops}</ul>
        ${p.varieties > 1 ? `<p class="fm-var">${p.varieties} ${esc(s('varieties', lang))}</p>` : ''}
      </details></li>`;
}

/** Farming panel on a state page (`[data-sd-farm]`, in stateDash.ts). Safe to call after every render.
 *  Hidden while there is no file yet or it cannot be loaded. */
export function fillFarmingStateDash(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-farm]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadFarming()
    .then((d) => {
      if (!panel.isConnected) return;
      const list = cropsIn(d, code);
      const old = !!d.newestArrival && daysOld(d.newestArrival) > OLD_DAYS;
      panel.innerHTML = `
        <header class="panel__head"><h2 id="sd-farm">${esc(s('layer', lang))}: ${esc(s('chip', lang))}</h2>
          <span class="wpanel__count">${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${list.length ? `${list.length} ${esc(s(list.length === 1 ? 'crop' : 'crops', lang))} · ₹${esc(s('perQ', lang))}` : ''}</span></header>
        <div class="panel__body fm-sd">
          ${list.length ? `<ul class="fm-list">${list.map((c) => cropRow(c, lang)).join('')}</ul>` : `<p class="fm-sd__none">${esc(s('noData', lang))}</p>`}
          <p class="sdash__note">${d.sample ? `${esc(s('sampleNote', lang))} ` : ''}${esc(s('note', lang))}${list.length ? ` ${esc(s('tapRow', lang))}` : ''}</p>
          <p class="sdash__src">${credit(d)} · ${esc(s('read', lang))} ${esc(formatTime(d.readAt, lang))}${old ? ` · <b class="fm-old">${esc(s('old', lang))}</b>` : ''}</p>
        </div>`;
      panel.hidden = false;
    })
    .catch((err: Error) => {
      if (err.message !== 'nofile') console.error(err);
    });
}

/** Key, crop switches, note and source under the map (shown while the layer is on). */
export function farmingShell(lang: Lang): string {
  const chip = (id: CropId | '', label: string) =>
    `<li><button type="button" class="fm-sw" data-fmc="${id}" aria-pressed="${picked === id}">${esc(label)}</button></li>`;
  return `
      <div class="livemap__fm" hidden>
        <span class="livemap__fmhead"><svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="fm">${leafGlyph()}</g></svg>${esc(s('layer', lang))}: ${esc(s('keyMarker', lang))}</span>
        <ul class="fm-crops" aria-label="${esc(s('keyHint', lang))}">
          ${chip('', s('all', lang))}${CROPS.map((c) => chip(c.id, pick(c.name, lang))).join('')}
        </ul>
        <p class="livemap__fmnote">${esc(s('keyHint', lang))} ${esc(s('note', lang))}</p>
        <p class="livemap__fmsrc"></p>
      </div>`;
}

export function createFarmingLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  /** State centres in map units (from the map's own state shapes). */
  centres: Map<string, [number, number]>;
  lang: Lang;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
}) {
  const { section, svgEl, centres, lang } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-farming')!;
  let data: FarmingData | null = null;
  let requested = false;
  type Mark = { code: string; x: number; y: number; el: SVGGElement; badge: SVGGElement; text: SVGTextElement; rect: SVGRectElement; w: number; crop: string };
  let marks: Mark[] = [];

  /** Crops of a state still within the data's age limit. */
  const cropsOf = (code: string): [CropId, CropPrice][] => (data ? cropsIn(data, code) : []);

  section.querySelector('.livemap__fm')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.fm-sw');
    if (!b) return;
    picked = (b.dataset.fmc ?? '') as CropId | '';
    section.querySelectorAll<HTMLButtonElement>('.fm-sw').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.fmc === picked)));
    updateBadges();
    o.redraw();
  });

  /** Badge text for the picked crop; '' = this state has no price for it. */
  function updateBadges() {
    for (const m of marks) {
      const p = picked ? cropsOf(m.code).find(([id]) => id === picked)?.[1] : undefined;
      const text = p ? rupees(p.modal, lang) : '';
      if (text === m.crop) continue;
      m.crop = text;
      m.text.textContent = text;
      m.w = text ? textWidth(text) + 10 : 0;
      m.rect.setAttribute('x', String(-m.w / 2));
      m.rect.setAttribute('width', String(m.w));
      m.badge.classList.toggle('fm-b--old', !!p && daysOld(p.date) > OLD_DAYS);
    }
  }

  function draw(d: FarmingData) {
    const codes = Object.keys(d.states).filter((c) => centres.has(c) && cropsOf(c).length);
    group.innerHTML = codes
      .map((code) => {
        const st = getState(code);
        const name = st ? pick(st.name, lang) : code;
        return `<g class="fm" data-fm="${esc(code)}" display="none" tabindex="0" role="button" aria-label="${esc(`${name}: ${s('chip', lang)} (${s('layer', lang)})`)}">
          <g class="fm__leafmark">${leafGlyph()}</g>
          <g class="fm-b" display="none"><rect class="fm-b__bg" y="${-BADGE_H / 2}" height="${BADGE_H}" rx="${BADGE_H / 2}"/><text class="fm-b__t" text-anchor="middle" dy="0.35em"></text></g></g>`;
      })
      .join('');
    const els = group.querySelectorAll<SVGGElement>('.fm');
    marks = codes.map((code, i) => {
      const [x, y] = centres.get(code)!;
      const el = els[i];
      const badge = el.querySelector<SVGGElement>('.fm-b')!;
      return { code, x, y, el, badge, text: badge.querySelector('text')!, rect: badge.querySelector('rect')!, w: 0, crop: '' };
    });
    updateBadges();
    const old = d.newestArrival ? daysOld(d.newestArrival) > OLD_DAYS : true;
    section.querySelector('.livemap__fmsrc')!.innerHTML =
      `${d.sample ? `<span class="badge-sample">SAMPLE</span> ${esc(s('sampleNote', lang))} ` : ''}${esc(s('layer', lang))} · ${codes.length} ${esc(s('states', lang))}: ${credit(d)}`
      + ` · ${esc(s('read', lang))} ${esc(formatTime(d.readAt, lang))}${old ? ` · <b class="fm-old">${esc(s('old', lang))}</b>` : ''}`;
    o.redraw();
  }

  function ensure() {
    if (!layerOn.farming || requested) return;
    requested = true;
    loadFarming()
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw(d);
      })
      .catch((err: Error) => {
        if (err.message !== 'nofile') console.error(err);
        requested = false;
        section.querySelector('.livemap__fmsrc')!.textContent = s(err.message === 'nofile' ? 'noFile' : 'loadError', lang);
      });
  }

  function sync() {
    section.querySelector<HTMLElement>('.livemap__fm')!.hidden = !layerOn.farming;
    ensure();
  }

  // Spots tried around the state centre (screen px), below the state name first.
  // Then rings further out (12 directions each, only inside the state), so crowded states still get a marker.
  const SPOTS: [number, number][] = [
    [0, 16], [0, -16], [22, 8], [-22, 8], [0, 28], [26, -10], [-26, -10], [0, -28], [34, 18], [-34, 18],
    ...[24, 32, 40, 50, 60].flatMap((r) => Array.from({ length: 12 }, (_, i): [number, number] => [Math.round(r * Math.sin(i * Math.PI / 6)), Math.round(r * Math.cos(i * Math.PI / 6))])),
  ];

  /** After all other names: a marker (or badge) per state, only in free room. */
  function place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; taken: Boxes; dotBoxes: Boxes }) {
    const on = !!layerOn.farming;
    // Map units per screen pixel (from the marker scale), to test spots against the state's shape.
    const unit = Number(/scale\(([^)]+)\)/.exec(p.scale)?.[1]) || 0;
    for (const m of marks) {
      const shape = svgEl.querySelector<SVGPathElement>(`.st[data-code="${m.code}"]`);
      const badge = !!picked;
      let at: [number, number] | undefined;
      if (on && (!badge || m.crop)) {
        const [cx, cy] = p.toScreen(m.x, m.y);
        const hw = badge ? m.w / 2 : LEAF_R;
        const hh = badge ? BADGE_H / 2 : LEAF_R;
        for (const [dx, dy] of SPOTS) {
          const sx = cx + dx;
          const sy = cy + dy;
          const b: Box = [sx - hw - 1, sy - hh - 1, sx + hw + 1, sy + hh + 1];
          if (b[0] < 0 || b[1] < 0 || b[2] > p.viewW || b[3] > p.viewH) continue;
          // Spots more than 20 px out must lie inside the state, so no marker sits in the sea or next door.
          if (Math.hypot(dx, dy) > 20 && shape && unit && !shape.isPointInFill(new DOMPoint(m.x + dx * unit, m.y + dy * unit))) continue;
          if (p.taken.hits(...b) || p.dotBoxes.hits(...b)) continue;
          p.dotBoxes.add(...b);
          at = [dx, dy];
          break;
        }
      }
      if (!at) {
        m.el.setAttribute('display', 'none');
        continue;
      }
      // The offset is in screen pixels: put it inside the fixed-size (scaled) group.
      m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale} translate(${at[0]},${at[1]})`);
      m.el.removeAttribute('display');
      m.el.querySelector('.fm__leafmark')!.setAttribute('display', badge ? 'none' : 'inline');
      m.badge.setAttribute('display', badge ? 'inline' : 'none');
    }
  }

  const codeOf = (target: Element) => target.closest('.fm')?.getAttribute('data-fm') ?? null;

  function tip(target: Element): string {
    const code = codeOf(target);
    if (!code || !data) return '';
    const st = getState(code);
    const list = cropsOf(code);
    const p = picked ? list.find(([id]) => id === picked) : list[0];
    const line = p ? `${cropName(p[0], lang)} ${rupees(p[1].modal, lang)}${s('perQ', lang)}` : '';
    return `<strong>${esc(st ? pick(st.name, lang) : code)}</strong><span>${esc([`${list.length} ${s(list.length === 1 ? 'crop' : 'crops', lang)}`, line].filter(Boolean).join(' · '))}</span>`;
  }

  /** Tap on a state's marker: its card. */
  function card(target: Element): { html: string; el: Element | null } | null {
    if (!data || !layerOn.farming) return null;
    const code = codeOf(target);
    if (!code) return null;
    const st = getState(code);
    const list = cropsOf(code);
    if (picked) list.sort(([a], [b]) => (a === picked ? -1 : b === picked ? 1 : 0));
    const html = `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips">${data.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}<span>${esc(s('layer', lang))}</span><span>${esc(s('chip', lang))}</span></div>
      <h3>${esc(st ? pick(st.name, lang) : code)}</h3>
      <p class="pop__place">₹${esc(s('perQ', lang))} · ${list.length} ${esc(s(list.length === 1 ? 'crop' : 'crops', lang))}</p>
      ${list.length ? `<ul class="fm-list">${list.map((c) => cropRow(c, lang)).join('')}</ul>` : `<p>${esc(s('noData', lang))}</p>`}
      <p class="pop__note">${data.sample ? `${esc(s('sampleNote', lang))} ` : ''}${esc(s('note', lang))}</p>
      <div class="pop__meta">${credit(data)}</div>`;
    return { html, el: target.closest('.fm') };
  }

  return { sync, place, tip, card };
}
