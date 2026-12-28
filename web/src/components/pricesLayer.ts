import type { Bilingual, Lang } from '../data/types';
import { esc, safeUrl } from '../lib/html';
import { pick, t, type StringKey } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/prices.css';

// The "Fuel and food prices" map layer: a price tag at each of the four metro cities
// (Delhi, Mumbai, Chennai, Kolkata) with today's petrol and diesel price, from
// public/data/prices.json (made by pipeline/prices.mjs):
//  - petrol and diesel: PPAC's daily metro table, price at Indian Oil (IOCL) outlets;
//  - onion, tomato, potato (in the tap card): Agmarknet's daily mandi prices on
//    data.gov.in (GODL), WHOLESALE prices at the city's main mandi.
// The file is fetched only when the visitor first switches the layer on.
// liveMap.ts calls place() after the other names (tags only go where there is room:
// the full tag first, else a small ₹ tag), and tip()/card() for hover and tap.

type FoodId = 'onion' | 'tomato' | 'potato';
interface FoodItem {
  market: string;
  district: string;
  variety?: string;
  grade?: string;
  /** yyyy-mm-dd (arrival date at the mandi) */
  date: string;
  /** Rupees per quintal (100 kg), as Agmarknet gives them. */
  min: number | null;
  max: number | null;
  modal: number;
  mainMandi: boolean;
  /** Uzhavar Sandhai: a Tamil Nadu farmers' market (farmers sell direct), not a wholesale mandi. */
  farmersMarket?: boolean;
}
type Change = { since?: string; prev?: number; sinceAtLeast?: string };
interface FuelCity { id: string; petrol: number; diesel: number; petrolChange?: Change; dieselChange?: Change }
interface PricesData {
  sample: boolean;
  generatedAt: string;
  sources: {
    fuel: { name: string; short: string; dataset: string; url: string; terms: string };
    food: { name: string; short: string; dataset: string; repository: string; url: string; licence: string; licenceUrl: string };
  };
  cities: { id: string; st: string; name: Bilingual; lat: number; lon: number }[];
  fuel: { date: string; posted?: string; forIoc?: boolean; pdfUrl?: string | null; readAt: string; cities: FuelCity[] } | null;
  food: { readAt: string; cities: { id: string; items: Partial<Record<FoodId, FoodItem>> }[] } | null;
}

type Box = [number, number, number, number];
/** The map's box grid (liveMap.ts BoxGrid): labels and markers never overlap what is in it. */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}

const FOODS: [FoodId, StringKey][] = [['onion', 'prOnion'], ['tomato', 'prTomato'], ['potato', 'prPotato']];
/** Tag height and font, in screen pixels. */
const TAG_H = 18;
const FONT_PX = 10.5;
/** Fuel prices older than this many days are marked old (PPAC posts every day). */
const FUEL_OLD_DAYS = 3;
/** A mandi price older than this many days is marked old in the card. */
const FOOD_OLD_DAYS = 2;

const link = (url: string, text: string, attrs = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${attrs}>${esc(text)} ↗</a>`;

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(s: string, weight = 700): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return s.length * 6.5;
  measureCtx.font = `${weight} ${FONT_PX}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(s).width);
}

const locale = (lang: Lang) => (lang === 'hi' ? 'hi-IN' : 'en-IN');
/** "2026-12-28" → "28 Dec 2026" (India date). */
function day(iso: string, lang: Lang): string {
  const d = new Date(`${iso}T12:00:00+05:30`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(locale(lang), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}
/** Whole days from an India date to today in India. */
function ageDays(iso: string): number {
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  return Math.round((Date.parse(today) - Date.parse(iso)) / 86400e3);
}
const rs = (n: number, lang: Lang, digits = 2) => n.toLocaleString(locale(lang), { minimumFractionDigits: digits, maximumFractionDigits: digits });
/** Rupees per quintal → rupees per kg. */
const perKg = (q: number, lang: Lang) => rs(q / 100, lang, q % 100 === 0 ? 0 : 2);

/**
 * The tag outline: a label `w` wide whose pointed end is at 0 (the city side), centred on 0
 * vertically. It runs to the right, or to the left when `left` (a tag placed left of the city).
 */
function tagPath(w: number, h = TAG_H, left = false): string {
  const g = left ? -1 : 1;
  const p = 6 * g;
  const r = 3;
  const y0 = -h / 2;
  const y1 = h / 2;
  const e = w * g;
  const er = (w - r) * g;
  return `M0 0L${p} ${y0}H${er}Q${e} ${y0} ${e} ${y0 + r}V${y1 - r}Q${e} ${y1} ${er} ${y1}H${p}Z`;
}
/** Small tag width (screen pixels), and how far a left full tag's contents move. */
const SMALL_W = 18;
const shiftLeft = (w: number) => -(w + 2.4);

/** Key, note and source under the map (shown while the layer is on). */
export function pricesShell(lang: Lang): string {
  const big = tagPath(30, 14);
  const small = tagPath(16, 14);
  return `
      <div class="livemap__pr" hidden>
        <span class="livemap__prhead">${esc(t('prLayer', lang))}:</span>
        <ul>
          <li><svg viewBox="-1 -8 32 16" aria-hidden="true" class="pr-keyw"><path class="pr__tag" d="${big}"/><circle class="pr__hole" cx="4.6" cy="0" r="1.2"/><text class="pr__t" x="18" y="0" dy="0.35em" text-anchor="middle">₹</text></svg>${esc(t('prKeyTag', lang))}</li>
          <li><svg viewBox="-1 -8 18 16" aria-hidden="true"><path class="pr__tag pr__tag--small" d="${small}"/><text class="pr__rs" x="10.5" y="0" dy="0.35em" text-anchor="middle">₹</text></svg>${esc(t('prKeySmall', lang))}</li>
        </ul>
        <p class="livemap__prnote">${esc(t('prNote', lang))}</p>
        <p class="livemap__prsrc"></p>
      </div>`;
}

/** PPAC's credit: prominent, with a link to the table. */
function fuelCredit(d: PricesData): string {
  const s = d.sources.fuel;
  return `<span lang="en">Source: ${link(d.fuel?.pdfUrl || s.url, `${s.name}, ${s.dataset}`)}</span>`;
}
/** The credit GODL asks for: provider, year, dataset, repository, date (dd/mm), URL, licence. */
function foodCredit(d: PricesData): string {
  const s = d.sources.food;
  const when = new Date(new Date(d.food?.readAt ?? d.generatedAt).getTime() + 5.5 * 3600e3);
  const ddmm = `${String(when.getUTCDate()).padStart(2, '0')}/${String(when.getUTCMonth() + 1).padStart(2, '0')}`;
  return `<span lang="en">${link(s.url, `${s.name}, ${when.getUTCFullYear()}, ${s.dataset}, ${s.repository}, ${ddmm}`)}
    <a href="${esc(safeUrl(s.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(s.licence)}</a></span>`.replace(/\s+/g, ' ');
}

export function createPricesLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
}) {
  const { section, svgEl, project, lang } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-prices')!;

  let data: PricesData | null = null;
  let requested = false;
  type Tag = {
    i: number;
    x: number;
    y: number;
    el: SVGGElement;
    full: SVGGElement;
    small: SVGGElement;
    /** Full tag width in screen pixels. */
    w: number;
    /** Drawn to the left of the city now. */
    left: boolean;
  };
  let tags: Tag[] = [];

  const fuelOf = (id: string) => data?.fuel?.cities.find((c) => c.id === id) ?? null;
  const foodOf = (id: string) => data?.food?.cities.find((c) => c.id === id)?.items ?? {};
  const fuelOld = () => !data?.fuel || ageDays(data.fuel.date) > FUEL_OLD_DAYS;

  function draw(d: PricesData) {
    const p = t('prP', lang);
    const dd = t('prD', lang);
    group.innerHTML = d.cities
      .map((c, i) => {
        const f = d.fuel?.cities.find((x) => x.id === c.id);
        const name = pick(c.name, lang);
        const label = f
          ? `${name}: ${t('prPetrol', lang)} ₹${rs(f.petrol, lang)}, ${t('prDiesel', lang)} ₹${rs(f.diesel, lang)}`
          : `${name}: ${t('prLayer', lang)}`;
        // Full tag: ₹ disc, then "P 102.12  D 95.20" (letters dimmer than the numbers).
        const pw = textWidth(p, 600);
        const dw = textWidth(dd, 600);
        const v1 = f ? rs(f.petrol, lang) : '–';
        const v2 = f ? rs(f.diesel, lang) : '–';
        const w1 = textWidth(v1);
        const x0 = 21;
        const xV1 = x0 + pw + 2;
        const xD = xV1 + w1 + 6;
        const xV2 = xD + dw + 2;
        const w = Math.ceil(xV2 + textWidth(v2) + 6);
        return `<g class="pr${fuelOld() ? ' pr--old' : ''}" data-pr="${i}" data-w="${w}" display="none" tabindex="0" role="button" aria-label="${esc(label)}">
          <g class="pr__full"><path class="pr__tag" d="${tagPath(w)}"/><circle class="pr__hole" cx="5" cy="0" r="1.4"/>
            <g class="pr__in"><circle class="pr__disc" cx="14" cy="0" r="5.6"/><text class="pr__rs" x="14" y="0" dy="0.35em" text-anchor="middle">₹</text>
            <text class="pr__t" y="0" dy="0.35em"><tspan class="pr__k" x="${x0}">${esc(p)}</tspan><tspan x="${xV1}">${esc(v1)}</tspan><tspan class="pr__k" x="${xD}">${esc(dd)}</tspan><tspan x="${xV2}">${esc(v2)}</tspan></text></g></g>
          <g class="pr__small"><path class="pr__tag pr__tag--small" d="${tagPath(SMALL_W, 15)}"/><g class="pr__in"><text class="pr__rs" x="11.5" y="0" dy="0.35em" text-anchor="middle">₹</text></g></g>
        </g>`;
      })
      .join('');
    const els = group.querySelectorAll<SVGGElement>('.pr');
    tags = d.cities.map((c, i) => {
      const [x, y] = project(c.lon, c.lat);
      const el = els[i];
      return { i, x, y, el, full: el.querySelector('.pr__full')!, small: el.querySelector('.pr__small')!, w: Number(el.dataset.w), left: false };
    });
    const src = section.querySelector('.livemap__prsrc')!;
    src.innerHTML = `${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(t('prLayer', lang))} · ${d.cities.length} ${esc(t('prCities', lang))}${
      d.fuel ? ` · ${esc(t('prPriceOn', lang))} ${esc(day(d.fuel.date, lang))}` : ` · ${esc(t('prNoFuel', lang))}`
    }: ${fuelCredit(d)} · ${foodCredit(d)}`;
    o.redraw();
  }

  function ensure() {
    if (!layerOn.prices || requested) return;
    requested = true;
    fetch('./data/prices.json')
      .then((r) => {
        if (!r.ok) throw new Error(`prices.json: ${r.status}`);
        return r.json() as Promise<PricesData>;
      })
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw(d);
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__prsrc')!.textContent = t('prLoadError', lang);
      });
  }

  function sync() {
    section.querySelector<HTMLElement>('.livemap__pr')!.hidden = !layerOn.prices;
    ensure();
  }

  /**
   * Before the base-map names (there are only four tags): each city's full tag goes right, below,
   * left or above the city where no marker, badge or other label is; else a small ₹ tag; else it
   * waits for more zoom. The tag's point is on the city side.
   */
  function place(p: {
    toScreen: (x: number, y: number) => [number, number];
    scale: string;
    viewW: number;
    viewH: number;
    taken: Boxes;
    dotBoxes: Boxes;
    /** Other markers' boxes (oil & gas, ports, badges' markers): a tag never covers them. */
    avoid?: Boxes[];
  }) {
    const on = !!layerOn.prices;
    const h = TAG_H / 2 + 1;
    for (const m of tags) {
      let at: { dx: number; dy: number; left: boolean; small: boolean } | null = null;
      if (on) {
        const [sx, sy] = p.toScreen(m.x, m.y);
        const tryAt = (w: number, small: boolean) => {
          // [gap from the city to the tag's point, centre line from the city, tag runs left?]
          const spots: [number, number, boolean][] = [
            [6, 0, false], // right of the city
            [6, h * 2 + 3, false], // below right
            [-6, 0, true], // left of the city
            [6, -(h * 2 + 3), false], // above right
            [-6, h * 2 + 3, true],
            [-6, -(h * 2 + 3), true],
            // closer to the city's dot, just under or over it
            [-2, h + 4, false],
            [2, h + 4, true],
            [-2, -(h + 4), false],
            [2, -(h + 4), true],
          ];
          for (const [dx, dy, left] of spots) {
            const x0 = left ? sx + dx - w : sx + dx;
            const box: Box = [x0 - 1, sy + dy - h, x0 + w + 1, sy + dy + h];
            if (box[0] < 0 || box[2] > p.viewW || box[1] < 0 || box[3] > p.viewH) continue;
            if (p.taken.hits(...box) || p.dotBoxes.hits(...box) || p.avoid?.some((b) => b.hits(...box))) continue;
            p.taken.add(...box);
            return { dx, dy, left, small };
          }
          return null;
        };
        at = tryAt(m.w, false) ?? tryAt(SMALL_W, true);
      }
      if (!at) {
        m.el.setAttribute('display', 'none');
        continue;
      }
      m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale} translate(${at.dx},${at.dy})`);
      m.full.setAttribute('display', at.small ? 'none' : 'inline');
      m.small.setAttribute('display', at.small ? 'inline' : 'none');
      if (m.left !== at.left) {
        // A tag left of the city points right: its outline turns round and its contents move left.
        m.left = at.left;
        m.full.querySelector('.pr__tag')!.setAttribute('d', tagPath(m.w, TAG_H, at.left));
        m.small.querySelector('.pr__tag')!.setAttribute('d', tagPath(SMALL_W, 15, at.left));
        m.full.querySelector('.pr__hole')!.setAttribute('cx', at.left ? '-5' : '5');
        m.full.querySelector('.pr__in')!.setAttribute('transform', at.left ? `translate(${shiftLeft(m.w)},0)` : '');
        m.small.querySelector('.pr__in')!.setAttribute('transform', at.left ? `translate(-23.5,0)` : '');
      }
      m.el.removeAttribute('display');
    }
  }

  const tagOf = (target: Element): { c: PricesData['cities'][number]; el: Element } | null => {
    const el = target.closest('.pr');
    if (!el || !data) return null;
    const c = data.cities[Number(el.getAttribute('data-pr'))];
    return c ? { c, el } : null;
  };

  function tip(target: Element): string {
    const m = tagOf(target);
    if (!m) return '';
    const f = fuelOf(m.c.id);
    return `<strong>${esc(pick(m.c.name, lang))}</strong><span>${
      f ? esc(`${t('prPetrol', lang)} ₹${rs(f.petrol, lang)} · ${t('prDiesel', lang)} ₹${rs(f.diesel, lang)}`) : esc(t('prNoFuel', lang))
    }</span>`;
  }

  function changeLine(c: Change | undefined): string {
    if (!c) return '';
    if (c.since) return `${t('prChanged', lang)} ${day(c.since, lang)}${c.prev != null ? ` (${t('prWas', lang)} ₹${rs(c.prev, lang)})` : ''}`;
    if (c.sinceAtLeast) return `${t('prSame', lang)} ${day(c.sinceAtLeast, lang)}`;
    return '';
  }

  function cityCard(c: PricesData['cities'][number], d: PricesData): string {
    const f = fuelOf(c.id);
    const food = foodOf(c.id);
    const fuelRow = (k: StringKey, v: number, ch?: Change) =>
      `<li><span>${esc(t(k, lang))}</span><b class="pr-num">₹${esc(rs(v, lang))}</b>${changeLine(ch) ? `<small>${esc(changeLine(ch))}</small>` : ''}</li>`;
    const fuelHtml = f && d.fuel
      ? `<ul class="pr-list">${fuelRow('prPetrol', f.petrol, f.petrolChange)}${fuelRow('prDiesel', f.diesel, f.dieselChange)}</ul>
         <p class="pr-when${fuelOld() ? ' pr-when--old' : ''}">${esc(t('prPriceOn', lang))} ${esc(day(d.fuel.date, lang))}${fuelOld() ? ` · ${esc(t('prOld', lang))}` : ''}</p>
         <p class="pop__note">${esc(t('prFuelAt', lang))}</p>`
      : `<p class="pop__note">${esc(t('prNoFuel', lang))}</p>`;
    const foodRows = FOODS.map(([id, k]) => {
      const it = food[id];
      if (!it) return `<li class="pr-none"><span>${esc(t(k, lang))}</span><small>${esc(t('prNoReport', lang))}</small></li>`;
      const old = ageDays(it.date) > FOOD_OLD_DAYS;
      const range = it.min != null && it.max != null && it.min !== it.max ? `${t('prRange', lang)} ₹${perKg(it.min, lang)}–${perKg(it.max, lang)}` : '';
      return `<li${old ? ' class="pr-oldrow"' : ''}><span>${esc(t(k, lang))}</span><b class="pr-num">₹${esc(perKg(it.modal, lang))}</b>
        <small>${esc([t('prModal', lang), range].filter(Boolean).join(' · '))}<br>
          <span lang="en">${esc(it.market)}</span>${it.farmersMarket ? ` (${esc(t('prFarmers', lang))})` : it.mainMandi ? '' : ` (${esc(t('prOtherMandi', lang))})`} · ${esc(day(it.date, lang))}${old ? ` · ${esc(t('prOld', lang))}` : ''}${it.variety && it.variety !== t(k, 'en') ? ` · <span lang="en">${esc(it.variety)}</span>` : ''}</small></li>`;
    }).join('');
    const farm = FOODS.some(([id]) => food[id]?.farmersMarket);
    return `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pr-card">
      <div class="pop__chips"><span class="pr-chip">${esc(t('prLayer', lang))}</span></div>
      <h3>${esc(pick(c.name, lang))}</h3>
      <p class="pr-sub">${esc(t('prFuelHead', lang))}</p>
      ${fuelHtml}
      <div class="pop__meta">${fuelCredit(d)}</div>
      <p class="pr-sub">${esc(t(farm ? 'prFoodHeadFarm' : 'prFoodHead', lang))}</p>
      <ul class="pr-list pr-list--food">${foodRows}</ul>
      <p class="pop__note">${esc(t(farm ? 'prFarmNote' : 'prFoodNote', lang))}</p>
      <div class="pop__meta">${foodCredit(d)}</div>
      </div>`;
  }

  /** Tap on a tag: the card, and the element to mark active. */
  function card(target: Element): { html: string; el: Element } | null {
    if (!data || !layerOn.prices) return null;
    const m = tagOf(target);
    return m ? { html: cityCard(m.c, data), el: m.el } : null;
  }

  return { sync, place, tip, card };
}
