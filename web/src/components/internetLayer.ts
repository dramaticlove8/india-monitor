import type { Feature, Geometry } from 'geojson';
import type { GeoPath } from 'd3-geo';
import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatDate, formatTime, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import { layerOn } from './mapLayers';

// The Internet map layer: where internet access in India is down or disrupted,
// from public/data/outages.json and outages-history.json (written by pipeline/outages.mjs).
//   - States named by the source are shaded (ongoing: filled; ended in the last 7 days: hatched;
//     still "Active" at SFLC.in but not updated for over 14 days: grey),
//     with a small icon so tiny states such as Delhi can be seen and tapped.
//   - Outages that name no state (national or one network) are listed under the map as a
//     notice, never drawn on a state we would have to guess.
//   - Under the map: India's internet traffic for 7 days (Cloudflare Radar, relative) with the dips
//     Cloudflare verified, and SFLC.in's shutdown counts by year since 2012.
//   - State pages get a panel (fillNetStateDash) when the state has something in the last 12 months.
// We never say why the internet is down: the card shows only the source's own words and labels.
// A traffic dip is only ever "traffic lower than usual", never a shutdown.
// English only (rule 12): the text lives in this file, not in i18n.ts.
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
  /** SFLC.in: the connection type (Mobile, Broadband…). Cloudflare: the networks affected, with AS numbers. */
  network: string | null;
  /** Cloudflare's outage type (NATIONWIDE, REGIONAL, NETWORK, PLATFORM). */
  outageType?: string | null;
  /** SFLC.in's own label: "Preventive" or "Reactive". */
  nature: string | null;
  /** Cloudflare's own cause label (e.g. GOVERNMENT_DIRECTED, POWER_OUTAGE, UNKNOWN). Never ours. */
  cause: string | null;
  /** The source's own description, unchanged. */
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

/** A dip in traffic that Cloudflare verified. Not a shutdown. */
export interface TrafficDip {
  start: string;
  end: string | null;
  /** LOCATION (all of India) or AS (one network). */
  type: string | null;
  network: string | null;
  region: string | null;
}

export interface Traffic {
  ok: boolean;
  error?: string;
  checkedAt: string;
  /** [time, relative traffic 0–1] per hour; 1 = the busiest hour of these 7 days. */
  points: [string, number][];
  dips: TrafficDip[];
}

export interface OutageData {
  sample: boolean;
  generatedAt: string;
  windowDays: number;
  credit: string;
  sources: OutageSource[];
  events: OutageEvent[];
  traffic?: Traffic;
}

/** [id, state code or null, state as written, date listed (YYYY-MM-DD), connection, nature] */
export type HistoryRow = [number, string | null, string, string | null, string | null, string | null];

export interface OutageHistory {
  sample: boolean;
  generatedAt: string;
  licence: string;
  source: { name: string; url: string; licenceUrl: string; terms: string };
  /** SFLC.in's own total and charts, as on its list page. */
  total: number | null;
  yearTotals: [string, number][] | null;
  topStates: [string, number][] | null;
  /** True when our copy holds (nearly) every entry SFLC.in counts. */
  complete: boolean;
  rows: HistoryRow[];
}

const SFLC_URL = 'https://internetshutdowns.in/india-shutdowns/';
const CF_TRAFFIC_URL = 'https://radar.cloudflare.com/traffic/in';

const TXT = {
  ongoing: 'Ongoing',
  ended: 'Ended',
  notUpdated: 'Not updated',
  staleNote: 'SFLC.in still marks this "Active", but it was listed more than 14 days ago and has not been updated since. It may have ended.',
  kindShutdown: 'Internet shutdown (listed by SFLC.in)',
  kindOutage: 'Internet outage (confirmed by Cloudflare)',
  since: 'Since',
  endedAt: 'Ended',
  listedOn: 'Listed on',
  window: 'Shutdown window',
  places: 'Places',
  connection: 'Connection',
  networks: 'Networks affected',
  nature: 'Nature (SFLC.in)',
  cause: "Cause (Cloudflare's label)",
  sflcActive: 'SFLC.in marks this "Active". It is updated from news and orders, so the end may be added later.',
  order: 'Order (PDF)',
  noCause: 'We show only what the source says. We do not add a cause.',
  scopeNational: 'All of India',
  scopeNetwork: 'One network',
  legendOn: 'Internet down now (as listed)',
  legendOff: 'Ended in the last 7 days',
  legendOld: 'Marked Active, not updated for weeks',
  none: 'No new internet shutdown or outage reported in the last 7 days.',
  noState: 'No state named in the last 7 days; see the notices below.',
  nationalTitle: 'Not tied to one state',
  sources: 'Sources',
  notChecked: '(not checked this time)',
  windowNote: 'Shows what is ongoing or ended in the last 7 days. Entries still marked Active but listed over a year ago are counted in the history, not drawn.',
  loading: 'Loading internet data…',
  loadError: 'Internet data could not be loaded. Please try again later.',
  layerName: 'Internet',
  trafficTitle: "India's internet traffic, last 7 days",
  trafficNote: 'Relative traffic from Cloudflare Radar: the top of the line is the busiest hour of these 7 days. The daily rise and fall is normal. A dip is not proof of a shutdown.',
  dipsTitle: 'Traffic lower than usual (verified by Cloudflare)',
  dipAll: 'All of India',
  noDips: 'Cloudflare verified no unusual drop in traffic in these 7 days.',
  trafficNone: 'The traffic line is not available this time.',
  trafficOld: 'Not updated this time; this line is from',
  historyTitle: 'Shutdowns listed by SFLC.in since 2012',
  historyNote: 'Counted by the year each entry was listed, as SFLC.in shows them. One entry can cover several districts or days.',
  topStates: 'Most listed',
  stateHistory: (n: number, name: string) => (n === 0 ? `SFLC.in has listed no internet shutdowns in ${name} since 2012` : `SFLC.in has listed ${n} internet shutdown${n === 1 ? '' : 's'} in ${name} since 2012`),
  latest: 'latest listed',
  sdTitle: 'Internet shutdowns',
  sdNow: (name: string) => `No internet shutdown or outage reported in ${name} in the last 7 days.`,
  sdRecent: 'Listed by SFLC.in in the last 12 months',
  sdNote: 'Each line is one SFLC.in entry (date listed · connection · nature); one entry can cover several districts or days.',
  sdMore: 'Show on the map',
  partial: (have: number, total: number) => `Our copy holds ${have} of the ${total} entries SFLC.in counts; the per-state numbers may be a little low.`,
} as const;

let file: Promise<OutageData> | null = null;
export function loadOutages(): Promise<OutageData> {
  file ??= fetch('./data/outages.json', { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`outages.json: ${r.status}`);
    return r.json() as Promise<OutageData>;
  });
  file.catch(() => (file = null)); // allow a retry next time
  return file;
}

let histFile: Promise<OutageHistory> | null = null;
export function loadOutageHistory(): Promise<OutageHistory> {
  histFile ??= fetch('./data/outages-history.json', { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`outages-history.json: ${r.status}`);
    return r.json() as Promise<OutageHistory>;
  });
  histFile.catch(() => (histFile = null));
  return histFile;
}

/** Ongoing, or ended within the window (the job already filters; this keeps an open page honest). */
function current(d: OutageData, now = Date.now()): OutageEvent[] {
  const cutoff = now - d.windowDays * 86400000;
  return d.events.filter((e) => e.ongoing || (e.end ? Date.parse(e.end) >= cutoff : false));
}

const CAUSE_NAME: Record<string, string> = {
  GOVERNMENT_DIRECTED: 'Government directed',
  POWER_OUTAGE: 'Power outage',
  CABLE_CUT: 'Cable cut',
  NATURAL_DISASTER: 'Natural disaster',
  WEATHER: 'Weather',
  TECHNICAL_PROBLEM: 'Technical problem',
  NETWORK_PROBLEM: 'Technical problem',
  MISCONFIGURATION: 'Technical problem',
  MAINTENANCE: 'Maintenance',
  UNKNOWN: 'Unknown',
};
/** Cloudflare's label in plain words; labels we have no words for are shown as Cloudflare wrote them. */
function causeName(c: string): string {
  return CAUSE_NAME[c] ?? c.replace(/_/g, ' ').toLowerCase();
}

/** on = down now; off = ended in the last 7 days; old = marked Active at SFLC.in but not updated for weeks. */
type NetState = 'on' | 'off' | 'old';
function stateOf(e: OutageEvent): NetState {
  return e.ongoing ? (e.stale ? 'old' : 'on') : 'off';
}
const STATE_RANK: Record<NetState, number> = { on: 0, off: 1, old: 2 };
const STATE_TXT: Record<NetState, string> = { on: TXT.ongoing, off: TXT.ended, old: TXT.notUpdated };
/** The state shown for a place with several events: down now wins, then ended, then not updated. */
function topState(evs: OutageEvent[]): NetState {
  return evs.map(stateOf).sort((a, b) => STATE_RANK[a] - STATE_RANK[b])[0];
}

function sourceName(e: OutageEvent, d: OutageData): string {
  return d.sources.find((s) => s.id === e.source)?.name ?? e.source;
}

function stateName(code: string, lang: Lang): string {
  const s = getState(code);
  return s ? pick(s.name, lang) : code;
}

function placeTitle(e: OutageEvent, lang: Lang): string {
  if (e.states.length) return e.states.map((c) => stateName(c, lang)).join(', ');
  return e.scope === 'network' ? TXT.scopeNetwork : TXT.scopeNational;
}

const ext = (url: string, label: string) => `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;

/** One event, as a block inside the card. */
function eventHtml(e: OutageEvent, d: OutageData, lang: Lang): string {
  const st = stateOf(e);
  const rows: string[] = [];
  rows.push(`<p class="netc__what">${esc(e.kind === 'shutdown' ? TXT.kindShutdown : TXT.kindOutage)}</p>`);
  if (e.start) rows.push(`<p><strong>${TXT.since}:</strong> ${esc(formatTime(e.start, lang))}${e.end ? ` · <strong>${TXT.endedAt}:</strong> ${esc(formatTime(e.end, lang))}` : ''}</p>`);
  if (!e.start && e.listedOn) rows.push(`<p><strong>${TXT.listedOn}:</strong> ${esc(formatDate(e.listedOn, lang))}</p>`);
  if (e.windowText) rows.push(`<p><strong>${TXT.window}:</strong> ${esc(e.windowText)}${e.durationText && /\d/.test(e.durationText) ? ` (${esc(e.durationText)})` : ''}</p>`);
  if (e.places) rows.push(`<p><strong>${TXT.places}:</strong> ${esc(e.places)}</p>`);
  if (!e.states.length && e.stateText) rows.push(`<p><strong>${TXT.places}:</strong> ${esc(e.stateText)}</p>`);
  if (e.network) rows.push(`<p><strong>${e.source === 'cloudflare' ? TXT.networks : TXT.connection}:</strong> ${esc(e.network)}</p>`);
  if (e.nature) rows.push(`<p><strong>${TXT.nature}:</strong> ${esc(e.nature)}</p>`);
  if (e.cause) rows.push(`<p><strong>${esc(TXT.cause)}:</strong> ${esc(causeName(e.cause))}</p>`);
  if (e.text) rows.push(`<blockquote class="netc__text">${esc(e.text)}</blockquote>`);
  if (st === 'old') rows.push(`<p class="netc__old">${esc(TXT.staleNote)}</p>`);
  else if (e.source === 'sflc' && e.ongoing) rows.push(`<p class="netc__note">${esc(TXT.sflcActive)}</p>`);
  const links = [ext(e.url, sourceName(e, d))];
  if (e.orderUrl) links.push(ext(e.orderUrl, TXT.order));
  return `
    <div class="netc netc--${st}">
      <div class="pop__chips">
        <span class="netc__st netc__st--${st}">${esc(STATE_TXT[st])}</span>
        ${d.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}
      </div>
      ${rows.join('')}
      <div class="pop__meta">${links.join('')}</div>
    </div>`;
}

// ---------- history helpers

function historyFor(h: OutageHistory, code: string): HistoryRow[] {
  return h.rows.filter((r) => r[1] === code);
}

/** One line for a state's card: "SFLC.in has listed N … since 2012; latest listed 13 Dec 2026." */
function historyLine(h: OutageHistory, code: string, lang: Lang): string {
  const rows = historyFor(h, code);
  const latest = rows.find((r) => r[3])?.[3];
  return `${TXT.stateHistory(rows.length, stateName(code, lang))}${latest ? ` (${TXT.latest} ${formatDate(latest, lang)})` : ''}.`;
}

/** A small bar chart: one bar per year, the count above it, the year (2 digits) below. */
function barsSvg(pairs: [string, number][], label: string): string {
  if (!pairs.length) return '';
  const W = 320;
  const H = 92;
  const top = 12;
  const base = 76;
  const max = Math.max(1, ...pairs.map((p) => p[1]));
  const bw = W / pairs.length;
  const bars = pairs
    .map(([y, v], i) => {
      const h = Math.round(((base - top) * v) / max);
      const x = i * bw + bw * 0.15;
      const cx = i * bw + bw / 2;
      return `<g><title>${esc(y)}: ${v}</title>
        <rect class="net-bar" x="${x.toFixed(1)}" y="${base - h}" width="${(bw * 0.7).toFixed(1)}" height="${Math.max(h, v ? 1 : 0)}" rx="1.5"></rect>
        ${v ? `<text class="net-bar__v" x="${cx.toFixed(1)}" y="${base - h - 3}">${v}</text>` : ''}
        <text class="net-bar__y" x="${cx.toFixed(1)}" y="${H - 4}">${esc(`'${y.slice(-2)}`)}</text></g>`;
    })
    .join('');
  const aria = `${label}: ${pairs.map(([y, v]) => `${y} ${v}`).join(', ')}`;
  return `<svg class="net-bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">${bars}</svg>`;
}

// ---------- traffic helpers

const istDay = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric' });
const istHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' });

/** The 7-day line: relative traffic, the verified dips shaded, a tick at each midnight (India time). */
function trafficSvg(tr: Traffic): string {
  const pts = tr.points;
  const W = 320;
  const top = 4;
  const base = 48;
  const H = 64;
  const t0 = Date.parse(pts[0][0]);
  const t1 = Date.parse(pts[pts.length - 1][0]);
  const span = Math.max(1, t1 - t0);
  const x = (iso: string | number) => (((typeof iso === 'number' ? iso : Date.parse(iso)) - t0) / span) * W;
  const y = (v: number) => base - Math.max(0, Math.min(1, v)) * (base - top);
  const line = pts.map(([tm, v]) => `${x(tm).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const dips = tr.dips
    .map((dp) => {
      const a = Math.max(0, x(dp.start));
      const b = Math.min(W, x(dp.end ?? t1));
      return b > a - 1 ? `<rect class="net-tr__dip" x="${a.toFixed(1)}" y="${top}" width="${Math.max(2, b - a).toFixed(1)}" height="${base - top}"></rect>` : '';
    })
    .join('');
  const ticks: string[] = [];
  for (const [tm] of pts) {
    if (istHour.format(new Date(tm)) !== '00') continue;
    const tx = x(tm);
    ticks.push(`<line class="net-tr__tick" x1="${tx.toFixed(1)}" x2="${tx.toFixed(1)}" y1="${top}" y2="${base}"></line>`);
    if (tx < W - 24) ticks.push(`<text class="net-tr__lbl" x="${(tx + 3).toFixed(1)}" y="${H - 4}">${esc(istDay.format(new Date(tm)))}</text>`);
  }
  return `<svg class="net-tr" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${TXT.trafficTitle}. ${tr.dips.length ? `${tr.dips.length} verified dip(s).` : TXT.noDips}`)}">
    ${dips}${ticks.join('')}<line class="net-tr__base" x1="0" x2="${W}" y1="${base}" y2="${base}"></line>
    <polyline class="net-tr__line" points="${line}"></polyline></svg>`;
}

function dipText(dp: TrafficDip, lang: Lang): string {
  const who = dp.network ?? dp.region ?? TXT.dipAll;
  return `${who}: ${formatTime(dp.start, lang)}${dp.end ? ` – ${formatTime(dp.end, lang)}` : ` (${TXT.ongoing.toLowerCase()})`}`;
}

function trafficHtml(d: OutageData, lang: Lang): string {
  const tr = d.traffic;
  let body: string;
  if (!tr || !tr.points?.length) body = `<p class="livemap__netnone">${esc(TXT.trafficNone)}</p>`;
  else {
    const dips = tr.dips.length
      ? `<p class="livemap__netsub">${esc(TXT.dipsTitle)}</p><ul class="net-dips">${tr.dips.map((dp) => `<li>${esc(dipText(dp, lang))}</li>`).join('')}</ul>`
      : `<p class="livemap__netnone">${esc(TXT.noDips)}</p>`;
    body = `${trafficSvg(tr)}
      ${tr.ok ? '' : `<p class="livemap__netfail">${esc(TXT.trafficOld)} ${esc(formatTime(tr.checkedAt, lang))}.</p>`}
      ${dips}
      <p class="netc__note">${esc(TXT.trafficNote)} ${ext(CF_TRAFFIC_URL, 'Cloudflare Radar')}</p>`;
  }
  return `<details class="livemap__netbox" open><summary>${esc(TXT.trafficTitle)}</summary>${body}</details>`;
}

function historyHtml(h: OutageHistory | null): string {
  if (!h?.yearTotals?.length) return '';
  const total = h.total ?? h.yearTotals.reduce((n, p) => n + p[1], 0);
  const top = (h.topStates ?? []).slice(0, 5).map(([s, n]) => `${esc(s)} ${n}`).join(' · ');
  return `<details class="livemap__netbox" open><summary>${esc(TXT.historyTitle)}: ${total}</summary>
    ${barsSvg(h.yearTotals, TXT.historyTitle)}
    ${top ? `<p class="livemap__netsub">${esc(TXT.topStates)}: ${top}</p>` : ''}
    <p class="netc__note">${esc(TXT.historyNote)} ${ext(h.source.url, h.source.name)} (<a href="${esc(safeUrl(h.source.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(h.licence)}</a>)</p>
  </details>`;
}

function popHtml(title: string, events: OutageEvent[], d: OutageData, lang: Lang, hist: string): string {
  return `
    <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
    <h3>${esc(title)}</h3>
    <div class="netc-list">${[...events].sort((a, b) => STATE_RANK[stateOf(a)] - STATE_RANK[stateOf(b)]).map((e) => eventHtml(e, d, lang)).join('')}</div>
    ${hist ? `<p class="netc__hist">${esc(hist)}</p>` : ''}
    <p class="netc__note">${esc(TXT.noCause)}</p>`;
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
  let history: OutageHistory | null = null;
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
      const label = `${stateName(code, lang)}: ${STATE_TXT[st]}`;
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
      <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="lg-net-on" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(TXT.legendOn)}</li>
      <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="lg-net-off" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(TXT.legendOff)}</li>
      <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="lg-net-old" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(TXT.legendOld)}</li>
    </ul>`);
    const fresh = list.filter((e) => stateOf(e) !== 'old');
    if (!fresh.length) parts.push(`<p class="livemap__netnone">${esc(TXT.none)}</p>`);
    else if (!fresh.some((e) => e.states.length)) parts.push(`<p class="livemap__netnone">${esc(TXT.noState)}</p>`);
    if (notices.length) {
      parts.push(`<div class="livemap__netnat"><strong>${esc(TXT.nationalTitle)}</strong>
        ${notices.map((e) => `<button type="button" class="livemap__netrow" data-net-id="${esc(e.id)}">
          <span class="netc__st netc__st--${stateOf(e)}">${esc(STATE_TXT[stateOf(e)])}</span>
          ${esc(placeTitle(e, lang))}${e.network && e.source === 'cloudflare' ? ` (${esc(e.network)})` : ''}${e.start ? ` · ${esc(formatTime(e.start, lang))}` : e.listedOn ? ` · ${esc(formatDate(e.listedOn, lang))}` : ''} · ${esc(sourceName(e, d))}</button>`).join('')}
      </div>`);
    }
    parts.push(trafficHtml(d, lang));
    parts.push(historyHtml(history));
    const srcs = d.sources.map((s) => `${ext(s.url, s.name)} (<a href="${esc(safeUrl(s.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(s.licence)}</a>)${s.ok ? '' : ` <span class="livemap__netfail">${esc(TXT.notChecked)}</span>`}`);
    parts.push(`<p class="livemap__netsrc">${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${TXT.sources}: ${srcs.join(' · ')} · ${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}. ${esc(TXT.windowNote)}</p>`);
    return parts.join('');
  }

  panel.addEventListener('click', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-net-id]');
    if (!row || !data) return;
    const ev = data.events.find((x) => x.id === row.dataset.netId);
    if (ev) {
      ctx.openPop(popHtml(placeTitle(ev, lang), [ev], data, lang, ''), null);
      section.querySelector('#india-map, .livemap__stage')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });

  return {
    sync() {
      panel.hidden = !layerOn.internet;
      if (!layerOn.internet || requested) return;
      requested = true;
      panel.innerHTML = `<p class="livemap__netnone">${esc(TXT.loading)}</p>`;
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
          panel.innerHTML = `<p class="livemap__netnone">${esc(TXT.loadError)}</p>`;
        });
      // The history is a second, larger file: the panel redraws when it arrives. Its failure only hides the chart.
      loadOutageHistory()
        .then((h) => {
          history = h;
          if (data && section.isConnected) panel.innerHTML = panelHtml(data, current(data));
        })
        .catch((err) => console.error(err));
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
      ctx.openPop(popHtml(stateName(code, lang), evs, data, lang, history ? historyLine(history, code, lang) : ''), group.querySelector(`.net-st[data-net="${CSS.escape(code)}"]`));
      return true;
    },
    tip(target) {
      const code = target.closest('[data-net]')?.getAttribute('data-net');
      const evs = code ? byState.get(code) : undefined;
      if (!code || !evs) return '';
      return `<strong>${esc(stateName(code, lang))}</strong><span>${TXT.layerName}: ${esc(STATE_TXT[topState(evs)])}</span>`;
    },
  };
}

// ---------- state page panel

/**
 * State pages: the state's internet shutdowns and outages of the last 7 days, the SFLC.in entries of
 * the last 12 months, and one summary line for the older history. Fills `[data-sd-net]` (stateDash.ts).
 * Stays hidden when the state has nothing in the last 12 months.
 */
export function fillNetStateDash(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-net]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  const name = stateName(code, lang);
  Promise.all([loadOutageHistory(), loadOutages().catch(() => null)])
    .then(([h, d]) => {
      if (!panel.isConnected) return;
      const rows = historyFor(h, code);
      const since = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
      const recentRows = rows.filter((r) => r[3] && r[3] >= since);
      const evs = d ? current(d).filter((e) => e.states.includes(code)) : [];
      if (!evs.length && !recentRows.length) return; // nothing recent: the panel stays hidden
      const now = evs.length
        ? `<ul class="net-sd__now">${evs
            .sort((a, b) => STATE_RANK[stateOf(a)] - STATE_RANK[stateOf(b)])
            .map((e) => `<li><span class="netc__st netc__st--${stateOf(e)}">${esc(STATE_TXT[stateOf(e)])}</span>
              ${esc(e.kind === 'shutdown' ? TXT.kindShutdown : TXT.kindOutage)}${e.places ? ` · ${esc(e.places)}` : ''}${e.start ? ` · ${esc(formatTime(e.start, lang))}` : e.listedOn ? ` · ${esc(formatDate(e.listedOn, lang))}` : ''}
              ${ext(e.url, sourceName(e, d!))}</li>`)
            .join('')}</ul>`
        : `<p class="net-sd__calm">${esc(TXT.sdNow(name))}</p>`;
      const recent = recentRows
        .slice(0, 5)
        .map((r) => `<li>${esc(formatDate(r[3]!, lang))}${r[4] ? ` · ${esc(r[4])}` : ''}${r[5] ? ` · ${esc(r[5])}` : ''}</li>`)
        .join('');
      // The older history in one line: the total since 2012 and the busiest year.
      const perYear = new Map<string, number>();
      for (const r of rows) if (r[3]) perYear.set(r[3].slice(0, 4), (perYear.get(r[3].slice(0, 4)) ?? 0) + 1);
      const busiest = [...perYear].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0];
      const summary = `${TXT.stateHistory(rows.length, name)}${busiest && rows.length > 1 ? `; most in ${busiest[0]} (${busiest[1]})` : ''}.`;
      panel.innerHTML = `
        <header class="panel__head"><h2 id="sd-net">${esc(TXT.sdTitle)}</h2>
          <span class="wpanel__count">${recentRows.length}</span></header>
        <div class="panel__body net-sd">
          ${now}
          ${recent ? `<p class="livemap__netsub">${esc(TXT.sdRecent)}</p><ul class="net-sd__recent">${recent}</ul>` : ''}
          <p class="net-sd__hist">${esc(summary)}</p>
          ${h.complete || !h.total ? '' : `<p class="sdash__note">${esc(TXT.partial(h.rows.length, h.total))}</p>`}
          <p class="sdash__note">${esc(TXT.sdNote)} ${esc(TXT.noCause)}</p>
          <p class="sdash__src">${ext(SFLC_URL, h.source.name)} (<a href="${esc(safeUrl(h.source.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(h.licence)}</a>)${d ? ` · ${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}` : ''}</p>
        </div>`;
      panel.hidden = false;
    })
    .catch((err) => console.error(err));
}
