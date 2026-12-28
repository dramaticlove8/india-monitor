import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { Bilingual, Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatTime, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/floods.css';

// Floods and cyclones layer: cyclone tracks, forecast cones and wind areas, and flood events,
// from GDACS (EU Joint Research Centre, CC BY 4.0), plus official flood alerts from SACHET (NDMA)
// shaded by district. Data: web/public/data/floods.json, written by pipeline/floods.mjs.
// Terms and credit: docs/flood-sources.md.
//
// Look (different from every other layer): sky-blue cones and wind areas, a white-and-blue track
// (solid = past, dashed = forecast), the spinning two-armed cyclone sign at its position now,
// wave signs for flood events, and diagonal blue stripes over districts under a flood alert.
// Markers give way to names and other markers: they are placed late, a small dot where a full
// sign has no room; only the cyclone's sign is always shown (under the labels).
//
// This layer keeps its English and Hindi text here (not in i18n.ts), so other sessions'
// edits to the shared files do not clash with it. liveMap.ts calls it at a few marked spots
// ("floods layer").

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
}

interface IssuedText { en?: string; hi?: string }
type Box = [number, number, number, number];

export type HazardKind = 'flood' | 'avalanche' | 'landslide';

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

type DistrictsFile = {
  labels: [name: string, state: string, lon: number, lat: number][];
  topo: Topology<{ districts: GeometryCollection<{ st: string }> }>;
};

// ---------- text (English and Hindi)

const S = {
  layer: { en: 'Floods and cyclones', hi: 'बाढ़ और चक्रवात' },
  eu: { en: 'European Union', hi: 'यूरोपीय संघ' },
  keyNow: { en: 'Cyclone now', hi: 'चक्रवात अभी' },
  keyPast: { en: 'Path so far', hi: 'अब तक का रास्ता' },
  keyForecast: { en: 'Forecast path', hi: 'अनुमानित रास्ता' },
  keyCone: { en: 'Forecast cone (may go anywhere inside)', hi: 'अनुमान का दायरा (इसमें कहीं भी जा सकता है)' },
  keyWind: { en: 'Winds 60 / 90 / 120 km/h+', hi: 'हवा 60 / 90 / 120 किमी/घंटा+' },
  keyFlood: { en: 'Flood event (GDACS)', hi: 'बाढ़ (GDACS)' },
  keyAlert: { en: 'District under an official flood alert (SACHET)', hi: 'ज़िले में आधिकारिक बाढ़ चेतावनी (SACHET)' },
  keyAvalanche: { en: 'Official avalanche alert (SACHET)', hi: 'आधिकारिक हिमस्खलन चेतावनी (SACHET)' },
  keyLandslide: { en: 'Official landslide alert (SACHET)', hi: 'आधिकारिक भूस्खलन चेतावनी (SACHET)' },
  avalanche: { en: 'Avalanche', hi: 'हिमस्खलन' },
  landslide: { en: 'Landslide', hi: 'भूस्खलन' },
  avalancheAlerts: { en: 'avalanche alerts', hi: 'हिमस्खलन चेतावनियां' },
  cycloneOne: { en: 'cyclone', hi: 'चक्रवात' },
  floodOne: { en: 'flood event', hi: 'बाढ़' },
  alertOne: { en: 'flood alert', hi: 'बाढ़ चेतावनी' },
  avalancheOne: { en: 'avalanche alert', hi: 'हिमस्खलन चेतावनी' },
  landslideOne: { en: 'landslide alert', hi: 'भूस्खलन चेतावनी' },
  landslideAlerts: { en: 'landslide alerts', hi: 'भूस्खलन चेतावनियां' },
  none: { en: 'No active cyclone, flood, avalanche or landslide alert near India right now.', hi: 'अभी भारत के पास कोई सक्रिय चक्रवात, बाढ़, हिमस्खलन या भूस्खलन चेतावनी नहीं है।' },
  note: {
    en: 'Cyclone paths and wind areas are automatic GDACS estimates, not official warnings. Follow IMD and your state’s warnings (Weather layer).',
    hi: 'चक्रवात के रास्ते और हवा के इलाके GDACS के स्वचालित अनुमान हैं, आधिकारिक चेतावनी नहीं। IMD और अपने राज्य की चेतावनियां मानें (मौसम लेयर)।',
  },
  loadError: { en: 'Floods and cyclones could not be loaded.', hi: 'बाढ़ और चक्रवात की जानकारी लोड नहीं हो सकी।' },
  old: { en: 'old data', hi: 'पुराना डेटा' },
  failed: { en: '{src} could not be read on the last run; showing the run before.', hi: 'पिछली बार {src} पढ़ा नहीं जा सका; उससे पहले की जानकारी दिख रही है।' },
  cyclones: { en: 'cyclones', hi: 'चक्रवात' },
  floods: { en: 'flood events', hi: 'बाढ़' },
  alerts: { en: 'flood alerts', hi: 'बाढ़ चेतावनियां' },
  cyclone: { en: 'Cyclone', hi: 'चक्रवात' },
  flood: { en: 'Flood', hi: 'बाढ़' },
  automatic: { en: 'Automatic estimate', hi: 'स्वचालित अनुमान' },
  official: { en: 'Official alert', hi: 'आधिकारिक चेतावनी' },
  level: { en: 'GDACS level', hi: 'GDACS स्तर' },
  levelGreen: { en: 'Green (small impact expected)', hi: 'हरा (कम असर का अनुमान)' },
  levelOrange: { en: 'Orange (medium impact expected)', hi: 'नारंगी (मध्यम असर का अनुमान)' },
  levelRed: { en: 'Red (big impact expected)', hi: 'लाल (बड़े असर का अनुमान)' },
  maxWind: { en: 'Strongest wind', hi: 'सबसे तेज़ हवा' },
  kmh: { en: 'km/h', hi: 'किमी/घंटा' },
  position: { en: 'Position', hi: 'स्थिति' },
  at: { en: 'at', hi: 'समय' },
  active: { en: 'Active', hi: 'सक्रिय' },
  from: { en: 'From', hi: 'कब से' },
  to: { en: 'Last update covers to', hi: 'आख़िरी जानकारी कब तक' },
  countries: { en: 'Countries', hi: 'देश' },
  asGiven: { en: 'GDACS summary (as given, in English)', hi: 'GDACS का सार (जैसा दिया गया, अंग्रेज़ी में)' },
  report: { en: 'GDACS report', hi: 'GDACS रिपोर्ट' },
  pointTime: { en: 'Track point', hi: 'रास्ते का बिंदु' },
  forecastPoint: { en: 'Forecast position', hi: 'अनुमानित स्थिति' },
  forecastTimes: { en: 'Forecast positions for', hi: 'अनुमानित स्थितियां' },
  pastPoint: { en: 'Position then', hi: 'तब की स्थिति' },
  cycloneNote: {
    en: 'Worked out automatically by GDACS from storm forecasts; not checked by experts and not an official warning. For warnings, follow IMD and your state disaster authority.',
    hi: 'GDACS ने तूफ़ान के पूर्वानुमान से अपने-आप निकाला है; विशेषज्ञों ने जांचा नहीं है और यह आधिकारिक चेतावनी नहीं है। चेतावनियों के लिए IMD और अपने राज्य आपदा प्राधिकरण को मानें।',
  },
  floodNote: {
    en: 'GDACS adds flood events by hand from agency and news reports. The sign marks the middle of the area, not the flooded land.',
    hi: 'GDACS बाढ़ की घटनाएं एजेंसियों और ख़बरों से हाथ से जोड़ता है। निशान इलाके का बीच का हिस्सा है, डूबी ज़मीन नहीं।',
  },
  district: { en: 'district', hi: 'ज़िला' },
  issuedBy: { en: 'Issued by', hi: 'जारी करने वाला' },
  validTo: { en: 'Valid until', hi: 'कब तक लागू' },
  severity: { en: 'Severity (as issued)', hi: 'गंभीरता (जैसी जारी हुई)' },
  areaText: { en: 'Area (as issued)', hi: 'इलाका (जैसा जारी हुआ)' },
  officialLink: { en: 'Official alert', hi: 'आधिकारिक चेतावनी' },
  onlyEn: { en: 'Issued in English only', hi: 'केवल अंग्रेज़ी में जारी' },
  onlyHi: { en: 'Issued in Hindi only', hi: 'केवल हिंदी में जारी' },
  alertNote: {
    en: 'Shown exactly as issued, until it ends. Districts not on our map are listed in the alert.',
    hi: 'ठीक वैसे ही दिखाई गई है जैसे जारी हुई, ख़त्म होने तक। जो ज़िले हमारे नक्शे पर नहीं हैं, वे चेतावनी में लिखे हैं।',
  },
  notOnMap: { en: 'Also covers (not on our map)', hi: 'इन इलाकों पर भी (हमारे नक्शे पर नहीं)' },
} satisfies Record<string, Bilingual>;
type Key = keyof typeof S;
const tr = (k: Key, lang: Lang) => pick(S[k], lang);

const kindOf = (a: FloodAlert): HazardKind => a.kind ?? 'flood';
const KIND_KEY: Record<HazardKind, Key> = { flood: 'keyAlert', avalanche: 'keyAvalanche', landslide: 'keyLandslide' };
const LEVEL_KEY: Record<GdacsLevel, Key> = { Green: 'levelGreen', Orange: 'levelOrange', Red: 'levelRed' };
const levelOf = (a?: string): GdacsLevel => (a === 'Red' || a === 'Orange' ? a : 'Green');
const SIGN_R = 10; // cyclone sign radius (screen px)
const WAVE_R = 7; // flood sign radius
const DOT_R = 2.6; // small dot when a sign has no room
const HAZ_R = 6.5; // avalanche / landslide sign radius
const NAME_PX = 11;
const HOUR = 3600_000;

const link = (url: string, text: string, extra = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${extra}>${esc(text)} ↗</a>`;
const num = (n: number, lang: Lang) => Math.round(n).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN');
/** Issued text in the page language when there is one, else the other (with its lang attribute). */
function issued(x: IssuedText | undefined, lang: Lang): { text: string; lang: Lang } | null {
  if (!x) return null;
  const v = x[lang] ?? x[lang === 'hi' ? 'en' : 'hi'];
  if (!v) return null;
  return { text: v, lang: x[lang] ? lang : lang === 'hi' ? 'en' : 'hi' };
}
const issuedHtml = (x: IssuedText | undefined, lang: Lang) => {
  const v = issued(x, lang);
  return v ? `<span lang="${v.lang}">${esc(v.text)}</span>` : '';
};

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(s: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return s.length * 6.5;
  measureCtx.font = `700 ${NAME_PX}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(s).width);
}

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
const HAZ_GLYPH = { avalanche: avalancheGlyph, landslide: landslideGlyph } as const;

/** Two waves in a disc: a flood event. */
function waveGlyph(): string {
  return `<circle class="fl-f__disc" r="${WAVE_R}"/><path class="fl-f__wave" d="M-4.6-0.6q1.15-1.6 2.3 0t2.3 0 2.3 0 2.3 0M-4.6 2.6q1.15-1.6 2.3 0t2.3 0 2.3 0 2.3 0"/>`;
}

// ---------- key under the map

export function floodsShell(lang: Lang): string {
  const sw = (inner: string, vb = '-9 -9 18 18') => `<svg viewBox="${vb}" aria-hidden="true">${inner}</svg>`;
  return `
      <div class="livemap__fl" hidden>
        <span class="livemap__flhead">${esc(tr('layer', lang))}:</span>
        <ul>
          <li>${sw(`<g class="fl-c fl-c--key">${cycloneGlyph()}</g>`)}${esc(tr('keyNow', lang))}</li>
          <li>${sw('<path class="fl-tr fl-tr--key" d="M1 0H21"/>', '0 -4 22 8')}${esc(tr('keyPast', lang))}</li>
          <li>${sw('<path class="fl-tr fl-tr--fc fl-tr--key" d="M1 0H21"/>', '0 -4 22 8')}${esc(tr('keyForecast', lang))}</li>
          <li>${sw('<rect class="fl-cone" x="-8" y="-6" width="16" height="12" rx="3"/>')}${esc(tr('keyCone', lang))}</li>
          <li>${sw('<rect class="fl-w fl-w--60" x="-8" y="-6" width="5.4" height="12"/><rect class="fl-w fl-w--90" x="-2.7" y="-6" width="5.4" height="12"/><rect class="fl-w fl-w--120" x="2.6" y="-6" width="5.4" height="12"/>')}${esc(tr('keyWind', lang))}</li>
          <li>${sw(`<g class="fl-f fl-f--Green">${waveGlyph()}</g>`)}${esc(tr('keyFlood', lang))}</li>
          <li>${sw('<rect class="fl-d" x="-8" y="-6" width="16" height="12"/>')}${esc(tr('keyAlert', lang))}</li>
          <li>${sw(`<g class="fl-h fl-h--avalanche">${avalancheGlyph()}</g>`)}${sw('<rect class="fl-d fl-d--avalanche" x="-8" y="-6" width="16" height="12"/>')}${esc(tr('keyAvalanche', lang))}</li>
          <li>${sw(`<g class="fl-h fl-h--landslide">${landslideGlyph()}</g>`)}${sw('<rect class="fl-d fl-d--landslide" x="-8" y="-6" width="16" height="12"/>')}${esc(tr('keyLandslide', lang))}</li>
        </ul>
        <p class="livemap__flnone" hidden>${esc(tr('none', lang))}</p>
        <p class="livemap__flnote">${esc(tr('note', lang))}</p>
        <p class="livemap__flsrc"></p>
      </div>`;
}

function credit(d: FloodsData, lang: Lang, which: 'gdacs' | 'sachet' | 'both' = 'both'): string {
  const g = d.sources.gdacs;
  const gd = `${link(g.url, 'GDACS', ' lang="en"')} (${esc(tr('eu', lang))}, <a href="${esc(safeUrl(g.licenceUrl))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(g.licence)}</a>)`;
  const sa = link(d.sources.sachet.url, 'SACHET, NDMA', ' lang="en"');
  return which === 'gdacs' ? `<span>${gd}</span>` : which === 'sachet' ? sa : `<span>${gd}</span> · ${sa}`;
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
}) {
  const { section, svgEl, project, lang } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-floods')!;
  let data: FloodsData | null = null;
  let requested = false;
  let alerts: FloodAlert[] = [];
  let alertsByDistrict = new Map<number, FloodAlert[]>();
  let districtLabels: DistrictsFile['labels'] = [];
  let shownAlertIds: string | null = null;

  type Mark = { kind: 'c' | 'f'; i: number; x: number; y: number; el: SVGGElement; dot: SVGCircleElement; name?: SVGTextElement; w: number; side?: string };
  let marks: Mark[] = [];
  type TrackDot = { el: SVGCircleElement; x: number; y: number };
  let trackDots: TrackDot[] = [];
  type HazMark = { x: number; y: number; el: SVGGElement; dot: SVGCircleElement };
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
          ? `<path class="fl-hit" data-fl="c:${i}" d="${c.segments.map((s) => line(s.c)).join('')}" tabindex="0" role="button" aria-label="${esc(`${tr('cyclone', lang)} ${c.name ?? ''}`)}"/>`
          : '';
        return segs + hit;
      })
      .join('');
    const points = cyc
      .flatMap((c, i) => c.track.map((p, j) => `<circle class="fl-p${p.forecast ? ' fl-p--fc' : ''}" data-fl="p:${i}:${j}" r="2.4"/>`))
      .join('');
    const signs = [
      ...d.floods.map((f, i) => `<g class="fl-f fl-f--${levelOf(f.alert)}" data-fl="f:${i}" display="none" tabindex="0" role="button" aria-label="${esc(`${tr('flood', lang)}: ${f.countries ?? ''}`)}">${waveGlyph()}<circle class="fl-dot" r="${DOT_R}" display="none"/></g>`),
      ...cyc.map((c, i) => `<g class="fl-c fl-c--${levelOf(c.alert)}" data-fl="c:${i}" display="none" tabindex="0" role="button" aria-label="${esc(`${tr('cyclone', lang)} ${c.name ?? ''}`)}">${cycloneGlyph()}<circle class="fl-dot" r="${DOT_R}" display="none"/></g>`),
    ].join('');
    const names = cyc.map((c) => `<text class="fl-n" display="none" dy="0.35em">${esc(c.name ?? '')}</text>`).join('');
    group.innerHTML = `
      <defs><pattern id="fl-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" class="fl-hatch__bg"/><path d="M0 0V6" class="fl-hatch__line"/></pattern>
        <pattern id="fl-hatch-av" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="6" height="6" class="fl-hatch__bg--av"/><path d="M0 0V6" class="fl-hatch__line--av"/></pattern>
        <pattern id="fl-hatch-ls" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" class="fl-hatch__bg--ls"/><circle cx="3" cy="3" r="1.1" class="fl-hatch__dot--ls"/></pattern></defs>
      <g class="fl-alerts"></g>
      <g class="fl-hz"></g>
      <g class="fl-areas">${areas}</g>
      <g class="fl-tracks">${tracks}</g>
      <g class="fl-points">${points}</g>
      <g class="fl-signs">${signs}</g>
      <g class="fl-names">${names}</g>`;

    const pointEls = group.querySelectorAll<SVGCircleElement>('.fl-p');
    trackDots = cyc.flatMap((c) => c.track).map((p, k) => {
      const [x, y] = project(p.lon, p.lat);
      pointEls[k].setAttribute('cx', x.toFixed(1));
      pointEls[k].setAttribute('cy', y.toFixed(1));
      return { el: pointEls[k], x, y };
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
    o.redraw();
  }

  /** Districts under an active SACHET flood alert, striped. Redrawn when an alert ends. */
  function drawAlerts() {
    if (!data) return;
    const now = Date.now();
    alerts = data.alerts.filter((a) => Date.parse(a.expiresAt) > now);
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
        fetch('./data/india-districts.json')
          .then((r) => {
            if (!r.ok) throw new Error(`india-districts.json: ${r.status}`);
            return r.json() as Promise<DistrictsFile>;
          })
          .then((dist) => {
            if (!section.isConnected) return;
            const fc = feature(dist.topo, dist.topo.objects.districts) as FeatureCollection<Geometry, { st: string }>;
            const index = new Map(dist.labels.map(([name, st], i) => [`${st}|${name.toLowerCase()}`, i]));
            const by = new Map<number, FloodAlert[]>();
            for (const a of alerts) {
              for (const [st, name] of a.districts) {
                const i = index.get(`${st}|${name.toLowerCase()}`);
                if (i !== undefined) by.set(i, [...(by.get(i) ?? []), a]);
              }
            }
            // One striped shape per district and hazard (a district can have two: the stripes cross).
            const order: HazardKind[] = ['flood', 'landslide', 'avalanche'];
            g.innerHTML = [...by]
              .flatMap(([i, list]) => {
                const kinds = order.filter((k) => list.some((a) => kindOf(a) === k));
                const d = o.path(fc.features[i]) ?? '';
                return kinds.map((k) => `<path class="fl-d fl-d--${k}" data-fl="d:${i}" d="${d}" tabindex="0" role="button" aria-label="${esc(`${dist.labels[i][0]}: ${tr(KIND_KEY[k], lang)}`)}"/>`);
              })
              .join('');
            // Avalanche and landslide signs at the district's label point (avalanche wins when both).
            const hz = group.querySelector<SVGGElement>('.fl-hz')!;
            const signs = [...by]
              .map(([i, list]) => ({ i, k: list.some((a) => kindOf(a) === 'avalanche') ? 'avalanche' as const : list.some((a) => kindOf(a) === 'landslide') ? 'landslide' as const : null }))
              .filter((x): x is { i: number; k: 'avalanche' | 'landslide' } => !!x.k);
            hz.innerHTML = signs
              .map(({ i, k }) => `<g class="fl-h fl-h--${k}" data-fl="d:${i}" display="none" tabindex="0" role="button" aria-label="${esc(`${dist.labels[i][0]}: ${tr(k, lang)}`)}">${HAZ_GLYPH[k]()}<circle class="fl-dot fl-dot--${k}" r="${DOT_R}" display="none"/></g>`)
              .join('');
            const els = hz.querySelectorAll<SVGGElement>('.fl-h');
            hazMarks = signs.map(({ i }, n) => {
              const [x, y] = project(dist.labels[i][2], dist.labels[i][3]);
              return { x, y, el: els[n], dot: els[n].querySelector<SVGCircleElement>('.fl-dot')! };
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
    const old = !d.sample && Date.now() - Date.parse(d.generatedAt) > 2 * HOUR;
    const count = (n: number, one: Key, many: Key) => (n ? `${n} ${tr(n === 1 ? one : many, lang)}` : '');
    const counts = [
      count(d.cyclones.length, 'cycloneOne', 'cyclones'),
      count(d.floods.length, 'floodOne', 'floods'),
      ...(['flood', 'avalanche', 'landslide'] as const).map((k) => {
        const n = alerts.filter((a) => kindOf(a) === k).length;
        return k === 'flood' ? count(n, 'alertOne', 'alerts') : k === 'avalanche' ? count(n, 'avalancheOne', 'avalancheAlerts') : count(n, 'landslideOne', 'landslideAlerts');
      }),
    ].filter(Boolean).join(', ');
    const failed = (['gdacs', 'sachet'] as const).filter((k) => !d.sources[k].ok).map((k) => (k === 'gdacs' ? 'GDACS' : 'SACHET'));
    section.querySelector('.livemap__flsrc')!.innerHTML = [
      `${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(tr('layer', lang))}${counts ? `: ${esc(counts)}` : ''}`,
      failed.length ? esc(tr('failed', lang).replace('{src}', failed.join(', '))) : '',
      credit(d, lang),
      `${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}${old ? ` · <b class="fl-old">${esc(tr('old', lang))}</b>` : ''}`,
    ].filter(Boolean).join(' · ');
  }

  const timer = window.setInterval(() => {
    if (!section.isConnected) return window.clearInterval(timer);
    drawAlerts();
  }, 60_000);

  function ensure() {
    if (!layerOn.floods || requested) return;
    requested = true;
    fetch('./data/floods.json')
      .then((r) => {
        if (!r.ok) throw new Error(`floods.json: ${r.status}`);
        return r.json() as Promise<FloodsData>;
      })
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw(d);
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__flsrc')!.textContent = tr('loadError', lang);
      });
  }

  function sync() {
    section.querySelector<HTMLElement>('.livemap__fl')!.hidden = !layerOn.floods;
    ensure();
  }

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
   * else a small dot, and cyclone names only where free. Signs reserve their room, so later
   * layers (fires) keep off them.
   */
  function place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; k: number; taken: Boxes; dotBoxes: Boxes }) {
    const free = (b: Box) => !p.taken.hits(...b) && !p.dotBoxes.hits(...b);
    for (const m of marks) {
      if (m.kind !== 'f') continue;
      const box = showSign(m, p, free);
      if (box) p.dotBoxes.add(...box);
    }
    // Avalanche and landslide signs: like flood signs, only where free, else a small dot.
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

  const levelChip = (a?: string) => `<span class="fl-lv fl-lv--${levelOf(a)}">${esc(tr('level', lang))}: ${esc(tr(LEVEL_KEY[levelOf(a)], lang))}</span>`;

  function tip(target: Element): string {
    const h = hitOf(target);
    if (!h) return '';
    if (h.kind === 'c') return `<strong>${esc(tr('cyclone', lang))} ${esc(h.c.name ?? '')}</strong><span>${esc(tr(LEVEL_KEY[levelOf(h.c.alert)], lang))}${h.c.severityKmh ? ` · ${num(h.c.severityKmh, lang)} ${esc(tr('kmh', lang))}` : ''}</span>`;
    if (h.kind === 'p') return `<strong>${esc(h.c.name ?? '')}: ${esc(tr(h.p.forecast ? 'forecastPoint' : 'pastPoint', lang))}</strong><span>${esc(formatTime(h.p.t, lang))}</span>`;
    if (h.kind === 'f') return `<strong>${esc(tr('flood', lang))}: <span lang="en">${esc(h.f.countries ?? '')}</span></strong><span>${esc(tr(LEVEL_KEY[levelOf(h.f.alert)], lang))}</span>`;
    const label = districtLabels[h.i];
    const kinds = [...new Set(h.list.map(kindOf))].map((k) => tr(k === 'flood' ? 'flood' : k, lang)).join(', ');
    return `<strong>${esc(label?.[0] ?? '')}</strong><span>${esc(tr('official', lang))}: ${esc(kinds)}</span>`;
  }

  const row = (k: Key, value: string | undefined, attrs = '') =>
    value ? `<li><span>${esc(tr(k, lang))}</span><b${attrs}>${esc(value)}</b></li>` : '';
  const top = (chip: Key) => `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips">${data?.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}<span>${esc(tr('layer', lang))}</span><span>${esc(tr(chip, lang))}</span></div>`;

  function cycloneCard(c: FloodCyclone, d: FloodsData, point?: FloodCyclone['track'][number]): string {
    const next = c.track.filter((p) => p.forecast);
    return `${top('automatic')}
      <h3 class="pop__flhead"><svg viewBox="-9 -9 18 18" aria-hidden="true"><g class="fl-c fl-c--${levelOf(c.alert)}">${cycloneGlyph()}</g></svg>${esc(tr('cyclone', lang))} <span lang="en">${esc(c.name ?? '')}</span></h3>
      <p class="pop__place">${levelChip(c.alert)}</p>
      ${point ? `<p class="fl-pt">${esc(tr(point.forecast ? 'forecastPoint' : 'pastPoint', lang))}: <b>${esc(formatTime(point.t, lang))}</b> · ${point.lat.toFixed(1)}°N ${point.lon.toFixed(1)}°E</p>` : ''}
      <ul class="pop__og">
        ${row('maxWind', c.severityKmh ? `${num(c.severityKmh, lang)} ${tr('kmh', lang)}` : undefined)}
        ${row('position', `${c.pos.lat.toFixed(1)}°N ${c.pos.lon.toFixed(1)}°E${c.pos.t ? ` (${formatTime(c.pos.t, lang)})` : ''}`)}
        ${row('from', c.from ? formatTime(c.from, lang) : undefined)}
        ${row('to', c.to ? formatTime(c.to, lang) : undefined)}
        ${row('forecastTimes', next.length ? next.map((p) => formatTime(p.t, lang)).join(', ') : undefined)}
        ${row('countries', c.countries, ' lang="en"')}
      </ul>
      <p class="fl-given"><span>${esc(tr('asGiven', lang))}:</span> <span lang="en">${esc(c.description)}</span></p>
      <p>${link(c.url, tr('report', lang))}</p>
      <p class="pop__note">${esc(tr('cycloneNote', lang))}</p>
      <div class="pop__meta">${credit(d, lang, 'gdacs')}</div>`;
  }

  function floodCard(f: FloodEvent, d: FloodsData): string {
    return `${top('automatic')}
      <h3 class="pop__flhead"><svg viewBox="-9 -9 18 18" aria-hidden="true"><g class="fl-f fl-f--${levelOf(f.alert)}">${waveGlyph()}</g></svg>${esc(tr('flood', lang))}: <span lang="en">${esc(f.countries ?? '')}</span></h3>
      <p class="pop__place">${levelChip(f.alert)}</p>
      <ul class="pop__og">
        ${row('from', f.from ? formatTime(f.from, lang) : undefined)}
        ${row('to', f.to ? formatTime(f.to, lang) : undefined)}
      </ul>
      <p class="fl-given"><span>${esc(tr('asGiven', lang))}:</span> <span lang="en">${esc(f.description)}</span></p>
      <p>${link(f.url, tr('report', lang))}</p>
      <p class="pop__note">${esc(tr('floodNote', lang))}</p>
      <div class="pop__meta">${credit(d, lang, 'gdacs')}</div>`;
  }

  function alertCard(i: number, list: FloodAlert[], d: FloodsData): string {
    const label = districtLabels[i];
    const st = label ? getState(label[1]) : undefined;
    const one = (a: FloodAlert) => {
      const head = issued(a.event, lang);
      const onlyOther = head && head.lang !== lang ? `<p class="pop__note">${esc(tr(head.lang === 'en' ? 'onlyEn' : 'onlyHi', lang))}</p>` : '';
      return `<li class="fl-al fl-al--${kindOf(a)}">
        <p class="fl-al__ev"><b>${issuedHtml(a.event, lang)}</b></p>
        <p>${issuedHtml(a.text, lang)}</p>
        ${a.description && issued(a.description, lang)?.text !== issued(a.text, lang)?.text ? `<p>${issuedHtml(a.description, lang)}</p>` : ''}
        ${a.instruction ? `<p class="fl-al__ins">${issuedHtml(a.instruction, lang)}</p>` : ''}
        <ul class="pop__og">
          ${row('severity', a.severity, ' lang="en"')}
          ${row('issuedBy', a.issuedBy, ' lang="en"')}
          ${row('validTo', formatTime(a.expiresAt, lang))}
          ${row('areaText', a.areaDesc, ' lang="en"')}
          ${row('notOnMap', a.unmappedDistricts?.join(', '), ' lang="en"')}
        </ul>
        ${onlyOther}
        <p>${link(a.url, tr('officialLink', lang))}</p>
      </li>`;
    };
    return `${top('official')}
      <h3>${esc(label?.[0] ?? '')}</h3>
      <p class="pop__place">${esc(tr('district', lang))}${st ? ` · ${esc(pick(st.name, lang))}` : ''}</p>
      <ul class="fl-als">${list.map(one).join('')}</ul>
      <p class="pop__note">${esc(tr('alertNote', lang))}</p>
      <div class="pop__meta">${credit(d, lang, 'sachet')}</div>`;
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
