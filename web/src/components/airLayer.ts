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
        <p class="livemap__aqhint">${esc(t('aqHint', lang))}</p>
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
  return `<strong>${esc(s.station)} · AQI ${s.aqi}</strong><span>${esc(catName(s.category, lang))} · ${esc(pol(s.mainPollutant))}</span>`;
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
    ${isOld(s) ? `<p class="pop__warn">${esc(t('aqOld', lang))}</p>` : ''}
    <p class="pop__note">${esc(t('aqMethod', lang))} ${esc(t('aqLiveNote', lang))}</p>
    <div class="pop__meta">
      <a href="${esc(safeUrl(d.source.url))}" target="_blank" rel="noopener noreferrer">CPCB · data.gov.in ↗</a>
      <a href="${esc(safeUrl(d.source.licenceUrl))}" target="_blank" rel="noopener noreferrer">GODL ↗</a>
    </div>`;
}

/** Rectangles already taken on screen (liveMap's label grid). */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}

export function createAirLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the dots are drawn, so the map places them. */
  redraw: () => void;
}) {
  const { section, svgEl, project, lang } = o;
  let data: AirQualityData | null = null;
  let requested = false;
  /** Worst reading first, so it wins the room where stations crowd together. */
  let dots: { s: AqStation; el: SVGGElement; x: number; y: number }[] = [];

  /** Fetch the data the first time the layer is switched on. */
  function ensure() {
    if (!layerOn.air || requested) return;
    requested = true;
    fetch('./data/air-quality.json')
      .then((r) => {
        if (!r.ok) throw new Error(`air-quality.json: ${r.status}`);
        return r.json() as Promise<AirQualityData>;
      })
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
        const els = g.querySelectorAll<SVGGElement>('.aq');
        dots = list.map((s, i) => {
          const [x, y] = project(s.lon, s.lat);
          return { s, el: els[i], x, y };
        });
        section.querySelector('.livemap__aqsrc')!.innerHTML = sourceLine(d, lang);
        o.redraw();
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__aqsrc')!.textContent = t('aqLoadError', lang);
      });
  }

  /** Show or hide the legend with the layer switch. */
  function sync() {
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
  }) {
    for (const d of dots) {
      let show = !!layerOn.air;
      if (show) {
        const [sx, sy] = p.toScreen(d.x, d.y);
        const box: [number, number, number, number] = [sx - R - 1, sy - R - 1, sx + R + 1, sy + R + 1];
        show = box[2] > 0 && box[0] < p.viewW && box[3] > 0 && box[1] < p.viewH && !p.own.hits(...box) && !p.taken.hits(...box);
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
    /** Hover text for a station dot, or '' if the pointer is not on one. */
    tip(target: Element): string {
      const hit = stationOf(target);
      return hit ? tipHtml(hit.s, lang) : '';
    },
    /** The tap card for a station dot, or null. */
    card(target: Element): { html: string; el: Element } | null {
      const hit = stationOf(target);
      return hit && data ? { html: cardHtml(hit.s, data, lang), el: hit.el } : null;
    },
  };
}
