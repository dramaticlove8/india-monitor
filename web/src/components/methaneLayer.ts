import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatTime, safeUrl } from '../lib/html';
import { t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import { loadCoal } from './coalLayer';
import '../styles/methane.css';

// The "Methane plumes" map layer: places in India where satellites saw a big methane
// plume, from public/data/methane.json (written by pipeline/methane.mjs from UNEP IMEO's
// Methane Alert and Response System data on the Eye on Methane platform, CC BY-NC-SA 4.0).
// One sign per SOURCE (a place where one or more plumes were seen), with its plumes in the card.
// Sharp satellites (EMIT, EnMAP, PRISMA, Landsat, Sentinel-2) tie plumes to sources; coarse
// Sentinel-5P/TROPOMI plumes (pixels of about 7 km) show only on the key's "Rough areas"
// switch, as faint rings 7 km wide, grouped by area. Terms: docs/methane-sources.md.
// The key also has a "Biggest sources" list (tap: the map zooms there and opens the card),
// a "showing N of M" line and a warning when IMEO's file is old.
//
// Look: a pink wisp (a soft tear-drop) that leans the way the wind blew at the latest
// plume, with a small core whose shape tells the sector. Bigger wisp = bigger plume seen.
// liveMap.ts calls place() after names and the other markers (plumes give way to them),
// and tip()/card() for hover and tap ("methane plumes layer").

export type MthSector = 'waste' | 'oilgas' | 'coal' | 'steel' | 'other';

/** [time UTC, satellite index, kg/h or null, kg/h uncertainty or null, wind east m/s, wind north m/s, 1 = notified] */
type PlumeRow = [string, number, number | null, number | null, number | null, number | null, 0 | 1];

export interface MthSource {
  id: string;
  lat: number;
  lon: number;
  st: string;
  district: string;
  offshoreKm?: number;
  sector: MthSector;
  type: string | null;
  persistency: number | null;
  persistencyCat: string | null;
  status: string | null;
  notified: string | null;
  feedback: string | null;
  n: number;
  maxRate: number | null;
  /** Nearest known site from our other layers (GEM trackers), when one is close. */
  site?: { name: string; km: number; layer: 'coal' | 'industry' | 'oilgas'; id?: string; owner?: string };
  plumes: PlumeRow[];
}

/** Coarse plume: [time UTC, lat, lon, kg/h or null, sector index, state code, detected-by index] */
type CoarseRow = [string, number, number, number | null, number, string, number];

export interface MethaneData {
  generatedAt: string;
  sourceFileTime: string | null;
  source: { name: string; dataset: string; url: string; download: string; dictionary: string; terms: string; licence: string; licenceUrl: string };
  changes: string;
  satellites: string[];
  sources: MthSource[];
  sitesSource?: string;
  coarseSectors?: MthSector[];
  coarseInstitutions?: string[];
  coarse?: CoarseRow[];
}

interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}

// ---------- text (this layer's own; the site is English only) ----------

const S = {
  layer: 'Methane plumes',
  chip: 'Satellite estimate',
  waste: 'Waste and landfills',
  oilgas: 'Oil and gas',
  coal: 'Coal mining',
  steel: 'Steel',
  other: 'Other',
  switchHint: 'Tap to hide or show',
  keySize: 'Bigger wisp = bigger plume seen',
  keyWind: 'Tail = the way the wind blew',
  keyOld: 'Pale = no plume in the last year, or possibly stopped',
  note: 'Places in India where satellites saw a big methane plume (UNEP’s Methane Alert and Response System). Each rate is an estimate from one moment, not an average. Signs give way to names and other markers until you zoom in.',
  places: 'places',
  plumesWord: 'plumes',
  loadError: 'Methane data could not be loaded.',
  latest: 'Latest plume',
  rate: 'Estimated rate',
  noRate: 'not estimated',
  biggest: 'Biggest seen',
  satellite: 'Satellite',
  sector: 'Sector',
  sourceType: 'Source',
  count: 'Plumes seen here',
  since: 'since',
  howOften: 'How often (last 6 months)',
  statusNow: 'Status (IMEO)',
  notified: 'Reported by UNEP to government or company',
  feedback: 'Reply received',
  yes: 'yes',
  no: 'no',
  history: 'Plumes, newest first',
  more: 'and {n} more',
  offshore: 'at sea, about {km} km from',
  unit: 'kg/h',
  plusMinus: '±',
  cardNote: 'A satellite estimate of how fast methane was leaking when the picture was taken. It may not show the usual amount. The place is where IMEO puts the source; the cause is not confirmed.',
  credit: 'Data: UNEP IMEO, Eye on Methane (MARS)',
  changed: 'Filtered to India and shortened by India Monitor',
  updated: 'IMEO file of',
  co2e: 'In CO₂ terms',
  co2eValue: '≈ {lo}–{hi} t CO₂e per hour',
  co2eNote: 'CO₂e: methane × 27 to 30, its warming over 100 years compared with CO₂ (IPCC AR6, as given by the US EPA).',
  site: 'Nearest known site',
  siteNear: '{name} ({km} km)',
  siteMine: 'Nearest coal mine',
  siteNearOwner: '{name} ({km} km, {owner})',
  siteOpen: 'Show the mine',
  siteOpenHint: 'Turn on the Coal mines layer to see the mine on the map.',
  siteNearField: 'in or near {name} field ({km} km from its middle)',
  siteCredit: 'Site names: Global Energy Monitor trackers (CC BY 4.0)',
  timeline: 'Plumes over time',
  timelineLabel: '{n} plumes from {from} to {to}; bigger dot = bigger plume',
  showing: 'Showing {shown} of {total} places at this zoom. Zoom in for the rest, or use the list below.',
  showingAll: 'All {total} places shown.',
  top: 'Biggest sources',
  topHint: 'Tap one to go there and open its card.',
  stale: 'IMEO’s file is {days} days old, so newer plumes may be missing.',
  coarse: 'Rough areas (Sentinel-5P)',
  coarseHint: 'Coarse satellite: each ring is an area about 7 km wide, not an exact site',
  coarseLayer: 'Methane: rough area',
  coarseChip: 'Coarse satellite',
  coarseCount: 'Plumes seen in this area',
  coarseDetected: 'Found by',
  sdTitle: 'Methane plumes seen by satellites',
  sdBiggest: 'biggest',
  sdNear: 'near {name}',
  sdLatest: 'latest',
  sdCoarse: 'Also {n} rough-area plumes from the coarse Sentinel-5P satellite since {from} (positions only roughly right).',
  sdNote: 'Places where satellites saw a big methane plume. Each rate is an estimate from one moment, not an average; the cause is not confirmed.',
  sdMore: 'See on the map',
  copernicus: 'Rough areas: contains modified Copernicus Sentinel data ({years}).',
  coarseNote: 'Sentinel-5P/TROPOMI sees methane in pixels about 7 km across, so this is a rough area, not the exact site. Rates are estimates from one moment.',
} as const;
type SKey = keyof typeof S;
const s = (key: SKey): string => S[key];

/** IMEO's source types, in plain words. */
const TYPE: Record<string, string> = {
  Landfill: 'Landfill',
  'Dumping site': 'Waste dumping site',
  'O&G facility (generic)': 'Oil and gas site (equipment not known)',
  'O&G source (generic)': 'Oil and gas source (equipment not known)',
  'Well head': 'Well head',
  'Gathering and boosting facilities': 'Gas gathering and boosting station',
  'Steel Plant': 'Steel plant',
  'Offshore platform': 'Offshore platform',
  'Tank batteries': 'Storage tanks',
  UGS: 'Underground gas storage',
  'Venting shaft': 'Mine ventilation shaft',
  Flare: 'Flare stack',
  Pit: 'Pit',
  'Blowdown stack': 'Blowdown stack',
};
const STATUS: Record<string, string> = {
  Ongoing: 'Ongoing: plume seen in the last 6 months',
  'In review': 'In review: newer clear pictures are being checked',
  Undetermined: 'Not known: no sharp pictures in the last 6 months',
  'Potentially ceased': 'Possibly stopped',
};
const OFTEN: Record<string, string> = {
  persistent: 'Nearly always (over 80% of clear looks)',
  frequent: 'Often (20–80% of clear looks)',
  sporadic: 'Now and then (up to 20% of clear looks)',
  absent: 'Not seen in the last 6 months',
  undetermined: 'Not known (too few clear looks)',
};
const word = (m: Record<string, string>, v: string | null) => (v ? (m[v] ?? v) : undefined);

// ---------- look ----------

const SECTORS: MthSector[] = ['waste', 'oilgas', 'coal', 'steel'];
/** Size class from the biggest plume seen (kg/h): 0 small, 1 middle, 2 big. */
const sizeClass = (r: number | null): 0 | 1 | 2 => (r == null || r < 1500 ? 0 : r < 5000 ? 1 : 2);
const TAIL = [13, 18, 24]; // wisp length in screen pixels
const HALF = [4, 5.2, 6.6]; // wisp half-width at its widest
const CORE = 3;
const YEAR = 365 * 86400_000;
const DAY = 86400_000;
/** IMEO's file older than this many days gets a warning in the key. */
const STALE_DAYS = 60;
/** GWP100 range for methane, IPCC AR6 as given by the US EPA (checked 29 Dec 2026). */
const GWP100 = [27, 30];
/** Coarse plumes are grouped into cells this many degrees wide (about 22 km). */
const CELL_DEG = 0.2;
/** Ring size for a coarse area (km across), the size of a TROPOMI pixel. */
const COARSE_KM = 7;
/** A rough-area ring is never smaller than this on screen (px radius), so it can be seen and tapped. */
const COARSE_MIN_PX = 5;
/** How far (screen pixels) a sign may move off its real spot when a name or marker is there. */
const NUDGE_MAX = 15;
/** Spots tried in turn: the real place, then rings of 7, 11 and 15 px (up first, then around). */
const NUDGES: [number, number][] = [[0, 0]];
for (const r of [7, 11, 15]) for (let a = 0; a < 8; a++) {
  const t = -Math.PI / 2 + (a * Math.PI) / 4;
  NUDGES.push([Math.round(r * Math.cos(t)), Math.round(r * Math.sin(t))]);
}

/** A soft tear-drop from the source (0,0) along +x; the group is rotated to the wind. */
function wispPath(c: 0 | 1 | 2): string {
  const L = TAIL[c];
  const w = HALF[c];
  const f = (n: number) => n.toFixed(1);
  return `M0 ${f(-w * 0.75)}C${f(L * 0.35)} ${f(-w * 1.25)} ${f(L * 0.8)} ${f(-w)} ${f(L)} 0C${f(L * 0.8)} ${f(w)} ${f(L * 0.35)} ${f(w * 1.25)} 0 ${f(w * 0.75)}A${f(w * 0.75)} ${f(w * 0.75)} 0 0 1 0 ${f(-w * 0.75)}Z`;
}
/** Core sign by sector: circle = waste, diamond = oil and gas, square = coal, triangle = steel. */
function coreSvg(sector: MthSector, r = CORE): string {
  const f = (n: number) => n.toFixed(2);
  if (sector === 'oilgas') return `<path class="mth__core" d="M0 ${f(-r * 1.3)}L${f(r * 1.3)} 0L0 ${f(r * 1.3)}L${f(-r * 1.3)} 0Z"/>`;
  if (sector === 'coal') return `<rect class="mth__core" x="${f(-r)}" y="${f(-r)}" width="${f(r * 2)}" height="${f(r * 2)}"/>`;
  if (sector === 'steel') return `<path class="mth__core" d="M0 ${f(-r * 1.35)}L${f(r * 1.25)} ${f(r)}L${f(-r * 1.25)} ${f(r)}Z"/>`;
  return `<circle class="mth__core" r="${f(r)}"/>`;
}
/** Screen angle (degrees) the tail points to: downwind of the latest plume with wind; up-right if none. */
function windAngle(src: MthSource): number {
  const p = src.plumes.find((r) => r[4] != null && r[5] != null && (r[4] !== 0 || r[5] !== 0));
  return p ? (Math.atan2(-(p[5] as number), p[4] as number) * 180) / Math.PI : -45;
}
const isPale = (src: MthSource, now: number) =>
  src.status === 'Potentially ceased' || !src.plumes.length || now - Date.parse(src.plumes[0][0]) > YEAR;

function markSvg(src: MthSource, c: 0 | 1 | 2, angle: number): string {
  return `<g class="mth__wind" transform="rotate(${angle.toFixed(0)})"><path class="mth__wisp" d="${wispPath(c)}"/></g>${coreSvg(src.sector)}`;
}

/** Shown sectors (switches in the key). Kept while the visitor moves between pages. */
export const mthShowSector: Record<MthSector, boolean> = { waste: true, oilgas: true, coal: true, steel: true, other: true };
/** The "Rough areas" switch (coarse Sentinel-5P plumes); off at first. */
export const mthShowCoarse = { on: false };

/** methane.json, fetched once and shared by the map layer and the state page panel. */
let methanePromise: Promise<MethaneData> | null = null;
function loadMethane(): Promise<MethaneData> {
  methanePromise ??= fetch('./data/methane.json').then((r) => {
    if (!r.ok) throw new Error(`methane.json: ${r.status}`);
    return r.json() as Promise<MethaneData>;
  });
  methanePromise.catch(() => {
    methanePromise = null; // try again next time
  });
  return methanePromise;
}

const link = (url: string, text: string, attrs = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${attrs}>${esc(text)} ↗</a>`;
const satName = (v: string | undefined) => (v ? v.replace(/\s+-\s+(.+)$/, ' ($1)') : '–');

/** Key, note and source under the map (shown while the layer is on). */
export function methaneShell(_lang: Lang): string {
  const sw = (x: MthSector) =>
    `<li><button type="button" class="mth-sw" data-mths="${x}" aria-pressed="${mthShowSector[x]}" title="${esc(s('switchHint'))}">
      <svg viewBox="-9 -9 18 18" aria-hidden="true"><g class="mth mth--${x}">${coreSvg(x, 3.4)}</g></svg>${esc(s(x))}</button></li>`;
  const sample = (c: 0 | 1 | 2, pale = false) =>
    `<svg viewBox="-4 -8 26 16" aria-hidden="true"><g class="mth mth--waste${pale ? ' mth--pale' : ''}">${markSvg({ sector: 'waste' } as MthSource, c, 0)}</g></svg>`;
  return `
      <div class="livemap__mth" hidden>
        <span class="livemap__mthhead">${esc(s('layer'))}:</span>
        <ul>${SECTORS.map(sw).join('')}<li><button type="button" class="mth-sw mth-sw--coarse" data-mthcoarse aria-pressed="${mthShowCoarse.on}" title="${esc(s('coarseHint'))}">
          <svg viewBox="-9 -9 18 18" aria-hidden="true"><circle class="mth-coarse__ring" r="6.5"/></svg>${esc(s('coarse'))}</button></li></ul>
        <p class="livemap__mthshow" aria-live="polite"></p>
        <p class="livemap__mthstale" hidden></p>
        <ul class="livemap__mthkey">
          <li>${sample(0)}${sample(2)}${esc(s('keySize'))}</li>
          <li>${esc(s('keyWind'))}</li>
          <li>${sample(1, true)}${esc(s('keyOld'))}</li>
        </ul>
        <p class="livemap__mthnote">${esc(s('note'))}</p>
        <details class="livemap__mthtop"><summary>${esc(s('top'))}</summary><p>${esc(s('topHint'))}</p><ol></ol></details>
        <p class="livemap__mthsrc"></p>
      </div>`;
}

/** Copernicus credit for the coarse Sentinel-5P plumes (its licence asks for this line, with the years). */
function copernicusText(d: MethaneData): string {
  const years = (d.coarse ?? []).map((r) => Number(r[0].slice(0, 4)));
  if (!years.length) return '';
  const a = Math.min(...years);
  const b = Math.max(...years);
  return s('copernicus').replace('{years}', a === b ? String(a) : `${a}–${b}`);
}

function creditHtml(d: MethaneData): string {
  return `${link(d.source.url, s('credit'))} <a href="${esc(safeUrl(d.source.licenceUrl))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(d.source.licence)}</a> · ${esc(s('changed'))}`;
}

export function createMethaneLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
  /** Centre the map on map point (x, y) at zoom k (for the "Biggest sources" list). */
  focus?: (x: number, y: number, k: number) => void;
  /** Open the card for an element, as a tap would. */
  open?: (el: Element) => void;
}) {
  const { section, svgEl, project, lang } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-methane')!;
  const loc = 'en-IN';
  const fmt = (n: number) => n.toLocaleString(loc, { maximumFractionDigits: 0 });
  const day = (isoTime: string) => new Date(isoTime).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  const rateText = (r: number | null, sd: number | null) =>
    r == null ? s('noRate') : `${fmt(r)}${sd ? ` ${s('plusMinus')} ${fmt(sd)}` : ''} ${s('unit')}`;
  /** kg/h of methane → tonnes of CO₂e per hour, as a range (small values keep one decimal). */
  const co2eText = (r: number | null) => {
    if (r == null) return undefined;
    const t1 = (v: number) => (v < 10 ? v.toLocaleString(loc, { maximumFractionDigits: 1 }) : fmt(v));
    return s('co2eValue').replace('{lo}', t1((r * GWP100[0]) / 1000)).replace('{hi}', t1((r * GWP100[1]) / 1000));
  };

  let data: MethaneData | null = null;
  let requested = false;
  type Mark = { src: MthSource; x: number; y: number; c: 0 | 1 | 2; el: SVGGElement; at: SVGGElement; lead: SVGLineElement; dot: SVGCircleElement; dx: number; dy: number };
  let marks: Mark[] = [];
  type Cell = { x: number; y: number; r: number; rows: CoarseRow[]; el: SVGGElement; ring: SVGCircleElement };
  let ringPx = 0; // screen pixels per map unit when the rings were last sized
  let cells: Cell[] = [];
  let coarseGroup: SVGGElement | null = null;
  let lastShow = '';

  // "Show the mine" in a coal source's card: fly to the mine and open its card on the Coal mines layer.
  section.querySelector('.livemap__pop')?.addEventListener('click', (e) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-mthmine]')?.dataset.mthmine;
    if (!id) return;
    loadCoal()
      .then((cd) => {
        const i = cd.mines.findIndex((m) => m.id === id);
        const mine = cd.mines[i];
        if (!mine || mine.lat == null || mine.lon == null) return;
        const [x, y] = o.project(mine.lon, mine.lat);
        o.focus?.(x, y, 8);
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const el = svgEl.querySelector(`.cl-m[data-cm="${i}"]`);
            if (el) o.open?.(el);
          }),
        );
      })
      .catch((err) => console.error(err));
  });

  section.querySelector('.livemap__mth')?.addEventListener('click', (e) => {
    const top = (e.target as Element).closest<HTMLButtonElement>('[data-mthgo]');
    if (top) {
      goTo(Number(top.dataset.mthgo));
      return;
    }
    const cb = (e.target as Element).closest<HTMLButtonElement>('[data-mthcoarse]');
    if (cb) {
      mthShowCoarse.on = !mthShowCoarse.on;
      cb.setAttribute('aria-pressed', String(mthShowCoarse.on));
      showCoarse();
      o.redraw();
      return;
    }
    const b = (e.target as Element).closest<HTMLButtonElement>('.mth-sw');
    if (!b) return;
    const x = b.dataset.mths as MthSector;
    mthShowSector[x] = !mthShowSector[x];
    b.setAttribute('aria-pressed', String(mthShowSector[x]));
    o.redraw();
  });

  const where = (src: MthSource) => {
    const st = getState(src.st);
    const place = [src.district, st ? st.name[lang] : src.st].filter(Boolean).join(', ');
    return src.offshoreKm ? `${s('offshore').replace('{km}', String(src.offshoreKm))} ${place}` : place;
  };
  const typeName = (src: MthSource) => word(TYPE, src.type) ?? s(src.sector);

  function draw(d: MethaneData) {
    const now = Date.now();
    // Sorted biggest first in the file: the biggest get the room first; drawn last so they sit on top.
    const list = d.sources.map((src) => ({ src, c: sizeClass(src.maxRate) }));
    group.innerHTML = list
      .map(({ src, c }, i) => `<g class="mth mth--${src.sector}${isPale(src, now) ? ' mth--pale' : ''}" data-mth="${i}" display="none" tabindex="0" role="button"
          aria-label="${esc(`${s('layer')}: ${typeName(src)}, ${where(src)}`)}"><circle class="mth__true" r="1.6" display="none"/><g class="mth__at"><line class="mth__lead" x1="0" y1="0" x2="0" y2="0" display="none"/>${markSvg(src, c, windAngle(src))}</g></g>`)
      .reverse()
      .join('');
    const byIndex = new Map<number, SVGGElement>();
    group.querySelectorAll<SVGGElement>('.mth').forEach((el) => byIndex.set(Number(el.dataset.mth), el));
    marks = list.map(({ src, c }, i) => {
      const [x, y] = project(src.lon, src.lat);
      const el = byIndex.get(i)!;
      return { src, x, y, c, el, at: el.querySelector<SVGGElement>('.mth__at')!, lead: el.querySelector<SVGLineElement>('.mth__lead')!, dot: el.querySelector<SVGCircleElement>('.mth__true')!, dx: 0, dy: 0 };
    });
    drawCoarse(d);
    // "Biggest sources": the ten with the biggest plume seen (the file is sorted that way).
    section.querySelector('.livemap__mthtop ol')!.innerHTML = d.sources
      .slice(0, 10)
      .map((src, i) => `<li><button type="button" data-mthgo="${i}"><b>${esc(src.maxRate == null ? '–' : rateText(src.maxRate, null))}</b> ${esc(typeName(src))}, ${esc(where(src))}</button></li>`)
      .join('');
    const stale = section.querySelector<HTMLElement>('.livemap__mthstale')!;
    const age = d.sourceFileTime ? Math.floor((Date.now() - Date.parse(d.sourceFileTime)) / DAY) : null;
    stale.hidden = age == null || age <= STALE_DAYS;
    if (!stale.hidden) stale.textContent = s('stale').replace('{days}', String(age));
    const plumes = d.sources.reduce((n, x) => n + x.n, 0);
    section.querySelector('.livemap__mthsrc')!.innerHTML =
      `${esc(s('layer'))}: ${fmt(d.sources.length)} ${esc(s('places'))}, ${fmt(plumes)} ${esc(s('plumesWord'))} · ${creditHtml(d)}` +
      (d.coarse?.length ? ` · ${esc(copernicusText(d))}` : '') +
      (d.sourceFileTime ? ` · ${esc(s('updated'))} ${esc(formatTime(d.sourceFileTime, lang))}` : '');
    o.redraw();
  }

  /** Coarse plumes, grouped by area: a faint ring the size of a TROPOMI pixel (it scales with the map). */
  function drawCoarse(d: MethaneData) {
    coarseGroup?.remove();
    cells = [];
    if (!d.coarse?.length) return;
    const byCell = new Map<string, CoarseRow[]>();
    for (const r of d.coarse) {
      const key = `${Math.round(r[1] / CELL_DEG)}:${Math.round(r[2] / CELL_DEG)}`;
      if (!byCell.has(key)) byCell.set(key, []);
      byCell.get(key)!.push(r);
    }
    // Map units for 7 km at India's middle latitude (projection distortion is small inside India).
    const [ax, ay] = project(80, 22);
    const [bx, by] = project(80, 22 + COARSE_KM / 111.2);
    const r7 = Math.hypot(bx - ax, by - ay) / 2;
    coarseGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    coarseGroup.setAttribute('class', 'mth-coarse');
    coarseGroup.toggleAttribute('hidden', !mthShowCoarse.on);
    group.prepend(coarseGroup);
    ringPx = 0;
    let i = 0;
    for (const rows of byCell.values()) {
      const lat = rows.reduce((a, r) => a + r[1], 0) / rows.length;
      const lon = rows.reduce((a, r) => a + r[2], 0) / rows.length;
      const [x, y] = project(lon, lat);
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('class', 'mth-coarse__cell');
      g.setAttribute('data-mthcell', String(i++));
      g.setAttribute('tabindex', '0');
      g.setAttribute('role', 'button');
      g.setAttribute('aria-label', `${s('coarseLayer')}: ${rows.length} ${s('plumesWord')}`);
      const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      ring.setAttribute('class', 'mth-coarse__ring');
      ring.setAttribute('cx', x.toFixed(2));
      ring.setAttribute('cy', y.toFixed(2));
      g.append(ring);
      coarseGroup.append(g);
      // A busier area gets a slightly bigger ring (up to 1.6 times).
      cells.push({ x, y, r: r7 * Math.min(1.6, 1 + Math.log10(rows.length) * 0.4), rows, el: g, ring });
    }
  }
  function showCoarse() {
    if (coarseGroup) coarseGroup.toggleAttribute('hidden', !(layerOn.methane && mthShowCoarse.on));
  }

  /** "Biggest sources" list: centre the map on the source, then open its card. */
  function goTo(i: number) {
    const m = marks[i];
    if (!m) return;
    o.focus?.(m.x, m.y, 8);
    requestAnimationFrame(() => requestAnimationFrame(() => o.open?.(m.el)));
  }

  function ensure() {
    if (!layerOn.methane || requested) return;
    requested = true;
    loadMethane()
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw(d);
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__mthsrc')!.textContent = s('loadError');
      });
  }

  function sync() {
    section.querySelector<HTMLElement>('.livemap__mth')!.hidden = !layerOn.methane;
    showCoarse();
    ensure();
  }

  /**
   * After every name and every other layer's marker: a source shows only where its core
   * covers no name, badge, story dot, other marker or other methane sign. Most sources are
   * in big cities (landfills), right under a city's name, so when its own spot is taken the
   * sign may move up to NUDGE_MAX screen pixels to the nearest free spot, with a thin line
   * back to the real place. The faint tail may lie over things. Its box then goes into
   * dotBoxes, so later layers (farming, floods, fire circles) keep off it.
   */
  function place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; k: number; taken: Boxes; dotBoxes: Boxes; own: Boxes }) {
    if (!layerOn.methane) {
      for (const m of marks) m.el.setAttribute('display', 'none');
      return;
    }
    // Rough-area rings: true size (7 km) when zoomed in, at least COARSE_MIN_PX on screen.
    if (mthShowCoarse.on && cells.length) {
      const [x0] = p.toScreen(0, 0);
      const [x1] = p.toScreen(100, 0);
      const px = (x1 - x0) / 100;
      if (px > 0 && Math.abs(px - ringPx) > ringPx * 0.01) {
        ringPx = px;
        for (const c of cells) c.ring.setAttribute('r', Math.max(c.r, COARSE_MIN_PX / px).toFixed(3));
      }
    }
    // Markers other layers draw without putting them in the shared grids. Their screen
    // boxes come from a cache (see otherBox), so a redraw does not make the browser lay out
    // the map again just to measure them.
    // (Live lists from each layer's own group: a search of the whole map, over 30,000 SVG
    // elements with all layers on, took about 5 ms a redraw.)
    for (const list of otherLists()) {
      for (let i = 0; i < list.length; i++) {
        const el = list[i];
        if (el.closest('[display="none"], [hidden]')) continue;
        const b = otherBox(el, p);
        if (b) p.own.add(...b);
      }
    }
    const R = CORE + 2;
    const shownBoxes: [number, number, number, number][] = [];
    for (const m of marks) {
      let at: [number, number] | undefined;
      if (mthShowSector[m.src.sector]) {
        const [sx, sy] = p.toScreen(m.x, m.y);
        if (sx > -NUDGE_MAX && sx < p.viewW + NUDGE_MAX && sy > -NUDGE_MAX && sy < p.viewH + NUDGE_MAX) {
          at = NUDGES.find(([dx, dy]) => {
            const b: [number, number, number, number] = [sx + dx - R, sy + dy - R, sx + dx + R, sy + dy + R];
            return b[2] > 0 && b[0] < p.viewW && b[3] > 0 && b[1] < p.viewH && !p.taken.hits(...b) && !p.dotBoxes.hits(...b) && !p.own.hits(...b);
          });
          if (at) {
            const b: [number, number, number, number] = [sx + at[0] - R, sy + at[1] - R, sx + at[0] + R, sy + at[1] + R];
            p.own.add(...b);
            shownBoxes.push(b);
          }
        }
      }
      if (at) {
        m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
        if (m.dx !== at[0] || m.dy !== at[1]) {
          m.dx = at[0];
          m.dy = at[1];
          m.at.setAttribute('transform', `translate(${at[0]},${at[1]})`);
          m.lead.setAttribute('x1', String(-at[0]));
          m.lead.setAttribute('y1', String(-at[1]));
          // Moved off its spot: a line back to it and a small dot on the true place.
          for (const e of [m.lead, m.dot]) {
            if (at[0] || at[1]) e.removeAttribute('display');
            else e.setAttribute('display', 'none');
          }
        }
        m.el.removeAttribute('display');
      } else {
        m.el.setAttribute('display', 'none');
      }
    }
    for (const b of shownBoxes) p.dotBoxes.add(...b);
    // "Showing N of M places": only the sectors switched on count.
    const total = marks.filter((m) => mthShowSector[m.src.sector]).length;
    const text = !marks.length ? '' : shownBoxes.length < total
      ? s('showing').replace('{shown}', fmt(shownBoxes.length)).replace('{total}', fmt(total))
      : s('showingAll').replace('{total}', fmt(total));
    if (text !== lastShow) {
      lastShow = text;
      section.querySelector('.livemap__mthshow')!.textContent = text;
    }
  }

  /**
   * Other layers' markers sit at translate(x,y) in map units and keep one screen size
   * (scale(1/k)). So their screen box = their map point on screen + an offset and size
   * measured once, when the marker first shows; measured again only if it moves. (Any one
   * measurement makes the browser lay out the whole map, about 13 ms with all layers on.)
   */
  let others: HTMLCollectionOf<Element>[] | null = null;
  const otherLists = () => {
    if (others) return others;
    const g = (cls: string) => svgEl.querySelector(`.${cls}`);
    const pairs: [string, string][] = [['layer-oilgas', 'og'], ['layer-earthquakes', 'eq__c'], ['layer-internet', 'net-ic'], ['layer-industry', 'ind__disc']];
    others = pairs.map(([layer, cls]) => (g(layer) ?? svgEl).getElementsByClassName(cls));
    return others;
  };
  type Ref = { tf: string; mx: number; my: number; ox: number; oy: number; hw: number; hh: number };
  const refs = new WeakMap<Element, Ref>();
  const TRANSLATE = /translate\(\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/;
  function otherBox(el: Element, p: { toScreen: (x: number, y: number) => [number, number] }): [number, number, number, number] | null {
    let a: Element | null = el;
    let m: RegExpMatchArray | null = null;
    while (a && a !== svgEl && !(m = (a.getAttribute('transform') ?? '').match(TRANSLATE))) a = a.parentElement;
    if (!m) return null;
    const mx = Number(m[1]);
    const my = Number(m[2]);
    let r = refs.get(el);
    if (!r || r.tf !== m[0]) {
      const rect = svgEl.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      if (!b.width && !b.height) return null;
      const [sx, sy] = p.toScreen(mx, my);
      r = { tf: m[0], mx, my, ox: (b.left + b.right) / 2 - rect.left - sx, oy: (b.top + b.bottom) / 2 - rect.top - sy, hw: b.width / 2, hh: b.height / 2 };
      refs.set(el, r);
    }
    const [sx, sy] = p.toScreen(r.mx, r.my);
    const cx = sx + r.ox;
    const cy = sy + r.oy;
    return [cx - r.hw, cy - r.hh, cx + r.hw, cy + r.hh];
  }

  const sourceOf = (target: Element): MthSource | null => {
    const el = target.closest('.mth[data-mth]');
    return el && data ? (data.sources[Number(el.getAttribute('data-mth'))] ?? null) : null;
  };
  const latestRated = (src: MthSource) => src.plumes.find((r) => r[2] != null);

  function tip(target: Element): string {
    if (!layerOn.methane || !data) return '';
    const cell = cellOf(target);
    if (cell && !sourceOf(target)) {
      const r = cell.rows.find((x) => x[3] != null);
      return `<strong>${esc(s('coarseLayer'))}</strong><span>${esc([`${fmt(cell.rows.length)} ${s('plumesWord')}`, `${s('latest')} ${day(cell.rows[0][0])}`, r ? rateText(r[3], null) : ''].filter(Boolean).join(' · '))}</span>`;
    }
    const src = sourceOf(target);
    if (!src) return '';
    const last = src.plumes[0];
    const rated = latestRated(src);
    return `<strong>${esc(typeName(src))}</strong><span>${esc(
      [where(src), last ? `${s('latest')} ${day(last[0])}` : '', rated ? rateText(rated[2], null) : ''].filter(Boolean).join(' · '),
    )}</span>`;
  }

  const row = (key: SKey, value: string | undefined, attrs = '') =>
    value == null || value === '' ? '' : `<li><span>${esc(s(key))}</span><b${attrs}>${esc(value)}</b></li>`;
  const yn = (v: string | null) => (v === 'Yes' ? s('yes') : v === 'No' ? s('no') : undefined);

  /** One dot per plume on a time line from the first plume's year to today; dot size = rate. */
  function timelineSvg(src: MthSource): string {
    if (src.plumes.length < 2) return '';
    const W = 260;
    const H = 34;
    const times = src.plumes.map((r) => Date.parse(r[0]));
    const y0 = new Date(Math.min(...times)).getUTCFullYear();
    const t0 = Date.UTC(y0, 0, 1);
    const t1 = Math.max(Date.now(), ...times);
    const x = (t: number) => 6 + ((t - t0) / (t1 - t0)) * (W - 12);
    const maxR = Math.max(1, ...src.plumes.map((r) => r[2] ?? 0));
    const ticks: string[] = [];
    for (let yr = y0; Date.UTC(yr, 0, 1) <= t1; yr++) {
      const tx = x(Date.UTC(yr, 0, 1));
      ticks.push(`<line class="mth-tl__tick" x1="${tx.toFixed(1)}" x2="${tx.toFixed(1)}" y1="20" y2="24"/><text class="mth-tl__year" x="${(tx + 2).toFixed(1)}" y="32">${yr}</text>`);
    }
    const dots = src.plumes
      .map((r) => {
        const rr = r[2] == null ? 1.8 : 2 + Math.sqrt(r[2] / maxR) * 4;
        return `<circle class="mth-tl__dot${r[2] == null ? ' mth-tl__dot--norate' : ''}" cx="${x(Date.parse(r[0])).toFixed(1)}" cy="12" r="${rr.toFixed(1)}"/>`;
      })
      .join('');
    const label = s('timelineLabel').replace('{n}', fmt(src.n)).replace('{from}', day(src.plumes[src.plumes.length - 1][0])).replace('{to}', day(src.plumes[0][0]));
    return `<p class="mth-sub">${esc(s('timeline'))}</p><svg class="mth-tl" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}"><line class="mth-tl__axis" x1="6" x2="${W - 6}" y1="22" y2="22"/>${ticks.join('')}${dots}</svg>`;
  }
  const siteText = (src: MthSource) =>
    src.site
      ? s(src.site.layer === 'oilgas' ? 'siteNearField' : src.site.owner ? 'siteNearOwner' : 'siteNear')
          .replace('{name}', src.site.name)
          .replace('{km}', src.site.km.toLocaleString(loc, { maximumFractionDigits: 1 }))
          .replace('{owner}', src.site.owner ?? '')
      : undefined;

  /** Coal sources near a named mine: a button that opens the mine on the Coal mines layer (or a hint to turn it on). */
  const mineLink = (src: MthSource) => {
    if (src.site?.layer !== 'coal' || !src.site.id) return '';
    return layerOn.coal
      ? `<button type="button" class="wpanel__map mth-mine" data-mthmine="${esc(src.site.id)}">${esc(s('siteOpen'))} →</button>`
      : `<p class="mth-sub">${esc(s('siteOpenHint'))}</p>`;
  };

  function sourceCard(src: MthSource, d: MethaneData): string {
    const last = src.plumes[0];
    const first = src.plumes[src.plumes.length - 1];
    const rated = latestRated(src);
    const sat = (r: PlumeRow | undefined) => (r ? satName(d.satellites[r[1]]) : undefined);
    const SHOW = 8;
    const hist = src.plumes.length > 1
      ? `<p class="mth-sub">${esc(s('history'))}</p><ul class="mth-list">${src.plumes
        .slice(0, SHOW)
        .map((r) => `<li><b>${esc(day(r[0]))}</b> · ${esc(rateText(r[2], null))} · <span lang="en">${esc(sat(r) ?? '')}</span></li>`)
        .join('')}${src.plumes.length > SHOW ? `<li>${esc(s('more').replace('{n}', fmt(src.plumes.length - SHOW)))}</li>` : ''}</ul>`
      : '';
    const notifiedShown = src.notified === 'Yes' || src.notified === 'No';
    return `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips"><span>${esc(s('layer'))}</span><span>${esc(s('chip'))}</span></div>
      <h3 class="mth-head"><svg viewBox="-7 -9 26 18" aria-hidden="true"><g class="mth mth--${src.sector}">${markSvg(src, sizeClass(src.maxRate), windAngle(src))}</g></svg><span>${esc(typeName(src))}</span></h3>
      <p class="pop__place">${esc(where(src))}</p>
      <ul class="pop__og">
        ${row(src.site?.layer === 'coal' ? 'siteMine' : 'site', siteText(src))}
        ${row('latest', last ? day(last[0]) : undefined)}
        ${row('rate', last ? rateText(last[2], last[3]) : undefined)}
        ${rated && rated !== last ? row('rate', `${rateText(rated[2], rated[3])} (${day(rated[0])})`) : ''}
        ${row('co2e', co2eText(rated?.[2] ?? null))}
        ${row('satellite', sat(last), ' lang="en"')}
        ${row('sector', s(src.sector))}
        ${row('count', `${fmt(src.n)}${first && src.n > 1 ? ` · ${s('since')} ${day(first[0])}` : ''}`)}
        ${src.n > 1 && src.maxRate != null ? row('biggest', rateText(src.maxRate, null)) : ''}
        ${row('howOften', word(OFTEN, src.persistencyCat))}
        ${row('statusNow', word(STATUS, src.status))}
        ${notifiedShown ? row('notified', yn(src.notified)) : ''}
        ${notifiedShown && (src.feedback === 'Yes' || src.feedback === 'No') ? row('feedback', yn(src.feedback)) : ''}
      </ul>
      ${mineLink(src)}
      ${timelineSvg(src)}
      ${hist}
      <p class="pop__note">${esc(s('cardNote'))}${rated ? ` ${esc(s('co2eNote'))}` : ''}</p>
      <div class="pop__meta">${creditHtml(d)}${d.sourceFileTime ? ` · ${esc(s('updated'))} ${esc(formatTime(d.sourceFileTime, lang))}` : ''}${src.site ? ` · ${esc(s('siteCredit'))}` : ''}</div>`;
  }

  /** Tap on a rough area: its coarse plumes, newest first. */
  function cellCard(cell: Cell, d: MethaneData): string {
    const rows = cell.rows;
    const last = rows[0];
    const first = rows[rows.length - 1];
    const sectors = [...new Set(rows.map((r) => d.coarseSectors?.[r[4]] ?? 'other'))].map((x) => s(x)).join(', ');
    const by = [...new Set(rows.map((r) => d.coarseInstitutions?.[r[6]] ?? '–'))].join(', ');
    const st = getState(last[5]);
    const rated = rows.find((r) => r[3] != null);
    const maxR = Math.max(...rows.map((r) => r[3] ?? 0));
    const SHOW = 8;
    const list = rows
      .slice(0, SHOW)
      .map((r) => `<li><b>${esc(day(r[0]))}</b> · ${esc(rateText(r[3], null))}</li>`)
      .join('');
    return `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips"><span>${esc(s('layer'))}</span><span>${esc(s('coarseChip'))}</span></div>
      <h3 class="mth-head"><svg viewBox="-9 -9 18 18" aria-hidden="true"><circle class="mth-coarse__ring" r="6.5"/></svg><span>${esc(s('coarseLayer'))}</span></h3>
      <p class="pop__place">${esc(st ? st.name[lang] : last[5])}</p>
      <ul class="pop__og">
        ${row('latest', day(last[0]))}
        ${row('rate', rated ? `${rateText(rated[3], null)}${rated !== last ? ` (${day(rated[0])})` : ''}` : undefined)}
        ${row('co2e', co2eText(rated?.[3] ?? null))}
        ${row('sector', sectors)}
        ${row('coarseCount', `${fmt(rows.length)}${rows.length > 1 ? ` · ${s('since')} ${day(first[0])}` : ''}`)}
        ${rows.length > 1 && maxR ? row('biggest', rateText(maxR, null)) : ''}
        ${row('coarseDetected', by, ' lang="en"')}
      </ul>
      ${rows.length > 1 ? `<p class="mth-sub">${esc(s('history'))}</p><ul class="mth-list">${list}${rows.length > SHOW ? `<li>${esc(s('more').replace('{n}', fmt(rows.length - SHOW)))}</li>` : ''}</ul>` : ''}
      <p class="pop__note">${esc(s('coarseNote'))}${rated ? ` ${esc(s('co2eNote'))}` : ''}</p>
      <div class="pop__meta">${creditHtml(d)} · ${esc(copernicusText(d))}${d.sourceFileTime ? ` · ${esc(s('updated'))} ${esc(formatTime(d.sourceFileTime, lang))}` : ''}</div>`;
  }
  const cellOf = (target: Element): Cell | null => {
    const el = target.closest('[data-mthcell]');
    return el && mthShowCoarse.on ? (cells[Number(el.getAttribute('data-mthcell'))] ?? null) : null;
  };

  /** Tap on a source: the card, and the element to mark active. */
  function card(target: Element): { html: string; el: Element | null } | null {
    if (!data || !layerOn.methane) return null;
    const src = sourceOf(target);
    if (src) return { html: sourceCard(src, data), el: target.closest('.mth') };
    const cell = cellOf(target);
    return cell ? { html: cellCard(cell, data), el: cell.el } : null;
  }

  return { sync, place, tip, card };
}

/**
 * State page panel (stateDash.ts data-sd-mth): the state's methane sources, biggest first,
 * and how many coarse plumes it had. Stays hidden when the state has none.
 * main.ts calls it ("methane plumes layer"); "See on the map" switches the layer on.
 */
export function fillMethaneStateDash(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-mth]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadMethane()
    .then((d) => {
      if (!panel.isConnected) return;
      const list = d.sources.filter((x) => x.st === code);
      const coarse = (d.coarse ?? []).filter((r) => r[5] === code);
      if (!list.length && !coarse.length) return;
      const loc = 'en-IN';
      const fmt = (n: number) => n.toLocaleString(loc, { maximumFractionDigits: 0 });
      const day = (isoTime: string) => new Date(isoTime).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
      const now = Date.now();
      const SHOW = 8;
      const row = (src: MthSource) => {
        const name = word(TYPE, src.type) ?? s(src.sector);
        const site = src.site ? ` · ${s('sdNear').replace('{name}', src.site.name)}` : '';
        const bits = [src.district, src.plumes[0] ? `${s('sdLatest')} ${day(src.plumes[0][0])}` : '', src.maxRate != null ? `${s('sdBiggest')} ${fmt(src.maxRate)} ${s('unit')}` : '']
          .filter(Boolean)
          .join(' · ');
        return `<li class="mth-sd__row"><svg viewBox="-7 -9 26 18" aria-hidden="true"><g class="mth mth--${src.sector}${isPale(src, now) ? ' mth--pale' : ''}">${markSvg(src, sizeClass(src.maxRate), windAngle(src))}</g></svg>
          <b>${esc(name)}${esc(site)}</b><span>${esc(bits)}</span></li>`;
      };
      const coarseLine = coarse.length
        ? `<p class="sdash__note">${esc(s('sdCoarse').replace('{n}', fmt(coarse.length)).replace('{from}', day(coarse[coarse.length - 1][0])))}</p>`
        : '';
      panel.innerHTML = `
        <header class="panel__head"><h2 id="sd-mth">${esc(s('sdTitle'))}</h2><span class="wpanel__count">${list.length}</span></header>
        <div class="panel__body mth-sd">
          ${list.length ? `<ul class="mth-sd__list">${list.slice(0, SHOW).map(row).join('')}</ul>` : ''}
          ${list.length > SHOW ? `<p class="sdash__note">${esc(s('more').replace('{n}', fmt(list.length - SHOW)))}</p>` : ''}
          ${coarseLine}${coarse.length ? `<p class="sdash__note">${esc(copernicusText(d))}</p>` : ''}
          <p class="sdash__note">${esc(s('sdNote'))}</p>
          <p class="sdash__src">${creditHtml(d)}${d.sourceFileTime ? ` · ${esc(s('updated'))} ${esc(formatTime(d.sourceFileTime, lang))}` : ''}</p>
          <button type="button" class="wpanel__map" data-action="show-methane">${esc(s('sdMore'))} →</button>
        </div>`;
      panel.hidden = false;
    })
    .catch((err) => console.error(err));
}
