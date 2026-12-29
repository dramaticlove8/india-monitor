import type { Feature, Geometry } from 'geojson';
import type { GeoPath } from 'd3-geo';
import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatDate, formatTime, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/elections.css';

// English only (rule 12): the text below has no Hindi copies; lang still sets number and date formats.
// The Elections map layer: state assembly polls and the latest results, from
// public/data/elections.json (written by pipeline/elections.mjs from the Election Commission of India).
//   - States with an assembly poll announced, under way, or counted in the last 30 days are shaded
//     (announced: light fill; polling: cross-hatched fill; result declared: thin fill),
//     states whose assembly term ends within 6 months get a dotted pattern and a dashed border.
//   - A small tag on each assembly state gives its next poll date, or the year of its last general election.
//     Tags give way to place names and every other marker except industry, power plant, coal and fire markers.
//   - The card shows ECI's own dates and seats won by party, with party names exactly as ECI writes them.
// Strict neutrality: no commentary, no "who governs", no alliances, no party colours (ECI publishes none):
// every shade is the layer's own pink, and the shade says only how near a poll is, never who won.
// liveMap.ts gives this file its map group, the state shapes and the card; the rest lives here.

export interface ElPhase {
  phase: number | null;
  notification: string | null;
  lastNomination: string | null;
  poll: string | null;
  counting: string | null;
  completeBy: string | null;
}
export interface ElPoll {
  id: string;
  kind: 'general' | 'bye';
  /** ECI's own title (English). */
  title: string | null;
  states: string[];
  phases: ElPhase[];
  url: string;
}
export interface ElParty {
  abbr: string;
  /** Full name as ECI writes it; null for independents. */
  name: string | null;
  type: string | null;
  contested: number;
  won: number;
  votePct: number | null;
}
export interface ElLast {
  year: number;
  url: string;
  /** Seats in ECI's party table (equal to the assembly's seats, except where some were won unopposed). */
  seats: number;
  notCounted?: { seats: number; unopposed: boolean };
  parties: ElParty[];
  /** From ECI report 4 (Highlight): polling % excluding postal ballots. */
  turnout?: { pct: number; men: number | null; women: number | null; electors: number | null; womenElected: number | null; elected: number | null };
}
export interface ElState {
  termFrom: string | null;
  termTo: string | null;
  seats: number | null;
  last: ElLast | null;
  lokSabha?: ElLokSabha | null;
}
export interface ElectionsData {
  sample: boolean;
  generatedAt: string;
  recentDays: number;
  credit: string;
  resultsReadOn: string;
  resultsSourceUrl: string;
  sources: { id: string; name: string; url: string; ok: boolean; checkedAt: string | null }[];
  states: Record<string, ElState>;
  polls: ElPoll[];
  lokSabha?: { year: number; url: string } | null;
  live?: ElLive | null;
  byeResults?: ElByeResult[];
}

type Key = keyof typeof S;
const S = {
  layer: 'Elections',
  announced: 'Poll announced',
  polling: 'Polling under way',
  counted: 'Result declared',
  due: 'Assembly term ends within 6 months',
  dueShort: 'Term ends soon',
  ended: 'Assembly term ended',
  none: 'No poll announced',
  tagKey: 'Tag: next poll date, or year of the last assembly election',
  bye: 'Bye-election',
  byeKey: 'Bye-election in the state',
  general: 'General election to the assembly',
  phase: 'Phase',
  notified: 'Notification',
  poll: 'Poll',
  counting: 'Counting',
  assembly: 'Assembly',
  seats: 'seats',
  term: 'Term',
  termEnds: 'Term ends',
  lastElection: 'Last general election',
  seatsWon: 'Seats won (ECI)',
  independents: 'Independents',
  independent: 'Independent',
  seat: 'seat',
  others: 'Other parties',
  of: 'of',
  contested: 'contested',
  votes: 'of votes',
  party: 'Party',
  won: 'Won',
  contestedCol: 'Contested',
  voteShare: 'Vote share',
  voteShareNote: 'Won and contested: seats. Vote share: of all valid votes in the state.',
  seeMap: 'See on the map',
  countingTitle: 'Counting: ECI results site',
  countingNote: 'Seats won, and leading (+), as Returning Officers enter them. ECI says the final figures are in Form-20; this map switches to ECI’s report once it is out.',
  wonCol: 'Won',
  leadingCol: 'leading',
  asOf: 'as of',
  resultsSite: 'ECI results site',
  turnout: 'Turnout',
  women: 'women',
  men: 'men',
  womenElected: 'Women elected',
  turnoutNote: 'Turnout: share of electors who voted, without postal ballots (ECI report “Highlight”).',
  byeWinners: 'Bye-elections since then: winning party',
  byeWinnersNote: 'From ECI’s bye-election reports up to December 2024 and its results site from October 2026. ECI has published no reports for January 2025 to September 2026, so bye-elections in that time are missing.',
  wonUnopposed: 'won unopposed',
  byeMore: '{n} earlier ones are on the state page.',
  byeReports: 'ECI report',
  lsTitle: 'Lok Sabha',
  lsNote: 'Seats won in this state by party, and the party’s share of valid votes in the state (ECI).',
  lsUnopposed: 'won unopposed, so not in ECI’s tables.',
  voteNote: 'Big number: seats won. Below: seats the party contested, and its share of all valid votes in the state (ECI).',
  unopposed: 'seats were won unopposed and are not in ECI’s party table.',
  byeNote: 'Seat totals are from the general election; later bye-elections are not added in.',
  neutral: 'ECI reports seats by party. It does not say who forms the government or which parties are allied, so neither does this map.',
  namesEn: 'Party names as ECI writes them.',
  report: 'ECI report',
  schedule: 'ECI schedule',
  terms: 'ECI: terms of the houses',
  allTitle: 'All assemblies, by term end',
  colState: 'State',
  colLast: 'Last election',
  colMost: 'Most seats',
  colEnds: 'Term ends',
  nonePoll: 'No assembly poll is announced or under way now.',
  nextDue: 'Next terms to end',
  source: 'Source: Election Commission of India',
  resultsRead: 'results read',
  notChecked: '(could not be checked this time)',
  loading: 'Loading elections…',
  loadError: 'Election data could not be loaded.',
  noColours: 'One neutral colour for all parties: ECI publishes no party colours.',
} satisfies Record<string, string>;

let file: Promise<ElectionsData> | null = null;
export function loadElections(): Promise<ElectionsData> {
  file ??= fetch('./data/elections.json', { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`elections.json: ${r.status}`);
    return r.json() as Promise<ElectionsData>;
  });
  file.catch(() => (file = null)); // allow a retry next time
  return file;
}

/** What the map shows for a state. Worked out from ECI's dates only, at the time the page is open. */
export type ElStatus = 'polling' | 'announced' | 'counted' | 'due' | 'none';
const RANK: Record<ElStatus, number> = { polling: 0, announced: 1, counted: 2, due: 3, none: 4 };
const DAY = 86400000;
/** Noon India time on an ECI date, so a date counts as "today" all day in India. */
const at = (d: string) => Date.parse(`${d}T12:00:00+05:30`);
const firstPoll = (p: ElPoll) => p.phases.map((x) => x.poll).filter(Boolean).sort()[0] as string | undefined;
const lastCount = (p: ElPoll) => p.phases.map((x) => x.counting ?? x.completeBy).filter(Boolean).sort().pop() as string | undefined;

function pollStatus(p: ElPoll, now: number, recentDays: number): ElStatus | null {
  const fp = firstPoll(p);
  const lc = lastCount(p);
  if (lc && now > at(lc) + DAY / 2) return now <= at(lc) + recentDays * DAY ? 'counted' : null;
  if (fp && now >= at(fp) - DAY / 2) return 'polling';
  return 'announced';
}

function statusOf(code: string, d: ElectionsData, now: number): { st: ElStatus; general?: ElPoll; byes: ElPoll[] } {
  const general = d.polls.find((p) => p.kind === 'general' && p.states.includes(code) && pollStatus(p, now, d.recentDays));
  const byes = d.polls.filter((p) => p.kind === 'bye' && p.states.includes(code) && pollStatus(p, now, d.recentDays));
  if (general) return { st: pollStatus(general, now, d.recentDays)!, general, byes };
  const end = d.states[code]?.termTo;
  if (end && at(end) - now <= 183 * DAY) return { st: 'due', byes };
  return { st: 'none', byes };
}

function stateName(code: string, lang: Lang): string {
  const s = getState(code);
  return s ? pick(s.name, lang) : code;
}

const shortDate = (iso: string, lang: Lang) =>
  new Date(`${iso}T12:00:00+05:30`).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const monthYear = (iso: string, lang: Lang) =>
  new Date(`${iso}T12:00:00+05:30`).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

const DEFS = `<defs>
  <pattern id="el-cross" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V7M0 0H7" class="el-pat"/></pattern>
  <pattern id="el-dots" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="0.9" class="el-patdot"/></pattern>
</defs>`;
/** The tag sits this many screen pixels below the state's centre, clear of the capital marker and the internet icon. */
const TAG_DY = 15;

let hitCtx: CanvasRenderingContext2D | null = null;
/** Is this map point inside the state's shape? */
function inside(shape: Path2D, x: number, y: number): boolean {
  hitCtx ??= document.createElement('canvas').getContext('2d');
  return hitCtx ? hitCtx.isPointInPath(shape, x, y) : true;
}

/** A small ballot-box glyph (slot and a card going in), centred on 0,0, about 10 units wide. */
const BALLOT = `<path class="el-ic" d="M-4.5 -0.5h9v5h-9z M-2.2 -0.5v-4.2h4.4v4.2 M-3 1.8h6"/>`;

/** Key, note and source under the map (shown while the layer is on). */
export function electionsShell(_lang: Lang): string {
  const c = (k: Key) => esc(S[k]);
  const sw = (st: ElStatus, k: Key) => `<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="el-st el-st--${st}" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${c(k)}</li>`;
  return `
      <div class="livemap__el" hidden>
        <span class="livemap__elhead">${c('layer')}:</span>
        <ul>
          ${sw('polling', 'polling')}${sw('announced', 'announced')}${sw('counted', 'counted')}${sw('due', 'due')}
          <li><svg class="el-keytag" viewBox="-22 -8 44 16" aria-hidden="true"><g class="el-tag"><rect class="el-tag__bg" x="-21" y="-6" width="42" height="12" rx="3"/><g transform="translate(-14 0) scale(0.85)">${BALLOT}</g><text class="el-tag__t" x="-7" dy="0.35em">2027</text></g></svg>${c('tagKey')}</li>
          <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><circle class="el-bye" r="3"/></svg>${c('byeKey')}</li>
        </ul>
        <div class="livemap__elnow"></div>
        <p class="livemap__elnote">${c('neutral')} ${c('noColours')}</p>
        <details class="livemap__elall"><summary>${c('allTitle')}</summary><div class="livemap__eltable"></div></details>
        <p class="livemap__elsrc"></p>
      </div>`;
}

type Box = [number, number, number, number];
/** The map's box grid (liveMap.ts BoxGrid). */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}

export interface ElectionsLayerContext {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  features: Feature<Geometry, { code: string }>[];
  path: GeoPath;
  lang: Lang;
  /** Opens the map card with this HTML; `el` is marked as the active shape. */
  openPop: (html: string, el: Element | null) => void;
  /** Called after the layer is drawn, so the map places the tags. */
  redraw: () => void;
}

export function createElectionsLayer(ctx: ElectionsLayerContext) {
  const { section, svgEl, features, path, lang } = ctx;
  const c = (k: Key) => S[k];
  const group = svgEl.querySelector<SVGGElement>('.layer-elections')!;
  const panel = section.querySelector<HTMLElement>('.livemap__el')!;
  let data: ElectionsData | null = null;
  let requested = false;
  type Tag = { code: string; st: ElStatus; x: number; y: number; w: number; shape: Path2D; bounds: [[number, number], [number, number]]; el: SVGGElement; inner: SVGGElement };
  let tags: Tag[] = [];
  const nf = new Intl.NumberFormat(lang === 'hi' ? 'hi-IN' : 'en-IN');
  const pf = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  function tagText(code: string, s: ReturnType<typeof statusOf>, d: ElectionsData): string {
    if (s.general && (s.st === 'announced' || s.st === 'polling')) {
      const now = Date.now();
      const next = s.general.phases.map((x) => x.poll).filter((x): x is string => !!x && at(x) >= now - DAY / 2).sort()[0];
      const lc = lastCount(s.general);
      if (next) return shortDate(next, lang);
      if (lc) return shortDate(lc, lang);
    }
    if (s.st === 'counted' && s.general) return String(lastCount(s.general)?.slice(0, 4) ?? '');
    if (s.st === 'due' && d.states[code]?.termTo) return monthYear(d.states[code].termTo!, lang);
    return d.states[code]?.last ? String(d.states[code].last!.year) : '';
  }

  function draw(d: ElectionsData) {
    const now = Date.now();
    const shapes: string[] = [];
    const tagEls: string[] = [];
    const list: Omit<Tag, 'el' | 'inner'>[] = [];
    for (const f of features) {
      const code = f.properties.code;
      if (!d.states[code]) continue;
      const s = statusOf(code, d, now);
      const name = stateName(code, lang);
      if (s.st !== 'none') {
        shapes.push(`<path class="el-st el-st--${s.st}" d="${path(f) ?? ''}" data-el="${esc(code)}" tabindex="0" role="button" aria-label="${esc(`${name}: ${c(s.st === 'due' ? 'dueShort' : s.st)}`)}"></path>`);
      }
      const text = tagText(code, s, d);
      if (!text) continue;
      const [x, y] = path.centroid(f);
      const w = Math.ceil(text.length * 5.6) + 20 + (s.byes.length ? 7 : 0);
      list.push({ code, st: s.st, x, y, w, shape: new Path2D(path(f) ?? ''), bounds: path.bounds(f) });
      tagEls.push(`<g class="el-tag el-tag--${s.st}" data-el="${esc(code)}" display="none" tabindex="0" role="button"
          aria-label="${esc(`${name}, ${c('layer')}: ${text}`)}"><g class="el-tag__s">
          <rect class="el-tag__bg" x="${-w / 2}" y="${TAG_DY - 6}" width="${w}" height="12" rx="3"/>
          <g transform="translate(${-w / 2 + 7} ${TAG_DY}) scale(0.85)">${BALLOT}</g>
          <text class="el-tag__t" x="${-w / 2 + 14}" y="${TAG_DY}" dy="0.35em">${esc(text)}</text>
          ${s.byes.length ? `<circle class="el-bye" cx="${w / 2 - 5}" cy="${TAG_DY}" r="2.6"/>` : ''}</g></g>`);
    }
    group.innerHTML = `${DEFS}<g class="el-shapes">${shapes.join('')}</g><g class="el-tags">${tagEls.join('')}</g>`;
    const els = [...group.querySelectorAll<SVGGElement>('.el-tag')];
    // Polls and due terms first, then the biggest assemblies.
    tags = list.map((x, i) => ({ ...x, el: els[i], inner: els[i].querySelector<SVGGElement>('.el-tag__s')! }))
      .sort((a, b) => RANK[a.st] - RANK[b.st] || (d.states[b.code]?.seats ?? 0) - (d.states[a.code]?.seats ?? 0));
    panelHtml(d, now);
  }

  function panelHtml(d: ElectionsData, now: number) {
    const codes = Object.keys(d.states).filter((k) => d.states[k].termTo || d.states[k].last);
    const withStatus = codes.map((k) => ({ k, s: statusOf(k, d, now) }));
    const live = withStatus.filter((x) => x.s.st !== 'none' && x.s.st !== 'due').sort((a, b) => RANK[a.s.st] - RANK[b.s.st]);
    const byes = d.polls.filter((p) => p.kind === 'bye' && pollStatus(p, now, d.recentDays));
    const btn = (k: string, label: string) => `<button type="button" class="livemap__elrow" data-el-row="${esc(k)}">${label}</button>`;
    const parts: string[] = [];
    if (!live.length) parts.push(`<p class="livemap__elnone">${esc(c('nonePoll'))}</p>`);
    else parts.push(`<p>${live.map((x) => btn(x.k, `<span class="el-chip el-chip--${x.s.st}">${esc(c(x.s.st))}</span> ${esc(stateName(x.k, lang))}`)).join(' ')}</p>`);
    for (const p of byes) {
      const ph = p.phases[0];
      parts.push(`<p class="livemap__elbye"><span class="el-chip el-chip--bye">${esc(c('bye'))}</span> <span lang="en">${esc(p.title ?? '')}</span>${ph?.poll ? ` · ${esc(c('poll'))} ${esc(formatDate(ph.poll, lang))}` : ''}${ph?.counting ? ` · ${esc(c('counting'))} ${esc(formatDate(ph.counting, lang))}` : ''} · <a href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener noreferrer">${esc(c('schedule'))} ↗</a></p>`);
    }
    const byEnd = [...codes].filter((k) => d.states[k].termTo).sort((a, b) => d.states[a].termTo!.localeCompare(d.states[b].termTo!));
    const soon = byEnd.filter((k) => statusOf(k, d, now).st === 'due');
    const next = (soon.length ? soon : byEnd.slice(0, 3));
    parts.push(`<p><strong>${esc(c('nextDue'))}:</strong> ${next.map((k) => btn(k, `${esc(stateName(k, lang))} ${esc(formatDate(d.states[k].termTo!, lang))}`)).join(' · ')}</p>`);
    panel.querySelector('.livemap__elnow')!.innerHTML = parts.join('');

    const rows = byEnd.map((k) => {
      const s = d.states[k];
      const top = s.last?.parties[0];
      return `<tr data-el-row="${esc(k)}" tabindex="0"><td>${esc(stateName(k, lang))}</td><td>${s.last ? s.last.year : '–'}</td>
        <td>${top ? `<span lang="en" title="${esc(top.name ?? c('independents'))}">${esc(top.abbr === 'IND' ? c('independents') : top.abbr)}</span> ${nf.format(top.won)}/${nf.format(s.seats ?? s.last!.seats)}` : '–'}</td>
        <td>${s.termTo ? esc(formatDate(s.termTo, lang)) : '–'}</td></tr>`;
    });
    panel.querySelector('.livemap__eltable')!.innerHTML = `<table><thead><tr><th>${esc(c('colState'))}</th><th>${esc(c('colLast'))}</th><th>${esc(c('colMost'))}</th><th>${esc(c('colEnds'))}</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;

    const srcs = d.sources.map((s) => `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.name)} ↗</a>${s.ok ? '' : ` ${esc(c('notChecked'))}`}`);
    panel.querySelector('.livemap__elsrc')!.innerHTML = `${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(c('source'))} (eci.gov.in): ${srcs.join(' · ')} · <a href="${esc(safeUrl(d.resultsSourceUrl))}" target="_blank" rel="noopener noreferrer">${esc(c('report'))}s ↗</a> (${esc(c('resultsRead'))} ${esc(formatDate(d.resultsReadOn, lang))}). ${esc(c('namesEn'))} ${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}.`;
  }

  function cardHtml(code: string, d: ElectionsData): string {
    const now = Date.now();
    const s = statusOf(code, d, now);
    const st = d.states[code];
    const rows: string[] = [];
    const statusLabel = s.st === 'due' && st.termTo && at(st.termTo) < now ? c('ended') : c(s.st === 'none' ? 'none' : s.st);
    rows.push(`<div class="pop__chips"><span class="el-chip el-chip--${s.st}">${esc(statusLabel)}</span>${d.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}</div>`);
    const phaseRows = (p: ElPoll) => p.phases.map((x) => `<li>${p.phases.length > 1 && x.phase ? `<strong>${esc(c('phase'))} ${x.phase}:</strong> ` : ''}${x.poll ? `${esc(c('poll'))} ${esc(formatDate(x.poll, lang))}` : ''}${x.counting ? ` · ${esc(c('counting'))} ${esc(formatDate(x.counting, lang))}` : ''}</li>`).join('');
    if (s.general) {
      const notif = s.general.phases.map((x) => x.notification).filter(Boolean).sort()[0];
      rows.push(`<div class="elc__poll"><p class="elc__what">${esc(c('general'))}</p><ul>${phaseRows(s.general)}</ul>
        ${notif ? `<p>${esc(c('notified'))}: ${esc(formatDate(notif, lang))}</p>` : ''}
        <p class="pop__meta"><a href="${esc(safeUrl(s.general.url))}" target="_blank" rel="noopener noreferrer">${esc(c('schedule'))} ↗</a></p></div>`);
    }
    for (const b of s.byes) {
      rows.push(`<div class="elc__poll elc__poll--bye"><p class="elc__what">${esc(c('bye'))}</p><p class="elc__title" lang="en">${esc(b.title ?? '')}</p><ul>${phaseRows(b)}</ul>
        <p class="pop__meta"><a href="${esc(safeUrl(b.url))}" target="_blank" rel="noopener noreferrer">${esc(c('schedule'))} ↗</a></p></div>`);
    }
    const x = extras(code, d, lang, 5);
    if (x.counting) rows.push(x.counting);
    if (st.termTo) {
      rows.push(`<p><strong>${esc(c('assembly'))}:</strong> ${st.seats ? `${nf.format(st.seats)} ${esc(c('seats'))} · ` : ''}${esc(c('term'))} ${st.termFrom ? esc(formatDate(st.termFrom, lang)) : ''} – ${esc(formatDate(st.termTo, lang))}</p>`);
    }
    const last = st.last;
    if (last) {
      // Six rows, then the rest summed; never a lone party under "Other parties".
      const cut = last.parties.length === 7 ? 7 : 6;
      const shown = last.parties.slice(0, cut);
      const rest = last.parties.slice(cut);
      const restSeats = rest.reduce((a, p) => a + p.won, 0);
      const restVotes = rest.every((p) => p.votePct != null) ? rest.reduce((a, p) => a + p.votePct!, 0) : null;
      const pct = (v: number | null) => (v == null ? '' : `${pf.format(v)}%`);
      // Seats won (big), then seats contested and share of valid votes, both from ECI's party table.
      const sub = (contested: number | null, votes: number | null) => {
        const bits = [contested ? `${c('of')} ${nf.format(contested)} ${c('contested')}` : '', votes != null ? `${pct(votes)} ${c('votes')}` : ''].filter(Boolean);
        return bits.length ? `<small class="elc__sub">${esc(bits.join(' · '))}</small>` : '';
      };
      const li = (p: ElParty) => `<li><span class="elc__party">${p.abbr === 'IND' ? esc(c('independents')) : `<span lang="en">${esc(p.name ?? p.abbr)}</span> <small lang="en">(${esc(p.abbr)})</small>`}${sub(p.contested, p.votePct)}</span><span class="elc__n">${nf.format(p.won)}</span></li>`;
      rows.push(`<div class="elc__res">
        <p><strong>${esc(c('lastElection'))} ${last.year}</strong> · ${esc(c('seatsWon'))}</p>
        <ul class="elc__list">${shown.map(li).join('')}${restSeats ? `<li><span class="elc__party">${esc(c('others'))} (${nf.format(rest.length)})${sub(null, restVotes)}</span><span class="elc__n">${nf.format(restSeats)}</span></li>` : ''}</ul>
        <p class="elc__note">${esc(c('voteNote'))}</p>
        ${last.notCounted ? `<p class="elc__note">${nf.format(last.notCounted.seats)} ${esc(c('unopposed'))}</p>` : ''}
        <p class="elc__note">${esc(c('byeNote'))} ${esc(c('namesEn'))}</p>
        <p class="pop__meta"><a href="${esc(safeUrl(last.url))}" target="_blank" rel="noopener noreferrer">${esc(c('report'))} ${last.year} ↗</a></p>
      </div>`);
    }
    rows.push(x.turnout, x.byes, x.lokSabha);
    rows.push(`<p class="elc__note">${esc(c('neutral'))}</p>`);
    rows.push(`<p class="pop__meta">${esc(c('source'))} · <a href="https://www.eci.gov.in/term-of-the-houses" target="_blank" rel="noopener noreferrer">${esc(c('terms'))} ↗</a></p>`);
    rows.push(`<a class="pop__state" href="#/state/${esc(code)}">${esc(t('openState', lang))}: ${esc(stateName(code, lang))} →</a>`);
    return `
      <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <h3>${esc(stateName(code, lang))} · ${esc(c('layer'))}</h3>
      <div class="elc">${rows.join('')}</div>`;
  }

  function open(code: string) {
    if (!data || !data.states[code]) return false;
    ctx.openPop(cardHtml(code, data), group.querySelector(`.el-st[data-el="${CSS.escape(code)}"]`) ?? group.querySelector(`.el-tag[data-el="${CSS.escape(code)}"]`));
    return true;
  }

  panel.addEventListener('click', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-el-row]');
    if (!row) return;
    if (open(row.dataset.elRow!)) section.querySelector('.livemap__stage')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  panel.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const row = (e.target as HTMLElement).closest<HTMLElement>('tr[data-el-row]');
    if (!row) return;
    e.preventDefault();
    if (open(row.dataset.elRow!)) section.querySelector('.livemap__stage')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  return {
    /** Call when layers change: loads the file the first time the layer is switched on. */
    sync() {
      panel.hidden = !layerOn.elections;
      if (!layerOn.elections || requested) return;
      requested = true;
      panel.querySelector('.livemap__elnow')!.innerHTML = `<p class="livemap__elnone">${esc(c('loading'))}</p>`;
      loadElections()
        .then((d) => {
          if (!section.isConnected) return;
          data = d;
          draw(d);
          ctx.redraw();
        })
        .catch((err) => {
          console.error(err);
          requested = false;
          panel.querySelector('.livemap__elnow')!.innerHTML = `<p class="livemap__elnone">${esc(c('loadError'))}</p>`;
        });
    },
    /**
     * Places the tags after names and the other markers (before industry, power plants, coal and fires),
     * only where nothing else is; polls and due terms first.
     */
    place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; taken: Boxes; dotBoxes: Boxes }) {
      const on = !!layerOn.elections && !!data;
      for (const tg of tags) {
        let at: [number, number] | undefined;
        if (on) {
          const [sx, sy] = p.toScreen(tg.x, tg.y);
          // Spots on a 10 px grid inside the state, nearest to its centre first (just below the centre wins a tie).
          // A state too small on screen for that may put its tag just next to its centre instead.
          const [ox, oy] = p.toScreen(0, 0);
          const unit = 1 / (p.toScreen(1, 0)[0] - ox);
          const [x0, y0] = p.toScreen(tg.bounds[0][0], tg.bounds[0][1]);
          const [x1, y1] = p.toScreen(tg.bounds[1][0], tg.bounds[1][1]);
          const small = x1 - x0 < tg.w * 1.5 || y1 - y0 < 30;
          const free = (dx: number, dy: number) => {
            const b: Box = [sx + dx - tg.w / 2 - 1, sy + dy - 7, sx + dx + tg.w / 2 + 1, sy + dy + 7];
            return b[2] > 0 && b[0] < p.viewW && b[3] > 0 && b[1] < p.viewH && !p.taken.hits(...b) && !p.dotBoxes.hits(...b);
          };
          const spots: [number, number][] = [];
          for (let gy = Math.ceil((y0 - sy) / 10) * 10; gy <= y1 - sy; gy += 10) {
            for (let gx = Math.ceil((x0 - sx) / 10) * 10; gx <= x1 - sx; gx += 10) spots.push([gx, gy]);
          }
          spots.sort((a, b) => Math.hypot(a[0], a[1] - TAG_DY * 0.6) - Math.hypot(b[0], b[1] - TAG_DY * 0.6));
          at = spots.slice(0, 400).find(([dx, dy]) =>
            inside(tg.shape, (sx + dx - ox) * unit, (sy + dy - oy) * unit) && free(dx, dy));
          if (!at && small) {
            const side = tg.w / 2 + 10;
            const near: [number, number][] = [[0, TAG_DY], [0, -TAG_DY], [side, 0], [-side, 0], [0, 2 * TAG_DY], [0, -2 * TAG_DY], [side, TAG_DY], [-side, TAG_DY]];
            at = near.find(([dx, dy]) => free(dx, dy));
          }
          if (at) p.dotBoxes.add(sx + at[0] - tg.w / 2 - 1, sy + at[1] - 7, sx + at[0] + tg.w / 2 + 1, sy + at[1] + 7);
        }
        if (at) {
          tg.el.setAttribute('transform', `translate(${tg.x},${tg.y}) ${p.scale}`);
          tg.inner.setAttribute('transform', `translate(${at[0]} ${at[1] - TAG_DY})`);
          tg.el.removeAttribute('display');
        } else tg.el.setAttribute('display', 'none');
      }
    },
    /** Handles a tap on the layer. Returns true if it did. */
    activate(target: Element): boolean {
      const el = target.closest('.layer-elections [data-el]');
      return !!el && open(el.getAttribute('data-el')!);
    },
    /** Hover text, or '' if the pointer is not on this layer. */
    tip(target: Element): string {
      const code = target.closest('.layer-elections [data-el]')?.getAttribute('data-el');
      if (!code || !data?.states[code]) return '';
      const s = statusOf(code, data, Date.now());
      const st = data.states[code];
      const bits = [s.st === 'none' ? c('none') : c(s.st === 'due' ? 'dueShort' : s.st)];
      if (st.termTo) bits.push(`${c('termEnds')} ${formatDate(st.termTo, lang)}`);
      if (st.last) bits.push(`${c('lastElection')} ${st.last.year}`);
      return `<strong>${esc(stateName(code, lang))}</strong><span>${esc(bits.join(' · '))}</span>`;
    },
  };
}

/**
 * Elections panel on a state page: poll dates if a poll is announced, the assembly's term,
 * and the last general election's seats, seats contested and vote share by party (ECI).
 * Stays hidden for states and union territories without an assembly in the file.
 * stateDash.ts gives the empty <section data-sd-el>; main.ts calls this after each render.
 */
export function fillElectionsStateDash(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-el]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  const c = (k: Key) => S[k];
  const nf = new Intl.NumberFormat('en-IN');
  const pf = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  loadElections()
    .then((d) => {
      const st = d.states[code];
      if (!panel.isConnected || !st || (!st.termTo && !st.last && !st.lokSabha)) return;
      const x = extras(code, d, lang);
      const now = Date.now();
      const s = statusOf(code, d, now);
      const parts: string[] = [];
      const label = s.st === 'due' && st.termTo && at(st.termTo) < now ? c('ended') : c(s.st === 'none' ? 'none' : s.st);
      if (st.termTo || st.last) parts.push(`<p class="el-sd__status"><span class="el-sd__chip el-sd__chip--${s.st}">${esc(label)}</span>${st.termTo ? ` ${esc(c('termEnds'))} <b>${esc(formatDate(st.termTo, lang))}</b>` : ''}</p>`);
      const phases = (p: ElPoll) => `<ul class="el-sd__phases">${p.phases.map((x) => `<li>${p.phases.length > 1 && x.phase ? `<b>${esc(c('phase'))} ${x.phase}:</b> ` : ''}${x.poll ? `${esc(c('poll'))} ${esc(formatDate(x.poll, lang))}` : ''}${x.counting ? ` · ${esc(c('counting'))} ${esc(formatDate(x.counting, lang))}` : ''}</li>`).join('')}</ul>`;
      const link = (url: string, text: string) => `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`;
      if (s.general) parts.push(`<div class="el-sd__poll"><p><b>${esc(c('general'))}</b></p>${phases(s.general)}<p class="sdash__src">${link(s.general.url, c('schedule'))}</p></div>`);
      for (const b of s.byes) parts.push(`<div class="el-sd__poll"><p><b>${esc(c('bye'))}:</b> <span lang="en">${esc(b.title ?? '')}</span></p>${phases(b)}<p class="sdash__src">${link(b.url, c('schedule'))}</p></div>`);
      if (x.counting) parts.push(x.counting);
      if (st.termTo) parts.push(`<p class="el-sd__line">${esc(c('assembly'))}: ${st.seats ? `${nf.format(st.seats)} ${esc(c('seats'))} · ` : ''}${esc(c('term'))} ${st.termFrom ? esc(formatDate(st.termFrom, lang)) : ''} – ${esc(formatDate(st.termTo, lang))}</p>`);
      const last = st.last;
      if (last) {
        // Every party that won a seat (the file keeps only those): no "Other parties" row here.
        const shown = last.parties;
        const rest: ElParty[] = [];
        const pct = (v: number | null) => (v == null ? '–' : `${pf.format(v)}%`);
        const row = (name: string, won: number, contested: number | null, votes: number | null) =>
          `<tr><td>${name}</td><td class="el-sd__n"><b>${nf.format(won)}</b></td><td class="el-sd__n">${contested == null ? '–' : nf.format(contested)}</td><td class="el-sd__n">${pct(votes)}</td></tr>`;
        const restVotes = rest.length && rest.every((p) => p.votePct != null) ? rest.reduce((a, p) => a + p.votePct!, 0) : null;
        const restWon = rest.reduce((a, p) => a + p.won, 0);
        parts.push(`<p class="el-sd__line"><b>${esc(c('lastElection'))} ${last.year}</b></p>
          <div class="el-sd__wrap"><table class="el-sd__table">
            <thead><tr><th>${esc(c('party'))}</th><th>${esc(c('won'))}</th><th>${esc(c('contestedCol'))}</th><th>${esc(c('voteShare'))}</th></tr></thead>
            <tbody>${shown.map((p) => row(p.abbr === 'IND' ? esc(c('independents')) : `<span lang="en">${esc(p.name ?? p.abbr)}</span> <small lang="en">(${esc(p.abbr)})</small>`, p.won, p.contested, p.votePct)).join('')}
            ${rest.length ? row(`${esc(c('others'))} (${nf.format(rest.length)})`, restWon, null, restVotes) : ''}</tbody>
          </table></div>
          ${last.notCounted ? `<p class="sdash__note">${nf.format(last.notCounted.seats)} ${esc(c('unopposed'))}</p>` : ''}
          <p class="sdash__note">${esc(c('voteShareNote'))} ${esc(c('byeNote'))} ${esc(c('namesEn'))}</p>
          <p class="sdash__src">${link(last.url, `${c('report')} ${last.year}`)}</p>`);
      }
      parts.push(x.turnout, x.byes, x.lokSabha);
      parts.push(`<p class="sdash__note">${esc(c('neutral'))}</p>`);
      parts.push(`<p class="sdash__src">${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(c('source'))} · ${link('https://www.eci.gov.in/term-of-the-houses', c('terms'))} · ${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}</p>`);
      panel.innerHTML = `
        <header class="panel__head"><h2 id="sd-el">${esc(c('layer'))}</h2></header>
        <div class="panel__body el-sd">${parts.join('')}
          <button type="button" class="wpanel__map" data-action="show-elections">${esc(c('seeMap'))} →</button>
        </div>`;
      panel.hidden = false;
    })
    .catch((err) => console.error(err));
}

/** Results site rounds and Lok Sabha results, as pipeline/elections.mjs writes them. */
export interface ElLiveParty { abbr: string; name: string | null; won: number; leading: number }
export interface ElLive {
  folder: string;
  title: string | null;
  url: string;
  updated: string | null;
  kind: 'general' | 'bye' | 'other';
  states?: Record<string, { state: string; parties: ElLiveParty[]; seats: number }>;
}
export interface ElByeResult { round: string; title: string | null; date: string | null; state: string; ac: string; no: number; party: string; unopposed?: boolean; url: string }
export interface ElLokSabha {
  seats: number;
  turnout?: number;
  notCounted?: { seats: number; unopposed: boolean; note?: string };
  parties: { name: string | null; won: number; votePct: number | null }[];
}

const nfIN = new Intl.NumberFormat('en-IN');
const pf1 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pctOf = (v: number | null | undefined) => (v == null ? '–' : `${pf1.format(v)}%`);
const ext = (url: string, label: string) => `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;

/**
 * The extra blocks shared by the map card and the state page panel: counting on the results site
 * (until ECI's report for that election is read), turnout, bye-election winners recorded from the
 * results site, and Lok Sabha 2024 seats. Same markup in both places; elections.css styles it per place.
 */
function extras(code: string, d: ElectionsData, lang: Lang, maxByes = Infinity): { counting: string; turnout: string; byes: string; lokSabha: string } {
  const st = d.states[code];
  const out = { counting: '', turnout: '', byes: '', lokSabha: '' };
  const live = d.live;
  const row = (name: string, n: string, sub = '') => `<li><span class="el-x__name">${name}${sub ? `<small class="el-x__sub">${esc(sub)}</small>` : ''}</span><span class="el-x__n">${n}</span></li>`;
  const partyName = (abbr: string | null, name: string | null, n = 2) => (abbr === 'IND' || (!abbr && !name) ? esc(n === 1 ? S.independent : S.independents) : `<span lang="en">${esc(name ?? abbr ?? '')}</span>${abbr && name ? ` <small lang="en">(${esc(abbr)})</small>` : ''}`);

  const t = live?.kind === 'general' ? live.states?.[code] : undefined;
  const liveYear = Number(live?.updated?.slice(0, 4) ?? live?.title?.match(/\b(20\d{2})\b/)?.[1] ?? 0);
  if (live && t && (!st?.last || liveYear > st.last.year)) {
    const won = t.parties.reduce((a, p) => a + p.won, 0);
    const lead = t.parties.reduce((a, p) => a + p.leading, 0);
    out.counting = `<div class="el-x el-x--count">
      <p class="el-x__head"><strong>${esc(S.countingTitle)}</strong></p>
      <p class="el-x__sub">${esc(`${S.wonCol} ${nfIN.format(won)} · ${S.leadingCol} ${nfIN.format(lead)} · ${S.of} ${nfIN.format(t.seats)} ${S.seats}`)}${live.updated ? ` · ${esc(S.asOf)} ${esc(formatTime(live.updated, lang))}` : ''}</p>
      <ul class="el-x__list">${t.parties.map((p) => row(partyName(p.abbr, p.name, p.won + p.leading), `${nfIN.format(p.won)}${p.leading ? ` <small>+${nfIN.format(p.leading)}</small>` : ''}`)).join('')}</ul>
      <p class="el-x__note">${esc(S.countingNote)}</p>
      <p class="el-x__src">${ext(live.url, S.resultsSite)}</p></div>`;
  }

  const tu = st?.last?.turnout;
  if (st?.last && tu) {
    out.turnout = `<p class="el-x__line"><strong>${esc(S.turnout)} ${st.last.year}:</strong> ${pctOf(tu.pct)}${tu.women != null && tu.men != null ? ` (${esc(S.women)} ${pctOf(tu.women)}, ${esc(S.men)} ${pctOf(tu.men)})` : ''}${tu.womenElected != null && tu.elected ? ` · ${esc(S.womenElected)}: ${nfIN.format(tu.womenElected)} ${esc(S.of)} ${nfIN.format(tu.elected)}` : ''}</p>
      <p class="el-x__note">${esc(S.turnoutNote)}</p>`;
  }

  const byes = (d.byeResults ?? []).filter((b) => b.state === code && (!st?.last || Number(b.date?.slice(0, 4) ?? 0) >= st.last.year));
  if (byes.length) {
    out.byes = `<div class="el-x">
      <p class="el-x__head"><strong>${esc(S.byeWinners)}</strong></p>
      <ul class="el-x__list">${byes.slice(0, maxByes).map((b) => row(`<span lang="en">${esc(b.ac)}</span> (${b.no})`, `<span lang="en">${esc(b.party)}</span>`, [b.date ? formatDate(b.date, lang) : '', b.unopposed ? S.wonUnopposed : ''].filter(Boolean).join(' · '))).join('')}</ul>
      ${byes.length > maxByes ? `<p class="el-x__sub">${esc(S.byeMore.replace('{n}', String(byes.length - maxByes)))}</p>` : ''}
      <p class="el-x__note">${esc(S.byeWinnersNote)}</p>
      <p class="el-x__src">${[...new Set(byes.slice(0, maxByes).map((b) => b.url))].map((u) => {
        if (u.includes('results.eci')) return ext(u, S.resultsSite);
        const months = [...new Set(byes.slice(0, maxByes).filter((b) => b.url === u && b.date).map((b) => monthYear(b.date!, lang)))].reverse();
        return ext(u, `${S.byeReports}, ${months.join(', ')}`);
      }).join(' · ')}</p></div>`;
  }

  const ls = st?.lokSabha;
  if (ls && d.lokSabha) {
    out.lokSabha = `<div class="el-x">
      <p class="el-x__head"><strong>${esc(S.lsTitle)} ${d.lokSabha.year}</strong> · ${nfIN.format(ls.seats + (ls.notCounted?.seats ?? 0))} ${esc(ls.seats + (ls.notCounted?.seats ?? 0) === 1 ? S.seat : S.seats)}${ls.turnout != null ? ` · ${esc(S.turnout)} ${pctOf(ls.turnout)}` : ''}</p>
      <ul class="el-x__list">${ls.parties.map((p) => row(partyName(null, p.name, p.won), nfIN.format(p.won), p.votePct != null ? `${pctOf(p.votePct)} ${S.votes}` : '')).join('')}</ul>
      ${ls.notCounted ? `<p class="el-x__note">${esc(`${ls.notCounted.note ?? ''}: ${S.lsUnopposed}`)}</p>` : ''}
      <p class="el-x__note">${esc(S.lsNote)}</p>
      <p class="el-x__src">${ext(d.lokSabha.url, `${S.report} ${S.lsTitle} ${d.lokSabha.year}`)}</p></div>`;
  }
  return out;
}
