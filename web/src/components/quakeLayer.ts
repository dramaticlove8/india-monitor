import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatTime, safeUrl } from '../lib/html';
import { pick, t, type StringKey } from '../lib/i18n';

// The Earthquakes map layer: recent quakes in and around India from
// public/data/earthquakes.json (made by pipeline/earthquakes.mjs from the USGS
// feed; USGS data is public domain). The file is fetched only when the visitor
// first switches the layer on. Circles are sized by magnitude and shaded by age.
// liveMap.ts places the circles and opens the card; this file only builds the pieces.

export interface Quake {
  id: string;
  mag: number;
  magType: string | null;
  depthKm: number | null;
  /** Exactly as USGS gives it, e.g. "47 km NNE of Chamba, India". */
  place: string | null;
  time: string;
  updated: string | null;
  lat: number;
  lon: number;
  /** Inside India's official outline (our own map), not from the place text. */
  inIndia: boolean;
  /** State code from our own map, or null outside India. */
  state: string | null;
  status: string | null;
  tsunami: boolean;
  /** Number of "Did You Feel It?" reports sent to USGS (older files: missing). */
  felt?: number | null;
  /** Shaking reported by those people (Community Decimal Intensity, MMI scale). */
  cdi?: number | null;
  /** Shaking estimated by USGS ShakeMap (MMI scale). */
  mmi?: number | null;
  /** Official USGS event page. */
  url: string | null;
  net: string | null;
}

export interface QuakesData {
  generatedAt: string;
  sample: boolean;
  source: { name: string; home: string; feed: string; terms: string };
  credit: string;
  feedGeneratedAt: string | null;
  box: [number, number, number, number];
  minMag: { india: number; around: number };
  days: number;
  quakes: Quake[];
}

/** India's own earthquake list (National Center for Seismology). Linked only: its terms don't allow copying. */
export const NCS_URL = 'https://riseq.seismo.gov.in/riseq/earthquake';

let quakesFile: Promise<QuakesData> | null = null;
export function loadQuakes(): Promise<QuakesData> {
  quakesFile ??= fetch('./data/earthquakes.json').then((r) => {
    if (!r.ok) throw new Error(`earthquakes.json: ${r.status}`);
    return r.json() as Promise<QuakesData>;
  });
  quakesFile.catch(() => (quakesFile = null)); // allow a retry next time
  return quakesFile;
}

export type QuakeAge = 'hour' | 'day' | 'week';
const HOUR = 3600_000;

export function quakeAge(q: Quake, now = Date.now()): QuakeAge {
  const ms = now - new Date(q.time).getTime();
  return ms < HOUR ? 'hour' : ms < 24 * HOUR ? 'day' : 'week';
}

/** Quakes still inside the file's window (the site may be opened long after the job ran). */
export function currentQuakes(d: QuakesData, now = Date.now()): Quake[] {
  const since = now - d.days * 24 * HOUR;
  return d.quakes.filter((q) => new Date(q.time).getTime() >= since);
}

/** Circle radius in screen pixels: M3 ≈ 3, M5 ≈ 8, M7 ≈ 13. */
export function quakeR(mag: number): number {
  return Math.max(2.5, 2 + 2.4 * (mag - 2.5));
}

const AGE_KEY: Record<QuakeAge, StringKey> = { hour: 'eqAgeHour', day: 'eqAgeDay', week: 'eqAgeWeek' };

const mag1 = (m: number) => m.toFixed(1);

/** USGS's own words for each level of the Modified Mercalli Intensity scale. */
const MMI_WORDS = ['', 'Not felt', 'Weak', 'Weak', 'Light', 'Moderate', 'Strong', 'Very strong', 'Severe', 'Violent', 'Extreme'];
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
/** "IV · Light" from a decimal intensity (rounded to the nearest level; X and above = X). */
function shakingText(v: number): string {
  const n = Math.min(10, Math.max(1, Math.round(v)));
  return `${ROMAN[n]} · ${MMI_WORDS[n]}`;
}

/** "Earthquake data: U.S. Geological Survey (public domain)", in the page's language. */
const credit = (d: QuakesData, lang: Lang) => t('eqCredit', lang).replace('{source}', d.source.name);

function placeLine(q: Quake, lang: Lang): string {
  const st = q.state ? getState(q.state) : null;
  return st ? pick(st.name, lang) : t('eqOutsideIndia', lang);
}

/** Quakes for the status bar: M5+ inside India in the last 24 hours, strongest first. Never SAMPLE data. */
export function bigQuakes(d: QuakesData, now = Date.now()): Quake[] {
  if (d.sample) return [];
  return d.quakes
    .filter((q) => q.inIndia && q.mag >= 5 && now - new Date(q.time).getTime() < 24 * HOUR)
    .sort((a, b) => b.mag - a.mag);
}

/** Status-bar text: "M5.0 earthquake · Himachal Pradesh · 3 h ago (+1 more)". */
export function quakeStatus(list: Quake[], lang: Lang): string {
  const q = list[0];
  const more = list.length > 1 ? ` ${t('eqStatusMore', lang).replace('{n}', String(list.length - 1))}` : '';
  return `<b>${esc(t('eqStatusLine', lang).replace('{mag}', mag1(q.mag)))}</b> · ${esc(placeLine(q, lang))} · ${esc(ago(q.time, lang))}${esc(more)}`;
}

/** "25 min ago" / "3 h ago" / "2 days ago". */
function ago(iso: string, lang: Lang, now = Date.now()): string {
  const mins = Math.max(1, Math.round((now - new Date(iso).getTime()) / 60000));
  if (mins < 60) return lang === 'hi' ? `${mins} मिनट पहले` : `${mins} min ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return lang === 'hi' ? `${h} घंटे पहले` : `${h} h ago`;
  const d = Math.floor(h / 24);
  return lang === 'hi' ? `${d} दिन पहले` : `${d} day${d === 1 ? '' : 's'} ago`;
}

/** One quake circle. data-eq = index in the list given to liveMap. */
export function quakeSvg(q: Quake, i: number, lang: Lang, now = Date.now()): string {
  const r = quakeR(q.mag).toFixed(1);
  const age = quakeAge(q, now);
  return `<g class="eq eq--${age}" data-eq="${i}" tabindex="0" role="button"
      aria-label="${esc(t('eqName', lang))} ${esc(t('eqMagShort', lang))} ${mag1(q.mag)}, ${esc(placeLine(q, lang))}, ${esc(ago(q.time, lang, now))}">
      ${age === 'hour' ? `<circle class="eq__pulse" r="${r}"/>` : ''}
      <circle class="eq__c" r="${r}"/>
      <circle class="eq__dot" r="1.3"/>
    </g>`;
}

export function quakeTip(q: Quake, lang: Lang): string {
  return `<strong>${esc(t('eqMagShort', lang))} ${mag1(q.mag)} · ${esc(placeLine(q, lang))}</strong><span>${esc(ago(q.time, lang))}${q.place ? ` · ${esc(q.place)}` : ''}</span>`;
}

/** The card that opens when a quake is tapped. */
export function quakePop(q: Quake, data: QuakesData, lang: Lang): string {
  const link = (url: string, text: string) => `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`;
  const row = (key: StringKey, value: string, attrs = '') => `<li><span>${esc(t(key, lang))}</span><b${attrs}>${esc(value)}</b></li>`;
  const status = q.status === 'reviewed' ? t('eqReviewed', lang) : q.status === 'automatic' ? t('eqAutomatic', lang) : q.status;
  return `
    <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
    <div class="pop__chips">${data.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}<span>${esc(t('eqName', lang))}</span><span>${esc(t(AGE_KEY[quakeAge(q)], lang))}</span></div>
    <h3 class="pop__eqhead"><svg viewBox="-10 -10 20 20" aria-hidden="true"><circle class="lg-eq lg-eq--${quakeAge(q)}" r="7"/><circle class="eq__dot" r="1.3"/></svg>${esc(t('eqMagnitude', lang))} ${mag1(q.mag)}${q.magType ? ` <small>(${esc(q.magType)})</small>` : ''}</h3>
    <ul class="pop__ptrows">
      ${row(q.inIndia ? 'eqState' : 'eqWhere', placeLine(q, lang))}
      ${q.place ? row('eqPlaceUsgs', q.place, ' lang="en"') : ''}
      ${row('eqTime', `${formatTime(q.time, lang)} (${ago(q.time, lang)})`)}
      ${q.depthKm != null ? row('eqDepth', `${Math.round(q.depthKm)} ${t('eqKm', lang)}`) : ''}
      ${status ? row('eqStatus', status) : ''}
      ${q.felt ? row('eqFelt', `${q.felt} ${t(q.felt === 1 ? 'eqPerson' : 'eqPeople', lang)}`) : ''}
      ${q.mmi != null ? row('eqShakeEst', shakingText(q.mmi)) : q.cdi != null && q.felt ? row('eqShakeFelt', shakingText(q.cdi)) : ''}
    </ul>
    ${q.felt || q.mmi != null ? `<p class="pop__note">${esc(t('eqFeltNote', lang))}</p>` : ''}
    <div class="pop__meta">
      ${q.url ? link(q.url, t('eqUsgsPage', lang)) : ''}
      ${q.inIndia ? link(NCS_URL, t('eqNcsList', lang)) : ''}
    </div>
    <p class="pop__note">${esc(credit(data, lang))}</p>`;
}

/** Key under the map while the layer is on. */
export function quakesLegend(lang: Lang, minMag = { india: 3, around: 4.5 }): string {
  const size = (m: number) => {
    const r = quakeR(m);
    const box = Math.ceil(r + 2);
    return `<li><svg viewBox="${-box} ${-box} ${box * 2} ${box * 2}" style="width:${box * 2}px;height:${box * 2}px" aria-hidden="true"><circle class="lg-eq lg-eq--day" r="${r.toFixed(1)}"/><circle class="eq__dot" r="1.3"/></svg>${esc(t('eqMagShort', lang))} ${m}</li>`;
  };
  const age = (a: QuakeAge) => `<li><svg viewBox="-9 -9 18 18" style="width:16px;height:16px" aria-hidden="true"><circle class="lg-eq lg-eq--${a}" r="6"/><circle class="eq__dot" r="1.3"/></svg>${esc(t(AGE_KEY[a], lang))}</li>`;
  const hint = t('eqHint', lang).replace('{india}', String(minMag.india)).replace('{around}', String(minMag.around));
  return `<span class="livemap__wxhead">${esc(t('eqLegend', lang))}</span>
    <ul>${age('hour')}${age('day')}${age('week')}</ul>
    <ul>${size(3)}${size(5)}${size(7)}</ul>
    <p class="livemap__wxhint">${esc(hint)}</p>`;
}

export function quakesSourceLine(data: QuakesData, shown: number, lang: Lang): string {
  const link = (url: string, text: string) => `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`;
  const old = Date.now() - new Date(data.generatedAt).getTime() > 3 * HOUR && !data.sample;
  const count = shown ? `${shown} ${t(shown === 1 ? 'eqCountOne' : 'eqCount', lang)}` : t('eqNone', lang);
  return `${data.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(t('eqLayer', lang))}: ${esc(count)} · ${link(data.source.home, credit(data, lang))} · ${esc(t('updated', lang))} ${esc(formatTime(data.generatedAt, lang))}${old ? ` · <b class="eq-old">${esc(t('eqOld', lang))}</b>` : ''} · ${link(NCS_URL, t('eqNcsList', lang))}`;
}
