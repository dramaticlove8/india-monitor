import type { Feature, Geometry } from 'geojson';
import type { GeoPath } from 'd3-geo';
import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatDate, formatTime, safeUrl } from '../lib/html';
import { pick, t, type StringKey } from '../lib/i18n';
import { layerOn } from './mapLayers';

// The Internet map layer: where internet access in India is down or disrupted,
// from public/data/outages.json (written by pipeline/outages.mjs).
//   - States named by the source are shaded (ongoing: filled; ended in the last 7 days: hatched;
//     still "Active" at SFLC.in but not updated for over 14 days: grey),
//     with a small icon so tiny states such as Delhi can be seen and tapped.
//   - Outages that name no state (national or one network) are listed under the map as a
//     notice, never drawn on a state we would have to guess.
// We never say why the internet is down: the card shows only the source's own words and labels.
// liveMap.ts gives this file its map group, the state shapes and the card; the rest lives here.

export type OutageSourceId = 'sflc' | 'cloudflare';

export interface OutageEvent {
  id: string;
  source: OutageSourceId;
  /** 'shutdown' = listed by SFLC.in's tracker; 'outage' = confirmed by Cloudflare Radar. */
  kind: 'shutdown' | 'outage';
  scope: 'state' | 'national' | 'network';
  states: string[];
  /** The place as the source wrote it. */
  stateText: string | null;
  /** Districts or localities, as the source wrote them. */
  places: string | null;
  /** Start time, only when the source gives one. */
  start: string | null;
  end: string | null;
  /** SFLC.in: the date the entry was listed (YYYY-MM-DD, India date). */
  listedOn?: string | null;
  ongoing: boolean;
  /** SFLC.in: still marked "Active" but listed more than 14 days ago and not updated since. Shown greyed. */
  stale?: boolean;
  /** The time window exactly as the source wrote it. */
  windowText: string | null;
  durationText: string | null;
  network: string | null;
  /** Cloudflare's outage type (NATIONWIDE, REGIONAL, NETWORK, PLATFORM). */
  outageType?: string | null;
  /** SFLC.in's own label: "Preventive" or "Reactive". */
  nature: string | null;
  /** Cloudflare's own cause label (e.g. GOVERNMENT_DIRECTED, POWER_OUTAGE, UNKNOWN). Never ours. */
  cause: string | null;
  /** The source's own description, unchanged (English). */
  text: string;
  url: string;
  orderUrl: string | null;
}

export interface OutageSource {
  id: OutageSourceId;
  name: string;
  url: string;
  licence: string;
  licenceUrl: string;
  ok: boolean;
  error?: string;
  checkedAt: string;
}

export interface OutageData {
  sample: boolean;
  generatedAt: string;
  windowDays: number;
  credit: string;
  sources: OutageSource[];
  events: OutageEvent[];
}

let file: Promise<OutageData> | null = null;
export function loadOutages(): Promise<OutageData> {
  file ??= fetch('./data/outages.json', { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`outages.json: ${r.status}`);
    return r.json() as Promise<OutageData>;
  });
  file.catch(() => (file = null)); // allow a retry next time
  return file;
}

/** Ongoing, or ended within the window (the job already filters; this keeps an open page honest). */
function current(d: OutageData, now = Date.now()): OutageEvent[] {
  const cutoff = now - d.windowDays * 86400000;
  return d.events.filter((e) => e.ongoing || (e.end ? Date.parse(e.end) >= cutoff : false));
}

const CAUSE_KEY: Record<string, StringKey> = {
  GOVERNMENT_DIRECTED: 'netCauseGov',
  POWER_OUTAGE: 'netCausePower',
  CABLE_CUT: 'netCauseCable',
  NATURAL_DISASTER: 'netCauseDisaster',
  WEATHER: 'netCauseWeather',
  TECHNICAL_PROBLEM: 'netCauseTech',
  NETWORK_PROBLEM: 'netCauseTech',
  MISCONFIGURATION: 'netCauseTech',
  MAINTENANCE: 'netCauseMaint',
  UNKNOWN: 'netCauseUnknown',
};
/** Cloudflare's label in the page's language; labels we have no words for are shown as Cloudflare wrote them. */
function causeName(c: string, lang: Lang): string {
  const k = CAUSE_KEY[c];
  return k ? t(k, lang) : c.replace(/_/g, ' ').toLowerCase();
}

/** on = down now; off = ended in the last 7 days; old = marked Active at SFLC.in but not updated for weeks. */
type NetState = 'on' | 'off' | 'old';
function stateOf(e: OutageEvent): NetState {
  return e.ongoing ? (e.stale ? 'old' : 'on') : 'off';
}
const STATE_RANK: Record<NetState, number> = { on: 0, off: 1, old: 2 };
const STATE_KEY: Record<NetState, StringKey> = { on: 'netOngoing', off: 'netEnded', old: 'netNotUpdated' };
/** The state shown for a place with several events: down now wins, then ended, then not updated. */
function topState(evs: OutageEvent[]): NetState {
  return evs.map(stateOf).sort((a, b) => STATE_RANK[a] - STATE_RANK[b])[0];
}

function sourceName(e: OutageEvent, d: OutageData): string {
  return d.sources.find((s) => s.id === e.source)?.name ?? e.source;
}

function placeTitle(e: OutageEvent, lang: Lang): string {
  if (e.states.length) return e.states.map((c) => { const s = getState(c); return s ? pick(s.name, lang) : c; }).join(', ');
  return t(e.scope === 'network' ? 'netScopeNetwork' : 'netScopeNational', lang);
}

/** One event, as a block inside the card. */
function eventHtml(e: OutageEvent, d: OutageData, lang: Lang): string {
  const st = stateOf(e);
  const status = t(STATE_KEY[st], lang);
  const rows: string[] = [];
  rows.push(`<p class="netc__what">${esc(t(e.kind === 'shutdown' ? 'netKindShutdown' : 'netKindOutage', lang))}</p>`);
  if (e.start) rows.push(`<p><strong>${esc(t('netSince', lang))}:</strong> ${esc(formatTime(e.start, lang))}${e.end ? ` · <strong>${esc(t('netEndedAt', lang))}:</strong> ${esc(formatTime(e.end, lang))}` : ''}</p>`);
  if (!e.start && e.listedOn) rows.push(`<p><strong>${esc(t('netListedOn', lang))}:</strong> ${esc(formatDate(e.listedOn, lang))}</p>`);
  if (e.windowText) rows.push(`<p><strong>${esc(t('netWindow', lang))}:</strong> <span lang="en">${esc(e.windowText)}</span>${e.durationText ? ` (<span lang="en">${esc(e.durationText)}</span>)` : ''}</p>`);
  if (e.places) rows.push(`<p><strong>${esc(t('netPlaces', lang))}:</strong> <span lang="en">${esc(e.places)}</span></p>`);
  if (!e.states.length && e.stateText) rows.push(`<p><strong>${esc(t('netPlaces', lang))}:</strong> <span lang="en">${esc(e.stateText)}</span></p>`);
  if (e.network) rows.push(`<p><strong>${esc(t('netNetwork', lang))}:</strong> <span lang="en">${esc(e.network)}</span></p>`);
  if (e.nature) rows.push(`<p><strong>${esc(t('netNature', lang))}:</strong> <span lang="en">${esc(e.nature)}</span></p>`);
  if (e.cause) rows.push(`<p><strong>${esc(t('netCause', lang))}:</strong> ${esc(causeName(e.cause, lang))}</p>`);
  if (e.text) rows.push(`<blockquote class="netc__text" lang="en">${esc(e.text)}</blockquote>${lang === 'hi' ? `<p class="netc__note">${esc(t('netEnglishOnly', lang))}</p>` : ''}`);
  if (st === 'old') rows.push(`<p class="netc__old">${esc(t('netStaleNote', lang))}</p>`);
  else if (e.source === 'sflc' && e.ongoing) rows.push(`<p class="netc__note">${esc(t('netSflcActive', lang))}</p>`);
  const links = [`<a href="${esc(safeUrl(e.url))}" target="_blank" rel="noopener noreferrer">${esc(sourceName(e, d))} ↗</a>`];
  if (e.orderUrl) links.push(`<a href="${esc(safeUrl(e.orderUrl))}" target="_blank" rel="noopener noreferrer">${esc(t('netOrder', lang))} ↗</a>`);
  return `
    <div class="netc netc--${st}">
      <div class="pop__chips">
        <span class="netc__st netc__st--${st}">${esc(status)}</span>
        ${d.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}
      </div>
      ${rows.join('')}
      <div class="pop__meta">${links.join('')}</div>
    </div>`;
}

function popHtml(title: string, events: OutageEvent[], d: OutageData, lang: Lang): string {
  return `
    <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
    <h3>${esc(title)}</h3>
    <div class="netc-list">${[...events].sort((a, b) => STATE_RANK[stateOf(a)] - STATE_RANK[stateOf(b)]).map((e) => eventHtml(e, d, lang)).join('')}</div>
    <p class="netc__note">${esc(t('netNoCause', lang))}</p>`;
}

/** The wifi-with-a-slash icon, centred on 0,0, about 18 units wide. Drawn 18 px above the state's centre, clear of the capital marker. */
const ICON = `<circle r="9" class="net-ic__bg"></circle>
  <path class="net-ic__wave" d="M-5.5 -1.2a7.8 7.8 0 0 1 11 0M-3.3 1.3a4.7 4.7 0 0 1 6.6 0"></path>
  <circle class="net-ic__dot" cy="3.8" r="1.2"></circle>
  <path class="net-ic__cut" d="M-5 -5L5 5"></path>`;

export interface InternetLayerContext {
  section: HTMLElement;
  /** The map's `<g class="layer-internet">`. */
  group: SVGGElement;
  features: Feature<Geometry, { code: string }>[];
  path: GeoPath;
  lang: Lang;
  /** Opens the map card with this HTML; `el` is marked as the active shape. */
  openPop: (html: string, el: Element | null) => void;
  /** Called after the layer is drawn, so the map sets the icon size for the current screen and zoom. */
  onDrawn: () => void;
}

export interface InternetLayer {
  /** Call when layers change: loads the file the first time the layer is switched on. */
  sync(): void;
  /** Keeps the icons the same size on screen at any zoom (scale = map units per screen pixel / zoom). */
  resize(scale: number): void;
  /** Handles a tap on the layer. Returns true if it did. */
  activate(target: Element): boolean;
  /** Hover text, or '' if the pointer is not on this layer. */
  tip(target: Element): string;
}

export function internetLayer(ctx: InternetLayerContext): InternetLayer {
  const { section, group, features, path, lang } = ctx;
  const panel = section.querySelector<HTMLElement>('.livemap__net')!;
  let data: OutageData | null = null;
  let byState = new Map<string, OutageEvent[]>();
  let requested = false;
  let lastScale = 1;

  function draw(d: OutageData) {
    const list = current(d);
    byState = new Map();
    for (const e of list) for (const c of e.states) byState.set(c, [...(byState.get(c) ?? []), e]);
    const shapes: string[] = [];
    const icons: string[] = [];
    for (const f of features) {
      const code = f.properties.code;
      const evs = byState.get(code);
      if (!evs) continue;
      const st = topState(evs);
      const name = getState(code) ? pick(getState(code)!.name, lang) : code;
      const label = `${name}: ${t(STATE_KEY[st], lang)}`;
      shapes.push(`<path class="net-st net-st--${st}" d="${path(f) ?? ''}" data-net="${esc(code)}" tabindex="0" role="button" aria-label="${esc(label)}"></path>`);
      const [x, y] = path.centroid(f);
      icons.push(`<g class="net-ic net-ic--${st}" data-net="${esc(code)}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})"><g class="net-ic__s" transform="scale(${lastScale})"><g transform="translate(0,-18)">${ICON}</g></g></g>`);
    }
    group.innerHTML = `
      <defs><pattern id="net-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M0 0V6" class="net-hatch"></path></pattern></defs>
      ${shapes.join('')}${icons.join('')}`;
    panel.innerHTML = panelHtml(d, list);
  }

  function panelHtml(d: OutageData, list: OutageEvent[]): string {
    const notices = list.filter((e) => !e.states.length);
    const parts: string[] = [];
    parts.push(`<ul>
      <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="lg-net-on" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(t('netLegendOn', lang))}</li>
      <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="lg-net-off" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(t('netLegendOff', lang))}</li>
      <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="lg-net-old" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(t('netLegendOld', lang))}</li>
    </ul>`);
    const fresh = list.filter((e) => stateOf(e) !== 'old');
    if (!fresh.length) parts.push(`<p class="livemap__netnone">${esc(t('netNone', lang))}</p>`);
    else if (!fresh.some((e) => e.states.length)) parts.push(`<p class="livemap__netnone">${esc(t('netNoState', lang))}</p>`);
    if (notices.length) {
      parts.push(`<div class="livemap__netnat"><strong>${esc(t('netNationalTitle', lang))}</strong>
        ${notices.map((e) => `<button type="button" class="livemap__netrow" data-net-id="${esc(e.id)}">
          <span class="netc__st netc__st--${stateOf(e)}">${esc(t(STATE_KEY[stateOf(e)], lang))}</span>
          ${esc(placeTitle(e, lang))}${e.start ? ` · ${esc(formatTime(e.start, lang))}` : e.listedOn ? ` · ${esc(formatDate(e.listedOn, lang))}` : ''} · ${esc(sourceName(e, d))}</button>`).join('')}
      </div>`);
    }
    const srcs = d.sources.map((s) => `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.name)} ↗</a> (<a href="${esc(safeUrl(s.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(s.licence)}</a>)${s.ok ? '' : ` <span class="livemap__netfail">${esc(t('netNotChecked', lang))}</span>`}`);
    parts.push(`<p class="livemap__netsrc">${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(t('netSources', lang))}: ${srcs.join(' · ')} · ${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}. ${esc(t('netWindowNote', lang))}</p>`);
    return parts.join('');
  }

  panel.addEventListener('click', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-net-id]');
    if (!row || !data) return;
    const ev = data.events.find((x) => x.id === row.dataset.netId);
    if (ev) {
      ctx.openPop(popHtml(placeTitle(ev, lang), [ev], data, lang), null);
      section.querySelector('#india-map, .livemap__stage')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });

  return {
    sync() {
      panel.hidden = !layerOn.internet;
      if (!layerOn.internet || requested) return;
      requested = true;
      panel.innerHTML = `<p class="livemap__netnone">${esc(t('netLoading', lang))}</p>`;
      loadOutages()
        .then((d) => {
          if (!section.isConnected) return;
          data = d;
          draw(d);
          ctx.onDrawn(); // icons start at scale 1; the map's next update gives them their screen size
        })
        .catch((err) => {
          console.error(err);
          requested = false;
          panel.innerHTML = `<p class="livemap__netnone">${esc(t('netLoadError', lang))}</p>`;
        });
    },
    resize(scale) {
      lastScale = scale;
      group.querySelectorAll('.net-ic__s').forEach((el) => el.setAttribute('transform', `scale(${scale})`));
    },
    activate(target) {
      const el = target.closest('[data-net]');
      if (!el || !data) return false;
      const code = el.getAttribute('data-net')!;
      const evs = byState.get(code);
      if (!evs) return false;
      const s = getState(code);
      ctx.openPop(popHtml(s ? pick(s.name, lang) : code, evs, data, lang), group.querySelector(`.net-st[data-net="${CSS.escape(code)}"]`));
      return true;
    },
    tip(target) {
      const code = target.closest('[data-net]')?.getAttribute('data-net');
      const evs = code ? byState.get(code) : undefined;
      if (!code || !evs) return '';
      const s = getState(code);
      return `<strong>${esc(s ? pick(s.name, lang) : code)}</strong><span>${esc(t('layerInternetName', lang))}: ${esc(t(STATE_KEY[topState(evs)], lang))}</span>`;
    },
  };
}
