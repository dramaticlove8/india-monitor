import type { Lang, Story } from '../data/types';
import { getState } from '../data/states';
import { esc, safeUrl } from '../lib/html';
import { t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import { businessStoriesNaming, businessStoryLine } from './businessLayer'; // read only: news naming a pipeline, terminal or refinery
import { loadPowerPlants, type PowerPlantsData } from './powerPlantsLayer'; // read only: gas power plants near a gas pipeline
import '../styles/gas.css';

// The "Oil & gas pipelines" map layer: India's gas, crude oil and LPG pipelines
// (lines, coloured by what they carry) and LNG terminals (markers), from
// public/data/gas-routes.json (made by `npm run gasroutes` from Global Energy
// Monitor's Global Gas Infrastructure Tracker and Global Oil Infrastructure
// Tracker, both CC BY 4.0). These are MAPPED ROUTES and FIXED PLACES, not live flows.
// Shown: operating, under construction and proposed (owner's choice).
// The file is fetched only when the visitor first switches the layer on.
// liveMap.ts calls place() before it places labels (terminal markers reserve
// their room), placeNames() after (terminal names only go where there is room),
// and tip()/card() for hover and tap.

export type GasStatus = 'operating' | 'construction' | 'proposed';
/** What a pipeline carries: gas, crude oil, or LPG (GEM: NGL). */
export type GasFuel = 'gas' | 'oil' | 'ngl';

export interface GasPipeline {
  id: string;
  name: string;
  segment?: string;
  fuel?: GasFuel;
  status: GasStatus;
  owner?: string;
  parent?: string;
  /** Only for pipelines that leave India: GEM's list of countries. */
  countries?: string;
  from?: string;
  to?: string;
  km?: number;
  /** GEM only estimated the length. */
  kmEstimated?: boolean;
  capacity?: number;
  capacityUnits?: string;
  started?: number;
  /** high, medium, low, or "very low (straight line/schematic)" */
  routeAccuracy?: string;
  wiki?: string;
  /** States the mapped route passes through (worked out by India Monitor from GEM's route). */
  states?: string[];
  /** Mapped route length (km) per state code, worked out by India Monitor from the route. */
  stateKm?: Record<string, number>;
  /** Route parts, each a list of [lon, lat]. */
  lines: [number, number][][];
}

export interface GasTerminal {
  id: string;
  name: string;
  type?: string;
  status: GasStatus;
  owner?: string;
  operator?: string;
  place?: string;
  state?: string;
  /** Our state code. */
  st?: string;
  lat: number;
  lon: number;
  accuracy?: string;
  floating?: boolean;
  mtpaOperating?: number;
  mtpaConstruction?: number;
  mtpaProposed?: number;
  started?: number;
  units: { name?: string; status: GasStatus; mtpa?: number; started?: number; planned?: number }[];
  wiki?: string;
}

/** An oil refinery (Ministry of Petroleum and Natural Gas tables on data.gov.in; places from GEM, Wikidata or GeoNames). */
export interface Refinery {
  id: string;
  name: string;
  company: string;
  town: string;
  st: string;
  status: GasStatus;
  /** Year commissioned (from the ministry's table). */
  opened?: number;
  /** Capacity, million tonnes of crude a year, as on 1 April of mtpaYear. */
  mtpa?: number;
  mtpaYear?: number;
  history?: [number, number][];
  lat: number;
  lon: number;
  accuracy: string;
  /** Where the position comes from. */
  place: string;
  /** Not in the ministry's table: from GEM's Global Chemicals Tracker. */
  fromGem?: boolean;
}
type RefSource = { name: string; dataset: string; release: string; url: string; licence: string; licenceUrl: string; places: string };

type GemSource = { name: string; dataset: string; release: string; citation: string; url: string; licence: string; licenceUrl: string };
export interface GasRoutesData {
  /** Gas pipelines and LNG terminals (GGIT). */
  source: GemSource;
  /** Oil and LPG pipelines (GOIT). */
  oilSource?: GemSource;
  generatedAt: string;
  pipelines: GasPipeline[];
  terminals: GasTerminal[];
  refineries?: Refinery[];
  refinerySource?: RefSource;
}

type Box = [number, number, number, number];
/** The map's box grid (liveMap.ts BoxGrid): labels and markers never overlap what is in it. */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}
type Side = 'r' | 'l' | 't' | 'b';

/** Terminal marker radius in screen pixels. */
const TERM_R = 5.5;
/** Zoom at which terminal names may appear. */
const NAME_AT: Record<GasStatus, number> = { operating: 1.6, construction: 2.4, proposed: 2.4 };
const NAME_PX = 10;

/** This layer's texts (English only, rule 12). */
const GR = {
  grLayer: 'Oil & gas pipelines',
  grNotLive: 'Mapped routes, not live',
  grNote: 'Lines show where gas, crude oil and LPG pipelines run, as mapped by Global Energy Monitor. They are not live flows, and many routes are only approximate. Pipelines for petrol and diesel are not in the source. Tap a line or a terminal for details.',
  grPipeNote: 'Mapped route, not exact, and not live flow. A straight line means the source only knows where the pipeline starts and ends.',
  grTermNote: 'LNG import terminal: ships bring liquefied gas here and it is turned back into gas. Capacity is the most it can take in a year, not what it handles today.',
  grFuelGas: 'Gas',
  grFuelOil: 'Crude oil',
  grFuelNgl: 'LPG',
  grCarries: 'Carries',
  grCarriesGas: 'Natural gas',
  grCarriesOil: 'Crude oil',
  grCarriesNgl: 'LPG (the source lists it as natural gas liquids, NGL)',
  grStOperating: 'Working',
  grStConstruction: 'Being built',
  grStProposed: 'Planned',
  grTerminalKey: 'LNG terminal',
  grImport: 'LNG import terminal',
  grExport: 'LNG export terminal',
  grFloating: 'floating, FSRU',
  grStatus: 'Status',
  grOwner: 'Owner',
  grOperator: 'Operator',
  grFrom: 'From',
  grTo: 'To',
  grLength: 'Length',
  grCapacity: 'Capacity',
  grStarted: 'Started',
  grPlanned: 'planned',
  grCountries: 'Countries',
  grCapOperating: 'Capacity working',
  grCapConstruction: 'Being built',
  grCapProposed: 'Planned',
  grMtpa: 'million tonnes a year',
  grUnits: 'Parts of this terminal:',
  grUnitMain: 'Main terminal',
  grRouteAcc: 'Route accuracy (source)',
  grAccHigh: 'high',
  grAccMedium: 'medium',
  grAccLow: 'low',
  grAccVeryLow: 'very low (straight line)',
  grAccNone: 'not given',
  grExact: 'Exact location (as given by the source)',
  grApprox: 'Approximate location',
  grNoAcc: 'Location accuracy not given',
  grMore: 'More on GEM.wiki',
  grPipelinesCount: 'pipelines',
  grTerminalsCount: 'LNG terminals',
  grSwitchHint: 'Tap to hide or show',
  grTerminalsHead: 'LNG terminals',
  grPipesHead: 'Pipelines through this state',
  grShowAll: 'Show all',
  grSdStarts: 'starts here',
  grSdEnds: 'ends here',
  grSdWithin: 'within the state',
  grSdCrosses: 'passes through',
  grSdNote: 'Mapped routes, not live flow. Which states a pipeline passes through is worked out by India Monitor from the source’s routes, which can be approximate.',
  grLoadError: 'Pipeline data could not be loaded.',
} as const;
type GrKey = keyof typeof GR;
const tr = (k: GrKey): string => GR[k];
/** Fuel names, also used by the oil & gas fields layer's nearby-pipeline line. */
export const gasFuelName = (f: GasFuel): string => GR[FUEL_KEY[f]];

const STATUS_KEY: Record<GasStatus, GrKey> = { operating: 'grStOperating', construction: 'grStConstruction', proposed: 'grStProposed' };
const ACC_KEY: Record<string, GrKey> = {
  high: 'grAccHigh',
  medium: 'grAccMedium',
  low: 'grAccLow',
  'very low (straight line/schematic)': 'grAccVeryLow',
};

const link = (url: string, text: string, attrs = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${attrs}>${esc(text)} ↗</a>`;

/** Texts for the newer parts of this layer (English only, project rule 12). */
const TX = {
  thicker: 'Thicker line = more capacity',
  listOpen: 'List of all pipelines',
  listFind: 'Find a pipeline, owner, place or state',
  listName: 'Pipeline',
  listCarries: 'Carries',
  listStatus: 'Status',
  listLength: 'Length',
  listCapacity: 'Capacity',
  listStates: 'States',
  listShow: 'Show on map',
  listNone: 'No pipeline matches.',
  listShown: (n: number, all: number) => (n === all ? `${all} pipelines` : `${n} of ${all} pipelines`),
  connected: 'Gas pipelines starting or ending here',
  connectedNote: 'Worked out by India Monitor: gas pipelines the source says start or end in this town, or whose mapped route ends within about 15 km of the terminal.',
  sdKmHead: 'Mapped route length in this state',
  sdKmNote: 'Worked out by India Monitor from the mapped routes. Branches the source does not map are not counted, so real lengths can be longer.',
  source: 'source',
  expected: 'Expected to start',
  yearHead: 'Network by year',
  yearNow: 'Now, with pipelines being built and planned',
  yearPlay: 'Play',
  yearStop: 'Stop',
  yearSum: (y: number, n: number, km: number, t: number) =>
    `Working by ${y}: ${n} pipeline${n === 1 ? '' : 's'}, about ${km.toLocaleString('en-IN')} km${t ? `, and ${t} LNG terminal${t === 1 ? '' : 's'}` : ''}.`,
  yearNote: (n: number) =>
    `By year means the year a pipeline first started working (the source's "start year"); later extensions are not shown apart.${n ? ` ${n} working pipeline${n === 1 ? ' has' : 's have'} no start year in the source and ${n === 1 ? 'is' : 'are'} not shown by year.` : ''}`,
  sdStatusHead: 'Mapped route length in this state, by status',
  sdKm: (n: number) => (n ? `${n.toLocaleString('en-IN')} km` : '–'),
  refKey: 'Oil refinery',
  refKind: 'Oil refinery',
  refCompany: 'Company',
  refCap: 'Capacity',
  refCapVal: (n: number, y: number) => `${n.toLocaleString('en-IN')} million tonnes of crude oil a year (1 April ${y})`,
  refCapZero: (y: number) => `0 in the ministry's table for 1 April ${y}`,
  refOpened: 'Commissioned',
  refHistory: 'Capacity over the years (million tonnes a year, 1 April)',
  refPipes: 'Crude oil pipelines that end here',
  refPipesNote: 'Worked out by India Monitor from the source\'s place names: pipelines whose end place, or a later stop in their name, is this town, or a branch of whose mapped route ends within about 20 km. A pipeline that starts here is not counted.',
  refPlace: 'Position',
  refExact: 'exact',
  refApprox: 'approximate',
  refNote: 'Capacity is the most crude oil the refinery can process in a year, not what it processes today. Figures are the newest in the ministry\'s open data (2021); some refineries have grown since.',
  refGemNote: 'Not in the ministry\'s 2021 table. From Global Energy Monitor\'s Global Chemicals Tracker.',
  refsHead: 'Oil refineries',
  newsHead: "In the news (named in today's business stories)",
  plantsHead: 'Gas power plants near this pipeline',
  plantsApprox: 'approximate place',
  plantsMore: (n: number) => `and ${n} more`,
  plantsNote: 'Gas-fired plants of 50 MW or more within about 10 km of the mapped route, worked out by India Monitor; a plant near the line is not necessarily supplied by it.',
  refsCount: (n: number) => `${n} refiner${n === 1 ? 'y' : 'ies'}`,
  yearRefs: (n: number) => (n ? `, and ${n} refiner${n === 1 ? 'y' : 'ies'}` : ''),
};

/** Refineries shown (own switch in the key). */
export let gasShowRef = true;

/** Which statuses are shown (switches in the key). Kept while the visitor moves between pages. */
export const gasShow: Record<GasStatus, boolean> = { operating: true, construction: true, proposed: true };
const STATUSES: GasStatus[] = ['operating', 'construction', 'proposed'];
/** Which fuels are shown (switches in the key). Gas off also hides the LNG terminals. */
export const gasShowFuel: Record<GasFuel, boolean> = { gas: true, oil: true, ngl: true };
const FUELS: GasFuel[] = ['gas', 'oil', 'ngl'];
const FUEL_KEY: Record<GasFuel, GrKey> = { gas: 'grFuelGas', oil: 'grFuelOil', ngl: 'grFuelNgl' };
const CARRIES_KEY: Record<GasFuel, GrKey> = { gas: 'grCarriesGas', oil: 'grCarriesOil', ngl: 'grCarriesNgl' };
const fuelOf = (p: GasPipeline): GasFuel => p.fuel ?? 'gas';
/** "Network by year": null shows everything (now, with planned); a year shows only what was working by then. */
let gasYear: number | null = null;
const YEAR_MIN = 1954;
const YEAR_NOW = new Date().getFullYear();
const inYear = (status: GasStatus, started?: number) => gasYear == null || (status === 'operating' && started != null && started <= gasYear);
const pipeShown = (p: GasPipeline) => gasShow[p.status] && gasShowFuel[fuelOf(p)] && inYear(p.status, p.started);

/** Pipeline names on the map: long pipelines from PIPE_NAME_AT, the rest from PIPE_NAME_AT_SHORT. */
const PIPE_NAME_AT = 2.4;
const PIPE_NAME_AT_SHORT = 3.6;
const PIPE_LONG_KM = 400;
/** "Dahej-Vijaipur Gas Pipeline (DVPL-I)" → "Dahej-Vijaipur (DVPL-I)". */
const pipeShort = (p: GasPipeline) => {
  const full = p.name.replace(/\s*\(India\)/, '');
  // Oil and LPG lines keep what they carry: "Salaya–Mathura Oil", "Jamnagar-Loni LPG".
  if (fuelOf(p) !== 'gas') return full.replace(/\s+Pipeline(?=$|\s*\()/i, '') + (p.segment ? ` (${p.segment})` : '');
  const short = full
    .replace(/\s+Natural\s+Gas\s+Pipeline\s+Grid\s+Project$/i, ' Gas Grid')
    .replace(/\s+(Natural\s+)?Gas\s+Pipeline(?=$|\s*\()/i, '')
    .replace(/\s+Pipeline(?=$|\s*\()/i, '');
  // Keep "Gas Pipeline" when the rest would not say what it is ("East West", "Rajasthan (Focus)").
  const name = /[-–]|\bto\b|Network|Grid|Line|Basin/i.test(short) ? short : full;
  return name + (p.segment ? ` (${p.segment})` : '');
};

/** Capacity in plain words, plus GEM's own figure ("107 MMSCMD"). Gas in bcm/y is also shown per day (÷ 365, rounded). */
function capacityText(p: GasPipeline): { plain: string; source: string } | null {
  if (p.capacity == null) return null;
  const n = (x: number) => x.toLocaleString('en-IN', { maximumFractionDigits: x < 10 ? 2 : 1 });
  const u = (p.capacityUnits ?? '').toLowerCase();
  const source = `${p.capacity} ${p.capacityUnits ?? ''}`.trim();
  const what = fuelOf(p) === 'oil' ? 'crude oil' : fuelOf(p) === 'ngl' ? 'LPG' : 'gas';
  if (u === 'mmscmd') return { plain: `${n(p.capacity)} million cubic metres of gas a day`, source };
  if (u === 'bcm/y') return { plain: `${n(p.capacity)} billion cubic metres of gas a year (about ${n((p.capacity * 1000) / 365)} million a day)`, source };
  if (u === 'mtpa') return { plain: `${n(p.capacity)} million tonnes of ${what} a year`, source };
  return { plain: source, source };
}
/** Gas capacity in million cubic metres a day, or oil/LPG in million tonnes a year (for line width). */
function capacityNorm(p: GasPipeline): number | undefined {
  if (p.capacity == null) return undefined;
  const u = (p.capacityUnits ?? '').toLowerCase();
  if (u === 'bcm/y') return (p.capacity * 1000) / 365;
  if (u === 'mmscmd' || u === 'mtpa') return p.capacity;
  return undefined;
}
/** Line width class: 1 small, 2 medium, 3 big (gas: under 10 / 10–30 / over 30 million m³ a day;
 *  oil and LPG: under 3 / 3–10 / over 10 million tonnes a year). Unknown capacity: medium-thin (0). */
function widthClass(p: GasPipeline): number {
  const c = capacityNorm(p);
  if (c == null) return 0;
  const [a, b] = fuelOf(p) === 'gas' ? [10, 30] : [3, 10];
  return c < a ? 1 : c <= b ? 2 : 3;
}

/** Great-circle distance in km. */
const PLANT_KM = 10;
/** Shortest distance (km) from a point to a mapped route part, on a flat local projection (fine at 10 km). */
function distToLine([lon, lat]: [number, number], line: [number, number][]): number {
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180), ky = 110.57;
  let best = Infinity;
  for (let i = 0; i < line.length; i++) {
    const ax = (line[i][0] - lon) * kx, ay = (line[i][1] - lat) * ky;
    if (i === 0) { best = Math.min(best, Math.hypot(ax, ay)); continue; }
    const bx = (line[i - 1][0] - lon) * kx, by = (line[i - 1][1] - lat) * ky;
    const dx = ax - bx, dy = ay - by, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(bx * dx + by * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(bx + t * dx, by + t * dy));
  }
  return best;
}
function kmBetween([lon1, lat1]: [number, number], [lon2, lat2]: [number, number]): number {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

/** Name on the map: "Dahej LNG Terminal" → "Dahej LNG"; FSRUs keep their name. */
const shortName = (n: string) => n.replace(/\s+LNG Terminal$/i, ' LNG');
/** Refinery name on the map: "IOCL Koyali, Vadodara refinery" → "Koyali refinery". */
const refShort = (r: Refinery) => `${r.town.replace(/\s*\((?:Noonmati|Mahul)\)/, '').replace(/,.*$/, '').replace(' (SEZ)', ' SEZ')} refinery`;

/** Names a headline would use for a pipeline: its name without "Pipeline", and short forms in brackets
 *  ("HVJ", "PHBPL"). Owners (GAIL, IOCL…) are never used: they would match unrelated news. */
function pipeNewsNames(p: GasPipeline): string[] {
  const base = p.name.replace(/\s*\(India\)/, '').replace(/\s*\([^)]*\)/g, '').replace(/\s+(Natural\s+)?(Gas|Oil|Crude Oil|Crude|LPG)?\s*Pipeline.*$/i, '').trim();
  const out: string[] = [];
  // "Salaya-Mathura", "Hazira–Vijaipur–Jagdishpur" in either dash; a short name without one ("East West",
  // "KG Basin") only with "pipeline" after it, as headlines write it.
  if (/[-–]/.test(base)) out.push(base.replace(/\s*[-–]\s*/g, '-'), base.replace(/\s*[-–]\s*/g, '–'));
  else if (base.split(/\s+/).length >= 3) out.push(base);
  else if (base) out.push(`${base} pipeline`, `${base} gas pipeline`);
  // Short forms in brackets ("HVJ", "PHBPL"); "HUT"/"MUT" are ordinary words, so never.
  for (const m of p.name.matchAll(/\(([A-Z][A-Z0-9-]{2,})\)/g)) if (!/^(HUT|MUT)$/.test(m[1])) out.push(m[1]);
  return [...new Set(out)];
}
/** "Panipat refinery", "Jamnagar refinery". */
const refNewsNames = (r: Refinery): string[] => [refShort(r), refShort(r).replace(' SEZ', '')];

/** Crude oil pipelines that bring crude to a refinery, from GEM's place names (route directions in the
 *  source are not reliable): the refinery's town is the pipeline's end place, or a later stop in its name
 *  ("Paradip-Haldia-Barauni" ends at Haldia and Barauni, not Paradip), or a branch of the mapped route ends
 *  within about 20 km. A pipeline whose start place is the refinery's town is never counted. */
const TOWN_ALIAS: Record<string, string[]> = { bathinda: ['bhatinda'], mangaluru: ['mangalore'], visakhapatnam: ['vizag', 'visakh'], koyali: ['vadodara', 'baroda'] };
function refPipes(r: Refinery, d: GasRoutesData): number[] {
  const town = r.town.split(/[,(]/)[0].trim().split(/\s+/)[0].toLowerCase();
  const names = [town, ...(TOWN_ALIAS[town] ?? [])];
  const has = (text?: string) => !!text && names.some((n) => new RegExp(`\\b${n}\\b`, 'i').test(text));
  const near = ([lon, lat]: [number, number]) => kmBetween([lon, lat], [r.lon, r.lat]) <= 20;
  return d.pipelines.map((p, i) => ({ p, i }))
    .filter(({ p }) => fuelOf(p) === 'oil' && !has(p.from?.split(/,|\snear\s/)[0]))
    .filter(({ p }) => {
      const stops = p.name.split(/\s*[-–]\s*/).slice(1).join(' ');
      return has(p.to?.split(/,|\snear\s/)[0]) || has(stops) || p.lines.some((l, j) => j > 0 && (near(l[0]) || near(l[l.length - 1])));
    })
    .map(({ i }) => i);
}

function refCredit(s: RefSource): string {
  return `${link(s.url, `${s.name}: ${s.dataset}, ${s.release}`, ' lang="en"')} <a href="${esc(safeUrl(s.licenceUrl))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(s.licence)}</a> · Places: ${esc(s.places)}`;
}

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(s: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return s.length * 6;
  measureCtx.font = `600 ${NAME_PX}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(s).width);
}

/** A small LNG tank (dome) on a dark disc. */
function termGlyph(): string {
  return '<circle class="gr-t__disc" r="5.5"/><path class="gr-t__sign" d="M-2.8 2.4V0A2.8 2.8 0 0 1 2.8 0V2.4Z"/>';
}

/** A refinery: dark disc with a small distillation tower. */
function refGlyph(): string {
  return '<circle class="gr-t__disc" r="5.5"/><path class="gr-t__sign" d="M-2.6 3V-1.2H-1V3ZM-0.6 3V-3.2H1V3ZM1.4 3V0H2.8V3Z"/>';
}

/** Key, note and source under the map (shown while the layer is on). */
export function gasShell(_lang: Lang): string { // English only (rule 12); lang kept for the caller
  // Each line in the key is also a switch: tap to hide or show that status (lines and terminals).
  const line = (s: GasStatus) =>
    `<li><button type="button" class="gr-sw" data-grs="${s}" aria-pressed="${gasShow[s]}" title="${esc(tr('grSwitchHint'))}">
      <svg viewBox="0 -4 22 8" aria-hidden="true"><path class="gr-l gr-l--${s} gr-l--key" d="M1 0H21"/></svg>${esc(tr(STATUS_KEY[s]))}</button></li>`;
  // Colour = what the pipeline carries; also switches.
  const fuel = (f: GasFuel) =>
    `<li><button type="button" class="gr-sw" data-grf="${f}" aria-pressed="${gasShowFuel[f]}" title="${esc(tr('grSwitchHint'))}">
      <svg viewBox="0 -4 22 8" aria-hidden="true"><path class="gr-l gr-l--f-${f}" d="M1 0H21"/></svg>${esc(tr(FUEL_KEY[f]))}</button></li>`;
  const term = (s: GasStatus) =>
    `<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="gr-t gr-t--${s}">${termGlyph()}</g></svg>${esc(tr('grTerminalKey'))}: ${esc(tr(STATUS_KEY[s]))}</li>`;
  return `
      <div class="livemap__gr" hidden>
        <span class="livemap__grhead">${esc(tr('grLayer'))}:</span>
        <ul>
          ${fuel('gas')}${fuel('oil')}${fuel('ngl')}
        </ul>
        <ul>
          ${line('operating')}${line('construction')}${line('proposed')}
          ${term('operating')}${term('construction')}${term('proposed')}
          <li><button type="button" class="gr-sw" data-grref="1" aria-pressed="${gasShowRef}" title="${esc(tr('grSwitchHint'))}"><svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="gr-t gr-t--ref gr-t--operating">${refGlyph()}</g></svg>${esc(TX.refKey)}</button></li>
        </ul>
        <div class="gr-year">
          <label class="gr-year__label">${esc(TX.yearHead)}
            <input type="range" class="gr-year__range" min="${YEAR_MIN}" max="${YEAR_NOW + 1}" step="1" value="${gasYear ?? YEAR_NOW + 1}" aria-valuetext="${esc(gasYear == null ? TX.yearNow : String(gasYear))}">
          </label>
          <output class="gr-year__out">${esc(gasYear == null ? TX.yearNow : String(gasYear))}</output>
          <button type="button" class="gr-year__play" aria-pressed="false">${esc(TX.yearPlay)}</button>
          <p class="gr-year__sum" aria-live="polite"></p>
        </div>
        <p class="livemap__grnote">${esc(tr('grNote'))} <span class="gr-thick"><svg viewBox="0 -4 30 8" aria-hidden="true"><path class="gr-l gr-l--key gr-w1" d="M1 0H9"/><path class="gr-l gr-l--key gr-w3" d="M13 0H29"/></svg>${esc(TX.thicker)}</span></p>
        <details class="gr-list">
          <summary>${esc(TX.listOpen)}</summary>
          <div class="gr-list__body">
            <input type="search" class="gr-list__find" placeholder="${esc(TX.listFind)}" aria-label="${esc(TX.listFind)}">
            <p class="gr-list__count" aria-live="polite"></p>
            <div class="gr-list__wrap"></div>
          </div>
        </details>
        <p class="livemap__grsrc"></p>
      </div>`;
}

/** GEM's credit with a link, plus the licence: gas (GGIT), oil (GOIT), or both. */
function credit(d: GasRoutesData, which: 'gas' | 'oil' | 'both' = 'both'): string {
  if (which === 'both') return d.oilSource ? `${credit(d, 'gas')} · ${credit(d, 'oil')}` : credit(d, 'gas');
  const s = which === 'oil' && d.oilSource ? d.oilSource : d.source;
  return `${link(s.url, `${s.name}, ${s.dataset} (${s.release})`, ' lang="en"')}
    <a href="${esc(safeUrl(s.licenceUrl))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(s.licence)}</a>`.replace(/\s+/g, ' ');
}

export function createGasLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
  /** Zoom the map to a box in map coordinates (for "Show on map"). */
  focus?: (x0: number, y0: number, x1: number, y1: number) => void;
  /** Open the card of a map element, as a tap would. */
  open?: (el: Element) => void;
  /** Today's stories (stories.json): business stories naming a pipeline, terminal or refinery go in its card. */
  stories?: Story[];
  /** True when the stories are sample data: then no news block. */
  sample?: boolean;
}) {
  const { section, svgEl, project, lang } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-gasroutes')!;
  // Lines go under every other layer (and under all labels), so they never cover a marker.
  const firstLayer = svgEl.querySelector('.zoomable > .layer');
  if (firstLayer && firstLayer !== group) firstLayer.before(group);

  let data: GasRoutesData | null = null;
  let requested = false;
  let sel: SVGGElement | null = null;
  type Term = { t: { status: GasStatus; started?: number; name: string }; ref?: boolean; x: number; y: number; el: SVGGElement; name: SVGTextElement; w: number; side?: Side; sx: number; sy: number; shown: boolean };
  let terms: Term[] = [];
  /** pts: route points in map coordinates; part: which route part each point is on (for the line's direction). */
  type PipeName = { p: GasPipeline; el: SVGTextElement; w: number; pts: [number, number][]; part: number[] };
  let pipeNames: PipeName[] = [];
  let lastToScreen: ((x: number, y: number) => [number, number]) | null = null;
  let lastScale = '';
  let lastView = { w: 0, h: 0 };

  /** Hides the statuses switched off in the key (CSS classes on the layer group). */
  function applyShow() {
    for (const s of STATUSES) group.classList.toggle(`gr-hide-${s}`, !gasShow[s]);
    for (const f of FUELS) group.classList.toggle(`gr-hide-f-${f}`, !gasShowFuel[f]);
  }
  applyShow();
  section.querySelector('.livemap__gr')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.gr-sw');
    if (!b) return;
    if (b.dataset.grref) {
      gasShowRef = !gasShowRef;
      b.setAttribute('aria-pressed', String(gasShowRef));
    } else if (b.dataset.grf) {
      const f = b.dataset.grf as GasFuel;
      gasShowFuel[f] = !gasShowFuel[f];
      b.setAttribute('aria-pressed', String(gasShowFuel[f]));
    } else {
      const s = b.dataset.grs as GasStatus;
      gasShow[s] = !gasShow[s];
      b.setAttribute('aria-pressed', String(gasShow[s]));
    }
    applyShow();
    applyYear();
    o.redraw();
  });

  // ---------- "Network by year" slider ----------
  const yearRange = section.querySelector<HTMLInputElement>('.gr-year__range');
  const yearOut = section.querySelector<HTMLOutputElement>('.gr-year__out');
  const yearSum = section.querySelector<HTMLElement>('.gr-year__sum');
  const yearPlay = section.querySelector<HTMLButtonElement>('.gr-year__play');
  /** Hides lines, tap areas and names not working by the chosen year; writes the year's totals. */
  function applyYear() {
    group.classList.toggle('gr-by-year', gasYear != null);
    if (!data) return;
    const pipes = data.pipelines;
    group.querySelectorAll<SVGElement>('[data-gi], .gr-hit').forEach((el) => {
      const i = Number(el.getAttribute('data-gi') ?? el.getAttribute('data-gr'));
      el.classList.toggle('gr-yoff', !inYear(pipes[i].status, pipes[i].started));
    });
    group.querySelectorAll<SVGElement>('.gr-n').forEach((el, i) => el.classList.toggle('gr-yoff', !inYear(pipes[i].status, pipes[i].started)));
    if (!yearSum) return;
    if (gasYear == null) {
      yearSum.textContent = '';
      return;
    }
    const on = pipes.filter((p) => gasShowFuel[fuelOf(p)] && inYear(p.status, p.started));
    const km = Math.round(on.reduce((a, p) => a + (p.km ?? 0), 0));
    const tms = gasShowFuel.gas ? data.terminals.filter((x) => inYear(x.status, x.started)).length : 0;
    const noYear = pipes.filter((p) => p.status === 'operating' && p.started == null && gasShowFuel[fuelOf(p)]).length;
    const rfs = gasShowRef ? (data.refineries ?? []).filter((x) => inYear(x.status, x.opened)).length : 0;
    yearSum.innerHTML = `${esc(TX.yearSum(gasYear, on.length, km, tms).replace(/\.$/, ''))}${esc(TX.yearRefs(rfs))}. <span class="gr-small">${esc(TX.yearNote(noYear))}</span>`;
  }
  function setYear(v: number) {
    gasYear = v > YEAR_NOW ? null : v;
    const label = gasYear == null ? TX.yearNow : String(gasYear);
    if (yearRange) {
      yearRange.value = String(v);
      yearRange.setAttribute('aria-valuetext', label);
    }
    if (yearOut) yearOut.textContent = label;
    applyYear();
    o.redraw();
  }
  yearRange?.addEventListener('input', () => {
    stopPlay();
    setYear(Number(yearRange.value));
  });
  let playTimer = 0;
  function stopPlay() {
    if (!playTimer) return;
    clearInterval(playTimer);
    playTimer = 0;
    if (yearPlay) {
      yearPlay.textContent = TX.yearPlay;
      yearPlay.setAttribute('aria-pressed', 'false');
    }
  }
  yearPlay?.addEventListener('click', () => {
    if (playTimer) return stopPlay();
    yearPlay.textContent = TX.yearStop;
    yearPlay.setAttribute('aria-pressed', 'true');
    let y = gasYear == null || gasYear >= YEAR_NOW ? YEAR_MIN : gasYear;
    setYear(y);
    playTimer = window.setInterval(() => {
      if (!section.isConnected) return stopPlay();
      y += 1;
      setYear(y);
      if (y > YEAR_NOW) stopPlay(); // ends on "now, with planned"
    }, 350);
  });

  function draw(d: GasRoutesData) {
    const pathOf = (p: GasPipeline) =>
      p.lines.map((l) => 'M' + l.map(([lon, lat]) => project(lon, lat).map((v) => v.toFixed(1)).join(' ')).join('L')).join('');
    // Planned first, working last, so working pipelines are drawn (and tapped) on top.
    const order = d.pipelines.map((p, i) => ({ p, i, d: pathOf(p) })).reverse();
    group.innerHTML = `
      <g class="gr-lines">${order.map(({ p, i, d: dd }) => `<path class="gr-l gr-l--${p.status} gr-l--f-${fuelOf(p)} gr-w${widthClass(p)}" data-gi="${i}" d="${dd}"/>`).join('')}</g>
      <g class="gr-sel"></g>
      <g class="gr-hits">${order
        .map(({ p, i, d: dd }) =>
          `<path class="gr-hit gr-hit--${p.status} gr-hit--f-${fuelOf(p)}" data-gr="${i}" d="${dd}" tabindex="0" role="button" aria-label="${esc(`${p.name} (${tr(FUEL_KEY[fuelOf(p)])}, ${tr(STATUS_KEY[p.status])})`)}"/>`)
        .join('')}</g>
      <g class="gr-names">${d.pipelines.map((p) => `<text class="gr-n gr-n--${p.status} gr-n--f-${fuelOf(p)}" display="none" text-anchor="middle" dy="0.35em">${esc(pipeShort(p))}</text>`).join('')}</g>
      <g class="gr-terms">${d.terminals
        .map((tm, i) => `<g class="gr-t gr-t--${tm.status}" data-gt="${i}" display="none" tabindex="0" role="button"
            aria-label="${esc(`${tm.name} (${tr(STATUS_KEY[tm.status])})`)}">${termGlyph()}<text class="gr-t__name" display="none" dy="0.35em">${esc(shortName(tm.name))}</text></g>`)
        .join('')}${(d.refineries ?? [])
        .map((r, i) => `<g class="gr-t gr-t--ref gr-t--${r.status}" data-gref="${i}" display="none" tabindex="0" role="button"
            aria-label="${esc(`${r.name} (${TX.refKind}, ${tr(STATUS_KEY[r.status])})`)}">${refGlyph()}<text class="gr-t__name" display="none" dy="0.35em">${esc(refShort(r))}</text></g>`)
        .join('')}</g>`;
    sel = group.querySelector('.gr-sel');
    const els = group.querySelectorAll<SVGGElement>('.gr-t');
    terms = d.terminals.map((tm, i) => {
      const [x, y] = project(tm.lon, tm.lat);
      const el = els[i];
      return { t: tm, x, y, el, name: el.querySelector('text')!, w: textWidth(shortName(tm.name)), sx: 0, sy: 0, shown: false };
    });
    const refEls = group.querySelectorAll<SVGGElement>('.gr-t--ref[data-gref]');
    for (const [i, r] of (d.refineries ?? []).entries()) {
      const [x, y] = project(r.lon, r.lat);
      terms.push({ t: { status: r.status, started: r.opened, name: r.name }, ref: true, x, y, el: refEls[i], name: refEls[i].querySelector('text')!, w: textWidth(refShort(r)), sx: 0, sy: 0, shown: false });
    }
    // Names: tried at points along the pipeline (the part in view, middle first) until one has room.
    const nameEls = group.querySelectorAll<SVGTextElement>('.gr-n');
    pipeNames = d.pipelines
      .map((p, i) => ({
        p, el: nameEls[i], w: textWidth(pipeShort(p)),
        pts: p.lines.flat().map(([lon, lat]) => project(lon, lat)),
        part: p.lines.flatMap((l, j) => l.map(() => j)),
      }))
      .sort((a, b) => (b.p.km ?? 0) - (a.p.km ?? 0));
    renderList();
    applyYear();
    section.querySelector('.livemap__grsrc')!.innerHTML =
      `${esc(tr('grLayer'))}: ${credit(d)}${d.refinerySource ? ` · Refineries: ${refCredit(d.refinerySource)}` : ''} · ${d.pipelines.length} ${esc(tr('grPipelinesCount'))} · ${d.terminals.length} ${esc(tr('grTerminalsCount'))}${d.refineries?.length ? ` · ${esc(TX.refsCount(d.refineries.length))}` : ''}`;
    o.redraw();
    // A search result asked to open a pipeline or terminal ("gas:<id>", set by openGasFromSearch).
    const want = sessionStorage.getItem(OPEN_KEY);
    if (want) {
      sessionStorage.removeItem(OPEN_KEY);
      requestAnimationFrame(() => showOnMap(want));
    }
  }

  // ---------- "List of all pipelines" (under the map): find, sort, show on map ----------
  let sortBy: 'name' | 'carries' | 'status' | 'km' | 'cap' = 'km';
  let sortDesc = true;
  const listEl = section.querySelector<HTMLElement>('.gr-list__wrap');
  const findEl = section.querySelector<HTMLInputElement>('.gr-list__find');
  const countEl = section.querySelector<HTMLElement>('.gr-list__count');
  const stateNames = (p: GasPipeline) => (p.states ?? []).map((c) => getState(c)?.name.en ?? c);
  function renderList() {
    if (!data || !listEl) return;
    const words = (findEl?.value ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const rows = data.pipelines
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => {
        if (!words.length) return true;
        const hay = [p.name, p.segment, p.owner, p.parent, p.from, p.to, tr(FUEL_KEY[fuelOf(p)]), ...stateNames(p)].join(' ').toLowerCase();
        return words.every((w) => hay.includes(w));
      });
    const key = ({ p }: { p: GasPipeline }): string | number => {
      switch (sortBy) {
        case 'name': return pipeShort(p).toLowerCase();
        case 'carries': return FUELS.indexOf(fuelOf(p));
        case 'status': return STATUSES.indexOf(p.status);
        case 'km': return p.km ?? -1;
        case 'cap': return capacityNorm(p) ?? -1;
      }
    };
    rows.sort((a, b) => {
      const x = key(a);
      const y = key(b);
      const c = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number);
      return sortDesc ? -c : c;
    });
    const th = (k: typeof sortBy, label: string) =>
      `<th scope="col" aria-sort="${sortBy === k ? (sortDesc ? 'descending' : 'ascending') : 'none'}"><button type="button" data-grsort="${k}">${esc(label)}${sortBy === k ? (sortDesc ? ' ↓' : ' ↑') : ''}</button></th>`;
    if (countEl) countEl.textContent = TX.listShown(rows.length, data.pipelines.length);
    listEl.innerHTML = rows.length
      ? `<table class="gr-table">
          <thead><tr>${th('name', TX.listName)}${th('carries', TX.listCarries)}${th('status', TX.listStatus)}${th('km', TX.listLength)}${th('cap', TX.listCapacity)}<th scope="col">${esc(TX.listStates)}</th><th scope="col"><span class="visually-hidden">${esc(TX.listShow)}</span></th></tr></thead>
          <tbody>${rows.map(({ p, i }) => {
            const cap = capacityText(p);
            return `<tr>
              <th scope="row"><button type="button" class="gr-name" data-grshow="${i}" title="${esc(TX.listShow)}"><i class="gr-fdot gr-fdot--${fuelOf(p)}" aria-hidden="true"></i>${esc(pipeShort(p))}</button></th>
              <td>${esc(tr(FUEL_KEY[fuelOf(p)]))}</td>
              <td><span class="gr-st gr-st--${p.status}">${esc(tr(STATUS_KEY[p.status]))}</span></td>
              <td class="gr-num">${esc(km(p))}</td>
              <td>${cap ? `<span title="${esc(TX.source)}: ${esc(cap.source)}">${esc(cap.source)}</span>` : ''}</td>
              <td>${esc(stateNames(p).join(', '))}</td>
              <td><button type="button" class="gr-show" data-grshow="${i}">${esc(TX.listShow)}</button></td>
            </tr>`;
          }).join('')}</tbody>
        </table>`
      : `<p>${esc(TX.listNone)}</p>`;
  }
  findEl?.addEventListener('input', renderList);
  listEl?.addEventListener('click', (e) => {
    const sortBtn = (e.target as Element).closest<HTMLButtonElement>('[data-grsort]');
    if (sortBtn) {
      const k = sortBtn.dataset.grsort as typeof sortBy;
      sortDesc = sortBy === k ? !sortDesc : k === 'km' || k === 'cap';
      sortBy = k;
      renderList();
      return;
    }
    const show = (e.target as Element).closest<HTMLButtonElement>('[data-grshow]');
    if (show && data) showOnMap(data.pipelines[Number(show.dataset.grshow)].id);
  });

  /** Zoom to a pipeline or terminal (by GEM id) and open its card. Switches that hide it are turned back on. */
  function showOnMap(id: string) {
    if (!data) return;
    const pi = data.pipelines.findIndex((p) => p.id === id);
    const ti = pi < 0 ? data.terminals.findIndex((x) => x.id === id) : -1;
    const ri = pi < 0 && ti < 0 ? (data.refineries ?? []).findIndex((x) => x.id === id) : -1;
    if (pi < 0 && ti < 0 && ri < 0) return;
    let status: GasStatus;
    let started: number | undefined;
    let pts: [number, number][];
    let el: Element | null;
    if (pi >= 0) {
      const p = data.pipelines[pi];
      gasShowFuel[fuelOf(p)] = true;
      ({ status, started } = p);
      pts = p.lines.flat().map(([lon, lat]) => project(lon, lat));
      el = group.querySelector(`.gr-hit[data-gr="${pi}"]`);
    } else if (ti >= 0) {
      const x = data.terminals[ti];
      gasShowFuel.gas = true;
      ({ status, started } = x);
      pts = [project(x.lon, x.lat)];
      el = group.querySelector(`.gr-t[data-gt="${ti}"]`);
    } else {
      const r = data.refineries![ri];
      gasShowRef = true;
      status = r.status;
      started = r.opened;
      pts = [project(r.lon, r.lat)];
      el = group.querySelector(`.gr-t[data-gref="${ri}"]`);
    }
    gasShow[status] = true;
    // Hidden by the year slider? Back to "now".
    if (!inYear(status, started)) {
      stopPlay();
      setYear(YEAR_NOW + 1);
    }
    section.querySelectorAll<HTMLButtonElement>('.gr-sw').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.grref ? gasShowRef : b.dataset.grf ? gasShowFuel[b.dataset.grf as GasFuel] : gasShow[b.dataset.grs as GasStatus])));
    applyShow();
    const xs = pts.map((q) => q[0]);
    const ys = pts.map((q) => q[1]);
    o.focus?.(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
    section.querySelector('.livemap__stage, svg')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    o.redraw();
    if (el && o.open) setTimeout(() => o.open!(el), 350);
  }

  let plants: PowerPlantsData | null = null;

  /** Gas-fired power plants (GEM's gas plant tracker, 50 MW and up) within PLANT_KM of the mapped route. */
  function plantsNear(p: GasPipeline): string {
    if (!plants || fuelOf(p) !== 'gas') return '';
    const near = plants.plants
      .filter((x) => x.fuel === 'gas' && /gas/i.test(x.fuelText ?? 'gas'))
      .filter((x) => p.lines.some((l) => distToLine([x.lon, x.lat], l) <= PLANT_KM))
      .sort((a, b) => b.mw - a.mw);
    if (!near.length) return '';
    const shown = near.slice(0, 8);
    const src = plants.sources.gas;
    return `<p class="gr-unitshead">${esc(TX.plantsHead)}</p>
      <ul class="gr-units">${shown.map((x) => `<li><b>${esc(x.name)}</b> · ${esc(tr(STATUS_KEY[x.status]))} · ${Math.round(x.mw).toLocaleString('en-IN')} MW${x.approx ? ` · ${esc(TX.plantsApprox)}` : ''}</li>`).join('')}</ul>
      ${near.length > shown.length ? `<p class="gr-capsrc">${esc(TX.plantsMore(near.length - shown.length))}</p>` : ''}
      <p class="gr-capsrc">${esc(TX.plantsNote)} Source: ${link(src.url, `${src.name}, ${src.dataset} (${src.release})`)}, ${link(src.licenceUrl, src.licence)}.</p>`;
  }

  function ensure() {
    if (!layerOn.gasroutes || requested) return;
    requested = true;
    fetch('./data/gas-routes.json')
      .then((r) => {
        if (!r.ok) throw new Error(`gas-routes.json: ${r.status}`);
        return r.json() as Promise<GasRoutesData>;
      })
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw(d);
        // Gas power plants for the pipeline cards (power plants layer's file, fetched once); cards just skip them until it arrives.
        loadPowerPlants().then((pp) => (plants = pp)).catch(() => {});
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__grsrc')!.textContent = tr('grLoadError');
      });
  }

  function sync() {
    section.querySelector<HTMLElement>('.livemap__gr')!.hidden = !layerOn.gasroutes;
    ensure();
  }

  /** Before labels: terminal markers (fixed screen size) reserve their room, like story dots. */
  function place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; dotBoxes: Boxes }) {
    const on = !!layerOn.gasroutes;
    lastToScreen = p.toScreen;
    lastScale = p.scale;
    lastView = { w: p.viewW, h: p.viewH };
    for (const m of terms) {
      let show = on && gasShow[m.t.status] && (m.ref ? gasShowRef : gasShowFuel.gas) && inYear(m.t.status, m.t.started);
      if (show) {
        [m.sx, m.sy] = p.toScreen(m.x, m.y);
        show = m.sx > -10 && m.sx < p.viewW + 10 && m.sy > -10 && m.sy < p.viewH + 10;
        if (show) p.dotBoxes.add(m.sx - TERM_R, m.sy - TERM_R, m.sx + TERM_R, m.sy + TERM_R);
      }
      m.shown = show;
      if (show) {
        m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
        m.el.removeAttribute('display');
      } else {
        m.el.setAttribute('display', 'none');
      }
    }
  }

  /** After all other labels: terminal names, only where nothing else is. */
  function placeNames(p: { k: number; taken: Boxes; dotBoxes: Boxes }) {
    const R = TERM_R + 1;
    const h = NAME_PX + 4;
    for (const m of terms) {
      const nameBox = (sd: Side): Box => {
        const { sx, sy, w } = m;
        switch (sd) {
          case 'r': return [sx + R, sy - h / 2, sx + R + 3 + w, sy + h / 2];
          case 'l': return [sx - R - 3 - w, sy - h / 2, sx - R, sy + h / 2];
          case 't': return [sx - w / 2 - 2, sy - R - h, sx + w / 2 + 2, sy - R];
          case 'b': return [sx - w / 2 - 2, sy + R, sx + w / 2 + 2, sy + R + h];
        }
      };
      let side: Side | undefined;
      if (m.shown && p.k >= NAME_AT[m.t.status]) {
        side = (['r', 'l', 't', 'b'] as Side[]).find((sd) => {
          const b = nameBox(sd);
          return !p.taken.hits(...b) && !p.dotBoxes.hits(...b);
        });
        if (side) p.taken.add(...nameBox(side));
      }
      if (!side) {
        m.name.setAttribute('display', 'none');
        continue;
      }
      if (m.side !== side) {
        m.side = side;
        const pos: Record<Side, [number, number, string]> = {
          r: [R + 2, 0, 'start'], l: [-R - 2, 0, 'end'], t: [0, -R - h / 2, 'middle'], b: [0, R + h / 2, 'middle'],
        };
        const [x, y, anchor] = pos[side];
        m.name.setAttribute('x', String(x));
        m.name.setAttribute('y', String(y));
        m.name.setAttribute('text-anchor', anchor);
      }
      m.name.removeAttribute('display');
    }

    // Pipeline names last, longest pipelines first, never over anything else.
    const toScreen = lastToScreen;
    for (const n of pipeNames) {
      const minK = (n.p.km ?? 0) >= PIPE_LONG_KM ? PIPE_NAME_AT : PIPE_NAME_AT_SHORT;
      let at: [number, number, number] | undefined;
      if (toScreen && layerOn.gasroutes && pipeShown(n.p) && n.p.status !== 'proposed' && p.k >= minK) {
        // The name follows the line: turned to the line's direction at that point (kept upright),
        // and its room is the box around the turned name.
        const angleAt = (i: number): number => {
          const a = n.part[i - 1] === n.part[i] ? i - 1 : i;
          const b = n.part[i + 1] === n.part[i] ? i + 1 : i;
          if (a === b) return 0;
          const [x0, y0] = toScreen(...n.pts[a]);
          const [x1, y1] = toScreen(...n.pts[b]);
          let deg = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI;
          if (deg > 90) deg -= 180;
          if (deg < -90) deg += 180;
          return deg;
        };
        const boxAt = (i: number, deg: number): Box => {
          const [sx, sy] = toScreen(...n.pts[i]);
          const r = (deg * Math.PI) / 180;
          const hw = (n.w / 2 + 3) * Math.abs(Math.cos(r)) + (h / 2) * Math.abs(Math.sin(r));
          const hh = (n.w / 2 + 3) * Math.abs(Math.sin(r)) + (h / 2) * Math.abs(Math.cos(r));
          return [sx - hw, sy - hh, sx + hw, sy + hh];
        };
        const inView = n.pts.map((_, i) => i).filter((i) => {
          const b = boxAt(i, 0);
          return b[0] >= 0 && b[2] <= lastView.w && b[1] >= 0 && b[3] <= lastView.h;
        });
        // Up to 15 tries, spread over the part in view, starting from its middle; at each point the name
        // first follows the line, and lies flat if the turned name has no room.
        const FR = [0.5, 0.43, 0.57, 0.36, 0.64, 0.29, 0.71, 0.22, 0.78, 0.15, 0.85, 0.08, 0.92, 0.02, 0.98];
        const tries = [...new Set(FR.map((f) => inView[Math.round(f * (inView.length - 1))]).filter((i) => i != null))];
        const fits = (b: Box) => b[0] >= 0 && b[2] <= lastView.w && b[1] >= 0 && b[3] <= lastView.h && !p.taken.hits(...b) && !p.dotBoxes.hits(...b);
        search: for (const i of tries) {
          const deg = angleAt(i);
          for (const a of Math.abs(deg) > 3 ? [deg, 0] : [0]) {
            const b = boxAt(i, a);
            if (!fits(b)) continue;
            p.taken.add(...b);
            at = [n.pts[i][0], n.pts[i][1], a];
            break search;
          }
        }
      }
      if (at) {
        n.el.setAttribute('transform', `translate(${at[0]},${at[1]}) ${lastScale} rotate(${at[2].toFixed(1)})`);
        n.el.removeAttribute('display');
      } else {
        n.el.setAttribute('display', 'none');
      }
    }
  }

  const pipeOf = (target: Element): GasPipeline | null => {
    const el = target.closest('.gr-hit');
    return el && data ? (data.pipelines[Number(el.getAttribute('data-gr'))] ?? null) : null;
  };
  const termOf = (target: Element): GasTerminal | null => {
    const el = target.closest('.gr-t[data-gt]');
    return el && data ? (data.terminals[Number(el.getAttribute('data-gt'))] ?? null) : null;
  };
  const refOf = (target: Element): Refinery | null => {
    const el = target.closest('.gr-t[data-gref]');
    return el && data ? (data.refineries?.[Number(el.getAttribute('data-gref'))] ?? null) : null;
  };

  const km = (p: GasPipeline) => (p.km != null ? `${p.kmEstimated ? '~' : ''}${p.km.toLocaleString('en-IN')} km` : '');

  function tip(target: Element): string {
    const p = pipeOf(target);
    if (p) return `<strong>${esc(p.name)}</strong><span>${esc([tr(FUEL_KEY[fuelOf(p)]), tr(STATUS_KEY[p.status]), km(p)].filter(Boolean).join(' · '))}</span>`;
    const tm = termOf(target);
    if (tm) return `<strong>${esc(tm.name)}</strong><span>${esc([tr('grTerminalKey'), tr(STATUS_KEY[tm.status]), tm.place].filter(Boolean).join(' · '))}</span>`;
    const rf = refOf(target);
    if (rf) return `<strong>${esc(rf.name)}</strong><span>${esc([TX.refKind, tr(STATUS_KEY[rf.status]), rf.mtpa != null ? `${rf.mtpa} ${tr('grMtpa')}` : ''].filter(Boolean).join(' · '))}</span>`;
    return '';
  }

  const row = (key: GrKey, value: string | number | undefined, attrs = '') =>
    value == null || value === '' ? '' : `<li><span>${esc(tr(key))}</span><b${attrs}>${esc(String(value))}</b></li>`;
  const mtpa = (n: number | undefined) => (n ? `${n} ${tr('grMtpa')}` : undefined);

  function top(): string {
    return `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips"><span>${esc(tr('grLayer'))}</span><span>${esc(tr('grNotLive'))}</span></div>`;
  }
  function end(d: GasRoutesData, wiki: string | undefined, note: GrKey, which: 'gas' | 'oil'): string {
    return `${wiki ? `<p>${link(wiki, tr('grMore'), ' class="og-wiki"')}</p>` : ''}
      <p class="pop__note">${esc(tr(note))}</p>
      <div class="pop__meta">${credit(d, which)}</div>`;
  }

  function pipeCard(p: GasPipeline, d: GasRoutesData): string {
    const acc = p.routeAccuracy;
    const rough = !acc || acc === 'low' || acc.startsWith('very low');
    return `${top()}
      <h3>${esc(p.name)}</h3>
      <p class="pop__place"><span class="gr-st gr-st--${p.status}">${esc(tr(STATUS_KEY[p.status]))}</span>${p.segment ? ` · ${esc(p.segment)}` : ''}</p>
      <ul class="pop__og">
        ${row('grCarries', tr(CARRIES_KEY[fuelOf(p)]))}
        ${row('grOwner', p.owner)}
        ${row('grFrom', p.from)}
        ${row('grTo', p.to)}
        ${row('grLength', km(p))}
        ${row('grCapacity', capacityText(p)?.plain)}
        ${p.status === 'operating' ? row('grStarted', p.started) : p.started ? `<li><span>${esc(TX.expected)}</span><b>${p.started}</b></li>` : ''}
        ${row('grCountries', p.countries, ' lang="en"')}
      </ul>
      ${capacityText(p) ? `<p class="gr-capsrc">${esc(TX.source)}: ${esc(capacityText(p)!.source)}</p>` : ''}
      <p class="og-acc${rough ? ' og-acc--approx' : ''}">${esc(tr('grRouteAcc'))}: ${esc(acc ? (ACC_KEY[acc] ? tr(ACC_KEY[acc]) : acc) : tr('grAccNone'))}</p>
      ${plantsNear(p)}
      ${news(pipeNewsNames(p))}
      ${end(d, p.wiki, 'grPipeNote', fuelOf(p) === 'gas' ? 'gas' : 'oil')}`;
  }

  /** Pipelines that start or end at the terminal: GEM names the terminal's town as the start or end
   *  place ("Dahej, Gujarat"), or the mapped route ends within about 15 km of it. */
  function connectedTo(tm: GasTerminal, d: GasRoutesData): number[] {
    const town = tm.name.split(/\s+/)[0].toLowerCase();
    const named = (place?: string) => !!place && place.toLowerCase().split(/[,(]/)[0].trim().split(/\s+/)[0] === town;
    const near = ([lon, lat]: [number, number]) => kmBetween([lon, lat], [tm.lon, tm.lat]) <= 15;
    return d.pipelines.map((p, i) => ({ p, i }))
      .filter(({ p }) => fuelOf(p) === 'gas') // LNG terminals handle gas; oil and LPG lines at the same port are other facilities
      .filter(({ p }) => named(p.from) || named(p.to) || p.lines.some((l) => near(l[0]) || near(l[l.length - 1])))
      .map(({ i }) => i);
  }

  function termCard(tm: GasTerminal, d: GasRoutesData): string {
    const approx = tm.accuracy === 'approximate';
    const units = tm.units.length > 1
      ? `<p class="gr-unitshead">${esc(tr('grUnits'))}</p><ul class="gr-units">${tm.units
        .map((u) => `<li><b>${esc(u.name ?? tr('grUnitMain'))}</b> · ${esc(tr(STATUS_KEY[u.status]))}${u.mtpa ? ` · ${esc(mtpa(u.mtpa)!)}` : ''}${u.started ? ` · ${u.started}` : u.planned ? ` · ${esc(tr('grPlanned'))} ${u.planned}` : ''}</li>`)
        .join('')}</ul>`
      : '';
    return `${top()}
      <h3>${esc(tm.name)}</h3>
      <p class="pop__place">${esc(tr(tm.type === 'export' ? 'grExport' : 'grImport'))}${tm.floating ? ` (${esc(tr('grFloating'))})` : ''}${tm.place ? ` · ${esc(tm.place)}` : ''}</p>
      <ul class="pop__og">
        ${row('grStatus', tr(STATUS_KEY[tm.status]))}
        ${row('grOwner', tm.owner)}
        ${row('grOperator', tm.operator !== tm.owner ? tm.operator : undefined)}
        ${row('grCapOperating', mtpa(tm.mtpaOperating))}
        ${row('grCapConstruction', mtpa(tm.mtpaConstruction))}
        ${row('grCapProposed', mtpa(tm.mtpaProposed))}
        ${row('grStarted', tm.started)}
      </ul>
      ${units}
      ${(() => {
        const linked = connectedTo(tm, d);
        if (!linked.length) return '';
        return `<p class="gr-unitshead">${esc(TX.connected)}</p><ul class="gr-units">${linked
          .map((i) => d.pipelines[i])
          .map((p) => `<li><i class="gr-fdot gr-fdot--${fuelOf(p)}" aria-hidden="true"></i><b>${esc(pipeShort(p))}</b> · ${esc(tr(STATUS_KEY[p.status]))}</li>`)
          .join('')}</ul><p class="gr-small">${esc(TX.connectedNote)}</p>`;
      })()}
      <p class="og-acc${approx ? ' og-acc--approx' : ''}">${esc(tr(approx ? 'grApprox' : tm.accuracy === 'exact' ? 'grExact' : 'grNoAcc'))}</p>
      ${news([shortName(tm.name), tm.name])}
      ${end(d, tm.wiki, 'grTermNote', 'gas')}`;
  }

  /** "In the news": today's business stories that name this pipeline, terminal or refinery (whole words). */
  function news(names: string[]): string {
    if (o.sample || !o.stories?.length) return '';
    const found = businessStoriesNaming(o.stories, names, 3);
    if (!found.length) return '';
    return `<p class="gr-unitshead">${esc(TX.newsHead)}</p>${found.map((x) => businessStoryLine(x, lang)).join('')}`;
  }

  function refCard(r: Refinery, d: GasRoutesData): string {
    const src = d.refinerySource;
    const linked = refPipes(r, d);
    const hist = (r.history ?? []).filter(([, v], i, a) => i === 0 || i === a.length - 1 || v !== a[i - 1][1]);
    return `${top()}
      <h3>${esc(r.name)}</h3>
      <p class="pop__place"><span class="gr-st gr-st--${r.status}">${esc(tr(STATUS_KEY[r.status]))}</span> · ${esc(TX.refKind)} · ${esc(r.town)}, ${esc(getState(r.st)?.name.en ?? r.st)}</p>
      <ul class="pop__og">
        ${row('grStatus', tr(STATUS_KEY[r.status]))}
        <li><span>${esc(TX.refCompany)}</span><b>${esc(r.company)}</b></li>
        ${r.mtpa != null && r.mtpaYear ? `<li><span>${esc(TX.refCap)}</span><b>${esc(r.mtpa ? TX.refCapVal(r.mtpa, r.mtpaYear) : TX.refCapZero(r.mtpaYear))}</b></li>` : ''}
        ${r.opened ? `<li><span>${esc(TX.refOpened)}</span><b>${r.opened}</b></li>` : ''}
      </ul>
      ${hist.length > 1 ? `<p class="gr-unitshead">${esc(TX.refHistory)}</p><p class="gr-small">${hist.map(([y, v]) => `${y}: ${v}`).join(' · ')}</p>` : ''}
      ${linked.length ? `<p class="gr-unitshead">${esc(TX.refPipes)}</p><ul class="gr-units">${linked
        .map((i) => d.pipelines[i])
        .map((p) => `<li><i class="gr-fdot gr-fdot--${fuelOf(p)}" aria-hidden="true"></i><b>${esc(pipeShort(p))}</b> · ${esc(tr(STATUS_KEY[p.status]))}</li>`)
        .join('')}</ul><p class="gr-small">${esc(TX.refPipesNote)}</p>` : ''}
      <p class="og-acc${r.accuracy === 'exact' ? '' : ' og-acc--approx'}">${esc(TX.refPlace)}: ${esc(r.accuracy === 'exact' ? TX.refExact : TX.refApprox)} (${esc(r.place)})</p>
      ${news(refNewsNames(r))}
      <p class="pop__note">${esc(r.fromGem ? TX.refGemNote : TX.refNote)}</p>
      <div class="pop__meta">${r.fromGem ? credit(d, 'gas').replace(/Global Gas Infrastructure Tracker \([^)]*\)/, 'Global Chemicals Tracker') : src ? refCredit(src) : ''}</div>`;
  }

  /** Tap on a pipeline or terminal: the card, and the element to mark active. */
  function card(target: Element): { html: string; el: Element | null } | null {
    if (!data || !layerOn.gasroutes) return null;
    const p = pipeOf(target);
    if (p) {
      if (sel) sel.innerHTML = `<path d="${target.closest('.gr-hit')!.getAttribute('d') ?? ''}"/>`;
      return { html: pipeCard(p, data), el: sel };
    }
    const tm = termOf(target);
    if (tm) {
      // The terminal's card also lights up the pipelines that start or end there.
      const linked = connectedTo(tm, data);
      if (sel) sel.innerHTML = linked.map((i) => `<path d="${group.querySelector(`.gr-hit[data-gr="${i}"]`)?.getAttribute('d') ?? ''}"/>`).join('');
      return { html: termCard(tm, data), el: linked.length ? sel : target.closest('.gr-t') };
    }
    const rf = refOf(target);
    if (rf) {
      const linked = refPipes(rf, data);
      if (sel) sel.innerHTML = linked.map((i) => `<path d="${group.querySelector(`.gr-hit[data-gr="${i}"]`)?.getAttribute('d') ?? ''}"/>`).join('');
      return { html: refCard(rf, data), el: linked.length ? sel : target.closest('.gr-t') };
    }
    return null;
  }

  return { sync, place, placeNames, tip, card };
}

// ---------- state pages: an "Oil & gas pipelines" panel ([data-sd-gas]) ----------

let gasFile: Promise<GasRoutesData> | null = null;
function loadGas(): Promise<GasRoutesData> {
  gasFile ??= fetch('./data/gas-routes.json').then((r) => {
    if (!r.ok) throw new Error(`gas-routes.json: ${r.status}`);
    return r.json() as Promise<GasRoutesData>;
  });
  gasFile.catch(() => (gasFile = null));
  return gasFile;
}

const STATUS_ORDER: GasStatus[] = ['operating', 'construction', 'proposed'];

/** The panel's HTML for one state, or '' when the state has no terminal and no mapped pipeline. */
export function gasStatePanelHtml(d: GasRoutesData, code: string, _lang: Lang): string {
  const terms = d.terminals.filter((x) => x.st === code);
  const refs = (d.refineries ?? []).filter((x) => x.st === code).sort((a, b) => (b.mtpa ?? 0) - (a.mtpa ?? 0));
  const pipes = d.pipelines
    .filter((p) => p.states?.includes(code))
    .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || (b.km ?? 0) - (a.km ?? 0));
  if (!terms.length && !pipes.length && !refs.length) return '';
  const st = (s: GasStatus) => `<span class="gr-st gr-st--${s}">${esc(tr(STATUS_KEY[s]))}</span>`;
  const termRows = terms
    .map((x) => {
      const cap = x.mtpaOperating ?? x.mtpaConstruction ?? x.mtpaProposed;
      return `<li><b>${esc(x.name)}</b> · ${st(x.status)}${cap ? ` · ${cap} ${esc(tr('grMtpa'))}` : ''}</li>`;
    })
    .join('');
  // GEM's start and end places name a state ("Hazira, Gujarat"); a pipeline that does not
  // start or end here only passes through (from its mapped route).
  const stName = getState(code)?.name.en.toLowerCase();
  const isHere = (place?: string) => !!stName && !!place && place.toLowerCase().endsWith(stName);
  const kind = (p: GasPipeline): GrKey => {
    const a = isHere(p.from);
    const b = isHere(p.to);
    return a && b ? 'grSdWithin' : a ? 'grSdStarts' : b ? 'grSdEnds' : 'grSdCrosses';
  };
  const pipeRow = (p: GasPipeline) =>
    `<li><i class="gr-fdot gr-fdot--${fuelOf(p)}" title="${esc(tr(FUEL_KEY[fuelOf(p)]))}"></i><b>${esc(pipeShort(p))}</b> · ${esc(tr(FUEL_KEY[fuelOf(p)]))} · ${st(p.status)} · <small>${esc(tr(kind(p)))}</small>${p.km != null ? ` · ${p.kmEstimated ? '~' : ''}${p.km.toLocaleString('en-IN')} km` : ''}</li>`;
  const first = pipes.slice(0, 6).map(pipeRow).join('');
  const rest = pipes.slice(6).map(pipeRow).join('');
  return `
    <header class="panel__head"><h2 id="sd-gas">${esc(tr('grLayer'))}</h2>
      <span class="wpanel__count">${pipes.length} ${esc(tr('grPipelinesCount'))} · ${terms.length} ${esc(tr('grTerminalsCount'))}${refs.length ? ` · ${esc(TX.refsCount(refs.length))}` : ''}</span></header>
    <div class="panel__body gr-sd">
      ${terms.length ? `<h3>${esc(tr('grTerminalsHead'))}</h3><ul class="gr-units">${termRows}</ul>` : ''}
      ${refs.length ? `<h3>${esc(TX.refsHead)}</h3><ul class="gr-units">${refs.map((r) => `<li><b>${esc(r.name)}</b> · ${st(r.status)}${r.mtpa ? ` · ${r.mtpa} ${esc(tr('grMtpa'))} (${r.mtpaYear})` : ''}${r.opened ? ` · <small>since ${r.opened}</small>` : ''}</li>`).join('')}</ul>` : ''}
      ${pipes.length ? `<h3>${esc(tr('grPipesHead'))}</h3><ul class="gr-units">${first}</ul>` : ''}
      ${rest ? `<details><summary>${esc(tr('grShowAll'))} (${pipes.length})</summary><ul class="gr-units">${rest}</ul></details>` : ''}
      ${(() => {
        // About how many km of each fuel's mapped routes lie in this state, working / being built / planned.
        const tot = Object.fromEntries(FUELS.map((f) => [f, { operating: 0, construction: 0, proposed: 0 }])) as Record<GasFuel, Record<GasStatus, number>>;
        for (const p of pipes) tot[fuelOf(p)][p.status] += p.stateKm?.[code] ?? 0;
        const rows = FUELS.filter((f) => STATUS_ORDER.some((s) => tot[f][s] > 0)).map((f) =>
          `<tr><th scope="row"><i class="gr-fdot gr-fdot--${f}" aria-hidden="true"></i>${esc(tr(FUEL_KEY[f]))}</th>${STATUS_ORDER.map((s) => `<td class="gr-num">${esc(TX.sdKm(tot[f][s]))}</td>`).join('')}</tr>`);
        return rows.length
          ? `<h3>${esc(TX.sdStatusHead)}</h3>
            <table class="gr-table gr-kmtable"><thead><tr><th scope="col"><span class="visually-hidden">${esc(TX.listCarries)}</span></th>${STATUS_ORDER.map((s) => `<th scope="col" class="gr-num">${esc(tr(STATUS_KEY[s]))}</th>`).join('')}</tr></thead>
            <tbody>${rows.join('')}</tbody></table>
            <p class="sdash__note">${esc(TX.sdKmNote)}</p>`
          : '';
      })()}
      <p class="sdash__note">${esc(tr('grSdNote'))}</p>
      <p class="sdash__src">${credit(d)}${refs.length && d.refinerySource ? ` · ${refCredit(d.refinerySource)}` : ''}</p>
    </div>`;
}

/** Fills the gas panel on a state page (`[data-sd-gas]`). Safe to call after every render. */
export function fillGasStateDash(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-gas]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadGas()
    .then((d) => {
      if (!panel.isConnected) return;
      const html = gasStatePanelHtml(d, code, lang);
      panel.innerHTML = html;
      panel.hidden = !html;
    })
    .catch((err) => console.error(err));
}

// ---------- search: pipelines and terminals matching the search words ----------

const OPEN_KEY = 'gas-open';

/** Up to `max` pipelines and LNG terminals whose name, owner, places or states contain every search word. */
export async function findGas(query: string, max = 5): Promise<{ id: string; name: string; what: string }[]> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const d = await loadGas();
  const ok = (parts: (string | undefined)[]) => {
    const hay = parts.join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  };
  const states = (codes: string[] | undefined) => (codes ?? []).map((c) => getState(c)?.name.en ?? c);
  const pipes = d.pipelines
    .filter((p) => ok([p.name, p.segment, p.owner, p.from, p.to, ...states(p.states)]))
    .map((p) => ({ id: p.id, name: p.name, what: `${tr(FUEL_KEY[fuelOf(p)])} pipeline · ${tr(STATUS_KEY[p.status])}` }));
  const terms = d.terminals
    .filter((x) => ok([x.name, x.owner, x.operator, x.place, ...states(x.st ? [x.st] : [])]))
    .map((x) => ({ id: x.id, name: x.name, what: `LNG terminal · ${tr(STATUS_KEY[x.status])}` }));
  const refs = (d.refineries ?? [])
    .filter((x) => ok([x.name, x.company, x.town, 'refinery', ...states([x.st])]))
    .map((x) => ({ id: x.id, name: x.name, what: `Oil refinery · ${tr(STATUS_KEY[x.status])}${x.mtpa ? ` · ${x.mtpa} ${tr('grMtpa')}` : ''}` }));
  return [...terms, ...refs, ...pipes].slice(0, max);
}

/** Remember which pipeline or terminal to open; the layer opens it once the map has loaded it. */
export function openGasFromSearch(id: string): void {
  sessionStorage.setItem(OPEN_KEY, id);
  layerOn.gasroutes = true;
}

/** Search page: "Pipelines and LNG terminals matching …" with up to 5 links that open them on the map.
 *  Stays empty (no heading) when nothing matches. */
export function fillGasSearch(root: HTMLElement): void {
  const box = root.querySelector<HTMLElement>('[data-search-gas]');
  const q = box?.dataset.searchGas ?? '';
  if (!box || !q.trim()) return;
  findGas(q)
    .then((found) => {
      if (!box.isConnected || !found.length) return;
      box.innerHTML = `
        <section class="gr-search" aria-labelledby="gr-search-h">
          <h2 id="gr-search-h">Pipelines, LNG terminals and refineries matching “${esc(q)}”</h2>
          <ul>${found.map((f) => `<li><a href="#/" data-gas-open="${esc(f.id)}">${esc(f.name)}</a> <small>${esc(f.what)}</small></li>`).join('')}</ul>
        </section>`;
      box.addEventListener('click', (e) => {
        const a = (e.target as Element).closest<HTMLAnchorElement>('[data-gas-open]');
        if (a) openGasFromSearch(a.dataset.gasOpen!);
      });
    })
    .catch((err) => console.error(err));
}
