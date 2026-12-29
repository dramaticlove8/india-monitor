import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { feature } from 'topojson-client';
import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatTime, safeUrl } from '../lib/html';
import { pick, t, type StringKey } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/air.css';

// Air quality layer: one dot per CPCB monitoring station, in CPCB's official AQI colours.
// Data: web/public/data/air-quality.json, written by pipeline/air-quality.mjs from CPCB's
// real-time dataset on data.gov.in (Government Open Data License – India).
// Terms and the credit GODL asks for: docs/air-quality-sources.md
//
// liveMap.ts calls this file at a few marked spots ("air quality layer"): it creates the
// layer, places the dots in its no-overlap pass, and asks for the hover text and the card.

export type AqCategory = 'good' | 'satisfactory' | 'moderate' | 'poor' | 'veryPoor' | 'severe';

export interface AqStation {
  station: string;
  city: string;
  stateCode: string | null;
  lat: number;
  lon: number;
  aqi: number;
  category: AqCategory;
  mainPollutant: string;
  /** Sub-index of each pollutant that had a value. */
  pollutants: Record<string, number>;
  readingAt: string;
  /** Index of the station's district in india-districts.json (our map), or null. */
  district?: number | null;
  /** Earlier readings of the last hours, [unix seconds, AQI], oldest first (the last one is now). */
  hist?: [number, number][];
}

/** Change since the newest reading at least 2.5 hours older than this one, if we have it. */
export function aqTrend(s: AqStation): { from: number; at: string; diff: number } | null {
  const h = s.hist;
  if (!h || h.length < 2) return null;
  const now = h[h.length - 1][0];
  const old = [...h].reverse().find(([t]) => now - t >= 2.5 * 3600);
  if (!old) return null;
  return { from: old[1], at: new Date(old[0] * 1000).toISOString(), diff: s.aqi - old[1] };
}

/**
 * Our own 24-hour average (not CPCB's official figure): only when the saved readings
 * cover at least 20 of the last 24 hours with at least 16 readings, so it is a real day.
 */
export function aqDayAvg(s: AqStation): number | null {
  const h = s.hist;
  if (!h || h.length < 16) return null;
  const now = h[h.length - 1][0];
  const day = h.filter(([t]) => now - t < 24 * 3600);
  if (day.length < 16 || now - day[0][0] < 20 * 3600) return null;
  return Math.round(day.reduce((n, [, v]) => n + v, 0) / day.length);
}

/** Small line chart of the saved readings (up to 24 hours), each point in its CPCB colour. */
function sparkHtml(s: AqStation, lang: Lang): string {
  const h = s.hist;
  if (!h || h.length < 3) return '';
  const W = 220;
  const H = 40;
  const t0 = h[0][0];
  const t1 = h[h.length - 1][0];
  const vals = h.map(([, v]) => v);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const x = (t: number) => (t1 === t0 ? W : ((t - t0) / (t1 - t0)) * (W - 8) + 4);
  const y = (v: number) => (hi === lo ? H / 2 : H - 5 - ((v - lo) / (hi - lo)) * (H - 10));
  const line = h.map(([t, v]) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const pts = h
    .map(([t, v]) => `<circle class="aq-spark__p aq--${aqCategory(v)}" cx="${x(t).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.2"/>`)
    .join('');
  const hours = Math.max(1, Math.round((t1 - t0) / 3600));
  return `<div class="aq-spark">
      <p class="pop__note">${esc(t('aqSparkTitle', lang).replace('{h}', String(hours)))} · ${esc(t('aqSparkRange', lang))} ${lo}–${hi}</p>
      <svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(`AQI ${vals.join(', ')}`)}">
        <polyline class="aq-spark__l" points="${line}"/>${pts}
      </svg>
    </div>`;
}

function dayAvgHtml(s: AqStation, lang: Lang): string {
  const avg = aqDayAvg(s);
  if (avg == null) return '';
  const cat = aqCategory(avg);
  return `<p class="pop__note"><span class="aq-mini aq--${cat}">${avg}</span> ${esc(t('aqDayAvg', lang))} · ${esc(catName(cat, lang))}</p>`;
}

function trendHtml(s: AqStation, lang: Lang): string {
  const tr = aqTrend(s);
  if (!tr) return '';
  const word = tr.diff > 0 ? t('aqWorse', lang) : tr.diff < 0 ? t('aqBetter', lang) : t('aqSame', lang);
  const arrow = tr.diff > 0 ? '↑' : tr.diff < 0 ? '↓' : '→';
  const cls = tr.diff > 0 ? 'aq-tr--up' : tr.diff < 0 ? 'aq-tr--down' : '';
  return `<p class="pop__note aq-tr ${cls}"><b>${arrow} ${tr.diff === 0 ? '' : `${Math.abs(tr.diff)} `}${esc(word)}</b> · ${esc(t('aqSince', lang))} ${esc(formatTime(tr.at, lang))} (${esc(t('aqWas', lang))} ${tr.from})</p>`;
}

export interface AirQualityData {
  sample: boolean;
  generatedAt: string;
  newestReadingAt: string | null;
  source: { name: string; dataset: string; url: string; repository: string; licence: string; licenceUrl: string };
  stations: AqStation[];
}

/** CPCB's AQI bands: category, its name and its range. Colours are in styles/air.css. */
export const AQ_BANDS: [AqCategory, StringKey, string][] = [
  ['good', 'aqGood', '0–50'],
  ['satisfactory', 'aqSatisfactory', '51–100'],
  ['moderate', 'aqModerate', '101–200'],
  ['poor', 'aqPoor', '201–300'],
  ['veryPoor', 'aqVeryPoor', '301–400'],
  ['severe', 'aqSevere', '401–500'],
];
const CAT_KEY = Object.fromEntries(AQ_BANDS.map(([c, k]) => [c, k])) as Record<AqCategory, StringKey>;
const catName = (c: AqCategory, lang: Lang) => t(CAT_KEY[c] ?? 'aqModerate', lang);

/** A reading older than this is marked old on the map and in the card. */
const OLD_MS = 3 * 3600e3;
const isOld = (s: AqStation, now = Date.now()) => now - new Date(s.readingAt).getTime() > OLD_MS;

/** Dot radius in screen pixels. */
const R = 5;
/** Below this zoom each city shows one badge (average of its stations); from it on, every station. */
const CITY_UNTIL = 2.2;

/** CPCB category for an AQI number. */
export function aqCategory(aqi: number): AqCategory {
  if (aqi <= 50) return 'good';
  if (aqi <= 100) return 'satisfactory';
  if (aqi <= 200) return 'moderate';
  if (aqi <= 300) return 'poor';
  if (aqi <= 400) return 'veryPoor';
  return 'severe';
}

/** A city's stations, summed up. The average is worked out by India Monitor. */
export interface AqCity {
  city: string;
  stateCode: string | null;
  lat: number;
  lon: number;
  avg: number;
  category: AqCategory;
  /** Worst first. */
  stations: AqStation[];
  old: boolean;
}

export function aqCities(d: AirQualityData, now = Date.now()): AqCity[] {
  const by = new Map<string, AqStation[]>();
  for (const s of d.stations) {
    const key = `${s.stateCode ?? ''}|${s.city.toLowerCase()}`;
    by.set(key, [...(by.get(key) ?? []), s]);
  }
  return [...by.values()].map((list) => {
    const stations = [...list].sort((a, b) => b.aqi - a.aqi);
    const avg = Math.round(list.reduce((n, s) => n + s.aqi, 0) / list.length);
    return {
      city: list[0].city,
      stateCode: list[0].stateCode,
      lat: list.reduce((n, s) => n + s.lat, 0) / list.length,
      lon: list.reduce((n, s) => n + s.lon, 0) / list.length,
      avg,
      category: aqCategory(avg),
      stations,
      old: list.every((s) => isOld(s, now)),
    };
  });
}

/** Stable key for a city (state + name), used to open its badge from the home page list. */
export const cityKey = (c: AqCity) => `${c.stateCode ?? ''}|${c.city.toLowerCase()}`;

/** Width of a city badge in screen pixels (fits the number). */
const pillW = (n: number) => 10 + String(n).length * 7;
const PILL_H = 16;

/** The legend and source line under the map (filled in when the data arrives). */
export function airShell(lang: Lang): string {
  const sw = AQ_BANDS.map(
    ([c, k, range]) =>
      `<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><circle class="aq__c aq--${c}" r="5.5"/></svg>${esc(t(k, lang))} <span class="aq-range">${range}</span></li>`,
  ).join('');
  return `
      <div class="livemap__aq" hidden>
        <span class="livemap__aqhead">${esc(t('aqLegend', lang))}</span>
        <ul>${sw}</ul>
        <p class="aq-nostation"><svg viewBox="0 0 16 12" aria-hidden="true"><rect class="aqd--none-key" width="16" height="12" rx="2"/></svg>${esc(t('aqNoStation', lang))}</p>
        <p class="livemap__aqhint">${esc(t('aqHintShort', lang))}</p>
        <label class="aq-est"><input type="checkbox" data-aq-est /> ${esc(t('aqEstToggle', lang))}</label>
        <p class="aq-est__src" hidden></p>
        <div class="aq-near">
          <button type="button" class="aq-near__btn" data-aq-near>${esc(t('aqNearBtn', lang))}</button>
          <span class="aq-near__note">${esc(t('aqNearNote', lang))}</span>
          <p class="aq-near__msg" aria-live="polite" hidden></p>
        </div>
        <p class="livemap__aqsrc"></p>
      </div>`;
}

/** The credit line GODL asks for: provider, year, data, repository, date (dd/mm), URL, licence. */
export function aqCredit(d: AirQualityData): string {
  const when = new Date(d.newestReadingAt ?? d.generatedAt);
  const ist = new Date(when.getTime() + 5.5 * 3600e3);
  const ddmm = `${String(ist.getUTCDate()).padStart(2, '0')}/${String(ist.getUTCMonth() + 1).padStart(2, '0')}`;
  const s = d.source;
  return `${s.name}, ${ist.getUTCFullYear()}, ${s.dataset}, ${s.repository}, ${ddmm}`;
}

function sourceLine(d: AirQualityData, lang: Lang): string {
  const s = d.source;
  return `${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(t('aqLayerName', lang))} · ${d.stations.length} ${esc(t('aqStations', lang))}: `
    + `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(aqCredit(d))} ↗</a>. `
    + `${esc(t('aqLicence', lang))}: <a href="${esc(safeUrl(s.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(s.licence)} ↗</a>`
    + (d.newestReadingAt ? ` · ${esc(t('aqReadingAt', lang))} ${esc(formatTime(d.newestReadingAt, lang))}` : '');
}

function placeLine(s: AqStation, lang: Lang): string {
  const st = s.stateCode ? getState(s.stateCode) : undefined;
  const state = st ? pick(st.name, lang) : '';
  return [s.city, state].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');
}

/** Pollutant symbols as people write them. */
const POLLUTANT_LABEL: Record<string, string> = { 'PM2.5': 'PM2.5', PM10: 'PM10', NO2: 'NO₂', SO2: 'SO₂', CO: 'CO', O3: 'O₃', NH3: 'NH₃' };
const pol = (p: string) => POLLUTANT_LABEL[p] ?? p;

function tipHtml(s: AqStation, lang: Lang): string {
  const tr = aqTrend(s);
  const arrow = !tr ? '' : tr.diff > 0 ? ' ↑' : tr.diff < 0 ? ' ↓' : ' →';
  return `<strong>${esc(s.station)} · AQI ${s.aqi}${arrow}</strong><span>${esc(catName(s.category, lang))} · ${esc(pol(s.mainPollutant))}</span>`;
}

function cityTipHtml(c: AqCity, lang: Lang): string {
  return `<strong>${esc(c.city)} · AQI ${c.avg}</strong><span>${esc(catName(c.category, lang))} · ${c.stations.length} ${esc(t(c.stations.length === 1 ? 'aqStation1' : 'aqStations', lang))}</span>`;
}

function cityCardHtml(c: AqCity, d: AirQualityData, lang: Lang): string {
  const st = c.stateCode ? getState(c.stateCode) : undefined;
  const place = [c.city, st ? pick(st.name, lang) : ''].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');
  const rows = c.stations
    .slice(0, 6)
    .map((s) => `<li><span class="aq-mini aq--${s.category}">${s.aqi}</span> ${esc(s.station)}</li>`)
    .join('');
  const more = c.stations.length > 6 ? `<p class="pop__note">+${c.stations.length - 6} ${esc(t('aqMoreStations', lang))}</p>` : '';
  const newest = c.stations.map((s) => s.readingAt).sort().pop()!;
  return `
    <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
    <div class="pop__chips">
      <span class="aq-chip aq--${c.category}">${esc(catName(c.category, lang))}</span>
      ${d.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}
    </div>
    <h3 class="pop__aqhead"><span class="pop__aqnum aq--${c.category}">${c.avg}</span> <span>${esc(place)}</span></h3>
    <p class="pop__place">${c.stations.length === 1 ? esc(t('aqOneStation', lang)) : `${esc(t('aqCityAvg', lang))} ${c.stations.length} ${esc(t('aqStations', lang))}`}</p>
    <ul class="aq-list">${rows}</ul>
    ${more}
    <p class="pop__note">${esc(t('aqReadingAt', lang))}: ${esc(formatTime(newest, lang))}</p>
    ${c.old ? `<p class="pop__warn">${esc(t('aqOld', lang))}</p>` : ''}
    <p class="pop__note">${c.stations.length > 1 ? `${esc(t('aqCityAvgNote', lang))} ` : ''}${esc(t('aqZoomForStations', lang))}</p>
    <div class="pop__meta">
      <a href="${esc(safeUrl(d.source.url))}" target="_blank" rel="noopener noreferrer">CPCB · data.gov.in ↗</a>
      <a href="${esc(safeUrl(d.source.licenceUrl))}" target="_blank" rel="noopener noreferrer">GODL ↗</a>
    </div>`;
}

function cardHtml(s: AqStation, d: AirQualityData, lang: Lang): string {
  const subs = Object.entries(s.pollutants)
    .sort((a, b) => b[1] - a[1])
    .map(([p, v]) => `${esc(pol(p))} ${Math.round(v)}`)
    .join(' · ');
  return `
    <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
    <div class="pop__chips">
      <span class="aq-chip aq--${s.category}">${esc(catName(s.category, lang))}</span>
      ${d.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}
    </div>
    <h3 class="pop__aqhead"><span class="pop__aqnum aq--${s.category}">${s.aqi}</span> <span>${esc(s.station)}</span></h3>
    <p class="pop__place">${esc(placeLine(s, lang))}</p>
    <ul class="pop__wx">
      <li><span>AQI</span><b>${s.aqi}</b></li>
      <li><span>${esc(t('aqCategory', lang))}</span><b>${esc(catName(s.category, lang))}</b></li>
      <li><span>${esc(t('aqMainPollutant', lang))}</span><b>${esc(pol(s.mainPollutant))}</b></li>
    </ul>
    <p class="pop__note">${esc(t('aqByPollutant', lang))}: ${subs}</p>
    <p class="pop__note">${esc(t('aqReadingAt', lang))}: ${esc(formatTime(s.readingAt, lang))}</p>
    ${trendHtml(s, lang)}
    ${dayAvgHtml(s, lang)}
    ${sparkHtml(s, lang)}
    ${isOld(s) ? `<p class="pop__warn">${esc(t('aqOld', lang))}</p>` : ''}
    <p class="pop__note">${esc(t('aqMethod', lang))} ${esc(t('aqLiveNote', lang))}</p>
    <div class="pop__meta">
      <a href="${esc(safeUrl(d.source.url))}" target="_blank" rel="noopener noreferrer">CPCB · data.gov.in ↗</a>
      <a href="${esc(safeUrl(d.source.licenceUrl))}" target="_blank" rel="noopener noreferrer">GODL ↗</a>
    </div>`;
}

/** Plain list of rectangles (few dozen city badges, so no grid needed). */
class Grid {
  private boxes: number[][] = [];
  hits(x0: number, y0: number, x1: number, y1: number): boolean {
    return this.boxes.some((b) => x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]);
  }
  add(x0: number, y0: number, x1: number, y1: number): void {
    this.boxes.push([x0, y0, x1, y1]);
  }
}

/** Rectangles already taken on screen (liveMap's label grid). */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}

/** Model estimate per district (pipeline/air-estimate.mjs): CAMS via Open-Meteo, CPCB method. */
export interface AirEstimateData {
  sample: boolean;
  estimate: true;
  generatedAt: string;
  modelHour: string | null;
  source: { name: string; url: string; docs: string; licence: { name: string; url: string }; model: string; modelUrl: string; modelDoi: string };
  districts: { d: number; aqi: number; category: AqCategory; main: string; pm25: number | null; pm10: number | null }[];
}

/** Credit for the estimates: Open-Meteo (CC BY 4.0, link next to the data) and the CAMS attribution. */
function estimateSourceLine(e: AirEstimateData, lang: Lang): string {
  const year = (e.modelHour ?? e.generatedAt).slice(0, 4);
  const when = e.modelHour ? ` · ${esc(t('aqEstModelHour', lang))} ${esc(formatTime(e.modelHour, lang))}` : '';
  return (
    `${esc(t('aqEstNote', lang))}${when}<br>` +
    `<a href="${esc(safeUrl(e.source.url))}" target="_blank" rel="noopener">${esc(t('aqEstBy', lang))} Open-Meteo.com</a> ` +
    `(<a href="${esc(safeUrl(e.source.licence.url))}" target="_blank" rel="noopener">${esc(e.source.licence.name)}</a>) · ` +
    `${esc(`Generated using Copernicus Atmosphere Monitoring Service information ${year}. Neither the European Commission nor ECMWF is responsible for any use that may be made of the Copernicus information or data it contains.`)} ` +
    `<a href="${esc(safeUrl(e.source.modelUrl))}" target="_blank" rel="noopener">CAMS, DOI ${esc(e.source.modelDoi)}</a>`
  );
}

/** Further than this from every station, "Air near me" says there is none near. */
const NEAR_MAX_KM = 150;

/** Great-circle distance in km. */
function kmBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

export function createAirLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the dots are drawn, so the map places them. */
  redraw: () => void;
  /** The map's path generator, for district shapes. */
  path: (f: Feature<Geometry>) => string | null;
  /** Zoom the map to a projected point (for "Air near me"). */
  focus: (x: number, y: number, k: number) => void;
}) {
  const { section, svgEl, project, lang } = o;

  let data: AirQualityData | null = null;
  let requested = false;
  /** Worst reading first, so it wins the room where stations crowd together. */
  let dots: { s: AqStation; el: SVGGElement; x: number; y: number }[] = [];
  /** City badges, most stations first (big cities get room first). */
  let pills: { c: AqCity; el: SVGGElement; x: number; y: number; w: number }[] = [];

  /** Fetch the data the first time the layer is switched on. */
  function ensure() {
    if (!layerOn.air || requested) return;
    requested = true;
    loadAir()
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        const now = Date.now();
        const list = [...d.stations].sort((a, b) => b.aqi - a.aqi);
        const g = svgEl.querySelector<SVGGElement>('.layer-air')!;
        // Draw the dots above place markers (a capital's star must not hide its city's
        // worst reading) but still under story dots, which stay on top and clickable.
        svgEl.querySelector('.places')?.after(g);
        g.innerHTML = list
          .map(
            (s, i) =>
              `<g class="aq aq--${s.category}${isOld(s, now) ? ' aq--old' : ''}" data-aq="${i}" display="none" tabindex="0" role="button"
                  aria-label="${esc(`${s.station}: AQI ${s.aqi}, ${catName(s.category, lang)}`)}"><circle class="aq__c" r="${R}"/></g>`,
          )
          .join('');
        const cities = aqCities(d, now).sort((a, b) => b.stations.length - a.stations.length || b.avg - a.avg);
        g.insertAdjacentHTML(
          'beforeend',
          cities
            .map((c, i) => {
              const w = pillW(c.avg);
              return `<g class="aqp aq--${c.category}${c.old ? ' aq--old' : ''}" data-aqp="${i}" data-city="${esc(cityKey(c))}" display="none" tabindex="0" role="button"
                  aria-label="${esc(`${c.city}: AQI ${c.avg}, ${catName(c.category, lang)}`)}">
                  <rect class="aqp__box" x="${-w / 2}" y="${-PILL_H / 2}" width="${w}" height="${PILL_H}" rx="8"/>
                  <text class="aqp__t" text-anchor="middle" dy="0.36em">${c.avg}</text></g>`;
            })
            .join(''),
        );
        const pillEls = g.querySelectorAll<SVGGElement>('.aqp');
        pills = cities.map((c, i) => {
          const [x, y] = project(c.lon, c.lat);
          return { c, el: pillEls[i], x, y, w: pillW(c.avg) };
        });
        const els = g.querySelectorAll<SVGGElement>('.aq');
        dots = list.map((s, i) => {
          const [x, y] = project(s.lon, s.lat);
          return { s, el: els[i], x, y };
        });
        drawDistricts(d, now);
        section.querySelector('.livemap__aqsrc')!.innerHTML = sourceLine(d, lang);
        o.redraw();
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__aqsrc')!.textContent = t('aqLoadError', lang);
      });
  }

  // ---- Air near me: the location is used only here, on this device; it is never sent or saved.
  const nearMsg = section.querySelector<HTMLElement>('.aq-near__msg');
  const nearBtn = section.querySelector<HTMLButtonElement>('[data-aq-near]');
  function sayNear(text: string) {
    if (!nearMsg) return;
    nearMsg.textContent = text;
    nearMsg.hidden = !text;
  }
  nearBtn?.addEventListener('click', () => {
    if (!('geolocation' in navigator)) return sayNear(t('aqNearNoSupport', lang));
    if (!data || !dots.length) return sayNear(t('aqNearWait', lang));
    nearBtn.disabled = true;
    sayNear(t('aqNearFinding', lang));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        nearBtn.disabled = false;
        const { latitude: lat, longitude: lon } = pos.coords;
        const now = Date.now();
        const fresh = dots.filter((d) => !isOld(d.s, now));
        const pool = fresh.length ? fresh : dots;
        let best = pool[0];
        let bestKm = Infinity;
        for (const d of pool) {
          const km = kmBetween(lat, lon, d.s.lat, d.s.lon);
          if (km < bestKm) [best, bestKm] = [d, km];
        }
        if (bestKm > NEAR_MAX_KM) return sayNear(t('aqNearNone', lang).replace('{km}', String(NEAR_MAX_KM)));
        const km = bestKm < 10 ? bestKm.toFixed(1) : String(Math.round(bestKm));
        sayNear(
          `${t('aqNearFound', lang)}: ${best.s.station} · ${km} km · AQI ${best.s.aqi} (${catName(best.s.category, lang)})`,
        );
        o.focus(best.x, best.y, 6);
        // Open its card once the map has zoomed and placed the dots.
        setTimeout(() => {
          if (!section.isConnected) return;
          best.el.removeAttribute('display');
          best.el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }, 700);
      },
      (err) => {
        nearBtn.disabled = false;
        sayNear(t(err.code === err.PERMISSION_DENIED ? 'aqNearDenied' : 'aqNearFail', lang));
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 5 * 60 * 1000 },
    );
  });

  /**
   * District colours: each district with stations is filled, lightly, in the CPCB colour of
   * its stations' average AQI. Drawn under the district borders and every marker.
   */
  // District shapes and the stations in each, kept so the estimate switch can redraw.
  let distFc: FeatureCollection<Geometry> | null = null;
  let distBy = new Map<number, AqStation[]>();
  let distNow = 0;
  let est: AirEstimateData | null = null;
  let estOn = (() => {
    try {
      return localStorage.getItem('aqEst') === '1';
    } catch {
      return false;
    }
  })();

  function drawDistricts(d: AirQualityData, now: number) {
    if (!d.stations.some((s) => s.district != null)) return;
    fetch('./data/india-districts.json')
      .then((r) => {
        if (!r.ok) throw new Error(`india-districts.json: ${r.status}`);
        return r.json() as Promise<{ topo: Topology<{ districts: GeometryCollection }> }>;
      })
      .then((dist) => {
        if (!section.isConnected) return;
        distFc = feature(dist.topo, dist.topo.objects.districts) as FeatureCollection<Geometry>;
        distBy = new Map<number, AqStation[]>();
        for (const s of d.stations) if (s.district != null) distBy.set(s.district, [...(distBy.get(s.district) ?? []), s]);
        distNow = now;
        renderDistricts();
        if (estOn) ensureEstimate();
      })
      .catch((err) => console.error(err));
  }

  function renderDistricts() {
    const fc = distFc;
    if (!fc) return;
    const by = distBy;
    // Display only: taps go through to the state underneath (opens the state page);
    // the numbers are in the city badges, station dots and state pages.
    const shapes: string[] = [];
    for (const [i, list] of by) {
      const f = fc.features[i];
      const dd = f && o.path(f);
      if (!dd) continue;
      const avg = Math.round(list.reduce((n, s) => n + s.aqi, 0) / list.length);
      const old = list.every((s) => isOld(s, distNow));
      shapes.push(`<path class="aqd aq--${aqCategory(avg)}${old ? ' aq--old' : ''}" d="${dd}" aria-hidden="true"/>`);
    }
    // Districts with no station: with the estimate switch on, a pale fill in the colour of the
    // model estimate (never as strong as a measured district). Always a light hatch on top, so an
    // area without a station reads as "no measurement", never as clean air.
    const estBy = new Map<number, AqCategory>();
    if (estOn && est) for (const e of est.districts) estBy.set(e.d, e.category);
    const none: string[] = [];
    const estPaths = new Map<AqCategory, string[]>();
    fc.features.forEach((f, i) => {
      if (by.has(i)) return;
      const dd = o.path(f);
      if (!dd) return;
      none.push(dd);
      const c = estBy.get(i);
      if (c) estPaths.set(c, [...(estPaths.get(c) ?? []), dd]);
    });
    const estShapes = [...estPaths].map(([c, list]) => `<path class="aqd aqd--est aq--${c}" d="${list.join('')}" aria-hidden="true"/>`);
    const hatch = none.length ? `<path class="aqd aqd--none" d="${none.join('')}" aria-hidden="true"/>` : '';
    let g = svgEl.querySelector<SVGGElement>('.aqd-g');
    if (!g) {
      g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('class', 'aqd-g');
      svgEl.querySelector('.states')?.after(g);
    }
    g.innerHTML =
      `<defs><pattern id="aq-hatch" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)">` +
      `<line class="aq-hatch__l" x1="0" y1="0" x2="0" y2="7"/></pattern></defs>` +
      estShapes.join('') +
      shapes.join('') +
      hatch;
    if (!layerOn.air) g.setAttribute('display', 'none');
  }

  // ---- Estimate switch (model values for districts without a station)
  const estBox = section.querySelector<HTMLInputElement>('[data-aq-est]');
  const estSrc = section.querySelector<HTMLElement>('.aq-est__src');
  if (estBox) estBox.checked = estOn;
  let estRequested = false;
  function ensureEstimate() {
    if (estRequested) return;
    estRequested = true;
    fetch('./data/air-estimate.json')
      .then((r) => {
        if (!r.ok) throw new Error(`air-estimate.json: ${r.status}`);
        return r.json() as Promise<AirEstimateData>;
      })
      .then((e) => {
        if (!section.isConnected) return;
        est = e;
        if (estSrc) {
          estSrc.innerHTML = estimateSourceLine(e, lang);
          estSrc.hidden = !estOn;
        }
        renderDistricts();
      })
      .catch((err) => {
        console.error(err);
        estRequested = false;
        if (estSrc) {
          estSrc.textContent = t('aqEstLoadError', lang);
          estSrc.hidden = false;
        }
      });
  }
  estBox?.addEventListener('change', () => {
    estOn = estBox.checked;
    try {
      localStorage.setItem('aqEst', estOn ? '1' : '0');
    } catch {
      /* private mode: the choice lasts for this page only */
    }
    if (estSrc) estSrc.hidden = !estOn || !est;
    if (estOn) ensureEstimate();
    renderDistricts();
  });

  /** Show or hide the legend with the layer switch. */
  function sync() {
    const dg = svgEl.querySelector<SVGGElement>('.aqd-g');
    if (dg) {
      if (layerOn.air) dg.removeAttribute('display');
      else dg.setAttribute('display', 'none');
    }
    section.querySelector<HTMLElement>('.livemap__aq')!.hidden = !layerOn.air;
    ensure();
  }

  /**
   * Called in the map's no-overlap pass, after weather badges and before labels.
   * A dot shows only where it does not cover another dot or a badge; it then reserves
   * its room like a story dot, so names move beside it.
   */
  function place(p: {
    toScreen: (x: number, y: number) => [number, number];
    scale: string;
    viewW: number;
    viewH: number;
    taken: Boxes;
    dotBoxes: Boxes;
    own: Boxes;
    k: number;
  }) {
    const cityView = p.k < CITY_UNTIL;
    for (const d of dots) {
      let show = !!layerOn.air && !cityView;
      if (show) {
        const [sx, sy] = p.toScreen(d.x, d.y);
        const box: [number, number, number, number] = [sx - R - 1, sy - R - 1, sx + R + 1, sy + R + 1];
        // Not over port markers or story dots (they sit in dotBoxes), so a tap there opens their card.
        show = box[2] > 0 && box[0] < p.viewW && box[3] > 0 && box[1] < p.viewH && !p.own.hits(...box) && !p.taken.hits(...box) && !p.dotBoxes.hits(...box);
        if (show) {
          p.own.add(...box);
          p.dotBoxes.add(...box);
        }
      }
      if (show) {
        d.el.setAttribute('transform', `translate(${d.x},${d.y}) ${p.scale}`);
        d.el.removeAttribute('display');
      } else {
        d.el.setAttribute('display', 'none');
      }
    }
  }

  /**
   * Full-India view: one badge per city. Called AFTER the map has placed its names, so a
   * badge only goes where it covers no name, badge or story dot (names always win).
   */
  function placeCities(p: {
    toScreen: (x: number, y: number) => [number, number];
    scale: string;
    viewW: number;
    viewH: number;
    taken: Boxes;
    dotBoxes: Boxes;
    k: number;
  }) {
    const cityView = p.k < CITY_UNTIL;
    const own = new Grid();
    for (const b of pills) {
      let at: [number, number] | null = null;
      if (layerOn.air && cityView) {
        const [sx, sy] = p.toScreen(b.x, b.y);
        const h = PILL_H / 2 + 1;
        const hw = b.w / 2 + 1;
        // On the city first; else just above, below, right or left of it (its name may be there).
        for (const [dx, dy] of [[0, 0], [0, -(h * 2 + 2)], [0, h * 2 + 2], [hw * 2 + 4, 0], [-(hw * 2 + 4), 0]] as [number, number][]) {
          const cx = sx + dx;
          const cy = sy + dy;
          const box: [number, number, number, number] = [cx - hw, cy - h, cx + hw, cy + h];
          if (box[2] > 0 && box[0] < p.viewW && box[3] > 0 && box[1] < p.viewH
            && !own.hits(...box) && !p.taken.hits(...box) && !p.dotBoxes.hits(...box)) {
            own.add(...box);
            p.taken.add(...box);
            at = [dx, dy];
            break;
          }
        }
      }
      if (at) {
        b.el.setAttribute('transform', `translate(${b.x},${b.y}) ${p.scale} translate(${at[0]},${at[1]})`);
        b.el.removeAttribute('display');
      } else {
        b.el.setAttribute('display', 'none');
      }
    }
  }

  function cityOf(target: Element): { c: AqCity; el: Element } | null {
    const el = target.closest('.aqp');
    if (!el || !data) return null;
    const b = pills[Number(el.getAttribute('data-aqp'))];
    return b ? { c: b.c, el } : null;
  }

  function stationOf(target: Element): { s: AqStation; el: Element } | null {
    const el = target.closest('.aq');
    if (!el || !data) return null;
    const d = dots[Number(el.getAttribute('data-aq'))];
    return d ? { s: d.s, el } : null;
  }

  return {
    ensure,
    sync,
    place,
    placeCities,
    /** Hover text for a station dot, or '' if the pointer is not on one. */
    tip(target: Element): string {
      const city = cityOf(target);
      if (city) return cityTipHtml(city.c, lang);
      const hit = stationOf(target);
      return hit ? tipHtml(hit.s, lang) : '';
    },
    /** The tap card for a station dot, or null. */
    card(target: Element): { html: string; el: Element } | null {
      const city = cityOf(target);
      if (city && data) return { html: cityCardHtml(city.c, data, lang), el: city.el };
      const hit = stationOf(target);
      return hit && data ? { html: cardHtml(hit.s, data, lang), el: hit.el } : null;
    },
  };
}

// ---- Air quality outside the map: status bar line and state pages ----

let airFile: Promise<AirQualityData> | null = null;

/** The air quality file, fetched once and shared (map, status bar, state pages). */
export function loadAir(): Promise<AirQualityData> {
  airFile ??= fetch('./data/air-quality.json').then((r) => {
    if (!r.ok) throw new Error(`air-quality.json: ${r.status}`);
    return r.json() as Promise<AirQualityData>;
  });
  airFile.catch(() => (airFile = null)); // allow a retry next time
  return airFile;
}

/** Fresh real readings only: nothing SAMPLE or old is ever counted as "now". */
function freshStations(d: AirQualityData, now = Date.now()): AqStation[] {
  return d.sample ? [] : d.stations.filter((s) => !isOld(s, now));
}

/**
 * Status bar: one line when fresh real readings show Severe or Very Poor stations,
 * e.g. "Air: 6 stations Severe · See on map →". Empty string when there is nothing to say.
 */
export function aqStatusHtml(d: AirQualityData, lang: Lang): string {
  const fresh = freshStations(d);
  const severe = fresh.filter((s) => s.category === 'severe').length;
  const veryPoor = fresh.filter((s) => s.category === 'veryPoor').length;
  if (!severe && !veryPoor) return '';
  const [n, cat] = severe ? [severe, 'severe' as const] : [veryPoor, 'veryPoor' as const];
  return `<button type="button" class="stat__btn" data-action="show-air">
      <span class="aq-mini aq--${cat}" aria-hidden="true">AQI</span>
      ${esc(t('aqStatusAir', lang))} <b>${n}</b> ${esc(t(n === 1 ? 'aqStation1' : 'aqStations', lang))} ${esc(catName(cat, lang))}
      <span class="stat__go">${esc(t('statusSeeMap', lang))} →</span>
    </button>`;
}

/** State page panel body: this state's stations, worst first (5, then "Show all"). Empty if none. */
export function aqStatePanelHtml(d: AirQualityData, code: string, lang: Lang): string {
  const mine = d.stations.filter((s) => s.stateCode === code).sort((a, b) => b.aqi - a.aqi);
  if (!mine.length) return '';
  const now = Date.now();
  const rows = mine
    .map((s, i) => {
      const tr = aqTrend(s);
      const arrow = !tr ? '' : tr.diff > 0 ? ' ↑' : tr.diff < 0 ? ' ↓' : '';
      return `<li class="${isOld(s, now) ? 'aq-old' : ''}"${i >= 5 ? ' data-aq-more hidden' : ''}><span class="aq-mini aq--${s.category}">${s.aqi}</span>
        <span>${esc(s.station)}<small> · ${esc(catName(s.category, lang))}${arrow}</small></span></li>`;
    })
    .join('');
  const newest = mine.map((s) => s.readingAt).sort().pop()!;
  const allOld = mine.every((s) => isOld(s, now));
  return `
    <header class="panel__head"><h2 id="sd-aq">${esc(t('aqLayerName', lang))}</h2>
      <span class="wpanel__count">${mine.length} ${esc(t(mine.length === 1 ? 'aqStation1' : 'aqStations', lang))}</span></header>
    <div class="panel__body">
      ${d.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}
      <ul class="aq-list">${rows}</ul>
      ${mine.length > 5 ? `<button type="button" class="aq-all" data-action="aq-all">${esc(t('aqShowAll', lang))} (${mine.length})</button>` : ''}
      <p class="sdash__note">${esc(t('aqReadingAt', lang))}: ${esc(formatTime(newest, lang))}${allOld ? ` · ${esc(t('aqOld', lang))}` : ''}</p>
      <p class="sdash__src">${esc(aqCredit(d))}, <a href="${esc(safeUrl(d.source.url))}" target="_blank" rel="noopener noreferrer">data.gov.in ↗</a>. ${esc(d.source.licence)}: <a href="${esc(safeUrl(d.source.licenceUrl))}" target="_blank" rel="noopener noreferrer">GODL ↗</a></p>
      <button type="button" class="wpanel__map" data-action="show-air">${esc(t('statusSeeMap', lang))} →</button>
    </div>`;
}

/** Fills the air panel on a state page (`[data-sd-air]`). Safe to call after every render. */
export function fillAirStateDash(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-air]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadAir()
    .then((d) => {
      if (!panel.isConnected) return;
      const html = aqStatePanelHtml(d, code, lang);
      if (!html) return;
      panel.innerHTML = html;
      panel.hidden = false;
      panel.querySelector('[data-action="aq-all"]')?.addEventListener('click', (e) => {
        panel.querySelectorAll<HTMLElement>('[data-aq-more]').forEach((li) => (li.hidden = false));
        (e.currentTarget as HTMLElement).remove();
      });
    })
    .catch(() => {
      /* no air file: the panel stays hidden */
    });
}

/** Fills the status bar's air line (`[data-stat="aq"]`). Shown only for fresh real Very Poor / Severe stations. */
export function fillAirStatus(root: HTMLElement, lang: Lang): void {
  const el = root.querySelector<HTMLElement>('[data-stat="aq"]');
  if (!el) return;
  loadAir()
    .then((d) => {
      if (!el.isConnected) return;
      const html = aqStatusHtml(d, lang);
      if (!html) return;
      el.innerHTML = html;
      el.hidden = false;
    })
    .catch(() => {
      /* no air file: no air line */
    });
}

// ---- Home page: "Worst air today" panel ----

export function airWorstShell(lang: Lang): string {
  return `
    <section class="panel aqpanel" aria-labelledby="aqw-title" data-aq-worst hidden>
      <header class="panel__head">
        <h2 id="aqw-title">${esc(t('aqWorstTitle', lang))}</h2>
        <span class="wpanel__count"></span>
      </header>
      <div class="aqpanel__body"></div>
    </section>`;
}

/** Fills the panel: the 5 cities with the highest average AQI, fresh real readings only; else hidden. */
export function fillAirWorst(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-aq-worst]');
  if (!panel) return;
  loadAir()
    .then((d) => {
      if (!panel.isConnected || d.sample) return;
      const now = Date.now();
      const cities = aqCities({ ...d, stations: freshStations(d, now) }, now)
        .sort((a, b) => b.avg - a.avg)
        .slice(0, 5);
      if (!cities.length) return;
      const rows = cities
        .map((c) => {
          const st = c.stateCode ? getState(c.stateCode) : undefined;
          return `<li><button type="button" class="aqrow" data-action="show-air-city" data-city="${esc(cityKey(c))}">
              <span class="aq-mini aq--${c.category}">${c.avg}</span>
              <span class="aqrow__main"><b>${esc(c.city)}</b>${st ? `<small> · ${esc(pick(st.name, lang))}</small>` : ''}</span>
              <span class="aqrow__cat">${esc(catName(c.category, lang))}</span>
            </button></li>`;
        })
        .join('');
      const newest = d.stations.map((s) => s.readingAt).sort().pop()!;
      panel.querySelector('.wpanel__count')!.textContent = formatTime(newest, lang);
      panel.querySelector('.aqpanel__body')!.innerHTML = `
        <ul class="wpanel__list aqpanel__list">${rows}</ul>
        <div class="wpanel__foot">
          <p class="wpanel__src">${esc(t('aqWorstNote', lang))} <a href="${esc(safeUrl(d.source.url))}" target="_blank" rel="noopener noreferrer">CPCB · data.gov.in ↗</a></p>
          <button type="button" class="wpanel__map" data-action="show-air">${esc(t('statusSeeMap', lang))} →</button>
        </div>`;
      panel.hidden = false;
    })
    .catch(() => {
      /* no air file: no panel */
    });
}
