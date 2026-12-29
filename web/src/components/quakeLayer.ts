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
  /** INCOIS tsunami bulletins (older files: missing). */
  tsunami?: TsunamiData | null;
}

/** One INCOIS bulletin, copied word for word (times turned from IST into ISO). */
export interface TsunamiBulletin {
  eventId: string;
  region: string | null;
  mag: number | null;
  depthKm: number | null;
  lat: number;
  lon: number;
  time: string;
  number: number | null;
  /** "I" = information bulletin; any other type is treated as an alert. */
  type: string | null;
  title: string | null;
  issued: string | null;
  evaluation: string | null;
  advice: string | null;
  updates: string | null;
  url: string;
}

export interface TsunamiData {
  readAt: string;
  source: { name: string; home: string; feed: string; terms: string };
  credit: string;
  listGeneratedAt: string | null;
  eventsIn90Days: number;
  bulletins: TsunamiBulletin[];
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

export type QuakeAge = 'hour' | 'day' | 'week' | 'older';
const HOUR = 3600_000;

export function quakeAge(q: Quake, now = Date.now()): QuakeAge {
  const ms = now - new Date(q.time).getTime();
  return ms < HOUR ? 'hour' : ms < 24 * HOUR ? 'day' : ms < 7 * 24 * HOUR ? 'week' : 'older';
}

/** The periods a visitor can pick in the map key, in days. 7 is the default. */
export const QUAKE_PERIODS = [1, 3, 7, 15, 30] as const;
let period = 7;
/** The period picked in the map key (kept while the page is open). */
export function quakePeriod(): number {
  return period;
}
export function setQuakePeriod(days: number): void {
  if ((QUAKE_PERIODS as readonly number[]).includes(days)) period = days;
}

/**
 * Quakes inside the chosen period and the file's own window (the site may be opened
 * long after the job ran; older files hold only 7 days).
 */
export function currentQuakes(d: QuakesData, now = Date.now(), days = period): Quake[] {
  const since = now - Math.min(days, d.days) * 24 * HOUR;
  return d.quakes.filter((q) => new Date(q.time).getTime() >= since);
}

/** Circle radius in screen pixels: M3 ≈ 3, M5 ≈ 8, M7 ≈ 13. */
export function quakeR(mag: number): number {
  return Math.max(2.5, 2 + 2.4 * (mag - 2.5));
}

const AGE_KEY: Record<QuakeAge, StringKey> = { hour: 'eqAgeHour', day: 'eqAgeDay', week: 'eqAgeWeek', older: 'eqAgeOlder' };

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
  void lang; // English only (rule 12)
  if (mins < 60) return `${mins} min ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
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

/**
 * A bulletin that is not a plain "no threat for India" information bulletin.
 * We never judge the threat ourselves: anything else is shown, in INCOIS's own words.
 */
export function isTsunamiAlert(b: TsunamiBulletin): boolean {
  return b.type !== 'I' || !/threat does not exist for india/i.test(b.evaluation ?? '');
}

/**
 * Alert bulletins for the status bar, newest first. Only bulletins under 24 hours old by
 * INCOIS's own issue time, and only when the tsunami part itself is fresh (read within
 * 3 hours), so an old threat is never shown as current. Never SAMPLE data.
 */
export function tsunamiAlerts(d: QuakesData, now = Date.now()): TsunamiBulletin[] {
  const ts = d.tsunami;
  if (d.sample || !ts || now - new Date(ts.readAt).getTime() > 3 * HOUR) return [];
  return ts.bulletins
    .filter((b) => b.issued && isTsunamiAlert(b) && now - new Date(b.issued).getTime() < 24 * HOUR)
    .sort((a, b) => b.issued!.localeCompare(a.issued!));
}

/**
 * Status-bar line for an alert bulletin: INCOIS's own title and evaluation, word for word,
 * its issue time in IST, a link to INCOIS's page and the credit. Our only words are the label.
 */
export function tsunamiStatus(b: TsunamiBulletin, ts: TsunamiData, lang: Lang): string {
  const link = `<a href="${esc(safeUrl(ts.source.home))}" target="_blank" rel="noopener noreferrer">${esc(t('eqTsuPage', lang))} ↗</a>`;
  return `<details class="stat__tsu">
      <summary><span class="stat__eq" aria-hidden="true">⚠</span><b>${esc(t('eqTsuStatus', lang))}</b> · <span lang="en">${esc(b.title ?? '')}${b.region ? ` · ${esc(b.region)}` : ''}</span> · ${esc(t('eqTsuIssued', lang))} ${esc(formatTime(b.issued!, lang))}</summary>
      <p lang="en">${esc(b.evaluation ?? '')}</p>
      ${b.advice ? `<p lang="en">${esc(b.advice)}</p>` : ''}
      <p>${link} · ${esc(t('eqTsuCredit', lang))}</p>
    </details>`;
}

/** The INCOIS line in the earthquake key: the newest bulletin's verdict, word for word. */
function tsunamiLine(ts: TsunamiData | null | undefined, lang: Lang): string {
  if (!ts) return '';
  const link = (url: string, label: string) => `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
  const b = ts.bulletins[0];
  const head = `<b>${esc(t('eqTsuHead', lang))}</b>`;
  if (!b) return `<p class="livemap__wxhint eq-tsu">${head} ${esc(t('eqTsuNone', lang))} · ${link(ts.source.home, 'INCOIS')}</p>`;
  const when = formatTime(b.issued ?? b.time, lang);
  return `<p class="livemap__wxhint eq-tsu${isTsunamiAlert(b) ? ' eq-tsu--alert' : ''}">${head} ${esc(t('eqTsuLatest', lang))} ${esc(when)}: <span lang="en">${esc(b.region ?? '')}${b.mag != null ? ` M${mag1(b.mag)}` : ''}</span> · “<span lang="en">${esc(b.evaluation ?? '')}</span>” · ${link(ts.source.home, t('eqTsuPage', lang))} · ${esc(ts.credit)}</p>`;
}

/** Period buttons in the key: 1, 3, 7, 15, 30 days. Periods longer than the file holds are disabled. */
function periodButtons(lang: Lang, maxDays: number): string {
  const label = (n: number) => (n === 1 ? t('eqPeriodDay', lang) : t('eqPeriodDays', lang).replace('{n}', String(n)));
  return `<div class="livemap__eqper" role="group" aria-label="${esc(t('eqPeriodLabel', lang))}">
    <span class="livemap__wxrange">${esc(t('eqPeriodLabel', lang))}</span>
    ${QUAKE_PERIODS.map((n) => `<button type="button" class="livemap__eqbtn" data-eq-days="${n}" aria-pressed="${n === period}"${n > maxDays ? ' disabled' : ''}>${esc(label(n))}</button>`).join('')}
  </div>`;
}

/** Key under the map while the layer is on. */
export function quakesLegend(lang: Lang, minMag = { india: 3, around: 4.5 }, maxDays = 7, tsunami?: TsunamiData | null): string {
  const size = (m: number) => {
    const r = quakeR(m);
    const box = Math.ceil(r + 2);
    return `<li><svg viewBox="${-box} ${-box} ${box * 2} ${box * 2}" style="width:${box * 2}px;height:${box * 2}px" aria-hidden="true"><circle class="lg-eq lg-eq--day" r="${r.toFixed(1)}"/><circle class="eq__dot" r="1.3"/></svg>${esc(t('eqMagShort', lang))} ${m}</li>`;
  };
  const age = (a: QuakeAge) => `<li><svg viewBox="-9 -9 18 18" style="width:16px;height:16px" aria-hidden="true"><circle class="lg-eq lg-eq--${a}" r="6"/><circle class="eq__dot" r="1.3"/></svg>${esc(t(AGE_KEY[a], lang))}</li>`;
  const days = Math.min(period, maxDays);
  const span = days === 1 ? t('eqAgeDay', lang) : t('eqLastDays', lang).replace('{n}', String(days));
  const hint = `${span}: ${t('eqHint', lang).replace('{india}', String(minMag.india)).replace('{around}', String(minMag.around))}`;
  return `<span class="livemap__wxhead">${esc(t('eqLegend', lang))}</span>
    ${periodButtons(lang, maxDays)}
    <ul>${age('hour')}${age('day')}${days > 1 ? age('week') : ''}${days > 7 ? age('older') : ''}</ul>
    <ul>${size(3)}${size(5)}${size(7)}</ul>
    <p class="livemap__wxhint">${esc(hint)}</p>
    ${tsunamiLine(tsunami, lang)}`;
}

export function quakesSourceLine(data: QuakesData, shown: number, lang: Lang): string {
  const link = (url: string, text: string) => `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`;
  const old = Date.now() - new Date(data.generatedAt).getTime() > 3 * HOUR && !data.sample;
  const count = shown ? `${shown} ${t(shown === 1 ? 'eqCountOne' : 'eqCount', lang)}` : t('eqNone', lang);
  return `${data.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(t('eqLayer', lang))}: ${esc(count)} · ${link(data.source.home, credit(data, lang))} · ${esc(t('updated', lang))} ${esc(formatTime(data.generatedAt, lang))}${old ? ` · <b class="eq-old">${esc(t('eqOld', lang))}</b>` : ''} · ${link(NCS_URL, t('eqNcsList', lang))}`;
}

/**
 * Earthquakes panel on a state page: quakes inside this state in the last 30 days
 * (or as many days as the file holds), newest first. Stays hidden when there were none.
 * stateDash.ts gives the empty <section data-sd-eq>; main.ts calls this after each render.
 */
export function fillQuakeStateDash(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-eq]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadQuakes()
    .then((d) => {
      if (!panel.isConnected) return;
      const days = Math.min(30, d.days);
      const list = currentQuakes(d, Date.now(), days).filter((q) => q.state === code);
      if (!list.length) return; // nothing to show: the panel stays hidden
      const title = days === 30 ? t('eqSdTitle', lang) : `${t('eqLayer', lang)}, ${t('eqLastDays', lang).replace('{n}', String(days)).toLowerCase()}`;
      const row = (q: Quake) => `<li class="eq-sd__row">
          <svg viewBox="-10 -10 20 20" aria-hidden="true"><circle class="lg-eq lg-eq--${quakeAge(q)}" r="${Math.min(9, quakeR(q.mag)).toFixed(1)}"/><circle class="eq__dot" r="1.3"/></svg>
          <b>${esc(t('eqMagShort', lang))} ${mag1(q.mag)}</b>
          <span class="eq-sd__place" lang="en">${esc(q.place ?? '')}</span>
          <span class="eq-sd__when">${esc(formatTime(q.time, lang))} · ${esc(ago(q.time, lang))}${q.felt ? ` · ${esc(t('eqFelt', lang).toLowerCase())}: ${q.felt}` : ''}</span>
          ${q.url ? `<a href="${esc(safeUrl(q.url))}" target="_blank" rel="noopener noreferrer" aria-label="${esc(t('eqUsgsPage', lang))}">USGS ↗</a>` : ''}
        </li>`;
      panel.innerHTML = `
        <header class="panel__head"><h2 id="sd-eq">${esc(title)}</h2>
          <span class="wpanel__count">${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${list.length}</span></header>
        <div class="panel__body eq-sd">
          <ul class="eq-sd__list">${list.map(row).join('')}</ul>
          <p class="sdash__note">${esc(t('eqSdNote', lang).replace('{india}', String(d.minMag.india)))}</p>
          <p class="sdash__src">${esc(credit(d, lang))} · ${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))} · <a href="${esc(safeUrl(NCS_URL))}" target="_blank" rel="noopener noreferrer">${esc(t('eqNcsList', lang))} ↗</a></p>
          <button type="button" class="wpanel__map" data-action="show-quakes" data-eq-period="${days}">${esc(t('eqSdMore', lang))} →</button>
        </div>`;
      // Open the map on the same period as the panel (main.ts then switches the layer on).
      panel.querySelector('[data-eq-period]')!.addEventListener('click', () => setQuakePeriod(days));
      panel.hidden = false;
    })
    .catch((err) => console.error(err));
}
