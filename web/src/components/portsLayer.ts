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

export type PortKind = 'major' | 'minor' | 'other';

export interface Port {
  id: string;
  en: string;
  hi?: string;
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
}

export interface PortsData {
  licence: { name: string; url: string; note: string };
  sources: { id: string; name: string; url: string; credit: string; dataAsOf?: string }[];
  ports: Port[];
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
/** What is happening around the ports: each file may be missing (then that part is just not shown). */
export interface PortExtras {
  weather: WeatherData | null;
  sea: PortSeaData | null;
  alerts: PortAlertsData | null;
}

let portsFile: Promise<PortsData> | null = null;
export function loadPorts(): Promise<PortsData> {
  portsFile ??= fetch('./data/ports.json').then((r) => {
    if (!r.ok) throw new Error(`ports.json: ${r.status}`);
    return r.json() as Promise<PortsData>;
  });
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
  const [weather, sea, alerts] = await Promise.all([
    loadWeather().then((w) => ((w.warningsSample ?? w.sample) ? null : w)).catch(() => null),
    getOptional<PortSeaData>('port-sea.json'),
    getOptional<PortAlertsData>('port-alerts.json'),
  ]);
  return { weather, sea, alerts };
}

type AnyAlert = WeatherWarning | PortAlert;

/** Active official alerts for a port: weather warnings for its district plus sea alerts that name it (each once). */
export function portAlerts(p: Port, x: PortExtras, now = Date.now()): AnyAlert[] {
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
  for (const n of [p.en, p.osmName, p.hi]) if (n && /\b(port|harbour)\b/i.test(n)) names.add(n);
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
};

/** Marker radius in screen pixels. */
export const PORT_R: Record<PortKind, number> = { major: 8, minor: 6, other: 3 };

const KIND_KEY: Record<PortKind, StringKey> = { major: 'portMajor', minor: 'portMinor', other: 'portOther' };

/** Our own anchor drawing, centred on 0,0 and about 10 units tall. */
const ANCHOR = 'M0-3.2V4.6M-2.6-1.4H2.6M-4.2 1.6Q-3.8 4.6 0 4.6Q3.8 4.6 4.2 1.6';

function markShape(kind: PortKind): string {
  if (kind === 'other') return `<circle class="pt__ring" r="${PORT_R.other}"/>`;
  const s = kind === 'major' ? 1 : 0.72;
  return `<circle class="pt__ring" r="${PORT_R[kind]}"/>
    <g transform="scale(${s})"><circle class="pt__eye" cy="-4.4" r="1.3"/><path class="pt__anchor" d="${ANCHOR}"/></g>`;
}

export function portName(p: Port, lang: Lang): string {
  return lang === 'hi' && p.hi ? p.hi : p.en;
}

/** Invisible tap area around a map marker (screen pixels), so even the small harbour dots are easy to tap on a phone. */
const HIT_R = 12;

/** One marker with its (hidden until placed) name. data-pt = index in the ports list. */
export function portSvg(p: Port, i: number, lang: Lang): string {
  return `<g class="pt pt--${p.kind}" data-pt="${i}" display="none" tabindex="0" role="button"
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
      ${old ? `<p class="pop__note pop__note--old">${esc(t('portSeaOld', lang))}</p>` : ''}
      <p class="pop__note">${esc(t('portSeaFor', lang))} ${esc(formatTime(s.at, lang))}. ${esc(t('portSeaNote', lang))}</p>
      <p class="pop__note">${link(x.sea.source.url, x.sea.source.credit)} · ${esc(x.sea.source.models)}</p>
    </section>`;
}

function newsBlock(news: Story[], lang: Lang): string {
  if (!news.length) return '';
  return `
    <section class="pop__ptsec">
      <h4>${esc(t('portNewsHead', lang))}</h4>
      <ul class="pop__ptnews">${news.map((s) => `
        <li><a href="${esc(safeUrl(s.source.url))}" target="_blank" rel="noopener noreferrer"${s.lang ? ` lang="${s.lang}"` : ''}>${esc(pick(s.headline, lang))}</a>
          <span>${link(s.source.url, s.source.name)} · ${esc(formatTime(s.updatedAt, lang))}</span></li>`).join('')}
      </ul>
      <p class="pop__note">${esc(t('portNewsWhy', lang))}</p>
    </section>`;
}

const osmUrl = (p: Port) => `https://www.openstreetmap.org/${p.osm}`;

/** The card that opens when a port is tapped: name, kind, state, who runs it, credit and links. */
export function portPop(p: Port, data: PortsData, lang: Lang, extras?: PortExtras, stories: Story[] = [], now = Date.now()): string {
  const st = getState(p.st);
  const osm = data.sources.find((s) => s.id === 'osm');
  const ministry = data.sources.find((s) => s.id === 'mopsw');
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
    ${newsBlock(portNews(p, stories), lang)}
    ${p.kind === 'major' ? `<p class="pop__note">${esc(t('portMajorNote', lang))}</p>` : ''}
    ${p.via ? `<p class="pop__note">${esc(t('portVia', lang))}</p>` : ''}
    <div class="pop__meta">
      <a href="${esc(safeUrl(osmUrl(p)))}" target="_blank" rel="noopener noreferrer">${esc(t('portOnOsm', lang))} ↗</a>
      ${p.kind === 'major' && ministry ? `<a href="${esc(safeUrl(ministry.url))}" target="_blank" rel="noopener noreferrer">${esc(t('portMinistry', lang))} ↗</a>` : ''}
    </div>
    <p class="pop__note">${osm ? `${esc(osm.credit)} (${esc(data.licence.name)})` : ''}${p.kind === 'major' && ministry ? ` · ${esc(ministry.credit)}` : ''}</p>`;
}

/** Key under the map while the layer is on. */
export function portsLegend(lang: Lang): string {
  const item = (kind: PortKind) =>
    `<li><svg viewBox="-9 -9 18 18" aria-hidden="true" class="pt pt--${kind}">${markShape(kind)}</svg>${esc(t(KIND_KEY[kind], lang))}</li>`;
  const warn = `<li class="livemap__ptwarnkey" hidden><svg viewBox="-9 -9 18 18" aria-hidden="true" class="pt pt--warn"><g class="pt__warn"><circle r="4"/><path d="M0-2.2V0.6M0 1.9V2"/></g></svg>${esc(t('portWarnKey', lang))} <span class="livemap__ptwarnn"></span></li>`;
  return `<span class="livemap__wxhead">${esc(t('portsLegend', lang))}</span><ul>${item('major')}${item('minor')}${item('other')}${warn}</ul>
    <p class="livemap__wxhint">${esc(t('portsFixed', lang))} ${esc(t('portsZoomHint', lang))}</p>`;
}

export function portsSourceLine(data: PortsData, lang: Lang, extras?: PortExtras): string {
  const osm = data.sources.find((s) => s.id === 'osm');
  const ministry = data.sources.find((s) => s.id === 'mopsw');
  const live = [
    extras?.alerts || extras?.weather ? `${esc(t('portAlertsHead', lang))}: ${link('https://sachet.ndma.gov.in/', 'SACHET (NDMA)')}` : '',
    extras?.sea ? `${link(extras.sea.source.url, extras.sea.source.credit)} · ${esc(t('updated', lang))} ${esc(formatTime(extras.sea.generatedAt, lang))}` : '',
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
