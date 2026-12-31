import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { geoMercator, geoPath, type GeoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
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
  /** One line per big mobile company (Cloudflare netflows filtered by its AS numbers), each relative to itself. */
  networks?: { id: string; name: string; asns: number[]; points: [string, number][] }[];
}

/** A Cloudflare-confirmed outage in India over the last 12 months (its own words and labels). */
export interface PastOutage {
  id: string;
  start: string | null;
  end: string | null;
  scope: string | null;
  states: string[];
  networks: string[];
  type: string | null;
  cause: string | null;
  text: string;
  url: string | null;
}

/** outages-traffic.json: Cloudflare extras. One relative line per state (values hourly from `start`),
 *  the confirmed outages of the last 12 months, and the speed-test summary. Each part may be missing. */
export interface StateTraffic {
  sample: boolean;
  generatedAt?: string;
  start?: string;
  stepMinutes?: number;
  note?: string;
  states?: Record<string, { name: string; geoId: string; values: (number | null)[] }>;
  past?: { checkedAt: string; items: PastOutage[] };
  quality?: { checkedAt: string; download: number | null; upload: number | null; latency: number | null; latencyLoaded: number | null; jitter: number | null; from: string | null; to: string | null };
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

/** [id, state code or null, state as written, date listed (YYYY-MM-DD), connection, nature, length in hours (null = none given; missing = not read yet)] */
export type HistoryRow = [number, string | null, string, string | null, string | null, string | null, (number | null)?, (string | null)?, (string | null)?];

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
  /** Prefix for the order paths in the rows (SFLC.in's address). */
  orderBase?: string;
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
  trafficLabel: 'Internet traffic, last 7 days',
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
  sdNote: 'Each line is one SFLC.in entry (date listed · districts · connection · nature · order, as SFLC.in gives them); one entry can cover several districts or days. The district map counts entries naming each district.',
  sdMore: 'Show on the map',
  alertMap: 'Map',
  byMonth: 'By month (the month each entry was listed)',
  orders: (n: number, all: number) => `${n} of ${all} entries link the official order (as a PDF on SFLC.in).`,
  share: 'Share on WhatsApp',
  shareText: (what: string) => `${what}: internet shutdowns in India listed by SFLC.in, on India Monitor`,
  pastTitle: (n: number) => `Outages confirmed by Cloudflare in India, last 12 months: ${n}`,
  pastNone: 'Cloudflare confirmed no outages in India in the last 12 months.',
  pastMore: (n: number) => `and ${n} more`,
  qualityLine: (dl: string, ul: string, lat: string) => `Speed tests on Cloudflare from India (median): download ${dl}, upload ${ul}, latency ${lat}.`,
  qualityNote: 'From people who ran Cloudflare’s speed test; not a survey of every connection.',
  districtsTitle: 'Districts named by SFLC.in, since 2012',
  districtsNote: (n: number) => `${n} district name${n === 1 ? '' : 's'} as SFLC.in wrote ${n === 1 ? 'it' : 'them'} could not be matched to our map:`,
  districtsLegend: 'Entries naming the district',
  mapNow: 'Last 7 days',
  mapHistory: 'Since 2012',
  mapLabel: 'Show on the map',
  allYears: 'All years',
  yearLabel: 'Year',
  histLegend: (year: string | null) => (year ? `Shutdowns listed in ${year}` : 'Shutdowns listed since 2012'),
  histNone: (year: string | null) => (year ? `No shutdowns listed in ${year}.` : 'No shutdowns listed.'),
  histCount: (n: number, name: string, year: string | null) => `${n === 0 ? 'No' : n} internet shutdown${n === 1 ? '' : 's'} listed by SFLC.in in ${name} ${year ? `in ${year}` : 'since 2012'}`,
  byConnection: 'Connection',
  byNature: 'Nature',
  lengthLine: (n: number, median: string, longest: string) => `Length (${n} entr${n === 1 ? 'y' : 'ies'} with one): typical ${median}, longest ${longest}`,
  lengthNote: 'Lengths are SFLC.in’s own figures; many entries give none.',
  trafficFor: 'Traffic for',
  allIndia: 'All of India',
  companies: 'Mobile companies',
  statesGroup: 'States',
  companyNote: 'Each line is relative to itself: the top is that network’s busiest hour of these 7 days.',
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

let trafficFile: Promise<StateTraffic> | null = null;
export function loadStateTraffic(): Promise<StateTraffic> {
  trafficFile ??= fetch('./data/outages-traffic.json', { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`outages-traffic.json: ${r.status}`);
    return r.json() as Promise<StateTraffic>;
  });
  trafficFile.catch(() => (trafficFile = null));
  return trafficFile;
}

/** A state's line as [time, value] points (missing hours left out). */
function statePoints(st: StateTraffic, code: string): [string, number][] {
  const s = st.states?.[code];
  if (!s || !st.start || !st.stepMinutes) return [];
  const t0 = Date.parse(st.start);
  const out: [string, number][] = [];
  s.values.forEach((v, i) => {
    if (v !== null && v !== undefined) out.push([new Date(t0 + i * st.stepMinutes! * 60000).toISOString(), v]);
  });
  return out;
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

/** A state's history rows, newest listed first (SFLC.in's numbers are not always in date order). */
function historyFor(h: OutageHistory, code: string): HistoryRow[] {
  return h.rows.filter((r) => r[1] === code).sort((a, b) => (b[3] ?? '').localeCompare(a[3] ?? '') || b[0] - a[0]);
}

/** One line for a state's card: "SFLC.in has listed N … since 2012; latest listed 13 Dec 2026." */
function historyLine(h: OutageHistory, code: string, lang: Lang): string {
  const rows = historyFor(h, code);
  const latest = rows.find((r) => r[3])?.[3];
  return `${TXT.stateHistory(rows.length, stateName(code, lang))}${latest ? ` (${TXT.latest} ${formatDate(latest, lang)})` : ''}.`;
}

/** "36 hours", or "12 days" from 3 days on. */
function fmtHours(h: number): string {
  if (h < 72) return `${Math.round(h)} hour${Math.round(h) === 1 ? '' : 's'}`;
  return `${Math.round(h / 24)} days`;
}

/** Counts by connection and nature, and the lengths, for a set of history rows. */
function breakdown(rows: HistoryRow[]) {
  const tally = (i: 4 | 5) => {
    const m = new Map<string, number>();
    for (const r of rows) {
      const k = r[i];
      if (k) m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m].sort((x, y) => y[1] - x[1]);
  };
  const withHours = rows.filter((r): r is HistoryRow & { 6: number } => typeof r[6] === 'number' && r[6] > 0).sort((x, y) => x[6] - y[6]);
  const median = withHours.length ? withHours[Math.floor((withHours.length - 1) / 2)][6] : null;
  const longest = withHours.length ? withHours[withHours.length - 1] : null;
  return { conn: tally(4), nature: tally(5), hoursCount: withHours.length, median, longest };
}

/** The breakdown as a few short lines (no state name when `oneState`). */
function breakdownHtml(rows: HistoryRow[], lang: Lang, oneState: boolean, cls: string): string {
  if (!rows.length) return '';
  const b = breakdown(rows);
  const list = (p: [string, number][]) => p.slice(0, 4).map(([k, n]) => `${esc(k)} ${n}`).join(' · ');
  const lines: string[] = [];
  if (b.conn.length) lines.push(`<strong>${TXT.byConnection}:</strong> ${list(b.conn)}`);
  if (b.nature.length) lines.push(`<strong>${TXT.byNature}:</strong> ${list(b.nature)}`);
  if (b.median !== null && b.longest) {
    const where = `${oneState ? '' : `${b.longest[1] ? stateName(b.longest[1], lang) : b.longest[2]}, `}${b.longest[3] ? formatDate(b.longest[3], lang) : ''}`;
    lines.push(`${esc(TXT.lengthLine(b.hoursCount, fmtHours(b.median), `${fmtHours(b.longest[6]!)} (${where})`))}`);
  }
  return lines.map((l) => `<p class="${cls}">${l}</p>`).join('');
}

/** A small bar chart: one bar per year, the count above it, the year (2 digits) below. Bars can be buttons. */
function barsSvg(pairs: [string, number][], label: string, pick?: { selected: string | null }, tick: (k: string) => string = (y) => `'${y.slice(-2)}`): string {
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
      const attrs = pick ? ` class="net-bar__g${pick.selected === y ? ' is-on' : ''}" data-net-year="${esc(y)}" tabindex="0" role="button" aria-pressed="${pick.selected === y}" aria-label="${esc(`${y}: ${v}`)}"` : '';
      return `<g${attrs}><title>${esc(y)}: ${v}</title>
        <rect class="net-bar__hit" x="${(i * bw).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${H}"></rect>
        <rect class="net-bar" x="${x.toFixed(1)}" y="${base - h}" width="${(bw * 0.7).toFixed(1)}" height="${Math.max(h, v ? 1 : 0)}" rx="1.5"></rect>
        ${v ? `<text class="net-bar__v" x="${cx.toFixed(1)}" y="${base - h - 3}">${v}</text>` : ''}
        <text class="net-bar__y" x="${cx.toFixed(1)}" y="${H - 4}">${esc(tick(y))}</text></g>`;
    })
    .join('');
  const aria = `${label}: ${pairs.map(([y, v]) => `${y} ${v}`).join(', ')}`;
  return `<svg class="net-bars" viewBox="0 0 ${W} ${H}" ${pick ? `aria-label="${esc(aria)}"` : `role="img" aria-label="${esc(aria)}"`}>${bars}</svg>`;
}

// ---------- traffic helpers

const istDay = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric' });
const istHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' });

/** The 7-day line: relative traffic, the verified dips shaded, a tick at each midnight (India time). */
function trafficSvg(pts: [string, number][], dipsIn: TrafficDip[], label: string): string {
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
  const dips = dipsIn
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
  return `<svg class="net-tr" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
    ${dips}${ticks.join('')}<line class="net-tr__base" x1="0" x2="${W}" y1="${base}" y2="${base}"></line>
    <polyline class="net-tr__line" points="${line}"></polyline></svg>`;
}

function dipText(dp: TrafficDip, lang: Lang): string {
  const who = dp.network ?? dp.region ?? TXT.dipAll;
  return `${who}: ${formatTime(dp.start, lang)}${dp.end ? ` – ${formatTime(dp.end, lang)}` : ` (${TXT.ongoing.toLowerCase()})`}`;
}

/** The traffic box: a chooser (all India, mobile companies, states) and the chosen line. */
function trafficHtml(d: OutageData, lang: Lang, sel: string, st: StateTraffic | null): string {
  const tr = d.traffic;
  let body: string;
  if (!tr || !tr.points?.length) body = `<p class="livemap__netnone">${esc(TXT.trafficNone)}</p>`;
  else {
    const nets = tr.networks ?? [];
    const stateCodes = st?.states ? Object.keys(st.states).sort((a, b) => stateName(a, lang).localeCompare(stateName(b, lang))) : [];
    const opt = (v: string, label: string) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(label)}</option>`;
    const chooser = nets.length || stateCodes.length
      ? `<label class="livemap__nettr"><span>${esc(TXT.trafficFor)}</span>
          <select data-net-tr>${opt('in', TXT.allIndia)}
            ${nets.length ? `<optgroup label="${esc(TXT.companies)}">${nets.map((n) => opt(`n:${n.id}`, n.name)).join('')}</optgroup>` : ''}
            ${stateCodes.length ? `<optgroup label="${esc(TXT.statesGroup)}">${stateCodes.map((c) => opt(`s:${c}`, stateName(c, lang))).join('')}</optgroup>` : ''}
          </select></label>`
      : '';
    let pts = tr.points;
    let dipsShown = tr.dips;
    let note: string = TXT.trafficNote;
    let label: string = TXT.allIndia;
    if (sel.startsWith('n:')) {
      const n = nets.find((x) => `n:${x.id}` === sel);
      if (n?.points.length) {
        pts = n.points;
        label = `${n.name} (AS${n.asns.join(', AS')})`;
        dipsShown = tr.dips.filter((dp) => dp.network && n.asns.some((a) => dp.network!.includes(`AS${a})`)));
        note = `${TXT.companyNote} ${TXT.trafficNote}`;
      }
    } else if (sel.startsWith('s:') && st) {
      const p = statePoints(st, sel.slice(2));
      if (p.length > 24) {
        pts = p;
        label = stateName(sel.slice(2), lang);
        dipsShown = [];
        note = `${st.note}`;
      }
    }
    const dips = sel === 'in'
      ? tr.dips.length
        ? `<p class="livemap__netsub">${esc(TXT.dipsTitle)}</p><ul class="net-dips">${tr.dips.map((dp) => `<li>${esc(dipText(dp, lang))}</li>`).join('')}</ul>`
        : `<p class="livemap__netnone">${esc(TXT.noDips)}</p>`
      : dipsShown.length
        ? `<p class="livemap__netsub">${esc(TXT.dipsTitle)}</p><ul class="net-dips">${dipsShown.map((dp) => `<li>${esc(dipText(dp, lang))}</li>`).join('')}</ul>`
        : '';
    body = `${chooser}${trafficSvg(pts, dipsShown, `${TXT.trafficLabel}: ${label}`)}
      ${sel === 'in' ? qualityHtml(st) : ''}
      ${tr.ok ? '' : `<p class="livemap__netfail">${esc(TXT.trafficOld)} ${esc(formatTime(tr.checkedAt, lang))}.</p>`}
      ${dips}
      <p class="netc__note">${esc(note)} ${ext(CF_TRAFFIC_URL, 'Cloudflare Radar')}</p>`;
  }
  return `<details class="livemap__netbox" open><summary>${esc(TXT.trafficTitle)}</summary>${body}</details>`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Entries per calendar month (the month each was listed), for the rows shown. */
function monthsSvg(rows: HistoryRow[]): string {
  const n = new Array<number>(12).fill(0);
  for (const r of rows) if (r[3]) n[Number(r[3].slice(5, 7)) - 1]++;
  if (!n.some(Boolean)) return '';
  return `<p class="livemap__netsub">${esc(TXT.byMonth)}</p>${barsSvg(MONTHS.map((m, i) => [m, n[i]]), TXT.byMonth, undefined, (m) => m.slice(0, 1))}`;
}

/** The order PDF of a history row, as a full SFLC.in address, or null. */
function orderUrl(h: OutageHistory, r: HistoryRow): string | null {
  return r[7] ? `${h.orderBase ?? 'https://internetshutdowns.in'}${r[7]}` : null;
}

/** The page address for a map view (kept in ?net=…; the hash route is left alone). */
function viewUrl(mode: MapMode): string {
  const u = new URL(location.href);
  if (mode.kind === 'hist') u.searchParams.set('net', mode.year ?? 'all');
  else u.searchParams.delete('net');
  return u.href;
}

/** The view a shared link asks for: ?net=all (since 2012) or ?net=2019 (one year). */
export function sharedNetView(): MapMode | null {
  const v = new URLSearchParams(location.search).get('net');
  if (!v) return null;
  if (v === 'all') return { kind: 'hist', year: null };
  return /^(20\d\d)$/.test(v) ? { kind: 'hist', year: v } : null;
}

function shareHtml(mode: MapMode, total: number): string {
  const what = mode.kind === 'hist' && mode.year ? `${mode.year}: ${total}` : `Since 2012: ${total}`;
  const text = `${TXT.shareText(what)} ${viewUrl(mode.kind === 'hist' ? mode : { kind: 'hist', year: null })}`;
  return `<a class="net-share" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener noreferrer">${esc(TXT.share)}</a>`;
}

/** Cloudflare's confirmed outages of the last 12 months, newest first (8 shown, the rest counted). */
function pastHtml(st: StateTraffic | null, lang: Lang): string {
  const p = st?.past;
  if (!p) return '';
  const items = p.items ?? [];
  const li = items.slice(0, 8).map((o) => {
    const where = o.scope || (o.networks.length ? o.networks.join(', ') : 'India');
    const cause = o.cause ? ` · ${CAUSE_NAME[o.cause] ?? o.cause}` : '';
    const when = o.start ? formatDate(o.start.slice(0, 10), lang) : '';
    return `<li>${esc(when)} · ${esc(where)}${esc(cause)}${o.url ? ` ${ext(o.url, 'Source')}` : ''}</li>`;
  }).join('');
  return `<details class="livemap__netbox"><summary>${esc(items.length ? TXT.pastTitle(items.length) : TXT.pastNone)}</summary>
    ${items.length ? `<ul class="net-dips">${li}${items.length > 8 ? `<li>${esc(TXT.pastMore(items.length - 8))}</li>` : ''}</ul>` : ''}
    <p class="netc__note">${esc(TXT.noCause)} ${ext('https://radar.cloudflare.com/outage-center', 'Cloudflare Radar Outage Center')}</p></details>`;
}

function qualityHtml(st: StateTraffic | null): string {
  const q = st?.quality;
  if (!q || (q.download === null && q.latency === null)) return '';
  const f = (v: number | null, u: string) => (v === null ? '–' : `${v} ${u}`);
  return `<p class="livemap__netbd">${esc(TXT.qualityLine(f(q.download, 'Mbps'), f(q.upload, 'Mbps'), f(q.latency, 'ms')))} <span class="netc__note">${esc(TXT.qualityNote)}</span></p>`;
}

/** Map mode: the last 7 days, or the history (all years or one year). */
type MapMode = { kind: 'now' } | { kind: 'hist'; year: string | null };

function historyHtml(h: OutageHistory | null, mode: MapMode, lang: Lang): string {
  if (!h?.yearTotals?.length) return '';
  const total = h.total ?? h.yearTotals.reduce((n, p) => n + p[1], 0);
  const year = mode.kind === 'hist' ? mode.year : null;
  const top = (h.topStates ?? []).slice(0, 5).map(([s, n]) => `${esc(s)} ${n}`).join(' · ');
  const rows = year ? h.rows.filter((r) => r[3]?.startsWith(year)) : h.rows;
  const years = h.yearTotals.map((p) => p[0]);
  return `<details class="livemap__netbox" open><summary>${esc(TXT.historyTitle)}: ${total}</summary>
    <div class="livemap__netmode" role="group" aria-label="${esc(TXT.mapLabel)}">
      <span>${esc(TXT.mapLabel)}:</span>
      <button type="button" data-net-mode="now" aria-pressed="${mode.kind === 'now'}">${esc(TXT.mapNow)}</button>
      <button type="button" data-net-mode="hist" aria-pressed="${mode.kind === 'hist'}">${esc(TXT.mapHistory)}</button>
      <label><span class="visually-hidden">${esc(TXT.yearLabel)}</span><select data-net-year-sel aria-label="${esc(TXT.yearLabel)}">
        <option value=""${!year ? ' selected' : ''}>${esc(TXT.allYears)}</option>
        ${years.map((y) => `<option value="${esc(y)}"${y === year ? ' selected' : ''}>${esc(y)}</option>`).join('')}
      </select></label>
    </div>
    ${barsSvg(h.yearTotals, TXT.historyTitle, { selected: year })}
    ${year ? `<p class="livemap__netsub">${esc(TXT.histLegend(year))}: ${rows.length}</p>` : top ? `<p class="livemap__netsub">${esc(TXT.topStates)}: ${top}</p>` : ''}
    ${breakdownHtml(rows, lang, false, 'livemap__netbd')}
    ${monthsSvg(rows)}
    ${rows.some((r) => r[7]) ? `<p class="livemap__netbd">${esc(TXT.orders(rows.filter((r) => r[7]).length, rows.length))}</p>` : ''}
    <p class="livemap__netshare">${shareHtml(mode, year ? rows.length : total)}</p>
    <p class="netc__note">${esc(TXT.historyNote)} ${esc(TXT.lengthNote)} ${ext(h.source.url, h.source.name)} (<a href="${esc(safeUrl(h.source.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(h.licence)}</a>)</p>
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

/** The card of a state in the history view: its count, breakdown and latest entries. */
function histPopHtml(h: OutageHistory, code: string, year: string | null, lang: Lang): string {
  const all = historyFor(h, code);
  const rows = year ? all.filter((r) => r[3]?.startsWith(year)) : all;
  const latest = rows.slice(0, 3).map((r) => {
    const o = orderUrl(h, r);
    return `<li>${r[3] ? esc(formatDate(r[3], lang)) : ''}${r[8] ? ` · ${esc(r[8])}` : ''}${r[4] ? ` · ${esc(r[4])}` : ''}${r[5] ? ` · ${esc(r[5])}` : ''}${typeof r[6] === 'number' ? ` · ${esc(fmtHours(r[6]))}` : ''}${o ? ` · ${ext(o, TXT.order)}` : ''}</li>`;
  }).join('');
  return `
    <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
    <h3>${esc(stateName(code, lang))}</h3>
    <p class="netc__hist">${esc(TXT.histCount(rows.length, stateName(code, lang), year))}.</p>
    ${breakdownHtml(rows, lang, true, 'netc__bd')}
    ${latest ? `<ul class="netc__latest">${latest}</ul>` : ''}
    <p class="netc__note">${esc(TXT.historyNote)} ${esc(TXT.noCause)}</p>
    <div class="pop__meta">${ext(h.source.url, h.source.name)}</div>`;
}

/** History shading classes: 5 steps, fixed so all-years and one-year maps read the same way each time. */
const HIST_STEPS_ALL = [1, 5, 15, 50, 150];
const HIST_STEPS_YEAR = [1, 2, 4, 10, 30];
function histStep(n: number, year: string | null): number {
  const steps = year ? HIST_STEPS_YEAR : HIST_STEPS_ALL;
  let k = 0;
  for (let i = 0; i < steps.length; i++) if (n >= steps[i]) k = i + 1;
  return k;
}
function histLegendHtml(year: string | null): string {
  const steps = year ? HIST_STEPS_YEAR : HIST_STEPS_ALL;
  const label = (i: number) => (i === steps.length - 1 ? `${steps[i]}+` : steps[i + 1] - 1 === steps[i] ? `${steps[i]}` : `${steps[i]}–${steps[i + 1] - 1}`);
  return `<ul aria-label="${esc(TXT.histLegend(year))}"><li><strong>${esc(TXT.histLegend(year))}:</strong></li>${steps
    .map((_, i) => `<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="net-h net-h--${i + 1}" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(label(i))}</li>`)
    .join('')}</ul>`;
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
  let stTraffic: StateTraffic | null = null;
  let byState = new Map<string, OutageEvent[]>();
  let histCounts = new Map<string, number>();
  let requested = false;
  let lastScale = 1;
  let mode: MapMode = sharedNetView() ?? { kind: 'now' };
  let trSel = 'in';

  function draw(d: OutageData) {
    const list = current(d);
    byState = new Map();
    for (const e of list) for (const c of e.states) byState.set(c, [...(byState.get(c) ?? []), e]);
    const shapes: string[] = [];
    const icons: string[] = [];
    if (mode.kind === 'hist' && history) {
      // History view: every state shaded by how many shutdowns SFLC.in has listed there (all years or one).
      const year = mode.year;
      histCounts = new Map();
      for (const r of history.rows) if (r[1] && (!year || r[3]?.startsWith(year))) histCounts.set(r[1], (histCounts.get(r[1]) ?? 0) + 1);
      for (const f of features) {
        const code = f.properties.code;
        const n = histCounts.get(code) ?? 0;
        if (!n) continue;
        const label = `${stateName(code, lang)}: ${n}`;
        shapes.push(`<path class="net-h net-h--${histStep(n, year)}" d="${path(f) ?? ''}" data-net="${esc(code)}" tabindex="0" role="button" aria-label="${esc(label)}"></path>`);
      }
      group.innerHTML = shapes.join('');
    } else {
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
    }
    renderPanel();
  }

  function renderPanel() {
    if (!data) return;
    // Keep the open/closed state of the boxes and the focus across a redraw.
    const open = [...panel.querySelectorAll('details')].map((x) => x.open);
    const focusKey = (document.activeElement as HTMLElement | null)?.closest('[data-net-mode],[data-net-year],[data-net-year-sel],[data-net-tr]');
    const fk = focusKey ? (['data-net-mode', 'data-net-year', 'data-net-year-sel', 'data-net-tr'].map((a) => (focusKey.hasAttribute(a) ? `[${a}${focusKey.getAttribute(a) ? `="${focusKey.getAttribute(a)}"` : ''}]` : '')).join('')) : '';
    panel.innerHTML = panelHtml(data, current(data));
    panel.querySelectorAll('details').forEach((x, i) => {
      if (open[i] === false) x.open = false;
    });
    if (fk) panel.querySelector<HTMLElement>(fk)?.focus();
  }

  function panelHtml(d: OutageData, list: OutageEvent[]): string {
    const notices = list.filter((e) => !e.states.length);
    const parts: string[] = [];
    if (mode.kind === 'hist') parts.push(histLegendHtml(mode.year));
    else
      parts.push(`<ul>
      <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="lg-net-on" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(TXT.legendOn)}</li>
      <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="lg-net-off" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(TXT.legendOff)}</li>
      <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="lg-net-old" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(TXT.legendOld)}</li>
    </ul>`);
    const fresh = list.filter((e) => stateOf(e) !== 'old');
    if (mode.kind === 'hist') {
      if (!histCounts.size) parts.push(`<p class="livemap__netnone">${esc(TXT.histNone(mode.year))}</p>`);
    } else if (!fresh.length) parts.push(`<p class="livemap__netnone">${esc(TXT.none)}</p>`);
    else if (!fresh.some((e) => e.states.length)) parts.push(`<p class="livemap__netnone">${esc(TXT.noState)}</p>`);
    if (notices.length && mode.kind === 'now') {
      parts.push(`<div class="livemap__netnat"><strong>${esc(TXT.nationalTitle)}</strong>
        ${notices.map((e) => `<button type="button" class="livemap__netrow" data-net-id="${esc(e.id)}">
          <span class="netc__st netc__st--${stateOf(e)}">${esc(STATE_TXT[stateOf(e)])}</span>
          ${esc(placeTitle(e, lang))}${e.network && e.source === 'cloudflare' ? ` (${esc(e.network)})` : ''}${e.start ? ` · ${esc(formatTime(e.start, lang))}` : e.listedOn ? ` · ${esc(formatDate(e.listedOn, lang))}` : ''} · ${esc(sourceName(e, d))}</button>`).join('')}
      </div>`);
    }
    parts.push(trafficHtml(d, lang, trSel, stTraffic));
    parts.push(pastHtml(stTraffic, lang));
    parts.push(historyHtml(history, mode, lang));
    const srcs = d.sources.map((s) => `${ext(s.url, s.name)} (<a href="${esc(safeUrl(s.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(s.licence)}</a>)${s.ok ? '' : ` <span class="livemap__netfail">${esc(TXT.notChecked)}</span>`}`);
    parts.push(`<p class="livemap__netsrc">${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${TXT.sources}: ${srcs.join(' · ')} · ${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}. ${esc(TXT.windowNote)}</p>`);
    return parts.join('');
  }

  function setMode(m: MapMode) {
    mode = m;
    // Keep the view in the address, so it can be copied or shared (the hash route is not touched).
    try {
      window.history.replaceState(window.history.state, '', viewUrl(m));
    } catch {
      /* some embedded views do not allow it */
    }
    if (data) {
      draw(data);
      ctx.onDrawn();
    }
  }

  panel.addEventListener('click', (e) => {
    const el = e.target as Element;
    const m = el.closest<HTMLElement>('[data-net-mode]');
    if (m) {
      setMode(m.dataset.netMode === 'hist' ? { kind: 'hist', year: mode.kind === 'hist' ? mode.year : null } : { kind: 'now' });
      return;
    }
    const bar = el.closest('[data-net-year]');
    if (bar) {
      const y = bar.getAttribute('data-net-year')!;
      setMode({ kind: 'hist', year: mode.kind === 'hist' && mode.year === y ? null : y });
      return;
    }
    const row = el.closest<HTMLElement>('[data-net-id]');
    if (!row || !data) return;
    const ev = data.events.find((x) => x.id === row.dataset.netId);
    if (ev) {
      ctx.openPop(popHtml(placeTitle(ev, lang), [ev], data, lang, ''), null);
      section.querySelector('#india-map, .livemap__stage')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });
  panel.addEventListener('keydown', (e) => {
    const bar = (e.target as Element).closest('[data-net-year]');
    if (bar && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      (bar as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }
  });
  panel.addEventListener('change', (e) => {
    const el = e.target as HTMLSelectElement;
    if (el.matches('[data-net-year-sel]')) setMode({ kind: 'hist', year: el.value || null });
    else if (el.matches('[data-net-tr]')) {
      trSel = el.value;
      renderPanel();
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
      // The history and the state traffic are extra files: the panel redraws when each arrives. A failure only hides that part.
      loadOutageHistory()
        .then((h) => {
          history = h;
          if (!section.isConnected) return;
          // A shared link may open on the history view: the map can only shade it once the history is here.
          if (mode.kind === 'hist' && data) {
            draw(data);
            ctx.onDrawn();
          } else renderPanel();
        })
        .catch((err) => console.error(err));
      loadStateTraffic()
        .then((st) => {
          stTraffic = st;
          if (section.isConnected) renderPanel();
        })
        .catch(() => {
          /* no state lines yet: the chooser shows the rest */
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
      if (mode.kind === 'hist') {
        if (!history || !histCounts.has(code)) return false;
        ctx.openPop(histPopHtml(history, code, mode.year, lang), group.querySelector(`.net-h[data-net="${CSS.escape(code)}"]`));
        return true;
      }
      const evs = byState.get(code);
      if (!evs) return false;
      ctx.openPop(popHtml(stateName(code, lang), evs, data, lang, history ? historyLine(history, code, lang) : ''), group.querySelector(`.net-st[data-net="${CSS.escape(code)}"]`));
      return true;
    },
    tip(target) {
      const code = target.closest('[data-net]')?.getAttribute('data-net');
      if (!code) return '';
      if (mode.kind === 'hist') {
        const n = histCounts.get(code);
        return n ? `<strong>${esc(stateName(code, lang))}</strong><span>${esc(TXT.histCount(n, stateName(code, lang), mode.year).replace(` in ${stateName(code, lang)}`, ''))}</span>` : '';
      }
      const evs = byState.get(code);
      if (!evs) return '';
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
  Promise.all([loadOutageHistory(), loadOutages().catch(() => null), loadStateTraffic().catch(() => null), loadDistricts().catch(() => null)])
    .then(([h, d, st, dist]) => {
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
        .map((r) => {
          const o = orderUrl(h, r);
          return `<li>${esc(formatDate(r[3]!, lang))}${r[8] ? ` · ${esc(r[8])}` : ''}${r[4] ? ` · ${esc(r[4])}` : ''}${r[5] ? ` · ${esc(r[5])}` : ''}${o ? ` · ${ext(o, TXT.order)}` : ''}</li>`;
        })
        .join('');
      // The older history in one line: the total since 2012 and the busiest year.
      const perYear = new Map<string, number>();
      for (const r of rows) if (r[3]) perYear.set(r[3].slice(0, 4), (perYear.get(r[3].slice(0, 4)) ?? 0) + 1);
      const busiest = [...perYear].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0];
      const b = breakdown(rows);
      const summary = `${TXT.stateHistory(rows.length, name)}${busiest && rows.length > 1 ? `; most in ${busiest[0]} (${busiest[1]})` : ''}${b.median !== null ? `; typical length ${fmtHours(b.median)}` : ''}.`;
      // The state's traffic line (Cloudflare), when Cloudflare has one for it.
      const pts = st ? statePoints(st, code) : [];
      const traffic = pts.length > 24 ? `<p class="livemap__netsub">${esc(`${TXT.trafficTitle.replace("India's", `${name}'s`)}`)}</p>${trafficSvg(pts, [], `${TXT.trafficLabel}: ${name}`)}<p class="sdash__note">${esc(st!.note)} ${ext(CF_TRAFFIC_URL, 'Cloudflare Radar')}</p>` : '';
      panel.innerHTML = `
        <header class="panel__head"><h2 id="sd-net">${esc(TXT.sdTitle)}</h2>
          <span class="wpanel__count">${recentRows.length}</span></header>
        <div class="panel__body net-sd">
          ${now}
          ${recent ? `<p class="livemap__netsub">${esc(TXT.sdRecent)}</p><ul class="net-sd__recent">${recent}</ul>` : ''}
          <p class="net-sd__hist">${esc(summary)}</p>
          ${dist ? districtMapHtml(rows, code, dist) : ''}
          ${traffic}
          ${h.complete || !h.total ? '' : `<p class="sdash__note">${esc(TXT.partial(h.rows.length, h.total))}</p>`}
          <p class="sdash__note">${esc(TXT.sdNote)} ${esc(TXT.noCause)}</p>
          <p class="sdash__src">${ext(SFLC_URL, h.source.name)} (<a href="${esc(safeUrl(h.source.licenceUrl))}" target="_blank" rel="noopener noreferrer">${esc(h.licence)}</a>)${d ? ` · ${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}` : ''}</p>
        </div>`;
      panel.hidden = false;
    })
    .catch((err) => console.error(err));
}

// ---------- districts on the state page

interface DistrictsFile {
  labels: [string, string, number, number][];
  topo: Topology;
}
let distFile: Promise<DistrictsFile> | null = null;
function loadDistricts(): Promise<DistrictsFile> {
  distFile ??= fetch('./data/india-districts.json').then((r) => {
    if (!r.ok) throw new Error(`india-districts.json: ${r.status}`);
    return r.json() as Promise<DistrictsFile>;
  });
  distFile.catch(() => (distFile = null));
  return distFile;
}

const normName = (v: string) => v.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)/g, '').replace(/\b(district|dist)\b/g, '').replace(/[^a-z]/g, '');

/** SFLC.in spellings that differ from our map's names (older spellings, or a place inside a district). Only sure cases. */
const DIST_ALIAS: Record<string, [string, string]> = {
  'JK|shupiyan': ['JK', 'Shopiyan'], 'JK|shopian': ['JK', 'Shopiyan'], 'JK|baramula': ['JK', 'Baramulla'], 'JK|badgam': ['JK', 'Budgam'],
  'JK|bandipore': ['JK', 'Bandipora'], 'JK|poonch': ['JK', 'Punch'], 'JK|leh': ['LA', 'Leh'], 'JK|kargil': ['LA', 'Kargil'],
  'RJ|jhunjhunun': ['RJ', 'Jhunjhunu'], 'RJ|jalor': ['RJ', 'Jalore'], 'RJ|chittaurgarh': ['RJ', 'Chittorgarh'], 'RJ|dhaulpur': ['RJ', 'Dholpur'],
  'AR|itanagar': ['AR', 'Papum Pare'], 'PB|sahibzadaajitsinghnagar': ['PB', 'S.A.S. Nagar'], 'PB|firozpur': ['PB', 'Ferozepur'],
  'PB|srimuktasahib': ['PB', 'Sri Muktsar Sahib'], 'PB|muktsar': ['PB', 'Sri Muktsar Sahib'], 'GJ|mahesana': ['GJ', 'Mehsana'],
  'GJ|panchmahals': ['GJ', 'Panchmahal'], 'GJ|ahmadabad': ['GJ', 'Ahmedabad'], 'GJ|dohad': ['GJ', 'Dahod'], 'GJ|kachchh': ['GJ', 'Kutch'],
  'GJ|thedangs': ['GJ', 'Dang'], 'TR|unakoti': ['TR', 'Unokoti'], 'TR|dhalal': ['TR', 'Dhalai'], 'TS|asifabad': ['TS', 'Komaram Bheem'],
};

/** Counts per district of the state (map index → entries), and the names that could not be matched. */
function districtCounts(rows: HistoryRow[], code: string, dist: DistrictsFile): { counts: Map<number, number>; unmatched: Map<string, number> } {
  const index = new Map(dist.labels.map(([name, st], i) => [`${st}|${normName(name)}`, i]));
  const delhi = dist.labels.findIndex(([, st]) => st === 'DL');
  const counts = new Map<number, number>();
  const unmatched = new Map<string, number>();
  for (const r of rows) {
    if (!r[8]) continue;
    const seen = new Set<number>();
    for (const raw of r[8].split(',')) {
      const name = raw.trim();
      if (!name) continue;
      const key = `${code}|${normName(name)}`;
      const alias = DIST_ALIAS[key];
      let i = alias ? index.get(`${alias[0]}|${normName(alias[1])}`) : index.get(key);
      if (i === undefined && code === 'DL' && delhi >= 0) i = delhi; // our map has Delhi as one district
      if (i === undefined) unmatched.set(name, (unmatched.get(name) ?? 0) + 1);
      else seen.add(i);
    }
    for (const i of seen) counts.set(i, (counts.get(i) ?? 0) + 1);
  }
  return { counts, unmatched };
}

/** A small map of the state's districts, shaded by how many SFLC.in entries name each. */
function districtMapHtml(rows: HistoryRow[], code: string, dist: DistrictsFile): string {
  const { counts, unmatched } = districtCounts(rows, code, dist);
  if (!counts.size) return '';
  const all = (feature(dist.topo, dist.topo.objects.districts as never) as unknown as FeatureCollection<Geometry>).features;
  // The state's own districts, plus any outside it that its entries name (Leh and Kargil in older Jammu and Kashmir entries).
  const mine = all.map((f, i) => ({ f, i })).filter(({ i }) => dist.labels[i]?.[1] === code || counts.has(i));
  if (!mine.length) return '';
  const W = 320;
  const H = 240;
  const proj = geoMercator().fitExtent([[4, 4], [W - 4, H - 4]], { type: 'FeatureCollection', features: mine.map((m) => m.f) } as FeatureCollection<Geometry>);
  const path = geoPath(proj);
  const max = Math.max(...counts.values());
  const step = (n: number) => (n ? Math.min(5, 1 + Math.floor((4 * Math.log(n)) / Math.log(Math.max(2, max)))) : 0);
  const shapes = mine
    .map(({ f, i }) => {
      const n = counts.get(i) ?? 0;
      const name = dist.labels[i]?.[0] ?? '';
      return `<path class="net-dm ${n ? `net-h--${step(n)}` : 'net-dm--0'}" d="${path(f) ?? ''}"><title>${esc(`${name}: ${n}`)}</title></path>`;
    })
    .join('');
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([i, n]) => `${dist.labels[i][0]} ${n}`).join(' · ');
  const miss = [...unmatched].sort((a, b) => b[1] - a[1]);
  return `<p class="livemap__netsub">${esc(TXT.districtsTitle)}</p>
    <svg class="net-dmap" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${TXT.districtsTitle}: ${top}`)}">${shapes}</svg>
    <p class="net-sd__hist">${esc(TXT.districtsLegend)}: ${esc(top)}</p>
    ${miss.length ? `<p class="sdash__note">${esc(TXT.districtsNote(miss.length))} ${esc(miss.slice(0, 6).map(([n, c]) => `${n} (${c})`).join(', '))}${miss.length > 6 ? ' …' : ''}</p>` : ''}`;
}

// ---------- home page line

/**
 * The home page's one-line notice while an internet shutdown or outage is ongoing: SFLC.in entries marked
 * "Active" and listed in the last 14 days, or Cloudflare outages with no end yet. Hidden otherwise (most days).
 * Neutral, not the red of official warnings; it names the source and adds nothing of our own.
 */
const shortDay = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });

export function fillNetAlert(root: HTMLElement, lang: Lang): void {
  const box = root.querySelector<HTMLElement>('[data-net-alert]');
  if (!box) return;
  loadOutages()
    .then((d) => {
      if (!box.isConnected) return;
      const live = current(d).filter((e) => e.ongoing && !e.stale);
      if (!live.length) return;
      // One event only (the newest), date only, so it fits on one or two lines on a phone.
      live.sort((x, y) => Date.parse(y.start ?? y.listedOn ?? '0') - Date.parse(x.start ?? x.listedOn ?? '0'));
      const e = live[0];
      const net = e.network?.split(',')[0].trim();
      const where = e.source === 'cloudflare' && !e.states.length && net ? net : placeTitle(e, lang);
      const when = e.start ?? (e.listedOn ? `${e.listedOn}T12:00:00+05:30` : null);
      const day = when ? shortDay.format(new Date(when)) : '';
      const line = e.source === 'sflc' ? `Internet shutdown in ${where}, listed by SFLC.in` : `Cloudflare reports an internet outage: ${where}`;
      const more = live.length > 1 ? ` · +${live.length - 1} more` : '';
      box.innerHTML = `
        <svg viewBox="-10 -10 20 20" aria-hidden="true">${ICON}</svg>
        <span class="netalert__text" title="${esc(`${line}${day ? ` · ${e.start ? 'since' : 'listed'} ${day}` : ''}${more}`)}">${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(line)}${day ? ` · ${e.start ? 'since' : 'listed'} ${esc(day)}` : ''}${esc(more)}</span>
        <button type="button" class="netalert__btn" data-action="show-internet">${esc(TXT.alertMap)} →</button>`;
      box.hidden = false;
    })
    .catch((err) => console.error(err));
}
