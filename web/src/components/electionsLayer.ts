import type { Feature, Geometry } from 'geojson';
import type { GeoPath } from 'd3-geo';
import type { Bilingual, Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatDate, formatTime, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/elections.css';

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
}
export interface ElState {
  termFrom: string | null;
  termTo: string | null;
  seats: number | null;
  last: ElLast | null;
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
}

type Key = keyof typeof S;
const S = {
  layer: { en: 'Elections', hi: 'चुनाव' },
  announced: { en: 'Poll announced', hi: 'चुनाव घोषित' },
  polling: { en: 'Polling under way', hi: 'मतदान जारी' },
  counted: { en: 'Result declared', hi: 'नतीजे घोषित' },
  due: { en: 'Assembly term ends within 6 months', hi: 'विधानसभा का कार्यकाल 6 महीने में खत्म' },
  dueShort: { en: 'Term ends soon', hi: 'कार्यकाल जल्द खत्म' },
  ended: { en: 'Assembly term ended', hi: 'विधानसभा का कार्यकाल खत्म' },
  none: { en: 'No poll announced', hi: 'कोई चुनाव घोषित नहीं' },
  tagKey: { en: 'Tag: next poll date, or year of the last assembly election', hi: 'टैग: अगले मतदान की तारीख, या पिछले विधानसभा चुनाव का साल' },
  bye: { en: 'Bye-election', hi: 'उपचुनाव' },
  byeKey: { en: 'Bye-election in the state', hi: 'राज्य में उपचुनाव' },
  general: { en: 'General election to the assembly', hi: 'विधानसभा आम चुनाव' },
  phase: { en: 'Phase', hi: 'चरण' },
  notified: { en: 'Notification', hi: 'अधिसूचना' },
  poll: { en: 'Poll', hi: 'मतदान' },
  counting: { en: 'Counting', hi: 'मतगणना' },
  assembly: { en: 'Assembly', hi: 'विधानसभा' },
  seats: { en: 'seats', hi: 'सीटें' },
  term: { en: 'Term', hi: 'कार्यकाल' },
  termEnds: { en: 'Term ends', hi: 'कार्यकाल खत्म' },
  lastElection: { en: 'Last general election', hi: 'पिछला आम चुनाव' },
  seatsWon: { en: 'Seats won (ECI)', hi: 'जीती गई सीटें (ECI)' },
  independents: { en: 'Independents', hi: 'निर्दलीय' },
  others: { en: 'Other parties', hi: 'अन्य दल' },
  unopposed: { en: 'seats were won unopposed and are not in ECI’s party table.', hi: 'सीटें निर्विरोध जीती गईं; ये ECI की दल-वार तालिका में नहीं हैं।' },
  byeNote: { en: 'Bye-elections since then are not counted.', hi: 'इसके बाद हुए उपचुनाव इसमें नहीं गिने गए।' },
  neutral: { en: 'ECI reports seats by party. It does not say who forms the government or which parties are allied, so neither does this map.', hi: 'ECI दल-वार सीटें बताता है। सरकार कौन बनाता है या कौन से दल गठबंधन में हैं, यह ECI नहीं बताता, इसलिए यह नक्शा भी नहीं बताता।' },
  namesEn: { en: 'Party names as ECI writes them.', hi: 'दलों के नाम वैसे ही, जैसे ECI लिखता है (अंग्रेज़ी में)।' },
  report: { en: 'ECI report', hi: 'ECI रिपोर्ट' },
  schedule: { en: 'ECI schedule', hi: 'ECI कार्यक्रम' },
  terms: { en: 'ECI: terms of the houses', hi: 'ECI: सदनों का कार्यकाल' },
  allTitle: { en: 'All assemblies, by term end', hi: 'सभी विधानसभाएं, कार्यकाल खत्म होने के क्रम में' },
  colState: { en: 'State', hi: 'राज्य' },
  colLast: { en: 'Last election', hi: 'पिछला चुनाव' },
  colMost: { en: 'Most seats', hi: 'सबसे ज़्यादा सीटें' },
  colEnds: { en: 'Term ends', hi: 'कार्यकाल खत्म' },
  nonePoll: { en: 'No assembly poll is announced or under way now.', hi: 'अभी कोई विधानसभा चुनाव घोषित या जारी नहीं है।' },
  nextDue: { en: 'Next terms to end', hi: 'सबसे पहले खत्म होने वाले कार्यकाल' },
  source: { en: 'Source: Election Commission of India', hi: 'स्रोत: भारत निर्वाचन आयोग' },
  resultsRead: { en: 'results read', hi: 'नतीजे पढ़े गए' },
  notChecked: { en: '(could not be checked this time)', hi: '(इस बार जांचा नहीं जा सका)' },
  loading: { en: 'Loading elections…', hi: 'चुनाव की जानकारी लोड हो रही है…' },
  loadError: { en: 'Election data could not be loaded.', hi: 'चुनाव की जानकारी लोड नहीं हो सकी।' },
  noColours: { en: 'One neutral colour for all parties: ECI publishes no party colours.', hi: 'सभी दलों के लिए एक ही तटस्थ रंग: ECI दलों के रंग प्रकाशित नहीं करता।' },
} satisfies Record<string, Bilingual>;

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
export function electionsShell(lang: Lang): string {
  const c = (k: Key) => esc(S[k][lang]);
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
  const c = (k: Key) => S[k][lang];
  const group = svgEl.querySelector<SVGGElement>('.layer-elections')!;
  const panel = section.querySelector<HTMLElement>('.livemap__el')!;
  let data: ElectionsData | null = null;
  let requested = false;
  type Tag = { code: string; st: ElStatus; x: number; y: number; w: number; shape: Path2D; bounds: [[number, number], [number, number]]; el: SVGGElement; inner: SVGGElement };
  let tags: Tag[] = [];
  const nf = new Intl.NumberFormat(lang === 'hi' ? 'hi-IN' : 'en-IN');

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
    if (st.termTo) {
      rows.push(`<p><strong>${esc(c('assembly'))}:</strong> ${st.seats ? `${nf.format(st.seats)} ${esc(c('seats'))} · ` : ''}${esc(c('term'))} ${st.termFrom ? esc(formatDate(st.termFrom, lang)) : ''} – ${esc(formatDate(st.termTo, lang))}</p>`);
    }
    const last = st.last;
    if (last) {
      const shown = last.parties.slice(0, 6);
      const rest = last.parties.slice(6);
      const restSeats = rest.reduce((a, p) => a + p.won, 0);
      const li = (p: ElParty) => `<li><span class="elc__party">${p.abbr === 'IND' ? esc(c('independents')) : `<span lang="en">${esc(p.name ?? p.abbr)}</span> <small lang="en">(${esc(p.abbr)})</small>`}</span><span class="elc__n">${nf.format(p.won)}</span></li>`;
      rows.push(`<div class="elc__res">
        <p><strong>${esc(c('lastElection'))} ${last.year}</strong> · ${esc(c('seatsWon'))}</p>
        <ul class="elc__list">${shown.map(li).join('')}${restSeats ? `<li><span class="elc__party">${esc(c('others'))} (${nf.format(rest.length)})</span><span class="elc__n">${nf.format(restSeats)}</span></li>` : ''}</ul>
        ${last.notCounted ? `<p class="elc__note">${nf.format(last.notCounted.seats)} ${esc(c('unopposed'))}</p>` : ''}
        <p class="elc__note">${esc(c('byeNote'))} ${esc(c('namesEn'))}</p>
        <p class="pop__meta"><a href="${esc(safeUrl(last.url))}" target="_blank" rel="noopener noreferrer">${esc(c('report'))} ${last.year} ↗</a></p>
      </div>`);
    }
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
