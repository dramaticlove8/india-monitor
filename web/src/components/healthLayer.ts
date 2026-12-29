import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatDate, formatTime, safeUrl } from '../lib/html';
import { layerOn } from './mapLayers';
import '../styles/health.css';

// Health layer: disease outbreaks that states reported through India's Integrated Disease
// Surveillance Programme (IDSP, NCDC, Ministry of Health & Family Welfare). Data:
// web/public/data/health.json, written by pipeline/health.mjs from IDSP's weekly outbreak
// reports (PDF). Terms and credit: docs/health-sources.md.
//
// One green cross per district (several outbreaks in one district share it). Every value
// in the card is IDSP's own: disease, district, dates, cases and deaths as the report
// gives them, and IDSP's comment in its own words (English only). No advice of our own.
//
// Its English and Hindi words live in this file (not in i18n.ts), so this layer never
// clashes with other layers' edits there.
//
// liveMap.ts calls this file at a few marked spots ("health layer").

interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}

export interface Outbreak {
  /** IDSP's Unique ID, e.g. "AS/KAM/2026/41/1665". */
  id: string;
  st: string | null;
  state: string | null;
  /** District as IDSP writes it. */
  district: string | null;
  districtFrom?: 'comment';
  disease: string | null;
  cases: number | string | null;
  deaths: number | string | null;
  start: string | null;
  reported: string | null;
  status: string | null;
  /** IDSP's "Comments / Action taken", unchanged. */
  note: string | null;
  /** From the table "Disease outbreaks of previous weeks reported late". */
  late?: boolean;
  /** The weekly report (PDF) this row is in. */
  url: string;
  week: number | null;
  year: number | null;
  /** Index of the district on our map, if the name was found. */
  d?: number;
  lon?: number;
  lat?: number;
  /** District not found on our map: placed at the middle of its state. */
  atState?: boolean;
  /** A district newer than our map, shown in the district it was formed from (official source). */
  newDistrict?: { parent: string; year: number; source: string; alsoFrom?: string };
}

export interface HealthReport {
  week: number | null;
  year: number | null;
  from: string | null;
  to: string | null;
  url: string;
  count: number;
  statesReporting?: number;
}

export interface HealthData {
  updated: string;
  source: { name: string; home: string; list: string; terms: string };
  credit: string;
  reports: HealthReport[];
  items: Outbreak[];
}

interface Mark {
  items: Outbreak[];
  x: number;
  y: number;
  el: SVGGElement;
  /** newest report, most cases first: wins room on the map */
  rank: number;
  /** screen box of the shown cross and its number bubble (set by place) */
  box?: [number, number, number, number];
}

/** Disease names of a place, each once (IDSP writes the same disease in different cases: "fever", "Fever"). */
function diseaseList(items: Outbreak[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of items) {
    const name = (x.disease ?? '').trim();
    const key = name.toLowerCase().replace(/\s+/g, ' ');
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out.join(', ');
}

// ---------- words (English only, rule 12)

const W = {
  layer: 'Health',
  name: 'Disease outbreak',
  legend: 'Disease outbreaks reported by states to IDSP:',
  surveillance: 'Under surveillance',
  control: 'Under control',
  completed: 'Completed (IDSP)',
  older: 'Earlier weeks',
  several: '2 or more in one district',
  hint: 'Official weekly reports; IDSP publishes them some weeks after the outbreak week. Facts as IDSP gives them, not medical advice.',
  credit: 'Outbreak reports: Integrated Disease Surveillance Programme (IDSP), NCDC, Ministry of Health & Family Welfare',
  count: 'outbreaks',
  countOne: 'outbreak',
  none: 'no outbreaks in these reports',
  weeks: 'IDSP weeks',
  weekOne: 'IDSP week',
  week: 'Week',
  hidden: '{n} more: zoom in',
  updated: 'checked',
  loadError: 'Health: outbreak reports could not be loaded.',
  old: 'not checked for over 9 days',
  district: 'District',
  stateOnly: 'District not found on our map: shown at the middle of the state',
  newDistrict: '{d} is a newer district than our map ({y}): shown in {p}, the district it was formed from',
  newDistrictAlso: '{d} is a newer district than our map ({y}): formed from {p} and part of {a}, shown in {p}',
  newSource: 'district website',
  shownIn: 'shown in',
  cases: 'Cases',
  deaths: 'Deaths',
  start: 'Outbreak began',
  reported: 'Reported',
  status: 'Status',
  reportWeek: 'IDSP report',
  late: 'Reported late (earlier week)',
  idspNote: 'IDSP comment and action taken',
  pdf: 'IDSP weekly report (PDF)',
  list: 'All IDSP weekly reports',
  noAdvice: 'As reported by IDSP. India Monitor adds no medical advice of its own.',
  idOf: 'IDSP ID',
  more: 'outbreaks in this district',
  ofWeek: 'week {w} of {y}',
  close: 'Close',
  sdTitle: 'Disease outbreaks (IDSP)',
  fDisease: 'Disease',
  fAll: 'All',
  fWeeks: 'Weeks',
  fNewest: 'Newest week',
  fLast: 'Last {n} weeks',
  fAllWeeks: 'All {n} weeks',
  of: 'of',
  sdNote: 'Outbreaks this state reported to IDSP in the weeks shown, newest first. IDSP publishes each report some weeks after the week it covers.',
  sdMore: 'Show on the map',
  sdCases: 'cases',
  sdCase: 'case',
  sdDeaths: 'deaths',
  sdDeath: 'death',
} as const;
type WordKey = keyof typeof W;
const w = (k: WordKey, _lang?: Lang): string => W[k];

const HOUR = 3600_000;
/** Marker half-size in screen pixels (the cross is 2R wide). */
const R = 6;
const link = (url: string, text: string, attrs = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${attrs}>${esc(text)} ↗</a>`;

// IDSP's status words: "Under Surveillance", "Under Control", and (from week 42 of 2026) "Completed".
const isCompleted = (o: Outbreak) => /complet/i.test(o.status ?? '');
const isControlled = (o: Outbreak) => /control/i.test(o.status ?? '') && !/surveillance/i.test(o.status ?? '') && !isCompleted(o);
/** Cross style for one outbreak or a district's group: completed only if all are; then under control; else active. */
const crossClass = (items: Outbreak[]) =>
  items.every(isCompleted) ? ' hl__x--done' : items.every((i) => isControlled(i) || isCompleted(i)) ? ' hl__x--ctl' : '';

function newDistrictText(x: Outbreak): string {
  const n = x.newDistrict!;
  return w(n.alsoFrom ? 'newDistrictAlso' : 'newDistrict')
    .replace('{d}', x.district ?? '')
    .replace('{y}', String(n.year))
    .split('{p}').join(n.parent)
    .replace('{a}', n.alsoFrom ?? '');
}

/** A plus-shaped path, centred on 0,0, arms `a` wide. */
function crossPath(r: number, a = r * 0.42): string {
  const f = (n: number) => n.toFixed(2);
  return `M${f(-a)} ${f(-r)}h${f(2 * a)}v${f(r - a)}h${f(r - a)}v${f(2 * a)}h${f(-(r - a))}v${f(r - a)}h${f(-2 * a)}v${f(-(r - a))}h${f(-(r - a))}v${f(-2 * a)}h${f(r - a)}z`;
}

function stateName(o: Outbreak, _lang?: Lang): string {
  const s = o.st ? getState(o.st) : null;
  return s ? s.name.en : (o.state ?? '');
}
function placeLine(o: Outbreak, lang: Lang): string {
  return [o.district, stateName(o, lang)].filter(Boolean).join(', ');
}
function weekText(week: number | null, year: number | null, lang: Lang): string {
  if (week == null || year == null) return '';
  return w('ofWeek', lang).replace('{w}', String(week)).replace('{y}', String(year));
}
const num = (v: number | string | null, _lang?: Lang) => (v == null ? '–' : typeof v === 'number' ? v.toLocaleString('en-IN') : v);

let healthPromise: Promise<HealthData> | null = null;
/** health.json, fetched once per page load (the map layer and the state page panel share it). */
export function loadHealth(): Promise<HealthData> {
  healthPromise ??= fetch('./data/health.json')
    .then((r) => {
      if (!r.ok) throw new Error(`health.json: ${r.status}`);
      return r.json() as Promise<HealthData>;
    })
    .catch((err) => {
      healthPromise = null;
      throw err;
    });
  return healthPromise;
}

/**
 * Health panel on state pages: this state's outbreaks, newest first.
 * stateDash.ts gives the empty <section data-sd-hl>; main.ts calls this after each render.
 */
export function fillHealthStateDash(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-hl]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadHealth()
    .then((d) => {
      if (!panel.isConnected) return;
      const list = d.items
        .filter((x) => x.st === code)
        .sort((a, b) => (b.reported ?? b.start ?? '').localeCompare(a.reported ?? a.start ?? '') || b.id.localeCompare(a.id));
      if (!list.length) return; // nothing reported: the panel stays hidden
      const weeks = [...d.reports]
        .sort((a, b) => (a.year ?? 0) * 100 + (a.week ?? 0) - ((b.year ?? 0) * 100 + (b.week ?? 0)))
        .map((r) => (r.week != null ? String(r.week) : '?'))
        .join(', ');
      const row = (x: Outbreak) => `<li class="hl-sd__row">
          <svg viewBox="-8 -8 16 16" aria-hidden="true"><path class="hl__x${crossClass([x])}" d="${crossPath(R)}"/></svg>
          <span class="hl-sd__what"><b>${esc(x.disease ?? '–')}</b> <span class="hl-sd__place">· ${esc(x.district ?? '')}${x.atState ? ' *' : ''}${x.newDistrict ? ` (${esc(w('shownIn'))} ${esc(x.newDistrict.parent)})` : ''}</span></span>
          <span class="hl-sd__facts">${esc(String(num(x.cases)))} ${esc(w(x.cases === 1 ? 'sdCase' : 'sdCases'))} · ${esc(String(num(x.deaths)))} ${esc(w(x.deaths === 1 ? 'sdDeath' : 'sdDeaths'))}${x.status ? ` · ${esc(x.status)}` : ''} · ${esc(weekText(x.week, x.year, lang))}</span>
          ${link(x.url, 'PDF', ` aria-label="${esc(w('pdf'))}: ${esc(x.id)}"`)}
        </li>`;
      panel.innerHTML = `
        <header class="panel__head"><h2 id="sd-hl">${esc(w('sdTitle'))}</h2><span class="wpanel__count">${list.length}</span></header>
        <div class="panel__body hl-sd">
          <ul class="hl-sd__list">${list.map(row).join('')}</ul>
          <p class="sdash__note">${esc(w('sdNote'))}${list.some((x) => x.atState) ? ` * ${esc(w('stateOnly'))}.` : ''} ${esc(w('noAdvice'))}</p>
          <p class="sdash__src">${link(d.source.list, w('credit'))} · ${esc(w('weeks'))} ${esc(weeks)} · ${esc(w('updated'))} ${esc(formatTime(d.updated, lang))}</p>
          <button type="button" class="wpanel__map" data-action="show-health">${esc(w('sdMore'))} →</button>
        </div>`;
      panel.hidden = false;
    })
    .catch((err) => console.error(err));
}

/** Key, note and source line under the map. Filled in once the data has loaded. */
export function healthShell(lang: Lang): string {
  const mark = (cls: string) => `<svg viewBox="-8 -8 16 16" aria-hidden="true"><path class="hl__x ${cls}" d="${crossPath(R)}"/></svg>`;
  return `
      <div class="livemap__hl" hidden>
        <span class="livemap__hlhead">${esc(w('legend', lang))}</span>
        <ul>
          <li>${mark('')}${esc(w('surveillance', lang))}</li>
          <li>${mark('hl__x--ctl')}${esc(w('control', lang))}</li>
          <li>${mark('hl__x--done')}${esc(w('completed', lang))}</li>
          <li>${mark('hl__x--old')}${esc(w('older', lang))}</li>
          <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><path class="hl__x" d="${crossPath(R)}"/><circle class="hl__nb" cx="6" cy="-6" r="3.6"/></svg>${esc(w('several', lang))}</li>
        </ul>
        <div class="livemap__hlfilter"></div>
        <p class="livemap__hlnote">${esc(w('hint', lang))}</p>
        <p class="livemap__hlsrc"></p>
      </div>`;
}

// The reader's choices stay while the page is open (the map is drawn again on every route change).
let hlDisease: string | null = null; // a disease key (lower case), or null for all
let hlWeeks = 4; // newest N weekly reports
const diseaseKey = (o: Outbreak) => (o.disease ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const reportOrder = (r: { week: number | null; year: number | null }) => (r.year ?? 0) * 100 + (r.week ?? 0);

export function createHealthLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
}) {
  const { section, svgEl, project, lang } = o;
  let data: HealthData | null = null;
  let requested = false;
  let marks: Mark[] = [];
  let newestKey = '';
  let lastHidden = -1;
  let placeHidden = 0;

  const reportKey = (week: number | null, year: number | null) => `${year}-${week}`;

  /** Reports in the chosen window, newest first. */
  function windowReports(d: HealthData): HealthReport[] {
    return [...d.reports].sort((a, b) => reportOrder(b) - reportOrder(a)).slice(0, Math.max(1, hlWeeks));
  }
  /** Outbreaks in the chosen weeks (before the disease filter). */
  function inWindow(d: HealthData): Outbreak[] {
    const keys = new Set(windowReports(d).map((r) => reportKey(r.week, r.year)));
    return d.items.filter((x) => keys.has(reportKey(x.week, x.year)));
  }
  /** Outbreaks shown: chosen weeks and disease. */
  function shown(d: HealthData): Outbreak[] {
    const items = inWindow(d);
    return hlDisease ? items.filter((x) => diseaseKey(x) === hlDisease) : items;
  }

  /** Disease and week buttons under the key. The commonest diseases in the chosen weeks, as IDSP spells them. */
  function filterRow(d: HealthData) {
    const el = section.querySelector<HTMLElement>('.livemap__hlfilter');
    if (!el) return;
    const counts = new Map<string, { n: number; names: Map<string, number> }>();
    for (const x of inWindow(d)) {
      const k = diseaseKey(x);
      if (!k) continue;
      const c = counts.get(k) ?? { n: 0, names: new Map() };
      c.n++;
      c.names.set(x.disease!.trim(), (c.names.get(x.disease!.trim()) ?? 0) + 1);
      counts.set(k, c);
    }
    const top = [...counts.entries()].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0])).slice(0, 6);
    if (hlDisease && !counts.has(hlDisease)) hlDisease = null;
    if (hlDisease && !top.some(([k]) => k === hlDisease)) top.push([hlDisease, counts.get(hlDisease)!]);
    const label = (c: { names: Map<string, number> }) => [...c.names.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const btn = (attr: string, value: string, text: string, on: boolean) =>
      `<button type="button" class="hl-f" ${attr}="${esc(value)}" aria-pressed="${on}">${esc(text)}</button>`;
    const n = d.reports.length;
    const weekChoices = [...new Set([1, Math.min(4, n), n])].filter((v) => v >= 1);
    el.innerHTML = `
      <span class="hl-f__group" role="group" aria-label="${esc(w('fDisease'))}"><span class="hl-f__lab">${esc(w('fDisease'))}:</span>
        ${btn('data-hl-dis', '', w('fAll'), !hlDisease)}${top.map(([k, c]) => btn('data-hl-dis', k, `${label(c)} (${c.n})`, hlDisease === k)).join('')}</span>
      ${n > 1 ? `<span class="hl-f__group" role="group" aria-label="${esc(w('fWeeks'))}"><span class="hl-f__lab">${esc(w('fWeeks'))}:</span>
        ${weekChoices.map((v) => btn('data-hl-wk', String(v), v === 1 ? w('fNewest') : v === n ? w('fAllWeeks').replace('{n}', String(n)) : w('fLast').replace('{n}', String(v)), Math.min(hlWeeks, n) === v)).join('')}</span>` : ''}`;
  }

  section.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-hl-dis], [data-hl-wk]');
    if (!b || !data) return;
    if (b.dataset.hlWk != null) hlWeeks = Number(b.dataset.hlWk) || 1;
    else hlDisease = b.dataset.hlDis || null;
    draw();
    section.querySelector<HTMLElement>(`[data-hl-${b.dataset.hlWk != null ? 'wk' : 'dis'}="${CSS.escape(b.dataset.hlWk ?? b.dataset.hlDis ?? '')}"]`)?.focus();
  });

  function draw() {
    const d = data;
    if (!d) return;
    const newest = windowReports(d)[0] ?? null;
    newestKey = newest ? reportKey(newest.week, newest.year) : '';
    filterRow(d);

    // one mark per place (district, or state middle when the district is not on our map)
    const groups = new Map<string, Outbreak[]>();
    for (const it of shown(d)) {
      if (it.lon == null || it.lat == null) continue;
      const key = it.d != null ? `d${it.d}` : `s${it.st}`;
      groups.set(key, [...(groups.get(key) ?? []), it]);
    }
    const list = [...groups.values()].map((items) =>
      items.sort((a, b) => (b.reported ?? b.start ?? '').localeCompare(a.reported ?? a.start ?? '') || b.id.localeCompare(a.id)),
    );
    const rankOf = (items: Outbreak[]) => {
      const newestHere = items.some((i) => reportKey(i.week, i.year) === newestKey) ? 1 : 0;
      const cases = Math.max(0, ...items.map((i) => (typeof i.cases === 'number' ? i.cases : 0)));
      // completed outbreaks give way to active ones in the no-overlap order
      const active = items.every(isCompleted) ? 0 : 2e7;
      return active + newestHere * 1e7 + cases + items.length * 0.5;
    };
    list.sort((a, b) => rankOf(b) - rankOf(a));

    const g = svgEl.querySelector<SVGGElement>('.layer-health')!;
    g.innerHTML = list
      .map((items, i) => {
        const first = items[0];
        const old = !items.some((x) => reportKey(x.week, x.year) === newestKey);
        const label = `${w('name', lang)}: ${diseaseList(items)} · ${placeLine(first, lang)}`;
        return `<g class="hl${old ? ' hl--old' : ''}" data-hl="${i}" display="none" tabindex="0" role="button" aria-label="${esc(label)}">
            <circle class="hl__hit" r="11"/>
            <path class="hl__x${crossClass(items)}${old ? ' hl__x--old' : ''}" d="${crossPath(R)}"/>
            ${items.length > 1 ? `<circle class="hl__nb" cx="6" cy="-6" r="4.4"/><text class="hl__n" x="6" y="-6" dy="0.35em">${items.length > 9 ? '9+' : items.length}</text>` : ''}
          </g>`;
      })
      .join('');
    const els = g.querySelectorAll<SVGGElement>('.hl');
    marks = list.map((items, i) => {
      const [x, y] = project(items[0].lon!, items[0].lat!);
      return { items, x, y, el: els[i], rank: rankOf(items) };
    });
    lastHidden = -1;
    sourceLine(0);
    o.redraw();
  }

  /** `hiddenItems`: outbreaks in view whose cross waits for more zoom. */
  function sourceLine(hiddenItems: number) {
    const d = data;
    const el = section.querySelector('.livemap__hlsrc');
    if (!d || !el) return;
    const all = inWindow(d).length;
    const total = shown(d).length;
    const old = Date.now() - new Date(d.updated).getTime() > 9 * 24 * HOUR; // updated once a week (pipeline/health-local.mjs)
    const win = windowReports(d).sort((a, b) => reportOrder(a) - reportOrder(b));
    const weeks = win.map((r) => (r.week != null ? String(r.week) : '?')).join(', ');
    const year = win[win.length - 1]?.year;
    const countText = total
      ? `${total.toLocaleString('en-IN')}${hlDisease ? ` ${esc(w('of'))} ${all.toLocaleString('en-IN')}` : ''} ${esc(w(all === 1 ? 'countOne' : 'count', lang))}`
      : esc(w('none', lang));
    el.innerHTML = [
      `${esc(w('layer', lang))}: ${countText}`,
      win.length ? `${esc(w(win.length === 1 ? 'weekOne' : 'weeks', lang))} ${esc(weeks)}${year ? ` (${year})` : ''}` : '',
      hiddenItems > 0 ? esc(w('hidden', lang).replace('{n}', String(hiddenItems))) : '',
      link(d.source.list, w('credit', lang)),
      `${esc(w('updated', lang))} ${esc(formatTime(d.updated, lang))}${old ? ` · <b class="hl-old">${esc(w('old', lang))}</b>` : ''}`,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  function ensure() {
    if (!layerOn.health || requested) return;
    requested = true;
    loadHealth()
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw();
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        const el = section.querySelector('.livemap__hlsrc');
        if (el) el.textContent = w('loadError', lang);
      });
  }

  function sync() {
    section.querySelector<HTMLElement>('.livemap__hl')!.hidden = !layerOn.health;
    ensure();
  }

  /**
   * Called in the map's placing pass after the other markers and before names: a cross
   * shows where it covers no story dot, port, badge or other cross (it then waits for
   * more zoom). Shown crosses reserve their room, so names keep off them.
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
    let hiddenItems = 0;
    for (const m of marks) {
      m.box = undefined;
      let show = !!layerOn.health;
      if (show) {
        const [sx, sy] = p.toScreen(m.x, m.y);
        const r = R + 1;
        // the number bubble (2 or more outbreaks) sits up and right of the cross: its room counts too
        const nb = m.items.length > 1 ? 11 : r;
        const box: [number, number, number, number] = [sx - r, sy - nb, sx + nb, sy + r];
        const inView = box[2] > 0 && box[0] < p.viewW && box[3] > 0 && box[1] < p.viewH;
        show = inView && !p.own.hits(...box) && !p.dotBoxes.hits(...box) && !p.taken.hits(...box);
        if (inView && !show) hiddenItems += m.items.length;
        if (show) {
          p.own.add(...box);
          p.dotBoxes.add(...box);
          m.box = box;
        }
      }
      if (show) {
        m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
        m.el.removeAttribute('display');
      } else m.el.setAttribute('display', 'none');
    }
    placeHidden = hiddenItems; // the source line is written by yieldTo, which runs after the names
  }

  /**
   * After the place names: a cross (or its number) that a name still landed on gives way, as a
   * capital's name may sit over markers when it has no other room. It shows again on zoom.
   */
  function yieldTo(names: Boxes) {
    if (!layerOn.health || !data) return;
    let gave = 0;
    const t = 1; // a little margin: name boxes are estimates
    for (const m of marks) {
      if (!m.box || m.el.hasAttribute('display')) continue;
      const [x0, y0, x1, y1] = m.box;
      if (names.hits(x0 - t, y0 - t, x1 + t, y1 + t)) {
        m.el.setAttribute('display', 'none');
        gave += m.items.length;
      }
    }
    // the source line says how many wait for more zoom (only rewritten when that changes)
    const hidden = placeHidden + gave;
    if (hidden !== lastHidden) {
      lastHidden = hidden;
      sourceLine(hidden);
    }
  }

  const markOf = (target: Element): Mark | null => {
    const el = target.closest('.hl');
    return el ? (marks[Number(el.getAttribute('data-hl'))] ?? null) : null;
  };

  const row = (k: WordKey, value: string, attrs = '') => `<li><span>${esc(w(k, lang))}</span><b${attrs}>${esc(value)}</b></li>`;

  function one(x: Outbreak, d: HealthData, withPlace: boolean): string {
    const rep = d.reports.find((r) => r.url === x.url);
    const repLine = [weekText(x.week, x.year, lang), rep?.from && rep?.to ? `${formatDate(rep.from, lang)} – ${formatDate(rep.to, lang)}` : '']
      .filter(Boolean)
      .join(', ');
    return `
      <h3 class="pop__hlhead"><svg viewBox="-8 -8 16 16" aria-hidden="true"><path class="hl__x${crossClass([x])}" d="${crossPath(R)}"/></svg><span lang="en">${esc(x.disease ?? '–')}</span></h3>
      <ul class="pop__ptrows">
        ${withPlace ? row('district', placeLine(x, lang)) : ''}
        ${row('cases', num(x.cases, lang))}
        ${row('deaths', num(x.deaths, lang))}
        ${x.start ? row('start', formatDate(x.start, lang)) : ''}
        ${x.reported ? row('reported', formatDate(x.reported, lang)) : ''}
        ${x.status ? row('status', x.status, ' lang="en"') : ''}
        ${repLine ? row('reportWeek', repLine) : ''}
        ${row('idOf', x.id, ' lang="en"')}
      </ul>
      ${x.late ? `<p class="pop__note hl-pop__late">${esc(w('late', lang))}</p>` : ''}
      ${x.atState ? `<p class="pop__note">${esc(w('stateOnly', lang))}</p>` : ''}
      ${x.newDistrict ? `<p class="pop__note">${esc(newDistrictText(x))} · ${link(x.newDistrict.source, w('newSource'))}</p>` : ''}
      ${x.note ? `<details class="hl-pop__note"><summary>${esc(w('idspNote', lang))}</summary><p lang="en">${esc(x.note)}</p></details>` : ''}
      <div class="pop__meta">${link(x.url, w('pdf', lang))}</div>`;
  }

  function card(m: Mark, d: HealthData): string {
    const first = m.items[0];
    const many = m.items.length > 1;
    return `<button type="button" class="pop__close" aria-label="${esc(w('close', lang))}">×</button>
      <div class="pop__chips"><span>${esc(w('layer', lang))}</span><span>${esc(w('name', lang))}</span></div>
      ${many ? `<p class="pop__hlplace"><b>${esc(placeLine(first, lang))}</b> · ${m.items.length} ${esc(w('more', lang))}</p>` : ''}
      ${m.items.map((x, i) => `${i ? '<hr class="hl-pop__sep">' : ''}${one(x, d, !many)}`).join('')}
      <p class="pop__note hl-pop__advice">${esc(w('noAdvice', lang))}</p>
      <div class="pop__meta">${link(d.source.list, w('list', lang))}</div>
      <p class="pop__note">${esc(w('credit', lang))}</p>`;
  }

  return {
    sync,
    place,
    yieldTo,
    /** Hover text, or '' if the pointer is not on a health cross. */
    tip(target: Element): string {
      if (!data || !layerOn.health) return '';
      const m = markOf(target);
      if (!m) return '';
      const x = m.items[0];
      const more = m.items.length > 1 ? ` · +${m.items.length - 1}` : '';
      const nums = `${esc(w('cases', lang))} ${esc(num(x.cases, lang))}${typeof x.deaths === 'number' && x.deaths > 0 ? ` · ${esc(w('deaths', lang))} ${esc(num(x.deaths, lang))}` : ''}`;
      return `<strong><span lang="en">${esc(x.disease ?? '')}</span> · ${esc(placeLine(x, lang))}</strong><span>${nums}${x.reported ? ` · ${esc(formatDate(x.reported, lang))}` : ''}${more}</span>`;
    },
    /** The tap card for a health cross, or null. */
    card(target: Element): { html: string; el: Element } | null {
      if (!data || !layerOn.health) return null;
      const m = markOf(target);
      return m ? { html: card(m, data), el: m.el } : null;
    },
  };
}
