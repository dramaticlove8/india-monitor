import type { Lang, Story } from '../data/types';
import { getState } from '../data/states';
import { esc, safeUrl } from '../lib/html';
import { layerOn } from './mapLayers';
import { businessStoriesNaming, businessStoryLine } from './businessLayer';
import '../styles/industry.css';

// The "Heavy industry" map layer: India's big steel, cement and chemical plants,
// from public/data/industry.json (made by `npm run industry` from Global Energy
// Monitor's Global Iron and Steel Tracker, Global Cement and Concrete Tracker and
// Global Chemicals Tracker, all CC BY 4.0). FIXED PLACES with GEM's capacity,
// owner and status; not live output.
// Shown: operating, under construction and announced plants (owner's choice).
// The file is fetched only when the visitor first switches the layer on (or opens a state page).
// liveMap.ts calls place() after all names and other markers (plants give way to
// them and to each other; bigger plants first), and tip()/card() for hover and tap.
// Zoomed out, each state shows one summary badge instead of single plants.
// The site is English only (rule 12); `lang` is kept for the shared function shape.

export type IndSector = 'steel' | 'cement' | 'chem';
export type IndStatus = 'operating' | 'construction' | 'announced';
type ByStatus = Partial<Record<IndStatus, number>>;

export interface IndPlant {
  sector: IndSector;
  name: string;
  otherNames?: string;
  owner?: string;
  parent?: string;
  place?: string;
  /** GEM's state name, kept only when `st` is missing. */
  stateName?: string;
  /** Our state code. */
  st?: string;
  lat: number;
  lon: number;
  accuracy?: string;
  /** Page name on https://www.gem.wiki/ */
  wiki?: string;
  status: IndStatus;
  started?: number;
  /** Million tonnes a year, used for the marker size. */
  size: number;
  // steel
  steelMt?: ByStatus;
  ironMt?: ByStatus;
  equipment?: string;
  products?: string;
  workforce?: number;
  soe?: string;
  powerSource?: string;
  oreSource?: string;
  coalSource?: string;
  /** Iron ore mines (iron-ore.json) this plant names, by GEM asset ID. */
  oreMines?: string[];
  units?: { status: IndStatus; gemStatus?: string; equipment?: string; steelMt?: number; ironMt?: number; started?: number }[];
  // cement
  plantType?: string;
  cementMt?: number;
  clinkerMt?: number;
  productionMt?: number;
  cementType?: string;
  kilns?: number;
  kilnsDeveloping?: number;
  // chemicals
  chemProducts?: string;
  secondary?: string;
  feedstock?: string;
  capacities?: { product: string; status: IndStatus; gemStatus?: string; kt?: number; planned?: number }[];
  /** Power plants within 3 km in powerplants.json (worked out by India Monitor). */
  nearPower?: { name: string; fuel: string; mw?: number; status: string; km: number }[];
}

type GemSource = { name: string; dataset: string; release: string; citation: string; url: string; licence: string; licenceUrl: string };
export interface IndustryData {
  sources: Record<IndSector, GemSource>;
  generatedAt: string;
  plants: IndPlant[];
}

type Box = [number, number, number, number];
/** The map's box grid (liveMap.ts BoxGrid). */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}
type Side = 'r' | 'l' | 't' | 'b';

// ---------- words ----------

const SECTOR_NAME: Record<IndSector, string> = { steel: 'Steel', cement: 'Cement', chem: 'Chemicals' };
const PLANT_NAME: Record<IndSector, string> = { steel: 'Steel plant', cement: 'Cement plant', chem: 'Chemical plant' };
const STATUS_NAME: Record<IndStatus, string> = { operating: 'Working', construction: 'Being built', announced: 'Planned' };
const PLANT_TYPE: Record<string, string> = {
  integrated: 'integrated (makes clinker and cement)',
  grinding: 'grinding unit (grinds clinker into cement)',
  'clinker only': 'clinker only',
};
const FUEL_NAME: Record<string, string> = { coal: 'coal', gas: 'gas', hydro: 'hydro', nuclear: 'nuclear', solar: 'solar', wind: 'wind', bio: 'bioenergy' };
const PP_STATUS: Record<string, string> = { operating: 'working', construction: 'being built', proposed: 'planned' };
const NOTE =
  'Big plants only, as tracked by Global Energy Monitor (steel: 0.5 million tonnes a year or more). Bigger sign = bigger plant. ' +
  'Zoomed out, each state shows one badge with its number of plants; zoom in for single plants, which give way to names and other markers.';
const CARD_NOTE = 'Capacity is what the plant can make in a year, not what it makes now. Data from Global Energy Monitor; not live.';
const BIG_HINT = 'Only the biggest plants: steel 5, cement 4, chemicals 1.5 million tonnes a year or more';

// ---------- look ----------

const SECTORS: IndSector[] = ['steel', 'cement', 'chem'];
const STATUSES: IndStatus[] = ['operating', 'construction', 'announced'];

/** Size class from capacity (million tonnes a year): 2 big, 1 middle, 0 small. */
const BIG: Record<IndSector, [number, number]> = { steel: [2, 5], cement: [2, 4], chem: [0.5, 1.5] };
const sizeClass = (p: IndPlant): 0 | 1 | 2 => (p.size >= BIG[p.sector][1] ? 2 : p.size >= BIG[p.sector][0] ? 1 : 0);
/** Marker radius in screen pixels, by size class. */
const RADIUS = [5, 6.2, 7.6];
/** Below this zoom, one badge per state instead of single plants. */
const BADGES_BELOW = 1.5; // one tap on "+" (×1.6) shows single plants
/** Zoom at which a plant may appear, by size class (it still gives way to everything else). */
const SHOW_AT = [2, BADGES_BELOW, BADGES_BELOW];
/** Zoom at which a plant's name may appear, by size class. */
const NAME_AT = [4.2, 3, 2.2];
const NAME_PX = 10;
const BADGE_H = 16;

/** Own factory signs, drawn in a 10 × 10 box around the centre; scaled with the disc. */
const GLYPH: Record<IndSector, string> = {
  // Steel: a works hall with a saw-tooth roof and a tall chimney.
  steel: '<path class="ind__sign" d="M-3.6 3V-0.6L-1.8 -1.8V-0.6L0 -1.8V-0.6L1.4 -1.6V-4H2.8V3Z"/>',
  // Cement: two silos side by side, with a short kiln pipe.
  cement: '<path class="ind__sign" d="M-3.4 3V-2.2A1.3 1.3 0 0 1 -0.8 -2.2V3ZM0.2 3V-3A1.3 1.3 0 0 1 2.8 -3V3Z"/><path class="ind__sign" d="M-0.8 0.4H0.2V1.4H-0.8Z"/>',
  // Chemicals: a round flask with a neck.
  chem: '<path class="ind__sign" d="M-0.9 -3.6H0.9V-1.2L3.2 2.4A0.8 0.8 0 0 1 2.5 3.4H-2.5A0.8 0.8 0 0 1 -3.2 2.4L-0.9 -1.2Z"/>',
};
/** A plant sign. An approximate place gets a faint outer ring (so the reader knows before tapping). */
function markerSvg(sector: IndSector, r: number, approx = false): string {
  const k = (r / 5).toFixed(2);
  return `${approx ? `<circle class="ind__approx" r="${(r + 2.2).toFixed(1)}"/>` : ''}<circle class="ind__disc" r="${r}"/><g transform="scale(${k})">${GLYPH[sector]}</g>`;
}

const link = (url: string, text: string, attrs = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${attrs}>${esc(text)} ↗</a>`;
/** GEM's own words without its internal IDs: "NMDC Donimalai (P100000128467)" → "NMDC Donimalai". */
const noIds = (s: string) => s.replace(/\s*\((?:[PEMG]\d{6,})\)/g, '');
const wikiUrl = (w: string) => (/^https?:/.test(w) ? w : `https://www.gem.wiki/${w}`);

/** "JSW Steel Vijayanagar steel plant" → "JSW Steel Vijayanagar"; "X ammonia plant" → "X ammonia". */
const shortName = (n: string) => n.replace(/\s+(steel|cement|chemical)\s+plant$/i, '').replace(/\s+plant$/i, '');

const fmt = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const mtpa = (n: number | undefined) => (n ? `${fmt(n)} million tonnes a year` : undefined);
const stateNameOf = (p: IndPlant) => (p.st ? getState(p.st)?.name.en : undefined) ?? p.stateName;
const where = (p: IndPlant) => [p.place, stateNameOf(p)].filter(Boolean).join(', ');
const pickStatus = (b?: ByStatus) => (b ? STATUSES.map((x) => b[x]).find((v) => v) : undefined);
/** The plant's headline capacity: working, else being built, else planned. */
function headCap(p: IndPlant): string | undefined {
  if (p.sector === 'steel') return mtpa(pickStatus(p.steelMt) ?? pickStatus(p.ironMt));
  if (p.sector === 'cement') return mtpa(p.cementMt ?? p.clinkerMt);
  return p.size ? mtpa(p.size) : undefined;
}
/** Working capacity in million tonnes a year (steel crude steel, cement cement, chemicals all products). */
function workingMt(p: IndPlant): number {
  if (p.status !== 'operating') return 0;
  if (p.sector === 'steel') return p.steelMt?.operating ?? 0;
  if (p.sector === 'cement') return p.cementMt ?? 0;
  return (p.capacities ?? []).filter((c) => c.status === 'operating').reduce((a, c) => a + (c.kt ?? 0), 0) / 1000;
}

// ---------- filters (switches in the key; kept while the visitor moves between pages) ----------

export const indShowSector: Record<IndSector, boolean> = { steel: true, cement: true, chem: true };
export const indShowStatus: Record<IndStatus, boolean> = { operating: true, construction: true, announced: true };
const filters = { bigOnly: false, query: '' };
const matchesQuery = (p: IndPlant) => {
  const q = filters.query.trim().toLowerCase();
  return !q || [p.name, p.owner, p.parent, p.otherNames].some((x) => x?.toLowerCase().includes(q));
};
const shown = (p: IndPlant) =>
  indShowSector[p.sector] && indShowStatus[p.status] && (!filters.bigOnly || sizeClass(p) === 2) && matchesQuery(p);
const plannedOnly = () => !indShowStatus.operating && !indShowStatus.construction && indShowStatus.announced;

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(str: string, weight = 600): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return str.length * 6;
  measureCtx.font = `${weight} ${NAME_PX}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(str).width);
}

/** GEM's credit with a link, plus the licence, for one sector or all three. */
function credit(d: IndustryData, which?: IndSector): string {
  if (!which) return SECTORS.map((x) => credit(d, x)).join(' · ');
  const src = d.sources[which];
  return `${link(src.url, `${src.name}, ${src.dataset} (${src.release})`)}
    <a href="${esc(safeUrl(src.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(src.licence)}</a>`.replace(/\s+/g, ' ');
}

// ---------- shared loading (map layer and state pages) ----------

let industryFile: Promise<IndustryData> | null = null;
function loadIndustry(): Promise<IndustryData> {
  industryFile ??= fetch('./data/industry.json').then((r) => {
    if (!r.ok) throw new Error(`industry.json: ${r.status}`);
    return r.json() as Promise<IndustryData>;
  });
  industryFile.catch(() => (industryFile = null));
  return industryFile;
}

// ---------- satellite heat at a plant (NASA FIRMS, from the fires layer's file) ----------

type FiresFile = {
  sample?: boolean;
  generatedAt: string;
  windowHours?: number;
  source: { name: string; url: string; terms?: string };
  columns: string[];
  points: number[][];
};
let firesFile: Promise<FiresFile> | null = null;
function loadFires(): Promise<FiresFile> {
  firesFile ??= fetch('./data/fires.json').then((r) => {
    if (!r.ok) throw new Error(`fires.json: ${r.status}`);
    return r.json() as Promise<FiresFile>;
  });
  firesFile.catch(() => (firesFile = null));
  return firesFile;
}
/** Same distance the fires job uses to call a heat spot "likely industrial" (pipeline/fire-common.mjs). */
const HEAT_KM = 1.5;
/** Only for working plants GEM places exactly, like the fires job. */
const heatCheckable = (p: IndPlant) => p.status === 'operating' && p.accuracy === 'exact';
function heatLine(p: IndPlant, f: FiresFile): string {
  if (f.sample) return '';
  const la = f.columns.indexOf('lat');
  const lo = f.columns.indexOf('lon');
  if (la < 0 || lo < 0) return '';
  const cos = Math.cos((p.lat * Math.PI) / 180);
  const n = f.points.filter((pt) => Math.hypot((pt[la] - p.lat) * 111.2, (pt[lo] - p.lon) * 111.2 * cos) <= HEAT_KM).length;
  const hours = f.windowHours ?? 48;
  const src = link(f.source.url, f.source.name);
  return n
    ? `<p class="ind-heat ind-heat--yes"><b>Satellite heat:</b> ${n} ${n === 1 ? 'detection' : 'detections'} within ${HEAT_KM} km in the last ${hours} hours (${src}). Most likely furnace or flare heat from the plant, not a wildfire.</p>`
    : `<p class="ind-heat"><b>Satellite heat:</b> none within ${HEAT_KM} km in the last ${hours} hours (${src}).</p>`;
}

// ---------- business news naming the plant's owner (stories.json, via businessLayer.ts) ----------

const COMPANY_TAIL = /\s+(ltd|limited|pvt|private|corp|corporation|inc|co|sa|ag|bv|plc|llc)\.?$/i;
// Too vague to match a headline safely ("Birla" names several separate groups).
const GENERIC = /^(india|indian|small shareholders?|government|others?|unknown|birla)$/i;
/** "Tata Steel Ltd [100.0%]; POSCO Holdings Inc" → ["Tata Steel", "POSCO"]: the names a headline would use. */
export function ownerNames(p: IndPlant): string[] {
  const out = new Set<string>();
  for (const part of [p.owner, p.parent].filter(Boolean).join(';').split(/;\s*/)) {
    let n = part.replace(/\[[^\]]*\]/g, '').replace(/\([^)]*\)/g, '').trim();
    for (let prev = ''; prev !== n; ) [prev, n] = [n, n.replace(COMPANY_TAIL, '').trim()];
    if (n.length >= 4 && !GENERIC.test(n)) out.add(n);
  }
  return [...out];
}

// ---------- key ----------

/** Key, filters, note and source under the map (shown while the layer is on). */
export function industryShell(_lang: Lang): string {
  const sector = (x: IndSector) =>
    `<li><button type="button" class="ind-sw" data-inds="${x}" aria-pressed="${indShowSector[x]}" title="Tap to hide or show">
      <svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="ind ind--${x}">${markerSvg(x, 6)}</g></svg>${SECTOR_NAME[x]}</button></li>`;
  const status = (x: IndStatus) =>
    `<li><button type="button" class="ind-sw" data-indt="${x}" aria-pressed="${indShowStatus[x]}" title="Tap to hide or show">
      <svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="ind ind--key ind--${x}"><circle class="ind__disc" r="6"/></g></svg>${STATUS_NAME[x]}</button></li>`;
  return `
      <div class="livemap__ind" hidden>
        <span class="livemap__indhead">Heavy industry:</span>
        <ul>${SECTORS.map(sector).join('')}</ul>
        <ul>${STATUSES.map(status).join('')}
          <li class="ind-keyitem"><svg viewBox="-9 -9 18 18" aria-hidden="true"><g class="ind ind--key">${markerSvg('steel', 5, true)}</g></svg>Approximate place</li>
          <li class="ind-keyitem"><svg viewBox="-12 -9 24 18" aria-hidden="true"><g class="ind-st">${badgeSvg('9', 14)}</g></svg>Plants in a state (zoomed out)</li>
        </ul>
        <ul class="ind-filters">
          <li><button type="button" class="ind-sw" data-indbig aria-pressed="${filters.bigOnly}" title="${BIG_HINT}">Biggest only</button></li>
          <li><button type="button" class="ind-sw" data-indplanned aria-pressed="${plannedOnly()}" title="Show only planned plants (tap again for all)">Planned only</button></li>
          <li class="ind-find"><input type="search" class="ind-q" value="${esc(filters.query)}" placeholder="Find owner or plant, e.g. Tata" aria-label="Find heavy industry plants by owner or name" autocomplete="off"><span class="ind-qn" aria-live="polite"></span></li>
        </ul>
        <p class="livemap__indnote">${NOTE}</p>
        <p class="livemap__indsrc"></p>
      </div>`;
}

/** The zoomed-out state badge: a small works sign and the number of plants. Centred on 0,0. */
function badgeSvg(text: string, w: number): string {
  const h = BADGE_H;
  return `<rect class="ind-st__box" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${h / 2}"/>` +
    `<g transform="translate(${-w / 2 + 8} 0) scale(1.05)">${GLYPH.steel.replace('ind__sign', 'ind-st__sign')}</g>` +
    `<text class="ind-st__n" x="${-w / 2 + 14}" dy="0.35em">${esc(text)}</text>`;
}

// ---------- state summary (badge card and state page panel) ----------

type StateSum = { plants: IndPlant[]; count: Record<IndSector, Record<IndStatus, number>>; working: Record<IndSector, number> };
function stateSum(list: IndPlant[]): StateSum {
  const count = Object.fromEntries(SECTORS.map((x) => [x, { operating: 0, construction: 0, announced: 0 }])) as StateSum['count'];
  const working = { steel: 0, cement: 0, chem: 0 };
  for (const p of list) {
    count[p.sector][p.status]++;
    working[p.sector] += workingMt(p);
  }
  return { plants: [...list].sort((a, b) => b.size - a.size), count, working };
}
function sectorRows(sum: StateSum, india?: StateSum): string {
  return SECTORS.filter((x) => STATUSES.some((st) => sum.count[x][st]))
    .map((x) => {
      const c = sum.count[x];
      const parts = STATUSES.filter((st) => c[st]).map((st) => `${c[st]} ${STATUS_NAME[st].toLowerCase()}`);
      const share = india && india.working[x] && x !== 'chem' ? ` (${Math.round((sum.working[x] / india.working[x]) * 1000) / 10}% of India's)` : '';
      const cap = sum.working[x] ? `${fmt(Math.round(sum.working[x] * 10) / 10)} Mt a year working${share}` : '';
      return `<li><svg viewBox="-7 -7 14 14" aria-hidden="true"><g class="ind ind--${x}">${markerSvg(x, 5.5)}</g></svg>
        <b>${SECTOR_NAME[x]}</b> <span>${parts.join(', ')}</span>${cap ? `<small>${cap}</small>` : ''}</li>`;
    })
    .join('');
}
const plantRow = (p: IndPlant) =>
  `<li><b>${esc(shortName(p.name))}</b> · ${SECTOR_NAME[p.sector].toLowerCase()} · ${STATUS_NAME[p.status].toLowerCase()}${headCap(p) ? ` · ${esc(headCap(p)!.replace(' million tonnes a year', ' Mt/yr'))}` : ''}${p.owner ? ` · <small>${esc(p.owner)}</small>` : ''}</li>`;

// ---------- the map layer ----------

export function createIndustryLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Today's stories (stories.json); business stories naming the owner go in the card. */
  stories?: Story[];
  /** True when the stories are sample data: then no news block (sample is never shown next to real data). */
  sample?: boolean;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
}) {
  const { section, svgEl, project } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-industry')!;

  let data: IndustryData | null = null;
  let requested = false;
  type Mark = { p: IndPlant; i: number; x: number; y: number; r: number; cls: 0 | 1 | 2; el: SVGGElement; name: SVGTextElement; w: number; side?: Side };
  let marks: Mark[] = [];
  type Badge = { st: string; el: SVGGElement; cands: [number, number][]; text: string; w: number };
  let badges: Badge[] = [];
  let badgesG: SVGGElement | null = null;
  let badgeKey = '';

  const key = section.querySelector<HTMLElement>('.livemap__ind')!;
  function syncKey() {
    key.querySelectorAll<HTMLButtonElement>('[data-indt]').forEach((b) => b.setAttribute('aria-pressed', String(indShowStatus[b.dataset.indt as IndStatus])));
    key.querySelector('[data-indbig]')?.setAttribute('aria-pressed', String(filters.bigOnly));
    key.querySelector('[data-indplanned]')?.setAttribute('aria-pressed', String(plannedOnly()));
    const n = key.querySelector<HTMLElement>('.ind-qn');
    if (n) n.textContent = filters.query.trim() && data ? `${data.plants.filter(shown).length} found` : '';
  }
  key.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.ind-sw');
    if (!b) return;
    if (b.dataset.inds) {
      const x = b.dataset.inds as IndSector;
      indShowSector[x] = !indShowSector[x];
      b.setAttribute('aria-pressed', String(indShowSector[x]));
    } else if (b.dataset.indt) {
      const x = b.dataset.indt as IndStatus;
      indShowStatus[x] = !indShowStatus[x];
    } else if (b.hasAttribute('data-indbig')) {
      filters.bigOnly = !filters.bigOnly;
    } else if (b.hasAttribute('data-indplanned')) {
      const on = !plannedOnly();
      indShowStatus.operating = !on;
      indShowStatus.construction = !on;
      indShowStatus.announced = true;
    }
    syncKey();
    o.redraw();
  });
  key.querySelector<HTMLInputElement>('.ind-q')?.addEventListener('input', (e) => {
    filters.query = (e.target as HTMLInputElement).value;
    syncKey();
    o.redraw();
  });

  function draw(d: IndustryData) {
    // The file is sorted biggest first: bigger plants get the room first, and are drawn on top.
    const list = d.plants.map((p, i) => ({ p, i, cls: sizeClass(p) }));
    group.innerHTML = list
      .map(({ p, cls, i }) => `<g class="ind ind--${p.sector} ind--${p.status}" data-ind="${i}" display="none" tabindex="0" role="button"
          aria-label="${esc(`${p.name} (${PLANT_NAME[p.sector]}, ${STATUS_NAME[p.status]}${p.accuracy === 'approximate' ? ', approximate place' : ''})`)}">${markerSvg(p.sector, RADIUS[cls], p.accuracy === 'approximate')}<text class="ind__name" display="none" dy="0.35em">${esc(shortName(p.name))}</text></g>`)
      .reverse() // smallest drawn first, so the biggest sit on top
      .join('') + '<g class="ind-badges"></g>';
    badgesG = group.querySelector('.ind-badges');
    badgeKey = '';
    const byIndex = new Map<number, SVGGElement>();
    group.querySelectorAll<SVGGElement>('.ind[data-ind]').forEach((el) => byIndex.set(Number(el.dataset.ind), el));
    marks = list.map(({ p, cls, i }) => {
      const [x, y] = project(p.lon, p.lat);
      const el = byIndex.get(i)!;
      return { p, i, x, y, r: RADIUS[cls], cls, el, name: el.querySelector('text')!, w: textWidth(shortName(p.name)) };
    });
    const n = (x: IndSector) => d.plants.filter((p) => p.sector === x).length;
    section.querySelector('.livemap__indsrc')!.innerHTML =
      `Heavy industry: ${credit(d)} · ${SECTORS.map((x) => `${SECTOR_NAME[x]} ${n(x)}`).join(', ')} plants`;
    syncKey();
    o.redraw();
  }

  /** One badge per state for the plants that pass the filters; redrawn only when the filters change. */
  function buildBadges() {
    if (!data || !badgesG) return;
    const k = JSON.stringify([indShowSector, indShowStatus, filters]);
    if (k === badgeKey) return;
    badgeKey = k;
    const byState = new Map<string, Mark[]>();
    for (const m of marks) if (m.p.st && shown(m.p)) byState.set(m.p.st, [...(byState.get(m.p.st) ?? []), m]);
    badges = [...byState].map(([st, ms]) => {
      // First try the capacity-weighted middle of the state's plants, then the biggest plants' own places.
      const wsum = ms.reduce((a, m) => a + Math.max(m.p.size, 0.2), 0);
      const mid: [number, number] = [
        ms.reduce((a, m) => a + m.x * Math.max(m.p.size, 0.2), 0) / wsum,
        ms.reduce((a, m) => a + m.y * Math.max(m.p.size, 0.2), 0) / wsum,
      ];
      const text = String(ms.length);
      return { st, el: null as unknown as SVGGElement, cands: [mid, ...ms.slice(0, 8).map((m): [number, number] => [m.x, m.y])], text, w: 20 + textWidth(text, 700) };
    });
    badgesG.innerHTML = badges
      .map((b) => {
        const sum = stateSum(byState.get(b.st)!.map((m) => m.p));
        const label = `${getState(b.st)?.name.en ?? b.st}: ${SECTORS.filter((x) => STATUSES.some((s) => sum.count[x][s])).map((x) => `${STATUSES.reduce((a, s) => a + sum.count[x][s], 0)} ${SECTOR_NAME[x].toLowerCase()}`).join(', ')} plants`;
        return `<g class="ind ind-st" data-ind-st="${b.st}" display="none" tabindex="0" role="button" aria-label="${esc(label)}">${badgeSvg(b.text, b.w)}</g>`;
      })
      .join('');
    badgesG.querySelectorAll<SVGGElement>('.ind-st').forEach((el, i) => (badges[i].el = el));
  }

  function ensure() {
    if (!layerOn.industry || requested) return;
    requested = true;
    loadIndustry()
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw(d);
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__indsrc')!.textContent = 'Heavy industry data could not be loaded.';
      });
  }

  function sync() {
    key.hidden = !layerOn.industry;
    ensure();
  }

  /**
   * After every name and every other layer's marker: a plant (or a state badge, zoomed out)
   * shows only where it covers no name, badge, story dot, port, terminal, field, quake or
   * internet sign, and no bigger plant. Its box then goes into dotBoxes, so fire circles
   * (placed after) keep off it.
   */
  function place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; k: number; taken: Boxes; dotBoxes: Boxes; own: Boxes }) {
    const on = !!layerOn.industry;
    const zoomedOut = p.k < BADGES_BELOW;
    if (!on) {
      for (const m of marks) m.el.setAttribute('display', 'none');
      for (const b of badges) b.el.setAttribute('display', 'none');
      return;
    }
    // Markers other layers draw without putting them in the shared grids.
    const rect = svgEl.getBoundingClientRect();
    svgEl.querySelectorAll('.layer-oilgas .og, .layer-earthquakes .eq__c, .net-ic').forEach((el) => {
      if (el.closest('[display="none"]')) return;
      const r = el.getBoundingClientRect();
      if (r.width || r.height) p.own.add(r.left - rect.left, r.top - rect.top, r.right - rect.left, r.bottom - rect.top);
    });
    const free = (b: Box) => b[2] > 0 && b[0] < p.viewW && b[3] > 0 && b[1] < p.viewH && !p.taken.hits(...b) && !p.dotBoxes.hits(...b) && !p.own.hits(...b);
    const placed: Box[] = [];

    // Zoomed out: state badges.
    buildBadges();
    // Map units per screen pixel, to nudge a badge a few pixels off a crowded spot.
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
      } else {
        b.el.setAttribute('display', 'none');
      }
    }

    // Zoomed in: single plants.
    const R = (m: Mark) => m.r + (m.p.accuracy === 'approximate' ? 3 : 1);
    const visible: Mark[] = [];
    for (const m of marks) {
      let show = !zoomedOut && shown(m.p) && p.k >= SHOW_AT[m.cls];
      if (show) {
        const [sx, sy] = p.toScreen(m.x, m.y);
        const r = R(m);
        const box: Box = [sx - r, sy - r, sx + r, sy + r];
        const inner = r * 0.6; // plants may touch each other a little
        show = box[2] > 0 && box[0] < p.viewW && box[3] > 0 && box[1] < p.viewH &&
          !p.taken.hits(...box) && !p.dotBoxes.hits(...box) && !p.own.hits(sx - inner, sy - inner, sx + inner, sy + inner);
        if (show) {
          p.own.add(...box);
          placed.push(box);
          visible.push(m);
        }
      }
      if (show) {
        m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
        m.el.removeAttribute('display');
      } else {
        m.el.setAttribute('display', 'none');
      }
    }
    // Names: only zoomed in, only in free room, bigger plants first.
    const h = NAME_PX + 4;
    for (const m of visible) {
      const [sx, sy] = p.toScreen(m.x, m.y);
      const r = R(m);
      const nameBox = (sd: Side): Box => {
        switch (sd) {
          case 'r': return [sx + r, sy - h / 2, sx + r + 3 + m.w, sy + h / 2];
          case 'l': return [sx - r - 3 - m.w, sy - h / 2, sx - r, sy + h / 2];
          case 't': return [sx - m.w / 2 - 2, sy - r - h, sx + m.w / 2 + 2, sy - r];
          case 'b': return [sx - m.w / 2 - 2, sy + r, sx + m.w / 2 + 2, sy + r + h];
        }
      };
      let side: Side | undefined;
      if (p.k >= NAME_AT[m.cls]) {
        side = (['r', 'l', 'b', 't'] as Side[]).find((sd) => {
          const b = nameBox(sd);
          return b[0] >= 0 && b[2] <= p.viewW && !p.taken.hits(...b) && !p.dotBoxes.hits(...b) && !p.own.hits(...b);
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
          r: [r + 2, 0, 'start'], l: [-r - 2, 0, 'end'], t: [0, -r - h / 2, 'middle'], b: [0, r + h / 2, 'middle'],
        };
        const [x, y, anchor] = pos[side];
        m.name.setAttribute('x', String(x));
        m.name.setAttribute('y', String(y));
        m.name.setAttribute('text-anchor', anchor);
      }
      m.name.removeAttribute('display');
    }
    // Fire circles come after: they keep off the plants and badges.
    for (const b of placed) p.dotBoxes.add(...b);
  }

  const plantOf = (target: Element): IndPlant | null => {
    const el = target.closest('.ind[data-ind]');
    return el && data ? (data.plants[Number(el.getAttribute('data-ind'))] ?? null) : null;
  };
  const badgeOf = (target: Element): string | null => target.closest('.ind-st')?.getAttribute('data-ind-st') ?? null;

  function tip(target: Element): string {
    if (!layerOn.industry || !data) return '';
    const st = badgeOf(target);
    if (st) {
      const el = target.closest('.ind-st')!;
      return `<strong>${esc(getState(st)?.name.en ?? st)}</strong><span>${esc(el.getAttribute('aria-label')!.replace(/^[^:]+:\s*/, ''))} · tap for details</span>`;
    }
    const p = plantOf(target);
    if (!p) return '';
    return `<strong>${esc(p.name)}</strong><span>${esc([PLANT_NAME[p.sector], STATUS_NAME[p.status], headCap(p), where(p)].filter(Boolean).join(' · '))}</span>`;
  }

  const row = (label: string, value: string | number | undefined) =>
    value == null || value === '' ? '' : `<li><span>${label}</span><b>${esc(String(value))}</b></li>`;
  const byStatus = (b?: ByStatus) =>
    b && Object.keys(b).length ? STATUSES.filter((x) => b[x]).map((x) => `${fmt(b[x]!)} (${STATUS_NAME[x].toLowerCase()})`).join(', ') + ' · million tonnes a year' : undefined;

  function details(p: IndPlant): string {
    if (p.sector === 'steel') {
      const units = (p.units?.length ?? 0) > 1
        ? `<p class="ind-sub">Capacity by status</p><ul class="ind-list">${p.units!
          .map((u) => `<li><b>${STATUS_NAME[u.status]}</b>${u.equipment ? ` · ${esc(u.equipment)}` : ''}${u.steelMt ? ` · steel ${fmt(u.steelMt)}` : ''}${u.ironMt ? ` · iron ${fmt(u.ironMt)}` : ''}${u.started ? ` · ${u.started}` : ''}</li>`)
          .join('')}</ul>`
        : '';
      const sources = [
        p.powerSource ? `<li><span>Own power (GEM's words)</span><b>${esc(p.powerSource)}</b></li>` : '',
        p.oreSource ? `<li><span>Iron ore from</span><b>${esc(noIds(p.oreSource))}</b></li>` : '',
        p.coalSource ? `<li><span>Coking coal from</span><b>${esc(noIds(p.coalSource))}</b></li>` : '',
        p.oreMines?.length ? `<li><span>Its iron ore mines (Iron ore mines layer)</span><b>${p.oreMines.map(esc).join(' · ')}</b></li>` : '',
      ].join('');
      return `<ul class="pop__og">
          ${row('Steel capacity', byStatus(p.steelMt))}
          ${row('Iron capacity', byStatus(p.ironMt))}
          ${row('Furnaces', p.equipment)}
          ${row('Products', p.products)}
          ${row('Workers', p.workforce ? fmt(p.workforce) : undefined)}
        </ul>${units}${sources ? `<ul class="ind-src">${sources}</ul>` : ''}`;
    }
    if (p.sector === 'cement') {
      return `<ul class="pop__og">
          ${row('Plant type', p.plantType ? PLANT_TYPE[p.plantType] ?? p.plantType : undefined)}
          ${row('Cement capacity', mtpa(p.cementMt))}
          ${row('Clinker capacity', mtpa(p.clinkerMt))}
          ${row('Cement made (2024-25)', p.productionMt ? `${fmt(p.productionMt)} million tonnes` : undefined)}
          ${row('Kilns', p.kilns)}
          ${row('Kilns planned or being built', p.kilnsDeveloping)}
        </ul>`;
    }
    const caps = p.capacities?.length
      ? `<p class="ind-sub">Capacity (thousand tonnes a year)</p><ul class="ind-list">${p.capacities
        .map((c) => `<li><b>${esc(c.product)}</b>${c.kt ? ` · ${fmt(c.kt)}` : ''} · ${STATUS_NAME[c.status].toLowerCase()}${c.planned && c.status !== 'operating' ? ` · ${c.planned}` : ''}</li>`)
        .join('')}</ul>`
      : '';
    return `<ul class="pop__og">
        ${row('Products', p.chemProducts)}
        ${row('Other products', p.secondary)}
        ${row('Made from', p.feedstock)}
      </ul>${caps}`;
  }

  function nearPower(p: IndPlant): string {
    if (!p.nearPower?.length) return '';
    return `<p class="ind-sub">Power plants within 3 km (Power plants layer)</p><ul class="ind-list">${p.nearPower
      .map((q) => `<li><b>${esc(q.name)}</b> · ${esc(FUEL_NAME[q.fuel] ?? q.fuel)}${q.mw ? ` · ${fmt(q.mw)} MW` : ''} · ${esc(PP_STATUS[q.status] ?? q.status)} · ${fmt(q.km)} km</li>`)
      .join('')}</ul>`;
  }

  function inTheNews(p: IndPlant): string {
    if (o.sample || !o.stories?.length) return '';
    const found = businessStoriesNaming(o.stories, ownerNames(p), 3);
    if (!found.length) return '';
    return `<p class="ind-sub">In the news (owner named in today's business stories)</p>${found.map((s) => businessStoryLine(s, o.lang)).join('')}`;
  }

  function plantCard(p: IndPlant, d: IndustryData, i: number): string {
    const approx = p.accuracy === 'approximate';
    return `<button type="button" class="pop__close" aria-label="Close">×</button>
      <div class="pop__chips"><span>Heavy industry</span><span>Fixed place, not live</span></div>
      <h3 class="ind-head"><svg viewBox="-9 -9 18 18" aria-hidden="true"><g class="ind ind--${p.sector} ind--${p.status}">${markerSvg(p.sector, 7)}</g></svg><span>${esc(p.name)}</span></h3>
      <p class="pop__place">${PLANT_NAME[p.sector]}${where(p) ? ` · ${esc(where(p))}` : ''}</p>
      <ul class="pop__og">
        ${row('Status', STATUS_NAME[p.status])}
        ${row('Owner', p.owner)}
        ${row('Parent company', p.parent)}
        ${row('Owned by government', p.soe === 'Partial' ? 'partly' : p.soe === 'Full' ? 'fully' : p.soe)}
        ${row(p.status === 'operating' ? 'Started' : 'Planned start', p.started)}
      </ul>
      ${details(p)}
      ${nearPower(p)}
      ${inTheNews(p)}
      ${heatCheckable(p) ? `<div data-ind-heat="${i}"></div>` : ''}
      <p class="og-acc${approx ? ' og-acc--approx' : ''}">${approx ? 'Location: approximate, as GEM marks it (the faint outer ring on the map).' : 'Location: exact, as GEM marks it.'}</p>
      ${p.wiki ? `<p>${link(wikiUrl(p.wiki), 'More on GEM.wiki', ' class="og-wiki"')}</p>` : ''}
      ${p.st ? `<p><a class="pop__state" href="#/state/${esc(p.st)}">All heavy industry in ${esc(stateNameOf(p) ?? p.st)} →</a></p>` : ''}
      <p class="pop__note">${CARD_NOTE}</p>
      <div class="pop__meta">${credit(d, p.sector)}</div>`;
  }

  function stateCard(st: string, d: IndustryData): string {
    const mine = d.plants.filter((p) => p.st === st && shown(p));
    const sum = stateSum(mine);
    const name = getState(st)?.name.en ?? st;
    const filtered = !SECTORS.every((x) => indShowSector[x]) || !STATUSES.every((x) => indShowStatus[x]) || filters.bigOnly || !!filters.query.trim();
    return `<button type="button" class="pop__close" aria-label="Close">×</button>
      <div class="pop__chips"><span>Heavy industry</span><span>Fixed places, not live</span></div>
      <h3>${esc(name)}: ${mine.length} ${mine.length === 1 ? 'plant' : 'plants'}</h3>
      ${filtered ? '<p class="pop__place">Only the plants your key switches and search let through.</p>' : ''}
      <ul class="ind-sum">${sectorRows(sum, stateSum(d.plants.filter(shown)))}</ul>
      <p class="ind-sub">Biggest</p>
      <ul class="ind-list">${sum.plants.slice(0, 5).map(plantRow).join('')}</ul>
      <p class="pop__note">Zoom in to see each plant on the map.</p>
      <p><a class="pop__state" href="#/state/${esc(st)}">Open ${esc(name)}'s page →</a></p>
      <div class="pop__meta">${credit(d)}</div>`;
  }

  /** Tap on a plant or a state badge: the card, and the element to mark active. */
  function card(target: Element): { html: string; el: Element | null } | null {
    if (!data || !layerOn.industry) return null;
    const st = badgeOf(target);
    if (st) return { html: stateCard(st, data), el: target.closest('.ind-st') };
    const p = plantOf(target);
    if (!p) return null;
    const i = Number(target.closest('.ind[data-ind]')!.getAttribute('data-ind'));
    if (heatCheckable(p)) {
      // Satellite heat comes from the fires layer's file, loaded only now; the card is in place by then.
      loadFires()
        .then((f) => {
          const slot = section.querySelector<HTMLElement>(`.livemap__pop [data-ind-heat="${i}"]`);
          if (slot) slot.innerHTML = heatLine(p, f);
        })
        .catch((err) => console.error(err));
    }
    return { html: plantCard(p, data, i), el: target.closest('.ind') };
  }

  return { sync, place, tip, card };
}

// ---------- state pages: a "Heavy industry" panel ([data-sd-ind]) ----------

/** The panel's HTML for one state, or '' when the state has no plant. */
export function industryStatePanelHtml(d: IndustryData, code: string): string {
  const mine = d.plants.filter((p) => p.st === code);
  if (!mine.length) return '';
  const sum = stateSum(mine);
  const first = sum.plants.slice(0, 8).map(plantRow).join('');
  const rest = sum.plants.slice(8).map(plantRow).join('');
  return `
    <header class="panel__head"><h2 id="sd-ind">Heavy industry</h2>
      <span class="wpanel__count">${mine.length} ${mine.length === 1 ? 'plant' : 'plants'}</span></header>
    <div class="panel__body indsd">
      <ul class="ind-sum">${sectorRows(sum, stateSum(d.plants))}</ul>
      <h3>Biggest plants</h3>
      <ul class="ind-list">${first}</ul>
      ${rest ? `<details><summary>Show all (${mine.length})</summary><ul class="ind-list">${rest}</ul></details>` : ''}
      <p class="sdash__note">Big steel, cement and chemical plants only (steel: 0.5 million tonnes a year or more). Mt = million tonnes; capacity is what a plant can make, not what it makes. Switch on Heavy industry on the map to see them.</p>
      <p class="sdash__src">${credit(d)}</p>
    </div>`;
}

/** Fills the heavy industry panel on a state page (`[data-sd-ind]`). Safe to call after every render. */
export function fillIndustryStateDash(root: HTMLElement, _lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-ind]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadIndustry()
    .then((d) => {
      if (!panel.isConnected) return;
      const html = industryStatePanelHtml(d, code);
      panel.innerHTML = html;
      panel.hidden = !html;
    })
    .catch((err) => console.error(err));
}
