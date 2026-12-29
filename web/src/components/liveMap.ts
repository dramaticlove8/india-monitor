import { geoContains, geoMercator, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type D3ZoomEvent, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, FeatureCollection, Geometry, MultiLineString } from 'geojson';
import type { AppData, CityWeather, Lang, Story, WeatherData, WeatherWarning } from '../data/types';
import { activeAlerts } from '../data/load';
import { getState } from '../data/states';
import { esc, formatTime, safeUrl } from '../lib/html';
import { pick, t, topicName } from '../lib/i18n';
import { countByState } from './indiaMap';
import { credit } from './storyCard'; // news: writer + licence line
import { onePerTwin } from '../lib/storyOrder'; // news: one story per twin pair
import { internetLayer } from './internetLayer';
import { governmentLayer, governmentShell } from './governmentLayer'; // government updates layer
import { MAP_LAYERS, areaOwner, bindLayersControl, layerOn, layersControl } from './mapLayers';
import {
  BADGE, activeWarnings, badgeSvg, badgeWidth, placeBadge, isStale, levelRank, loadWeather, airportsHtml, mapControl, rainBand, tempStep, topLevel, windArrow, windBand, type WxView, warnLegend, warnPop,
  warnSourceLine, warnTip,
  wxLegend, wxPop, wxSourceLine, wxTip,
} from './weatherLayer';
import { PORT_R, PORT_SHOW_AT, PORT_SMALL_R, portKindsOff, togglePortKind, loadPortExtras, loadPorts, markPortAlerts, portAlerts, portPop, portSvg, portTip, portsLegend, portsSourceLine, type Port, type PortExtras, type PortsData } from './portsLayer';
import { fillOgMethane, groupSites, markerLabel, markerRadius, markerSvg as ogMarkerSvg, ogLegend, ogPop, ogSourceLine, ogTip, ogTopHtml, type OilGasData, type OilGasMarker } from './oilGasLayer';
import { airShell, createAirLayer } from './airLayer'; // air quality layer
import { createFiresLayer, firesShell } from './firesLayer'; // fires layer
import { createGasLayer, gasShell } from './gasRoutesLayer'; // gas pipelines & LNG layer
import { createIndustryLayer, industryShell } from './industryLayer'; // heavy industry layer
import { createIronOreLayer, ironOreShell } from './ironOreLayer'; // iron ore mines layer
import { businessShell, createBusinessLayer } from './businessLayer'; // business news layer
import { createPowerPlantsLayer, powerPlantsShell } from './powerPlantsLayer'; // power plants layer
import { coalShell, createCoalLayer } from './coalLayer'; // coal mines & terminals layer
import { createRailLayer, railShell } from './railLayer'; // railways and flights layer
import { createRoadsLayer, roadsShell } from './roadsLayer'; // roads and highways layer
import { createPowerLayer, powerShell } from './powerCutsLayer'; // power cuts layer
import { createPricesLayer, pricesShell } from './pricesLayer'; // prices layer
import { createMethaneLayer, methaneShell } from './methaneLayer'; // methane plumes layer
import { createFarmingLayer, farmingShell } from './farmingLayer'; // farming layer
import { createHealthLayer, healthShell } from './healthLayer'; // health layer
import { createFloodsLayer, floodsShell } from './floodsLayer'; // floods layer
import { electionsShell, createElectionsLayer } from './electionsLayer'; // elections layer
import { currentQuakes, loadQuakes, quakePop, quakeSvg, quakeTip, quakesLegend, quakesSourceLine, setQuakePeriod, type Quake, type QuakesData } from './quakeLayer';

// Interactive dark map of India, in the spirit of World Monitor.
//  - clear state borders and a bold national outline
//  - zoom 1×:  capitals, major cities, state names
//  - zoom 2×+: district borders, smaller cities and towns, then district names
//  - zoom 4×+: famous and historic places
// Labels never overlap: the most important ones win, the rest wait for more zoom.
// Drawn with d3 from our own outline files, with no map tiles from outside.

type StateProps = { code: string };
type StatesTopo = Topology<{ states: GeometryCollection<StateProps> }>;
type DistrictsFile = {
  labels: [name: string, state: string, lon: number, lat: number][];
  topo: Topology<{ districts: GeometryCollection<{ st: string }> }>;
};
type AreasFile = {
  /** [English, Hindi ('' if none), lat, lon, state code, district] */
  areas: [en: string, hi: string, lat: number, lon: number, st: string, district: string][];
};
type PlacesFile = {
  cities: [en: string, hi: string, lat: number, lon: number, tier: 0 | 1 | 2 | 3][];
  landmarks: [en: string, hi: string, lat: number, lon: number, kind: 'h' | 'r' | 'n' | 'm'][];
  neighbourCountries: [code: string, en: string, hi: string, lat: number, lon: number][];
  neighbourCities: [en: string, hi: string, lat: number, lon: number, capital: 0 | 1][];
};
type NeighboursTopo = Topology<{ countries: GeometryCollection<{ code: string }> }>;

const W = 1000;
const H = 1100;
const MAX_ZOOM = 10;

/** Zoom level at which each kind of label may appear. */
const SHOW_AT = {
  capital: 1,
  city: 1,
  state: 1,
  districtLines: 1.8,
  town: 2.2,
  district: 2.8,
  landmark: 4,
  area: 4,
  country: 1,
  neighbourCapital: 1.8,
  neighbourCity: 2.5,
  weatherCapital: 1,
  weatherCity: 1.8,
  weatherDistrict: 2.8,
  oilGasGroupName: 1.8, // Oil & gas: names of groups of fields (Mumbai High, KG-D6)
  oilGasFieldName: 2.6, // Oil & gas: names of single fields
};

// ---------- data loading (each file is fetched once) ----------

const cache = new Map<string, Promise<unknown>>();
function getJson<T>(file: string): Promise<T> {
  let p = cache.get(file) as Promise<T> | undefined;
  if (!p) {
    p = fetch(`./data/${file}`).then((r) => {
      if (!r.ok) throw new Error(`${file}: ${r.status}`);
      return r.json() as Promise<T>;
    });
    p.catch(() => cache.delete(file)); // allow a retry next time
    cache.set(file, p);
  }
  return p;
}

function level(count: number, max: number): number {
  if (count === 0 || max === 0) return 0;
  return Math.max(1, Math.ceil((count / max) * 4));
}

/** Layers drawn by this file's own code. Every other layer gets an empty group to draw into. */
const CORE_LAYERS = new Set(['news', 'alerts', 'density']);

// ---------- the empty frame, drawn with the page ----------

export function liveMapShell(data: AppData, lang: Lang): string {
  return `
    <section class="livemap" id="india-map" aria-labelledby="map-title">
      <header class="livemap__head">
        <h2 id="map-title"><span class="live-dot" aria-hidden="true"></span>${esc(t('mapTitle', lang))}</h2>
        <span class="livemap__time">
          ${data.storiesSample ? '<span class="badge-sample">SAMPLE</span>' : ''}
          ${esc(t('updated', lang))} ${esc(formatTime(data.generatedAt, lang))}
        </span>
      </header>
      <div class="livemap__layers">${layersControl(lang)}</div>
      <div class="livemap__stage">
        <svg class="livemap__svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img"
             aria-label="${esc(t('mapTitle', lang))}">
          <text x="${W / 2}" y="${H / 2}" text-anchor="middle" class="livemap__loading">${esc(t('mapLoading', lang))}</text>
        </svg>
        <div class="livemap__zoom">
          <button type="button" data-zoom="in" aria-label="${esc(t('zoomIn', lang))}">+</button>
          <button type="button" data-zoom="out" aria-label="${esc(t('zoomOut', lang))}">−</button>
          <button type="button" data-zoom="reset" aria-label="${esc(t('zoomReset', lang))}">⤢</button>
        </div>
        <div class="livemap__level" aria-live="polite"></div>
        <div class="livemap__tip" hidden></div>
        <div class="livemap__pop" hidden></div>
      </div>
      <ul class="livemap__legend">
        <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><path class="mk-cap0" d="${STAR}"/></svg>${esc(t('legendNational', lang))}</li>
        <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><circle class="mk-cap1" r="4.5"/><circle class="mk-cap1-in" r="1.8"/></svg>${esc(t('legendCapital', lang))}</li>
        <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><circle class="mk-city" r="3.5"/></svg>${esc(t('legendCity', lang))}</li>
        <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="mk-lm mk-lm--h" x="-3.5" y="-3.5" width="7" height="7" transform="rotate(45)"/></svg>${esc(t('legendHistoric', lang))}</li>
        <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="mk-lm mk-lm--r" x="-3.5" y="-3.5" width="7" height="7" transform="rotate(45)"/></svg>${esc(t('legendReligious', lang))}</li>
        <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="mk-lm mk-lm--n" x="-3.5" y="-3.5" width="7" height="7" transform="rotate(45)"/></svg>${esc(t('legendNature', lang))}</li>
        <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><path class="lg-state" d="M-7 0H7"/></svg>${esc(t('legendStateBorder', lang))}</li>
        <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><path class="lg-district" d="M-7 0H7"/></svg>${esc(t('legendDistrictBorder', lang))}</li>
        <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="lg-neighbour" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(t('legendNeighbour', lang))}</li>
      </ul>
      <div class="livemap__wx" hidden>
        <div class="livemap__wxwarn" hidden></div>
        ${wxLegend(lang)}
        <div class="livemap__wxrain" hidden></div>
        <div class="livemap__wxairbox"></div>
        <p class="livemap__wxsrc"></p>
      </div>
      <div class="livemap__wx livemap__ports" hidden>
        ${portsLegend(lang)}
        <p class="livemap__wxsrc livemap__portsrc"></p>
      </div>
      <div class="livemap__net" hidden></div>
      ${governmentShell(lang) /* government updates layer */}
      <div class="livemap__og" hidden>
        ${ogLegend(lang)}
        <p class="livemap__ogsrc"></p>
        <div class="livemap__ogtop"></div>
      </div>
      ${airShell(lang) /* air quality layer */}
      ${firesShell(lang) /* fires layer */}
      ${gasShell(lang) /* gas pipelines & LNG layer */}
      ${industryShell(lang) /* heavy industry layer */}
      ${ironOreShell(lang) /* iron ore mines layer */}
      ${businessShell(lang) /* business news layer */}
      ${powerPlantsShell(lang) /* power plants layer */}
      ${coalShell(lang) /* coal mines & terminals layer */}
      ${railShell(lang) /* railways and flights layer */}
      ${roadsShell(lang) /* roads and highways layer */}
      ${powerShell(lang) /* power cuts layer */}
      ${pricesShell(lang) /* prices layer */}
      ${methaneShell(lang) /* methane plumes layer */}
      ${farmingShell(lang) /* farming layer */}
      ${healthShell(lang) /* health layer */}
      ${floodsShell(lang) /* floods layer */}
      ${electionsShell(lang) /* elections layer */}
      <div class="livemap__wx livemap__eq" hidden>
        <div class="livemap__eqkey">${quakesLegend(lang)}</div>
        <p class="livemap__wxsrc livemap__eqsrc"></p>
      </div>
      <p class="livemap__hint">${esc(t('mapHintFull', lang))}</p>
      <p class="livemap__src">${esc(t('mapSource', lang))} ${esc(t('mapSourceNeighbours', lang))}</p>
    </section>`;
}

/** Seas, bays, ocean and island groups: [English, Hindi, lat, lon, kind, zoom it appears at]. */
const WATER: [string, string, number, number, 'sea' | 'island', number][] = [
  ['Arabian Sea', 'अरब सागर', 14.8, 70.6, 'sea', 1],
  ['Bay of Bengal', 'बंगाल की खाड़ी', 15.0, 88.0, 'sea', 1],
  ['Indian Ocean', 'हिंद महासागर', 6.7, 85.5, 'sea', 1],
  ['Laccadive Sea', 'लक्षद्वीप सागर', 8.0, 75.0, 'sea', 1],
  ['Andaman Sea', 'अंडमान सागर', 9.9, 94.4, 'sea', 1],
  ['Gulf of Mannar', 'मन्नार की खाड़ी', 8.6, 78.9, 'sea', 2],
  ['Palk Strait', 'पाक जलडमरूमध्य', 10.1, 79.9, 'sea', 2],
  ['Gulf of Kutch', 'कच्छ की खाड़ी', 22.65, 69.5, 'sea', 2],
  ['Gulf of Khambhat', 'खंभात की खाड़ी', 21.4, 72.5, 'sea', 2],
  ['Lakshadweep', 'लक्षद्वीप', 12.3, 71.5, 'island', 1],
  ['Andaman Islands', 'अंडमान द्वीप समूह', 13.4, 94.2, 'island', 1],
  ['Nicobar Islands', 'निकोबार द्वीप समूह', 7.6, 95.0, 'island', 1],
];

/**
 * Lakshadweep's islands are far smaller than a pixel at full view, and the map
 * source draws them as one speck. These are the main islands (approximate
 * centres), drawn as dots that stay the same size on screen at every zoom.
 */
const LAKSHADWEEP_ISLANDS: [lat: number, lon: number][] = [
  [10.567, 72.637], // Kavaratti
  [10.85, 72.19], // Agatti
  [10.94, 72.29], // Bangaram
  [11.12, 72.73], // Amini
  [11.22, 72.78], // Kadmat
  [11.48, 73.0], // Kiltan
  [11.69, 72.71], // Chetlat
  [11.6, 72.18], // Bitra
  [10.81, 73.68], // Andrott
  [10.08, 73.65], // Kalpeni
  [8.28, 73.05], // Minicoy
];

const STAR = 'M0-7L1.9-2.3 7-2.2 3-0.9 4.3 4.8 0 2.1-4.3 4.8-3-0.9-7-2.2-1.9-2.3Z';

// ---------- labels ----------

type LabelKind = 'cap0' | 'cap1' | 'city' | 'town' | 'area' | 'state' | 'district' | 'lm' | 'country' | 'ncap' | 'ncity' | 'sea' | 'island' | 'og';

interface Label {
  x: number;
  y: number;
  text: string;
  kind: LabelKind;
  /** Lower number = more important, placed first. */
  priority: number;
  minK: number;
  lmKind?: string;
  /** Shown only while this map layer is on (names drawn by a layer, e.g. oil and gas fields). */
  layer?: string;
  el?: SVGGElement;
  /** Text width in screen pixels (measured once). */
  w?: number;
  /** Which side of the marker the text sits on now. */
  side?: Side;
}

type Side = 'r' | 'l' | 't' | 'b';
const SIDES: Side[] = ['r', 'l', 't', 'b'];
/** State capitals that are also India's biggest cities: placed before other capitals. */
const METRO_CAPITALS = new Set(['Mumbai', 'Kolkata', 'Chennai', 'Bengaluru', 'Hyderabad']);

/** Screen box of a label's text and marker for a given side. */
function labelBox(sx: number, sy: number, w: number, h: number, side: Side): [number, number, number, number] {
  switch (side) {
    case 'r': return [sx - 5, sy - h / 2, sx + 9 + w, sy + h / 2];
    case 'l': return [sx - 9 - w, sy - h / 2, sx + 5, sy + h / 2];
    case 't': return [sx - w / 2 - 2, sy - 7 - h, sx + w / 2 + 2, sy + 5];
    case 'b': return [sx - w / 2 - 2, sy - 5, sx + w / 2 + 2, sy + 7 + h];
  }
}

/** Just the text part of a label's box (no marker), used to keep text off story dots. */
function textBox(sx: number, sy: number, w: number, h: number, side: Side): [number, number, number, number] {
  switch (side) {
    case 'r': return [sx + 7, sy - h / 2, sx + 9 + w, sy + h / 2];
    case 'l': return [sx - 9 - w, sy - h / 2, sx - 7, sy + h / 2];
    case 't': return [sx - w / 2 - 2, sy - 7 - h, sx + w / 2 + 2, sy - 7];
    case 'b': return [sx - w / 2 - 2, sy + 7, sx + w / 2 + 2, sy + 7 + h];
  }
}

function setSide(l: Label, side: Side) {
  if (l.side === side) return;
  l.side = side;
  const text = l.el!.querySelector('text')!;
  const attrs: Record<Side, [string, string, string]> = {
    r: ['7', '0', 'start'],
    l: ['-7', '0', 'end'],
    t: ['0', '-11', 'middle'],
    b: ['0', '12', 'middle'],
  };
  const [x, y, anchor] = attrs[side];
  text.setAttribute('x', x);
  text.setAttribute('y', y);
  text.setAttribute('text-anchor', anchor);
}

const FONT: Record<LabelKind, { px: number; weight: number; style?: string }> = {
  cap0: { px: 13, weight: 800 },
  cap1: { px: 12, weight: 700 },
  city: { px: 11, weight: 600 },
  town: { px: 10, weight: 500 },
  area: { px: 9.5, weight: 500 },
  state: { px: 10, weight: 700 },
  district: { px: 9.5, weight: 500, style: 'italic' },
  lm: { px: 10, weight: 600 },
  country: { px: 12, weight: 700 },
  ncap: { px: 11, weight: 600 },
  ncity: { px: 10, weight: 500 },
  sea: { px: 11, weight: 600, style: 'italic' },
  island: { px: 10, weight: 600, style: 'italic' },
  og: { px: 10, weight: 600 },
};
const FAMILY = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', 'Noto Sans Devanagari', 'Nirmala UI', sans-serif";

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, kind: LabelKind): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  const f = FONT[kind];
  if (!measureCtx) return text.length * f.px * 0.6;
  measureCtx.font = `${f.style ?? ''} ${f.weight} ${f.px}px ${FAMILY}`;
  const upper = kind === 'state' || kind === 'country';
  const w = measureCtx.measureText(upper ? text.toUpperCase() : text).width;
  return kind === 'state' || kind === 'country' || kind === 'sea' ? w * 1.15 : w; // letter spacing
}

function markerSvg(l: Label): string {
  switch (l.kind) {
    case 'cap0': return `<path class="mk-cap0" d="${STAR}"/>`;
    case 'cap1': return '<circle class="mk-cap1" r="4.5"/><circle class="mk-cap1-in" r="1.8"/>';
    case 'city': return '<circle class="mk-city" r="3.5"/>';
    case 'town': return '<circle class="mk-town" r="2.5"/>';
    case 'area': return '<circle class="mk-area" r="1.8"/>';
    case 'ncap': return '<rect class="mk-ncap" x="-3.5" y="-3.5" width="7" height="7"/>';
    case 'ncity': return '<circle class="mk-ncity" r="2.5"/>';
    case 'lm': return `<rect class="mk-lm mk-lm--${l.lmKind}" x="-3.5" y="-3.5" width="7" height="7" transform="rotate(45)"/>`;
    default: return '';
  }
}

/** Area names sit centred on their point, with no marker. */
function isCentred(kind: LabelKind): boolean {
  return kind === 'state' || kind === 'district' || kind === 'country' || kind === 'sea' || kind === 'island';
}

function labelSvg(l: Label): string {
  const centred = isCentred(l.kind);
  return `<g class="pl pl--${l.kind}" display="none">${markerSvg(l)}<text ${centred ? 'text-anchor="middle"' : 'x="7"'} dy="0.35em">${esc(l.text)}</text></g>`;
}

// ---------- drawing ----------

// Fires state panel "See on the map" (firesPanels.ts): zoom onto this state the next time the map mounts.
let pendingState: string | null = null;
export function focusStateOnNextMap(code: string): void {
  pendingState = code;
}

export async function mountLiveMap(
  section: HTMLElement,
  data: AppData,
  lang: Lang,
  onState: (code: string) => void,
  onFail: () => void,
): Promise<void> {
  let topo: StatesTopo;
  // Neighbours are optional: the map works without them.
  const neighboursFile = getJson<NeighboursTopo>('neighbours.topo.json').catch((err) => {
    console.error(err);
    return null;
  });
  try {
    topo = await getJson<StatesTopo>('india-states.topo.json');
  } catch (err) {
    console.error(err);
    onFail();
    return;
  }
  if (!section.isConnected) return; // page changed while loading

  const fc = feature(topo, topo.objects.states) as FeatureCollection<Geometry, StateProps>;
  const svgEl = section.querySelector<SVGSVGElement>('.livemap__svg')!;
  const tip = section.querySelector<HTMLElement>('.livemap__tip')!;
  const pop = section.querySelector<HTMLElement>('.livemap__pop')!;
  const levelEl = section.querySelector<HTMLElement>('.livemap__level')!;

  const projection = geoMercator().fitExtent([[24, 24], [W - 24, H - 24]], fc as GeoPermissibleObjects);
  const path = geoPath(projection);
  const project = (lon: number, lat: number) => projection([lon, lat]) ?? [0, 0];

  const counts = countByState(onePerTwin(data.stories, lang)); // news: a story in both languages counts once
  const max = Math.max(0, ...counts.values());
  const alerts = activeAlerts(data.alerts);
  const alertStates = new Set(alerts.flatMap((a) => a.states));
  const features = fc.features as Feature<Geometry, StateProps>[];

  // States (fill only; borders are drawn once, on top, from the shared mesh)
  const statePaths = features
    .map((f) => {
      const code = f.properties.code;
      const s = getState(code);
      const n = counts.get(code) ?? 0;
      const name = s ? pick(s.name, lang) : code;
      const island = code === 'AN' || code === 'LD' ? ' st--island' : '';
      return `<path class="st l${level(n, max)}${island}" d="${path(f) ?? ''}" data-code="${esc(code)}"
                tabindex="0" role="link" aria-label="${esc(name)}: ${n} ${esc(t(n === 1 ? 'storyCountOne' : 'storiesCount', lang))}"></path>`;
    })
    .join('');

  const inner = mesh(topo, topo.objects.states, (a, b) => a !== b) as MultiLineString;
  const outer = mesh(topo, topo.objects.states, (a, b) => a === b) as MultiLineString;

  const alertPaths = features
    .filter((f) => alertStates.has(f.properties.code))
    .map((f) => `<path class="al" d="${path(f) ?? ''}"></path>`)
    .join('');

  // Story dots: at the story's place, or the state centre if it has none
  const centres = new Map<string, [number, number]>();
  for (const f of features) centres.set(f.properties.code, path.centroid(f));
  const dotItems = onePerTwin(data.stories, lang) // news: one dot for a story in both languages
    .filter((s) => s.place || centres.has(s.state))
    .map((s) => ({ s, xy: s.place ? project(s.place.lon, s.place.lat) : centres.get(s.state)! }));
  // Real stories have no exact place yet, so several in one state share the state centre:
  // spread them in a small ring (newest/most important stays in the middle).
  const sameSpot = new Map<string, number>();
  for (const d of dotItems) {
    const key = `${Math.round(d.xy[0])},${Math.round(d.xy[1])}`;
    const n = sameSpot.get(key) ?? 0;
    sameSpot.set(key, n + 1);
    if (n > 0) {
      const ring = n <= 6 ? 1 : 2;
      const a = ((n - 1) % 6) * (Math.PI / 3) + (ring === 2 ? Math.PI / 6 : 0);
      d.xy = [d.xy[0] + Math.cos(a) * 9 * ring, d.xy[1] + Math.sin(a) * 9 * ring];
    }
  }
  const dots = dotItems
    .map(({ s, xy: [x, y] }) =>
      `<g class="dot${s.rank <= 3 ? ' dot--top' : ''}" data-id="${esc(s.id)}" transform="translate(${x},${y})"
          tabindex="0" role="button" aria-label="${esc(pick(s.headline, lang))}">
         <circle class="dot__ring" r="13"></circle><circle class="dot__core" r="6"></circle>
       </g>`)
    .join('');

  svgEl.innerHTML = `
    <defs>
      <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M40 0H0V40" fill="none" class="gridline"/>
      </pattern>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#grid)"></rect>
    <g class="zoomable">
      <g class="neighbours"></g>
      <g class="states">${statePaths}</g>
      <g class="districts"></g>
      <path class="border-state" d="${path(inner) ?? ''}"></path>
      <path class="border-india" d="${path(outer) ?? ''}"></path>
      <path class="isle-dots" d="${LAKSHADWEEP_ISLANDS.map(([lat, lon]) => {
        const [x, y] = project(lon, lat);
        return `M${x.toFixed(1)} ${y.toFixed(1)}h0`;
      }).join('')}"></path>
      <g class="alerts">${alertPaths}</g>
      ${MAP_LAYERS.filter((l) => !CORE_LAYERS.has(l.id)).map((l) => `<g class="layer layer-${esc(l.id)}"></g>`).join('')}
      <g class="places"></g>
      <g class="dots">${dots}</g>
    </g>`;

  // Neighbouring countries, drawn underneath India. India's states are drawn
  // on top of them, so India's official outline always wins where they overlap.
  neighboursFile.then((nt) => {
    if (!nt || !section.isConnected) return;
    const countries = feature(nt, nt.objects.countries) as FeatureCollection<Geometry, { code: string }>;
    svgEl.querySelector('.neighbours')!.innerHTML = countries.features
      .map((f) => `<path class="nb" d="${path(f) ?? ''}" data-country="${esc(f.properties.code)}"></path>`)
      .join('');
  });

  const g = svgEl.querySelector<SVGGElement>('.zoomable')!;
  const placesG = svgEl.querySelector<SVGGElement>('.places')!;
  const dotEls = [...svgEl.querySelectorAll<SVGGElement>('.dot')].map((el, i) => ({ el, xy: dotItems[i].xy }));

  // ---- Internet layer (internetLayer.ts): states the source names, plus a national notice under the map
  const net = internetLayer({
    section, group: svgEl.querySelector<SVGGElement>('.layer-internet')!, features, path, lang,
    onDrawn: () => scheduleUpdate(),
    openPop: (html, el) => {
      hideTip();
      clearActive();
      pop.innerHTML = html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      el?.classList.add('is-active');
    },
  });

  // ---- Government updates layer (governmentLayer.ts): a notice icon on each state with a source
  const gov = governmentLayer({
    section, group: svgEl.querySelector<SVGGElement>('.layer-government')!, features, path, lang,
    onDrawn: () => scheduleUpdate(),
    openPop: (html, el) => {
      hideTip();
      clearActive();
      pop.innerHTML = html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      el?.classList.add('is-active');
    },
  });

  // ---- weather badges: weather.json is fetched the first time the layer is switched on
  type Badge = { c: CityWeather; el: SVGGElement; x: number; y: number; w: number; minK: number };
  let badges: Badge[] = [];
  let weather: WeatherData | null = null;
  /** Every badge's weather: the cities, then one per district. A badge's data-wx is its index here. */
  let wxItems: CityWeather[] = [];
  /** District shapes and their weather, for tapping a district when zoomed in. */
  let wxDistricts: { f: Feature<Geometry>; c: CityWeather }[] = [];
  let weatherRequested = false;

  /** District weather rows → badge items at each district's label point. */
  function districtWeather(d: WeatherData, dist: DistrictsFile): { items: CityWeather[]; shapes: { f: Feature<Geometry>; c: CityWeather }[] } {
    if (!d.districts?.length) return { items: [], shapes: [] };
    const features = (feature(dist.topo, dist.topo.objects.districts) as FeatureCollection<Geometry, { st: string }>).features;
    const index = new Map(dist.labels.map(([name, st], i) => [`${st}|${name}`, i]));
    const items: CityWeather[] = [];
    const shapes: { f: Feature<Geometry>; c: CityWeather }[] = [];
    for (const [st, name, tempC, minC, maxC, condition, rainMm, humidity, windKph, windDir, rain24Mm, days, feelsC, hourly, windDeg, uv] of d.districts) {
      const i = index.get(`${st}|${name}`);
      if (i === undefined) continue;
      const [, , lon, lat] = dist.labels[i];
      const state = getState(st);
      const c: CityWeather = {
        name: { en: name, hi: name }, lat, lon, tier: 3, tempC, minC, maxC, condition, rainMm, humidity, windKph, windDir, rain24Mm, days, feelsC, hourly, windDeg, uv,
        place: `${t('wxDistrictOf', lang)} · ${state ? pick(state.name, lang) : st}`,
      };
      items.push(c);
      shapes.push({ f: features[i], c });
    }
    return { items, shapes };
  }

  // ---- weather map views (off until switched on): one colour view at a time (rain, highs, lows),
  // and wind arrows on their own. All from the same MET Norway forecast as the badges.
  let wxView: WxView = 'off';
  let windOn = false;
  type WindMark = { el: SVGGElement; x: number; y: number; rot: number };
  let windMarks: WindMark[] = [];
  function drawWxViews() {
    const box = section.querySelector<HTMLElement>('.livemap__wxrain')!;
    const has = wxDistricts.some((x) => x.c.rain24Mm != null);
    box.hidden = !has;
    if (has) box.innerHTML = mapControl(wxView, windOn, lang);
    const g = svgEl.querySelector<SVGGElement>('.layer-weather .wxr');
    if (g) {
      if (wxView === 'rain') {
        g.innerHTML = wxDistricts
          .map(({ f, c }) => ({ f, band: rainBand(c.rain24Mm ?? 0) }))
          .filter(({ band }) => band !== 'none')
          .map(({ f, band }) => `<path class="wxr-d wxr-d--${band}" d="${path(f) ?? ''}"></path>`)
          .join('');
      } else if (wxView === 'high' || wxView === 'low') {
        g.innerHTML = wxDistricts
          .map(({ f, c }) => `<path class="wxt-d wxt-d--${tempStep(wxView === 'high' ? c.maxC : c.minC)}" d="${path(f) ?? ''}"></path>`)
          .join('');
      } else g.innerHTML = '';
    }
    const a = svgEl.querySelector<SVGGElement>('.layer-weather .wxa');
    if (a) {
      const list = windOn ? wxDistricts.filter(({ c }) => c.windDeg != null && c.windKph != null) : [];
      a.innerHTML = list.map(({ c }) => `<g class="wxa__a wxa__a--${windBand(c.windKph!)}" display="none">${windArrow(windBand(c.windKph!))}</g>`).join('');
      const els = a.querySelectorAll<SVGGElement>('.wxa__a');
      windMarks = list.map(({ c }, n) => {
        const [x, y] = project(c.lon, c.lat);
        return { el: els[n], x, y, rot: (c.windDeg! + 180) % 360 };
      });
    }
    scheduleUpdate();
  }
  section.addEventListener('click', (e) => {
    const el = e.target as HTMLElement;
    const v = el.closest<HTMLElement>('[data-wxview]');
    if (v) {
      const next = v.dataset.wxview as WxView;
      wxView = wxView === next ? 'off' : next;
      drawWxViews();
    } else if (el.closest('[data-wxwind]')) {
      windOn = !windOn;
      drawWxViews();
    }
    // Ports layer: the map key's groups are switches (major ports, other ports, harbours, lighthouses).
    const pk = el.closest<HTMLElement>('[data-ptkind]');
    if (pk) {
      togglePortKind(pk.dataset.ptkind as Port['kind']);
      pk.setAttribute('aria-pressed', String(!portKindsOff.has(pk.dataset.ptkind as Port['kind'])));
      scheduleUpdate();
    }
  });

  function ensureWeather() {
    if (!layerOn.weather || weatherRequested) return;
    weatherRequested = true;
    loadWeather()
      .then(async (d) => {
        const dist = d.districts?.length ? await getJson<DistrictsFile>('india-districts.json') : null;
        return { d, dist };
      })
      .then(({ d, dist }) => {
        if (!section.isConnected) return;
        weather = d;
        const stale = isStale(d);
        const fromDistricts = dist ? districtWeather(d, dist) : { items: [], shapes: [] };
        wxItems = [...d.cities, ...fromDistricts.items];
        wxDistricts = fromDistricts.shapes;
        const items = wxItems.map((c, i) => ({ c, i, w: badgeWidth(c), xy: project(c.lon, c.lat) }));
        const layerG = svgEl.querySelector<SVGGElement>('.layer-weather')!;
        // Warned districts first (underneath), badges on top.
        layerG.innerHTML = `<g class="wxr"></g><g class="wxw"></g><g class="wxa"></g><g class="wxb">${items.map(({ c, i, w }) => badgeSvg(c, i, w, stale, lang)).join('')}</g>`;
        const els = layerG.querySelectorAll<SVGGElement>('.wx');
        badges = items
          .map(({ c, w, xy: [x, y] }, n) => ({
            c, el: els[n], x, y, w,
            minK: c.tier <= 1 ? SHOW_AT.weatherCapital : c.tier === 2 ? SHOW_AT.weatherCity : SHOW_AT.weatherDistrict,
          }))
          .sort((a, b) => a.c.tier - b.c.tier); // capitals get room first
        section.querySelector('.livemap__wxsrc')!.innerHTML = wxSourceLine(d, lang);
        section.querySelector('.livemap__wxairbox')!.innerHTML = airportsHtml(d, lang);
        drawWxViews();
        drawWarnings();
        scheduleUpdate();
      })
      .catch((err) => {
        console.error(err);
        weatherRequested = false;
        section.querySelector('.livemap__wxsrc')!.textContent = t('wxLoadError', lang);
      });
  }

  // ---- ports (portsLayer.ts): ports.json is fetched the first time the layer is switched on
  type PortMark = { p: Port; el: SVGGElement; name: SVGTextElement; x: number; y: number; w: number; side?: Side };
  let portMarks: PortMark[] = [];
  let ports: PortsData | null = null;
  let portsRequested = false;
  /** Official alerts and sea forecast for the ports (null until loaded; parts may be missing). */
  let portExtras: PortExtras | null = null;
  /** Real stories only: SAMPLE stories are never matched to a port. */
  const portStories = data.storiesSample ? [] : data.stories;
  function markPorts() {
    if (!ports || !portExtras) return;
    markPortAlerts(svgEl.querySelector('.layer-ports')!, section.querySelector('.livemap__ports'), ports.ports, portExtras);
  }
  function ensurePorts() {
    if (!layerOn.ports || portsRequested) return;
    portsRequested = true;
    loadPorts()
      .then((d) => {
        if (!section.isConnected) return;
        ports = d;
        const layerG = svgEl.querySelector<SVGGElement>('.layer-ports')!;
        layerG.innerHTML = d.ports.map((p, i) => portSvg(p, i, lang)).join('');
        const els = layerG.querySelectorAll<SVGGElement>('.pt');
        const order = { major: 0, minor: 1, other: 2, light: 3 };
        portMarks = d.ports
          .map((p, i) => {
            const [x, y] = project(p.lon, p.lat);
            const name = els[i].querySelector<SVGTextElement>('.pt__name')!;
            return { p, el: els[i], name, x, y, w: textWidth(name.textContent ?? '', 'town') };
          })
          .sort((a, b) => order[a.p.kind] - order[b.p.kind]); // major ports get room first
        section.querySelector('.livemap__portsrc')!.innerHTML = portsSourceLine(d, lang);
        scheduleUpdate();
        // What is happening at the ports: never blocks the markers, and each part may be missing.
        loadPortExtras().then((x) => {
          if (!section.isConnected) return;
          portExtras = x;
          markPorts();
          section.querySelector('.livemap__portsrc')!.innerHTML = portsSourceLine(d, lang, x);
        });
      })
      .catch((err) => {
        console.error(err);
        portsRequested = false;
        section.querySelector('.livemap__portsrc')!.textContent = t('portsLoadError', lang);
      });
  }
  // ---- air quality layer (airLayer.ts): station dots, fetched the first time it is switched on
  const air = createAirLayer({
    section, svgEl, project, lang, redraw: () => scheduleUpdate(), path: (f) => path(f),
    // "Air near me": centre the map on a point at zoom k (zb is set up further down)
    // (on wide maps the point goes right of centre, so the card on the left does not cover it)
    focus: (x, y, k) => {
      const r = svgEl.getBoundingClientRect();
      const s = Math.min(r.width / W, r.height / H) || 1;
      const visW = r.width / s;
      const cx = r.width > 560 ? (W - visW) / 2 + visW * 0.72 : W / 2;
      zb.transform(svg, zoomIdentity.translate(cx - x * k, H / 2 - y * k).scale(k));
    },
  });
  // ---- fires layer (firesLayer.ts): district circles, dots when zoomed in
  const fires = createFiresLayer({
    section, svgEl, project, lang, getTransform: () => transform, redraw: () => scheduleUpdate(),
    // fires layer: "Fires near me" centres the map on the reader's spot, as air's "near me" does
    focus: (x, y, k) => {
      const r = svgEl.getBoundingClientRect();
      const s = Math.min(r.width / W, r.height / H) || 1;
      const visW = r.width / s;
      const cx = r.width > 560 ? (W - visW) / 2 + visW * 0.72 : W / 2;
      zb.transform(svg, zoomIdentity.translate(cx - x * k, H / 2 - y * k).scale(k));
    },
  });
  // ---- gas pipelines & LNG layer (gasRoutesLayer.ts): pipeline lines under everything, LNG terminal markers
  const gas = createGasLayer({
    section, svgEl, project, lang, redraw: () => scheduleUpdate(),
    // oil & gas pipelines layer: "Show on map" zooms to the pipeline's box (at most zoom 6, as air's
    // "near me"; on wide maps right of centre, so the card does not cover it) and opens its card
    focus: (x0, y0, x1, y1) => {
      const r = svgEl.getBoundingClientRect();
      const s = Math.min(r.width / W, r.height / H) || 1;
      const visW = r.width / s;
      const k = Math.max(1, Math.min(6, 0.8 * Math.min(visW / Math.max(x1 - x0, 1), H / Math.max(y1 - y0, 1))));
      const cx = r.width > 560 ? (W - visW) / 2 + visW * 0.72 : W / 2;
      zb.transform(svg, zoomIdentity.translate(cx - ((x0 + x1) / 2) * k, H / 2 - ((y0 + y1) / 2) * k).scale(k));
    },
    open: (el) => activate(el), // oil & gas pipelines layer
    stories: data.stories, sample: !!data.storiesSample, // oil & gas pipelines layer: news naming a pipeline, terminal or refinery
  });
  // ---- heavy industry layer (industryLayer.ts): steel, cement and chemical plants
  const industry = createIndustryLayer({ section, svgEl, project, lang, stories: data.stories, sample: !!data.storiesSample, redraw: () => scheduleUpdate() });
  // ---- iron ore mines layer (ironOreLayer.ts): mines that give way to everything, placed after heavy industry
  const ironore = createIronOreLayer({ section, svgEl, project, lang, stories: data.stories, sample: !!data.storiesSample, centreOf: (c) => centres.get(c), redraw: () => scheduleUpdate() });
  // ---- business news layer (businessLayer.ts): tiles on states, read from stories.json
  const biz = createBusinessLayer({ section, svgEl, project, centreOf: (c) => centres.get(c), stories: data.stories, sample: !!data.storiesSample, lang, features, path, redraw: () => scheduleUpdate() });
  // ---- power plants layer (powerPlantsLayer.ts): plant markers by fuel, placed after every other marker and name
  const plants = createPowerPlantsLayer({
    section, svgEl, project, lang, redraw: () => scheduleUpdate(),
    // power plants: "Find a plant" centres the map on it at zoom k and opens its card (same placement as "Air near me")
    focus: (x, y, k) => {
      const r = svgEl.getBoundingClientRect();
      const s = Math.min(r.width / W, r.height / H) || 1;
      const visW = r.width / s;
      const cx = r.width > 560 ? (W - visW) / 2 + visW * 0.72 : W / 2;
      zb.transform(svg, zoomIdentity.translate(cx - x * k, H / 2 - y * k).scale(k));
    },
    openPop: (html, el) => { hideTip(); clearActive(); pop.innerHTML = html; pop.hidden = false; pop.querySelector<HTMLButtonElement>('.pop__close')!.focus(); el?.classList.add('is-active'); },
  });
  // ---- coal mines & terminals layer (coalLayer.ts): markers that give way to everything but fires
  const coal = createCoalLayer({
    section, svgEl, project, lang, redraw: () => scheduleUpdate(),
    // coal: "Find a mine" centres the map like the power plants finder and opens the card
    focus: (x, y, k) => {
      const r = svgEl.getBoundingClientRect();
      const s = Math.min(r.width / W, r.height / H) || 1;
      const visW = r.width / s;
      const cx = r.width > 560 ? (W - visW) / 2 + visW * 0.72 : W / 2;
      zb.transform(svg, zoomIdentity.translate(cx - x * k, H / 2 - y * k).scale(k));
    },
    openPop: (html, el) => { hideTip(); clearActive(); pop.innerHTML = html; pop.hidden = false; pop.querySelector<HTMLButtonElement>('.pop__close')!.focus(); el?.classList.add('is-active'); },
  });
  // railways and flights layer: the finder centres the map on a station or airport (same as "Air near me")
  const rail = createRailLayer({
    section, svgEl, project, lang, redraw: () => scheduleUpdate(),
    focus: (x, y, k) => {
      const r = svgEl.getBoundingClientRect();
      const s = Math.min(r.width / W, r.height / H) || 1;
      const visW = r.width / s;
      const cx = r.width > 560 ? (W - visW) / 2 + visW * 0.72 : W / 2;
      zb.transform(svg, zoomIdentity.translate(cx - x * k, H / 2 - y * k).scale(k));
    },
  });
  // ---- roads and highways layer (roadsLayer.ts): highway lines under everything, pipelines included
  const roads = createRoadsLayer({
    section, svgEl, project, lang, redraw: () => scheduleUpdate(),
    // "Find a road": fit the road's box in the view (zb is set up further down), at least zoom minK
    focusBox: (x0, y0, x1, y1, minK) => {
      const k = Math.min(MAX_ZOOM, Math.max(minK, 0.8 * Math.min(W / Math.max(x1 - x0, 1), H / Math.max(y1 - y0, 1))));
      zb.transform(svg, zoomIdentity.translate(W / 2 - ((x0 + x1) / 2) * k, H / 2 - ((y0 + y1) / 2) * k).scale(k));
    },
    openPop: (html, el) => { hideTip(); clearActive(); pop.innerHTML = html; pop.hidden = false; pop.querySelector<HTMLButtonElement>('.pop__close')!.focus(); el?.classList.add('is-active'); },
  }); // roads and highways layer
  // ---- power cuts layer (powerCutsLayer.ts): states shaded by yesterday's shortage, badges where there is room
  const power = createPowerLayer({ section, svgEl, features, path, lang, stories: data.stories, storiesSample: !!data.storiesSample, redraw: () => scheduleUpdate(), openPop: (html, el) => { hideTip(); clearActive(); pop.innerHTML = html; pop.hidden = false; pop.querySelector<HTMLButtonElement>('.pop__close')!.focus(); el?.classList.add('is-active'); } }); // power cuts layer

  // ---- fuel and food prices (pricesLayer.ts): a price tag at each metro city
  const prices = createPricesLayer({ section, svgEl, project, lang, stories: data.storiesSample ? [] : data.stories, redraw: () => scheduleUpdate() }); // prices layer
  // ---- methane plumes layer (methaneLayer.ts): satellite-seen methane sources
  const methane = createMethaneLayer({
    section, svgEl, project, lang, redraw: () => scheduleUpdate(),
    // "Biggest sources" list: centre the map on a source (as "Air near me" does), then open its card
    focus: (x, y, k) => {
      const r = svgEl.getBoundingClientRect();
      const sc = Math.min(r.width / W, r.height / H) || 1;
      const visW = r.width / sc;
      const cx = r.width > 560 ? (W - visW) / 2 + visW * 0.72 : W / 2;
      zb.transform(svg, zoomIdentity.translate(cx - x * k, H / 2 - y * k).scale(k));
    },
    open: (el) => activate(el),
  }); // methane plumes layer
  // ---- farming layer (farmingLayer.ts): a leaf (or a crop's price) per state, placed after all names
  const farming = createFarmingLayer({
    section, svgEl, centres, project, lang, redraw: () => scheduleUpdate(),
    // district shapes, for shading districts by price when zoomed in
    districts: () => getJson<DistrictsFile>('india-districts.json').then((d) => {
      const fs = (feature(d.topo, d.topo.objects.districts) as FeatureCollection<Geometry, { st: string }>).features;
      return { labels: d.labels, path: (i: number) => path(fs[i]) ?? '' };
    }),
  });
  // ---- health layer (healthLayer.ts): IDSP outbreak crosses, one per district
  const health = createHealthLayer({ section, svgEl, project, lang, redraw: () => scheduleUpdate() });
  // ---- floods layer (floodsLayer.ts): cyclone tracks/cones, flood signs, striped flood-alert districts
  const floods = createFloodsLayer({
    section, svgEl, project, lang, path: (f) => path(f), redraw: () => scheduleUpdate(),
    // floods layer: "Alerts near me" centres the map on the visitor's district (zb is set up further down)
    focus: (x, y, k) => {
      const r = svgEl.getBoundingClientRect();
      const s = Math.min(r.width / W, r.height / H) || 1;
      const visW = r.width / s;
      const cx = r.width > 560 ? (W - visW) / 2 + visW * 0.72 : W / 2;
      zb.transform(svg, zoomIdentity.translate(cx - x * k, H / 2 - y * k).scale(k));
    },
  });
  // ---- elections layer (electionsLayer.ts): states shaded by poll status, small tags with the next poll or last election year
  const elections = createElectionsLayer({
    section, svgEl, features, path, lang,
    redraw: () => scheduleUpdate(),
    openPop: (html, el) => {
      hideTip();
      clearActive();
      pop.innerHTML = html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      el?.classList.add('is-active');
    },
  });

  // ---- earthquakes (quakeLayer.ts): earthquakes.json is fetched the first time the layer is switched on.
  // Older quakes are drawn first, so the newest sit on top. Redrawn every minute, so
  // the age shading moves on and quakes older than the chosen period drop off while the page stays open.
  let quakes: QuakesData | null = null;
  let quakeList: Quake[] = [];
  let quakeMarks: { el: SVGGElement; x: number; y: number }[] = [];
  let quakesRequested = false;
  function drawQuakes() {
    if (!quakes) return;
    const now = Date.now();
    quakeList = currentQuakes(quakes, now).reverse();
    const layerG = svgEl.querySelector<SVGGElement>('.layer-earthquakes')!;
    layerG.innerHTML = quakeList.map((q, i) => quakeSvg(q, i, lang, now)).join('');
    const els = layerG.querySelectorAll<SVGGElement>('.eq');
    quakeMarks = quakeList.map((q, i) => {
      const [x, y] = project(q.lon, q.lat);
      return { el: els[i], x, y };
    });
    // The key is rewritten only when it changes, so a focused period button keeps its focus.
    const keyEl = section.querySelector<HTMLElement>('.livemap__eqkey')!;
    const keyHtml = quakesLegend(lang, quakes.minMag, quakes.days, quakes.tsunami);
    if (keyEl.dataset.html !== keyHtml) {
      keyEl.innerHTML = keyHtml;
      keyEl.dataset.html = keyHtml;
    }
    section.querySelector('.livemap__eqsrc')!.innerHTML = quakesSourceLine(quakes, quakeList.length, lang);
    scheduleUpdate();
  }
  function ensureQuakes() {
    if (!layerOn.earthquakes || quakesRequested) return;
    quakesRequested = true;
    loadQuakes()
      .then((d) => {
        if (!section.isConnected) return;
        quakes = d;
        drawQuakes();
      })
      .catch((err) => {
        console.error(err);
        quakesRequested = false;
        section.querySelector('.livemap__eqsrc')!.textContent = t('eqLoadError', lang);
      });
  }
  // Period buttons in the key (1, 3, 7, 15, 30 days).
  section.querySelector('.livemap__eqkey')!.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLButtonElement>('[data-eq-days]');
    if (!btn || btn.disabled) return;
    setQuakePeriod(Number(btn.dataset.eqDays));
    clearActive();
    drawQuakes();
    section.querySelector<HTMLButtonElement>(`.livemap__eqkey [data-eq-days="${btn.dataset.eqDays}"]`)?.focus();
  });
  const quakeTimer = window.setInterval(() => {
    if (!section.isConnected) return window.clearInterval(quakeTimer);
    drawQuakes();
  }, 60_000);

  // ---- official warnings: districts shaded by the highest active level.
  // Redrawn when a warning expires, so an ended warning disappears even if the page stays open.
  let warnByDistrict = new Map<number, WeatherWarning[]>();
  let districtLabels: DistrictsFile['labels'] = [];
  let shownWarnIds: string | null = null;
  function drawWarnings() {
    if (!weather) return;
    const active = activeWarnings(weather);
    const ids = active.map((w) => w.id).join(',');
    if (ids === shownWarnIds) return;
    shownWarnIds = ids;
    const warnG = svgEl.querySelector<SVGGElement>('.wxw')!;
    const legendEl = section.querySelector<HTMLElement>('.livemap__wxwarn')!;
    if (active.length === 0) {
      warnG.innerHTML = '';
      warnByDistrict = new Map();
      legendEl.hidden = true;
      return;
    }
    getJson<DistrictsFile>('india-districts.json')
      .then((d) => {
        if (!section.isConnected) return;
        const districts = feature(d.topo, d.topo.objects.districts) as FeatureCollection<Geometry, { st: string }>;
        const index = new Map(d.labels.map(([name, st], i) => [`${st}|${name.toLowerCase()}`, i]));
        const byDistrict = new Map<number, WeatherWarning[]>();
        for (const w of active) {
          for (const [st, name] of w.districts) {
            const i = index.get(`${st}|${name.toLowerCase()}`);
            if (i === undefined) {
              console.warn(`Warning ${w.id}: district not on the map: ${st} ${name}`);
              continue;
            }
            byDistrict.set(i, [...(byDistrict.get(i) ?? []), w]);
          }
        }
        warnG.innerHTML = [...byDistrict]
          .map(([i, ws]) => ({ i, ws, level: topLevel(ws) }))
          .sort((a, b) => levelRank(a.level) - levelRank(b.level)) // red drawn last, on top
          .map(({ i, ws, level }) =>
            `<path class="wxw-d wxw-d--${level}" d="${path(districts.features[i]) ?? ''}" data-d="${i}" tabindex="0" role="button"
                   aria-label="${esc(d.labels[i][0])}: ${esc(ws.map((w) => (lang === 'hi' ? w.event.hi ?? w.event.en : w.event.en ?? w.event.hi) ?? '').join(', '))}"></path>`)
          .join('');
        warnByDistrict = byDistrict;
        districtLabels = d.labels;
        legendEl.innerHTML = `${warnLegend(active, lang)}<p class="livemap__wxwsrc">${warnSourceLine(weather!, lang)}</p>`;
        legendEl.hidden = false;
      })
      .catch((err) => {
        console.error(err);
        shownWarnIds = null; // try again next time
      });
  }
  const expiryTimer = window.setInterval(() => {
    if (!section.isConnected) return window.clearInterval(expiryTimer);
    drawWarnings();
    markPorts(); // an ended alert loses its "!" too
  }, 60_000);

  function districtWarnings(target: Element): { name: string; stateName: string; ws: WeatherWarning[] } | null {
    const i = target.closest('.wxw-d')?.getAttribute('data-d');
    if (i == null) return null;
    const ws = warnByDistrict.get(Number(i));
    const label = districtLabels[Number(i)];
    if (!ws || !label) return null;
    const st = getState(label[1]);
    return { name: label[0], stateName: st ? pick(st.name, lang) : '', ws };
  }

  // ---- Oil & gas: fixed markers for oil and gas fields (oil-gas.json, fetched the first time the layer is switched on).
  // Markers always show while the layer is on; their names are labels (kind 'og') that wait for room like any other.
  type OgMarker = { m: OilGasMarker; el: SVGGElement; x: number; y: number; r: number };
  let ogMarkers: OgMarker[] = [];
  let oilGas: OilGasData | null = null;
  let oilGasRequested = false;
  function ensureOilGas() {
    if (!layerOn.oilgas || oilGasRequested) return;
    oilGasRequested = true;
    getJson<OilGasData>('oil-gas.json')
      .then((d) => {
        if (!section.isConnected) return;
        oilGas = d;
        const groups = groupSites(d.sites);
        const layerG = svgEl.querySelector<SVGGElement>('.layer-oilgas')!;
        layerG.innerHTML = groups.map((m, i) => ogMarkerSvg(m, i, lang)).join('');
        const els = layerG.querySelectorAll<SVGGElement>('.og');
        ogMarkers = groups.map((m, i) => {
          const [x, y] = project(m.lon, m.lat);
          return { m, el: els[i], x, y, r: markerRadius(m) };
        });
        addLabels(ogMarkers.map(({ m, x, y }) => ({
          x, y, text: markerLabel(m), kind: 'og' as const, layer: 'oilgas',
          priority: m.big ? 4.8 : 6.8, minK: m.big ? SHOW_AT.oilGasGroupName : SHOW_AT.oilGasFieldName,
        })));
        section.querySelector('.livemap__ogsrc')!.innerHTML = ogSourceLine(d, lang);
        section.querySelector('.livemap__ogtop')!.innerHTML = ogTopHtml(d, lang);
        scheduleUpdate();
      })
      .catch((err) => {
        console.error(err);
        oilGasRequested = false;
        section.querySelector('.livemap__ogsrc')!.textContent = t('ogLoadError', lang);
      });
  }

  // ---- labels: states now, cities and landmarks when places.json arrives,
  //      districts when the visitor first zooms in
  const labels: Label[] = [];
  let transform: ZoomTransform = zoomIdentity;
  let frame = 0;

  function addLabels(list: Label[]) {
    placesG.insertAdjacentHTML('beforeend', list.map(labelSvg).join(''));
    const els = placesG.querySelectorAll<SVGGElement>('.pl');
    const start = els.length - list.length;
    list.forEach((l, i) => {
      l.el = els[start + i];
      l.w = textWidth(l.text, l.kind);
    });
    labels.push(...list);
    labels.sort((a, b) => a.priority - b.priority);
    scheduleUpdate();
  }

  // State names, for the larger states and UTs
  addLabels(
    features
      .map((f) => getState(f.properties.code))
      .filter((s) => s && (s.kind === 'state' || ['JK', 'LA'].includes(s.code)))
      .map((s) => {
        const [x, y] = centres.get(s!.code)!;
        return { x, y, text: pick(s!.name, lang), kind: 'state' as const, priority: 3, minK: SHOW_AT.state };
      }),
  );

  // Seas, bays and the ocean, and India's island groups: always part of the base map.
  addLabels(
    WATER.map(([en, hi, lat, lon, kind, minK]) => {
      const [x, y] = project(lon, lat);
      // The big seas and island names are basic map facts: they get room before city names.
      return { x, y, text: lang === 'hi' ? hi : en, kind, priority: minK <= 1 ? 0.5 : 2, minK };
    }),
  );

  const neighbourNames = new Map<string, string>();
  getJson<PlacesFile>('places.json')
    .then((p) => {
      if (!section.isConnected) return;
      for (const [code, en, hi] of p.neighbourCountries) neighbourNames.set(code, lang === 'hi' ? hi : en);
      const tierKind: LabelKind[] = ['cap0', 'cap1', 'city', 'town'];
      const tierPriority = [0, 1, 4, 6];
      const tierMinK = [SHOW_AT.capital, SHOW_AT.capital, SHOW_AT.city, SHOW_AT.town];
      addLabels([
        ...p.cities.map(([en, hi, lat, lon, tier]) => {
          const [x, y] = project(lon, lat);
          // The big metro capitals get first pick of space among capitals, so a smaller capital's
          // name never pushes them out at India zoom.
          const priority = tier === 1 && METRO_CAPITALS.has(en) ? 0.8 : tierPriority[tier];
          return { x, y, text: lang === 'hi' ? hi : en, kind: tierKind[tier], priority, minK: tierMinK[tier] };
        }),
        ...p.landmarks.map(([en, hi, lat, lon, kind]) => {
          const [x, y] = project(lon, lat);
          return { x, y, text: lang === 'hi' ? hi : en, kind: 'lm' as const, lmKind: kind, priority: 5, minK: SHOW_AT.landmark };
        }),
        ...p.neighbourCountries.map(([, en, hi, lat, lon]) => {
          const [x, y] = project(lon, lat);
          return { x, y, text: lang === 'hi' ? hi : en, kind: 'country' as const, priority: 3.5, minK: SHOW_AT.country };
        }),
        ...p.neighbourCities.map(([en, hi, lat, lon, capital]) => {
          const [x, y] = project(lon, lat);
          return capital
            ? { x, y, text: lang === 'hi' ? hi : en, kind: 'ncap' as const, priority: 4.5, minK: SHOW_AT.neighbourCapital }
            : { x, y, text: lang === 'hi' ? hi : en, kind: 'ncity' as const, priority: 6.5, minK: SHOW_AT.neighbourCity };
        }),
      ]);
    })
    .catch((err) => console.error(err));

  let districtsRequested = false;
  function loadDistricts() {
    if (districtsRequested) return;
    districtsRequested = true;
    getJson<DistrictsFile>('india-districts.json')
      .then((d) => {
        if (!section.isConnected) return;
        // Only borders between districts of the same state: state borders are drawn already.
        const lines = mesh(d.topo, d.topo.objects.districts, (a, b) => a !== b && (a.properties as { st?: string })?.st === (b.properties as { st?: string })?.st);
        svgEl.querySelector('.districts')!.innerHTML = `<path class="border-district" d="${path(lines as MultiLineString) ?? ''}"></path>`;
        addLabels(
          d.labels.map(([name, , lon, lat]) => {
            const [x, y] = project(lon, lat);
            return { x, y, text: name, kind: 'district' as const, priority: 7, minK: SHOW_AT.district };
          }),
        );
      })
      .catch((err) => {
        console.error(err);
        districtsRequested = false;
      });
  }

  // ---- main areas inside districts (GeoNames), fetched the first time the visitor zooms in far
  let areasRequested = false;
  function loadAreas() {
    if (areasRequested) return;
    areasRequested = true;
    getJson<AreasFile>('areas.json')
      .then((a) => {
        if (!section.isConnected) return;
        addLabels(
          a.areas.map(([en, hi, lat, lon]) => {
            const [x, y] = project(lon, lat);
            return { x, y, text: lang === 'hi' && hi ? hi : en, kind: 'area' as const, priority: 8, minK: SHOW_AT.area };
          }),
        );
      })
      .catch((err) => {
        console.error(err);
        areasRequested = false;
      });
  }

  // ---- placing labels without overlaps

  function scheduleUpdate() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  function update() {
    frame = 0;
    const ctm = svgEl.getScreenCTM();
    if (!ctm || ctm.a === 0) return;
    const px = ctm.a; // screen pixels per map unit at zoom 1
    const s = 1 / px; // map units per screen pixel: keeps markers and text a fixed screen size
    const k = transform.k;
    net.resize(s / k);
    gov.resize(s / k); // government updates layer
    const rect = svgEl.getBoundingClientRect();
    const viewW = rect.width;
    const viewH = rect.height;
    const offX = ctm.e - rect.left; // includes letterboxing from preserveAspectRatio="meet"
    const offY = ctm.f - rect.top;
    const toScreen = (x: number, y: number): [number, number] => [
      (transform.x + k * x) * px + offX,
      (transform.y + k * y) * px + offY,
    ];
    const scale = `scale(${s / k})`;

    // Story dots reserve their space first, so labels never cover a dot.
    // Point labels try the right, left, top and bottom of their marker.
    // A capital may sit over a story dot if there is no other room,
    // but no label ever overlaps another label.
    const taken = new BoxGrid(); // labels
    const dotBoxes = new BoxGrid(); // story dots
    const free = (b: [number, number, number, number]) => !taken.hits(...b) && !dotBoxes.hits(...b);
    for (const d of dotEls) {
      d.el.setAttribute('transform', `translate(${d.xy[0]},${d.xy[1]}) ${scale}`);
      if (layerOn.news) {
        const [sx, sy] = toScreen(d.xy[0], d.xy[1]);
        dotBoxes.add(sx - 7, sy - 7, sx + 7, sy + 7);
      }
    }

    // Earthquake circles keep a fixed screen size; they do not push labels away.
    for (const m of quakeMarks) m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${scale}`);

    // Oil & gas markers: always shown while the layer is on. Other labels keep clear of them,
    // except capitals (base map first), which may sit over a marker if there is no other room.
    const ogBoxes = new BoxGrid();
    for (const o of ogMarkers) {
      let show = !!layerOn.oilgas;
      if (show) {
        const [sx, sy] = toScreen(o.x, o.y);
        show = sx > -10 && sx < viewW + 10 && sy > -10 && sy < viewH + 10;
        if (show) ogBoxes.add(sx - o.r, sy - o.r, sx + o.r, sy + o.r);
      }
      if (show) {
        o.el.setAttribute('transform', `translate(${o.x},${o.y}) ${scale}`);
        o.el.removeAttribute('display');
      } else {
        o.el.setAttribute('display', 'none');
      }
    }

    // Port markers (ports layer), first pass: where each port could go. A smaller port waits for more
    // zoom when it would cover a bigger one, and every port gives way to the oil & gas signs.
    // Weather badges keep clear of these places. The base map's names and capital markers are placed
    // later without regard to ports, and the second pass below then hides or shrinks any port that
    // would cover one of them: names win.
    const portBoxes = new BoxGrid();
    const portHits = new BoxGrid(); // railways and flights layer: ports' 24 px tap circles (portsLayer HIT_R = 12)
    // A major port whose full anchor would cover an oil & gas sign may still get a small dot.
    const portSpots: { m: PortMark; sx: number; sy: number; r: number; fullOk: boolean }[] = [];
    const majorDots = new BoxGrid(); // where major ports' small dots would go: place names try to leave these free
    const sd = PORT_SMALL_R + 1;
    for (const m of portMarks) {
      if (!layerOn.ports || portKindsOff.has(m.p.kind) || k < PORT_SHOW_AT[m.p.kind].mark) continue;
      const [sx, sy] = toScreen(m.x, m.y);
      const r = PORT_R[m.p.kind] + 1;
      const major = m.p.kind === 'major';
      const inner = major ? r * 0.5 : r; // major ports may touch each other a little
      const inView = sx > -r && sx < viewW + r && sy > -r && sy < viewH + r;
      if (!inView || portBoxes.hits(sx - inner, sy - inner, sx + inner, sy + inner)) continue;
      const fullOk = !ogBoxes.hits(sx - r, sy - r, sx + r, sy + r);
      if (!fullOk && !(major && !ogBoxes.hits(sx - sd, sy - sd, sx + sd, sy + sd))) continue;
      const b = fullOk ? r : sd;
      portBoxes.add(sx - b, sy - b, sx + b, sy + b);
      if (major) majorDots.add(sx - sd, sy - sd, sx + sd, sy + sd);
      portSpots.push({ m, sx, sy, r, fullOk });
      portHits.add(sx - 12, sy - 12, sx + 12, sy + 12); // railways and flights layer
    }
    // Air quality dots (air quality layer): after badges, before labels.
    air.place({ toScreen, scale, viewW, viewH, taken, dotBoxes, own: new BoxGrid(), k });
    gas.place({ toScreen, scale, viewW, viewH, dotBoxes }); // gas pipelines & LNG layer: terminal markers
    biz.place({ toScreen, scale, viewW, viewH, dotBoxes }); // business news layer
    rail.place({ toScreen, scale, viewW, viewH, k, dotBoxes, avoid: [portBoxes, portHits] }); // railways and flights layer: airport and station markers, clear of ports and their tap circles
    roads.place({ toScreen, scale, viewW, viewH, k }); // roads and highways layer: spurs when zoomed in
    health.place({ toScreen, scale, viewW, viewH, taken, dotBoxes, own: new BoxGrid() }); // health layer: crosses, before names
    floods.reserve({ toScreen, scale, viewW, viewH, k, dotBoxes }); // floods layer: cyclone signs keep their room

    // Weather badges sit just above their city, after every point marker and before labels:
    // a badge never covers a port, oil & gas sign, gas terminal, internet icon, earthquake circle,
    // air dot or capital marker (it hides instead), and a city's name moves beside or below its badge.
    const markBoxes = new BoxGrid();
    if (layerOn.weather) {
      for (const l of labels) {
        if ((l.kind === 'cap0' || l.kind === 'cap1') && k >= l.minK) {
          const [sx, sy] = toScreen(l.x, l.y);
          markBoxes.add(sx - 5, sy - 5, sx + 5, sy + 5);
        }
      }
      const addEl = (el: Element) => {
        if (el.closest('[display="none"]')) return;
        const r = el.getBoundingClientRect();
        if (r.width || r.height) markBoxes.add(r.left - rect.left, r.top - rect.top, r.right - rect.left, r.bottom - rect.top);
      };
      if (layerOn.earthquakes) svgEl.querySelectorAll('.layer-earthquakes .eq__c').forEach(addEl);
      svgEl.querySelectorAll('.net-ic').forEach(addEl);
      if (layerOn.rail) svgEl.querySelectorAll('.layer-rail :is(.rl-a__disc, .rl-s__sq, .rl-ms__dot)').forEach(addEl); // railways and flights layer
    }
    // Wind arrows: a fixed screen size, at least 20 px apart, under the badges.
    const windGrid = new BoxGrid();
    for (const m of windMarks) {
      let show = layerOn.weather && windOn;
      if (show) {
        const [sx, sy] = toScreen(m.x, m.y);
        const box: [number, number, number, number] = [sx - 10, sy - 10, sx + 10, sy + 10];
        show = box[2] > 0 && box[0] < viewW && box[3] > 0 && box[1] < viewH && !windGrid.hits(...box);
        if (show) windGrid.add(...box);
      }
      if (show) {
        m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${scale} rotate(${m.rot})`);
        m.el.removeAttribute('display');
      } else m.el.setAttribute('display', 'none');
    }

    // The map's own buttons and the zoom-level note sit over the map: a badge there would be hidden
    // under them (Srinagar under the note, Itanagar under the zoom buttons on phones).
    const overlayBoxes = new BoxGrid();
    section.querySelectorAll<HTMLElement>('.livemap__zoom, .livemap__level').forEach((o) => {
      if (o.hidden || !o.textContent?.trim() && !o.children.length) return;
      const r = o.getBoundingClientRect();
      if (r.width && r.height) overlayBoxes.add(r.left - rect.left - 2, r.top - rect.top - 2, r.right - rect.left + 2, r.bottom - rect.top + 2);
    });
    for (const b of badges) {
      let show = layerOn.weather && k >= b.minK;
      let dx = 0;
      let dy = 0;
      if (show) {
        const [sx, sy] = toScreen(b.x, b.y);
        // Above the place first; only when the map's buttons or note are in the way, below it, then beside it.
        const spots: [number, number][] = [[0, 0]];
        const top: [number, number, number, number] = [sx - b.w / 2 - 1, sy + BADGE.top - 1, sx + b.w / 2 + 1, sy + BADGE.bottom];
        if (overlayBoxes.hits(...top)) {
          const mid = -BADGE.h / 2 - BADGE.top; // badge centred on the place's height
          spots.push([0, 8 - BADGE.top], [-(b.w / 2 + 10), mid], [b.w / 2 + 10, mid]);
        }
        show = false;
        for (const [ox, oy] of spots) {
          const box: [number, number, number, number] = [top[0] + ox, top[1] + oy, top[2] + ox, top[3] + oy];
          const inView = box[2] > 0 && box[0] < viewW && box[3] > 0 && box[1] < viewH;
          // Like capital names, a capital's badge may sit over a story dot if there is no other room
          // (dots are drawn on top, so they stay clickable), but never over another marker.
          const clear = !markBoxes.hits(...box) && !ogBoxes.hits(...box) && !portBoxes.hits(...box) && !overlayBoxes.hits(...box);
          if (inView && clear && (free(box) || (b.c.tier <= 1 && !taken.hits(...box)))) {
            taken.add(...box);
            [dx, dy, show] = [ox, oy, true];
            break;
          }
        }
      }
      if (show) {
        b.el.setAttribute('transform', `translate(${b.x},${b.y}) ${scale}`);
        placeBadge(b.el, dx, dy, b.w);
        b.el.removeAttribute('display');
      } else {
        b.el.setAttribute('display', 'none');
      }
    }

    // Capital markers are reserved before any name is placed, so no name's text can cover
    // another capital's dot (Bengaluru's name used to sit on Chennai's dot at India zoom).
    const capMarks = new BoxGrid();
    for (const l of labels) {
      if (l.el && (l.kind === 'cap0' || l.kind === 'cap1') && k >= l.minK) {
        const [sx, sy] = toScreen(l.x, l.y);
        // A capital whose dot would sit on another capital's dot (Puducherry next to Chennai
        // at India zoom) is hidden anyway, so it reserves nothing.
        if (!capMarks.hits(sx - 5, sy - 5, sx + 5, sy + 5)) capMarks.add(sx - 4, sy - 4, sx + 4, sy + 4);
      }
    }
    // City price tags (prices layer): only 4, after markers, weather badges and capital names,
    // before all other names (those take another side). Never over a capital's dot (capMarks);
    // smaller places come after and keep clear of the tags themselves.
    let pricesPlaced = false;
    const placePrices = () => {
      pricesPlaced = true;
      prices.place({ toScreen, scale, viewW, viewH, taken, dotBoxes, avoid: [ogBoxes, portBoxes, markBoxes, capMarks] });
    };

    const baseBoxes = new BoxGrid(); // the base map's place names with their markers (ports give way to these)
    const areaBoxes = new BoxGrid(); // state, sea and other area names (a full port anchor keeps off them too)
    const nameText = new BoxGrid(); // just the text of those place names (a small port dot may touch a marker, never the text)
    for (const l of labels) {
      if (!pricesPlaced && l.priority > 1) placePrices(); // prices layer
      if (!l.el) continue;
      let show = k >= l.minK && (!l.layer || !!layerOn[l.layer]);
      let markOnly = false;
      if (show) {
        const [sx, sy] = toScreen(l.x, l.y);
        const h = FONT[l.kind].px + 4;
        const w = l.w ?? 40;
        if (sx < -w || sx > viewW + w || sy < -h || sy > viewH + h) {
          show = false;
        } else if (isCentred(l.kind)) {
          const box: [number, number, number, number] = [sx - w / 2 - 2, sy - h / 2, sx + w / 2 + 2, sy + h / 2];
          show = free(box) && !ogBoxes.hits(...box) && !capMarks.hits(...box) && (!l.layer || !portBoxes.hits(...box));
          if (show) taken.add(...box);
          if (show && !l.layer) areaBoxes.add(...box);
        } else {
          const capital = l.kind === 'cap0' || l.kind === 'cap1';
          // Oil & gas names: their marker is drawn (and reserved) separately, so only the text needs room.
          const box = l.kind === 'og' ? textBox : labelBox;
          const clearOfCaps = (sd: Side) => !capMarks.hits(...textBox(sx, sy, w, h, sd));
          const fits = (sd: Side) => !taken.hits(...box(sx, sy, w, h, sd)) && !dotBoxes.hits(...textBox(sx, sy, w, h, sd)) && !ogBoxes.hits(...box(sx, sy, w, h, sd)) && clearOfCaps(sd)
            && (!l.layer || !portBoxes.hits(...textBox(sx, sy, w, h, sd)));
          // A place name first tries the sides where its text leaves a major port's dot free.
          let side = (l.layer ? undefined : SIDES.find((sd) => fits(sd) && !majorDots.hits(...textBox(sx, sy, w, h, sd)))) ?? SIDES.find(fits);
          // A capital may then sit over story dots, and only its text and its own dot need room.
          const ownDotFree = capital && !taken.hits(sx - 4, sy - 4, sx + 4, sy + 4);
          if (!side && ownDotFree) side = SIDES.find((sd) => !taken.hits(...textBox(sx, sy, w, h, sd)) && clearOfCaps(sd));
          show = side !== undefined;
          if (side) {
            setSide(l, side);
            // Reserve the text and the marker, not the whole box around them: for a name above or
            // below its dot, the box spans the name's width at the dot's height and would hide a
            // capital dot standing next to it (Chennai beside Bengaluru at India zoom).
            taken.add(...textBox(sx, sy, w, h, side));
            if (l.kind !== 'og') taken.add(sx - 5, sy - 5, sx + 5, sy + 5);
            if (!l.layer) {
              // Ports layer: ports give way to place names and their markers; small port dots only to the text.
              baseBoxes.add(...textBox(sx, sy, w, h, side));
              baseBoxes.add(sx - 5, sy - 5, sx + 5, sy + 5);
              nameText.add(...textBox(sx, sy, w, h, side));
            }
          } else if (ownDotFree) {
            // No room for the name: a capital still keeps its marker (the name shows on zoom or hover).
            show = true;
            markOnly = true;
            taken.add(sx - 5, sy - 5, sx + 5, sy + 5);
            if (!l.layer) baseBoxes.add(sx - 5, sy - 5, sx + 5, sy + 5); // ports layer
          }
        }
      }
      if (show) {
        l.el.setAttribute('transform', `translate(${l.x},${l.y}) ${scale}`);
        l.el.removeAttribute('display');
        const text = l.el.querySelector('text');
        if (text) {
          if (markOnly) text.setAttribute('display', 'none');
          else text.removeAttribute('display');
        }
      } else {
        l.el.setAttribute('display', 'none');
      }
    }

    health.yieldTo(nameText); // health layer: a cross that a place name landed on gives way

    // Port markers, second pass: a port that would cover a base map name or capital marker gives way.
    // A major port then shrinks to a small dot (still tappable) if that misses the place names' text
    // (it may sit beside a city marker, or on a sea or state name), so it stays
    // findable at all-India zoom; a smaller port waits for more zoom.
    const shownPorts: PortMark[] = [];
    const placed = new Set<PortMark>();
    // Gas terminals (gas pipelines & LNG layer) often stand at a port: the terminal keeps its place.
    const termBoxes = new BoxGrid();
    if (portSpots.length) {
      svgEl.querySelectorAll('.gr-t__disc').forEach((el) => {
        if (el.closest('[display="none"]')) return;
        const b = el.getBoundingClientRect();
        if (b.width || b.height) termBoxes.add(b.left - rect.left, b.top - rect.top, b.right - rect.left, b.bottom - rect.top);
      });
    }
    for (const { m, sx, sy, r, fullOk } of portSpots) {
      let small = false;
      let show = fullOk && !baseBoxes.hits(sx - r, sy - r, sx + r, sy + r) && !areaBoxes.hits(sx - r, sy - r, sx + r, sy + r) && !termBoxes.hits(sx - r, sy - r, sx + r, sy + r);
      if (!show && m.p.kind === 'major') {
        const d = PORT_SMALL_R + 1;
        const t = d + 2; // a little margin: the text boxes are estimates
        small = show = !nameText.hits(sx - t, sy - t, sx + t, sy + t) && !termBoxes.hits(sx - d, sy - d, sx + d, sy + d);
      }
      if (!show) continue;
      const d = small ? PORT_SMALL_R + 1 : r;
      dotBoxes.add(sx - d, sy - d, sx + d, sy + d); // later names, badges and fire circles keep off it
      placed.add(m);
      m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${scale}`);
      m.el.removeAttribute('display');
      if (m.el.classList.contains('pt--small') !== small) {
        // The ring shrinks to a plain dot; the tap area stays full size.
        m.el.classList.toggle('pt--small', small);
        m.el.querySelector('.pt__ring')?.setAttribute('r', String(small ? PORT_SMALL_R : PORT_R[m.p.kind]));
      }
      if (small) m.name.setAttribute('display', 'none'); // its name comes back with more zoom
      else shownPorts.push(m);
    }
    for (const m of portMarks) if (!placed.has(m)) m.el.setAttribute('display', 'none');
    if (!pricesPlaced) placePrices(); // prices layer

    // Port names last: they appear with zoom and only where no other label, dot or marker is.
    for (const m of shownPorts) {
      const R = PORT_R[m.p.kind] + 1;
      const h = FONT.town.px + 4;
      const nameBox = (sx: number, sy: number, sd: Side): [number, number, number, number] => {
        switch (sd) {
          case 'r': return [sx + R, sy - h / 2, sx + R + 3 + m.w, sy + h / 2];
          case 'l': return [sx - R - 3 - m.w, sy - h / 2, sx - R, sy + h / 2];
          case 't': return [sx - m.w / 2 - 2, sy - R - h, sx + m.w / 2 + 2, sy - R];
          case 'b': return [sx - m.w / 2 - 2, sy + R, sx + m.w / 2 + 2, sy + R + h];
        }
      };
      let side: Side | undefined;
      if (k >= PORT_SHOW_AT[m.p.kind].name) {
        const [sx, sy] = toScreen(m.x, m.y);
        side = SIDES.find((sd) => free(nameBox(sx, sy, sd)));
        if (side) taken.add(...nameBox(sx, sy, side));
      }
      if (side) {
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
      } else {
        m.name.setAttribute('display', 'none');
      }
    }

    // Air quality city badges (air quality layer): after all names, only in free room.
    air.placeCities({ toScreen, scale, viewW, viewH, taken, dotBoxes, k });
    gas.placeNames({ k, taken, dotBoxes }); // gas pipelines & LNG layer: terminal names
    rail.placeNames({ k, taken, dotBoxes }); // railways and flights layer: airport codes and station names
    elections.place({ toScreen, scale, viewW, viewH, taken, dotBoxes }); // elections layer: tags after names, before industry, plants, coal, fires
    // Plants (heavy industry layer): after every name and marker, so they give way; before fires.
    industry.place({ toScreen, scale, viewW, viewH, k, taken, dotBoxes, own: new BoxGrid() });
    ironore.place({ toScreen, scale, viewW, viewH, k, taken, dotBoxes, own: new BoxGrid() }); // iron ore mines layer: after plants, before fires
    plants.place({ toScreen, scale, viewW, viewH, k, taken, dotBoxes, own: new BoxGrid() }); // power plants layer: gives way to all of the above

    coal.place({ toScreen, scale, viewW, viewH, k, taken, dotBoxes, own: new BoxGrid() }); // coal mines & terminals layer: after all names and markers
    roads.placeNames({ k, taken, dotBoxes }); // roads and highways layer: road number signs
    power.place({ toScreen, scale, viewW, viewH, taken, dotBoxes }); // power cuts layer: badges, only in free room
    // Methane sources (methane plumes layer): give way to names, markers and plants; before fires.
    methane.place({ toScreen, scale, viewW, viewH, k, taken, dotBoxes, own: new BoxGrid() });
    farming.place({ toScreen, scale, viewW, viewH, k, taken, dotBoxes }); // farming layer: state markers (district prices when zoomed in), only in free room

    floods.place({ toScreen, scale, viewW, viewH, k, taken, dotBoxes }); // floods layer: after all names, gives way
    // Fire circles (fires layer): last of all, so names and every other marker win the room.
    fires.place({ toScreen, scale, viewW, viewH, k, taken, dotBoxes, own: new BoxGrid() });

    svgEl.classList.toggle('show-districts', k >= SHOW_AT.districtLines);
    svgEl.classList.toggle('is-far', k < FAR_BELOW); // smaller station signs at the all-India view (main.css)
    levelEl.textContent = zoomLevelText(k, lang);
    scheduleUnstack();
  }

  // ---- no stacking: after every layer has placed its icons, an icon that still lands on another
  // layer's icon gives way, in UNSTACK_ORDER. It is hidden by a class (main.css .is-crowded), so each
  // layer's own show/hide stays as it was, and it shows again when zooming in makes room.
  // Runs once the map is still, not on every zoom frame.
  let unstackTimer = 0;
  function scheduleUnstack() {
    clearTimeout(unstackTimer);
    unstackTimer = window.setTimeout(unstack, 120);
  }
  function unstack() {
    svgEl.querySelectorAll('.is-crowded').forEach((e) => e.classList.remove('is-crowded'));
    const box = svgEl.getBoundingClientRect();
    const kept = new BoxGrid();
    for (const id of UNSTACK_ORDER) {
      if (!layerOn[id]) continue;
      const layerG = svgEl.querySelector(`.layer-${id}`);
      if (!layerG) continue;
      // a layer spaces its own icons; here it only gives way to the layers before it
      const mine: [number, number, number, number][] = [];
      for (const el of layerG.querySelectorAll<SVGGraphicsElement>(UNSTACK_UNIT)) {
        if (!shownIn(el, layerG)) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || r.right < box.left || r.left > box.right || r.bottom < box.top || r.top > box.bottom) continue;
        // 1.5 px leeway: icons that only graze each other both stay
        const b: [number, number, number, number] = [r.left - box.left + 1.5, r.top - box.top + 1.5, r.right - box.left - 1.5, r.bottom - box.top - 1.5];
        if (b[2] <= b[0] || b[3] <= b[1]) continue;
        if (kept.hits(...b)) el.classList.add('is-crowded');
        else mine.push(b);
      }
      for (const b of mine) kept.add(...b);
    }
  }

  // ---- zoom and pan
  const svg = select(svgEl);
  const zb: ZoomBehavior<SVGSVGElement, unknown> = zoom<SVGSVGElement, unknown>()
    .scaleExtent([1, MAX_ZOOM])
    .translateExtent([[0, 0], [W, H]])
    // Page scroll stays normal: wheel zooms only with Ctrl/⌘, and one finger
    // pans the map only once it is zoomed in. Pinch always zooms.
    .filter((e: Event) => {
      if (e.type === 'wheel') return (e as WheelEvent).ctrlKey || (e as WheelEvent).metaKey;
      if (e.type === 'touchstart') return (e as TouchEvent).touches.length > 1 || transform.k > 1;
      return !(e as MouseEvent).button;
    })
    .on('zoom', (e: D3ZoomEvent<SVGSVGElement, unknown>) => {
      transform = e.transform;
      g.setAttribute('transform', transform.toString());
      svgEl.style.touchAction = transform.k > 1 ? 'none' : 'pan-x pan-y';
      if (transform.k >= SHOW_AT.districtLines - 0.3) loadDistricts();
      if (transform.k >= SHOW_AT.area - 0.8) loadAreas();
      hideTip();
      scheduleUpdate();
    });

  svg.call(zb);
  svgEl.style.touchAction = 'pan-x pan-y';
  new ResizeObserver(scheduleUpdate).observe(svgEl);
  applyLayers(section);
  scheduleUpdate();
  // fires layer: a pending "zoom to this state" from a state page (focusStateOnNextMap)
  const focusSt = features.find((f) => f.properties.code === pendingState);
  pendingState = null;
  if (focusSt) {
    const [[x0, y0], [x1, y1]] = path.bounds(focusSt);
    const k = Math.max(1, Math.min(MAX_ZOOM, 0.85 / Math.max((x1 - x0) / W, (y1 - y0) / H)));
    zb.transform(svg, zoomIdentity.translate(W / 2 - (k * (x0 + x1)) / 2, H / 2 - (k * (y0 + y1)) / 2).scale(k));
  }

  section.querySelector('.livemap__zoom')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-zoom]');
    if (!b) return;
    if (b.dataset.zoom === 'in') zb.scaleBy(svg, 1.6);
    else if (b.dataset.zoom === 'out') zb.scaleBy(svg, 1 / 1.6);
    else zb.transform(svg, zoomIdentity);
  });

  // ---- Layers panel
  ensureWeather();
  ensurePorts();
  ensureOilGas();
  net.sync();
  gov.sync(); // government updates layer
  air.sync(); // air quality layer
  fires.sync(); // fires layer
  health.sync(); // health layer
  gas.sync(); // gas pipelines & LNG layer
  industry.sync(); // heavy industry layer
  ironore.sync(); // iron ore mines layer
  biz.sync(); // business news layer
  plants.sync(); // power plants layer
  coal.sync(); // coal mines & terminals layer
  rail.sync(); // railways and flights layer
  roads.sync(); // roads and highways layer
  power.sync(); // power cuts layer
  prices.sync(); // prices layer
  methane.sync(); // methane plumes layer
  farming.sync(); // farming layer
  floods.sync(); // floods layer
  elections.sync(); // elections layer
  ensureQuakes();
  bindLayersControl(section, lang, () => {
    ensureWeather();
    ensurePorts();
    ensureOilGas();
    net.sync();
    gov.sync(); // government updates layer
    air.sync(); // air quality layer
    fires.sync(); // fires layer
    health.sync(); // health layer
    gas.sync(); // gas pipelines & LNG layer
    industry.sync(); // heavy industry layer
    ironore.sync(); // iron ore mines layer
    biz.sync(); // business news layer
    plants.sync(); // power plants layer
    coal.sync(); // coal mines & terminals layer
    rail.sync(); // railways and flights layer
    roads.sync(); // roads and highways layer
    power.sync(); // power cuts layer
    prices.sync(); // prices layer
    methane.sync(); // methane plumes layer
    farming.sync(); // farming layer
    floods.sync(); // floods layer
    elections.sync(); // elections layer
    ensureQuakes();
    applyLayers(section);
    scheduleUpdate();
  });

  // ---- hover tooltip (mouse only)
  function hideTip() {
    tip.hidden = true;
  }
  svgEl.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const target = e.target as Element;
    const code = target.closest('.st')?.getAttribute('data-code');
    const dotId = target.closest('.dot')?.getAttribute('data-id');
    const country = target.closest('.nb')?.getAttribute('data-country');
    const wxIndex = target.closest('.wx')?.getAttribute('data-wx');
    const warned = districtWarnings(target);
    const ptIndex = target.closest('.pt')?.getAttribute('data-pt');
    const ogIndex = target.closest('.og')?.getAttribute('data-og');
    const eqIndex = target.closest('.eq')?.getAttribute('data-eq');
    let html = air.tip(target); // air quality layer
    if (!html) html = gas.tip(target); // gas pipelines & LNG layer
    if (!html) html = industry.tip(target); // heavy industry layer
    if (!html) html = ironore.tip(target); // iron ore mines layer
    if (!html) html = biz.tip(target); // business news layer
    if (!html) html = plants.tip(target); // power plants layer
    if (!html) html = coal.tip(target); // coal mines & terminals layer
    if (!html) html = rail.tip(target); // railways and flights layer
    if (!html) html = roads.tip(target); // roads and highways layer
    if (!html) html = power.tip(target); // power cuts layer
    if (!html) html = prices.tip(target); // prices layer
    if (!html) html = methane.tip(target); // methane plumes layer
    if (!html) html = farming.tip(target); // farming layer
    if (!html) html = health.tip(target); // health layer
    if (!html) html = floods.tip(target); // floods layer
    if (!html) html = fires.tip(target, e.clientX, e.clientY); // fires layer
    if (!html) html = elections.tip(target); // elections layer
    if (html) {
      // station dot
    } else if (eqIndex != null && quakeList[Number(eqIndex)]) {
      html = quakeTip(quakeList[Number(eqIndex)], lang);
    } else if (ptIndex != null && ports) {
      const p = ports.ports[Number(ptIndex)];
      if (p) html = portTip(p, lang, portExtras ? portAlerts(p, portExtras) : []);
    } else if (ogIndex != null && ogMarkers[Number(ogIndex)]) {
      html = ogTip(ogMarkers[Number(ogIndex)].m, lang);
    } else if (wxIndex != null && weather) {
      const c = wxItems[Number(wxIndex)];
      if (c) html = wxTip(c, lang);
    } else if (warned && !dotId) {
      html = warnTip(warned.name, warned.ws, lang);
    } else if (dotId) {
      const s = data.stories.find((x) => x.id === dotId);
      if (s) html = `<strong>${esc(pick(s.headline, lang))}</strong><span>${esc(placeName(s, lang))}</span>`;
    } else if (code) {
      const s = getState(code);
      const n = counts.get(code) ?? 0;
      html = `<strong>${esc(s ? pick(s.name, lang) : code)}</strong><span>${n} ${esc(t(n === 1 ? 'storyCountOne' : 'storiesCount', lang))}${alertStates.has(code) ? ` · ⚠ ${esc(t('alertTitle', lang))}` : ''}</span>`;
    }
    if (!html && !dotId) html = gov.tip(target); // government updates layer
    if (!html && !dotId) html = net.tip(target);
    if (!html && country) {
      const name = neighbourNames.get(country);
      if (name) html = `<strong>${esc(name)}</strong><span>${esc(t('legendNeighbour', lang))}</span>`;
    }
    if (!html) return hideTip();
    const box = section.querySelector('.livemap__stage')!.getBoundingClientRect();
    tip.innerHTML = html;
    tip.hidden = false;
    const x = Math.min(e.clientX - box.left + 14, box.width - tip.offsetWidth - 8);
    tip.style.transform = `translate(${Math.max(8, x)}px, ${e.clientY - box.top + 14}px)`;
  });
  svgEl.addEventListener('pointerleave', hideTip);

  // ---- clicks: dot opens the story card, state opens its page
  /** With Weather on and zoomed in to districts, tapping inside a district opens its weather. */
  function districtAt(clientX: number, clientY: number): CityWeather | null {
    if (!layerOn.weather || !wxDistricts.length || transform.k < SHOW_AT.weatherDistrict) return null;
    const ctm = svgEl.getScreenCTM();
    if (!ctm) return null;
    const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    const [mx, my] = transform.invert([pt.x, pt.y]);
    const lonLat = projection.invert?.([mx, my]);
    if (!lonLat) return null;
    return wxDistricts.find((x) => geoContains(x.f, lonLat))?.c ?? null;
  }

  function activate(target: Element, at?: { x: number; y: number }) {
    const aq = air.card(target); // air quality layer
    if (aq) {
      hideTip();
      clearActive();
      pop.innerHTML = aq.html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      aq.el.classList.add('is-active');
      return;
    }
    const gr = gas.card(target) ?? biz.card(target); // gas pipelines & LNG layer; business news layer
    if (gr) {
      hideTip();
      clearActive();
      pop.innerHTML = gr.html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      gr.el?.classList.add('is-active');
      return;
    }
    const ind = industry.card(target) ?? ironore.card(target); // heavy industry layer, iron ore mines layer
    if (ind) {
      hideTip();
      clearActive();
      pop.innerHTML = ind.html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      ind.el?.classList.add('is-active');
      return;
    }
    const pl = plants.card(target); // power plants layer
    if (pl) {
      hideTip();
      clearActive();
      pop.innerHTML = pl.html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      pl.el?.classList.add('is-active');
      return;
    }
    const cl = coal.card(target); // coal mines & terminals layer
    if (cl) {
      hideTip();
      clearActive();
      pop.innerHTML = cl.html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      cl.el?.classList.add('is-active');
      return;
    }
    const rl = rail.card(target); // railways and flights layer
    if (rl) {
      hideTip();
      clearActive();
      pop.innerHTML = rl.html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      rl.el?.classList.add('is-active');
      return;
    }
    const rd = roads.card(target); // roads and highways layer
    if (rd) {
      hideTip();
      clearActive();
      pop.innerHTML = rd.html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      rd.el?.classList.add('is-active');
      return;
    }
    const pw = power.card(target); // power cuts layer
    if (pw) { hideTip(); clearActive(); pop.innerHTML = pw.html; pop.hidden = false; pop.querySelector<HTMLButtonElement>('.pop__close')!.focus(); pw.el?.classList.add('is-active'); return; } // power cuts layer
    const pr = prices.card(target); // prices layer
    if (pr) {
      hideTip();
      clearActive();
      pop.innerHTML = pr.html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      pr.el.classList.add('is-active');
      return;
    }
    const mth = methane.card(target); // methane plumes layer
    if (mth) {
      hideTip();
      clearActive();
      pop.innerHTML = mth.html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      mth.el?.classList.add('is-active');
      return;
    }
    const fm = farming.card(target); // farming layer
    if (fm) {
      hideTip();
      clearActive();
      pop.innerHTML = fm.html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      fm.el?.classList.add('is-active');
      return;
    }
    const hl = health.card(target); // health layer
    if (hl) {
      hideTip();
      clearActive();
      pop.innerHTML = hl.html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      hl.el.classList.add('is-active');
      return;
    }
    const fl = floods.card(target); // floods layer
    if (fl) {
      hideTip();
      clearActive();
      pop.innerHTML = fl.html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      fl.el?.classList.add('is-active');
      return;
    }
    const fi = fires.card(target, at); // fires layer
    if (fi) {
      hideTip();
      clearActive();
      pop.innerHTML = fi.html;
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      fi.el?.classList.add('is-active');
      return;
    }
    const eqEl = target.closest('.eq');
    if (eqEl && quakes) {
      const q = quakeList[Number(eqEl.getAttribute('data-eq'))];
      if (q) {
        hideTip();
        clearActive();
        pop.innerHTML = quakePop(q, quakes, lang);
        pop.hidden = false;
        pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
        eqEl.classList.add('is-active');
      }
      return;
    }
    const ptEl = target.closest('.pt');
    if (ptEl && ports) {
      const p = ports.ports[Number(ptEl.getAttribute('data-pt'))];
      if (p) {
        hideTip();
        clearActive();
        pop.innerHTML = portPop(p, ports, lang, portExtras ?? undefined, portStories);
        pop.hidden = false;
        pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
        ptEl.classList.add('is-active');
      }
      return;
    }
    const ogEl = target.closest('.og');
    const og = ogEl ? ogMarkers[Number(ogEl.getAttribute('data-og'))] : undefined;
    if (ogEl && og && oilGas) {
      hideTip();
      clearActive();
      pop.innerHTML = ogPop(og.m, oilGas, lang);
      fillOgMethane(pop, og.m, lang);
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      ogEl.classList.add('is-active');
      return;
    }
    const wxEl = target.closest('.wx');
    if (wxEl && weather) {
      const c = wxItems[Number(wxEl.getAttribute('data-wx'))];
      if (c) showWxPop(c, wxEl);
      return;
    }
    const dot = target.closest('.dot');
    if (dot) {
      const s = data.stories.find((x) => x.id === dot.getAttribute('data-id'));
      if (s) showPop(s);
      return;
    }
    const warned = districtWarnings(target);
    if (warned && weather) {
      hideTip();
      clearActive();
      pop.innerHTML = warnPop(warned.name, warned.stateName, warned.ws, weather, lang);
      pop.hidden = false;
      pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
      target.closest('.wxw-d')!.classList.add('is-active');
      return;
    }
    if (elections.activate(target)) return; // elections layer
    if (gov.activate(target)) return; // government updates layer
    if (net.activate(target)) return;
    const code = target.closest('.st')?.getAttribute('data-code');
    const inDistrict = at && code ? districtAt(at.x, at.y) : null;
    if (inDistrict && weather) {
      showWxPop(inDistrict, null);
      return;
    }
    if (code) onState(code);
  }
  svgEl.addEventListener('click', (e) => activate(e.target as Element, { x: e.clientX, y: e.clientY }));
  svgEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      activate(e.target as Element);
    }
  });

  function showPop(s: Story) {
    hideTip();
    const st = getState(s.state);
    pop.innerHTML = `
      <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips">
        <span>${esc(placeName(s, lang))}</span><span>${esc(topicName(s.topic, lang))}</span>
        ${data.storiesSample ? '<span class="badge-sample">SAMPLE</span>' : ''}
      </div>
      <h3${s.lang ? ` lang="${s.lang}"` : ''}>${esc(pick(s.headline, lang))}</h3>
      <p${s.lang ? ` lang="${s.lang}"` : ''}>${esc(pick(s.summary, lang))}</p>
      ${s.confirmed ? '' : `<p class="pop__warn">${esc(t('unconfirmed', lang))}</p>`}
      <div class="pop__meta">
        <a href="${esc(safeUrl(s.source.url))}" target="_blank" rel="noopener noreferrer">${esc(s.source.name)} ↗</a>
        ${credit(s)}
        <span>${esc(formatTime(s.updatedAt, lang))}</span>
      </div>
      ${st ? `<a class="pop__state" href="#/state/${esc(s.state)}">${esc(t('openState', lang))}: ${esc(pick(st.name, lang))} →</a>` : ''}`;
    pop.hidden = false;
    pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
    clearActive();
    svgEl.querySelector(`.dot[data-id="${CSS.escape(s.id)}"]`)?.classList.add('is-active');
  }
  function showWxPop(c: CityWeather, el: Element | null) {
    hideTip();
    clearActive();
    pop.innerHTML = wxPop(c, weather!, lang);
    pop.hidden = false;
    pop.querySelector<HTMLButtonElement>('.pop__close')!.focus();
    el?.classList.add('is-active');
  }
  function clearActive() {
    svgEl.querySelectorAll('.dot.is-active, .wx.is-active, .wxw-d.is-active, .pt.is-active, .net-st.is-active, .net-h.is-active, .og.is-active, .aq.is-active, .aqp.is-active, .eq.is-active, .fi-b.is-active, .fi-sel.is-active, .gr-t.is-active, .gr-sel.is-active, .ind.is-active, .ore.is-active /* iron ore mines layer */, .biz.is-active, .biz-st.is-active, .pp.is-active, .cl-m.is-active, .cl-t.is-active, .cl-f.is-active, .rl-a.is-active, .rl-s.is-active, .rl-ms.is-active, .rd-sel.is-active, .rd-toll.is-active, .mth.is-active, .mth-coarse__cell.is-active, .fm.is-active, .hl.is-active, [data-fl].is-active, .el-st.is-active, .el-tag.is-active' /* methane plumes layer, health layer; elections layer */).forEach((d) => d.classList.remove('is-active'));
  }

  pop.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('.pop__close')) closePop();
  });
  section.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePop();
  });
  function closePop() {
    pop.hidden = true;
    clearActive();
  }
}

/** Short note in the map corner saying what this zoom level shows. */
function zoomLevelText(k: number, lang: Lang): string {
  if (k >= SHOW_AT.landmark) return t('levelLandmarks', lang);
  if (k >= SHOW_AT.town) return t('levelTowns', lang);
  return t('levelCities', lang);
}

/** Simple spatial grid of rectangles, to test label overlaps quickly. */
/** Below this zoom the map is at (or near) the all-India view: station signs draw smaller. */
const FAR_BELOW = 1.6;

/**
 * No-stacking order: earlier layers keep their icons when two would sit on each other.
 * Official warnings and safety first, then live events, then places and facilities.
 */
const UNSTACK_ORDER = [
  'floods', 'earthquakes', 'weather', 'internet', 'power', 'government', 'health', 'air', 'fires',
  'elections', 'methane', 'oilgas', 'gasroutes', 'ports', 'rail', 'roads', 'coal', 'powerplants',
  'industry', 'ironore' /* iron ore mines layer */, 'farming', 'prices', 'business',
];
/** What counts as one icon: a tappable marker group, a road number sign, a weather or air badge. */
const UNSTACK_UNIT = 'g[role="button"], g.rd-sign, g.wx, g.aqp';

/** True when el is drawn: neither it nor a parent inside its layer is hidden, and it is not inside another icon. */
function shownIn(el: Element, layerG: Element): boolean {
  if (el.parentElement?.closest(UNSTACK_UNIT) && layerG.contains(el.parentElement.closest(UNSTACK_UNIT))) return false;
  for (let n: Element | null = el; n && n !== layerG; n = n.parentElement) {
    if (n.getAttribute('display') === 'none' || n.classList.contains('is-crowded')) return false;
  }
  return true;
}

class BoxGrid {
  private cells = new Map<string, number[][]>();
  private static SIZE = 64;

  private keys(x0: number, y0: number, x1: number, y1: number): string[] {
    const n = BoxGrid.SIZE;
    const out: string[] = [];
    for (let i = Math.floor(x0 / n); i <= Math.floor(x1 / n); i++) {
      for (let j = Math.floor(y0 / n); j <= Math.floor(y1 / n); j++) out.push(`${i},${j}`);
    }
    return out;
  }

  add(x0: number, y0: number, x1: number, y1: number): void {
    for (const key of this.keys(x0, y0, x1, y1)) {
      const list = this.cells.get(key);
      if (list) list.push([x0, y0, x1, y1]);
      else this.cells.set(key, [[x0, y0, x1, y1]]);
    }
  }

  hits(x0: number, y0: number, x1: number, y1: number): boolean {
    for (const key of this.keys(x0, y0, x1, y1)) {
      for (const b of this.cells.get(key) ?? []) {
        if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return true;
      }
    }
    return false;
  }
}

function placeName(s: Story, lang: Lang): string {
  if (s.place) return pick(s.place.name, lang);
  const st = getState(s.state);
  return st ? pick(st.name, lang) : t('national', lang);
}

function applyLayers(section: HTMLElement) {
  const svg = section.querySelector('.livemap__svg')!;
  svg.classList.toggle('hide-news', !layerOn.news);
  svg.classList.toggle('hide-alerts', !layerOn.alerts);
  // Only one layer colours states and districts at a time (mapLayers.ts AREA_LAYERS); main.css hides
  // the other area layers' fills by this attribute. Their markers and cards stay.
  const owner = areaOwner();
  svg.setAttribute('data-area', owner ?? 'none');
  svg.classList.toggle('hide-density', !layerOn.density || owner !== 'density');
  // Every other layer draws into its own group, shown only while switched on.
  for (const l of MAP_LAYERS) {
    if (CORE_LAYERS.has(l.id)) continue;
    svg.querySelector(`.layer-${l.id}`)?.setAttribute('display', layerOn[l.id] ? 'inline' : 'none');
  }
  section.querySelector<HTMLElement>('.livemap__wx:not(.livemap__ports)')!.hidden = !layerOn.weather;
  section.querySelector<HTMLElement>('.livemap__ports')!.hidden = !layerOn.ports;
  section.querySelector<HTMLElement>('.livemap__og')!.hidden = !layerOn.oilgas;
  section.querySelector<HTMLElement>('.livemap__eq')!.hidden = !layerOn.earthquakes;
  // Each map key shows only while its own layer is on.
  section.querySelectorAll<HTMLElement>('.livemap__legend [data-layer]').forEach((li) => {
    li.hidden = !layerOn[li.dataset.layer!];
  });
}
