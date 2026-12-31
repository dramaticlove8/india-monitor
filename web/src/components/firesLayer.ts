import type { ZoomTransform } from 'd3-zoom';
import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatTime, safeUrl } from '../lib/html';
import { pick, t, type StringKey } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/fires.css';

// Forest and farm fires layer: satellite heat detections from NASA FIRMS (VIIRS on
// NOAA-20/21, MODIS on Aqua), last 48 hours. Data: web/public/data/fires.json, written by
// pipeline/fires.mjs. Terms and credit: docs/fire-sources.md.
//
// Fast on cheap phones: at India zoom one circle per district shows the number of
// detections; zoomed in, every detection is a dot, but all dots together are only six
// SVG paths (zero-length lines with round caps that keep their screen size), and a tap
// finds the nearest dot by distance instead of needing one element per dot.
//
// liveMap.ts calls this file at a few marked spots ("fires layer").

interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}

export interface FiresData {
  sample: boolean;
  generatedAt: string;
  windowHours: number;
  source: { name: string; url: string; terms: string };
  credit: string;
  satellites: { id: string; satellite: string; instrument: string; ok: boolean }[];
  total: number;
  truncated: boolean;
  timeBase: string;
  /** [lat, lon, minutes after timeBase, satellite index, confidence (l/n/h or %), FRP MW or null, 1 = night, district index,
   *  site index or -1, park index or -1, 1 = inside the park (0 = within 2 km)]; older files stop earlier. */
  points: [number, number, number, number, string | number | null, number | null, 0 | 1, number, number?, number?, (0 | 1)?, number?][];
  /** Known industrial sites next to some points: [name (may be empty for a kiln), kind, state code]. Older files: none. */
  sites?: [string, SiteKind, string][];
  /** Parks some points are in or near: [name, kind], from OpenStreetMap. Older files: none. */
  parks?: [string, ParkKind][];
  /** [state code, district name, district index, detections, highest FRP, latest detection] */
  districts: [string, string, number, number, number, string][];
}

export type SiteKind = 'steel' | 'cement' | 'chem' | 'coal' | 'gas' | 'bio' | 'mine' | 'oilgas' | 'refinery' | 'kiln';
export type ParkKind = 'np' | 'ws' | 'tr' | 'cr';

interface Fire {
  lat: number;
  lon: number;
  t: number;
  sat: number;
  conf: string | number | null;
  frp: number | null;
  night: boolean;
  d: number;
  /** Index in data.sites, or -1. */
  site: number;
  /** Index in data.parks, or -1; inPark = inside it (else within 2 km). */
  park: number;
  inPark: boolean;
  /** Nights (of the last 90) heat was seen within about 1 km, when that marks an always-hot spot; else 0. */
  hot: number;
  x: number;
  y: number;
}

interface Bubble {
  st: string;
  name: string;
  /** district index in our map */
  i: number;
  n: number;
  frp: number;
  last: string;
  x: number;
  y: number;
  el: SVGGElement;
  circle: SVGCircleElement;
  label: SVGTextElement;
  /** Radius drawn last time, so the circle is only touched when it changes. */
  r: number;
}

/** Zoom level from which single dots replace the district circles (same as district names). */
export const FIRE_DOTS_AT = 2.8;
/** Below this zoom (all of India) circles are smaller and only busy districts show. */
const FIRE_WIDE_BELOW = 1.8;
const WIDE_MIN = 5; // detections a district needs to show at India zoom
const SMALL_R = 2.4; // tiny ring where a full circle would cover a name
export const HOUR = 3600_000;
const HIT_PX = 12;

/** Map filters; kept while the page is open, so a re-render keeps the choice. */
const filt = { hours: 48 as 24 | 48, when: 'all' as 'all' | 'day' | 'night', low: true, ind: true };
const filtered = () => filt.hours !== 48 || filt.when !== 'all' || !filt.low || !filt.ind;

export const SITE_KEY: Record<SiteKind, StringKey> = {
  steel: 'fiSiteSteel', cement: 'fiSiteCement', chem: 'fiSiteChem', coal: 'fiSiteCoal',
  gas: 'fiSiteGas', bio: 'fiSiteBio', mine: 'fiSiteMine', oilgas: 'fiSiteOilGas',
  refinery: 'fiSiteRefinery', kiln: 'fiSiteKiln',
};
const OSM_SITES = new Set<SiteKind>(['refinery', 'kiln']);
export const PARK_KEY: Record<ParkKind, StringKey> = { np: 'fiParkNp', ws: 'fiParkWs', tr: 'fiParkTr', cr: 'fiParkCr' };
/** "Kanha National Park", or "Pakhal WLS (wildlife sanctuary)" when the name does not say what it is. */
export function parkName(name: string, kind: ParkKind, lang: Lang): string {
  const said = /national park|sanctuary|tiger reserve|reserve|wls|\bnp\b/i.test(name);
  return said ? name : `${name} (${t(PARK_KEY[kind], lang)})`;
}
type Strength = 'weak' | 'mid' | 'strong';
const STRENGTHS: Strength[] = ['weak', 'mid', 'strong'];
export const STRENGTH_KEY: Record<Strength, StringKey> = { weak: 'fiWeak', mid: 'fiMedium', strong: 'fiStrong' };

export const strength = (frp: number | null): Strength => (frp == null || frp < 5 ? 'weak' : frp < 20 ? 'mid' : 'strong');
// "Fires near me": how far to look, and the zoom the map moves to (dots show from FIRE_DOTS_AT).
const NEAR_KM = 25;
const NEAR_ZOOM = 6;
function kmBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}
/** Direction from the first point to the second, as N, NE, E … */
function compass(lat1: number, lon1: number, lat2: number, lon2: number): string {
  const deg = (Math.atan2((lon2 - lon1) * Math.cos((lat1 * Math.PI) / 180), lat2 - lat1) * 180) / Math.PI;
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((deg + 360) % 360) / 45) % 8];
}

// ---------- district daily counts (fires-districts.json, last 90 days) ----------

export interface FiresDistricts {
  generatedAt: string;
  /** district index → [state code, district name] */
  names: Record<string, [string, string]>;
  /** IST day → done, st = district index → [all, likely industrial] */
  days: Record<string, { done: boolean; st: Record<string, [number, number]> }>;
}
let districtsPromise: Promise<FiresDistricts | null> | null = null;
/** Per-district daily counts; null when the file is not there yet. */
export function loadDistricts(): Promise<FiresDistricts | null> {
  districtsPromise ??= fetch('./data/fires-districts.json')
    .then((r) => (r.ok ? (r.json() as Promise<FiresDistricts>) : null))
    .catch(() => null);
  return districtsPromise;
}
const istDayOf = (ms: number) => new Date(ms + 5.5 * HOUR).toISOString().slice(0, 10);
/** Open fires (likely industrial left out) for one district over `n` whole days before today; null for a day without full data. */
export function districtDays(x: FiresDistricts, i: number, n: number, endOffset = 0): { day: string; open: number | null }[] {
  const out: { day: string; open: number | null }[] = [];
  const today = Date.now();
  for (let k = n + endOffset; k > endOffset; k--) {
    const day = istDayOf(today - k * 24 * HOUR);
    const rec = x.days[day];
    const c = rec?.st[String(i)];
    out.push({ day, open: rec?.done ? (c ? c[0] - c[1] : 0) : null });
  }
  return out;
}
/** A 7-day mini chart for a district card, with a plain list for screen readers. */
function districtWeek(x: FiresDistricts, i: number, lang: Lang): string {
  const days = districtDays(x, i, 7);
  if (days.filter((d) => d.open == null).length > 2) return '';
  const max = Math.max(1, ...days.map((d) => d.open ?? 0));
  const label = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const bars = days
    .map((d, k) => (d.open == null ? `<rect class="fi-ch__none" x="${k * 10 + 1}" y="26" width="8" height="4"/>` : `<rect class="fi-ch__open" x="${k * 10 + 1}" y="${(30 - (d.open / max) * 28).toFixed(1)}" width="8" height="${Math.max(d.open ? 1 : 0, (d.open / max) * 28).toFixed(1)}"/>`))
    .join('');
  return `<p class="pop__note fi-pop__week"><span>${esc(t('fiWeekDistrict', lang))}</span>
      <svg viewBox="0 0 70 30" aria-hidden="true">${bars}</svg></p>
      <ul class="visually-hidden">${days.map((d) => `<li>${esc(label(d.day))}: ${d.open == null ? esc(t('fiCalNoData', lang)) : d.open}</li>`).join('')}</ul>`;
}

/** Likely industrial: next to a known site, or at a spot hot on many nights over the months. */
export const isInd = (f: { site: number; hot: number }) => f.site >= 0 || f.hot > 0;
/** The same for a raw row of fires.json. */
export const isIndRow = (p: FiresData['points'][number]) => (p[8] ?? -1) >= 0 || (p[11] ?? 0) > 0;
export const isLow = (c: Fire['conf']) => c === 'l' || (typeof c === 'number' && c < 30);
const bubbleR = (n: number, wide: boolean) => (wide ? Math.min(9, 2.5 + 0.8 * Math.sqrt(n)) : Math.min(13, 2.6 + 1.2 * Math.sqrt(n)));

export function ago(ms: number, lang: Lang, now = Date.now()): string {
  const mins = Math.max(1, Math.round((now - ms) / 60000));
  if (mins < 60) return lang === 'hi' ? `${mins} मिनट पहले` : `${mins} min ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return lang === 'hi' ? `${h} घंटे पहले` : `${h} h ago`;
  const d = Math.floor(h / 24);
  return lang === 'hi' ? `${d} दिन पहले` : `${d} day${d === 1 ? '' : 's'} ago`;
}

export const link = (url: string, text: string) => `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`;

function confText(c: Fire['conf'], lang: Lang): string {
  if (c === 'l') return t('fiConfLow', lang);
  if (c === 'n') return t('fiConfNominal', lang);
  if (c === 'h') return t('fiConfHigh', lang);
  return typeof c === 'number' ? `${c} %` : '–';
}

export function stateName(code: string, lang: Lang): string {
  const s = getState(code);
  return s ? pick(s.name, lang) : code;
}

/** One fetch of fires.json, shared by the map layer and the state page panel. */
let firesPromise: Promise<FiresData> | null = null;
export function loadFires(): Promise<FiresData> {
  firesPromise ??= fetch('./data/fires.json')
    .then((r) => {
      if (!r.ok) throw new Error(`fires.json: ${r.status}`);
      return r.json() as Promise<FiresData>;
    })
    .catch((err) => {
      firesPromise = null; // try again next time
      throw err;
    });
  return firesPromise;
}

/** Key, note and source line under the map. Filled in once the data has loaded. */
export function firesShell(lang: Lang): string {
  const btn = (k: string, v: string, label: string, on: boolean) =>
    `<button type="button" class="livemap__eqbtn" data-fi-${k}="${v}" aria-pressed="${on}">${esc(label)}</button>`;
  const dot = (s: Strength, low = false) =>
    `<svg viewBox="-6 -6 12 12" aria-hidden="true"><path class="fi-d fi-d--${s}${low ? ' fi-d--low' : ''}" d="M0 0h0"/></svg>`;
  return `
      <div class="livemap__fi" hidden>
        <span class="livemap__fihead">${esc(t('fiLegend', lang))}</span>
        <ul>
          ${STRENGTHS.map((s) => `<li>${dot(s)}${esc(t(STRENGTH_KEY[s], lang))}</li>`).join('')}
          <li>${dot('mid', true)}${esc(t('fiLowConf', lang))}</li>
          <li><svg viewBox="-6 -6 12 12" aria-hidden="true"><path class="fi-d fi-d--ind" d="M0 0h0"/></svg>${esc(t('fiIndKey', lang))}</li>
          <li><svg viewBox="-9 -9 18 18" aria-hidden="true"><circle class="fi-b__c" r="7.5"/></svg>${esc(t('fiBubbleKey', lang))}</li>
        </ul>
        <div class="livemap__eqper fi-filt" role="group" aria-label="${esc(t('fiFilterLabel', lang))}">
          ${btn('h', '24', t('fiF24', lang), filt.hours === 24)}${btn('h', '48', t('fiF48', lang), filt.hours === 48)}
          <span class="fi-filt__gap"></span>
          ${btn('w', 'all', t('fiFAll', lang), filt.when === 'all')}${btn('w', 'day', t('fiFDay', lang), filt.when === 'day')}${btn('w', 'night', t('fiFNight', lang), filt.when === 'night')}
          <span class="fi-filt__gap"></span>
          <span class="livemap__wxrange">${esc(t('fiFShow', lang))}</span>
          ${btn('low', '', t('fiFLow', lang), filt.low)}${btn('ind', '', t('fiFInd', lang), filt.ind)}
        </div>
        <div class="aq-near fi-near">
          <button type="button" class="aq-near__btn" data-fi-near>${esc(t('fiNearBtn', lang))}</button>
          <span class="aq-near__note">${esc(t('fiNearNote', lang))}</span>
          <div class="fi-near__out" aria-live="polite" hidden></div>
        </div>
        <p class="livemap__finote">${esc(t('fiNote', lang))}</p>
        <p class="livemap__fisrc"></p>
      </div>`;
}

function sourceLine(d: FiresData, shown: number, districts: number, lang: Lang, ind: number): string {
  const old = !d.sample && Date.now() - new Date(d.generatedAt).getTime() > 6 * HOUR;
  const count = shown
    ? `${shown.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')} ${t(shown === 1 ? 'fiCountOne' : 'fiCount', lang)} · ${t('fiInDistricts', lang).replace('{n}', String(districts))}`
    : t('fiNone', lang);
  const missing = d.satellites.filter((s) => !s.ok).map((s) => `${s.instrument} ${s.satellite}`);
  return [
    `${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(t('fiLayer', lang))}: ${esc(count)}`,
    filt.hours === 24 ? esc(t('fiF24', lang)) : '',
    filt.when !== 'all' ? esc(t(filt.when === 'day' ? 'fiFDayOnly' : 'fiFNightOnly', lang)) : '',
    ind ? esc(t('fiIndCount', lang).replace('{n}', ind.toLocaleString('en-IN'))) : '',
    d.truncated ? esc(t('fiTruncated', lang).replace('{n}', String(d.points.length))) : '',
    missing.length ? esc(t('fiSatMissing', lang).replace('{sat}', missing.join(', '))) : '',
    link(d.source.url, t('fiCredit', lang)),
    `${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}${old ? ` · <b class="fi-old">${esc(t('fiOld', lang))}</b>` : ''}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function createFiresLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  getTransform: () => ZoomTransform;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
  /** "Fires near me": centre the map on a point at zoom k. */
  focus?: (x: number, y: number, k: number) => void;
}) {
  const { section, svgEl, project, lang } = o;
  let data: FiresData | null = null;
  let dist: FiresDistricts | null = null;
  let requested = false;
  let fires: Fire[] = [];
  let bubbles: Bubble[] = [];
  let sel: SVGPathElement | null = null;
  let dotsG: SVGGElement | null = null;

  function draw() {
    const d = data;
    if (!d) return;
    const now = Date.now();
    const base = new Date(d.timeBase).getTime();
    const since = now - Math.min(d.windowHours, filt.hours) * HOUR;
    fires = d.points
      .map(([lat, lon, min, sat, conf, frp, night, di, site, park, inPark, hot]) => {
        const [x, y] = project(lon, lat);
        return { lat, lon, t: base + min * 60000, sat, conf, frp, night: night === 1, d: di, site: site ?? -1, park: park ?? -1, inPark: inPark === 1, hot: hot ?? 0, x, y };
      })
      .filter(
        (f) =>
          f.t >= since &&
          (filt.when === 'all' || f.night === (filt.when === 'night')) &&
          (filt.low || !isLow(f.conf)) &&
          (filt.ind || !isInd(f)),
      );

    // Dots: one path per strength and confidence; weak first, so strong ones sit on top.
    const paths = new Map<string, string[]>();
    // Likely industrial (next to a known plant, mine or field): grey, drawn first.
    paths.set('ind', []);
    for (const s of STRENGTHS) for (const low of [true, false]) paths.set(`${s}${low ? ' fi-d--low' : ''}`, []);
    for (const f of fires)
      paths.get(isInd(f) ? 'ind' : `${strength(f.frp)}${isLow(f.conf) ? ' fi-d--low' : ''}`)!.push(`M${f.x.toFixed(1)} ${f.y.toFixed(1)}h0`);

    // District circles: count from the job (covers every detection), placed at the
    // middle of the district's detections. Big circles first, so small ones stay visible.
    const where = new Map<number, { x: number; y: number; n: number; frp: number; last: number }>();
    for (const f of fires) {
      const w = where.get(f.d) ?? { x: 0, y: 0, n: 0, frp: 0, last: 0 };
      w.x += f.x;
      w.y += f.y;
      w.n++;
      if (f.frp && f.frp > w.frp) w.frp = f.frp;
      if (f.t > w.last) w.last = f.t;
      where.set(f.d, w);
    }
    // The job's counts cover every detection (the point list may be cut); with a filter on,
    // or when nothing was cut, the counts come from the detections shown.
    const own = filtered() || !d.truncated;
    const rows = d.districts
      .filter(([, , i]) => where.has(i))
      .map((r): FiresData['districts'][number] => {
        const w = where.get(r[2])!;
        return own ? [r[0], r[1], r[2], w.n, w.frp, new Date(w.last).toISOString()] : r;
      })
      .sort((a, b) => b[3] - a[3]);

    const g = svgEl.querySelector<SVGGElement>('.layer-fires')!;
    g.innerHTML = `
      <g class="fi-dots">
        <path class="fi-sel" d=""/>
        ${[...paths].map(([cls, segs]) => `<path class="fi-d fi-d--${cls}" d="${segs.join('')}"/>`).join('')}
      </g>
      <g class="fi-bubbles">${rows
        .map(
          ([st, name, , n], k) => `<g class="fi-b" data-fb="${k}" display="none" tabindex="0" role="button"
              aria-label="${esc(`${name}, ${stateName(st, lang)}: ${n} ${t(n === 1 ? 'fiCountOne' : 'fiCount', lang)}`)}">
              <circle class="fi-b__c" r="0"/><text class="fi-b__n" dy="0.35em" display="none">${n}</text></g>`,
        )
        .join('')}</g>`;
    dotsG = g.querySelector('.fi-dots');
    sel = g.querySelector('.fi-sel');
    const els = g.querySelectorAll<SVGGElement>('.fi-b');
    bubbles = rows.map(([st, name, i, n, frp, last], k) => {
      const w = where.get(i)!;
      const el = els[k];
      return { st, name, i, n, frp, last, x: w.x / w.n, y: w.y / w.n, el, circle: el.querySelector('circle')!, label: el.querySelector('text')!, r: 0 };
    });
    section.querySelector('.livemap__fisrc')!.innerHTML = sourceLine(d, fires.length, rows.length, lang, fires.filter(isInd).length);
    o.redraw();
  }

  function ensure() {
    if (!layerOn.fires || requested) return;
    requested = true;
    loadFires()
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw();
        loadDistricts().then((x) => (dist = x)); // for the 7-day chart in district cards
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__fisrc')!.textContent = t('fiLoadError', lang);
      });
  }

  // Redrawn every 10 minutes, so detections older than 48 hours drop off while the page stays open.
  const timer = window.setInterval(() => {
    if (!section.isConnected) return window.clearInterval(timer);
    if (data && layerOn.fires) draw();
  }, 10 * 60_000);

  // Filter buttons in the key.
  section.querySelector('.fi-filt')!.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.dataset.fiH) filt.hours = b.dataset.fiH === '24' ? 24 : 48;
    else if (b.dataset.fiW) filt.when = b.dataset.fiW as typeof filt.when;
    else if (b.dataset.fiLow !== undefined) filt.low = !filt.low;
    else if (b.dataset.fiInd !== undefined) filt.ind = !filt.ind;
    const on: Record<string, boolean> = {
      'h-24': filt.hours === 24, 'h-48': filt.hours === 48,
      'w-all': filt.when === 'all', 'w-day': filt.when === 'day', 'w-night': filt.when === 'night',
      'low-': filt.low, 'ind-': filt.ind,
    };
    for (const x of section.querySelectorAll<HTMLButtonElement>('.fi-filt button')) {
      const [k, v] = Object.entries(x.dataset).find(([key]) => key.startsWith('fi'))!;
      const key = `${k.slice(2).toLowerCase()}-${v}`;
      x.setAttribute('aria-pressed', String(!!on[key]));
    }
    draw();
  });

  // ---- Fires near me: the location is used only here, on this device; it is never sent or saved.
  const nearOut = section.querySelector<HTMLElement>('.fi-near__out')!;
  const nearBtn = section.querySelector<HTMLButtonElement>('[data-fi-near]')!;
  const sayNear = (html: string) => {
    nearOut.innerHTML = html;
    nearOut.hidden = !html;
  };
  nearBtn.addEventListener('click', () => {
    if (!('geolocation' in navigator)) return sayNear(esc(t('aqNearNoSupport', lang)));
    if (!data) return sayNear(esc(t('fiNearWait', lang)));
    nearBtn.disabled = true;
    sayNear(esc(t('aqNearFinding', lang)));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        nearBtn.disabled = false;
        const { latitude: lat, longitude: lon } = pos.coords;
        // The fires shown now (the filters apply), nearest first.
        const hits = fires
          .map((f) => ({ f, km: kmBetween(lat, lon, f.lat, f.lon) }))
          .filter((h) => h.km <= NEAR_KM)
          .sort((a, b) => a.km - b.km);
        const [x, y] = project(lon, lat);
        o.focus?.(x, y, NEAR_ZOOM);
        if (!hits.length) return sayNear(esc(t('fiNearNone', lang).replace('{km}', String(NEAR_KM)).replace('{h}', String(filt.hours))));
        const rows = hits.slice(0, 5).map(({ f, km }) => {
          const k = km < 10 ? km.toFixed(1) : String(Math.round(km));
          const what = isInd(f) ? t('fiNearInd', lang) : t(STRENGTH_KEY[strength(f.frp)], lang).replace(/\s*\(.*\)$/, '').toLowerCase();
          return `<li><b>${esc(k)} km ${esc(compass(lat, lon, f.lat, f.lon))}</b> · ${esc(what)} · ${esc(ago(f.t, lang))}</li>`;
        });
        sayNear(`<p>${esc(t('fiNearFound', lang).replace('{n}', String(hits.length)).replace('{km}', String(NEAR_KM)).replace('{h}', String(filt.hours)))}</p><ul>${rows.join('')}</ul>`);
      },
      (err) => {
        nearBtn.disabled = false;
        sayNear(esc(t(err.code === err.PERMISSION_DENIED ? 'aqNearDenied' : 'aqNearFail', lang)));
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 5 * 60 * 1000 },
    );
  });

  function sync() {
    section.querySelector<HTMLElement>('.livemap__fi')!.hidden = !layerOn.fires;
    ensure();
  }

  /**
   * Called last in the map's placing pass, after every name and marker: a circle shows
   * only where it covers no name, no other marker and no bigger fire circle. At India
   * zoom circles are smaller and only districts with WIDE_MIN+ detections show.
   * Dots (zoomed in) are tiny and drawn everywhere.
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
    const dots = !!layerOn.fires && p.k >= FIRE_DOTS_AT;
    const wide = p.k < FIRE_WIDE_BELOW;
    if (dotsG) dotsG.style.display = dots ? '' : 'none';
    for (const b of bubbles) {
      let show = !!layerOn.fires && !dots && (!wide || b.n >= WIDE_MIN);
      let r = bubbleR(b.n, wide);
      if (show) {
        const [sx, sy] = p.toScreen(b.x, b.y);
        const fits = (rr: number) => {
          const box: [number, number, number, number] = [sx - rr, sy - rr, sx + rr, sy + rr];
          const inner = rr * 0.7; // fire circles may touch each other a little
          return (
            box[2] > 0 && box[0] < p.viewW && box[3] > 0 && box[1] < p.viewH &&
            !p.taken.hits(...box) && !p.dotBoxes.hits(...box) &&
            !p.own.hits(sx - inner, sy - inner, sx + inner, sy + inner)
          );
        };
        // Full ring where there is room; otherwise a tiny ring, which fits in the gaps
        // between names, badges and markers.
        if (!fits(r)) r = fits(SMALL_R) ? SMALL_R : 0;
        show = r > 0;
        if (show) p.own.add(sx - r, sy - r, sx + r, sy + r);
      }
      if (show && r !== b.r) {
        b.r = r;
        b.circle.setAttribute('r', r.toFixed(1));
        if (r >= 7.5) b.label.removeAttribute('display');
        else b.label.setAttribute('display', 'none');
      }
      if (show) {
        b.el.setAttribute('transform', `translate(${b.x},${b.y}) ${p.scale}`);
        b.el.removeAttribute('display');
      } else {
        b.el.setAttribute('display', 'none');
      }
    }
  }

  /** Taps on other markers (stories, quakes, ports…) are theirs, not ours. */
  const otherMarker = (target: Element) => !!target.closest('.dot, .eq, .pt, .og, .wx, .aq, .net-st, .ind, .ore, .pp, .livemap__pop'); // .ore: iron ore mines layer

  function bubbleOf(target: Element): Bubble | null {
    const el = target.closest('.fi-b');
    return el ? (bubbles[Number(el.getAttribute('data-fb'))] ?? null) : null;
  }

  /** Detections near a screen point (zoomed in only): nearest first. */
  function near(clientX: number, clientY: number): Fire[] {
    const tr = o.getTransform();
    if (!layerOn.fires || tr.k < FIRE_DOTS_AT || !fires.length) return [];
    const ctm = svgEl.getScreenCTM();
    if (!ctm) return [];
    const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    const [mx, my] = tr.invert([pt.x, pt.y]);
    const perPx = 1 / (ctm.a * tr.k); // map units per screen pixel
    const max = (HIT_PX * perPx) ** 2;
    return fires
      .map((f) => ({ f, d2: (f.x - mx) ** 2 + (f.y - my) ** 2 }))
      .filter((h) => h.d2 <= max)
      .sort((a, b) => a.d2 - b.d2 || b.f.t - a.f.t)
      .map((h) => h.f);
  }

  function satName(f: Fire): string {
    const s = data?.satellites[f.sat];
    return s ? `${s.instrument} · ${s.satellite}` : '–';
  }

  function placeLine(st: string, name: string): string {
    return `${name}, ${stateName(st, lang)}`;
  }

  function districtOf(f: Fire): [string, string] {
    const row = data?.districts.find((r) => r[2] === f.d);
    return row ? [row[0], row[1]] : ['', ''];
  }

  const row = (key: StringKey, value: string, attrs = '') => `<li><span>${esc(t(key, lang))}</span><b${attrs}>${esc(value)}</b></li>`;

  function cardTop(d: FiresData): string {
    return `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips">${d.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}<span>${esc(t('fiName', lang))}</span></div>`;
  }
  function cardEnd(d: FiresData): string {
    return `<p class="pop__note fi-pop__note">${esc(t('fiNote', lang))}</p>
      <div class="pop__meta">${link(d.source.url, t('fiFirmsMap', lang))}</div>
      <p class="pop__note">${esc(t('fiCredit', lang))}</p>`;
  }

  function dotCard(list: Fire[], d: FiresData): string {
    const f = list[0];
    const [st, name] = districtOf(f);
    const s = strength(f.frp);
    return `${cardTop(d)}
      <h3 class="pop__fihead"><svg viewBox="-7 -7 14 14" aria-hidden="true"><path class="fi-d fi-d--${isInd(f) ? 'ind' : `${s}${isLow(f.conf) ? ' fi-d--low' : ''}`}" d="M0 0h0"/></svg>${esc(st ? placeLine(st, name) : t('fiName', lang))}</h3>
      <ul class="pop__ptrows">
        ${row('fiTime', `${formatTime(new Date(f.t).toISOString(), lang)} (${ago(f.t, lang)}, ${t(f.night ? 'fiNight' : 'fiDay', lang)})`)}
        ${row('fiSatellite', satName(f), ' lang="en"')}
        ${row('fiConfidence', confText(f.conf, lang))}
        ${row('fiStrength', f.frp != null ? `${f.frp} ${t('fiMW', lang)} · ${t(STRENGTH_KEY[s], lang)}` : '–')}
        ${row('fiPosition', `${f.lat.toFixed(3)}, ${f.lon.toFixed(3)}`)}
      </ul>
      ${parkLine(f, d)}
      ${siteLine(f, d)}
      ${list.length > 1 ? `<p class="pop__note">${esc(t('fiNearby', lang).replace('{n}', String(list.length - 1)))}</p>` : ''}
      ${cardEnd(d)}`;
  }

  function siteLine(f: Fire, d: FiresData): string {
    const s = f.site >= 0 ? d.sites?.[f.site] : undefined;
    if (!s && f.hot) return `<p class="pop__note fi-pop__site"><b>${esc(t('fiLikelyInd', lang))}</b> ${esc(t('fiHotSpot', lang).replace('{n}', String(f.hot)))}</p>`;
    if (!s) return '';
    const src = OSM_SITES.has(s[1]) ? 'OpenStreetMap' : 'Global Energy Monitor';
    const name = s[0] || t('fiUnnamedSite', lang);
    return `<p class="pop__note fi-pop__site"><b>${esc(t('fiLikelyInd', lang))}</b> ${esc(t('fiNextTo', lang).replace('{name}', name).replace('{kind}', t(SITE_KEY[s[1]], lang)).replace('{src}', src))}</p>`;
  }

  function parkLine(f: Fire, d: FiresData): string {
    const p = f.park >= 0 ? d.parks?.[f.park] : undefined;
    if (!p) return '';
    const text = t(f.inPark ? 'fiInPark' : 'fiNearPark', lang).replace('{name}', parkName(p[0], p[1], lang));
    return `<p class="pop__note fi-pop__park"><b>${esc(text)}</b> ${esc(t('fiParkSrc', lang))}</p>`;
  }

  function bubbleCard(b: Bubble, d: FiresData): string {
    return `${cardTop(d)}
      <h3 class="pop__fihead"><svg viewBox="-9 -9 18 18" aria-hidden="true"><circle class="fi-b__c" r="7.5"/></svg>${esc(placeLine(b.st, b.name))}</h3>
      <ul class="pop__ptrows">
        ${row('fiDetections', String(b.n))}
        ${row('fiStrongest', b.frp ? `${b.frp} ${t('fiMW', lang)}` : '–')}
        ${row('fiLatest', `${formatTime(b.last, lang)} (${ago(new Date(b.last).getTime(), lang)})`)}
      </ul>
      ${dist ? districtWeek(dist, b.i, lang) : ''}
      <p class="pop__note">${esc(t('fiZoomIn', lang))}</p>
      ${cardEnd(d)}`;
  }

  function showSel(f: Fire | null) {
    if (!sel) return;
    sel.setAttribute('d', f ? `M${f.x.toFixed(1)} ${f.y.toFixed(1)}h0` : '');
    sel.classList.toggle('is-active', !!f);
  }

  return {
    sync,
    place,
    /** Hover text, or '' if the pointer is not on a fire circle or dot. */
    tip(target: Element, clientX: number, clientY: number): string {
      if (!data || !layerOn.fires || otherMarker(target)) return '';
      const b = bubbleOf(target);
      if (b) return `<strong>${esc(placeLine(b.st, b.name))}</strong><span>${b.n} ${esc(t(b.n === 1 ? 'fiCountOne' : 'fiCount', lang))} · ${filt.hours} h</span>`;
      const list = near(clientX, clientY);
      if (!list.length) return '';
      const f = list[0];
      return `<strong>${esc(t('fiName', lang))}${f.frp != null ? ` · ${f.frp} ${esc(t('fiMW', lang))}` : ''}</strong><span>${esc(ago(f.t, lang))} · ${esc(satName(f))}${list.length > 1 ? ` · +${list.length - 1}` : ''}</span>`;
    },
    /** The tap card for a fire circle or dot, or null. */
    card(target: Element, at?: { x: number; y: number }): { html: string; el: Element | null } | null {
      if (!data || !layerOn.fires || otherMarker(target)) return null;
      const b = bubbleOf(target);
      if (b) {
        showSel(null);
        return { html: bubbleCard(b, data), el: b.el };
      }
      const list = at ? near(at.x, at.y) : [];
      if (!list.length) return null;
      showSel(list[0]);
      return { html: dotCard(list, data), el: sel };
    },
  };
}
