import type { Lang } from '../data/types';
import { esc, safeUrl } from '../lib/html';
import { t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/coal.css';

// The "Coal mines & terminals" map layer: India's coal mines (hexagons, sized by
// output) and coal terminals at ports (squares), from public/data/coal.json
// (made by `npm run coal` from Global Energy Monitor's Global Coal Mine Tracker
// and Global Coal Terminals Tracker, both CC BY 4.0). FIXED PLACES with the
// latest yearly figures GEM gives, not live output.
// Shown: operating, being built and planned (same rule as the pipelines layer).
// The file is fetched only when the visitor first switches the layer on (or opens a state page).
//
// Zoomed out, the mines of each big coalfield are drawn as one badge (two stacked
// hexagons with the number of mines), so the all-India view shows where coal is mined
// even on a phone. Zoom in and each badge splits into its mines once they spread more
// than FIELD_SPLIT_PX apart on screen (big coalfields split first).
//
// Coal markers give way: liveMap.ts calls place() after every other label and
// marker (only fires come later), so a coal marker appears only where nothing
// else is. Biggest first; a terminal that would cover a port marker moves a
// little to one side, with a short line to its real place.
//
// English only (rule 12): `lang` is still passed in, as elsewhere, but the text is English.

/** Working, being built, planned. GEM's mine status "proposed" includes "being built" (its status detail says so). */
export type CoalStage = 'operating' | 'construction' | 'proposed';

export interface CoalMine {
  id: string;
  name: string;
  aka?: string;
  status: 'operating' | 'proposed';
  /** GEM's status detail: Announced, Pre-Permit, Permitted, Construction, Test Operation. */
  detail?: string;
  project?: string;
  owner?: string;
  parent?: string;
  /** Million tonnes a year. */
  capacity?: number;
  production?: number;
  year?: number;
  type?: 'surface' | 'underground' | 'both';
  method?: string;
  coal?: string;
  grade?: string;
  workforce?: number;
  reserves?: number;
  opened?: number;
  coalfield?: string;
  district?: string;
  state?: string;
  st?: string;
  lat: number;
  lon: number;
  accuracy?: string;
  buyer?: string;
  /** The main buyer on the power plants layer, where prepare-coal.mjs found it. */
  plant?: { name: string; mw?: number; kind?: string; status: string; lat: number; lon: number; km: number };
  /** Index of its coalfield in CoalData.fields (coalfields of 3 or more mines). */
  f?: number;
  wiki?: string;
}

export interface CoalTerminal {
  id: string;
  name: string;
  port?: string;
  status: CoalStage;
  owner?: string;
  cargo?: string;
  trade?: string;
  capOperating?: number;
  capConstruction?: number;
  capProposed?: number;
  place?: string;
  state?: string;
  st?: string;
  lat: number;
  lon: number;
  accuracy?: string;
  from?: string;
  parts: { name?: string; status: CoalStage; expansion?: boolean; cap?: number; year?: number }[];
  wiki?: string;
}

export interface CoalField {
  name: string;
  lat: number;
  lon: number;
  /** State codes it lies in. */
  st: string[];
}

type GemSource = { name: string; dataset: string; release: string; citation: string; url: string; licence: string; licenceUrl: string };
export interface CoalData {
  source: GemSource;
  terminalSource: GemSource;
  generatedAt: string;
  mines: CoalMine[];
  terminals: CoalTerminal[];
  fields?: CoalField[];
  /** Official production by state code (Coal Controller's Organisation, Coal Directory of India), million tonnes. */
  official?: {
    source: { name: string; dataset: string; year: string; url: string; terms: string };
    year: string;
    prevYear: string;
    coal: Record<string, number>;
    coalPrev: Record<string, number>;
    coking: Record<string, number>;
    lignite: Record<string, number>;
    years?: string[];
    /** Ten years by state (oldest first; null = none that year). */
    history?: Record<string, (number | null)[]>;
    ligniteHistory?: Record<string, (number | null)[]>;
    /** Output by company, keyed by GEM's owner name. */
    companies?: Record<string, { short: string; mt: number; cil: boolean }>;
    /** Coal imports: India's total and its ten biggest customs ports (match = terminal port or name). */
    imports?: { total: number; prev: number; ports: { name: string; mt: number; match: string[]; st: string }[]; countries?: [string, number][] };
    /** Royalty and District Mineral Foundation money paid for coal, by state: [royalty, DMF], crore rupees. */
    royalty?: Record<string, [number, number] | string>;
    /** Pit-head closing stock by state: [previous year, this year], million tonnes. */
    stock?: Record<string, [number, number]>;
    india: { coal: number; coalPrev: number; coking: number; lignite: number; cil?: number; history?: number[]; ligniteHistory?: number[]; royalty?: number; dmf?: number; stock?: number; stockPrev?: number };
  };
}

/** methane.json (methane plumes layer): only what the mine card uses. */
interface MethaneData {
  source: { name: string; url: string; licence: string; licenceUrl: string };
  sources: { id: string; lat: number; lon: number; sector: string; type?: string; n: number; maxRate: number; plumes: [string, ...unknown[]][] }[];
}

let coalPromise: Promise<CoalData> | null = null;
/** coal.json, fetched once for the map layer and the state page panel. */
export function loadCoal(): Promise<CoalData> {
  if (!coalPromise) {
    coalPromise = fetch('./data/coal.json').then((r) => {
      if (!r.ok) throw new Error(`coal.json: ${r.status}`);
      return r.json() as Promise<CoalData>;
    });
    coalPromise.catch(() => (coalPromise = null));
  }
  return coalPromise;
}

type Box = [number, number, number, number];
/** The map's box grid (liveMap.ts BoxGrid). */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}
type Side = 'r' | 'l' | 't' | 'b';

// ---------- text ----------

const S = {
  layer: 'Coal mines & terminals',
  notLive: 'Fixed places, not live',
  note: 'Coal mines and port terminals that handle coal, as tracked by Global Energy Monitor: only mines and terminals of about 1 million tonnes a year or more. Output is the latest yearly figure the source gives, not live. Bigger hexagons mined more coal. Zoomed out, each big coalfield is one badge with its number of mines: zoom in to see each mine. Tap a marker for details.',
  mines: 'Mines',
  terminals: 'Terminals',
  mine: 'Coal mine',
  terminal: 'Coal terminal',
  field: 'Coalfield',
  minesCount: 'mines',
  terminalsCount: 'terminals',
  mineOne: 'mine',
  terminalOne: 'terminal',
  stOperating: 'Working',
  stConstruction: 'Being built',
  stProposed: 'Planned',
  surfaceSw: 'Open-cast',
  undergroundSw: 'Underground',
  cilSw: 'Coal India group',
  otherSw: 'Other owners',
  switchHint: 'Tap to hide or show',
  sizeKey: 'Size = coal mined a year',
  fieldKey: 'Coalfield (zoomed out): number of mines; zoom in to see each one',
  approxKey: 'Faded = place is approximate',
  linkKey: 'Tap a mine: a dashed line goes to the power or steel plant it mainly supplies, where the source names one',
  find: 'Find a mine, terminal or coalfield',
  findGo: 'Go',
  findNone: 'No mine, terminal or coalfield by that name',
  fieldSuffix: 'coalfield',
  zoomMore: 'more mines and terminals in view are hidden so they do not cover each other or other markers: zoom in to see them. “+12” by a mine = 12 more close by.',
  asOf: 'Data as of: mines {m}, terminals {t}. Global Energy Monitor updates these trackers about once a year.',
  status: 'Status',
  stage: 'Stage',
  owner: 'Owner',
  parent: 'Parent company',
  aka: 'Also called',
  output: 'Coal mined',
  capacity: 'Capacity',
  mtpa: 'million tonnes a year',
  mt: 'million tonnes',
  inYear: 'in',
  kind: 'Mine type',
  surface: 'Open-cast (surface)',
  underground: 'Underground',
  both: 'Underground and open-cast',
  method: 'Mining method',
  coalType: 'Coal',
  coalfield: 'Coalfield',
  district: 'District',
  opened: 'Opened',
  workforce: 'Workers (about)',
  reserves: 'Reserves',
  buyer: 'Main buyer',
  plantLine: 'Coal power plant, {mw} MW ({st}), {km} km away: shown by the dashed line on the map.',
  plantFar: 'Coal power plant, {mw} MW ({st}), {km} km away by air: coal goes there by rail.',
  millLine: '{kind} plant ({st}) on the heavy industry layer, {km} km away: shown by the dashed line on the map.',
  millFar: '{kind} plant ({st}) on the heavy industry layer, {km} km away by air: coal goes there by rail.',
  company: 'Company output',
  companyLine: '{co} mined {mt} Mt in {y}, {p} of India’s coal (official).',
  importsRow: 'Coal imports (official)',
  importsLine: '{what} in {y}: {p} of India’s {total} Mt. For the whole port, not only this terminal.',
  fieldAll: 'Show all {n} mines',
  fieldAllHint: 'Tap a name to go to the mine.',
  methane: 'Methane seen by satellite',
  methaneLine: '{km} km away ({type}): {seen}; up to {rate} kg an hour.',
  methaneOne: '1 plume on {date}',
  methaneMany: '{n} plumes, the latest on {date}',
  projectNew: 'new mine',
  projectExpansion: 'expansion',
  projectExtension: 'extension',
  port: 'Port',
  cargo: 'Handles',
  cargoCoal: 'Coal only',
  cargoAll: 'Coal and other cargo',
  imports: 'Coal imports',
  exports: 'Coal exports',
  coalFrom: 'Coal comes from',
  capOperating: 'Capacity working',
  capConstruction: 'Being built',
  capProposed: 'Planned',
  parts: 'Parts of this terminal:',
  partMain: 'Main terminal',
  partExpansion: 'Expansion',
  exact: 'Exact location (as given by the source)',
  approx: 'Approximate location: the source gives only a rough place, so the marker is drawn faded.',
  noAcc: 'Location accuracy not given',
  moved: 'Drawn a little to one side so it does not cover another marker; the line points to its place.',
  more: 'More on GEM.wiki',
  mineNote: 'Figures as given by Global Energy Monitor, for the year shown; they are not live. Capacity is the most the mine may produce in a year.',
  termNote: 'A port terminal where ships load or unload coal. Capacity is the most it can handle in a year, not what it handles today. From the source’s December 2024 release, so some details may have changed.',
  fieldMines: 'Mines',
  fieldOutput: 'Coal mined',
  fieldStates: 'In',
  fieldBiggest: 'Biggest working mines:',
  fieldZoom: 'Zoom in on the map to see each mine.',
  fieldNote: 'Coal mined is the sum of the latest yearly figure for each working mine the source lists (years may differ a little); it is not live. Mines are grouped by the coalfield the source names; a few without one join the nearest coalfield.',
  loadError: 'Coal data could not be loaded.',
  // state page panel
  sdOfficial: 'coal mined in {y} (official)',
  sdOfficialLine: '{p} of India’s {india} Mt{growth}{coking}.',
  sdUp: '; up {g} on {py}',
  sdDown: '; down {g} on {py}',
  sdCoking: '; {c} Mt of it coking coal (used for steel)',
  sdLignite: 'Lignite (brown coal) mined in {y}: {mt} Mt, {p} of India’s {india} Mt.',
  sdGem: 'Mines tracked by Global Energy Monitor: {mt} Mt a year, adding up each working mine’s latest figure.',
  sdGemWhy: 'The official figure counts every mine for one year; the tracker adds each mine’s latest reported year (or its capacity where output is not given), so the two differ.',
  sdMined: 'coal mined a year in this state',
  sdShare: '{p} of the coal mined in India, in these figures.',
  sdNoneWorking: 'No working coal mine listed here; the source lists mines being built or planned, or coal terminals.',
  sdBiggest: 'Biggest working mines',
  sdFields: 'Coalfields',
  sdTerms: 'Coal import terminals',
  sdTermsLine: '{n} ({cap} million tonnes a year working{more})',
  sdTrend: '{what} mined each year (official)',
  sdTrendCoal: 'Coal',
  sdTrendLig: 'Lignite',
  sdSince: 'Since {y0}: {chg}.',
  importsFrom: 'India imported {total} Mt of coal in {y} ({chg} on a year before), mainly from {list} (official, Coal Directory of India).',
  sdFrom: 'India’s imported coal comes mainly from {list}.',
  sdRoyalty: 'Paid for this state’s coal in {y}: ₹{roy} crore in royalty to the state, and ₹{dmf} crore to District Mineral Foundations, which spend it in mining areas (official).',
  sdStock: 'Coal waiting at the mines (pit-head stock) at the end of {y}: {now} Mt, {chg} {prev} Mt a year before (official).',
  sdImports: 'Coal imports through the state’s ports, among India’s ten biggest ({y}, official)',
  sdNote: 'Mines, coalfields and terminals as tracked by Global Energy Monitor, with their latest yearly figures; not live. Only mines and terminals of about 1 million tonnes a year or more are tracked.',
} as const satisfies Record<string, string>;
type Key = keyof typeof S;
const STAGE_KEY: Record<CoalStage, Key> = { operating: 'stOperating', construction: 'stConstruction', proposed: 'stProposed' };
const STAGES: CoalStage[] = ['operating', 'construction', 'proposed'];
const nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** A mine's stage: GEM's "proposed" with detail "Construction" or "Test Operation" is being built. */
export const mineStage = (m: CoalMine): CoalStage =>
  m.status === 'operating' ? 'operating' : /^(construction|test operation)$/i.test(m.detail ?? '') ? 'construction' : 'proposed';
/** Coal mined a year (else capacity), for the marker size. */
const sizeOf = (m: CoalMine) => m.production ?? m.capacity ?? 0;
/** What a working mine adds to a total: coal mined, else capacity. */
const minedOf = (m: CoalMine) => (m.status === 'operating' ? (m.production ?? m.capacity ?? 0) : 0);
/** Coal India Ltd and its subsidiaries (South Eastern Coalfields, Mahanadi Coalfields and so on). */
export const isCil = (m: CoalMine) => /coal india/i.test(m.parent ?? '') || /coal india/i.test(m.owner ?? '');
/** Hexagon radius in screen pixels: three sizes by coal mined a year. */
const mineR = (m: CoalMine) => (sizeOf(m) >= 20 ? 7.5 : sizeOf(m) >= 5 ? 6 : 4.8);
/** Coalfield badge radius, by coal mined a year in the coalfield. */
const fieldR = (mt: number) => (mt >= 80 ? 9.5 : mt >= 20 ? 8.2 : 7);
/** Terminal square: half its side, in screen pixels. */
const TERM_H = 5.5;

/** A coalfield is one badge while its mines lie within this many screen pixels of its centre; beyond, each mine is drawn. */
const FIELD_SPLIT_PX = 30;
/** Names: big mines (10+ Mt a year) and working terminals from these zooms; the rest later. */
const NAME_AT_BIG = 2.2;
const NAME_AT = 4;
const NAME_PX = 10;

/** Which stages, kinds, mine types and owners are shown (switches in the key). Kept while the visitor moves between pages. */
export const coalShow: Record<CoalStage, boolean> = { operating: true, construction: true, proposed: true };
export const coalShowKind = { mines: true, terminals: true };
export const coalShowType = { surface: true, underground: true };
export const coalShowOwner = { cil: true, other: true };

/** Whether the key's switches let this mine show. A mine that is both open-cast and underground shows while either is on. */
function mineAllowed(m: CoalMine): boolean {
  if (!coalShowKind.mines || !coalShow[mineStage(m)]) return false;
  const typeOk = m.type === 'surface' ? coalShowType.surface : m.type === 'underground' ? coalShowType.underground : coalShowType.surface || coalShowType.underground;
  return typeOk && (isCil(m) ? coalShowOwner.cil : coalShowOwner.other);
}

const hexPath = (r: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${i ? 'L' : 'M'}${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
  }).join('') + 'Z';

/** A mine: a dark hexagon with a lump of coal (a smaller hexagon) inside. */
function mineGlyph(r: number): string {
  return `<circle class="cl-hit" r="${r + 3}"/><path class="cl-m__hex" d="${hexPath(r)}"/><path class="cl-m__lump" d="${hexPath(r * 0.42)}"/>`;
}
/** A coalfield: two stacked hexagons, the number of mines on the front one. */
function fieldGlyph(r: number, n: string): string {
  const o = r * 0.38;
  return `<circle class="cl-hit" r="${r + 4}"/><path class="cl-f__back" transform="translate(${o.toFixed(1)} ${(-o).toFixed(1)})" d="${hexPath(r)}"/><path class="cl-f__hex" d="${hexPath(r)}"/><text class="cl-f__n" dy="0.36em">${n}</text>`;
}
/** A terminal: a dark rounded square with a heap of coal on a quay line. */
function termGlyph(): string {
  const h = TERM_H;
  return `<circle class="cl-hit" r="${h + 4}"/><rect class="cl-t__box" x="${-h}" y="${-h}" width="${2 * h}" height="${2 * h}" rx="1.6"/>
    <path class="cl-t__heap" d="M-3.4 1.6L0-2.4L3.4 1.6Z"/><path class="cl-t__quay" d="M-3.6 3.2H3.6"/>`;
}

const link = (url: string, text: string, attrs = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${attrs}>${esc(text)} ↗</a>`;
function credit(s: GemSource): string {
  return `${link(s.url, `${s.name}, ${s.dataset} (${s.release})`)} <a href="${esc(safeUrl(s.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(s.licence)}</a>`;
}
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');
const kmBetween = (la1: number, lo1: number, la2: number, lo2: number) => {
  const r = Math.PI / 180;
  return 6371 * Math.hypot((lo2 - lo1) * r * Math.cos(((la1 + la2) / 2) * r), (la2 - la1) * r);
};

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(s: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return s.length * 6;
  measureCtx.font = `600 ${NAME_PX}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(s).width);
}
/** "Gevra Coal Mine" → "Gevra"; "Mundra Port Coal Terminal" → "Mundra". */
const mineShort = (n: string) => n.replace(/\s+(Coal|Lignite)\s+(Mine|Project|Block)s?$/i, '').replace(/\s+(Mine|Project)$/i, '');
const termShort = (n: string) => n.replace(/\s+(Port\s+)?(Coal\s+|Dry Bulk\s+)?Terminal$/i, '').replace(/^Port of /i, '');

/** Key, note and source under the map (shown while the layer is on). */
export function coalShell(_lang: Lang): string {
  const hint = esc(S.switchHint);
  const sw = (attr: string, on: boolean, icon: string, label: Key) =>
    `<li><button type="button" class="cl-sw" ${attr} aria-pressed="${on}" title="${hint}"><svg viewBox="-8 -8 16 16" aria-hidden="true">${icon}</svg>${esc(S[label])}</button></li>`;
  const mineIco = (cls = 'cl-m--operating') => `<g class="cl-m ${cls}">${mineGlyph(5.5)}</g>`;
  const size = [4.8, 6, 7.5].map((r) => `<g class="cl-m cl-m--operating" transform="translate(${r === 4.8 ? -10 : r === 6 ? 2 : 16} 0)">${mineGlyph(r)}</g>`).join('');
  return `
      <div class="livemap__cl" hidden>
        <span class="livemap__clhead">${esc(S.layer)}:</span>
        <form class="pp-find cl-find" role="search">
          <label class="visually-hidden" for="cl-find-in">${esc(S.find)}</label>
          <input id="cl-find-in" type="search" list="cl-find-list" autocomplete="off" placeholder="${esc(S.find)}" enterkeyhint="search">
          <datalist id="cl-find-list"></datalist>
          <button type="submit">${esc(S.findGo)}</button>
          <span class="pp-find__msg" role="status"></span>
        </form>
        <ul>${sw('data-clk="mines"', coalShowKind.mines, mineIco(), 'mines')}${sw('data-clk="terminals"', coalShowKind.terminals, `<g class="cl-t cl-t--operating">${termGlyph()}</g>`, 'terminals')}</ul>
        <ul>${STAGES.map((s) => sw(`data-cls="${s}"`, coalShow[s], mineIco(`cl-m--${s}`), STAGE_KEY[s])).join('')}</ul>
        <ul>${sw('data-clt="surface"', coalShowType.surface, mineIco(), 'surfaceSw')}${sw('data-clt="underground"', coalShowType.underground, mineIco(), 'undergroundSw')}
          ${sw('data-clo="cil"', coalShowOwner.cil, mineIco(), 'cilSw')}${sw('data-clo="other"', coalShowOwner.other, mineIco(), 'otherSw')}</ul>
        <ul class="cl-keys">
          <li class="cl-size"><svg viewBox="-16 -9 42 18" aria-hidden="true">${size}</svg>${esc(S.sizeKey)} <small>(&lt;5 · 5–20 · 20+ Mt)</small></li>
          <li><svg viewBox="-11 -12 24 22" aria-hidden="true"><g class="cl-f">${fieldGlyph(8.2, '12')}</g></svg>${esc(S.fieldKey)}</li>
          <li><svg viewBox="-8 -8 16 16" aria-hidden="true">${mineIco('cl-m--operating cl-m--approx')}</svg>${esc(S.approxKey)}</li>
          <li><svg viewBox="-2 -8 26 16" aria-hidden="true"><path class="cl-link" d="M0 0H17"/><circle class="cl-plant" cx="20" cy="0" r="3.4"/></svg>${esc(S.linkKey)}</li>
        </ul>
        <p class="livemap__clmore" hidden></p>
        <p class="livemap__clnote">${esc(S.note)}</p>
        <p class="livemap__clsrc"></p>
      </div>`;
}

export function createCoalLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the layer is drawn or a switch changes, so the map places it. */
  redraw: () => void;
  /** "Find": centre the map on (x, y) at zoom k, and open a card (same as the power plants finder). */
  focus?: (x: number, y: number, k: number) => void;
  openPop?: (html: string, el: Element | null) => void;
}) {
  const { section, svgEl, project, lang } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-coal')!;
  const keyEl = section.querySelector<HTMLElement>('.livemap__cl')!;
  const moreEl = keyEl.querySelector<HTMLElement>('.livemap__clmore')!;

  let data: CoalData | null = null;
  let methane: MethaneData | null = null;
  let requested = false;
  type Mark = {
    kind: 'mine' | 'term' | 'field';
    i: number;
    stage: CoalStage;
    x: number;
    y: number;
    /** Half the marker's size in screen pixels. */
    r: number;
    el: SVGGElement;
    body: SVGGElement;
    leader: SVGPathElement | null;
    name: SVGTextElement;
    /** "+12": how many more mines close by are hidden (mines only). */
    cnt: SVGTextElement | null;
    more: number;
    w: number;
    big: boolean;
    sx: number;
    sy: number;
    dx: number;
    dy: number;
    side?: Side;
    shown: boolean;
    /** Mines: the dashed line and ring to the power plant it supplies (shown while the mine's card is open). */
    plantLine?: SVGPathElement | null;
    plantRing?: SVGCircleElement | null;
    px?: number;
    py?: number;
  };
  let marks: Mark[] = [];
  /** Coalfield badges, with their mines' indexes. */
  let fieldMarks: (Mark & { members: number[] })[] = [];
  /** The mine or terminal the finder went to: always drawn (it does not give way), so the card points at it. */
  let forced: Mark | null = null;

  keyEl.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.cl-sw');
    if (!b) return;
    const flip = <T extends Record<string, boolean>>(obj: T, k: keyof T) => {
      (obj as Record<string, boolean>)[k as string] = !obj[k];
      b.setAttribute('aria-pressed', String(obj[k]));
    };
    if (b.dataset.clk) flip(coalShowKind, b.dataset.clk as keyof typeof coalShowKind);
    else if (b.dataset.cls) flip(coalShow, b.dataset.cls as CoalStage);
    else if (b.dataset.clt) flip(coalShowType, b.dataset.clt as keyof typeof coalShowType);
    else if (b.dataset.clo) flip(coalShowOwner, b.dataset.clo as keyof typeof coalShowOwner);
    o.redraw();
  });

  // ---- "Find a mine, terminal or coalfield"
  const findForm = keyEl.querySelector<HTMLFormElement>('.cl-find');
  const findIn = keyEl.querySelector<HTMLInputElement>('#cl-find-in');
  const findMsg = keyEl.querySelector<HTMLElement>('.cl-find .pp-find__msg');
  type FindKey = { key: string; kind: 'mine' | 'term' | 'field'; i: number };
  let findKeys: FindKey[] = [];
  function fillFind(d: CoalData) {
    const count = new Map<string, number>();
    for (const m of d.mines) count.set(m.name, (count.get(m.name) ?? 0) + 1);
    findKeys = [
      ...d.mines.map((m, i): FindKey => ({ key: (count.get(m.name) ?? 0) > 1 && m.state ? `${m.name} (${m.state})` : m.name, kind: 'mine', i })),
      ...d.terminals.map((tm, i): FindKey => ({ key: tm.name, kind: 'term', i })),
      ...(d.fields ?? []).map((f, i): FindKey => ({ key: `${f.name} ${S.fieldSuffix}`, kind: 'field', i })),
    ];
    const list = keyEl.querySelector('#cl-find-list');
    if (list) list.innerHTML = [...findKeys].sort((a, b) => a.key.localeCompare(b.key)).map((k) => `<option value="${esc(k.key)}"></option>`).join('');
  }
  function findOne(q: string): FindKey | null {
    const n = q.trim().toLowerCase();
    if (!n) return null;
    const exact = findKeys.find((k) => k.key.toLowerCase() === n);
    if (exact) return exact;
    // Otherwise the first name holding every word typed: coalfields, then terminals, then mines biggest first.
    const words = n.split(/\s+/);
    const has = (k: FindKey) => words.every((w) => k.key.toLowerCase().includes(w));
    return findKeys.find((k) => k.kind === 'field' && has(k)) ?? findKeys.find((k) => k.kind === 'term' && has(k)) ?? findKeys.find((k) => k.kind === 'mine' && has(k)) ?? null;
  }
  const FIND_ZOOM = 6;
  const FIELD_ZOOM = 3.2;
  /** Switches the key's switches on as needed so the marker can show. */
  function allowMine(m: CoalMine) {
    const on = (obj: Record<string, boolean>, k: string, sel: string) => {
      if (!obj[k]) { obj[k] = true; keyEl.querySelector(sel)?.setAttribute('aria-pressed', 'true'); }
    };
    on(coalShowKind, 'mines', '[data-clk="mines"]');
    on(coalShow, mineStage(m), `[data-cls="${mineStage(m)}"]`);
    if (m.type === 'surface' || m.type === 'both') on(coalShowType, 'surface', '[data-clt="surface"]');
    if (m.type === 'underground' || (m.type === 'both' && !coalShowType.surface)) on(coalShowType, 'underground', '[data-clt="underground"]');
    if (!m.type && !coalShowType.surface && !coalShowType.underground) on(coalShowType, 'surface', '[data-clt="surface"]');
    on(coalShowOwner, isCil(m) ? 'cil' : 'other', `[data-clo="${isCil(m) ? 'cil' : 'other'}"]`);
  }
  function goTo(k: { kind: FindKey['kind']; i: number }) {
    if (!data || !o.focus || !o.openPop) return;
    const d = data;
    if (k.kind === 'field') {
      const fm = fieldMarks[k.i];
      if (!fm) return;
      forced = null;
      o.focus(fm.x, fm.y, FIELD_ZOOM);
      o.redraw();
      o.openPop(fieldCard(fm, d), fm.el);
      return;
    }
    const mk = marks.find((x) => x.kind === k.kind && x.i === k.i);
    if (!mk) return;
    if (k.kind === 'mine') allowMine(d.mines[k.i]);
    else {
      const tm = d.terminals[k.i];
      if (!coalShowKind.terminals) { coalShowKind.terminals = true; keyEl.querySelector('[data-clk="terminals"]')?.setAttribute('aria-pressed', 'true'); }
      if (!coalShow[tm.status]) { coalShow[tm.status] = true; keyEl.querySelector(`[data-cls="${tm.status}"]`)?.setAttribute('aria-pressed', 'true'); }
    }
    forced = mk;
    o.focus(mk.x, mk.y, FIND_ZOOM);
    o.redraw();
    o.openPop(k.kind === 'mine' ? mineCard(d.mines[k.i], d) : termCard(d.terminals[k.i], d), mk.el);
  }
  findForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!findIn || !findMsg) return;
    const k = findOne(findIn.value);
    findMsg.textContent = k ? '' : S.findNone;
    if (k) goTo(k);
  });
  // Picking a name from the list fills the box exactly: go there at once.
  findIn?.addEventListener('input', () => {
    if (findMsg) findMsg.textContent = '';
    const v = findIn.value.trim().toLowerCase();
    const k = v && findKeys.find((x) => x.key.toLowerCase() === v);
    if (k) goTo(k);
  });
  // "Show all mines" in a coalfield card: each name goes to its mine.
  section.querySelector('.livemap__pop')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-clgo]');
    if (!b || !layerOn.coal) return;
    e.preventDefault();
    goTo({ kind: 'mine', i: Number(b.dataset.clgo) });
  });

  function draw(d: CoalData) {
    const termSvg = d.terminals
      .map((tm, i) => `<g class="cl-t cl-t--${tm.status}" data-ct="${i}" display="none" tabindex="0" role="button"
          aria-label="${esc(`${tm.name} (${S.terminal}, ${S[STAGE_KEY[tm.status]]})`)}"><path class="cl-lead" d=""/><g class="cl-body">${termGlyph()}</g><text class="cl-name" display="none" dy="0.35em">${esc(termShort(tm.name))}</text></g>`)
      .join('');
    // Small mines first in the DOM, so big ones are drawn (and tapped) on top.
    const mineOrder = d.mines.map((_, i) => i).reverse();
    const mineSvg = mineOrder
      .map((i) => {
        const m = d.mines[i];
        const st = mineStage(m);
        const plant = m.plant ? `<path class="cl-link" d=""/><circle class="cl-plant" r="4"/>` : '';
        return `<g class="cl-m cl-m--${st}${m.accuracy === 'approximate' ? ' cl-m--approx' : ''}" data-cm="${i}" display="none" tabindex="0" role="button"
          aria-label="${esc(`${m.name} (${S.mine}, ${S[STAGE_KEY[st]]})`)}">${plant}<g class="cl-body">${mineGlyph(mineR(m))}</g><text class="cl-cnt" display="none"></text><text class="cl-name" display="none" dy="0.35em">${esc(mineShort(m.name))}</text></g>`;
      })
      .join('');
    const fields = d.fields ?? [];
    const fieldSvg = fields
      .map((f, i) => `<g class="cl-f" data-cf="${i}" display="none" tabindex="0" role="button" aria-label="${esc(`${f.name} (${S.field})`)}"><g class="cl-body"></g><text class="cl-name" display="none" dy="0.35em">${esc(f.name)}</text></g>`)
      .join('');
    group.innerHTML = `<g class="cl-fields">${fieldSvg}</g><g class="cl-mines">${mineSvg}</g><g class="cl-terms">${termSvg}</g>`;
    const mk = (kind: Mark['kind'], i: number, el: SVGGElement, lat: number, lon: number, r: number, stage: CoalStage, label: string, big: boolean): Mark => {
      const [x, y] = project(lon, lat);
      return {
        kind, i, stage, x, y, r, el, big,
        body: el.querySelector<SVGGElement>('.cl-body')!,
        leader: el.querySelector<SVGPathElement>('.cl-lead'),
        name: el.querySelector<SVGTextElement>('.cl-name')!,
        cnt: el.querySelector<SVGTextElement>('.cl-cnt'),
        plantLine: el.querySelector<SVGPathElement>('.cl-link'),
        plantRing: el.querySelector<SVGCircleElement>('.cl-plant'),
        more: 0,
        w: textWidth(label), sx: 0, sy: 0, dx: 0, dy: 0, shown: false,
      };
    };
    // Placing order: terminals first (few, at ports), then mines from the biggest.
    marks = [
      ...d.terminals.map((tm, i) =>
        mk('term', i, group.querySelector<SVGGElement>(`[data-ct="${i}"]`)!, tm.lat, tm.lon, TERM_H, tm.status, termShort(tm.name), tm.status === 'operating')),
      ...d.mines.map((m, i) => {
        const mark = mk('mine', i, group.querySelector<SVGGElement>(`[data-cm="${i}"]`)!, m.lat, m.lon, mineR(m), mineStage(m), mineShort(m.name), sizeOf(m) >= 10);
        if (m.plant) [mark.px, mark.py] = project(m.plant.lon, m.plant.lat);
        return mark;
      }),
    ];
    fieldMarks = fields.map((f, i) => ({
      ...mk('field', i, group.querySelector<SVGGElement>(`[data-cf="${i}"]`)!, f.lat, f.lon, 8, 'operating', f.name, true),
      members: d.mines.map((m, j) => (m.f === i ? j : -1)).filter((j) => j >= 0),
    }));
    keyEl.querySelector('.livemap__clsrc')!.innerHTML =
      `${esc(fill(S.asOf, { m: d.source.release, t: d.terminalSource.release }))}<br>${esc(S.layer)}: ${credit(d.source)} · ${credit(d.terminalSource)} · ${d.mines.length} ${esc(S.minesCount)} · ${d.terminals.length} ${esc(S.terminalsCount)}`;
    const imp = d.official?.imports;
    if (imp?.countries) {
      const chg = imp.prev ? `${imp.total < imp.prev ? 'down' : 'up'} ${Math.abs(((imp.total - imp.prev) / imp.prev) * 100).toFixed(1)}%` : '';
      keyEl.querySelector('.livemap__clsrc')!.insertAdjacentHTML('afterbegin', `${esc(fill(S.importsFrom, { total: nf.format(Math.round(imp.total * 10) / 10), y: d.official!.year, chg, list: countryList(imp.countries, 5) }))}<br>`);
    }
    forced = null;
    if (o.focus && o.openPop) fillFind(d);
    else findForm?.setAttribute('hidden', '');
    o.redraw();
  }

  function ensure() {
    if (!layerOn.coal || requested) return;
    requested = true;
    loadCoal()
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw(d);
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        keyEl.querySelector('.livemap__clsrc')!.textContent = S.loadError;
      });
    // Methane plumes near coal mines (methane plumes layer's file), for the mine card. Not needed for the map.
    fetch('./data/methane.json')
      .then((r) => (r.ok ? (r.json() as Promise<MethaneData>) : null))
      .then((m) => { methane = m; })
      .catch(() => {});
  }

  function sync() {
    keyEl.hidden = !layerOn.coal;
    ensure();
  }

  /**
   * Screen boxes of markers that are not in the shared grids (earthquake circles, internet icons, oil & gas signs),
   * and the tap circles of port markers: the port's own box in dotBoxes is only its ring, but a coal sign inside
   * its bigger tap circle would crowd the port and catch taps meant for it. Also the pulse ring around each story dot
   * (the dot's box covers only its core).
   */
  function otherMarkers(): Box[] {
    const rect = svgEl.getBoundingClientRect();
    const out: Box[] = [];
    svgEl.querySelectorAll('.layer-earthquakes .eq__c, .net-ic, .layer-oilgas .og, .layer-ports .pt__hit, .dots .dot__ring').forEach((el) => {
      if (el.closest('[display="none"]')) return;
      const r = el.getBoundingClientRect();
      if (r.width || r.height) out.push([r.left - rect.left, r.top - rect.top, r.right - rect.left, r.bottom - rect.top]);
    });
    return out;
  }

  /**
   * After every other label and marker (only fire circles come later): each coal marker
   * goes only where nothing else is, then reserves its room (in dotBoxes) so fires keep off it.
   * Names follow, where there is still room.
   */
  function place(p: {
    toScreen: (x: number, y: number) => [number, number];
    scale: string;
    viewW: number;
    viewH: number;
    k: number;
    taken: Boxes;
    dotBoxes: Boxes;
    own: Boxes;
  }) {
    const on = !!layerOn.coal && !!data;
    const others = on ? otherMarkers() : [];
    const hitsOther = (b: Box) => others.some((x) => b[0] < x[2] && b[2] > x[0] && b[1] < x[3] && b[3] > x[1]);
    const clear = (b: Box) => !p.taken.hits(...b) && !p.dotBoxes.hits(...b) && !p.own.hits(...b) && !hitsOther(b);
    // Coal markers may touch each other a little (only their inner half must be clear of other coal markers),
    // but never another layer's label or marker. Their boxes go into dotBoxes after this loop, so fires keep off them.
    const clearOf = (b: Box, inner: Box) => !p.taken.hits(...b) && !p.dotBoxes.hits(...b) && !p.own.hits(...inner) && !hitsOther(b);
    const placed: Box[] = [];
    let hidden = 0;
    const hiddenMines: Mark[] = [];

    const show = (m: Mark, at: [number, number] | null) => {
      m.shown = !!at;
      if (at) {
        [m.dx, m.dy] = at;
        m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
        m.body.setAttribute('transform', m.dx || m.dy ? `translate(${m.dx} ${m.dy})` : '');
        m.leader?.setAttribute('d', m.dx || m.dy ? `M0 0L${m.dx * 0.6} ${m.dy * 0.6}` : '');
        m.el.classList.toggle('is-moved', !!(m.dx || m.dy));
        m.el.removeAttribute('display');
      } else {
        m.dx = 0;
        m.dy = 0;
        m.el.setAttribute('display', 'none');
        m.name.setAttribute('display', 'none');
      }
    };
    /** The finder's marker: drawn at its place whatever is there (it is what the open card is about). */
    let forcedAt: [number, number] | null = null;
    // Once its card is closed (the marker is no longer active), the found marker gives way again like the rest.
    if (forced && !forced.el.classList.contains('is-active')) forced = null;
    if (on && forced) {
      const m = forced;
      [m.sx, m.sy] = p.toScreen(m.x, m.y);
      if (m.sx > -m.r && m.sx < p.viewW + m.r && m.sy > -m.r && m.sy < p.viewH + m.r) {
        const R = m.r + 1;
        const b: Box = [m.sx - R, m.sy - R, m.sx + R, m.sy + R];
        p.own.add(...b);
        placed.push(b);
        forcedAt = [0, 0];
      }
    }
    /** Tries the marker's place (and, for terminals, a few places beside it); reserves its room if one is clear. */
    const tryPlace = (m: Mark): [number, number] | null => {
      [m.sx, m.sy] = p.toScreen(m.x, m.y);
      if (!(m.sx > -m.r && m.sx < p.viewW + m.r && m.sy > -m.r && m.sy < p.viewH + m.r)) return null;
      const R = m.r + 1;
      // A terminal may move a little to one side (up, right, down, left) when its place is taken,
      // then a little further (clear of a port's tap circle).
      const d = 2 * R + 3;
      const d2 = R + 15;
      // A coalfield badge stands for an area, so it may sit up to about three badges away from the coalfield's centre (no line).
      const ring = (a: number): [number, number][] =>
        [[0, -a], [a, 0], [0, a], [-a, 0], [a * 0.7, -a * 0.7], [a * 0.7, a * 0.7], [-a * 0.7, a * 0.7], [-a * 0.7, -a * 0.7]];
      const tries: [number, number][] = m.kind === 'term'
        ? [[0, 0], [0, -d], [d, 0], [0, d], [-d, 0], [0, -d2], [d2, 0], [0, d2], [-d2, 0]]
        : m.kind === 'field'
          ? [[0, 0], ...ring(R + 2), ...ring(2 * R + 4), ...ring(3 * R + 6)]
          : [[0, 0]];
      const q = R * 0.5;
      const at = tries.find(([dx, dy]) =>
        clearOf([m.sx + dx - R, m.sy + dy - R, m.sx + dx + R, m.sy + dy + R], [m.sx + dx - q, m.sy + dy - q, m.sx + dx + q, m.sy + dy + q]));
      if (!at) return null;
      const b: Box = [m.sx + at[0] - R, m.sy + at[1] - R, m.sx + at[0] + R, m.sy + at[1] + R];
      p.own.add(...b);
      placed.push(b);
      return at;
    };

    // 1. Coalfield badges, biggest coalfield first: only coalfields whose mines are still close together on screen.
    const inField = new Set<number>();
    if (on && data) {
      const d = data;
      const nT = d.terminals.length;
      const [ox] = p.toScreen(0, 0);
      const [ux] = p.toScreen(1, 0);
      const pxPerUnit = Math.abs(ux - ox) || 1;
      const withMt = fieldMarks
        .map((fm) => {
          const shownMembers = fm.members.filter((j) => mineAllowed(d.mines[j]));
          const spread = Math.max(0, ...fm.members.map((j) => Math.hypot(marks[nT + j].x - fm.x, marks[nT + j].y - fm.y))) * pxPerUnit;
          return { fm, shownMembers, spread, mt: shownMembers.reduce((s, j) => s + minedOf(d.mines[j]), 0) };
        })
        .sort((a, b) => b.mt - a.mt || b.shownMembers.length - a.shownMembers.length);
      for (const { fm, shownMembers, spread, mt } of withMt) {
        if (spread > FIELD_SPLIT_PX) {
          show(fm, null);
          continue;
        }
        for (const j of fm.members) if (!(forced?.kind === 'mine' && forced.i === j)) inField.add(j);
        let at: [number, number] | null = null;
        if (shownMembers.length) {
          fm.r = fieldR(mt);
          const fname = d.fields![fm.i].name;
          const label = mt >= 1 ? `${fname} · ${nf0.format(mt)} Mt` : fname;
          fm.name.textContent = label;
          fm.w = textWidth(label);
          fm.body.innerHTML = fieldGlyph(fm.r, String(shownMembers.length));
          at = tryPlace(fm);
          if (!at && fm.sx > 0 && fm.sx < p.viewW && fm.sy > 0 && fm.sy < p.viewH) hidden += shownMembers.length;
        }
        show(fm, at);
      }
    } else {
      for (const fm of fieldMarks) show(fm, null);
    }

    // 2. Terminals, then mines (mines in a badged coalfield wait for more zoom).
    for (const m of marks) {
      m.more = 0;
      let at: [number, number] | null = null;
      const allowed = on && (m.kind === 'mine' ? mineAllowed(data!.mines[m.i]) && !inField.has(m.i) : coalShowKind.terminals && coalShow[m.stage]);
      if (allowed && m === forced) {
        at = forcedAt;
        [m.sx, m.sy] = p.toScreen(m.x, m.y);
      } else if (allowed) {
        at = tryPlace(m);
        if (!at && m.sx > -m.r && m.sx < p.viewW + m.r && m.sy > -m.r && m.sy < p.viewH + m.r) {
          hidden++;
          if (m.kind === 'mine') hiddenMines.push(m);
        }
      }
      show(m, at);
      // The line to the power plant the mine supplies (CSS shows it only while the mine's card is open).
      if (at && m.plantLine && m.px != null && m.py != null) {
        const [qx, qy] = p.toScreen(m.px, m.py);
        const ex = qx - m.sx;
        const ey = qy - m.sy;
        m.plantLine.setAttribute('d', `M0 0L${ex.toFixed(1)} ${ey.toFixed(1)}`);
        m.plantRing?.setAttribute('cx', ex.toFixed(1));
        m.plantRing?.setAttribute('cy', ey.toFixed(1));
      }
    }
    for (const b of placed) p.dotBoxes.add(...b);
    moreEl.hidden = !on || !hidden;
    if (on && hidden) moreEl.textContent = `${nf.format(hidden)} ${S.zoomMore}`;

    // Each hidden mine counts towards the nearest shown mine (within 40 px): "+12" by its hexagon.
    const shownMines = marks.filter((m) => m.shown && m.kind === 'mine');
    for (const hm of hiddenMines) {
      let best: Mark | undefined;
      let bestD = 40 * 40;
      for (const sm of shownMines) {
        const dd = (sm.sx - hm.sx) ** 2 + (sm.sy - hm.sy) ** 2;
        if (dd < bestD) { bestD = dd; best = sm; }
      }
      if (best) best.more++;
    }
    for (const m of marks) {
      if (!m.cnt) continue;
      let ok = m.shown && m.more > 0;
      if (ok) {
        const label = `+${nf.format(m.more)}`;
        const w = label.length * 5.6 + 2;
        // Just above the hexagon's top-right corner, clear of its own room.
        const b: Box = [m.sx + m.r * 0.3, m.sy - m.r - 11.5, m.sx + m.r * 0.3 + w, m.sy - m.r - 1.5];
        ok = clear(b);
        if (ok) {
          p.taken.add(...b);
          m.cnt.textContent = label;
          m.cnt.setAttribute('x', (m.r * 0.3 + 1).toFixed(1));
          m.cnt.setAttribute('y', (-m.r - 3.5).toFixed(1));
        }
      }
      if (ok) m.cnt.removeAttribute('display');
      else m.cnt.setAttribute('display', 'none');
    }

    // Names: coalfields, terminals and big mines first, only where nothing else is.
    const h = NAME_PX + 4;
    for (const m of [...fieldMarks, ...marks]) {
      if (!m.shown) continue;
      const R = m.r + 1 + (m.kind === 'field' ? m.r * 0.38 : 0);
      const cx = m.sx + m.dx;
      const cy = m.sy + m.dy;
      const nameBox = (sd: Side): Box => {
        switch (sd) {
          case 'r': return [cx + R, cy - h / 2, cx + R + 3 + m.w, cy + h / 2];
          case 'l': return [cx - R - 3 - m.w, cy - h / 2, cx - R, cy + h / 2];
          case 't': return [cx - m.w / 2 - 2, cy - R - h, cx + m.w / 2 + 2, cy - R];
          case 'b': return [cx - m.w / 2 - 2, cy + R, cx + m.w / 2 + 2, cy + R + h];
        }
      };
      let side: Side | undefined;
      if (m.kind === 'field' || p.k >= (m.big ? NAME_AT_BIG : NAME_AT)) {
        side = (['r', 'l', 't', 'b'] as Side[]).find((sd) => {
          const b = nameBox(sd);
          return b[0] >= 0 && b[2] <= p.viewW && clear(b);
        });
        if (side) p.taken.add(...nameBox(side));
      }
      if (!side) {
        m.name.setAttribute('display', 'none');
        continue;
      }
      m.side = side;
      const pos: Record<Side, [number, number, string]> = {
        r: [R + 2, 0, 'start'], l: [-R - 2, 0, 'end'], t: [0, -R - h / 2, 'middle'], b: [0, R + h / 2, 'middle'],
      };
      const [x, y, anchor] = pos[side];
      m.name.setAttribute('x', String(x + m.dx));
      m.name.setAttribute('y', String(y + m.dy));
      m.name.setAttribute('text-anchor', anchor);
      m.name.removeAttribute('display');
    }
  }

  const mineOf = (target: Element): CoalMine | null => {
    const el = target.closest('.cl-m[data-cm]');
    return el && data ? (data.mines[Number(el.getAttribute('data-cm'))] ?? null) : null;
  };
  const termOf = (target: Element): CoalTerminal | null => {
    const el = target.closest('.cl-t[data-ct]');
    return el && data ? (data.terminals[Number(el.getAttribute('data-ct'))] ?? null) : null;
  };
  const fieldOf = (target: Element) => {
    const el = target.closest('.cl-f[data-cf]');
    return el && data ? (fieldMarks[Number(el.getAttribute('data-cf'))] ?? null) : null;
  };

  const amount = (n: number | undefined, unit: Key) => (n != null ? `${nf.format(n)} ${S[unit]}` : undefined);
  const output = (m: CoalMine) =>
    m.production != null ? `${amount(m.production, 'mtpa')}${m.year ? ` (${S.inYear} ${m.year})` : ''}` : undefined;
  const fieldStats = (fm: { members: number[] }) => {
    const ms = fm.members.map((j) => data!.mines[j]).filter(mineAllowed);
    const by = (s: CoalStage) => ms.filter((m) => mineStage(m) === s).length;
    return { ms, mt: ms.reduce((s, m) => s + minedOf(m), 0), op: by('operating'), con: by('construction'), pro: by('proposed') };
  };
  const stageCounts = (op: number, con: number, pro: number) =>
    [op ? `${op} ${S.stOperating.toLowerCase()}` : '', con ? `${con} ${S.stConstruction.toLowerCase()}` : '', pro ? `${pro} ${S.stProposed.toLowerCase()}` : ''].filter(Boolean).join(' · ');

  function tip(target: Element): string {
    const m = mineOf(target);
    if (m) {
      const st = mineStage(m);
      const fig = m.production != null ? `${nf.format(m.production)} Mt${m.year ? ` (${m.year})` : ''}` : m.capacity != null ? `${S.capacity} ${nf.format(m.capacity)} Mt` : '';
      return `<strong>${esc(m.name)}</strong><span>${esc([S.mine, S[STAGE_KEY[st]], fig].filter(Boolean).join(' · '))}</span>`;
    }
    const tm = termOf(target);
    if (tm) return `<strong>${esc(tm.name)}</strong><span>${esc([S.terminal, S[STAGE_KEY[tm.status]], tm.place].filter(Boolean).join(' · '))}</span>`;
    const fm = fieldOf(target);
    if (fm && data?.fields) {
      const s = fieldStats(fm);
      return `<strong>${esc(data.fields[fm.i].name)} ${esc(S.field.toLowerCase())}</strong><span>${esc(`${s.ms.length} ${S.minesCount} · ${nf0.format(s.mt)} Mt`)}</span>`;
    }
    return '';
  }

  const row = (key: Key, value: string | number | undefined, extra = '') =>
    value == null || value === '' ? '' : `<li><span>${esc(S[key])}</span><b>${esc(String(value))}${extra}</b></li>`;
  const top = () => `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips"><span>${esc(S.layer)}</span><span>${esc(S.notLive)}</span></div>`;
  const accLine = (acc: string | undefined, moved: boolean) =>
    `<p class="og-acc${acc === 'approximate' ? ' og-acc--approx' : ''}">${esc(acc === 'approximate' ? S.approx : acc === 'exact' ? S.exact : S.noAcc)}</p>${moved ? `<p class="pop__note">${esc(S.moved)}</p>` : ''}`;
  const end = (wiki: string | undefined, note: Key, s: GemSource) =>
    `${wiki ? `<p>${link(wiki, S.more, ' class="og-wiki"')}</p>` : ''}
      <p class="pop__note">${esc(S[note])}</p>
      <div class="pop__meta">${credit(s)}</div>`;

  /** Coal-sector methane sources the satellites saw within 5 km of the mine (methane plumes layer's data). */
  function methaneNear(m: CoalMine): string {
    if (!methane) return '';
    const near = methane.sources
      .filter((s) => s.sector === 'coal')
      .map((s) => ({ s, km: kmBetween(m.lat, m.lon, s.lat, s.lon) }))
      .filter((x) => x.km < 5)
      .sort((a, b) => a.km - b.km);
    if (!near.length) return '';
    const { s, km } = near[0];
    const latest = s.plumes.map((pl) => pl[0]).sort().pop();
    const date = latest ? new Date(latest).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '';
    const seen = fill(s.n > 1 ? S.methaneMany : S.methaneOne, { n: String(s.n), date });
    const text = fill(S.methaneLine, { km: km < 1 ? '<1' : nf0.format(km), type: (s.type ?? 'coal').toLowerCase(), seen, rate: nf0.format(s.maxRate) });
    return `<li><span>${esc(S.methane)}</span><b>${esc(text)} <small>${link(methane.source.url, 'UNEP IMEO')} <a href="${esc(safeUrl(methane.source.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(methane.source.licence)}</a></small></b></li>`;
  }

  function mineCard(m: CoalMine, d: CoalData): string {
    const st = mineStage(m);
    const project = m.project ? ({ new: 'projectNew', expansion: 'projectExpansion', extension: 'projectExtension' } as Record<string, Key>)[m.project.toLowerCase()] : undefined;
    const stage = st !== 'operating' ? [m.detail, project ? S[project] : m.project].filter(Boolean).join(' · ') : undefined;
    const coal = [m.coal, m.grade].filter(Boolean).join(', ');
    const placeLine = [m.district, m.state].filter(Boolean).join(', ');
    const mk = marks.find((x) => x.kind === 'mine' && d.mines[x.i] === m);
    const pst = m.plant ? (S[STAGE_KEY[(m.plant.status === 'construction' ? 'construction' : m.plant.status === 'operating' ? 'operating' : 'proposed') as CoalStage]]).toLowerCase() : '';
    const plant = !m.plant ? ''
      : m.plant.kind
        ? `<br><small>${esc(fill(m.plant.km <= 250 ? S.millLine : S.millFar, { kind: m.plant.kind === 'cement' ? 'Cement' : 'Steel', st: pst, km: nf0.format(m.plant.km) }))}</small>`
        : `<br><small>${esc(fill(m.plant.km <= 250 ? S.plantLine : S.plantFar, { mw: nf0.format(m.plant.mw ?? 0), st: pst, km: nf0.format(m.plant.km) }))}</small>`;
    const off = d.official;
    const co = m.owner ? off?.companies?.[m.owner] : undefined;
    const company = co && off
      ? `<li><span>${esc(S.company)}</span><b>${esc(fill(S.companyLine, { co: co.short, mt: nf.format(Math.round(co.mt * 10) / 10), y: off.year, p: `${((co.mt / off.india.coal) * 100).toFixed(1)}%` }))} <small>${link(off.source.url, off.source.dataset)}</small></b></li>`
      : '';
    return `${top()}
      <h3>${esc(m.name)}</h3>
      <p class="pop__place"><span class="cl-st cl-st--${st}">${esc(S[STAGE_KEY[st]])}</span> · ${esc(S.mine)}${placeLine ? ` · <span>${esc(placeLine)}</span>` : ''}</p>
      <ul class="pop__og">
        ${row('stage', stage)}
        ${row('aka', m.aka)}
        ${row('owner', m.owner)}
        ${row('parent', m.parent)}
        ${row('output', output(m))}
        ${row('capacity', amount(m.capacity, 'mtpa'))}
        ${row('kind', m.type ? S[m.type] : undefined)}
        ${row('method', m.method)}
        ${row('coalType', coal || undefined)}
        ${row('coalfield', m.coalfield)}
        ${row('opened', m.opened)}
        ${row('workforce', m.workforce != null ? nf.format(m.workforce) : undefined)}
        ${row('reserves', amount(m.reserves, 'mt'))}
        ${row('buyer', m.buyer, plant)}
        ${company}
        ${methaneNear(m)}
      </ul>
      ${accLine(m.accuracy, !!mk && !!(mk.dx || mk.dy))}
      ${end(m.wiki, 'mineNote', d.source)}`;
  }

  function termCard(tm: CoalTerminal, d: CoalData): string {
    const parts = tm.parts.length > 1
      ? `<p class="cl-partshead">${esc(S.parts)}</p><ul class="cl-parts">${tm.parts
        .map((u) => `<li><b>${u.name ? esc(u.name) : esc(u.expansion ? S.partExpansion : S.partMain)}</b> · ${esc(S[STAGE_KEY[u.status]])}${u.cap ? ` · ${esc(amount(u.cap, 'mtpa')!)}` : ''}${u.year ? ` · ${u.year}` : ''}</li>`)
        .join('')}</ul>`
      : '';
    const mk = marks.find((x) => x.kind === 'term' && d.terminals[x.i] === tm);
    const cargo = tm.cargo ? (/^coal$/i.test(tm.cargo) ? S.cargoCoal : S.cargoAll) : undefined;
    const trade = tm.trade ? (/export/i.test(tm.trade) ? S.exports : S.imports) : undefined;
    const off = d.official;
    const ports = off?.imports?.ports.filter((pt) => pt.match.includes(tm.port ?? '') || pt.match.includes(tm.name)) ?? [];
    const imp = off?.imports && ports.length
      ? (() => {
        const sum = ports.reduce((a, pt) => a + pt.mt, 0);
        const r1 = (v: number) => nf.format(Math.round(v * 10) / 10);
        const what = ports.length > 1
          ? `${ports.map((pt) => `${pt.name} ${r1(pt.mt)} Mt`).join(' + ')} = ${r1(sum)} Mt`
          : `Customs point “${ports[0].name}”: ${r1(sum)} Mt`;
        return `<li><span>${esc(S.importsRow)}</span><b>${esc(fill(S.importsLine, { what, y: off.year, p: `${((sum / off.imports!.total) * 100).toFixed(1)}%`, total: r1(off.imports!.total) }))} <small>${link(off.source.url, off.source.dataset)}</small></b></li>`;
      })()
      : '';
    return `${top()}
      <h3>${esc(tm.name)}</h3>
      <p class="pop__place"><span class="cl-st cl-st--${tm.status}">${esc(S[STAGE_KEY[tm.status]])}</span> · ${esc(trade ?? S.terminal)}${tm.place ? ` · <span>${esc([tm.place, tm.state].filter(Boolean).join(', '))}</span>` : ''}</p>
      <ul class="pop__og">
        ${row('port', tm.port)}
        ${row('owner', tm.owner)}
        ${row('cargo', cargo)}
        ${row('capOperating', amount(tm.capOperating, 'mtpa'))}
        ${row('capConstruction', amount(tm.capConstruction, 'mtpa'))}
        ${row('capProposed', amount(tm.capProposed, 'mtpa'))}
        ${row('coalFrom', tm.from)}
        ${imp}
      </ul>
      ${parts}
      ${accLine(tm.accuracy, !!mk && !!(mk.dx || mk.dy))}
      ${end(tm.wiki, 'termNote', d.terminalSource)}`;
  }

  function fieldCard(fm: { i: number; members: number[] }, d: CoalData): string {
    const f = d.fields![fm.i];
    const s = fieldStats(fm);
    const biggest = s.ms.filter((m) => m.status === 'operating').sort((a, b) => minedOf(b) - minedOf(a)).slice(0, 5);
    const states = [...new Set(s.ms.map((m) => m.state).filter(Boolean))].join(', ');
    return `${top()}
      <h3>${esc(f.name)} ${esc(S.field.toLowerCase())}</h3>
      <p class="pop__place">${esc(S.field)}${states ? ` · ${esc(states)}` : ''}</p>
      <ul class="pop__og">
        ${row('fieldMines', `${s.ms.length}: ${stageCounts(s.op, s.con, s.pro)}`)}
        ${row('fieldOutput', s.mt ? amount(Math.round(s.mt * 10) / 10, 'mtpa') : undefined)}
      </ul>
      ${biggest.length ? `<p class="cl-partshead">${esc(S.fieldBiggest)}</p><ul class="cl-parts">${biggest
        .map((m) => `<li><b>${esc(mineShort(m.name))}</b> · ${esc(`${nf.format(minedOf(m))} Mt`)}${m.owner ? ` · ${esc(m.owner)}` : ''}</li>`).join('')}</ul>` : ''}
      ${o.focus && o.openPop && s.ms.length > biggest.length ? `<details class="cl-all"><summary>${esc(fill(S.fieldAll, { n: String(s.ms.length) }))}</summary>
        <p class="pop__note">${esc(S.fieldAllHint)}</p><ul class="cl-parts">${fm.members
          .filter((j) => mineAllowed(d.mines[j]))
          .sort((a, b) => sizeOf(d.mines[b]) - sizeOf(d.mines[a]))
          .map((j) => {
            const m = d.mines[j];
            const fig = m.status === 'operating' ? `${nf.format(minedOf(m))} Mt` : S[STAGE_KEY[mineStage(m)]];
            return `<li><button type="button" class="cl-go" data-clgo="${j}">${esc(mineShort(m.name))}</button> · ${esc(fig)}</li>`;
          }).join('')}</ul></details>` : ''}
      <p class="pop__note"><b>${esc(S.fieldZoom)}</b> ${esc(S.fieldNote)}</p>
      <div class="pop__meta">${credit(d.source)}</div>`;
  }

  /** Tap on a mine, terminal or coalfield: the card, and the element to mark active. */
  function card(target: Element): { html: string; el: Element | null } | null {
    if (!data || !layerOn.coal) return null;
    const m = mineOf(target);
    if (m) return { html: mineCard(m, data), el: target.closest('.cl-m') };
    const tm = termOf(target);
    if (tm) return { html: termCard(tm, data), el: target.closest('.cl-t') };
    const fm = fieldOf(target);
    if (fm) return { html: fieldCard(fm, data), el: target.closest('.cl-f') };
    return null;
  }

  return { sync, place, tip, card };
}

// ---------- State page panel: the state's coal (filled into [data-sd-coal]) ----------

/** "Indonesia 104.7 Mt, Australia 33 Mt, ..." for the first n countries (not "Others"). */
function countryList(c: [string, number][], n: number): string {
  return c.filter(([k]) => k !== 'Others').slice(0, n).map(([k, v]) => `${k} ${nf.format(Math.round(v * 10) / 10)} Mt`).join(', ');
}

/** Ten years of official coal (or lignite) output for a state, as small bars. */
function trendHtml(d: CoalData, code: string): string {
  const off = d.official;
  const coal = off?.history?.[code];
  const lig = off?.ligniteHistory?.[code];
  const series = coal && coal.some((v) => (v ?? 0) >= 0.5) ? coal : lig && lig.some((v) => (v ?? 0) >= 0.5) ? lig : null;
  if (!off || !off.years || !series) return '';
  const what = series === coal ? S.sdTrendCoal : S.sdTrendLig;
  const max = Math.max(...series.map((v) => v ?? 0)) || 1;
  const r1 = (v: number) => nf.format(Math.round(v * 10) / 10);
  const bars = series.map((v, i) => `<i style="height:${(((v ?? 0) / max) * 100).toFixed(1)}%" title="${esc(`${off.years![i]}: ${v == null ? 'none' : `${r1(v)} Mt`}`)}"></i>`).join('');
  const label = series.map((v, i) => `${off.years![i]} ${v == null ? 'none' : `${r1(v)} Mt`}`).join(', ');
  const first = series.findIndex((v) => v != null && v > 0);
  const a = series[first] ?? 0;
  const b = series[series.length - 1] ?? 0;
  const chg = a > 0 ? (b >= a ? `up ${Math.round(((b - a) / a) * 100)}%` : `down ${Math.round(((a - b) / a) * 100)}%`) + ` (${r1(a)} to ${r1(b)} Mt)` : '';
  return `<h3 class="clsd__h">${esc(fill(S.sdTrend, { what }))}</h3>
      <div class="clsd__trend" role="img" aria-label="${esc(label)}">${bars}</div>
      <p class="clsd__years"><span>${esc(off.years[0])}</span><span>${esc(off.years[off.years.length - 1])}</span></p>
      ${chg && first >= 0 ? `<p class="sdash__note">${esc(fill(S.sdSince, { y0: off.years[first], chg }))}</p>` : ''}`;
}

/** The coal panel for one state, or '' when the source lists no mine or terminal there. */
export function coalStatePanelHtml(d: CoalData, code: string): string {
  const mines = d.mines.filter((m) => m.st === code);
  const terms = d.terminals.filter((tm) => tm.st === code);
  const off = d.official;
  const offCoal = off?.coal[code];
  const offLig = off?.lignite[code];
  if (!mines.length && !terms.length && offCoal == null && offLig == null) return '';
  const mined = mines.reduce((s, m) => s + minedOf(m), 0);
  const india = d.mines.reduce((s, m) => s + minedOf(m), 0);
  const by = (s: CoalStage) => mines.filter((m) => mineStage(m) === s).length;
  const pct = (v: number) => (v > 0 && v < 0.1 ? '<0.1%' : `${v < 10 ? v.toFixed(1) : Math.round(v)}%`);
  const biggest = mines.filter((m) => m.status === 'operating').sort((a, b) => minedOf(b) - minedOf(a)).slice(0, 5);
  const max = Math.max(1, ...biggest.map(minedOf));
  const fields = (d.fields ?? []).filter((f) => f.st.includes(code)).map((f) => f.name);
  const capOp = terms.reduce((s, tm) => s + (tm.capOperating ?? 0), 0);
  const notWorking = terms.filter((tm) => tm.status !== 'operating').length;
  const counts = [by('operating') ? `${by('operating')} working` : '', by('construction') ? `${by('construction')} being built` : '', by('proposed') ? `${by('proposed')} planned` : ''].filter(Boolean).join(' · ');
  return `
    <header class="panel__head"><h2 id="sd-coal">${esc(S.layer)}</h2>
      <span class="wpanel__count">${mines.length ? `${mines.length} ${esc(mines.length === 1 ? S.mineOne : S.minesCount)}` : terms.length ? `${terms.length} ${esc(terms.length === 1 ? S.terminalOne : S.terminalsCount)}` : ''}</span></header>
    <div class="panel__body clsd">
      ${off && offCoal != null ? (() => {
        const prev = off.coalPrev[code];
        const g = prev ? ((offCoal - prev) / prev) * 100 : 0;
        const growth = prev && Math.abs(g) >= 0.05 ? fill(g > 0 ? S.sdUp : S.sdDown, { g: `${Math.abs(g).toFixed(1)}%`, py: off.prevYear }) : '';
        const coking = off.coking[code] && off.coking[code] >= 0.5 ? fill(S.sdCoking, { c: nf.format(Math.round(off.coking[code] * 10) / 10) }) : '';
        const big = offCoal >= 1 ? nf.format(Math.round(offCoal * 10) / 10) : nf.format(offCoal);
        return `<p class="clsd__hero"><b>${esc(big)} Mt</b> <span>${esc(fill(S.sdOfficial, { y: off.year }))}</span></p>
      <p class="sdash__note">${esc(fill(S.sdOfficialLine, { p: pct((offCoal / off.india.coal) * 100), india: nf.format(Math.round(off.india.coal * 10) / 10), growth, coking }))}</p>`;
      })() : ''}
      ${off && offLig != null ? `<p class="clsd__line">${esc(fill(S.sdLignite, { y: off.year, mt: nf.format(offLig), p: pct((offLig / off.india.lignite) * 100), india: nf.format(Math.round(off.india.lignite * 10) / 10) }))}</p>` : ''}
      ${off && (offCoal != null || offLig != null)
        ? mined >= 0.5 ? `<p class="sdash__note">${esc(fill(S.sdGem, { mt: nf0.format(mined) }))} ${esc(S.sdGemWhy)}</p>` : ''
        : mined ? `<p class="clsd__hero"><b>${esc(nf0.format(mined))} Mt</b> <span>${esc(S.sdMined)}</span></p>
      <p class="sdash__note">${esc(fill(S.sdShare, { p: pct((mined / india) * 100) }))}</p>` : mines.length ? `<p class="sdash__note">${esc(S.sdNoneWorking)}</p>` : ''}
      ${trendHtml(d, code)}
      ${counts ? `<p class="clsd__counts">${esc(S.mines)}: ${esc(counts)}</p>` : ''}
      ${biggest.length ? `<h3 class="clsd__h">${esc(S.sdBiggest)}</h3><ul class="clsd__rows">${biggest
        .map((m) => `<li class="clsd__row"><span class="clsd__name">${esc(mineShort(m.name))}</span><b class="clsd__mt">${esc(nf.format(minedOf(m)))} Mt</b>
          <span class="clsd__bar"><i style="width:${((minedOf(m) / max) * 100).toFixed(1)}%"></i></span>
          ${m.owner ? `<small class="clsd__extra">${esc(m.owner)}${m.coalfield ? ` · ${esc(m.coalfield)}` : ''}</small>` : ''}</li>`).join('')}</ul>` : ''}
      ${fields.length ? `<p class="clsd__line"><span>${esc(S.sdFields)}:</span> ${esc(fields.join(', '))}</p>` : ''}
      ${(() => {
        const ports = off?.imports?.ports.filter((pt) => pt.st === code) ?? [];
        const from = off?.imports?.countries ? ` ${fill(S.sdFrom, { list: countryList(off.imports.countries, 4) })}` : '';
        return off && ports.length ? `<p class="clsd__line"><span>${esc(fill(S.sdImports, { y: off.year }))}:</span> ${esc(ports.map((pt) => `${pt.name} ${nf.format(Math.round(pt.mt * 10) / 10)} Mt`).join(', '))}.${esc(from)}</p>` : '';
      })()}
      ${(() => {
        const r = off?.royalty?.[code];
        if (!off || !Array.isArray(r) || r[0] < 1) return '';
        // The table books payments where companies report them: West Bengal shows ₹60 crore for 36 Mt (about ₹17 a tonne,
        // other states ₹137 or more), so a state whose royalty is under ₹50 a tonne mined is left out rather than shown misleadingly.
        const mt = off.coal[code] ?? 0;
        if (mt > 0 && (r[0] * 1e7) / (mt * 1e6) < 50) return '';
        return `<p class="clsd__line">${esc(fill(S.sdRoyalty, { y: off.year, roy: nf0.format(r[0]), dmf: nf0.format(r[1]) }))}</p>`;
      })()}
      ${(() => {
        const k = off?.stock?.[code];
        if (!off || !k || k[1] < 0.5) return '';
        const [prev, now] = k;
        const r1 = (v: number) => nf.format(Math.round(v * 10) / 10);
        return `<p class="clsd__line">${esc(fill(S.sdStock, { y: off.year, now: r1(now), chg: now >= prev ? 'up from' : 'down from', prev: r1(prev) }))}</p>`;
      })()}
      ${terms.length ? `<p class="clsd__line"><span>${esc(S.sdTerms)}:</span> ${esc(fill(S.sdTermsLine, { n: String(terms.length), cap: nf0.format(capOp), more: notWorking ? `; ${notWorking} being built or planned` : '' }))}</p>` : ''}
      <p class="sdash__note">${esc(S.sdNote)}</p>
      <p class="sdash__src">${[
        off && (offCoal != null || offLig != null || off.imports?.ports.some((pt) => pt.st === code)) ? `Official figures: ${link(off.source.url, `${off.source.name}, ${off.source.dataset}`)}` : '',
        mines.length ? credit(d.source) : '', terms.length ? credit(d.terminalSource) : ''].filter(Boolean).join(' · ')}</p>
    </div>`;
}

/** Fills the coal panel on a state page (`[data-sd-coal]`). Safe to call after every render. */
export function fillCoalStateDash(root: HTMLElement, _lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-coal]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadCoal()
    .then((d) => {
      if (!panel.isConnected) return;
      const html = coalStatePanelHtml(d, code);
      panel.innerHTML = html;
      panel.hidden = !html;
    })
    .catch((err) => console.error(err));
}
