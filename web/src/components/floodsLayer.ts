import { feature } from 'topojson-client';
import { geoContains } from 'd3-geo';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatTime, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/floods.css';

// Floods and cyclones layer: cyclone tracks, forecast cones and wind areas, and flood events,
// from GDACS (EU Joint Research Centre, CC BY 4.0), plus official flood, avalanche, landslide and
// coast (INCOIS high wave / swell surge) alerts from SACHET (NDMA), shaded by district.
// Data: web/public/data/floods.json and floods-history.json, written by pipeline/floods.mjs.
// Terms and credit: docs/flood-sources.md.
//
// Look (different from every other layer): sky-blue cones and wind areas, a white-and-blue track
// (solid = past, dashed = forecast, with forecast times), the spinning two-armed cyclone sign at its
// position now, wave signs for flood events, and patterned districts under an alert: blue stripes
// (flood), white stripes the other way (avalanche), brown dots (landslide), teal waves (coast).
// A thicker outline means the issuer called the alert more severe. Markers give way to names and
// other markers: they are placed late, a small dot where a full sign has no room; only the
// cyclone's sign is always shown (under the labels).
//
// The site is English only (rule 12); issued alerts are shown in the language they were issued in.
// liveMap.ts, main.ts, statusBar.ts and stateDash.ts call this file at a few marked spots ("floods").

interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}

type GdacsLevel = 'Green' | 'Orange' | 'Red';

export interface FloodCyclone {
  id: number;
  episode: number;
  name?: string;
  alert?: GdacsLevel;
  description: string;
  from?: string;
  to?: string;
  updated?: string;
  current: boolean;
  countries?: string;
  severityKmh?: number;
  severityText?: string;
  population?: string;
  url: string;
  segments: { c: [number, number][]; cat?: string; forecast: boolean }[];
  track: { lon: number; lat: number; t: string; forecast: boolean }[];
  cone: [number, number][][];
  wind: { kmh: number; rings: [number, number][][] }[];
  pos: { lon: number; lat: number; t?: string };
  /** States with a district inside the cone or a wind area, or near a forecast point (worked out by our job). */
  states?: string[];
}

export interface FloodEvent {
  id: number;
  episode: number;
  alert?: GdacsLevel;
  title: string;
  description: string;
  from?: string;
  to?: string;
  updated?: string;
  current: boolean;
  countries?: string;
  population?: string;
  lat: number;
  lon: number;
  url: string;
  /** For a flood in India: states with a district within 150 km of its centre. */
  states?: string[];
}

interface IssuedText { en?: string; hi?: string }
type Box = [number, number, number, number];

export type HazardKind = 'flood' | 'avalanche' | 'landslide' | 'coast';

export interface FloodAlert {
  /** Missing in files from before avalanche/landslide alerts were added: flood. */
  kind?: HazardKind;
  id: string;
  severity?: string;
  event: IssuedText;
  text: IssuedText;
  description?: IssuedText;
  instruction?: IssuedText;
  issuedBy: string;
  url: string;
  issuedAt: string;
  validFrom: string;
  expiresAt: string;
  areaDesc?: string;
  districts: [string, string][];
  unmappedDistricts?: string[];
}

export interface FloodsData {
  generatedAt: string;
  sample: boolean;
  sources: {
    gdacs: { name: string; url: string; licence: string; licenceUrl: string; terms: string; ok: boolean };
    sachet: { name: string; url: string; ok: boolean };
  };
  cyclones: FloodCyclone[];
  floods: FloodEvent[];
  alerts: FloodAlert[];
}

export interface FloodsHistory {
  /** GDACS events are complete from this IST day on. */
  since: string;
  /** SACHET alerts are complete from this IST day on. */
  alertsSince: string;
  updated: string;
  cyclones: { id: number; name?: string; first: string; last: string; alert?: GdacsLevel; maxKmh?: number; states?: string[] }[];
  floods: { id: number; countries?: string; first: string; last: string; alert?: GdacsLevel; states?: string[] }[];
  alerts: { id: string; kind: HazardKind; day: string; states: string[]; districts: number }[];
}

type DistrictsFile = {
  labels: [name: string, state: string, lon: number, lat: number][];
  topo: Topology<{ districts: GeometryCollection<{ st: string }> }>;
};

// ---------- text (this layer's own; the site is English only)

const S = {
  layer: 'Floods and cyclones',
  eu: 'European Union',
  keyNow: 'Cyclone now',
  keyPast: 'Path so far',
  keyForecast: 'Forecast path (with times, IST)',
  keyCone: 'Forecast cone (may go anywhere inside)',
  keyWind: 'Winds 60 / 90 / 120 km/h+',
  keyFlood: 'Flood event (GDACS)',
  keyAlert: 'Official flood alert (SACHET)',
  keyAvalanche: 'Official avalanche alert (SACHET)',
  keyLandslide: 'Official landslide alert (SACHET)',
  keyCoast: 'High waves or swell surge on the coast (INCOIS, via SACHET)',
  keySeverity: 'Thicker outline = more severe (the issuer’s word: Minor, Moderate, Severe, Extreme)',
  none: 'No active cyclone, flood, avalanche, landslide or coast alert near India right now.',
  note: 'Cyclone paths and wind areas are automatic GDACS estimates, not official warnings. Follow IMD and your state’s warnings (Weather layer).',
  loadError: 'Floods and cyclones could not be loaded.',
  old: 'old data',
  failed: '{src} could not be read on the last run; showing the run before.',
  cyclone: 'Cyclone',
  flood: 'Flood',
  avalanche: 'Avalanche',
  landslide: 'Landslide',
  coast: 'Coast: high waves',
  automatic: 'Automatic estimate',
  official: 'Official alert',
  level: 'GDACS level',
  levelGreen: 'Green (small impact expected)',
  levelOrange: 'Orange (medium impact expected)',
  levelRed: 'Red (big impact expected)',
  maxWind: 'Strongest wind',
  imdScale: 'On IMD’s scale, about',
  imdNote: 'Our reading of GDACS’s wind speed on IMD’s scale; IMD measures wind differently (3-minute average), so its own category may differ.',
  position: 'Position',
  from: 'From',
  to: 'Last update covers to',
  countries: 'Countries',
  reaches: 'Forecast cone or winds reach (parts of)',
  nearStates: 'Near (within 150 km)',
  asGiven: 'GDACS summary (as given)',
  report: 'GDACS report',
  forecastPoint: 'Forecast position',
  forecastTimes: 'Forecast positions for',
  pastPoint: 'Position then',
  cycloneNote: 'Worked out automatically by GDACS from storm forecasts; not checked by experts and not an official warning. For warnings, follow IMD and your state disaster authority.',
  floodNote: 'GDACS adds flood events by hand from agency and news reports. The sign marks the middle of the area, not the flooded land.',
  district: 'district',
  issuedBy: 'Issued by',
  validTo: 'Valid until',
  severity: 'Severity (as issued)',
  areaText: 'Area (as issued)',
  officialLink: 'Official alert',
  onlyHi: 'Issued in Hindi only',
  alertNote: 'Shown exactly as issued, until it ends. Districts not on our map are listed in the alert.',
  notOnMap: 'Also covers (not on our map)',
  coastNoDistricts: 'Coast alerts without districts (not drawn):',
  // Near me
  nearBtn: 'Alerts near me',
  nearFinding: 'Finding your district…',
  nearNoSupport: 'This browser cannot share its location.',
  nearDenied: 'Location not allowed, so we cannot find your district.',
  nearFail: 'Your location could not be found. Try again.',
  nearWait: 'Still loading; try again in a moment.',
  nearOutside: 'You seem to be outside the districts on our map.',
  nearNone: 'no flood, avalanche, landslide or coast alert now',
  nearCyclone: 'Cyclone {name} is about {km} km away',
  nearInCone: 'you are inside its forecast cone',
  nearPrivacy: 'Your location is used only on this device; it is never sent or saved.',
  // Season history
  seasonEvents: 'Since {d}: {c} · {f} in India',
  seasonAlerts: 'Alerts since {d}: {list}',
  seasonSince: 'Since {d}',
  // State page panel
  sdTitle: 'Floods and cyclones',
  sdNone: 'No cyclone, flood, avalanche, landslide or coast alert for this state right now.',
  sdSeason: 'Seen in this state',
  sdMore: 'See on the map',
  sdIn: 'in',
  until: 'until',
  // Status bar
  statusCyclone: 'Cyclone {name}',
  statusHeading: 'heading for',
} as const;
type Key = keyof typeof S;
const tr = (k: Key) => S[k];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const KIND_WORD: Record<HazardKind, [string, string]> = {
  flood: ['flood alert', 'flood alerts'],
  avalanche: ['avalanche alert', 'avalanche alerts'],
  landslide: ['landslide alert', 'landslide alerts'],
  coast: ['coast alert', 'coast alerts'],
};
const kindCount = (n: number, k: HazardKind) => plural(n, ...KIND_WORD[k]);
const KINDS: HazardKind[] = ['flood', 'avalanche', 'landslide', 'coast'];

const kindOf = (a: { kind?: HazardKind }): HazardKind => a.kind ?? 'flood';
const KIND_KEY: Record<HazardKind, Key> = { flood: 'keyAlert', avalanche: 'keyAvalanche', landslide: 'keyLandslide', coast: 'keyCoast' };
const KIND_NAME: Record<HazardKind, Key> = { flood: 'flood', avalanche: 'avalanche', landslide: 'landslide', coast: 'coast' };
const LEVEL_KEY: Record<GdacsLevel, Key> = { Green: 'levelGreen', Orange: 'levelOrange', Red: 'levelRed' };
const levelOf = (a?: string): GdacsLevel => (a === 'Red' || a === 'Orange' ? a : 'Green');
/** CAP severity words, as issued; the outline gets thicker with them. */
const SEV_RANK: Record<string, number> = { minor: 1, moderate: 2, severe: 3, extreme: 4 };
const sevRank = (a: FloodAlert) => SEV_RANK[(a.severity ?? '').toLowerCase()] ?? 0;
const SIGN_R = 10; // cyclone sign radius (screen px)
const WAVE_R = 7; // flood sign radius
const DOT_R = 2.6; // small dot when a sign has no room
const HAZ_R = 6.5; // avalanche / landslide / coast sign radius
const NAME_PX = 11;
const TIME_PX = 10;
const HOUR = 3600_000;

/**
 * IMD's cyclone scale (km/h from its knot bands). GDACS gives a 1-minute wind, IMD uses a
 * 3-minute average, so this is only "about" (said so in the card).
 */
export function imdCategory(kmh?: number): string | null {
  if (!kmh) return null;
  if (kmh >= 222) return 'Super Cyclonic Storm';
  if (kmh >= 167) return 'Extremely Severe Cyclonic Storm';
  if (kmh >= 118) return 'Very Severe Cyclonic Storm';
  if (kmh >= 89) return 'Severe Cyclonic Storm';
  if (kmh >= 62) return 'Cyclonic Storm';
  if (kmh >= 50) return 'Deep Depression';
  if (kmh >= 31) return 'Depression';
  return 'Low pressure area';
}

const link = (url: string, text: string, extra = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${extra}>${esc(text)} ↗</a>`;
const num = (n: number) => Math.round(n).toLocaleString('en-IN');
/** Issued text in English when there is one, else as issued in Hindi (with its lang attribute). */
function issued(x: IssuedText | undefined): { text: string; lang: Lang } | null {
  if (!x) return null;
  if (x.en) return { text: x.en, lang: 'en' };
  if (x.hi) return { text: x.hi, lang: 'hi' };
  return null;
}
const issuedHtml = (x: IssuedText | undefined) => {
  const v = issued(x);
  return v ? `<span lang="${v.lang}">${esc(v.text)}</span>` : '';
};
const stateName = (code: string) => {
  const s = getState(code);
  return s ? pick(s.name, 'en') : code;
};
/** "Tue 17:30" in IST, for forecast points. */
const shortTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).replace(',', '');
/** "28 Sep" from an IST day. */
const dayName = (day: string) => new Date(`${day}T12:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

function kmBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}
function inRing([x, y]: [number, number], ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(s: string, px = NAME_PX): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return s.length * px * 0.6;
  measureCtx.font = `700 ${px}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(s).width);
}

// ---------- shared files (the map, the state pages and the status bar use the same copies)

let floodsFile: Promise<FloodsData> | null = null;
export function loadFloods(): Promise<FloodsData> {
  floodsFile ??= fetch('./data/floods.json').then((r) => {
    if (!r.ok) throw new Error(`floods.json: ${r.status}`);
    return r.json() as Promise<FloodsData>;
  });
  floodsFile.catch(() => (floodsFile = null)); // allow a retry next time
  return floodsFile;
}
let historyFile: Promise<FloodsHistory> | null = null;
export function loadFloodsHistory(): Promise<FloodsHistory> {
  historyFile ??= fetch('./data/floods-history.json').then((r) => {
    if (!r.ok) throw new Error(`floods-history.json: ${r.status}`);
    return r.json() as Promise<FloodsHistory>;
  });
  historyFile.catch(() => (historyFile = null));
  return historyFile;
}
type Districts = { labels: DistrictsFile['labels']; fc: FeatureCollection<Geometry, { st: string }> };
let districtsFile: Promise<Districts> | null = null;
function loadDistricts(): Promise<Districts> {
  districtsFile ??= fetch('./data/india-districts.json')
    .then((r) => {
      if (!r.ok) throw new Error(`india-districts.json: ${r.status}`);
      return r.json() as Promise<DistrictsFile>;
    })
    .then((d) => ({ labels: d.labels, fc: feature(d.topo, d.topo.objects.districts) as FeatureCollection<Geometry, { st: string }> }));
  districtsFile.catch(() => (districtsFile = null));
  return districtsFile;
}

const activeAlerts = (d: FloodsData, now = Date.now()) => d.alerts.filter((a) => Date.parse(a.expiresAt) > now);
/** A cyclone counts as live when GDACS still lists it as current and our file is fresh. */
const liveCyclones = (d: FloodsData, now = Date.now()) =>
  d.cyclones.filter((c) => c.current && (d.sample || now - Date.parse(d.generatedAt) < 6 * HOUR));

// ---------- signs

/** The two-armed cyclone sign (northern hemisphere: arms turn anticlockwise). */
function cycloneGlyph(): string {
  return `<circle class="fl-c__disc" r="9.5"/><g class="fl-c__spin"><circle class="fl-c__arms" r="3.2"/><path class="fl-c__arms" d="M3.2 0A6.6 6.6 0 0 0-3.3-5.7M-3.2 0A6.6 6.6 0 0 0 3.3 5.7"/></g><circle class="fl-c__eye" r="1.4"/>`;
}
/** A snow-capped mountain: avalanche alert. */
function avalancheGlyph(): string {
  return `<circle class="fl-h__disc fl-h__disc--avalanche" r="${HAZ_R}"/><path class="fl-h__av" d="M-5 3.6L-1.2-3.4L1.1 0.4L2.5-1.6L5.2 3.6Z"/><path class="fl-h__snow" d="M-2.6-0.9L-1.2-3.4L0.2-0.9L-0.6-1.5L-1.2-0.8L-1.8-1.5Z"/>`;
}
/** A slope with falling rocks: landslide alert. */
function landslideGlyph(): string {
  return `<circle class="fl-h__disc fl-h__disc--landslide" r="${HAZ_R}"/><path class="fl-h__ls" d="M-5 3.8L3.6-4V3.8Z"/><circle class="fl-h__rock" cx="-3.4" cy="0.2" r="1.1"/><circle class="fl-h__rock" cx="-1.6" cy="-2.2" r="0.8"/>`;
}
/** A breaking wave: coast alert (high waves, swell surge). */
function coastGlyph(): string {
  return `<circle class="fl-h__disc fl-h__disc--coast" r="${HAZ_R}"/><path class="fl-h__co" d="M-4.8 2.6C-3 2.6-2.6-3.6 1-3.6C3.4-3.6 4.4-1.6 3.6-0.4C2.8-1.6 1-1.6 0.6 0C0.2 1.6 1.6 2.6 4.8 2.6Z"/>`;
}
const HAZ_GLYPH = { avalanche: avalancheGlyph, landslide: landslideGlyph, coast: coastGlyph } as const;
type SignKind = keyof typeof HAZ_GLYPH;

/** Two waves in a disc: a flood event. */
function waveGlyph(): string {
  return `<circle class="fl-f__disc" r="${WAVE_R}"/><path class="fl-f__wave" d="M-4.6-0.6q1.15-1.6 2.3 0t2.3 0 2.3 0 2.3 0M-4.6 2.6q1.15-1.6 2.3 0t2.3 0 2.3 0 2.3 0"/>`;
}
const svgIcon = (inner: string, vb = '-9 -9 18 18') => `<svg viewBox="${vb}" aria-hidden="true">${inner}</svg>`;
const alertIcon = (k: HazardKind) =>
  k === 'flood' ? svgIcon('<rect class="fl-d" x="-8" y="-6" width="16" height="12"/>') : svgIcon(`<g class="fl-h fl-h--${k}">${HAZ_GLYPH[k]()}</g>`);

// ---------- key under the map

export function floodsShell(lang: Lang): string {
  void lang; // English only (rule 12)
  const sw = svgIcon;
  return `
      <div class="livemap__fl" hidden>
        <span class="livemap__flhead">${esc(tr('layer'))}:</span>
        <ul>
          <li>${sw(`<g class="fl-c fl-c--key">${cycloneGlyph()}</g>`)}${esc(tr('keyNow'))}</li>
          <li>${sw('<path class="fl-tr fl-tr--key" d="M1 0H21"/>', '0 -4 22 8')}${esc(tr('keyPast'))}</li>
          <li>${sw('<path class="fl-tr fl-tr--fc fl-tr--key" d="M1 0H21"/>', '0 -4 22 8')}${esc(tr('keyForecast'))}</li>
          <li>${sw('<rect class="fl-cone" x="-8" y="-6" width="16" height="12" rx="3"/>')}${esc(tr('keyCone'))}</li>
          <li>${sw('<rect class="fl-w fl-w--60" x="-8" y="-6" width="5.4" height="12"/><rect class="fl-w fl-w--90" x="-2.7" y="-6" width="5.4" height="12"/><rect class="fl-w fl-w--120" x="2.6" y="-6" width="5.4" height="12"/>')}${esc(tr('keyWind'))}</li>
          <li>${sw(`<g class="fl-f fl-f--Green">${waveGlyph()}</g>`)}${esc(tr('keyFlood'))}</li>
          <li>${sw('<rect class="fl-d" x="-8" y="-6" width="16" height="12"/>')}${esc(tr('keyAlert'))}</li>
          <li>${sw(`<g class="fl-h fl-h--avalanche">${avalancheGlyph()}</g>`)}${sw('<rect class="fl-d fl-d--avalanche" x="-8" y="-6" width="16" height="12"/>')}${esc(tr('keyAvalanche'))}</li>
          <li>${sw(`<g class="fl-h fl-h--landslide">${landslideGlyph()}</g>`)}${sw('<rect class="fl-d fl-d--landslide" x="-8" y="-6" width="16" height="12"/>')}${esc(tr('keyLandslide'))}</li>
          <li>${sw(`<g class="fl-h fl-h--coast">${coastGlyph()}</g>`)}${sw('<rect class="fl-d fl-d--coast" x="-8" y="-6" width="16" height="12"/>')}${esc(tr('keyCoast'))}</li>
          <li>${sw('<rect class="fl-sevkey fl-sevkey--1" x="-8" y="-6" width="7" height="12"/><rect class="fl-sevkey fl-sevkey--3" x="1" y="-6" width="7" height="12"/>')}${esc(tr('keySeverity'))}</li>
        </ul>
        <p class="livemap__flnone" hidden>${esc(tr('none'))}</p>
        <p class="livemap__flcoast" hidden></p>
        <p class="livemap__flseason" hidden></p>
        <div class="fl-near">
          <button type="button" class="fl-near__btn" data-fl-near>${esc(tr('nearBtn'))}</button>
          <span class="fl-near__msg" role="status" hidden></span>
        </div>
        <p class="livemap__flnote">${esc(tr('note'))}</p>
        <p class="livemap__flsrc"></p>
      </div>`;
}

function credit(d: FloodsData, which: 'gdacs' | 'sachet' | 'both' = 'both'): string {
  const g = d.sources.gdacs;
  const gd = `${link(g.url, 'GDACS')} (${esc(tr('eu'))}, <a href="${esc(safeUrl(g.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(g.licence)}</a>)`;
  const sa = link(d.sources.sachet.url, 'SACHET, NDMA');
  return which === 'gdacs' ? `<span>${gd}</span>` : which === 'sachet' ? sa : `<span>${gd}</span> · ${sa}`;
}

/** "Since 28 Sep: 4 cyclones · 2 flood events in India" and "Alerts since 25 Dec: 32 avalanche alerts, 1 flood alert". */
function seasonLines(h: FloodsHistory, state?: string): string[] {
  const inState = (s?: string[]) => !state || (s ?? []).includes(state);
  const cyc = h.cyclones.filter((c) => inState(c.states));
  const fl = h.floods.filter((f) => (state ? inState(f.states) : /india/i.test(f.countries ?? '')));
  const al = h.alerts.filter((a) => inState(a.states));
  const lines: string[] = [];
  if (!state) {
    lines.push(tr('seasonEvents').replace('{d}', dayName(h.since)).replace('{c}', plural(cyc.length, 'cyclone')).replace('{f}', plural(fl.length, 'flood event')));
  } else if (cyc.length || fl.length) {
    // Older history rows may lack states, so a state's count of 0 is not shown (it may not be true).
    const parts = [cyc.length ? plural(cyc.length, 'cyclone') : '', fl.length ? plural(fl.length, 'flood event') : ''].filter(Boolean);
    lines.push(`${tr('seasonSince').replace('{d}', dayName(h.since))}: ${parts.join(', ')}`);
  }
  const counts = KINDS.map((k) => ({ k, n: al.filter((a) => kindOf(a) === k).length })).filter((x) => x.n);
  if (counts.length) lines.push(tr('seasonAlerts').replace('{d}', dayName(h.alertsSince)).replace('{list}', counts.map((x) => kindCount(x.n, x.k)).join(', ')));
  return lines;
}

// ---------- the layer

export function createFloodsLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** The map's path generator, for district shapes. */
  path: (f: Feature<Geometry>) => string | null;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
  /** "Alerts near me": centre the map on a projected point at zoom k. */
  focus?: (x: number, y: number, k: number) => void;
}) {
  const { section, svgEl, project } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-floods')!;
  let data: FloodsData | null = null;
  let requested = false;
  let alerts: FloodAlert[] = [];
  let alertsByDistrict = new Map<number, FloodAlert[]>();
  let districtLabels: DistrictsFile['labels'] = [];
  let shownAlertIds: string | null = null;

  type Mark = { kind: 'c' | 'f'; i: number; x: number; y: number; el: SVGGElement; dot: SVGCircleElement; name?: SVGTextElement; w: number };
  let marks: Mark[] = [];
  type TrackDot = { el: SVGCircleElement; x: number; y: number };
  let trackDots: TrackDot[] = [];
  type TimeMark = { x: number; y: number; el: SVGTextElement; w: number };
  let timeMarks: TimeMark[] = [];
  type HazMark = { x: number; y: number; el: SVGGElement; dot: SVGCircleElement; i: number };
  let hazMarks: HazMark[] = [];

  const ring = (r: [number, number][]) => 'M' + r.map(([lon, lat]) => project(lon, lat).map((v) => v.toFixed(1)).join(' ')).join('L') + 'Z';
  const line = (c: [number, number][]) => 'M' + c.map(([lon, lat]) => project(lon, lat).map((v) => v.toFixed(1)).join(' ')).join('L');

  function draw(d: FloodsData) {
    const cyc = d.cyclones;
    const areas = cyc
      .map((c) => [
        ...c.wind.map((w) => `<path class="fl-w fl-w--${w.kmh}" d="${w.rings.map(ring).join('')}"/>`),
        c.cone.length ? `<path class="fl-cone" d="${c.cone.map(ring).join('')}"/>` : '',
      ].join(''))
      .join('');
    const tracks = cyc
      .map((c, i) => {
        const segs = c.segments
          .map((s) => `<path class="fl-tr${s.forecast ? ' fl-tr--fc' : ''} fl-tr--${esc((s.cat ?? '').toLowerCase())}" d="${line(s.c)}"/>`)
          .join('');
        const hit = c.segments.length
          ? `<path class="fl-hit" data-fl="c:${i}" d="${c.segments.map((s) => line(s.c)).join('')}" tabindex="0" role="button" aria-label="${esc(`${tr('cyclone')} ${c.name ?? ''}`)}"/>`
          : '';
        return segs + hit;
      })
      .join('');
    const points = cyc
      .flatMap((c, i) => c.track.map((p, j) => `<circle class="fl-p${p.forecast ? ' fl-p--fc' : ''}" data-fl="p:${i}:${j}" r="2.4"/>`))
      .join('');
    const fcPoints = cyc.flatMap((c) => c.track.filter((p) => p.forecast));
    const times = fcPoints.map((p) => `<text class="fl-t" display="none" dy="0.35em">${esc(shortTime(p.t))}</text>`).join('');
    const signs = [
      ...d.floods.map((f, i) => `<g class="fl-f fl-f--${levelOf(f.alert)}" data-fl="f:${i}" display="none" tabindex="0" role="button" aria-label="${esc(`${tr('flood')}: ${f.countries ?? ''}`)}">${waveGlyph()}<circle class="fl-dot" r="${DOT_R}" display="none"/></g>`),
      ...cyc.map((c, i) => `<g class="fl-c fl-c--${levelOf(c.alert)}" data-fl="c:${i}" display="none" tabindex="0" role="button" aria-label="${esc(`${tr('cyclone')} ${c.name ?? ''}`)}">${cycloneGlyph()}<circle class="fl-dot" r="${DOT_R}" display="none"/></g>`),
    ].join('');
    const names = cyc.map((c) => `<text class="fl-n" display="none" dy="0.35em">${esc(c.name ?? '')}</text>`).join('');
    group.innerHTML = `
      <defs><pattern id="fl-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" class="fl-hatch__bg"/><path d="M0 0V6" class="fl-hatch__line"/></pattern>
        <pattern id="fl-hatch-av" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="6" height="6" class="fl-hatch__bg--av"/><path d="M0 0V6" class="fl-hatch__line--av"/></pattern>
        <pattern id="fl-hatch-ls" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" class="fl-hatch__bg--ls"/><circle cx="3" cy="3" r="1.1" class="fl-hatch__dot--ls"/></pattern>
        <pattern id="fl-hatch-co" width="8" height="5" patternUnits="userSpaceOnUse"><rect width="8" height="5" class="fl-hatch__bg--co"/><path d="M0 3Q2 1 4 3T8 3" class="fl-hatch__line--co"/></pattern></defs>
      <g class="fl-alerts"></g>
      <g class="fl-hz"></g>
      <g class="fl-areas">${areas}</g>
      <g class="fl-tracks">${tracks}</g>
      <g class="fl-points">${points}</g>
      <g class="fl-times">${times}</g>
      <g class="fl-signs">${signs}</g>
      <g class="fl-names">${names}</g>`;

    const pointEls = group.querySelectorAll<SVGCircleElement>('.fl-p');
    trackDots = cyc.flatMap((c) => c.track).map((p, k) => {
      const [x, y] = project(p.lon, p.lat);
      pointEls[k].setAttribute('cx', x.toFixed(1));
      pointEls[k].setAttribute('cy', y.toFixed(1));
      return { el: pointEls[k], x, y };
    });
    const timeEls = group.querySelectorAll<SVGTextElement>('.fl-t');
    timeMarks = fcPoints.map((p, k) => {
      const [x, y] = project(p.lon, p.lat);
      return { x, y, el: timeEls[k], w: textWidth(timeEls[k].textContent ?? '', TIME_PX) };
    });
    const signEls = group.querySelectorAll<SVGGElement>('.fl-signs > g');
    const nameEls = group.querySelectorAll<SVGTextElement>('.fl-n');
    marks = [
      ...d.floods.map((f, i) => ({ kind: 'f' as const, i, at: [f.lon, f.lat] as [number, number] })),
      ...cyc.map((c, i) => ({ kind: 'c' as const, i, at: [c.pos.lon, c.pos.lat] as [number, number] })),
    ].map((m, k) => {
      const [x, y] = project(...m.at);
      const el = signEls[k];
      const name = m.kind === 'c' ? nameEls[m.i] : undefined;
      return { kind: m.kind, i: m.i, x, y, el, dot: el.querySelector<SVGCircleElement>('.fl-dot')!, name, w: name ? textWidth(name.textContent ?? '') : 0 };
    });
    drawAlerts();
    season();
    o.redraw();
  }

  /** Districts under an active SACHET alert, patterned. Redrawn when an alert ends. */
  function drawAlerts() {
    if (!data) return;
    alerts = activeAlerts(data);
    const ids = alerts.map((a) => a.id).join(',');
    if (ids !== shownAlertIds) {
      shownAlertIds = ids;
      const g = group.querySelector<SVGGElement>('.fl-alerts');
      if (g && !alerts.length) {
        g.innerHTML = '';
        group.querySelector('.fl-hz')!.innerHTML = '';
        hazMarks = [];
        alertsByDistrict = new Map();
      } else if (g) {
        loadDistricts()
          .then((dist) => {
            if (!section.isConnected) return;
            const index = new Map(dist.labels.map(([name, st], i) => [`${st}|${name.toLowerCase()}`, i]));
            const by = new Map<number, FloodAlert[]>();
            for (const a of alerts) {
              for (const [st, name] of a.districts) {
                const i = index.get(`${st}|${name.toLowerCase()}`);
                if (i !== undefined) by.set(i, [...(by.get(i) ?? []), a]);
              }
            }
            // One patterned shape per district and hazard (a district can have two: the patterns cross).
            // The outline gets thicker with the issuer's severity word (fl-s--1 … fl-s--4).
            const order: HazardKind[] = ['coast', 'flood', 'landslide', 'avalanche'];
            g.innerHTML = [...by]
              .flatMap(([i, list]) => {
                const kinds = order.filter((k) => list.some((a) => kindOf(a) === k));
                const d = o.path(dist.fc.features[i]) ?? '';
                return kinds.map((k) => {
                  const sev = Math.max(0, ...list.filter((a) => kindOf(a) === k).map(sevRank));
                  return `<path class="fl-d fl-d--${k} fl-s--${sev}" data-fl="d:${i}" d="${d}" tabindex="0" role="button" aria-label="${esc(`${dist.labels[i][0]}: ${tr(KIND_KEY[k])}`)}"/>`;
                });
              })
              .join('');
            // Avalanche, landslide and coast signs at the district's label point (in that order of choice).
            const hz = group.querySelector<SVGGElement>('.fl-hz')!;
            const pickSign = (list: FloodAlert[]): SignKind | null =>
              (['avalanche', 'landslide', 'coast'] as const).find((k) => list.some((a) => kindOf(a) === k)) ?? null;
            const signs = [...by].map(([i, list]) => ({ i, k: pickSign(list) })).filter((x): x is { i: number; k: SignKind } => !!x.k);
            hz.innerHTML = signs
              .map(({ i, k }) => `<g class="fl-h fl-h--${k}" data-fl="d:${i}" display="none" tabindex="0" role="button" aria-label="${esc(`${dist.labels[i][0]}: ${tr(KIND_NAME[k])}`)}">${HAZ_GLYPH[k]()}<circle class="fl-dot fl-dot--${k}" r="${DOT_R}" display="none"/></g>`)
              .join('');
            const els = hz.querySelectorAll<SVGGElement>('.fl-h');
            hazMarks = signs.map(({ i }, n) => {
              const [x, y] = project(dist.labels[i][2], dist.labels[i][3]);
              return { x, y, el: els[n], dot: els[n].querySelector<SVGCircleElement>('.fl-dot')!, i };
            });
            alertsByDistrict = by;
            districtLabels = dist.labels;
            o.redraw();
          })
          .catch((err) => {
            console.error(err);
            shownAlertIds = null;
          });
      }
    }
    sourceLine();
  }

  function sourceLine() {
    if (!data) return;
    const d = data;
    const empty = !d.cyclones.length && !d.floods.length && !alerts.length;
    section.querySelector<HTMLElement>('.livemap__flnone')!.hidden = !empty;
    // Coast alerts that name no district cannot be drawn: listed here with their official link.
    const coastEl = section.querySelector<HTMLElement>('.livemap__flcoast')!;
    const loose = alerts.filter((a) => kindOf(a) === 'coast' && !a.districts.length);
    coastEl.innerHTML = loose.length
      ? `${esc(tr('coastNoDistricts'))} ${loose.map((a) => `${issuedHtml(a.text) || issuedHtml(a.event)}${a.areaDesc ? ` (${esc(a.areaDesc)})` : ''}, ${esc(tr('until'))} ${esc(formatTime(a.expiresAt, 'en'))} ${link(a.url, tr('officialLink'))}`).join(' · ')}`
      : '';
    coastEl.hidden = !loose.length;
    const old = !d.sample && Date.now() - Date.parse(d.generatedAt) > 2 * HOUR;
    const counts = [
      d.cyclones.length ? plural(d.cyclones.length, 'cyclone') : '',
      d.floods.length ? plural(d.floods.length, 'flood event') : '',
      ...KINDS.map((k) => {
        const n = alerts.filter((a) => kindOf(a) === k).length;
        return n ? kindCount(n, k) : '';
      }),
    ].filter(Boolean).join(', ');
    const failed = (['gdacs', 'sachet'] as const).filter((k) => !d.sources[k].ok).map((k) => (k === 'gdacs' ? 'GDACS' : 'SACHET'));
    section.querySelector('.livemap__flsrc')!.innerHTML = [
      `${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(tr('layer'))}${counts ? `: ${esc(counts)}` : ''}`,
      failed.length ? esc(tr('failed').replace('{src}', failed.join(', '))) : '',
      credit(d),
      `${esc(t('updated', 'en'))} ${esc(formatTime(d.generatedAt, 'en'))}${old ? ` · <b class="fl-old">${esc(tr('old'))}</b>` : ''}`,
    ].filter(Boolean).join(' · ');
  }

  /** Season so far, from the history file (counts made by India Monitor). */
  function season() {
    const el = section.querySelector<HTMLElement>('.livemap__flseason');
    if (!el) return;
    loadFloodsHistory()
      .then((h) => {
        if (!section.isConnected) return;
        const lines = seasonLines(h);
        el.textContent = lines.join(' · ');
        el.hidden = !lines.length;
      })
      .catch(() => {
        /* no history yet: no season line */
      });
  }

  const timer = window.setInterval(() => {
    if (!section.isConnected) return window.clearInterval(timer);
    drawAlerts();
  }, 60_000);

  function ensure() {
    if (!layerOn.floods || requested) return;
    requested = true;
    loadFloods()
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw(d);
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__flsrc')!.textContent = tr('loadError');
      });
  }

  function sync() {
    section.querySelector<HTMLElement>('.livemap__fl')!.hidden = !layerOn.floods;
    ensure();
  }

  // ---- Alerts near me: the location is used only here, on this device; it is never sent or saved.
  const nearBtn = section.querySelector<HTMLButtonElement>('[data-fl-near]');
  const nearMsg = section.querySelector<HTMLElement>('.fl-near__msg');
  function sayNear(text: string) {
    if (!nearMsg) return;
    nearMsg.textContent = text;
    nearMsg.hidden = !text;
  }
  nearBtn?.addEventListener('click', () => {
    if (!('geolocation' in navigator)) return sayNear(tr('nearNoSupport'));
    if (!data) return sayNear(tr('nearWait'));
    const d = data;
    nearBtn.disabled = true;
    sayNear(tr('nearFinding'));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lon } = pos.coords;
        loadDistricts()
          .then((dist) => {
            nearBtn.disabled = false;
            if (!section.isConnected) return;
            const i = dist.fc.features.findIndex((f) => geoContains(f, [lon, lat]));
            const parts: string[] = [];
            if (i < 0) {
              parts.push(tr('nearOutside'));
            } else {
              const [name, st] = dist.labels[i];
              const here = activeAlerts(d).filter((a) => a.districts.some(([s, n]) => s === st && n.toLowerCase() === name.toLowerCase()));
              const counts = KINDS.map((k) => ({ k, n: here.filter((a) => kindOf(a) === k).length })).filter((x) => x.n);
              parts.push(`${name} (${stateName(st)}): ${counts.length ? counts.map((x) => kindCount(x.n, x.k)).join(', ') : tr('nearNone')}`);
            }
            for (const c of liveCyclones(d)) {
              const km = Math.round(kmBetween(lat, lon, c.pos.lat, c.pos.lon) / 10) * 10;
              const inCone = c.cone.some((r) => inRing([lon, lat], r));
              parts.push(`${tr('nearCyclone').replace('{name}', c.name ?? '').replace('{km}', num(km))}${inCone ? `; ${tr('nearInCone')}` : ''}`);
            }
            sayNear(`${parts.join('. ')}. ${tr('nearPrivacy')}`);
            if (i >= 0 && o.focus) {
              const [x, y] = project(dist.labels[i][2], dist.labels[i][3]);
              o.focus(x, y, 5);
              // Open the district's card once the map has zoomed, if it has an alert.
              if (alertsByDistrict.has(i)) {
                setTimeout(() => {
                  if (!section.isConnected) return;
                  group.querySelector(`.fl-d[data-fl="d:${i}"]`)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                }, 700);
              }
            }
          })
          .catch(() => {
            nearBtn.disabled = false;
            sayNear(tr('nearWait'));
          });
      },
      (err) => {
        nearBtn.disabled = false;
        sayNear(tr(err.code === err.PERMISSION_DENIED ? 'nearDenied' : 'nearFail'));
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 5 * 60 * 1000 },
    );
  });

  /** Shows or hides one sign; `full` = the whole sign, else a small dot. Returns its screen box. */
  function showSign(m: Mark, p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number }, full: (box: Box) => boolean): Box | null {
    const [sx, sy] = p.toScreen(m.x, m.y);
    const R = m.kind === 'c' ? SIGN_R : WAVE_R;
    if (!layerOn.floods || sx < -R || sx > p.viewW + R || sy < -R || sy > p.viewH + R) {
      m.el.setAttribute('display', 'none');
      return null;
    }
    const isFull = full([sx - R, sy - R, sx + R, sy + R]);
    m.el.querySelectorAll<SVGElement>(':scope > :not(.fl-dot)').forEach((e) => (isFull ? e.removeAttribute('display') : e.setAttribute('display', 'none')));
    if (isFull) m.dot.setAttribute('display', 'none');
    else m.dot.removeAttribute('display');
    m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
    m.el.removeAttribute('display');
    const r = isFull ? R : DOT_R + 1;
    return [sx - r, sy - r, sx + r, sy + r];
  }

  /**
   * Before labels: a cyclone's sign is the one thing this layer must always show, so it
   * reserves its room like a story dot or a port (names then move beside it).
   */
  function reserve(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; k: number; dotBoxes: Boxes }) {
    for (const td of trackDots) td.el.setAttribute('r', (2.4 / p.k).toFixed(2));
    for (const m of marks) {
      if (m.kind !== 'c') continue;
      const box = showSign(m, p, () => true);
      if (box) p.dotBoxes.add(...box);
    }
  }

  /**
   * Late in the placing pass (after every name and other marker): flood signs only where free,
   * else a small dot; cyclone names and forecast times only where free. Signs reserve their room,
   * so later layers (fires) keep off them.
   */
  function place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; k: number; taken: Boxes; dotBoxes: Boxes }) {
    const free = (b: Box) => !p.taken.hits(...b) && !p.dotBoxes.hits(...b);
    for (const m of marks) {
      if (m.kind !== 'f') continue;
      const box = showSign(m, p, free);
      if (box) p.dotBoxes.add(...box);
    }
    // Avalanche, landslide and coast signs: like flood signs, only where free, else a small dot.
    for (const m of hazMarks) {
      const [sx, sy] = p.toScreen(m.x, m.y);
      if (!layerOn.floods || sx < -HAZ_R || sx > p.viewW + HAZ_R || sy < -HAZ_R || sy > p.viewH + HAZ_R) {
        m.el.setAttribute('display', 'none');
        continue;
      }
      const full = free([sx - HAZ_R, sy - HAZ_R, sx + HAZ_R, sy + HAZ_R]);
      m.el.querySelectorAll<SVGElement>(':scope > :not(.fl-dot)').forEach((e) => (full ? e.removeAttribute('display') : e.setAttribute('display', 'none')));
      if (full) m.dot.setAttribute('display', 'none');
      else m.dot.removeAttribute('display');
      m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
      m.el.removeAttribute('display');
      const r = full ? HAZ_R : DOT_R + 1;
      p.dotBoxes.add(sx - r, sy - r, sx + r, sy + r);
    }
    const h = NAME_PX + 4;
    for (const m of marks) {
      if (!m.name) continue;
      const [sx, sy] = p.toScreen(m.x, m.y);
      const R2 = SIGN_R + 2;
      const boxes: Record<string, Box> = {
        r: [sx + R2, sy - h / 2, sx + R2 + m.w + 2, sy + h / 2],
        l: [sx - R2 - m.w - 2, sy - h / 2, sx - R2, sy + h / 2],
        t: [sx - m.w / 2 - 2, sy - R2 - h, sx + m.w / 2 + 2, sy - R2],
        b: [sx - m.w / 2 - 2, sy + R2, sx + m.w / 2 + 2, sy + R2 + h],
      };
      const side = m.el.getAttribute('display') === 'none' ? undefined : ['r', 'l', 't', 'b'].find((sd) => free(boxes[sd]));
      if (!side) {
        m.name.setAttribute('display', 'none');
        continue;
      }
      p.taken.add(...boxes[side]);
      const pos: Record<string, [number, number, string]> = { r: [R2, 0, 'start'], l: [-R2, 0, 'end'], t: [0, -R2 - h / 2, 'middle'], b: [0, R2 + h / 2, 'middle'] };
      const [x, y, anchor] = pos[side];
      m.name.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
      m.name.setAttribute('x', String(x));
      m.name.setAttribute('y', String(y));
      m.name.setAttribute('text-anchor', anchor);
      m.name.removeAttribute('display');
    }
    // Forecast times beside their points, right or left, only where nothing else is.
    const th = TIME_PX + 3;
    const g = 5;
    for (const tm of timeMarks) {
      const [sx, sy] = p.toScreen(tm.x, tm.y);
      const out = !layerOn.floods || sx < 0 || sx > p.viewW || sy < 0 || sy > p.viewH;
      const boxes: Record<string, Box> = {
        r: [sx + g, sy - th / 2, sx + g + tm.w + 2, sy + th / 2],
        l: [sx - g - tm.w - 2, sy - th / 2, sx - g, sy + th / 2],
      };
      const side = out ? undefined : (['r', 'l'] as const).find((sd) => free(boxes[sd]));
      if (!side) {
        tm.el.setAttribute('display', 'none');
        continue;
      }
      p.taken.add(...boxes[side]);
      tm.el.setAttribute('transform', `translate(${tm.x},${tm.y}) ${p.scale}`);
      tm.el.setAttribute('x', String(side === 'r' ? g : -g));
      tm.el.setAttribute('text-anchor', side === 'r' ? 'start' : 'end');
      tm.el.removeAttribute('display');
    }
  }

  // ---------- taps and hover

  type Hit = { kind: 'c'; c: FloodCyclone } | { kind: 'f'; f: FloodEvent } | { kind: 'p'; c: FloodCyclone; p: FloodCyclone['track'][number] } | { kind: 'd'; i: number; list: FloodAlert[] };
  function hitOf(target: Element): Hit | null {
    if (!data || !layerOn.floods) return null;
    const v = target.closest('[data-fl]')?.getAttribute('data-fl');
    if (!v) return null;
    const [k, a, b] = v.split(':');
    if (k === 'c' && data.cyclones[+a]) return { kind: 'c', c: data.cyclones[+a] };
    if (k === 'f' && data.floods[+a]) return { kind: 'f', f: data.floods[+a] };
    if (k === 'p' && data.cyclones[+a]?.track[+b]) return { kind: 'p', c: data.cyclones[+a], p: data.cyclones[+a].track[+b] };
    if (k === 'd' && alertsByDistrict.has(+a)) return { kind: 'd', i: +a, list: alertsByDistrict.get(+a)! };
    return null;
  }

  const levelChip = (a?: string) => `<span class="fl-lv fl-lv--${levelOf(a)}">${esc(tr('level'))}: ${esc(tr(LEVEL_KEY[levelOf(a)]))}</span>`;

  function tip(target: Element): string {
    const h = hitOf(target);
    if (!h) return '';
    if (h.kind === 'c') {
      const cat = imdCategory(h.c.severityKmh);
      return `<strong>${esc(tr('cyclone'))} ${esc(h.c.name ?? '')}</strong><span>${esc(tr(LEVEL_KEY[levelOf(h.c.alert)]))}${h.c.severityKmh ? ` · ${num(h.c.severityKmh)} km/h` : ''}${cat ? ` · ${esc(cat)} (about)` : ''}</span>`;
    }
    if (h.kind === 'p') return `<strong>${esc(h.c.name ?? '')}: ${esc(tr(h.p.forecast ? 'forecastPoint' : 'pastPoint'))}</strong><span>${esc(formatTime(h.p.t, 'en'))}</span>`;
    if (h.kind === 'f') return `<strong>${esc(tr('flood'))}: ${esc(h.f.countries ?? '')}</strong><span>${esc(tr(LEVEL_KEY[levelOf(h.f.alert)]))}</span>`;
    const label = districtLabels[h.i];
    const kinds = [...new Set(h.list.map(kindOf))].map((k) => tr(KIND_NAME[k])).join(', ');
    return `<strong>${esc(label?.[0] ?? '')}</strong><span>${esc(tr('official'))}: ${esc(kinds)}</span>`;
  }

  const row = (k: Key, value: string | undefined, attrs = '') =>
    value ? `<li><span>${esc(tr(k))}</span><b${attrs}>${esc(value)}</b></li>` : '';
  const top = (chip: Key) => `<button type="button" class="pop__close" aria-label="${esc(t('close', 'en'))}">×</button>
      <div class="pop__chips">${data?.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}<span>${esc(tr('layer'))}</span><span>${esc(tr(chip))}</span></div>`;

  function cycloneCard(c: FloodCyclone, d: FloodsData, point?: FloodCyclone['track'][number]): string {
    const next = c.track.filter((p) => p.forecast);
    const cat = imdCategory(c.severityKmh);
    return `${top('automatic')}
      <h3 class="pop__flhead"><svg viewBox="-9 -9 18 18" aria-hidden="true"><g class="fl-c fl-c--${levelOf(c.alert)}">${cycloneGlyph()}</g></svg>${esc(tr('cyclone'))} ${esc(c.name ?? '')}</h3>
      <p class="pop__place">${levelChip(c.alert)}</p>
      ${point ? `<p class="fl-pt">${esc(tr(point.forecast ? 'forecastPoint' : 'pastPoint'))}: <b>${esc(formatTime(point.t, 'en'))}</b> · ${point.lat.toFixed(1)}°N ${point.lon.toFixed(1)}°E</p>` : ''}
      <ul class="pop__og">
        ${row('maxWind', c.severityKmh ? `${num(c.severityKmh)} km/h` : undefined)}
        ${row('imdScale', cat ?? undefined)}
        ${row('position', `${c.pos.lat.toFixed(1)}°N ${c.pos.lon.toFixed(1)}°E${c.pos.t ? ` (${formatTime(c.pos.t, 'en')})` : ''}`)}
        ${row('reaches', c.states?.length ? c.states.map(stateName).join(', ') : undefined)}
        ${row('from', c.from ? formatTime(c.from, 'en') : undefined)}
        ${row('to', c.to ? formatTime(c.to, 'en') : undefined)}
        ${row('forecastTimes', next.length ? next.map((p) => shortTime(p.t)).join(', ') : undefined)}
        ${row('countries', c.countries)}
      </ul>
      <p class="fl-given"><span>${esc(tr('asGiven'))}:</span> <span>${esc(c.description)}</span></p>
      <p>${link(c.url, tr('report'))}</p>
      ${cat ? `<p class="pop__note">${esc(tr('imdNote'))}</p>` : ''}
      <p class="pop__note">${esc(tr('cycloneNote'))}</p>
      <div class="pop__meta">${credit(d, 'gdacs')}</div>`;
  }

  function floodCard(f: FloodEvent, d: FloodsData): string {
    return `${top('automatic')}
      <h3 class="pop__flhead"><svg viewBox="-9 -9 18 18" aria-hidden="true"><g class="fl-f fl-f--${levelOf(f.alert)}">${waveGlyph()}</g></svg>${esc(tr('flood'))}: ${esc(f.countries ?? '')}</h3>
      <p class="pop__place">${levelChip(f.alert)}</p>
      <ul class="pop__og">
        ${row('from', f.from ? formatTime(f.from, 'en') : undefined)}
        ${row('to', f.to ? formatTime(f.to, 'en') : undefined)}
        ${row('nearStates', f.states?.length ? f.states.map(stateName).join(', ') : undefined)}
      </ul>
      <p class="fl-given"><span>${esc(tr('asGiven'))}:</span> <span>${esc(f.description)}</span></p>
      <p>${link(f.url, tr('report'))}</p>
      <p class="pop__note">${esc(tr('floodNote'))}</p>
      <div class="pop__meta">${credit(d, 'gdacs')}</div>`;
  }

  function alertCard(i: number, list: FloodAlert[], d: FloodsData): string {
    const label = districtLabels[i];
    const st = label ? getState(label[1]) : undefined;
    const one = (a: FloodAlert) => {
      const head = issued(a.event) ?? issued(a.text);
      const onlyHi = head && head.lang === 'hi' ? `<p class="pop__note">${esc(tr('onlyHi'))}</p>` : '';
      return `<li class="fl-al fl-al--${kindOf(a)}">
        <p class="fl-al__ev"><b>${issuedHtml(a.event)}</b></p>
        <p>${issuedHtml(a.text)}</p>
        ${a.description && issued(a.description)?.text !== issued(a.text)?.text ? `<p>${issuedHtml(a.description)}</p>` : ''}
        ${a.instruction ? `<p class="fl-al__ins">${issuedHtml(a.instruction)}</p>` : ''}
        <ul class="pop__og">
          ${row('severity', a.severity)}
          ${row('issuedBy', a.issuedBy)}
          ${row('validTo', formatTime(a.expiresAt, 'en'))}
          ${row('areaText', a.areaDesc)}
          ${row('notOnMap', a.unmappedDistricts?.join(', '))}
        </ul>
        ${onlyHi}
        <p>${link(a.url, tr('officialLink'))}</p>
      </li>`;
    };
    return `${top('official')}
      <h3>${esc(label?.[0] ?? '')}</h3>
      <p class="pop__place">${esc(tr('district'))}${st ? ` · ${esc(pick(st.name, 'en'))}` : ''}</p>
      <ul class="fl-als">${list.map(one).join('')}</ul>
      <p class="pop__note">${esc(tr('alertNote'))}</p>
      <div class="pop__meta">${credit(d, 'sachet')}</div>`;
  }

  /** Tap: the card, and the element to mark active. */
  function card(target: Element): { html: string; el: Element | null } | null {
    const h = hitOf(target);
    if (!h || !data) return null;
    const el = target.closest('[data-fl]');
    if (h.kind === 'c') return { html: cycloneCard(h.c, data), el: el?.classList.contains('fl-hit') ? null : el };
    if (h.kind === 'p') return { html: cycloneCard(h.c, data, h.p), el };
    if (h.kind === 'f') return { html: floodCard(h.f, data), el };
    return { html: alertCard(h.i, h.list, data), el };
  }

  return { sync, reserve, place, tip, card };
}

// ---------- state page panel (stateDash.ts has the empty section; main.ts calls this)

export function fillFloodsStateDash(root: HTMLElement, lang: Lang): void {
  void lang; // English only (rule 12)
  const panel = root.querySelector<HTMLElement>('[data-sd-fl]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  Promise.all([loadFloods(), loadFloodsHistory().catch(() => null)])
    .then(([d, h]) => {
      if (!panel.isConnected) return;
      const cyc = liveCyclones(d).filter((c) => c.states?.includes(code));
      const fl = d.floods.filter((f) => f.states?.includes(code));
      const al = activeAlerts(d).filter((a) => a.districts.some(([s]) => s === code));
      const season = h ? seasonLines(h, code) : [];
      if (!cyc.length && !fl.length && !al.length && !season.length) return; // nothing to say: stays hidden
      const cycRow = (c: FloodCyclone) => {
        const cat = imdCategory(c.severityKmh);
        return `<li class="fl-sd__row">${svgIcon(`<g class="fl-c fl-c--${levelOf(c.alert)}">${cycloneGlyph()}</g>`)}
          <b>${esc(tr('cyclone'))} ${esc(c.name ?? '')}</b>
          <span>${esc(tr(LEVEL_KEY[levelOf(c.alert)]))}${cat ? ` · ${esc(cat)} (about)` : ''} · ${esc(tr('reaches').toLowerCase())} ${esc(stateName(code))}</span>
          ${link(c.url, 'GDACS')}</li>`;
      };
      const flRow = (f: FloodEvent) => `<li class="fl-sd__row">${svgIcon(`<g class="fl-f fl-f--${levelOf(f.alert)}">${waveGlyph()}</g>`)}
          <b>${esc(tr('flood'))}</b><span>${esc(tr(LEVEL_KEY[levelOf(f.alert)]))}${f.from ? ` · ${esc(tr('from').toLowerCase())} ${esc(formatTime(f.from, 'en'))}` : ''}</span>
          ${link(f.url, 'GDACS')}</li>`;
      const alRow = (a: FloodAlert) => {
        const names = a.districts.filter(([s]) => s === code).map(([, n]) => n);
        return `<li class="fl-sd__row fl-al--${kindOf(a)}">${alertIcon(kindOf(a))}
          <b>${issuedHtml(a.event) || esc(tr(KIND_NAME[kindOf(a)]))}</b>
          <span>${esc(names.join(', '))} · ${esc(tr('until'))} ${esc(formatTime(a.expiresAt, 'en'))}${a.severity ? ` · ${esc(a.severity)}` : ''}</span>
          ${link(a.url, tr('officialLink'))}</li>`;
      };
      const now = cyc.length + fl.length + al.length;
      panel.innerHTML = `
        <header class="panel__head"><h2 id="sd-fl">${esc(tr('sdTitle'))}</h2>
          <span class="wpanel__count">${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${now}</span></header>
        <div class="panel__body fl-sd">
          ${now ? `<ul class="fl-sd__list">${cyc.map(cycRow).join('')}${fl.map(flRow).join('')}${al.map(alRow).join('')}</ul>` : `<p class="fl-sd__none">${esc(tr('sdNone'))}</p>`}
          ${season.length ? `<p class="sdash__note"><b>${esc(tr('sdSeason'))}:</b> ${esc(season.join(' · '))}</p>` : ''}
          <p class="sdash__src">${credit(d)} · ${esc(t('updated', 'en'))} ${esc(formatTime(d.generatedAt, 'en'))}</p>
          <button type="button" class="wpanel__map" data-action="show-floods">${esc(tr('sdMore'))} →</button>
        </div>`;
      panel.hidden = false;
    })
    .catch((err) => console.error(err));
}

// ---------- status bar line (statusBar.ts has the empty span)

/**
 * One line, only for real data: a live cyclone first ("Cyclone X · Very Severe Cyclonic Storm (about)
 * · heading for Odisha, Andhra Pradesh"), else the count of active alerts.
 */
export function fillFloodsStatus(root: HTMLElement): void {
  const el = root.querySelector<HTMLElement>('[data-stat="fl"]');
  if (!el) return;
  loadFloods()
    .then((d) => {
      if (!el.isConnected || d.sample) return;
      const cyc = liveCyclones(d).sort((a, b) => (b.severityKmh ?? 0) - (a.severityKmh ?? 0))[0];
      let text = '';
      if (cyc) {
        const cat = imdCategory(cyc.severityKmh);
        const states = (cyc.states ?? []).slice(0, 3).map(stateName).join(', ');
        text = `<span class="stat__eq" aria-hidden="true">⚠</span><b>${esc(tr('statusCyclone').replace('{name}', cyc.name ?? ''))}</b>${cat ? ` · ${esc(cat)} (about)` : ''}${states ? ` · ${esc(tr('statusHeading'))} ${esc(states)}` : ''}`;
        el.classList.add('stat--flcyc');
      } else {
        const al = activeAlerts(d);
        if (!al.length) return;
        const counts = KINDS.map((k) => ({ k, n: al.filter((a) => kindOf(a) === k).length })).filter((x) => x.n);
        text = `<span class="fl-stat__dot" aria-hidden="true"></span>${counts.map((x) => `<b>${x.n}</b> ${esc(KIND_WORD[x.k][x.n === 1 ? 0 : 1])}`).join(', ')}`;
      }
      el.innerHTML = `<button type="button" class="stat__btn" data-action="show-floods">${text}<span class="stat__go">${esc(t('statusSeeMap', 'en'))} →</span></button>`;
      el.hidden = false;
    })
    .catch(() => {
      /* no floods file: no line */
    });
}
