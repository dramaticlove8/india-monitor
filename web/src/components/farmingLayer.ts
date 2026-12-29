import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatDate, formatTime, safeUrl } from '../lib/html';
import { t } from '../lib/i18n';
import { areaOwner, layerOn } from './mapLayers';
import '../styles/farming.css';

// The "Farming and crops" map layer: crop prices in the mandis (wholesale markets),
// one leaf marker per state, from public/data/farming.json (made by pipeline/farming.mjs
// from Agmarknet's daily mandi prices on data.gov.in, GODL licence).
// Prices are ₹ per quintal, as the mandis report them; the state figure is the median
// of its reporting mandis' modal (most common) prices. Not shop prices.
// Each crop row also shows: the government's MSP (minimum support price, typed in from
// PIB's releases: pipeline/farming-msp.json) and how far the price is from it, the change
// in a week and the last 30 days (from the job's own daily history), grades priced far
// apart, and a "few mandis" mark. States are shaded against the all-India middle price of
// the picked crop (wheat, or the first crop with a price, until one is picked: farming is an
// area-colour layer, so it must always show a colour while it owns them); from DIST_K zoom
// districts are shaded instead, and with a crop picked they also show their prices.
// The file is fetched only when the visitor first switches the layer on.
// liveMap.ts calls place() after all other names (state names and other markers win the
// room), and tip()/card() for hover and tap.
// English only (rule 12): `lang` is still passed for dates and numbers.

export type CropId = 'wheat' | 'paddy' | 'rice' | 'maize' | 'bajra' | 'jowar' | 'gram' | 'tur' | 'mustard' | 'soybean' | 'groundnut' | 'cotton';

/** MSP: [₹ per quintal, grade key ('' = the crop has one MSP), season id]. */
export type Msp = [number, string, string];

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
  /** MSP of the crop's main grade on that date. */
  msp?: Msp;
  /** Grades priced far apart, most mandis first: [label as reported, ₹, mandis, MSP?]. The state price then mixes them. */
  grades?: [string, number, number, Msp?][];
  /** District prices: [our map's district name, ₹, mandis, lon, lat]. */
  dist?: [string, number, number, number, number][];
  /** Change of the day's middle price against 7 days before, in percent. */
  wk?: number;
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
  /** MSP season id → the government release the figures come from. */
  msp?: Record<string, { title: string; posted: string; url: string }>;
  outlierFactor?: number;
  national?: Partial<Record<CropId, { modal: number; markets: number; states: number; date: string; msp?: Msp }>>;
  states: Record<string, Partial<Record<CropId, CropPrice>>>;
  /** Daily middle price per state and crop: [first date, values per day (null = none that day)]. */
  history?: Record<string, Partial<Record<CropId, [string, (number | null)[]]>>>;
}

/** Crops in the order shown (food grains, pulses, oilseeds, fibre), with the usual season (a rough guide). */
const CROPS: { id: CropId; name: string; season: string }[] = [
  { id: 'wheat', name: 'Wheat', season: 'Rabi crop: sown Oct–Dec, harvested and sold mostly Mar–May.' },
  { id: 'paddy', name: 'Paddy', season: 'Mostly kharif: sown Jun–Jul, harvested Oct–Dec. Some states grow a second (rabi) crop.' },
  { id: 'rice', name: 'Rice', season: 'Milled from paddy and sold all year. The government sets an MSP for paddy, not for rice.' },
  { id: 'maize', name: 'Maize', season: 'Kharif maize harvested Sep–Nov; rabi maize (Bihar and the south) Mar–Apr.' },
  { id: 'bajra', name: 'Bajra', season: 'Kharif crop: harvested Sep–Oct.' },
  { id: 'jowar', name: 'Jowar', season: 'Kharif jowar harvested Oct–Nov; rabi jowar (Maharashtra, Karnataka) Feb–Mar.' },
  { id: 'gram', name: 'Gram', season: 'Rabi crop: harvested Feb–Apr.' },
  { id: 'tur', name: 'Tur (arhar)', season: 'Kharif crop with a long season: sown Jun–Jul, harvested Dec–Mar.' },
  { id: 'mustard', name: 'Mustard', season: 'Rabi crop: harvested Feb–Mar.' },
  { id: 'soybean', name: 'Soybean', season: 'Kharif crop: harvested Sep–Oct.' },
  { id: 'groundnut', name: 'Groundnut', season: 'Mostly kharif, harvested Sep–Nov; a smaller rabi and summer crop Mar–May.' },
  { id: 'cotton', name: 'Cotton', season: 'Kharif crop: picked Oct–Jan. Mandis mostly sell raw (unginned) cotton, kapas.' },
];
const crop = (id: CropId) => CROPS.find((c) => c.id === id)!;

/** MSP grade keys (pipeline/farming-msp.json) in words. */
const MSP_GRADE: Record<string, string> = {
  common: 'common paddy', gradeA: 'Grade A paddy', hybrid: 'hybrid jowar', maldandi: 'Maldandi jowar',
  yellow: 'yellow soybean', medium: 'medium staple cotton', long: 'long staple cotton',
};

// This layer's own words (English only, rule 12).
const S = {
  layer: 'Farming and crops',
  chip: 'Mandi prices',
  all: 'All crops',
  keyMarker: 'State with mandi prices',
  keyHint: 'States are shaded by a crop’s price against the all-India price (wheat until you pick a crop). Pick a crop to see its price on each state. Zoom in for districts. Markers give way to place names.',
  note: 'Wholesale prices in ₹ per quintal (100 kg), as the mandis report them to Agmarknet. The state price is the middle (median) of its mandis’ most common prices. Not shop prices.',
  perQ: '/quintal',
  perKg: '/kg',
  markets: 'mandis',
  market: 'mandi',
  crops: 'crops',
  crop: 'crop',
  range: 'Range',
  top: 'Mandis near the state price',
  varieties: 'varieties together',
  grades: 'Grades priced far apart (the state price mixes them):',
  few: 'few mandis',
  fewNote: 'Only one or two mandis reported: the price may not be typical for the state.',
  aboveMsp: 'above MSP',
  belowMsp: 'below MSP',
  atMsp: 'at MSP',
  mspLine: 'MSP',
  mspWhat: 'MSP is the minimum support price the government buys at in its procurement; mandi prices can be lower or higher.',
  noMsp: 'No MSP for this crop.',
  week: 'in a week',
  last30: 'Last 30 days',
  season: 'Season',
  noData: 'No mandi prices for this state in the last days.',
  states: 'states',
  read: 'read',
  old: 'Prices are old',
  loadError: 'Farming: mandi prices could not be loaded.',
  noFile: 'Farming: no mandi prices yet (the first update has not run).',
  sampleNote: 'SAMPLE: made-up prices for testing the look, not real.',
  tapRow: 'Tap a crop for more: mandis, grades, the last 30 days and its MSP.',
  national: 'All-India middle',
  shadeHead: 'Map shaded by price against the all-India middle',
  shadeDefault: 'pick a crop to change it',
  shadeLow: 'much lower',
  shadeMid: 'about the same',
  shadeHigh: 'much higher',
  outliers: 'Prices more than {n} times above or below the all-India middle are left out as likely typing slips.',
  district: 'district',
  todayHead: 'Crop prices today',
  todayWhat: 'Mandi prices, all-India middle, ₹ a quintal. Real data (this part is not a sample), from the Farming and crops layer.',
} as const;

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
/** At most this many mandis = "few mandis". */
const FEW = 2;
/** From this zoom, with a crop picked, districts show their own prices. */
const DIST_K = 2.8;
/** Shade steps against the all-India middle, in percent. */
const SHADE_STEPS = [-15, -5, 5, 15];

/** The crop picked in the key ('' = all crops). Kept while the visitor moves between pages. */
let picked: CropId | '' = '';

const rupees = (n: number, lang: Lang) => `₹${Math.round(n).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')}`;
/** ₹ per quintal → "₹26.6/kg". */
const perKg = (n: number) => `₹${(n / 100).toFixed(n >= 10000 ? 0 : 1)}${S.perKg}`;
const daysOld = (date: string) => (Date.now() - Date.parse(`${date}T12:00:00+05:30`)) / 86400e3;
const pct = (a: number, b: number) => ((a - b) / b) * 100;

/** "12% above MSP" (green-ish) or "8% below MSP" (amber); within 1% = "at MSP". */
function mspCompare(price: number, msp: Msp): { text: string; cls: string } {
  const d = pct(price, msp[0]);
  if (Math.abs(d) < 1) return { text: S.atMsp, cls: 'fm-msp--at' };
  return d > 0 ? { text: `${Math.round(d)}% ${S.aboveMsp}`, cls: 'fm-msp--above' } : { text: `${Math.round(-d)}% ${S.belowMsp}`, cls: 'fm-msp--below' };
}

/** "MSP ₹2,585 (RMS 2026-27, common paddy) ↗" with the release as the link. */
function mspLine(d: FarmingData, msp: Msp, lang: Lang): string {
  const src = d.msp?.[msp[2]];
  const what = [msp[2], MSP_GRADE[msp[1]]].filter(Boolean).join(', ');
  const text = `${S.mspLine} ${rupees(msp[0], lang)} (${what})`;
  return src ? `<a href="${esc(safeUrl(src.url))}" target="_blank" rel="noopener noreferrer" title="${esc(`${src.title}, Press Information Bureau, ${src.posted}`)}">${esc(text)} ↗</a>` : esc(text);
}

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
  return `<a href="${esc(safeUrl(src.url))}" target="_blank" rel="noopener noreferrer">${esc(`${src.name}, ${ist.getUTCFullYear()}, ${src.dataset}, ${src.repository}, ${ddmm}`)} ↗</a>`
    + ` <a href="${esc(safeUrl(src.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(src.licence)}</a>`
    + (d.msp && Object.keys(d.msp).length ? ' · MSP: Press Information Bureau, Government of India' : '');
}

let loading: Promise<FarmingData> | null = null;
/** farming.json, fetched once and shared by the map layer, the state page panel and the home page.
 *  Rejects with Error('nofile') while there is no file yet (the first update has not run). */
export function loadFarming(): Promise<FarmingData> {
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

/** The last 30 days of a state's crop as a small line, or '' with fewer than 3 days. */
function sparkline(d: FarmingData, code: string, id: CropId, lang: Lang): string {
  const h = d.history?.[code]?.[id];
  if (!h) return '';
  const start = Date.parse(`${h[0]}T00:00:00Z`);
  const pts = h[1].map((v, i): [number, number | null] => [start + i * 86400e3, v]).filter((p): p is [number, number] => p[1] != null);
  const end = pts[pts.length - 1]?.[0];
  if (end == null) return '';
  const last = pts.filter(([x]) => x > end - 30 * 86400e3);
  if (last.length < 3) return '';
  const W = 132;
  const H = 30;
  const x0 = end - 29 * 86400e3;
  const ys = last.map(([, v]) => v);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const sx = (x: number) => ((x - x0) / (29 * 86400e3)) * (W - 4) + 2;
  const sy = (v: number) => (hi === lo ? H / 2 : H - 3 - ((v - lo) / (hi - lo)) * (H - 6));
  const line = last.map(([x, v], i) => `${i ? 'L' : 'M'}${sx(x).toFixed(1)} ${sy(v).toFixed(1)}`).join('');
  const first = last[0];
  const lastPt = last[last.length - 1];
  const label = `${S.last30}: ${rupees(first[1], lang)} (${formatDate(new Date(first[0]).toISOString().slice(0, 10), lang)}) → ${rupees(lastPt[1], lang)}`;
  return `<p class="fm-spark"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}"><path d="${line}"/><circle cx="${sx(lastPt[0]).toFixed(1)}" cy="${sy(lastPt[1]).toFixed(1)}" r="2"/></svg><span>${esc(label)}</span></p>`;
}

/** One crop: state price, ₹/kg, MSP and week marks, range, mandis, date; opens to grades, the last 30 days, MSP, season and example mandis. */
function cropRow(d: FarmingData, code: string, [id, p]: [CropId, CropPrice], lang: Lang): string {
  const old = daysOld(p.date) > OLD_DAYS;
  const few = p.markets <= FEW;
  // With grades far apart, the state price mixes them: MSP is compared per grade instead.
  const cmp = p.msp && !p.grades ? mspCompare(p.modal, p.msp) : null;
  const marks = [
    cmp ? `<span class="fm-mk ${cmp.cls}">${esc(cmp.text)}</span>` : '',
    p.wk != null && Math.abs(p.wk) >= 0.5 ? `<span class="fm-mk fm-wk">${p.wk > 0 ? '↑' : '↓'} ${esc(`${Math.abs(p.wk).toFixed(1)}% ${S.week}`)}</span>` : '',
    p.wk != null && Math.abs(p.wk) < 0.5 ? `<span class="fm-mk fm-wk">→ ${esc(`steady ${S.week}`)}</span>` : '',
    few ? `<span class="fm-mk fm-few">${esc(S.few)}</span>` : '',
  ].filter(Boolean).join('');
  const tops = p.top
    .map(([market, district, variety, modal, date]) =>
      `<li><b>${esc(market)}</b>${district && district !== market ? `, ${esc(district)}` : ''}${variety ? ` · ${esc(variety)}` : ''} · ${esc(rupees(modal, lang))} · ${esc(formatDate(date, lang))}</li>`)
    .join('');
  const grades = p.grades
    ? `<p class="fm-tophead">${esc(S.grades)}</p><ul class="fm-tops">${p.grades
      .map(([label, modal, n, msp]) => {
        const c = msp ? mspCompare(modal, msp) : null;
        return `<li><b>${esc(label)}</b> · ${esc(rupees(modal, lang))} · ${n} ${esc(n === 1 ? S.market : S.markets)}${c ? ` · <span class="fm-mk ${c.cls}">${esc(c.text)}</span>` : ''}</li>`;
      })
      .join('')}</ul>`
    : '';
  const msp = p.msp ?? p.grades?.find((g) => g[3])?.[3];
  return `<li class="fm-row${id === picked ? ' is-picked' : ''}">
      <details>
        <summary><span class="fm-row__name">${esc(crop(id).name)}</span><b class="fm-row__price">${esc(rupees(p.modal, lang))}<small class="fm-row__kg">${esc(perKg(p.modal))}</small></b>
          ${marks ? `<span class="fm-row__marks">${marks}</span>` : ''}
          <small class="fm-row__sub${old ? ' fm-old' : ''}">${esc(`${S.range} ${rupees(p.min, lang)}–${rupees(p.max, lang)} · ${p.markets} ${p.markets === 1 ? S.market : S.markets} · ${formatDate(p.date, lang)}`)}</small></summary>
        ${grades}
        ${sparkline(d, code, id, lang)}
        ${(() => {
          // "No MSP" only when the file has MSP figures at all (a file from before them says nothing).
          const parts = [msp ? mspLine(d, msp, lang) : d.msp ? esc(S.noMsp) : '', few ? esc(S.fewNote) : ''].filter(Boolean);
          return parts.length ? `<p class="fm-var">${parts.join(' · ')}</p>` : '';
        })()}
        <p class="fm-var">${esc(`${S.season}: ${crop(id).season}`)}</p>
        <p class="fm-tophead">${esc(S.top)}</p>
        <ul class="fm-tops">${tops}</ul>
        ${p.varieties > 1 && !p.grades ? `<p class="fm-var">${p.varieties} ${esc(S.varieties)}</p>` : ''}
      </details></li>`;
}

/** The note under a list of crops: what the prices are, MSP, outliers. */
function noteText(d: FarmingData): string {
  return [S.note, S.mspWhat, d.outlierFactor ? S.outliers.replace('{n}', String(d.outlierFactor)) : ''].filter(Boolean).join(' ');
}

/** Crops in the home page's "crop prices today" row. */
const TODAY: CropId[] = ['wheat', 'paddy', 'gram', 'mustard', 'tur'];

/** Home page, market panel (`[data-fm-today]` in marketPanel.ts): all-India middle price of a few crops,
 *  each with its date and MSP mark. Real data only: stays hidden when the file is missing or a sample. */
function fillFarmingToday(root: HTMLElement, lang: Lang): void {
  const box = root.querySelector<HTMLElement>('[data-fm-today]');
  if (!box) return;
  loadFarming()
    .then((d) => {
      if (!box.isConnected || d.sample || !d.national) return;
      const cells = TODAY.flatMap((id) => {
        const n = d.national?.[id];
        if (!n || daysOld(n.date) > d.maxAgeDays + 1) return [];
        const cmp = n.msp ? mspCompare(n.modal, n.msp) : null;
        return [`<li><span class="fm-today__name">${esc(crop(id).name)}</span> <b class="fm-today__price">${esc(rupees(n.modal, lang))}</b>`
          + `<small>${cmp ? `<span class="fm-mk ${cmp.cls}">${esc(cmp.text)}</span> ` : ''}${esc(formatDate(n.date, lang))}${daysOld(n.date) > OLD_DAYS ? ` · <b class="fm-old">${esc(S.old)}</b>` : ''}</small></li>`];
      });
      if (!cells.length) return;
      const seasons = [...new Set(TODAY.map((id) => d.national?.[id]?.msp?.[2]).filter((x): x is string => !!x))];
      const msp = seasons
        .flatMap((id) => (d.msp?.[id] ? [[id, d.msp[id]] as const] : []))
        .map(([id, x]) => `<a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener noreferrer" title="${esc(`${x.title}, ${x.posted}`)}">MSP ${esc(id)} ↗</a>`)
        .join(' · ');
      box.innerHTML = `<h3 class="subhead">${esc(S.todayHead)}</h3>
        <p class="fm-today__what">${esc(S.todayWhat)}</p>
        <ul class="fm-today__list">${cells.join('')}</ul>
        <p class="fine">${credit(d)}${msp ? ` · ${msp}` : ''}</p>`;
      box.hidden = false;
    })
    .catch((err: Error) => {
      if (err.message !== 'nofile') console.error(err);
    });
}

/** Farming panel on a state page (`[data-sd-farm]`, in stateDash.ts), and the home page's crop prices row.
 *  Safe to call after every render. Hidden while there is no file yet or it cannot be loaded. */
export function fillFarmingStateDash(root: HTMLElement, lang: Lang): void {
  fillFarmingToday(root, lang); // farming: crop prices today (home page market panel)
  const panel = root.querySelector<HTMLElement>('[data-sd-farm]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadFarming()
    .then((d) => {
      if (!panel.isConnected) return;
      const list = cropsIn(d, code);
      const old = !!d.newestArrival && daysOld(d.newestArrival) > OLD_DAYS;
      panel.innerHTML = `
        <header class="panel__head"><h2 id="sd-farm">${esc(S.layer)}: ${esc(S.chip)}</h2>
          <span class="wpanel__count">${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${list.length ? `${list.length} ${esc(list.length === 1 ? S.crop : S.crops)} · ₹${esc(S.perQ)}` : ''}</span></header>
        <div class="panel__body fm-sd">
          ${list.length ? `<ul class="fm-list">${list.map((c) => cropRow(d, code, c, lang)).join('')}</ul>` : `<p class="fm-sd__none">${esc(S.noData)}</p>`}
          <p class="sdash__note">${d.sample ? `${esc(S.sampleNote)} ` : ''}${esc(noteText(d))}${list.length ? ` ${esc(S.tapRow)}` : ''}</p>
          <p class="sdash__src">${credit(d)} · ${esc(S.read)} ${esc(formatTime(d.readAt, lang))}${old ? ` · <b class="fm-old">${esc(S.old)}</b>` : ''}</p>
        </div>`;
      panel.hidden = false;
    })
    .catch((err: Error) => {
      if (err.message !== 'nofile') console.error(err);
    });
}

/** Key, crop switches, shading key, note and source under the map (shown while the layer is on). */
export function farmingShell(_lang: Lang): string {
  const chip = (id: CropId | '', label: string) =>
    `<li><button type="button" class="fm-sw" data-fmc="${id}" aria-pressed="${picked === id}">${esc(label)}</button></li>`;
  return `
      <div class="livemap__fm" hidden>
        <span class="livemap__fmhead"><svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="fm">${leafGlyph()}</g></svg>${esc(S.layer)}: ${esc(S.keyMarker)}</span>
        <ul class="fm-crops" aria-label="${esc(S.keyHint)}">
          ${chip('', S.all)}${CROPS.map((c) => chip(c.id, c.name)).join('')}
        </ul>
        <div class="livemap__fmshade" hidden></div>
        <p class="livemap__fmnote">${esc(S.keyHint)} ${esc(S.note)}</p>
        <p class="livemap__fmsrc"></p>
      </div>`;
}

export function createFarmingLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  /** State centres in map units (from the map's own state shapes). */
  centres: Map<string, [number, number]>;
  /** lon, lat → map units. */
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
  /** Our map's districts: labels [name, state, lon, lat] and each one's shape as an SVG path. */
  districts: () => Promise<{ labels: [string, string, number, number][]; path: (i: number) => string }>;
}) {
  const { section, svgEl, centres, lang } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-farming')!;
  let data: FarmingData | null = null;
  let requested = false;
  type Mark = { code: string; x: number; y: number; el: SVGGElement; badge: SVGGElement; text: SVGTextElement; rect: SVGRectElement; w: number; crop: string };
  let marks: Mark[] = [];
  type DMark = { code: string; i: number; x: number; y: number; w: number; el: SVGGElement };
  let dmarks: DMark[] = [];
  let districtShapes: { labels: [string, string, number, number][]; path: (i: number) => string } | null = null;
  let districtsRequested = false;

  /** Crops of a state still within the data's age limit. */
  const cropsOf = (code: string): [CropId, CropPrice][] => (data ? cropsIn(data, code) : []);
  const pickedPrice = (code: string) => (picked ? cropsOf(code).find(([id]) => id === picked)?.[1] : undefined);
  /** The crop the map is shaded by: the picked one, else the first crop with an all-India price (wheat when it has one),
   *  so farming always shows a colour while it owns the map's area colours. */
  const shadeCrop = (): CropId | '' => picked || (CROPS.find((c) => data?.national?.[c.id])?.id ?? '');
  const shadePrice = (code: string) => {
    const id = shadeCrop();
    return id ? cropsOf(code).find(([c]) => c === id)?.[1] : undefined;
  };

  section.querySelector('.livemap__fm')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.fm-sw');
    if (!b) return;
    picked = (b.dataset.fmc ?? '') as CropId | '';
    section.querySelectorAll<HTMLButtonElement>('.fm-sw').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.fmc === picked)));
    updateBadges();
    o.redraw();
  });

  /** Shade step (0–4) of a state price against the all-India middle. */
  const step = (price: number, mid: number) => {
    const d = pct(price, mid);
    return SHADE_STEPS.filter((s) => d >= s).length;
  };

  /** Badge text, shading and district badges for the picked crop. */
  function updateBadges() {
    // Before the file has loaded there is nothing to draw: draw() calls this again.
    if (!data || !group.querySelector('.fm-shades')) return;
    for (const m of marks) {
      const p = pickedPrice(m.code);
      const text = p ? rupees(p.modal, lang) : '';
      if (text === m.crop) continue;
      m.crop = text;
      m.text.textContent = text;
      m.w = text ? textWidth(text) + 10 : 0;
      m.rect.setAttribute('x', String(-m.w / 2));
      m.rect.setAttribute('width', String(m.w));
      m.badge.classList.toggle('fm-b--old', !!p && daysOld(p.date) > OLD_DAYS);
    }
    // States shaded against the all-India middle, by the picked crop (or the default one).
    const sc = shadeCrop();
    const mid = sc ? data?.national?.[sc]?.modal : undefined;
    const shades = group.querySelector<SVGGElement>('.fm-shades')!;
    shades.innerHTML = mid
      ? marks
        .map((m) => {
          const p = shadePrice(m.code);
          const shape = svgEl.querySelector<SVGPathElement>(`.st[data-code="${m.code}"]`);
          // A dark backing first, so the base map's own shading does not mix into the colour.
          const dd = shape?.getAttribute('d') ?? '';
          return p && dd ? `<path class="fm-shb" d="${dd}"/><path class="fm-sh fm-sh--${step(p.modal, mid)}" d="${dd}"/>` : '';
        })
        .join('')
      : '';
    const key = section.querySelector<HTMLElement>('.livemap__fmshade')!;
    const nat = sc ? data?.national?.[sc] : undefined;
    key.dataset.has = nat ? '1' : '';
    // One area colour at a time: the shading key shows only while farming owns the area colours.
    key.hidden = !nat || areaOwner() !== 'farming';
    if (nat && sc) {
      const cmp = nat.msp ? mspCompare(nat.modal, nat.msp) : null;
      key.innerHTML = `<span class="fm-shkey"><b>${esc(`${S.shadeHead}: ${crop(sc).name}`)}</b>${picked ? '' : ` <span>(${esc(S.shadeDefault)})</span>`}`
        + `<span><i class="fm-sw0 fm-sh--0"></i><i class="fm-sw0 fm-sh--1"></i> ${esc(S.shadeLow)}</span>`
        + `<span><i class="fm-sw0 fm-sh--2"></i> ${esc(S.shadeMid)}</span>`
        + `<span><i class="fm-sw0 fm-sh--3"></i><i class="fm-sw0 fm-sh--4"></i> ${esc(S.shadeHigh)}</span></span>`
        + `<span class="fm-nat">${esc(`${S.national}: ${crop(sc).name} ${rupees(nat.modal, lang)}${S.perQ} (${perKg(nat.modal)}) from ${nat.markets} ${S.markets} in ${nat.states} ${S.states}`)}`
        + `${nat.msp && cmp ? ` · ${mspLine(data!, nat.msp, lang)}, <span class="fm-mk ${cmp.cls}">${esc(cmp.text)}</span>` : ''}</span>`;
    }
    // District price badges (shown only when zoomed in).
    const dg = group.querySelector<SVGGElement>('.fm-dists')!;
    const items: { code: string; i: number; d: [string, number, number, number, number] }[] = [];
    if (sc) for (const m of marks) shadePrice(m.code)?.dist?.forEach((d, i) => items.push({ code: m.code, i, d }));
    dg.innerHTML = items
      .map(({ code, i, d }) => {
        const text = rupees(d[1], lang);
        const w = textWidth(text) + 8;
        return `<g class="fm fm--d" data-fm="${esc(code)}" data-fmd="${i}" display="none" tabindex="0" role="button" aria-label="${esc(`${d[0]}: ${text}${S.perQ}`)}">`
          + `<rect class="fm-b__bg fm-d__bg" x="${-w / 2}" y="${-BADGE_H / 2 + 1}" width="${w}" height="${BADGE_H - 2}" rx="${(BADGE_H - 2) / 2}"/><text class="fm-b__t" text-anchor="middle" dy="0.35em">${esc(text)}</text></g>`;
      })
      .join('');
    // District shading (zoomed in): each district with a price, against the same all-India middle.
    const dsh = group.querySelector<SVGGElement>('.fm-dshades')!;
    if (mid && !districtShapes && !districtsRequested) {
      districtsRequested = true;
      o.districts()
        .then((x) => {
          districtShapes = x;
          if (section.isConnected) {
            updateBadges();
            o.redraw();
          }
        })
        .catch((err) => {
          districtsRequested = false;
          console.error(err);
        });
    }
    if (mid && districtShapes) {
      const index = new Map(districtShapes.labels.map(([name, st], i) => [`${st}|${name.toLowerCase()}`, i]));
      dsh.innerHTML = items
        .map(({ code, i, d }) => {
          const n = index.get(`${code}|${d[0].toLowerCase()}`);
          const dd = n == null ? '' : districtShapes!.path(n);
          return dd ? `<path class="fm-shb" d="${dd}"/><path class="fm fm-sh fm-sh--${step(d[1], mid)} fm-dsh" d="${dd}" data-fm="${esc(code)}" data-fmd="${i}"/>` : '';
        })
        .join('');
    } else dsh.innerHTML = '';
    const els = dg.querySelectorAll<SVGGElement>('.fm--d');
    dmarks = items.map(({ code, i, d }, n) => {
      const [x, y] = o.project(d[3], d[4]);
      return { code, i, x, y, w: textWidth(rupees(d[1], lang)) + 8, el: els[n] };
    });
  }

  function draw(d: FarmingData) {
    const codes = Object.keys(d.states).filter((c) => centres.has(c) && cropsOf(c).length);
    group.innerHTML = '<g class="fm-shades"></g><g class="fm-dshades" display="none"></g><g class="fm-states">'
      + codes
        .map((code) => {
          const st = getState(code);
          const name = st ? st.name.en : code;
          return `<g class="fm fm--s" data-fm="${esc(code)}" display="none" tabindex="0" role="button" aria-label="${esc(`${name}: ${S.chip} (${S.layer})`)}">
          <g class="fm__leafmark">${leafGlyph()}</g>
          <g class="fm-b" display="none"><rect class="fm-b__bg" y="${-BADGE_H / 2}" height="${BADGE_H}" rx="${BADGE_H / 2}"/><text class="fm-b__t" text-anchor="middle" dy="0.35em"></text></g></g>`;
        })
        .join('')
      + '</g><g class="fm-dists"></g>';
    const els = group.querySelectorAll<SVGGElement>('.fm--s');
    marks = codes.map((code, i) => {
      const [x, y] = centres.get(code)!;
      const el = els[i];
      const badge = el.querySelector<SVGGElement>('.fm-b')!;
      return { code, x, y, el, badge, text: badge.querySelector('text')!, rect: badge.querySelector('rect')!, w: 0, crop: '' };
    });
    updateBadges();
    const old = d.newestArrival ? daysOld(d.newestArrival) > OLD_DAYS : true;
    section.querySelector('.livemap__fmsrc')!.innerHTML =
      `${d.sample ? `<span class="badge-sample">SAMPLE</span> ${esc(S.sampleNote)} ` : ''}${esc(S.layer)} · ${codes.length} ${esc(S.states)}: ${credit(d)}`
      + ` · ${esc(S.read)} ${esc(formatTime(d.readAt, lang))}${old ? ` · <b class="fm-old">${esc(S.old)}</b>` : ''}`;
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
        section.querySelector('.livemap__fmsrc')!.textContent = err.message === 'nofile' ? S.noFile : S.loadError;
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

  /** After all other names: a marker (or badge) per state, only in free room; zoomed in, district badges. */
  function place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; k: number; taken: Boxes; dotBoxes: Boxes }) {
    const on = !!layerOn.farming;
    // The shading key follows the area-colour owner (another area layer may have been switched on since).
    const key = section.querySelector<HTMLElement>('.livemap__fmshade');
    if (key) key.hidden = !key.dataset.has || areaOwner() !== 'farming';
    const badge = !!picked;
    // Zoomed in: districts shaded instead of whole states; with a crop picked, also labelled where there is room.
    const distShade = on && p.k >= DIST_K;
    const districts = distShade && badge;
    group.querySelector<SVGGElement>('.fm-shades')?.setAttribute('display', on && !distShade ? 'inline' : 'none');
    group.querySelector<SVGGElement>('.fm-dshades')?.setAttribute('display', distShade ? 'inline' : 'none');
    // Map units per screen pixel (from the marker scale), to test spots against the state's shape.
    const unit = Number(/scale\(([^)]+)\)/.exec(p.scale)?.[1]) || 0;
    // District badges first; a state badge only where none of its districts has a price.
    const withDistricts = new Set<string>();
    for (const m of dmarks) {
      let shown = false;
      if (districts) {
        const [sx, sy] = p.toScreen(m.x, m.y);
        const b: Box = [sx - m.w / 2 - 1, sy - BADGE_H / 2, sx + m.w / 2 + 1, sy + BADGE_H / 2];
        if (b[0] >= 0 && b[1] >= 0 && b[2] <= p.viewW && b[3] <= p.viewH && !p.taken.hits(...b) && !p.dotBoxes.hits(...b)) {
          p.dotBoxes.add(...b);
          m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
          shown = true;
        }
        withDistricts.add(m.code);
      }
      if (shown) m.el.removeAttribute('display');
      else m.el.setAttribute('display', 'none');
    }
    for (const m of marks) {
      let at: [number, number] | undefined;
      if (on && (!badge || m.crop) && !withDistricts.has(m.code)) {
        const shape = svgEl.querySelector<SVGPathElement>(`.st[data-code="${m.code}"]`);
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

  const codeOf = (target: Element) => target.closest('[data-fm]')?.getAttribute('data-fm') ?? null;

  function tip(target: Element): string {
    const code = codeOf(target);
    if (!code || !data) return '';
    const st = getState(code);
    const stName = st ? st.name.en : code;
    const di = target.closest('[data-fmd]')?.getAttribute('data-fmd');
    const sc = shadeCrop();
    if (di != null && sc) {
      const d = shadePrice(code)?.dist?.[Number(di)];
      if (d) return `<strong>${esc(`${d[0]} ${S.district}, ${stName}`)}</strong><span>${esc(`${crop(sc).name} ${rupees(d[1], lang)}${S.perQ} · ${d[2]} ${d[2] === 1 ? S.market : S.markets}`)}</span>`;
    }
    const list = cropsOf(code);
    const p = picked ? list.find(([id]) => id === picked) : list[0];
    const cmp = p?.[1].msp && !p[1].grades ? mspCompare(p[1].modal, p[1].msp) : null;
    const line = p ? `${crop(p[0]).name} ${rupees(p[1].modal, lang)}${S.perQ}${cmp ? ` (${cmp.text})` : ''}` : '';
    return `<strong>${esc(stName)}</strong><span>${esc([`${list.length} ${list.length === 1 ? S.crop : S.crops}`, line].filter(Boolean).join(' · '))}</span>`;
  }

  /** Tap on a state's marker (or one of its districts): the state's card. */
  function card(target: Element): { html: string; el: Element | null } | null {
    if (!data || !layerOn.farming) return null;
    const code = codeOf(target);
    if (!code) return null;
    const st = getState(code);
    const list = cropsOf(code);
    if (picked) list.sort(([a], [b]) => (a === picked ? -1 : b === picked ? 1 : 0));
    const di = target.closest('[data-fmd]')?.getAttribute('data-fmd');
    const sc = shadeCrop();
    const d = di != null ? shadePrice(code)?.dist?.[Number(di)] : undefined;
    const html = `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips">${data.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}<span>${esc(S.layer)}</span><span>${esc(S.chip)}</span></div>
      <h3>${esc(st ? st.name.en : code)}</h3>
      ${d && sc ? `<p class="pop__place">${esc(`${d[0]} ${S.district}: ${crop(sc).name} ${rupees(d[1], lang)}${S.perQ} from ${d[2]} ${d[2] === 1 ? S.market : S.markets}`)}</p>` : ''}
      <p class="pop__place">₹${esc(S.perQ)} · ${list.length} ${esc(list.length === 1 ? S.crop : S.crops)}</p>
      ${list.length ? `<ul class="fm-list">${list.map((c) => cropRow(data!, code, c, lang)).join('')}</ul>` : `<p>${esc(S.noData)}</p>`}
      <p class="pop__note">${data.sample ? `${esc(S.sampleNote)} ` : ''}${esc(noteText(data))}</p>
      <div class="pop__meta">${credit(data)}</div>`;
    return { html, el: target.closest('[data-fm]') };
  }

  return { sync, place, tip, card };
}
