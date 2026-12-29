import type { Bilingual, Lang, Story } from '../data/types';
import { businessStoriesNaming, businessStoryLine } from './businessLayer';
import { esc, safeUrl } from '../lib/html';
import { pick, t, type StringKey } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/prices.css';

// The "Fuel and food prices" map layer: a price tag at each of the four metro cities
// (Delhi, Mumbai, Chennai, Kolkata) with today's petrol and diesel price, and a small ₹ tag at
// 11 more big cities with vegetable prices only, from public/data/prices.json (made by
// pipeline/prices.mjs):
//  - petrol and diesel: PPAC's daily metro table, price at Indian Oil (IOCL) outlets;
//  - onion, tomato, potato (in the tap card): Agmarknet's daily mandi prices on
//    data.gov.in (GODL), WHOLESALE prices at the city's main mandi, with the change over a
//    week, a small chart of the days kept, and the all-India typical price.
// A tag turns red when one of its vegetables is up SPIKE_PCT or more in about a week.
// The card ends with up to NEWS_MAX recent business stories naming onion, tomato, potato,
// petrol or diesel (the Business news layer's own stories and story line), when there are any.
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
  /** How many varieties the market reported that day (the price is their middle value). */
  varieties?: number;
  /** Uzhavar Sandhai: a Tamil Nadu farmers' market (farmers sell direct), not a wholesale mandi. */
  farmersMarket?: boolean;
}
type Change = { since?: string; prev?: number; sinceAtLeast?: string };
interface FuelCity { id: string; petrol: number; diesel: number; petrolChange?: Change; dieselChange?: Change }
/** [yyyy-mm-dd, rupees per quintal] */
type DayPrice = [string, number];
interface IndiaPrice { date: string; modal: number; markets: number; states: number }
interface PricesData {
  sample: boolean;
  generatedAt: string;
  sources: {
    fuel: { name: string; short: string; dataset: string; url: string; terms: string };
    food: { name: string; short: string; dataset: string; repository: string; url: string; licence: string; licenceUrl: string };
  };
  cities: { id: string; st: string; name: Bilingual; lat: number; lon: number; metro?: boolean }[];
  fuel: {
    date: string;
    posted?: string;
    forIoc?: boolean;
    pdfUrl?: string | null;
    readAt: string;
    cities: FuelCity[];
    /** First day of the history kept. */
    since?: string;
    /** [date, petrol, diesel]: the first day, each day a price changed, the newest day. */
    history?: { id: string; points: [string, number, number][] }[];
  } | null;
  food: {
    readAt: string;
    /** shared: the farming job's rows; own: this job's requests. */
    from?: 'shared' | 'own' | 'offline';
    cities: { id: string; items: Partial<Record<FoodId, FoodItem>> }[];
    india?: Partial<Record<FoodId, IndiaPrice>>;
    /** Per city id (and 'india'): each vegetable's modal price per day, oldest first. */
    history?: Record<string, Partial<Record<FoodId, DayPrice[]>>>;
  } | null;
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
/** A vegetable up this much (and at least SPIKE_MIN_RS a kg) in about a week turns its tag red. */
const SPIKE_PCT = 30;
const SPIKE_MIN_RS = 3;
/** Business stories shown at most in a card, and the words they must name (whole words). */
const NEWS_MAX = 3;
const NEWS_WORDS = ['onion', 'onions', 'tomato', 'tomatoes', 'potato', 'potatoes', 'petrol', 'diesel'];
/** Days of history in a vegetable's small chart. */
const CHART_DAYS = 30;

/** A day back from `iso`, as yyyy-mm-dd. */
const back = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) - days * 86400e3).toISOString().slice(0, 10);
/** The price about a week before the newest one: the latest day 7 to 10 days earlier. */
function weekAgo(list: DayPrice[] | undefined): { then: DayPrice; now: DayPrice; pct: number } | null {
  if (!list?.length) return null;
  const now = list[list.length - 1];
  const from = back(now[0], 10);
  const to = back(now[0], 7);
  const then = [...list].reverse().find(([d]) => d <= to && d >= from);
  if (!then || !then[1]) return null;
  return { then, now, pct: ((now[1] - then[1]) / then[1]) * 100 };
}
const isSpike = (w: ReturnType<typeof weekAgo>) => !!w && w.pct >= SPIKE_PCT && (w.now[1] - w.then[1]) / 100 >= SPIKE_MIN_RS;

/** A small line chart of the values (oldest first); null when there are fewer than three. */
function spark(values: number[], label: string, w = 72, h = 18): string {
  if (values.length < 3) return '';
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * (w - 2) + 1).toFixed(1)},${(h - 2 - ((v - lo) / span) * (h - 4)).toFixed(1)}`);
  const [lx, ly] = pts[pts.length - 1].split(',');
  return `<svg class="pr-spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}"><polyline points="${pts.join(' ')}"/><circle cx="${lx}" cy="${ly}" r="1.8"/></svg>`;
}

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
          <li class="pr--veg"><svg viewBox="-1 -8 18 16" aria-hidden="true"><path class="pr__tag pr__tag--small" d="${small}"/><text class="pr__rs" x="10.5" y="0" dy="0.35em" text-anchor="middle">₹</text></svg>${esc(t('prKeyVeg', lang))}</li>
          <li class="pr--up"><svg viewBox="-1 -8 18 16" aria-hidden="true"><path class="pr__tag pr__tag--small" d="${small}"/><text class="pr__rs" x="10.5" y="0" dy="0.35em" text-anchor="middle">₹</text></svg>${esc(t('prKeyUp', lang).replace('{pct}', String(SPIKE_PCT)))}</li>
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
/** When and how the vegetable prices were read. */
function foodFrom(d: PricesData, lang: Lang): string {
  if (!d.food) return '';
  const at = new Date(d.food.readAt).toLocaleString(locale(lang), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  const how = d.food.from === 'shared' ? t('prFromShared', lang) : d.food.from === 'own' ? t('prFromOwn', lang) : '';
  return `${t('prReadAt', lang)} ${at} IST${how ? ` · ${how}` : ''}`;
}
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
  /** The page's news stories (empty when they are a sample): for the card's "In the news" block. */
  stories?: Story[];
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
  const histOf = (id: string, food: FoodId) => data?.food?.history?.[id]?.[food];
  /** The vegetables up SPIKE_PCT or more in about a week, in a city. */
  const spikes = (id: string) => FOODS.filter(([f]) => isSpike(weekAgo(histOf(id, f))));
  /** The newest mandi day of any city: a city whose price is older did not report that day. */
  const newestDay = () => (data?.food?.cities ?? []).flatMap((c) => Object.values(c.items).map((it) => it!.date)).sort().pop() ?? '';

  function draw(d: PricesData) {
    const p = t('prP', lang);
    const dd = t('prD', lang);
    group.innerHTML = d.cities
      .map((c, i) => {
        const f = d.fuel?.cities.find((x) => x.id === c.id);
        const name = pick(c.name, lang);
        const label = f
          ? `${name}: ${t('prPetrol', lang)} ₹${rs(f.petrol, lang)}, ${t('prDiesel', lang)} ₹${rs(f.diesel, lang)}`
          : `${name}: ${t('prVegOnly', lang)}`;
        const cls = `pr${fuelOld() && c.metro ? ' pr--old' : ''}${c.metro ? '' : ' pr--veg'}${spikes(c.id).length ? ' pr--up' : ''}`;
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
        return `<g class="${cls}" data-pr="${i}" data-w="${c.metro ? w : 0}" display="none" tabindex="0" role="button" aria-label="${esc(label)}">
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
    src.innerHTML = `${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(t('prLayer', lang))} · ${esc(t('prCities', lang).replace('{n}', String(d.cities.length)).replace('{m}', String(d.cities.filter((c) => c.metro).length)))}${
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
        // Files made before 29 Dec 2026 have no `metro` flag: a city with fuel prices is a metro.
        for (const c of d.cities) c.metro ??= !!d.fuel?.cities.some((f) => f.id === c.id);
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
        const tryAt = (w: number, small: boolean, far = false) => {
          // [gap from the city to the tag's point, centre line from the city, tag runs left?]
          // far: a metro whose close spots are all taken (often by its own news dots) tries a
          // little further out, the tag still pointing at the city.
          const spots: [number, number, boolean][] = far ? [
            [16, 0, false],
            [-16, 0, true],
            [14, h * 2 + 6, false],
            [-14, h * 2 + 6, true],
            [14, -(h * 2 + 6), false],
            [-14, -(h * 2 + 6), true],
            [26, 0, false],
            [-26, 0, true],
            [-2, h + 16, false],
            [2, -(h + 16), true],
          ] : [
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
        // Cities with vegetable prices only have no full tag (m.w is 0).
        at = (m.w ? tryAt(m.w, false) : null) ?? tryAt(SMALL_W, true);
        // Metros (the cities with fuel prices) also try a little further out before giving up.
        if (!at && m.w) at = tryAt(m.w, false, true) ?? tryAt(SMALL_W, true, true);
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
    const food = foodOf(m.c.id);
    const veg = FOODS.filter(([id]) => food[id]).map(([id, k]) => `${t(k, lang)} ₹${perKg(food[id]!.modal, lang)}`).join(' · ');
    const up = spikes(m.c.id).map(([, k]) => t(k, lang)).join(', ');
    const line = f ? `${t('prPetrol', lang)} ₹${rs(f.petrol, lang)} · ${t('prDiesel', lang)} ₹${rs(f.diesel, lang)}` : m.c.metro ? t('prNoFuel', lang) : veg || t('prNoReport', lang);
    return `<strong>${esc(pick(m.c.name, lang))}</strong><span>${esc(line)}</span>${up ? `<span class="pr-tipup">${esc(t('prTipUp', lang).replace('{list}', up).replace('{pct}', String(SPIKE_PCT)))}</span>` : ''}`;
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
    const fh = d.fuel?.history?.find((h) => h.id === c.id)?.points ?? [];
    const fuelChart = (k: 1 | 2, name: string) => {
      const v = fh.map((p) => p[k]);
      return new Set(v).size > 1 ? spark(v, `${name}, ${day(fh[0][0], lang)} – ${day(fh[fh.length - 1][0], lang)}`) : '';
    };
    const charts = fh.length > 1 ? `${fuelChart(1, t('prPetrol', lang))}${fuelChart(2, t('prDiesel', lang))}` : '';
    const fuelHtml = !c.metro
      ? `<p class="pop__note">${esc(t('prMetroOnly', lang))}</p>`
      : f && d.fuel
      ? `<ul class="pr-list">${fuelRow('prPetrol', f.petrol, f.petrolChange)}${fuelRow('prDiesel', f.diesel, f.dieselChange)}</ul>
         ${charts ? `<p class="pr-charts">${charts} <small>${esc(t('prFuelChart', lang).replace('{from}', day(fh[0][0], lang)))}</small></p>` : ''}
         <p class="pr-when${fuelOld() ? ' pr-when--old' : ''}">${esc(t('prPriceOn', lang))} ${esc(day(d.fuel.date, lang))}${fuelOld() ? ` · ${esc(t('prOld', lang))}` : ''}</p>
         <p class="pop__note">${esc(t('prFuelAt', lang))}</p>`
      : `<p class="pop__note">${esc(t('prNoFuel', lang))}</p>`;
    const foodRows = FOODS.map(([id, k]) => {
      const it = food[id];
      if (!it) return `<li class="pr-none"><span>${esc(t(k, lang))}</span><small>${esc(t('prNoReport', lang))}</small></li>`;
      const old = ageDays(it.date) > FOOD_OLD_DAYS;
      const range = it.min != null && it.max != null && it.min !== it.max ? `${t('prRange', lang)} ₹${perKg(it.min, lang)}–${perKg(it.max, lang)}` : '';
      const hist = histOf(c.id, id) ?? [];
      const wk = weekAgo(hist);
      const pct = wk ? Math.round(wk.pct) : null;
      const trend = wk && pct != null
        ? `<span class="pr-trend${isSpike(wk) ? ' pr-trend--up' : pct <= -SPIKE_PCT ? ' pr-trend--down' : ''}">${pct > 0 ? '▲' : pct < 0 ? '▼' : '='} ${esc(t('prWeek', lang).replace('{pct}', `${Math.abs(pct)}%`).replace('{date}', day(wk.then[0], lang)).replace('{was}', perKg(wk.then[1], lang)))}</span>`
        : '';
      const recent = hist.filter(([dd]) => dd >= back(hist[hist.length - 1]?.[0] ?? it.date, CHART_DAYS));
      const chart = spark(recent.map(([, v]) => v / 100), `${t(k, lang)}, ${recent.length} ${t('prDays', lang)}`);
      const ind = d.food?.india?.[id];
      const india = ind ? `${t('prIndia', lang)} ₹${perKg(ind.modal, lang)}` : '';
      const newest = newestDay();
      const gap = it.date < newest ? t('prGap', lang).replace('{day}', day(newest, lang)) : '';
      return `<li${old ? ' class="pr-oldrow"' : ''}><span>${esc(t(k, lang))}</span><b class="pr-num">₹${esc(perKg(it.modal, lang))}</b>
        <small>${trend}${chart}${trend || chart ? '<br>' : ''}${esc([t('prModal', lang), range, india].filter(Boolean).join(' · '))}${it.varieties ? ` · ${esc(t('prVarieties', lang).replace('{n}', String(it.varieties)))}` : ''}<br>
          <span lang="en">${esc(it.market)}</span>${it.farmersMarket ? ` (${esc(t('prFarmers', lang))})` : it.mainMandi ? '' : ` (${esc(t('prOtherMandi', lang))})`} · ${esc(day(it.date, lang))}${old ? ` · ${esc(t('prOld', lang))}` : ''}${it.variety && it.variety !== t(k, 'en') ? ` · <span lang="en">${esc(it.variety)}</span>` : ''}${gap ? `<br><em class="pr-gap">${esc(gap)}</em>` : ''}</small></li>`;
    }).join('');
    const farm = FOODS.some(([id]) => food[id]?.farmersMarket);
    // History is built up run by run from 28 Dec 2026: say so until a week is there.
    const firstDay = Object.values(d.food?.history?.[c.id] ?? {}).flatMap((l) => l!.map(([dd]) => dd)).sort()[0];
    const young = !!firstDay && !FOODS.some(([id]) => weekAgo(histOf(c.id, id)));
    const ind = d.food?.india;
    const indiaNote = ind && Object.keys(ind).length
      ? t('prIndiaNote', lang).replace('{markets}', String(Math.max(...Object.values(ind).map((x) => x!.markets)))).replace('{states}', String(Math.max(...Object.values(ind).map((x) => x!.states))))
      : '';
    return `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pr-card">
      <div class="pop__chips"><span class="pr-chip">${esc(t('prLayer', lang))}</span></div>
      <h3>${esc(pick(c.name, lang))}</h3>
      <p class="pr-sub">${esc(t('prFuelHead', lang))}</p>
      ${fuelHtml}
      ${c.metro ? `<div class="pop__meta">${fuelCredit(d)}</div>` : ''}
      <p class="pr-sub">${esc(t(farm ? 'prFoodHeadFarm' : 'prFoodHead', lang))}</p>
      <ul class="pr-list pr-list--food">${foodRows}</ul>
      ${young ? `<p class="pr-when">${esc(t('prHistFrom', lang).replace('{date}', day(firstDay, lang)))}</p>` : ''}
      <p class="pop__note">${esc(t(farm ? 'prFarmNote' : 'prFoodNote', lang))}${indiaNote ? ` ${esc(indiaNote)}` : ''}</p>
      <p class="pr-when">${esc(foodFrom(d, lang))}</p>
      <div class="pop__meta">${foodCredit(d)}</div>
      ${newsBlock()}
      </div>`;
  }

  /** Up to NEWS_MAX recent business stories naming a vegetable or fuel; nothing when none match. */
  function newsBlock(): string {
    const found = businessStoriesNaming(o.stories ?? [], NEWS_WORDS, NEWS_MAX);
    if (!found.length) return '';
    return `<p class="pr-sub">${esc(t('prNews', lang))}</p><div class="pr-news">${found.map((s) => businessStoryLine(s, lang)).join('')}</div>`;
  }

  /** Tap on a tag: the card, and the element to mark active. */
  function card(target: Element): { html: string; el: Element } | null {
    if (!data || !layerOn.prices) return null;
    const m = tagOf(target);
    return m ? { html: cityCard(m.c, data), el: m.el } : null;
  }

  return { sync, place, tip, card };
}
