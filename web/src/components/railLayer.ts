import type { Lang, WeatherData, AirportReport } from '../data/types';
import { getState } from '../data/states';
import { esc, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import { loadWeather } from './weatherLayer';
import '../styles/rail.css';

// The "Railways and flights" map layer: India's main and branch railway lines, lines being built,
// big stations (junctions, termini and main city stations), airports with scheduled flights, and
// (behind its own switch) metro lines and stations. From public/data/rail.json and rail-metro.json,
// made by `npm run rail` from OpenStreetMap (ODbL), OurAirports (public domain) and Wikidata (CC0).
// FIXED PLACES ONLY: no live trains, delays or flights, because no source we checked allows showing
// them (docs/rail-flight-sources.md). The one live thing is visibility now at the main airports,
// read from weather.json (METAR, NOAA Aviation Weather Center), which the weather job keeps fresh.
// Files are fetched only when the visitor first switches the layer (or metro) on.
// liveMap.ts calls place() before it places labels (markers reserve their room), placeNames()
// after (names and airport codes only go where there is room), and tip()/card() for hover and tap.
// English only (rule 12): `lang` is still passed in by the map, but every text here is English.

export type RailKind = 'main' | 'branch' | 'freight';
type Gauge = 'broad' | 'metre' | 'narrow' | 'standard' | 'unknown';
type Elec = 'yes' | 'no' | 'building';
export interface RailLineGroup {
  kind: RailKind;
  gauge: Gauge;
  elec: Elec;
  /** Each line: delta-coded thousandths of a degree [lon0, lat0, dlon1, dlat1, ...]. */
  lines: number[][];
}
type BuildKind = 'hsr' | 'freight' | 'rail' | 'metro';
export interface RailBuildGroup {
  kind: BuildKind;
  name?: string;
  lines: number[][];
}
export type StationKind = 'terminus' | 'junction' | 'city';
type Why = 'name' | 'platforms' | 'grade' | 'city';
export interface Station {
  osm: string;
  name: string;
  /** Full official name, when the map shows a shorter one. */
  full?: string;
  code?: string;
  kind: StationKind;
  why: Why;
  zone?: string;
  div?: string;
  grade?: string;
  platforms?: number;
  wiki?: string;
  gauges?: Gauge[];
  elec?: boolean;
  st?: string;
  lat: number;
  lon: number;
}
export type AirportSize = 'large' | 'medium' | 'small';
type Surface = 'asphalt' | 'concrete' | 'grass' | 'gravel' | 'earth';
export interface Airport {
  id: string;
  name: string;
  size: AirportSize;
  iata?: string;
  icao?: string;
  city?: string;
  st?: string;
  lat: number;
  lon: number;
  elevFt?: number;
  wiki?: string;
  home?: string;
  rwy?: number;
  rwyM?: number;
  rwySurf?: Surface;
}
interface Src { name: string; credit: string; url: string; licence: string; licenceUrl?: string; dataDate?: string }
export interface RailData {
  sources: { osm: Src; ourairports: Src; wikidata?: Src };
  generatedAt: string;
  lineGroups: RailLineGroup[];
  construction?: RailBuildGroup[];
  stations: Station[];
  airports: Airport[];
}
interface MetroStation { name: string; net?: string; lat: number; lon: number }
interface MetroData {
  source: Src;
  lines: { net: string; lines: number[][] }[];
  stations: MetroStation[];
}

type Box = [number, number, number, number];
/** The map's box grid (liveMap.ts BoxGrid): labels and markers never overlap what is in it. */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}
type Side = 'r' | 'l' | 't' | 'b';

// ---- the layer's own text (English only, rule 12)
const S = {
  layer: 'Railways and flights',
  notLive: 'Fixed map, not live',
  note: 'Railway lines, lines being built, big stations and airports with scheduled flights. No live trains, delays or flights: no source we checked allows showing them.',
  swLines: 'Railway lines',
  swElec: 'Electrified only',
  swBuild: 'Being built',
  swStations: 'Stations',
  swAirports: 'Airports',
  swMetro: 'Metro',
  switchHint: 'Tap to hide or show',
  elecHint: 'Fade lines that are not electrified',
  metroHint: 'Metro lines and stations (loads a small extra file)',
  find: 'Find a station or airport',
  findPh: 'Station, airport or code',
  notFound: 'Not on this map',
  main: 'Main line',
  branch: 'Branch line',
  freight: 'Dedicated freight corridor',
  freightShort: 'Freight corridor',
  terminus: 'Terminus / central station',
  junction: 'Junction station',
  city: 'Main city station',
  bigStation: 'Big station',
  large: 'Large airport',
  medium: 'Medium airport',
  small: 'Small airport',
  gauge: 'Gauge',
  broad: 'Broad gauge (1,676 mm)',
  metre: 'Metre gauge (1,000 mm)',
  narrow: 'Narrow gauge',
  standard: 'Standard gauge (1,435 mm)',
  unknown: 'Not given',
  electric: 'Electrified',
  elecYes: 'Yes',
  elecNo: 'No (or not mapped)',
  elecBuilding: 'Being electrified',
  code: 'Station code',
  zone: 'Railway zone',
  div: 'Division',
  grade: 'Indian Railways grade',
  platforms: 'Platforms',
  tracks: 'Tracks here',
  state: 'State',
  codes: 'IATA / ICAO',
  serves: 'Serves',
  height: 'Height above sea',
  runways: 'Runways',
  longest: 'Longest runway',
  visNow: 'Visibility now',
  officialName: 'Official name',
  build: 'Being built',
  hsr: 'High-speed rail line',
  buildFreight: 'Freight corridor',
  buildRail: 'New railway line',
  buildMetro: 'Metro line',
  metro: 'Metro line',
  metroStation: 'Metro station',
  lineNote: 'Line drawn from OpenStreetMap, simplified, so it is not exact. Not live train running.',
  buildNote: 'Marked as under construction in OpenStreetMap (drawn dashed). Opening dates are not given here.',
  metroNote: 'Line drawn from OpenStreetMap. No live train running or timings.',
  whyName: 'Shown because one of its names marks a junction, central station or terminus.',
  whyPlatforms: 'Shown because it has 8 or more platforms.',
  whyGrade: 'Shown because of its Indian Railways grade (NSG-1 to NSG-3).',
  whyCity: 'Shown because it is the main station of a big city.',
  noTimes: 'No train times or delays here.',
  airportNote: 'Airport with scheduled flights, as OurAirports marks it. No live flights or delays here.',
  liveTrains: 'Live trains at stations (NTES, Indian Railways)',
  airportSite: 'Airport website (flight status)',
  onOsm: 'On OpenStreetMap',
  onOa: 'On OurAirports',
  wiki: 'Wikipedia',
  countSt: 'stations',
  countAp: 'airports',
  countMetro: 'metro stations',
  publicDomain: 'public domain',
  loadError: 'Railway and airport data could not be loaded.',
  metroError: 'Metro data could not be loaded.',
};
type Key = keyof typeof S;
const L = (k: Key) => S[k];

/** Screen sizes in pixels. */
const AP_R = { large: 6.5, medium: 5.5, small: 4.5 } as const;
const ST_R = { terminus: 4, city: 4, junction: 3 } as const;
const MS_R = 2.6;
/** Zoom at which each marker appears, and its name / code. */
const AP_AT: Record<AirportSize, { mark: number; name: number }> = {
  large: { mark: 1, name: 1.6 },
  medium: { mark: 1.6, name: 2.4 },
  small: { mark: 2.6, name: 3.6 },
};
const ST_AT: Record<StationKind, { mark: number; name: number }> = {
  terminus: { mark: 1.8, name: 2.6 },
  city: { mark: 1.8, name: 2.6 },
  junction: { mark: 3, name: 4.5 },
};
const MS_AT = { mark: 5, name: 7 };
/** Below this zoom, lines are drawn plain and thin (cheap phones, busy full-India view). */
const FAR_K = 1.8;
const NAME_PX = 10;
/** Zoom used when the finder jumps to a place. */
const FIND_K = 6;

/** Which parts are shown (switches in the key). Kept while the visitor moves between pages. */
export const railShow = { lines: true, elec: false, build: true, stations: true, airports: true, metro: false };
type Part = keyof typeof railShow;

const link = (url: string, text: string, attrs = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${attrs}>${esc(text)} ↗</a>`;

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(s: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return s.length * 6;
  measureCtx.font = `600 ${NAME_PX}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(s).width);
}

/** A small plane (seen from above) on a dark disc. */
function planeGlyph(r: number): string {
  const s = (r / 6.5).toFixed(2);
  return `<circle class="rl-a__disc" r="${r}"/><path class="rl-a__sign" transform="scale(${s})" d="M0-4.6c.5 0 .8.5.8 1.1v2.2l3.9 2.2v1.1L.8-.9v2.6l1.2 1v.9L0 3.1-2 3.6v-.9l1.2-1V-.9l-3.9 1.4V-.6l3.9-2.2v-2.2c0-.6.3-1.1.8-1.1Z"/>`;
}
/** A station: a small square (bigger and filled for termini and city stations). */
function stationGlyph(k: StationKind): string {
  const r = ST_R[k];
  return `<rect class="rl-s__sq" x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" rx="0.8"/>`;
}
/** A short line in the key, drawn like the map's lines. */
function keyLine(kind: RailKind): string {
  return `<svg viewBox="0 -4 26 8" aria-hidden="true"><path class="rl-l rl-l--${kind}" d="M1 0H25"/><path class="rl-x rl-x--${kind}" d="M1 0H25"/></svg>`;
}
const keyBuild = (kind: BuildKind) => `<svg viewBox="0 -4 26 8" aria-hidden="true"><path class="rl-b rl-b--${kind}" d="M1 0H25"/></svg>`;
const keyMetro = () => `<svg viewBox="0 -4 26 8" aria-hidden="true"><path class="rl-m" d="M1 0H25"/><circle class="rl-ms__dot" cx="13" cy="0" r="${MS_R}"/></svg>`;

/** On the map an airport shows its short IATA code ("DEL"); the card has the full name. */
const apLabel = (a: Airport) => a.iata ?? a.icao ?? a.name;

/** Key, finder, note and source under the map (shown while the layer is on). */
export function railShell(_lang: Lang): string {
  const sw = (p: Part, icon: string, label: Key, hint: Key = 'switchHint') =>
    `<li><button type="button" class="rl-sw" data-rl="${p}" aria-pressed="${railShow[p]}" title="${esc(L(hint))}">${icon}${esc(L(label))}</button></li>`;
  return `
      <div class="livemap__rl" hidden>
        <span class="livemap__rlhead">${esc(L('layer'))}:</span>
        <ul>
          ${sw('lines', keyLine('main'), 'swLines')}
          ${sw('elec', keyLine('main'), 'swElec', 'elecHint')}
          ${sw('build', keyBuild('rail'), 'swBuild')}
          ${sw('stations', `<svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="rl-s rl-s--terminus">${stationGlyph('terminus')}</g></svg>`, 'swStations')}
          ${sw('airports', `<svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="rl-a">${planeGlyph(6.5)}</g></svg>`, 'swAirports')}
          ${sw('metro', keyMetro(), 'swMetro', 'metroHint')}
        </ul>
        <form class="rl-find" role="search">
          <label for="rl-find-in">${esc(L('find'))}</label>
          <input id="rl-find-in" type="search" list="rl-find-list" placeholder="${esc(L('findPh'))}" autocomplete="off" enterkeyhint="go"/>
          <datalist id="rl-find-list"></datalist>
          <span class="rl-find__msg" role="status"></span>
        </form>
        <ul>
          <li>${keyLine('main')}${esc(L('main'))}</li>
          <li>${keyLine('branch')}${esc(L('branch'))}</li>
          <li>${keyLine('freight')}${esc(L('freightShort'))}</li>
          <li>${keyBuild('rail')}${esc(L('build'))}</li>
          <li>${keyBuild('hsr')}${esc(L('hsr'))}</li>
          <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="rl-s rl-s--terminus">${stationGlyph('terminus')}</g></svg>${esc(L('bigStation'))}</li>
          <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="rl-s rl-s--junction">${stationGlyph('junction')}</g></svg>${esc(L('junction'))}</li>
        </ul>
        <p class="livemap__rlnote">${esc(L('note'))}</p>
        <p class="livemap__rlsrc"></p>
      </div>`;
}

/** Credits: OpenStreetMap (ODbL), OurAirports (public domain), Wikidata (CC0). */
function credit(d: RailData, which: 'osm' | 'oa' | 'all' = 'all'): string {
  const osm = d.sources.osm;
  const oa = d.sources.ourairports;
  const wd = d.sources.wikidata;
  const osmC = `${link(osm.url, osm.credit)} <a href="${esc(safeUrl(osm.licenceUrl ?? osm.url))}" target="_blank" rel="noopener noreferrer">${esc(osm.licence)}</a>`;
  const oaC = `${link(oa.url, oa.name)} (${esc(L('publicDomain'))})`;
  const wdC = wd ? ` · ${link(wd.url, wd.name)} (${esc(wd.licence)})` : '';
  return which === 'osm' ? osmC : which === 'oa' ? oaC : `${osmC} · ${oaC}${wdC}`;
}

/** Decodes delta-coded lines into an SVG path. */
function pathOf(lines: number[][], project: (lon: number, lat: number) => [number, number]): string {
  return lines
    .map((flat) => {
      let x = 0, y = 0;
      const pts: string[] = [];
      for (let i = 0; i < flat.length; i += 2) {
        x += flat[i];
        y += flat[i + 1];
        const [px, py] = project(x / 1000, y / 1000);
        pts.push(`${px.toFixed(1)} ${py.toFixed(1)}`);
      }
      return 'M' + pts.join('L');
    })
    .join('');
}

const fmtM = (m: number) => `${m.toLocaleString('en-IN')} m`;
const istTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + ' IST';
const WX_TEXT: Record<AirportReport['wx'], string> = { fog: 'fog', mist: 'mist', haze: 'haze', smoke: 'smoke', dust: 'dust', rain: 'rain', thunder: 'thunderstorm', none: '' };

export function createRailLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
  /** Centres the map on a point (map units) at zoom k; used by the finder. */
  focus?: (x: number, y: number, k: number) => void;
}) {
  const { section, svgEl, project, lang } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-rail')!;
  // Lines go under every other layer (and under all labels), so they never cover a marker.
  const firstLayer = svgEl.querySelector('.zoomable > .layer');
  if (firstLayer && firstLayer !== group) firstLayer.before(group);

  let data: RailData | null = null;
  let metro: MetroData | null = null;
  let wx: Map<string, AirportReport> | null = null;
  let wxSrc: WeatherData['airportsSource'];
  let requested = false;
  let metroRequested = false;
  type Mark = { x: number; y: number; r: number; el: SVGGElement; name: SVGTextElement; w: number; side?: Side; sx: number; sy: number; shown: boolean; at: { mark: number; name: number } };
  let aps: Mark[] = [];
  let sts: Mark[] = [];
  let mss: Mark[] = [];
  /** A place the finder jumped to: its marker is shown even if another marker is close. */
  let found: SVGGElement | null = null;

  function applyShow() {
    for (const p of Object.keys(railShow) as Part[]) group.classList.toggle(`rl-hide-${p}`, !railShow[p]);
    group.classList.toggle('rl-elec', railShow.elec);
  }
  applyShow();
  const box = section.querySelector<HTMLElement>('.livemap__rl')!;
  box.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.rl-sw');
    if (!b) return;
    const p = b.dataset.rl as Part;
    railShow[p] = !railShow[p];
    b.setAttribute('aria-pressed', String(railShow[p]));
    applyShow();
    ensureMetro();
    o.redraw();
  });

  // ---- finder: stations, airports (and metro stations once loaded) by name or code
  const findIn = box.querySelector<HTMLInputElement>('#rl-find-in')!;
  const findMsg = box.querySelector<HTMLElement>('.rl-find__msg')!;
  type Hit = { label: string; lon: number; lat: number; el: () => SVGGElement | undefined };
  let hits: Hit[] = [];
  function fillFinder() {
    if (!data) return;
    const d = data;
    hits = [
      ...d.airports.map((a, i) => ({ label: `${a.name}${a.iata ? ` (${a.iata})` : ''}`, lon: a.lon, lat: a.lat, el: () => aps[i]?.el })),
      ...d.stations.map((s, i) => ({ label: `${s.name}${s.code ? ` (${s.code})` : ''}`, lon: s.lon, lat: s.lat, el: () => group.querySelector<SVGGElement>(`.rl-s[data-rls="${i}"]`) ?? undefined })),
      ...(metro?.stations ?? []).map((m, i) => ({ label: `${m.name} (${m.net ?? L('metroStation')})`, lon: m.lon, lat: m.lat, el: () => group.querySelector<SVGGElement>(`.rl-ms[data-rlm="${i}"]`) ?? undefined })),
    ];
    box.querySelector('#rl-find-list')!.innerHTML = hits.map((h) => `<option value="${esc(h.label)}"></option>`).join('');
  }
  function find(q: string) {
    const s = q.trim().toLowerCase();
    if (!s) return;
    const h = hits.find((x) => x.label.toLowerCase() === s)
      ?? hits.find((x) => x.label.toLowerCase().includes(`(${s})`))
      ?? hits.find((x) => x.label.toLowerCase().startsWith(s))
      ?? hits.find((x) => x.label.toLowerCase().includes(s));
    if (!h) {
      findMsg.textContent = L('notFound');
      return;
    }
    findMsg.textContent = '';
    found?.classList.remove('is-found');
    found = h.el() ?? null;
    found?.classList.add('is-found');
    const [x, y] = project(h.lon, h.lat);
    o.focus?.(x, y, FIND_K);
    o.redraw();
  }
  box.querySelector('.rl-find')!.addEventListener('submit', (e) => {
    e.preventDefault();
    find(findIn.value);
  });
  // Picking an entry from the list jumps at once.
  findIn.addEventListener('change', () => {
    if (hits.some((h) => h.label === findIn.value)) find(findIn.value);
  });
  findIn.addEventListener('input', () => (findMsg.textContent = ''));

  function draw(d: RailData) {
    const paths = d.lineGroups.map((g) => pathOf(g.lines, project));
    const builds = d.construction ?? [];
    const bPaths = builds.map((g) => pathOf(g.lines, project));
    const cls = (g: RailLineGroup) => `rl-l rl-l--${g.kind} rl-g--${g.gauge} rl-e--${g.elec}`;
    group.innerHTML = `
      <g class="rl-build">${builds.map((g, i) => `<path class="rl-b rl-b--${g.kind}" d="${bPaths[i]}"/>`).join('')}</g>
      <g class="rl-lines">
        ${d.lineGroups.map((g, i) => `<path class="${cls(g)}" d="${paths[i]}"/>`).join('')}
        ${d.lineGroups.map((g, i) => `<path class="rl-x rl-x--${g.kind} rl-g--${g.gauge} rl-e--${g.elec}" d="${paths[i]}"/>`).join('')}
      </g>
      <g class="rl-metro"></g>
      <g class="rl-hits">${d.lineGroups
        .map((_g, i) => `<path class="rl-hit" data-rlg="${i}" d="${paths[i]}" tabindex="-1"/>`)
        .join('')}</g>
      <g class="rl-bhits">${builds
        .map((_g, i) => `<path class="rl-hit rl-hit--b" data-rlb="${i}" d="${bPaths[i]}" tabindex="-1"/>`)
        .join('')}</g>
      <g class="rl-mhits"></g>
      <g class="rl-mss"></g>
      <g class="rl-sts">${d.stations
        .map((s, i) => `<g class="rl-s rl-s--${s.kind}" data-rls="${i}" display="none" tabindex="0" role="button"
            aria-label="${esc(`${s.name} (${L(s.kind)})`)}">${stationGlyph(s.kind)}<text class="rl-s__name" display="none" dy="0.35em">${esc(s.name)}</text></g>`)
        .join('')}</g>
      <g class="rl-aps">${d.airports
        .map((a, i) => `<g class="rl-a rl-a--${a.size}" data-rla="${i}" display="none" tabindex="0" role="button"
            aria-label="${esc(`${a.name} (${L(a.size)})`)}">${planeGlyph(AP_R[a.size])}<text class="rl-a__name" display="none" dy="0.35em">${esc(apLabel(a))}</text></g>`)
        .join('')}</g>`;
    const apEls = group.querySelectorAll<SVGGElement>('.rl-a');
    aps = d.airports.map((a, i) => mk(apEls[i], a.lon, a.lat, AP_R[a.size], apLabel(a), AP_AT[a.size]));
    const stEls = group.querySelectorAll<SVGGElement>('.rl-s');
    sts = d.stations.map((s, i) => mk(stEls[i], s.lon, s.lat, ST_R[s.kind], s.name, ST_AT[s.kind]));
    // Bigger stations get room first.
    const rank = { terminus: 0, city: 0, junction: 1 };
    sts = sts.map((m, i) => ({ m, k: rank[d.stations[i].kind] })).sort((a, b) => a.k - b.k).map((x) => x.m);
    if (metro) drawMetro(metro);
    sourceLine();
    fillFinder();
    o.redraw();
  }
  function mk(el: SVGGElement, lon: number, lat: number, r: number, label: string, at: Mark['at']): Mark {
    const [x, y] = project(lon, lat);
    return { x, y, r, el, name: el.querySelector('text')!, w: textWidth(label), sx: 0, sy: 0, shown: false, at };
  }
  function drawMetro(m: MetroData) {
    const g = group.querySelector('.rl-metro');
    if (!g) return; // drawn with the main file
    const mPaths = m.lines.map((l) => pathOf(l.lines, project));
    g.innerHTML = m.lines.map((_l, i) => `<path class="rl-m" d="${mPaths[i]}"/>`).join('');
    group.querySelector('.rl-mhits')!.innerHTML = m.lines.map((_l, i) => `<path class="rl-hit rl-hit--m" data-rlml="${i}" d="${mPaths[i]}" tabindex="-1"/>`).join('');
    group.querySelector('.rl-mss')!.innerHTML = m.stations
      .map((s, i) => `<g class="rl-ms" data-rlm="${i}" display="none" tabindex="0" role="button" aria-label="${esc(`${s.name} (${L('metroStation')})`)}"><circle class="rl-ms__dot" r="${MS_R}"/><text class="rl-ms__name" display="none" dy="0.35em">${esc(s.name)}</text></g>`)
      .join('');
    const els = group.querySelectorAll<SVGGElement>('.rl-ms');
    mss = m.stations.map((s, i) => mk(els[i], s.lon, s.lat, MS_R, s.name, MS_AT));
    sourceLine();
    fillFinder();
  }
  function sourceLine() {
    if (!data) return;
    section.querySelector('.livemap__rlsrc')!.innerHTML =
      `${esc(L('layer'))}: ${credit(data)} · ${data.stations.length} ${esc(L('countSt'))} · ${data.airports.length} ${esc(L('countAp'))}` +
      (metro ? ` · ${metro.stations.length} ${esc(L('countMetro'))}` : '') +
      (wxSrc ? ` · ${esc(L('visNow'))}: ${link(wxSrc.url, wxSrc.name)}` : '');
  }

  function ensure() {
    if (!layerOn.rail || requested) return;
    requested = true;
    fetch('./data/rail.json')
      .then((r) => {
        if (!r.ok) throw new Error(`rail.json: ${r.status}`);
        return r.json() as Promise<RailData>;
      })
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw(d);
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__rlsrc')!.textContent = L('loadError');
      });
    // Visibility now at the main airports (the weather job's METAR file); shown in airport cards.
    loadWeather()
      .then((w) => {
        if (!w.airports?.length || w.sample) return;
        wx = new Map(w.airports.map((a) => [a.id, a]));
        wxSrc = w.airportsSource;
        sourceLine();
      })
      .catch(() => { /* cards simply leave it out */ });
  }
  function ensureMetro() {
    if (!layerOn.rail || !railShow.metro || metroRequested) return;
    metroRequested = true;
    fetch('./data/rail-metro.json')
      .then((r) => {
        if (!r.ok) throw new Error(`rail-metro.json: ${r.status}`);
        return r.json() as Promise<MetroData>;
      })
      .then((m) => {
        if (!section.isConnected) return;
        metro = m;
        if (data) drawMetro(m);
        o.redraw();
      })
      .catch((err) => {
        console.error(err);
        metroRequested = false;
        section.querySelector('.livemap__rlsrc')!.textContent = L('metroError');
      });
  }

  function sync() {
    box.hidden = !layerOn.rail;
    ensure();
    ensureMetro();
  }

  /** Before labels: airport and station markers (fixed screen size) reserve their room, like story dots. */
  function place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; k: number; dotBoxes: Boxes; avoid?: Boxes[] }) {
    const on = !!layerOn.rail;
    group.classList.toggle('rl-far', p.k < FAR_K);
    const own: Box[] = [];
    const hitsOwn = (b: Box) => own.some((o2) => b[0] < o2[2] && b[2] > o2[0] && b[1] < o2[3] && b[3] > o2[1]);
    const placeSet = (list: Mark[], partOn: boolean) => {
      for (const m of list) {
        let show = on && partOn && p.k >= m.at.mark;
        if (show) {
          [m.sx, m.sy] = p.toScreen(m.x, m.y);
          const r = m.r + 1;
          const b: Box = [m.sx - r, m.sy - r, m.sx + r, m.sy + r];
          const inView = m.sx > -10 && m.sx < p.viewW + 10 && m.sy > -10 && m.sy < p.viewH + 10;
          show = inView && (m.el === found || (!hitsOwn(b) && !p.dotBoxes.hits(...b) && !(p.avoid ?? []).some((g) => g.hits(...b))));
          if (show) {
            own.push(b);
            p.dotBoxes.add(...b);
          }
        }
        m.shown = show;
        if (show) {
          m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
          m.el.removeAttribute('display');
        } else {
          m.el.setAttribute('display', 'none');
        }
      }
    };
    // Only where there is room (story dots, ports and their tap circles, terminals and other markers win);
    // a place the finder jumped to goes first, then large airports, stations, metro stations.
    const first = (list: Mark[]) => (found ? [...list.filter((m) => m.el === found), ...list.filter((m) => m.el !== found)] : list);
    placeSet(first(aps), railShow.airports);
    placeSet(first(sts), railShow.stations);
    placeSet(first(mss), railShow.metro);
  }

  /** After all other labels: airport codes and station names, only where nothing else is. */
  function placeNames(p: { k: number; taken: Boxes; dotBoxes: Boxes }) {
    const h = NAME_PX + 4;
    for (const m of [...aps, ...sts, ...mss]) {
      const R = m.r + 1;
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
      if (m.shown && (p.k >= m.at.name || m.el === found)) {
        side = (['r', 'l', 'b', 't'] as Side[]).find((sd) => {
          const b = nameBox(sd);
          return !p.taken.hits(...b) && !p.dotBoxes.hits(...b);
        });
        // The place the finder jumped to always shows its name.
        if (!side && m.el === found) side = 'b';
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
  }

  const idx = (target: Element, sel: string, attr: string) => {
    const el = target.closest(sel);
    return el ? Number(el.getAttribute(attr)) : -1;
  };
  const lineOf = (t2: Element) => (data ? data.lineGroups[idx(t2, '.rl-hit', 'data-rlg')] : undefined);
  const buildOf = (t2: Element) => (data?.construction ? data.construction[idx(t2, '.rl-hit--b', 'data-rlb')] : undefined);
  const metroLineOf = (t2: Element) => (metro ? metro.lines[idx(t2, '.rl-hit--m', 'data-rlml')] : undefined);
  const metroStOf = (t2: Element) => (metro ? metro.stations[idx(t2, '.rl-ms', 'data-rlm')] : undefined);
  const stationOf = (t2: Element) => (data ? data.stations[idx(t2, '.rl-s', 'data-rls')] : undefined);
  const airportOf = (t2: Element) => (data ? data.airports[idx(t2, '.rl-a', 'data-rla')] : undefined);
  const stateName = (code?: string) => {
    const s = code ? getState(code) : undefined;
    return s ? pick(s.name, lang) : undefined;
  };
  const elecKey: Record<Elec, Key> = { yes: 'elecYes', no: 'elecNo', building: 'elecBuilding' };
  const buildKey: Record<BuildKind, Key> = { hsr: 'hsr', freight: 'buildFreight', rail: 'buildRail', metro: 'buildMetro' };
  const whyKey: Record<Why, Key> = { name: 'whyName', platforms: 'whyPlatforms', grade: 'whyGrade', city: 'whyCity' };
  const surfText: Record<Surface, string> = { asphalt: 'asphalt', concrete: 'concrete', grass: 'grass', gravel: 'gravel', earth: 'earth' };

  function visText(a: Airport): string | undefined {
    const r = (a.icao ? wx?.get(a.icao) : undefined) ?? wx?.get(a.id);
    if (!r) return undefined;
    const vis = r.visM >= 9999 ? '10 km or more' : fmtM(r.visM);
    return [vis, WX_TEXT[r.wx]].filter(Boolean).join(' · ') + ` (${istTime(r.obs)})`;
  }

  function tip(target: Element): string {
    if (!layerOn.rail || !data) return '';
    const a = airportOf(target);
    if (a) return `<strong>${esc(a.name)}</strong><span>${esc([L(a.size), a.iata, a.city].filter(Boolean).join(' · '))}</span>`;
    const s = stationOf(target);
    if (s) return `<strong>${esc(s.name)}</strong><span>${esc([L(s.kind), s.code].filter(Boolean).join(' · '))}</span>`;
    const ms = metroStOf(target);
    if (ms) return `<strong>${esc(ms.name)}</strong><span>${esc([L('metroStation'), ms.net].filter(Boolean).join(' · '))}</span>`;
    const b = buildOf(target);
    if (b) return `<strong>${esc(`${L('build')}: ${L(buildKey[b.kind])}`)}</strong>${b.name ? `<span>${esc(b.name)}</span>` : ''}`;
    const ml = metroLineOf(target);
    if (ml) return `<strong>${esc(ml.net)}</strong><span>${esc(L('metro'))}</span>`;
    const g = lineOf(target);
    if (g) return `<strong>${esc(L(g.kind))}</strong><span>${esc([L(g.gauge), `${L('electric')}: ${L(elecKey[g.elec])}`].join(' · '))}</span>`;
    return '';
  }

  const row = (key: Key, value: string | number | undefined) =>
    value == null || value === '' ? '' : `<li><span>${esc(L(key))}</span><b>${esc(String(value))}</b></li>`;
  const top = () => `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips"><span>${esc(L('layer'))}</span><span>${esc(L('notLive'))}</span></div>`;

  function lineCard(g: RailLineGroup, d: RailData): string {
    return `${top()}
      <h3>${esc(L(g.kind))}</h3>
      <ul class="pop__og">
        ${row('gauge', L(g.gauge))}
        ${row('electric', L(elecKey[g.elec]))}
      </ul>
      <p class="pop__note">${esc(L('lineNote'))}</p>
      <div class="pop__meta">${credit(d, 'osm')}</div>`;
  }
  function buildCard(b: RailBuildGroup, d: RailData): string {
    return `${top()}
      <h3>${esc(b.name ?? L(buildKey[b.kind]))}</h3>
      <p class="pop__place">${esc(`${L('build')}: ${L(buildKey[b.kind])}`)}</p>
      <p class="pop__note">${esc(L('buildNote'))}</p>
      <div class="pop__meta">${credit(d, 'osm')}</div>`;
  }
  function metroLineCard(ml: MetroData['lines'][number], m: MetroData): string {
    return `${top()}
      <h3>${esc(ml.net)}</h3>
      <p class="pop__place">${esc(L('metro'))}</p>
      <p class="pop__note">${esc(L('metroNote'))}</p>
      <div class="pop__meta">${link(m.source.url, m.source.credit)} ${esc(m.source.licence)}</div>`;
  }
  function metroStationCard(s: MetroStation, m: MetroData): string {
    return `${top()}
      <h3>${esc(s.name)}</h3>
      <p class="pop__place">${esc([L('metroStation'), s.net].filter(Boolean).join(' · '))}</p>
      <p class="pop__note">${esc(L('metroNote'))}</p>
      <div class="pop__meta">${link(m.source.url, m.source.credit)} ${esc(m.source.licence)}</div>`;
  }
  function stationCard(s: Station, d: RailData): string {
    const tracks = s.gauges?.length || s.elec != null
      ? [...(s.gauges ?? []).map((g) => L(g).replace(/ \(.*\)$/, '')), s.elec ? 'electrified' : s.elec === false ? 'not electrified' : ''].filter(Boolean).join(', ')
      : undefined;
    return `${top()}
      <h3>${esc(s.name)}</h3>
      <p class="pop__place">${esc(L(s.kind))}</p>
      <ul class="pop__og">
        ${row('officialName', s.full)}
        ${row('code', s.code)}
        ${row('zone', s.zone)}
        ${row('div', s.div)}
        ${row('grade', s.grade)}
        ${row('platforms', s.platforms)}
        ${row('tracks', tracks)}
        ${row('state', stateName(s.st))}
      </ul>
      <p class="pop__note">${esc(`${L(whyKey[s.why])} ${L('noTimes')}`)}</p>
      <p>${link('https://enquiry.indianrail.gov.in/mntes/', L('liveTrains'), ' class="og-wiki"')}</p>
      <p>${s.wiki ? `${link(s.wiki, L('wiki'), ' class="og-wiki"')} · ` : ''}${link(`https://www.openstreetmap.org/${s.osm}`, L('onOsm'), ' class="og-wiki"')}</p>
      <div class="pop__meta">${credit(d, 'osm')}${s.why === 'platforms' && d.sources.wikidata ? ` · ${link(d.sources.wikidata.url, d.sources.wikidata.name)} (${esc(d.sources.wikidata.licence)})` : ''}</div>`;
  }
  function airportCard(a: Airport, d: RailData): string {
    const m = a.elevFt != null ? Math.round(a.elevFt * 0.3048) : undefined;
    const vis = visText(a);
    return `${top()}
      <h3>${esc(a.name)}</h3>
      <p class="pop__place">${esc(L(a.size))}</p>
      <ul class="pop__og">
        ${row('visNow', vis)}
        ${row('codes', [a.iata, a.icao].filter(Boolean).join(' / '))}
        ${row('serves', a.city)}
        ${row('state', stateName(a.st))}
        ${row('runways', a.rwy)}
        ${row('longest', a.rwyM ? `${fmtM(a.rwyM)}${a.rwySurf ? `, ${surfText[a.rwySurf]}` : ''}` : undefined)}
        ${row('height', m != null ? fmtM(m) : undefined)}
      </ul>
      <p class="pop__note">${esc(L('airportNote'))}</p>
      ${a.home ? `<p>${link(a.home, L('airportSite'), ' class="og-wiki"')}</p>` : ''}
      <p>${a.wiki ? `${link(a.wiki, L('wiki'), ' class="og-wiki"')} · ` : ''}${link(`https://ourairports.com/airports/${encodeURIComponent(a.id)}/`, L('onOa'), ' class="og-wiki"')}</p>
      <div class="pop__meta">${credit(d, 'oa')}${vis && wxSrc ? ` · ${esc(L('visNow'))}: ${link(wxSrc.url, wxSrc.name)}` : ''}</div>`;
  }

  /** Tap on a line, station or airport: the card, and the element to mark active. */
  function card(target: Element): { html: string; el: Element | null } | null {
    if (!data || !layerOn.rail) return null;
    const a = airportOf(target);
    if (a) return { html: airportCard(a, data), el: target.closest('.rl-a') };
    const s = stationOf(target);
    if (s) return { html: stationCard(s, data), el: target.closest('.rl-s') };
    const ms = metroStOf(target);
    if (ms && metro) return { html: metroStationCard(ms, metro), el: target.closest('.rl-ms') };
    const b = buildOf(target);
    if (b) return { html: buildCard(b, data), el: null };
    const ml = metroLineOf(target);
    if (ml && metro) return { html: metroLineCard(ml, metro), el: null };
    const g = lineOf(target);
    if (g) return { html: lineCard(g, data), el: null };
    return null;
  }

  return { sync, place, placeNames, tip, card };
}
