import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatDate, formatTime, safeUrl } from '../lib/html';
import { pick } from '../lib/i18n';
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

// ---------- words (English / Hindi)

const W = {
  layer: { en: 'Health', hi: 'स्वास्थ्य' },
  name: { en: 'Disease outbreak', hi: 'रोग का प्रकोप' },
  legend: { en: 'Disease outbreaks reported by states to IDSP:', hi: 'राज्यों द्वारा IDSP को बताए गए रोग प्रकोप:' },
  surveillance: { en: 'Under surveillance', hi: 'निगरानी में (Under Surveillance)' },
  control: { en: 'Under control', hi: 'नियंत्रण में (Under Control)' },
  completed: { en: 'Completed (IDSP)', hi: 'पूरा (IDSP: Completed)' },
  older: { en: 'Earlier weeks', hi: 'पिछले हफ़्ते' },
  several: { en: '2 or more in one district', hi: 'एक ज़िले में 2 या ज़्यादा' },
  hint: {
    en: 'Official weekly reports; IDSP publishes them some weeks after the outbreak week. Facts as IDSP gives them, not medical advice.',
    hi: 'आधिकारिक साप्ताहिक रिपोर्ट; IDSP इन्हें प्रकोप वाले हफ़्ते के कुछ हफ़्ते बाद प्रकाशित करता है। जानकारी वैसी ही जैसी IDSP देता है, यह चिकित्सा सलाह नहीं है।',
  },
  credit: {
    en: 'Outbreak reports: Integrated Disease Surveillance Programme (IDSP), NCDC, Ministry of Health & Family Welfare',
    hi: 'प्रकोप रिपोर्ट: एकीकृत रोग निगरानी कार्यक्रम (IDSP), NCDC, स्वास्थ्य एवं परिवार कल्याण मंत्रालय',
  },
  count: { en: 'outbreaks', hi: 'प्रकोप' },
  countOne: { en: 'outbreak', hi: 'प्रकोप' },
  none: { en: 'no outbreaks in these reports', hi: 'इन रिपोर्टों में कोई प्रकोप नहीं' },
  weeks: { en: 'IDSP weeks', hi: 'IDSP हफ़्ते' },
  week: { en: 'Week', hi: 'हफ़्ता' },
  hidden: { en: '{n} more: zoom in', hi: '{n} और: ज़ूम करें' },
  updated: { en: 'checked', hi: 'जांचा गया' },
  loadError: { en: 'Health: outbreak reports could not be loaded.', hi: 'स्वास्थ्य: प्रकोप रिपोर्ट लोड नहीं हो सकीं।' },
  old: { en: 'not checked for over 2 days', hi: '2 दिन से ज़्यादा से जांचा नहीं गया' },
  district: { en: 'District', hi: 'ज़िला' },
  stateOnly: { en: 'District not found on our map: shown at the middle of the state', hi: 'ज़िला हमारे नक्शे पर नहीं मिला: राज्य के बीच में दिखाया गया' },
  cases: { en: 'Cases', hi: 'मामले' },
  deaths: { en: 'Deaths', hi: 'मौतें' },
  start: { en: 'Outbreak began', hi: 'प्रकोप शुरू' },
  reported: { en: 'Reported', hi: 'सूचना दी गई' },
  status: { en: 'Status', hi: 'स्थिति' },
  reportWeek: { en: 'IDSP report', hi: 'IDSP रिपोर्ट' },
  late: { en: 'Reported late (earlier week)', hi: 'देर से बताया गया (पिछला हफ़्ता)' },
  idspNote: { en: 'IDSP comment and action taken', hi: 'IDSP की टिप्पणी और की गई कार्रवाई (अंग्रेज़ी में)' },
  pdf: { en: 'IDSP weekly report (PDF)', hi: 'IDSP साप्ताहिक रिपोर्ट (PDF)' },
  list: { en: 'All IDSP weekly reports', hi: 'IDSP की सभी साप्ताहिक रिपोर्ट' },
  inEnglish: { en: '', hi: 'रोग और स्थिति IDSP के अपने शब्दों में (अंग्रेज़ी)।' },
  noAdvice: {
    en: 'As reported by IDSP. India Monitor adds no medical advice of its own.',
    hi: 'जैसा IDSP ने बताया। India Monitor अपनी ओर से कोई चिकित्सा सलाह नहीं देता।',
  },
  idOf: { en: 'IDSP ID', hi: 'IDSP ID' },
  more: { en: 'outbreaks in this district', hi: 'इस ज़िले में प्रकोप' },
  ofWeek: { en: 'week {w} of {y}', hi: '{y} का हफ़्ता {w}' },
  close: { en: 'Close', hi: 'बंद करें' },
} as const;
type WordKey = keyof typeof W;
const w = (k: WordKey, lang: Lang) => pick(W[k], lang);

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

/** A plus-shaped path, centred on 0,0, arms `a` wide. */
function crossPath(r: number, a = r * 0.42): string {
  const f = (n: number) => n.toFixed(2);
  return `M${f(-a)} ${f(-r)}h${f(2 * a)}v${f(r - a)}h${f(r - a)}v${f(2 * a)}h${f(-(r - a))}v${f(r - a)}h${f(-2 * a)}v${f(-(r - a))}h${f(-(r - a))}v${f(-2 * a)}h${f(r - a)}z`;
}

function stateName(o: Outbreak, lang: Lang): string {
  const s = o.st ? getState(o.st) : null;
  return s ? pick(s.name, lang) : (o.state ?? '');
}
function placeLine(o: Outbreak, lang: Lang): string {
  return [o.district, stateName(o, lang)].filter(Boolean).join(', ');
}
function weekText(week: number | null, year: number | null, lang: Lang): string {
  if (week == null || year == null) return '';
  return w('ofWeek', lang).replace('{w}', String(week)).replace('{y}', String(year));
}
const num = (v: number | string | null, lang: Lang) => (v == null ? '–' : typeof v === 'number' ? v.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN') : v);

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
        <p class="livemap__hlnote">${esc(w('hint', lang))}</p>
        <p class="livemap__hlsrc"></p>
      </div>`;
}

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

  function draw() {
    const d = data;
    if (!d) return;
    const newest = d.reports.reduce<HealthReport | null>(
      (a, r) => (!a || (r.year ?? 0) * 100 + (r.week ?? 0) > (a.year ?? 0) * 100 + (a.week ?? 0) ? r : a),
      null,
    );
    newestKey = newest ? reportKey(newest.week, newest.year) : '';

    // one mark per place (district, or state middle when the district is not on our map)
    const groups = new Map<string, Outbreak[]>();
    for (const it of d.items) {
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
    const total = d.items.length;
    const old = Date.now() - new Date(d.updated).getTime() > 9 * 24 * HOUR; // updated once a week (pipeline/health-local.mjs)
    const weeks = [...d.reports]
      .sort((a, b) => (a.year ?? 0) * 100 + (a.week ?? 0) - ((b.year ?? 0) * 100 + (b.week ?? 0)))
      .map((r) => (r.week != null ? String(r.week) : '?'))
      .join(', ');
    const year = d.reports[0]?.year;
    el.innerHTML = [
      `${esc(w('layer', lang))}: ${total ? `${total.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')} ${esc(w(total === 1 ? 'countOne' : 'count', lang))}` : esc(w('none', lang))}`,
      d.reports.length ? `${esc(w('weeks', lang))} ${esc(weeks)}${year ? ` (${year})` : ''}` : '',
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
    fetch('./data/health.json')
      .then((r) => {
        if (!r.ok) throw new Error(`health.json: ${r.status}`);
        return r.json() as Promise<HealthData>;
      })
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
      ${x.note ? `<details class="hl-pop__note"><summary>${esc(w('idspNote', lang))}</summary><p lang="en">${esc(x.note)}</p></details>` : ''}
      <div class="pop__meta">${link(x.url, w('pdf', lang))}</div>`;
  }

  function card(m: Mark, d: HealthData): string {
    const first = m.items[0];
    const many = m.items.length > 1;
    return `<button type="button" class="pop__close" aria-label="${esc(w('close', lang))}">×</button>
      <div class="pop__chips"><span>${esc(w('layer', lang))}</span><span>${esc(w('name', lang))}</span>${lang === 'hi' ? '<span lang="en">English</span>' : ''}</div>
      ${many ? `<p class="pop__hlplace"><b>${esc(placeLine(first, lang))}</b> · ${m.items.length} ${esc(w('more', lang))}</p>` : ''}
      ${m.items.map((x, i) => `${i ? '<hr class="hl-pop__sep">' : ''}${one(x, d, !many)}`).join('')}
      ${lang === 'hi' ? `<p class="pop__note">${esc(w('inEnglish', lang))}</p>` : ''}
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
