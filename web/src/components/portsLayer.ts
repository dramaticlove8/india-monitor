import type { IssuedText, Lang, Story, WeatherData, WeatherWarning } from '../data/types';
import { getState } from '../data/states';
import { esc, formatTime, safeUrl } from '../lib/html';
import { pick, t, type StringKey } from '../lib/i18n';
import { activeWarnings, issued, loadWeather } from './weatherLayer';

// The Ports map layer: India's seaports as fixed points (not live ships),
// from public/data/ports.json (made by web/scripts/prepare-ports.mjs from
// OpenStreetMap, with the Ministry of Ports' official names for the 12 major ports).
// The file is fetched only when the visitor first switches the layer on.
// liveMap.ts places the markers and names (never over other labels) and opens
// the card; this file only builds the pieces.

/** light = lighthouse (OpenStreetMap; kept in ports.json "lights" and added to the list on load). */
export type PortKind = 'major' | 'minor' | 'other' | 'light';

export interface Port {
  id: string;
  en: string;
  hi?: string;
  /** Where the official Hindi name was published (PIB release). */
  hiSrc?: string;
  kind: PortKind;
  /** State code, e.g. "TN". */
  st: string;
  /** District on our map (official warnings are matched to the port by it). */
  dt: string;
  /** Other names news reports use for this port (our own list in prepare-ports.mjs). */
  news?: string[];
  lat: number;
  lon: number;
  /** OSM object, e.g. "way/97246721". */
  osm: string;
  /** Major ports: the official authority name (Ministry of Ports, Shipping and Waterways). */
  authority?: string;
  /** Other ports: operator as tagged on OpenStreetMap. */
  operator?: string;
  /** The OSM name, when it differs from the official name. */
  osmName?: string;
  locode?: string;
  /** The marker sits at a named terminal inside the port. */
  via?: boolean;
  /** Lighthouses: range of the light in nautical miles, tower height, first lit (as tagged on OSM). */
  /** Major ports: cargo handled, million tonnes, one value per year in the "bps" source's years. */
  cargoMt?: number[];
  /** For a non-major port: how its cargo row is listed in the Ministry's state table, and who reported it. */
  cargoNm?: { listedAs: string; table: number; board: string };
  /** Containers handled per year (TEUs), Ministry of Ports Basic Port Statistics, years in the 'teu' source. */
  teu?: number[];
  rangeNm?: number;
  heightM?: number;
  since?: string;
}

export interface PortsData {
  licence: { name: string; url: string; note: string };
  sources: { id: string; name: string; url: string; credit: string; dataAsOf?: string; years?: string[] }[];
  ports: Port[];
  /** Lighthouses; loadPorts() appends them to `ports`, so the map treats them like any marker. */
  lights?: Port[];
}

/** Sea forecast near one port (port-sea.json, pipeline/port-sea.mjs). */
export interface PortSea {
  at: string;
  waveM: number;
  swellM: number | null;
  windWaveM: number | null;
  fromDeg: number | null;
  periodS: number | null;
  seaC: number | null;
  max24M: number | null;
  max24At: string | null;
  /** Hourly forecast from `from`: wave height and sea level incl. tides (tideM null when Open-Meteo has none). */
  series?: { from: string; stepH: number; waveM: (number | null)[]; tideM: (number | null)[] | null };
}
export interface PortSeaData {
  sample: boolean;
  generatedAt: string;
  source: { name: string; url: string; docs: string; licence: { name: string; url: string }; credit: string; models: string };
  ports: Record<string, PortSea>;
}
/** An official sea or coast alert from SACHET that covers some ports (port-alerts.json, pipeline/port-alerts.mjs). */
export interface PortAlert {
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
  ports: string[];
}
export interface PortAlertsData {
  sample: boolean;
  updatedAt: string;
  source: { name: string; url: string };
  alerts: PortAlert[];
}
/** Recent ship visits per port (port-visits.json, pipeline/port-visits.mjs, from Global Fishing Watch). */
export interface PortVisitsData {
  sample: boolean;
  complete: boolean;
  generatedAt: string;
  dataUntil: string | null;
  /** First and last day (India time, YYYY-MM-DD) of each port's perDay counts. */
  daysFrom?: string | null;
  daysTo?: string | null;
  source: { name: string; url: string; credit: string; licence: { name: string; url: string } };
  ports: Record<string, { visits7d: number; perDay?: number[]; latest: { ship: string | null; arrived: string; hours: number | null }[] }>;
}
/** What is happening around the ports: each file may be missing (then that part is just not shown). */
export interface PortExtras {
  weather: WeatherData | null;
  sea: PortSeaData | null;
  alerts: PortAlertsData | null;
  visits: PortVisitsData | null;
}

let portsFile: Promise<PortsData> | null = null;
export function loadPorts(): Promise<PortsData> {
  portsFile ??= fetch('./data/ports.json').then((r) => {
    if (!r.ok) throw new Error(`ports.json: ${r.status}`);
    return r.json() as Promise<PortsData>;
  }).then((d) => ({ ...d, ports: [...d.ports, ...(d.lights ?? [])] }));
  portsFile.catch(() => (portsFile = null)); // allow a retry next time
  return portsFile;
}

async function getOptional<T>(name: string): Promise<T | null> {
  try {
    const r = await fetch(`./data/${name}`);
    if (!r.ok) return null;
    const d = (await r.json()) as T & { sample?: boolean };
    return d.sample ? null : d; // SAMPLE data is never shown as real
  } catch {
    return null;
  }
}

/** Weather warnings, sea forecast and sea alerts: fetched when the layer is first switched on. */
export async function loadPortExtras(): Promise<PortExtras> {
  const [weather, sea, alerts, visits] = await Promise.all([
    loadWeather().then((w) => ((w.warningsSample ?? w.sample) ? null : w)).catch(() => null),
    getOptional<PortSeaData>('port-sea.json'),
    getOptional<PortAlertsData>('port-alerts.json'),
    // A test run that read only part of the data is never shown.
    getOptional<PortVisitsData>('port-visits.json').then((v) => (v?.complete && v.dataUntil ? v : null)),
  ]);
  return { weather, sea, alerts, visits };
}

type AnyAlert = WeatherWarning | PortAlert;

/** Active official alerts for a port: weather warnings for its district plus sea alerts that name it (each once). */
export function portAlerts(p: Port, x: PortExtras, now = Date.now()): AnyAlert[] {
  if (p.kind === 'light') return []; // alerts are shown for ports only
  const out = new Map<string, AnyAlert>();
  const dt = p.dt.toLowerCase();
  if (x.weather) {
    for (const w of activeWarnings(x.weather, now)) {
      if (w.districts.some(([st, name]) => st === p.st && name.toLowerCase() === dt)) out.set(w.id, w);
    }
  }
  for (const a of x.alerts?.alerts ?? []) {
    if (a.ports.includes(p.id) && Date.parse(a.expiresAt) > now) out.set(a.id, a);
  }
  return [...out.values()].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
}

/** Sea forecast older than this is marked old (the job runs every 3 hours). */
const SEA_OLD_H = 12;

/** WMO sea state (code table 3700) from significant wave height in metres. */
const SEA_STATES: [number, StringKey][] = [
  [0.1, 'seaCalm'], [0.5, 'seaSmooth'], [1.25, 'seaSlight'], [2.5, 'seaModerate'], [4, 'seaRough'],
  [6, 'seaVeryRough'], [9, 'seaHigh'], [14, 'seaVeryHigh'], [Infinity, 'seaPhenomenal'],
];
export function seaState(m: number): StringKey {
  return SEA_STATES.find(([max]) => m <= max)![1];
}
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const compass = (deg: number) => COMPASS[Math.round(deg / 45) % 8];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const newsRes = new Map<string, RegExp | null>();
/** One pattern per port from its names: whole words only, case ignored, works for Hindi too. */
function newsRe(p: Port): RegExp | null {
  if (newsRes.has(p.id)) return newsRes.get(p.id)!;
  const names = new Set(p.news ?? []);
  // A full port name ("Krishnapatnam Port") is safe to look for; a plain place name ("Kollam") is not.
  for (const n of [p.en, p.osmName, p.hi]) if (n && /\b(port|harbour)\b|बंदरगाह|पोर्ट/i.test(n)) names.add(n);
  const re = names.size
    ? new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(${[...names].map(escapeRe).join('|')})(?![\\p{L}\\p{M}\\p{N}])`, 'iu')
    : null;
  newsRes.set(p.id, re);
  return re;
}
/** Stories on the site that name this port (newest first, at most 3). */
export function portNews(p: Port, stories: Story[]): Story[] {
  const re = newsRe(p);
  if (!re) return [];
  return stories
    .filter((s) => re.test(`${s.headline.en} ${s.headline.hi} ${s.summary.en} ${s.summary.hi}`))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 3);
}

/** Zoom level at which each kind's marker, and then its name, appears. */
export const PORT_SHOW_AT: Record<PortKind, { mark: number; name: number }> = {
  major: { mark: 1, name: 1.6 },
  minor: { mark: 1.8, name: 3 },
  other: { mark: 3, name: 5 },
  light: { mark: 2.6, name: 6 },
};

/** Port groups the reader switched off in the map key (kept in this browser only). */
const OFF_KEY = 'portsOff';
export const portKindsOff: Set<PortKind> = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(OFF_KEY) ?? '[]');
    return new Set<PortKind>(Array.isArray(v) ? v.filter((k): k is PortKind => k in PORT_SHOW_AT) : []);
  } catch {
    return new Set<PortKind>();
  }
})();
export function togglePortKind(kind: PortKind): void {
  if (portKindsOff.has(kind)) portKindsOff.delete(kind);
  else portKindsOff.add(kind);
  try {
    localStorage.setItem(OFF_KEY, JSON.stringify([...portKindsOff]));
  } catch {
    /* private window: the choice lasts until the page is closed */
  }
}

/** Marker radius in screen pixels. */
export const PORT_R: Record<PortKind, number> = { major: 8, minor: 6, other: 3, light: 4 };

/** A major port with no room for its anchor (names and other markers win) shows as a dot this size. */
export const PORT_SMALL_R = 3;

const KIND_KEY: Record<PortKind, StringKey> = { major: 'portMajor', minor: 'portMinor', other: 'portOther', light: 'portLight' };

/** Our own anchor drawing, centred on 0,0 and about 10 units tall. */
const ANCHOR = 'M0-3.2V4.6M-2.6-1.4H2.6M-4.2 1.6Q-3.8 4.6 0 4.6Q3.8 4.6 4.2 1.6';

/** Our own lighthouse drawing: a small tower with a lit top. */
const TOWER = 'M-1.6 3.6L-1 -1.4H1L1.6 3.6Z';

function markShape(kind: PortKind): string {
  if (kind === 'light') return `<circle class="pt__ring" r="${PORT_R.light}"/><path class="pt__tower" d="${TOWER}"/><circle class="pt__lamp" cy="-2.6" r="1.2"/>`;
  if (kind === 'other') return `<circle class="pt__ring" r="${PORT_R.other}"/>`;
  const s = kind === 'major' ? 1 : 0.72;
  return `<circle class="pt__ring" r="${PORT_R[kind]}"/>
    <g transform="scale(${s})"><circle class="pt__eye" cy="-4.4" r="1.3"/><path class="pt__anchor" d="${ANCHOR}"/></g>`;
}

export function portName(p: Port, lang: Lang): string {
  return (lang === 'hi' && p.hi ? p.hi : p.en) || t(KIND_KEY[p.kind], lang); // unnamed lighthouses: "Lighthouse"
}

/** Invisible tap area around a map marker (screen pixels), so even the small harbour dots are easy to tap on a phone. */
const HIT_R = 12;

/** One marker with its (hidden until placed) name. data-pt = index in the ports list. */
export function portSvg(p: Port, i: number, lang: Lang): string {
  return `<g class="pt pt--${p.kind}" data-pt="${i}" data-id="${esc(p.id)}" display="none" tabindex="0" role="button"
      aria-label="${esc(portName(p, lang))}, ${esc(t(KIND_KEY[p.kind], lang))}">
      <circle class="pt__hit" r="${HIT_R}"/>
      ${markShape(p.kind)}
      <g class="pt__warn" transform="translate(${PORT_R[p.kind] - 1} ${-PORT_R[p.kind] + 1})"><circle r="4"/><path d="M0-2.2V0.6M0 1.9V2"/></g>
      <text class="pt__name" x="${PORT_R[p.kind] + 3}" dy="0.35em" display="none">${esc(portName(p, lang))}</text>
    </g>`;
}

export function portTip(p: Port, lang: Lang, alerts: AnyAlert[] = []): string {
  const st = getState(p.st);
  const warn = alerts.length ? `<span>⚠ ${alerts.map((a) => esc(issued(a.event, lang).text || issued(a.text, lang).text)).join(' · ')}</span>` : '';
  return `<strong>${esc(portName(p, lang))}</strong><span>${esc(t(KIND_KEY[p.kind], lang))}${st ? ` · ${esc(pick(st.name, lang))}` : ''}</span>${warn}`;
}

const link = (url: string, text: string) => `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`;

/** Card sections fold on phones (a long card is hard to scroll in a small window); on wider screens they start open. */
const narrow = () => typeof matchMedia === 'function' && matchMedia('(max-width: 699px)').matches;
function fold(head: string, teaser: string, body: string, open: boolean): string {
  return `
    <details class="pop__ptsec pop__ptfold"${open || !narrow() ? ' open' : ''}>
      <summary><h4>${head}</h4>${teaser ? `<span class="pop__ptteaser">${esc(teaser)}</span>` : ''}</summary>
      ${body}
    </details>`;
}

function alertsBlock(alerts: AnyAlert[], x: PortExtras, lang: Lang): string {
  if (!x.weather && !x.alerts) return ''; // neither file could be read: say nothing rather than "no alert"
  const items = alerts.map((a) => {
    const head = issued(a.text, lang);
    const instr = issued(a.instruction, lang);
    const otherLang = head.other ? t(lang === 'hi' ? 'wxEnglishOnly' : 'wxHindiOnly', lang) : '';
    return `
      <div class="wxw-item wxw-item--none">
        <strong>${esc(issued(a.event, lang).text || head.text)}</strong>
        ${a.severity ? `<span class="wxw-level">${esc(t('wxSeverity', lang))}: ${esc(a.severity)}</span>` : ''}
        <p>${esc(head.text)}</p>
        ${instr.text ? `<p class="wxw-instr">${esc(instr.text)}</p>` : ''}
        ${otherLang ? `<p class="wxw-note">${esc(otherLang)}</p>` : ''}
        ${a.areaDesc ? `<p class="wxw-meta">${esc(t('wxArea', lang))}: ${esc(a.areaDesc)}</p>` : ''}
        <p class="wxw-meta">${esc(t('alertIssuedBy', lang))}: ${esc(a.issuedBy)} · ${esc(t('alertUntil', lang))}: ${esc(formatTime(a.expiresAt, lang))}</p>
        ${link(a.url, t('wxOfficialLink', lang))}
      </div>`;
  }).join('');
  return `
    <section class="pop__ptsec">
      <h4>⚠ ${esc(t('portAlertsHead', lang))}</h4>
      ${alerts.length ? `<div class="wxw-list">${items}</div><p class="wxw-note">${esc(t('alertAsIssued', lang))}</p>` : `<p class="pop__note">${esc(t('portNoAlerts', lang))}</p>`}
      <p class="pop__note">${esc(t('portAlertsWhy', lang))}</p>
    </section>`;
}

/** Our own small line chart of one hourly series (no library). Returns '' when there is too little data. */
function lineChart(
  vals: (number | null)[], from: string, stepH: number, now: number, lang: Lang,
  cls: string, label: string, fmt: (v: number) => string, zero: boolean,
): string {
  const pts = vals.map((v, i) => [i, v] as const).filter((d): d is readonly [number, number] => d[1] !== null);
  if (pts.length < 6) return '';
  const W = 280, H = 64, L = 4, R = 4, T = 12, B = 14;
  const n = vals.length - 1;
  const ys = pts.map((d) => d[1]);
  let lo = zero ? 0 : Math.min(...ys);
  let hi = Math.max(...ys);
  if (hi - lo < 0.2) (hi += 0.1), (lo = zero ? 0 : lo - 0.1);
  const X = (i: number) => L + ((W - L - R) * i) / n;
  const Y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const path = pts.map(([i, v], k) => `${k ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
  const area = zero ? `<path class="ptc__area ptc__area--${cls}" d="${path}L${X(pts[pts.length - 1][0]).toFixed(1)} ${Y(lo)}L${X(pts[0][0]).toFixed(1)} ${Y(lo)}Z"/>` : '';
  const t0 = Date.parse(from);
  const hours = (now - t0) / 3600_000 / stepH;
  const nowLine = hours >= 0 && hours <= n ? `<line class="ptc__now" x1="${X(hours).toFixed(1)}" x2="${X(hours).toFixed(1)}" y1="${T - 2}" y2="${H - B}"/>` : '';
  // Day marks at local midnight (IST) with the weekday under them.
  const marks: string[] = [];
  const IST = 5.5 * 3600_000;
  const DAY = 86_400_000;
  const tEnd = t0 + n * stepH * 3600_000;
  // IST midnight is at :30 UTC, between two hourly points: place it at its exact position.
  for (let mid = Math.ceil((t0 + IST) / DAY) * DAY - IST; mid < tEnd; mid += DAY) {
    if (mid <= t0) continue;
    const x = X((mid - t0) / 3600_000 / stepH);
    if (x > W - 30) continue; // no room for the label
    const day = new Date(mid).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'short', day: 'numeric', timeZone: 'Asia/Kolkata' });
    marks.push(`<line class="ptc__day" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${T}" y2="${H - B}"/><text class="ptc__lbl" x="${(x + 2).toFixed(1)}" y="${H - 3}">${esc(day)}</text>`);
  }
  const iMax = pts.reduce((a, b) => (b[1] > a[1] ? b : a));
  const iMin = pts.reduce((a, b) => (b[1] < a[1] ? b : a));
  const tag = (d: readonly [number, number], above: boolean) =>
    `<circle class="ptc__dot ptc__dot--${cls}" cx="${X(d[0]).toFixed(1)}" cy="${Y(d[1]).toFixed(1)}" r="2"/>` +
    `<text class="ptc__val" x="${Math.min(Math.max(X(d[0]), 18), W - 18).toFixed(1)}" y="${(above ? Y(d[1]) - 4 : Y(d[1]) + 10).toFixed(1)}" text-anchor="middle">${esc(fmt(d[1]))}</text>`;
  const summary = `${label}: ${fmt(iMin[1])} – ${fmt(iMax[1])}`;
  return `<figure class="ptc">
      <figcaption>${esc(label)}</figcaption>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(summary)}">
        ${marks.join('')}${area}<path class="ptc__line ptc__line--${cls}" d="${path}"/>${nowLine}
        ${tag(iMax, true)}${zero ? '' : tag(iMin, false)}
      </svg></figure>`;
}

function seaCharts(s: PortSea, lang: Lang, now: number): string {
  const sr = s.series;
  if (!sr) return '';
  const num = (v: number, d: number) => v.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', { maximumFractionDigits: d, minimumFractionDigits: d });
  const waves = lineChart(sr.waveM, sr.from, sr.stepH, now, lang, 'wave', t('portChartWaves', lang), (v) => `${num(v, 1)} m`, true);
  const tide = sr.tideM ? lineChart(sr.tideM, sr.from, sr.stepH, now, lang, 'tide', t('portChartTide', lang), (v) => `${v > 0 ? '+' : ''}${num(v, 2)} m`, false) : '';
  if (!waves && !tide) return '';
  return `<div class="ptc__wrap">${waves}${tide}</div>${tide ? `<p class="pop__note">${esc(t('portTideNote', lang))}</p>` : ''}`;
}

function seaBlock(p: Port, x: PortExtras, lang: Lang, now: number): string {
  const s = x.sea?.ports[p.id];
  if (!x.sea || !s) return '';
  const m = (v: number | null) => (v === null ? '–' : `${v.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')} m`);
  const row = (key: StringKey, value: string) => `<li><span>${esc(t(key, lang))}</span><b>${esc(value)}</b></li>`;
  const old = now - Date.parse(x.sea.generatedAt) > SEA_OLD_H * 3600_000;
  return `
    <section class="pop__ptsec">
      <h4>${esc(t('portSeaHead', lang))}</h4>
      <ul class="pop__ptrows">
        ${row('portWaves', `${m(s.waveM)} · ${t(seaState(s.waveM), lang)} (${t('portSeaState', lang)})`)}
        ${s.swellM !== null || s.windWaveM !== null ? row('portSwell', `${m(s.swellM)} / ${m(s.windWaveM)}`) : ''}
        ${s.fromDeg !== null ? row('portWaveFrom', compass(s.fromDeg)) : ''}
        ${s.periodS !== null ? row('portPeriod', `${s.periodS} s`) : ''}
        ${s.seaC !== null ? row('portSeaTemp', `${s.seaC} °C`) : ''}
        ${s.max24M !== null && s.max24At ? row('portMax24', `${m(s.max24M)} · ${formatTime(s.max24At, lang)}`) : ''}
      </ul>
      ${(() => {
        const c = seaCharts(s, lang, now);
        return c ? `<details class="pop__ptfold pop__ptfold--in"${narrow() ? '' : ' open'}><summary>${esc(t('portChartsHead', lang))}</summary>${c}</details>` : '';
      })()}
      ${old ? `<p class="pop__note pop__note--old">${esc(t('portSeaOld', lang))}</p>` : ''}
      <p class="pop__note">${esc(t('portSeaFor', lang))} ${esc(formatTime(s.at, lang))}. ${esc(t('portSeaNote', lang))}</p>
      <p class="pop__note">${link(x.sea.source.url, x.sea.source.credit)} · ${esc(x.sea.source.models)}</p>
    </section>`;
}

/** The 7 whole days (India time) the counts cover; an older file without them: the 7 days up to dataUntil. */
function visitsDays(v: PortVisitsData, lang: Lang): { from: string; to: string } {
  const day = (t: number) => new Date(t).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  const until = Date.parse(v.dataUntil ?? '');
  const from = v.daysFrom ? Date.parse(`${v.daysFrom}T12:00:00+05:30`) : until - 6 * 86_400_000;
  const to = v.daysTo ? Date.parse(`${v.daysTo}T12:00:00+05:30`) : until;
  return { from: day(from), to: day(to) };
}

function visitsBlock(p: Port, x: PortExtras, lang: Lang): string {
  const v = x.visits;
  if (!v || !v.dataUntil || p.kind === 'light') return '';
  const pv = v.ports[p.id];
  const day = (s: string) => new Date(s).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  const n = pv?.visits7d ?? 0;
  const ships = (pv?.latest ?? []).map((s) => `
        <li><b>${esc(s.ship || t('portShipNoName', lang))}</b><span>${esc(t('portArrived', lang))} ${esc(day(s.arrived))}${s.hours !== null ? ` · ${esc(s.hours.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN'))} ${esc(t('portHours', lang))}` : ''}</span></li>`).join('');
  const days = visitsDays(v, lang);
  const count = t('portVisitsCount', lang).replace('{n}', n.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')).replace('{from}', days.from).replace('{to}', days.to);
  const body = `
      <p class="pop__ptbig">${esc(count)}</p>
      ${dayBars(pv?.perDay, v.daysFrom, lang)}
      ${ships ? `<ul class="pop__ptnews pop__ptships">${ships}</ul>` : ''}
      <p class="pop__note">${esc(t('portVisitsNote', lang))}</p>
      <p class="pop__note">${link(v.source.url, v.source.credit)} (${esc(v.source.licence.name)})</p>`;
  return fold(esc(t('portVisitsHead', lang)), t('portVisitsTeaser', lang).replace('{n}', n.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')), body, false);
}

/** Our own bar chart of ships leaving on each day (India time). '' when the file has no daily counts. */
function dayBars(perDay: number[] | undefined, from: string | null | undefined, lang: Lang): string {
  if (!perDay?.length || !from || !perDay.some((x) => x > 0)) return '';
  const W = 280, H = 70, T = 12, B = 14;
  const max = Math.max(...perDay);
  const slot = W / perDay.length;
  const bw = Math.min(26, slot * 0.6);
  const t0 = Date.parse(`${from}T00:00:00+05:30`);
  const loc = lang === 'hi' ? 'hi-IN' : 'en-IN';
  const dayName = (i: number) => new Date(t0 + i * 86_400_000).toLocaleDateString(loc, { weekday: 'short', timeZone: 'Asia/Kolkata' });
  const dayLong = (i: number) => new Date(t0 + i * 86_400_000).toLocaleDateString(loc, { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  const bars = perDay.map((x, i) => {
    const h = max ? ((H - T - B) * x) / max : 0;
    const cx = slot * i + slot / 2;
    return `<rect class="ptc__bar" x="${(cx - bw / 2).toFixed(1)}" y="${(H - B - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(h, x ? 1 : 0).toFixed(1)}" rx="1.5"/>` +
      `<text class="ptc__val" x="${cx.toFixed(1)}" y="${(H - B - h - 3).toFixed(1)}" text-anchor="middle">${esc(x.toLocaleString(loc))}</text>` +
      `<text class="ptc__lbl" x="${cx.toFixed(1)}" y="${H - 3}" text-anchor="middle">${esc(dayName(i))}</text>`;
  }).join('');
  const label = t('portVisitsPerDay', lang).replace('{from}', dayLong(0)).replace('{to}', dayLong(perDay.length - 1));
  const summary = `${label}: ${perDay.map((x, i) => `${dayName(i)} ${x.toLocaleString(loc)}`).join(', ')}`;
  return `<figure class="ptc ptc--days">
      <figcaption>${esc(label)}</figcaption>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(summary)}"><line class="ptc__day" x1="0" x2="${W}" y1="${H - B}" y2="${H - B}"/>${bars}</svg>
    </figure>`;
}

function cargoBlock(p: Port, data: PortsData, lang: Lang): string {
  const src = data.sources.find((s) => s.id === 'bps');
  const v = p.cargoMt;
  if (!src?.years || !v || v.length !== src.years.length) return '';
  const fmt = (x: number) => x.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const max = Math.max(...v);
  const last = v[v.length - 1];
  const prev = v[v.length - 2];
  const pct = Math.round(((last - prev) / prev) * 1000) / 10;
  const bars = v.map((x, i) => `
        <li><span>${esc(src.years![i])}</span><i style="--w:${((x / max) * 100).toFixed(1)}%"></i><b>${esc(fmt(x))}</b></li>`).join('');
  const teaser = `${fmt(last)} Mt · ${src.years[src.years.length - 1]}`;
  return fold(esc(t('portCargoHead', lang)), teaser, `
      <ul class="pop__ptbars">${bars}</ul>
      ${prev > 0 ? `<p class="pop__note">${esc(t('portCargoChange', lang).replace('{pct}', `${pct > 0 ? '+' : ''}${pct.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')}`).replace('{year}', src.years[src.years.length - 1]))}${p.id === 'way-128551164' ? ` ${esc(t('portCargoSmp', lang))}` : ''}</p>` : ''}
      ${p.cargoNm ? `<p class="pop__note">${esc(t('portCargoNm', lang).replace('{table}', String(p.cargoNm.table)).replace('{board}', p.cargoNm.board).replace('{name}', p.cargoNm.listedAs))}</p>` : ''}
      <p class="pop__note">${link(src.url, p.cargoNm ? src.credit.replace(/, Table [\d.]+$/, '') : src.credit)}</p>`, false);
}

function containersBlock(p: Port, data: PortsData, lang: Lang): string {
  const src = data.sources.find((s) => s.id === 'teu');
  const v = p.teu;
  if (!src?.years || !v || v.length !== src.years.length) return '';
  const loc = lang === 'hi' ? 'hi-IN' : 'en-IN';
  const max = Math.max(...v, 1);
  const bars = v.map((x, i) => `
        <li><span>${esc(src.years![i])}</span><i style="--w:${((x / max) * 100).toFixed(1)}%"></i><b>${esc(x.toLocaleString(loc))}</b></li>`).join('');
  const last = v[v.length - 1];
  const teaser = `${last.toLocaleString(loc)} TEU · ${src.years[src.years.length - 1]}`;
  const note = p.id === 'way-128551164' ? t('portTeuKolkata', lang) : p.id === 'way-340326508' ? t('portTeuHaldia', lang) : '';
  return fold(esc(t('portTeuHead', lang)), teaser, `
      <ul class="pop__ptbars pop__ptbars--teu">${bars}</ul>
      <p class="pop__note">${esc(t('portTeuNote', lang))}${note ? ` ${esc(note)}` : ''}</p>
      <p class="pop__note">${link(src.url, src.credit)}</p>`, false);
}

function newsBlock(news: Story[], lang: Lang): string {
  if (!news.length) return '';
  return fold(esc(t('portNewsHead', lang)), String(news.length), `
      <ul class="pop__ptnews">${news.map((s) => `
        <li><a href="${esc(safeUrl(s.source.url))}" target="_blank" rel="noopener noreferrer"${s.lang ? ` lang="${s.lang}"` : ''}>${esc(pick(s.headline, lang))}</a>
          <span>${link(s.source.url, s.source.name)} · ${esc(formatTime(s.updatedAt, lang))}</span></li>`).join('')}
      </ul>
      <p class="pop__note">${esc(t('portNewsWhy', lang))}</p>`, false);
}

const osmUrl = (p: Port) => `https://www.openstreetmap.org/${p.osm}`;

/** The card that opens when a port is tapped: name, kind, state, who runs it, credit and links. */
/** Card for a lighthouse: name, place, facts as tagged on OpenStreetMap, credit and link. */
function lightPop(p: Port, data: PortsData, lang: Lang): string {
  const st = getState(p.st);
  const osm = data.sources.find((s) => s.id === 'osm');
  const row = (key: StringKey, value: string) => `<li><span>${esc(t(key, lang))}</span><b>${esc(value)}</b></li>`;
  const n = (v: number) => v.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN');
  return `
    <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
    <div class="pop__chips"><span>${esc(t('portLight', lang))}</span></div>
    <h3 class="pop__pthead"><svg viewBox="-9 -9 18 18" aria-hidden="true" class="pt pt--light">${markShape('light')}</svg>${esc(portName(p, lang))}</h3>
    ${lang === 'hi' && !p.hi && p.en ? `<p class="pop__note">${esc(t('portEnglishName', lang))}</p>` : ''}
    <ul class="pop__ptrows">
      ${st ? row('portState', pick(st.name, lang)) : ''}
      ${p.operator ? row('portOperator', p.operator) : ''}
      ${p.rangeNm ? row('portLightRange', `${n(p.rangeNm)} ${t('portNm', lang)}`) : ''}
      ${p.heightM ? row('portLightHeight', `${n(p.heightM)} m`) : ''}
      ${p.since ? row('portLightSince', p.since) : ''}
    </ul>
    <p class="pop__note">${esc(t('portLightNote', lang))}</p>
    <div class="pop__meta"><a href="${esc(safeUrl(osmUrl(p)))}" target="_blank" rel="noopener noreferrer">${esc(t('portOnOsm', lang))} ↗</a></div>
    <p class="pop__note">${osm ? `${esc(osm.credit)} (${esc(data.licence.name)})` : ''}</p>`;
}

export function portPop(p: Port, data: PortsData, lang: Lang, extras?: PortExtras, stories: Story[] = [], now = Date.now()): string {
  if (p.kind === 'light') return lightPop(p, data, lang);
  const st = getState(p.st);
  const osm = data.sources.find((s) => s.id === 'osm');
  const ministry = data.sources.find((s) => s.id === 'mopsw');
  const pib = data.sources.find((s) => s.id === 'pib');
  const row = (key: StringKey, value: string) => `<li><span>${esc(t(key, lang))}</span><b>${esc(value)}</b></li>`;
  return `
    <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
    <div class="pop__chips"><span>${esc(t(KIND_KEY[p.kind], lang))}</span></div>
    <h3 class="pop__pthead"><svg viewBox="-9 -9 18 18" aria-hidden="true" class="pt pt--${p.kind === 'other' ? 'minor' : p.kind}">${markShape(p.kind === 'other' ? 'minor' : p.kind)}</svg>${esc(portName(p, lang))}</h3>
    ${lang === 'hi' && !p.hi ? `<p class="pop__note">${esc(t('portEnglishName', lang))}</p>` : ''}
    <ul class="pop__ptrows">
      ${st ? row('portState', pick(st.name, lang)) : ''}
      ${p.authority ? row('portAuthority', p.authority) : ''}
      ${p.operator ? row('portOperator', p.operator) : ''}
      ${p.osmName ? row('portOsmName', p.osmName) : ''}
      ${p.locode ? row('portLocode', p.locode) : ''}
    </ul>
    ${extras ? alertsBlock(portAlerts(p, extras, now), extras, lang) : ''}
    ${extras ? seaBlock(p, extras, lang, now) : ''}
    ${extras ? visitsBlock(p, extras, lang) : ''}
    ${cargoBlock(p, data, lang)}
    ${containersBlock(p, data, lang)}
    ${p.id === 'way-340326508' ? `<p class="pop__note">${esc(t('portHaldiaCargo', lang))}</p>` : ''}
    ${newsBlock(portNews(p, stories), lang)}
    ${p.kind === 'major' ? `<p class="pop__note">${esc(t('portMajorNote', lang))}</p>` : ''}
    ${p.via ? `<p class="pop__note">${esc(t('portVia', lang))}</p>` : ''}
    <div class="pop__meta">
      <a href="${esc(safeUrl(osmUrl(p)))}" target="_blank" rel="noopener noreferrer">${esc(t('portOnOsm', lang))} ↗</a>
      ${p.kind === 'major' && ministry ? `<a href="${esc(safeUrl(ministry.url))}" target="_blank" rel="noopener noreferrer">${esc(t('portMinistry', lang))} ↗</a>` : ''}
    </div>
    <p class="pop__note">${osm ? `${esc(osm.credit)} (${esc(data.licence.name)})` : ''}${p.kind === 'major' && ministry ? ` · ${esc(ministry.credit)}` : ''}${lang === 'hi' && p.hiSrc && pib ? ` · ${link(p.hiSrc, pib.credit)}` : ''}</p>`;
}

/** Key under the map while the layer is on. */
export function portsLegend(lang: Lang): string {
  // Each group is a switch: tap to hide or show it on the map.
  const item = (kind: PortKind) =>
    `<li><button type="button" class="livemap__ptkind" data-ptkind="${kind}" aria-pressed="${!portKindsOff.has(kind)}" title="${esc(t('portsKindToggle', lang))}"><svg viewBox="-9 -9 18 18" aria-hidden="true" class="pt pt--${kind}">${markShape(kind)}</svg>${esc(t(KIND_KEY[kind], lang))}</button></li>`;
  const warn = `<li class="livemap__ptwarnkey" hidden><svg viewBox="-9 -9 18 18" aria-hidden="true" class="pt pt--warn"><g class="pt__warn"><circle r="4"/><path d="M0-2.2V0.6M0 1.9V2"/></g></svg>${esc(t('portWarnKey', lang))} <span class="livemap__ptwarnn"></span></li>`;
  return `<span class="livemap__wxhead">${esc(t('portsLegend', lang))}</span><ul>${item('major')}${item('minor')}${item('other')}${item('light')}${warn}</ul>
    <p class="livemap__wxhint">${esc(t('portsFixed', lang))} ${esc(t('portsZoomHint', lang))}</p>`;
}

export function portsSourceLine(data: PortsData, lang: Lang, extras?: PortExtras): string {
  const osm = data.sources.find((s) => s.id === 'osm');
  const ministry = data.sources.find((s) => s.id === 'mopsw');
  const live = [
    extras?.alerts || extras?.weather ? `${esc(t('portAlertsHead', lang))}: ${link('https://sachet.ndma.gov.in/', 'SACHET (NDMA)')}` : '',
    extras?.sea ? `${link(extras.sea.source.url, extras.sea.source.credit)} · ${esc(t('updated', lang))} ${esc(formatTime(extras.sea.generatedAt, lang))}` : '',
    extras?.visits ? link(extras.visits.source.url, extras.visits.source.credit) : '',
  ].filter(Boolean);
  return `${esc(t('portsName', lang))}: ${osm ? link(osm.url, osm.credit) : ''}, ${link(data.licence.url, data.licence.name)}${ministry ? ` · ${link(ministry.url, ministry.credit)}` : ''}${live.map((l) => ` · ${l}`).join('')}`;
}

/** Marks ports with an active alert (the small "!" on the marker) and fills the count in the key. Returns how many. */
export function markPortAlerts(layer: Element, legend: Element | null, ports: Port[], x: PortExtras, now = Date.now()): number {
  let n = 0;
  ports.forEach((p, i) => {
    const on = portAlerts(p, x, now).length > 0;
    if (on) n++;
    layer.querySelector(`.pt[data-pt="${i}"]`)?.classList.toggle('pt--warn', on);
  });
  const key = legend?.querySelector<HTMLElement>('.livemap__ptwarnkey');
  if (key) {
    key.hidden = n === 0;
    key.querySelector('.livemap__ptwarnn')!.textContent = n ? `(${n})` : '';
  }
  return n;
}

// ---------- Home page: busiest ports this week (from the ship visits file)

export function busiestPortsShell(lang: Lang): string {
  return `
    <section class="panel ptpanel" aria-labelledby="ptb-title" data-ports-busiest hidden>
      <header class="panel__head">
        <h2 id="ptb-title">${esc(t('portBusiestTitle', lang))}</h2>
        <span class="wpanel__count"></span>
      </header>
      <div class="ptpanel__body"></div>
    </section>`;
}

/** Fills the panel: the 5 ports with the most ship visits in the last 7 days of data; else it stays hidden. */
export function fillBusiestPorts(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-ports-busiest]');
  if (!panel) return;
  Promise.all([loadPorts(), getOptional<PortVisitsData>('port-visits.json')])
    .then(([data, v]) => {
      if (!panel.isConnected || !v?.complete || !v.dataUntil) return;
      const byId = new Map(data.ports.map((p) => [p.id, p]));
      const top = Object.entries(v.ports)
        .map(([id, pv]) => ({ p: byId.get(id), n: pv.visits7d }))
        .filter((r): r is { p: Port; n: number } => !!r.p && r.p.kind !== 'light' && r.n > 0)
        .sort((a, b) => b.n - a.n)
        .slice(0, 5);
      if (!top.length) return;
      const loc = lang === 'hi' ? 'hi-IN' : 'en-IN';
      const max = top[0].n;
      const rows = top.map(({ p, n }) => {
        const st = getState(p.st);
        return `<li><button type="button" class="aqrow ptrow" data-action="show-port" data-port="${esc(p.id)}">
            <span class="ptrow__n">${esc(n.toLocaleString(loc))}</span>
            <span class="aqrow__main"><b>${esc(portName(p, lang))}</b>${st ? `<small> · ${esc(pick(st.name, lang))}</small>` : ''}
              <i class="ptrow__bar" style="--w:${((n / max) * 100).toFixed(1)}%"></i></span>
          </button></li>`;
      }).join('');
      const days = visitsDays(v, lang);
      panel.querySelector('.wpanel__count')!.textContent = t('portBusiestUntil', lang).replace('{from}', days.from).replace('{to}', days.to);
      panel.querySelector('.ptpanel__body')!.innerHTML = `
        <ul class="wpanel__list aqpanel__list">${rows}</ul>
        <div class="wpanel__foot">
          <p class="wpanel__src">${esc(t('portBusiestNote', lang))} ${link(v.source.url, v.source.credit)} (${esc(v.source.licence.name)})</p>
          <button type="button" class="wpanel__map" data-action="show-ports">${esc(t('statusSeeMap', lang))} →</button>
        </div>`;
      panel.hidden = false;
    })
    .catch(() => {
      /* no ports or visits file: no panel */
    });
}
