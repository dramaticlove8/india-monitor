import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatTime, safeUrl } from '../lib/html';
import { t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/methane.css';

// The "Methane plumes" map layer: places in India where satellites saw a big methane
// plume, from public/data/methane.json (written by pipeline/methane.mjs from UNEP IMEO's
// Methane Alert and Response System data on the Eye on Methane platform, CC BY-NC-SA 4.0).
// One sign per SOURCE (a place where one or more plumes were seen), with its plumes in the card.
// Only sharp satellites (EMIT, EnMAP, PRISMA, Landsat, Sentinel-2); coarse Sentinel-5P
// plumes are left out (owner's choice). Terms: docs/methane-sources.md.
//
// Look: a pink wisp (a soft tear-drop) that leans the way the wind blew at the latest
// plume, with a small core whose shape tells the sector. Bigger wisp = bigger plume seen.
// liveMap.ts calls place() after names and the other markers (plumes give way to them),
// and tip()/card() for hover and tap ("methane plumes layer").

export type MthSector = 'waste' | 'oilgas' | 'coal' | 'steel' | 'other';

/** [time UTC, satellite index, kg/h or null, kg/h uncertainty or null, wind east m/s, wind north m/s, 1 = notified] */
type PlumeRow = [string, number, number | null, number | null, number | null, number | null, 0 | 1];

export interface MthSource {
  id: string;
  lat: number;
  lon: number;
  st: string;
  district: string;
  offshoreKm?: number;
  sector: MthSector;
  type: string | null;
  persistency: number | null;
  persistencyCat: string | null;
  status: string | null;
  notified: string | null;
  feedback: string | null;
  n: number;
  maxRate: number | null;
  plumes: PlumeRow[];
}

export interface MethaneData {
  generatedAt: string;
  sourceFileTime: string | null;
  source: { name: string; dataset: string; url: string; download: string; dictionary: string; terms: string; licence: string; licenceUrl: string };
  changes: string;
  satellites: string[];
  sources: MthSource[];
}

interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}

// ---------- text (this layer's own; the site is English only) ----------

const S = {
  layer: 'Methane plumes',
  chip: 'Satellite estimate',
  waste: 'Waste and landfills',
  oilgas: 'Oil and gas',
  coal: 'Coal mining',
  steel: 'Steel',
  other: 'Other',
  switchHint: 'Tap to hide or show',
  keySize: 'Bigger wisp = bigger plume seen',
  keyWind: 'Tail = the way the wind blew',
  keyOld: 'Pale = no plume in the last year, or possibly stopped',
  note: 'Places in India where satellites saw a big methane plume (UNEP’s Methane Alert and Response System). Each rate is an estimate from one moment, not an average. Signs give way to names and other markers until you zoom in.',
  places: 'places',
  plumesWord: 'plumes',
  loadError: 'Methane data could not be loaded.',
  latest: 'Latest plume',
  rate: 'Estimated rate',
  noRate: 'not estimated',
  biggest: 'Biggest seen',
  satellite: 'Satellite',
  sector: 'Sector',
  sourceType: 'Source',
  count: 'Plumes seen here',
  since: 'since',
  howOften: 'How often (last 6 months)',
  statusNow: 'Status (IMEO)',
  notified: 'Reported by UNEP to government or company',
  feedback: 'Reply received',
  yes: 'yes',
  no: 'no',
  history: 'Plumes, newest first',
  more: 'and {n} more',
  offshore: 'at sea, about {km} km from',
  unit: 'kg/h',
  plusMinus: '±',
  cardNote: 'A satellite estimate of how fast methane was leaking when the picture was taken. It may not show the usual amount. The place is where IMEO puts the source; the cause is not confirmed.',
  credit: 'Data: UNEP IMEO, Eye on Methane (MARS)',
  changed: 'Filtered to India and shortened by India Monitor',
  updated: 'IMEO file of',
} as const;
type SKey = keyof typeof S;
const s = (key: SKey): string => S[key];

/** IMEO's source types, in plain words. */
const TYPE: Record<string, string> = {
  Landfill: 'Landfill',
  'Dumping site': 'Waste dumping site',
  'O&G facility (generic)': 'Oil and gas site (equipment not known)',
  'O&G source (generic)': 'Oil and gas source (equipment not known)',
  'Well head': 'Well head',
  'Gathering and boosting facilities': 'Gas gathering and boosting station',
  'Steel Plant': 'Steel plant',
  'Offshore platform': 'Offshore platform',
  'Tank batteries': 'Storage tanks',
  UGS: 'Underground gas storage',
  'Venting shaft': 'Mine ventilation shaft',
  Flare: 'Flare stack',
  Pit: 'Pit',
  'Blowdown stack': 'Blowdown stack',
};
const STATUS: Record<string, string> = {
  Ongoing: 'Ongoing: plume seen in the last 6 months',
  'In review': 'In review: newer clear pictures are being checked',
  Undetermined: 'Not known: no sharp pictures in the last 6 months',
  'Potentially ceased': 'Possibly stopped',
};
const OFTEN: Record<string, string> = {
  persistent: 'Nearly always (over 80% of clear looks)',
  frequent: 'Often (20–80% of clear looks)',
  sporadic: 'Now and then (up to 20% of clear looks)',
  absent: 'Not seen in the last 6 months',
  undetermined: 'Not known (too few clear looks)',
};
const word = (m: Record<string, string>, v: string | null) => (v ? (m[v] ?? v) : undefined);

// ---------- look ----------

const SECTORS: MthSector[] = ['waste', 'oilgas', 'coal', 'steel'];
/** Size class from the biggest plume seen (kg/h): 0 small, 1 middle, 2 big. */
const sizeClass = (r: number | null): 0 | 1 | 2 => (r == null || r < 1500 ? 0 : r < 5000 ? 1 : 2);
const TAIL = [13, 18, 24]; // wisp length in screen pixels
const HALF = [4, 5.2, 6.6]; // wisp half-width at its widest
const CORE = 3;
const YEAR = 365 * 86400_000;
/** How far (screen pixels) a sign may move off its real spot when a name or marker is there. */
const NUDGE_MAX = 15;
/** Spots tried in turn: the real place, then rings of 7, 11 and 15 px (up first, then around). */
const NUDGES: [number, number][] = [[0, 0]];
for (const r of [7, 11, 15]) for (let a = 0; a < 8; a++) {
  const t = -Math.PI / 2 + (a * Math.PI) / 4;
  NUDGES.push([Math.round(r * Math.cos(t)), Math.round(r * Math.sin(t))]);
}

/** A soft tear-drop from the source (0,0) along +x; the group is rotated to the wind. */
function wispPath(c: 0 | 1 | 2): string {
  const L = TAIL[c];
  const w = HALF[c];
  const f = (n: number) => n.toFixed(1);
  return `M0 ${f(-w * 0.75)}C${f(L * 0.35)} ${f(-w * 1.25)} ${f(L * 0.8)} ${f(-w)} ${f(L)} 0C${f(L * 0.8)} ${f(w)} ${f(L * 0.35)} ${f(w * 1.25)} 0 ${f(w * 0.75)}A${f(w * 0.75)} ${f(w * 0.75)} 0 0 1 0 ${f(-w * 0.75)}Z`;
}
/** Core sign by sector: circle = waste, diamond = oil and gas, square = coal, triangle = steel. */
function coreSvg(sector: MthSector, r = CORE): string {
  const f = (n: number) => n.toFixed(2);
  if (sector === 'oilgas') return `<path class="mth__core" d="M0 ${f(-r * 1.3)}L${f(r * 1.3)} 0L0 ${f(r * 1.3)}L${f(-r * 1.3)} 0Z"/>`;
  if (sector === 'coal') return `<rect class="mth__core" x="${f(-r)}" y="${f(-r)}" width="${f(r * 2)}" height="${f(r * 2)}"/>`;
  if (sector === 'steel') return `<path class="mth__core" d="M0 ${f(-r * 1.35)}L${f(r * 1.25)} ${f(r)}L${f(-r * 1.25)} ${f(r)}Z"/>`;
  return `<circle class="mth__core" r="${f(r)}"/>`;
}
/** Screen angle (degrees) the tail points to: downwind of the latest plume with wind; up-right if none. */
function windAngle(src: MthSource): number {
  const p = src.plumes.find((r) => r[4] != null && r[5] != null && (r[4] !== 0 || r[5] !== 0));
  return p ? (Math.atan2(-(p[5] as number), p[4] as number) * 180) / Math.PI : -45;
}
const isPale = (src: MthSource, now: number) =>
  src.status === 'Potentially ceased' || !src.plumes.length || now - Date.parse(src.plumes[0][0]) > YEAR;

function markSvg(src: MthSource, c: 0 | 1 | 2, angle: number): string {
  return `<g class="mth__wind" transform="rotate(${angle.toFixed(0)})"><path class="mth__wisp" d="${wispPath(c)}"/></g>${coreSvg(src.sector)}`;
}

/** Shown sectors (switches in the key). Kept while the visitor moves between pages. */
export const mthShowSector: Record<MthSector, boolean> = { waste: true, oilgas: true, coal: true, steel: true, other: true };

const link = (url: string, text: string, attrs = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${attrs}>${esc(text)} ↗</a>`;
const satName = (v: string | undefined) => (v ? v.replace(/\s+-\s+(.+)$/, ' ($1)') : '–');

/** Key, note and source under the map (shown while the layer is on). */
export function methaneShell(_lang: Lang): string {
  const sw = (x: MthSector) =>
    `<li><button type="button" class="mth-sw" data-mths="${x}" aria-pressed="${mthShowSector[x]}" title="${esc(s('switchHint'))}">
      <svg viewBox="-9 -9 18 18" aria-hidden="true"><g class="mth mth--${x}">${coreSvg(x, 3.4)}</g></svg>${esc(s(x))}</button></li>`;
  const sample = (c: 0 | 1 | 2, pale = false) =>
    `<svg viewBox="-4 -8 26 16" aria-hidden="true"><g class="mth mth--waste${pale ? ' mth--pale' : ''}">${markSvg({ sector: 'waste' } as MthSource, c, 0)}</g></svg>`;
  return `
      <div class="livemap__mth" hidden>
        <span class="livemap__mthhead">${esc(s('layer'))}:</span>
        <ul>${SECTORS.map(sw).join('')}</ul>
        <ul class="livemap__mthkey">
          <li>${sample(0)}${sample(2)}${esc(s('keySize'))}</li>
          <li>${esc(s('keyWind'))}</li>
          <li>${sample(1, true)}${esc(s('keyOld'))}</li>
        </ul>
        <p class="livemap__mthnote">${esc(s('note'))}</p>
        <p class="livemap__mthsrc"></p>
      </div>`;
}

function creditHtml(d: MethaneData): string {
  return `${link(d.source.url, s('credit'))} <a href="${esc(safeUrl(d.source.licenceUrl))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(d.source.licence)}</a> · ${esc(s('changed'))}`;
}

export function createMethaneLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
}) {
  const { section, svgEl, project, lang } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-methane')!;
  const loc = 'en-IN';
  const fmt = (n: number) => n.toLocaleString(loc, { maximumFractionDigits: 0 });
  const day = (isoTime: string) => new Date(isoTime).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  const rateText = (r: number | null, sd: number | null) =>
    r == null ? s('noRate') : `${fmt(r)}${sd ? ` ${s('plusMinus')} ${fmt(sd)}` : ''} ${s('unit')}`;

  let data: MethaneData | null = null;
  let requested = false;
  type Mark = { src: MthSource; x: number; y: number; c: 0 | 1 | 2; el: SVGGElement; at: SVGGElement; lead: SVGLineElement; dx: number; dy: number };
  let marks: Mark[] = [];

  section.querySelector('.livemap__mth')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.mth-sw');
    if (!b) return;
    const x = b.dataset.mths as MthSector;
    mthShowSector[x] = !mthShowSector[x];
    b.setAttribute('aria-pressed', String(mthShowSector[x]));
    o.redraw();
  });

  const where = (src: MthSource) => {
    const st = getState(src.st);
    const place = [src.district, st ? st.name[lang] : src.st].filter(Boolean).join(', ');
    return src.offshoreKm ? `${s('offshore').replace('{km}', String(src.offshoreKm))} ${place}` : place;
  };
  const typeName = (src: MthSource) => word(TYPE, src.type) ?? s(src.sector);

  function draw(d: MethaneData) {
    const now = Date.now();
    // Sorted biggest first in the file: the biggest get the room first; drawn last so they sit on top.
    const list = d.sources.map((src) => ({ src, c: sizeClass(src.maxRate) }));
    group.innerHTML = list
      .map(({ src, c }, i) => `<g class="mth mth--${src.sector}${isPale(src, now) ? ' mth--pale' : ''}" data-mth="${i}" display="none" tabindex="0" role="button"
          aria-label="${esc(`${s('layer')}: ${typeName(src)}, ${where(src)}`)}"><g class="mth__at"><line class="mth__lead" x1="0" y1="0" x2="0" y2="0" display="none"/>${markSvg(src, c, windAngle(src))}</g></g>`)
      .reverse()
      .join('');
    const byIndex = new Map<number, SVGGElement>();
    group.querySelectorAll<SVGGElement>('.mth').forEach((el) => byIndex.set(Number(el.dataset.mth), el));
    marks = list.map(({ src, c }, i) => {
      const [x, y] = project(src.lon, src.lat);
      const el = byIndex.get(i)!;
      return { src, x, y, c, el, at: el.querySelector<SVGGElement>('.mth__at')!, lead: el.querySelector<SVGLineElement>('.mth__lead')!, dx: 0, dy: 0 };
    });
    const plumes = d.sources.reduce((n, x) => n + x.n, 0);
    section.querySelector('.livemap__mthsrc')!.innerHTML =
      `${esc(s('layer'))}: ${fmt(d.sources.length)} ${esc(s('places'))}, ${fmt(plumes)} ${esc(s('plumesWord'))} · ${creditHtml(d)}` +
      (d.sourceFileTime ? ` · ${esc(s('updated'))} ${esc(formatTime(d.sourceFileTime, lang))}` : '');
    o.redraw();
  }

  function ensure() {
    if (!layerOn.methane || requested) return;
    requested = true;
    fetch('./data/methane.json')
      .then((r) => {
        if (!r.ok) throw new Error(`methane.json: ${r.status}`);
        return r.json() as Promise<MethaneData>;
      })
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw(d);
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__mthsrc')!.textContent = s('loadError');
      });
  }

  function sync() {
    section.querySelector<HTMLElement>('.livemap__mth')!.hidden = !layerOn.methane;
    ensure();
  }

  /**
   * After every name and every other layer's marker: a source shows only where its core
   * covers no name, badge, story dot, other marker or other methane sign. Most sources are
   * in big cities (landfills), right under a city's name, so when its own spot is taken the
   * sign may move up to NUDGE_MAX screen pixels to the nearest free spot, with a thin line
   * back to the real place. The faint tail may lie over things. Its box then goes into
   * dotBoxes, so later layers (farming, floods, fire circles) keep off it.
   */
  function place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; k: number; taken: Boxes; dotBoxes: Boxes; own: Boxes }) {
    if (!layerOn.methane) {
      for (const m of marks) m.el.setAttribute('display', 'none');
      return;
    }
    // Markers other layers draw without putting them in the shared grids.
    const rect = svgEl.getBoundingClientRect();
    svgEl.querySelectorAll('.layer-oilgas .og, .layer-earthquakes .eq__c, .net-ic, .layer-industry .ind:not([display="none"]) .ind__disc').forEach((el) => {
      if (el.closest('[display="none"]')) return;
      const r = el.getBoundingClientRect();
      if (r.width || r.height) p.own.add(r.left - rect.left, r.top - rect.top, r.right - rect.left, r.bottom - rect.top);
    });
    const R = CORE + 2;
    const shownBoxes: [number, number, number, number][] = [];
    for (const m of marks) {
      let at: [number, number] | undefined;
      if (mthShowSector[m.src.sector]) {
        const [sx, sy] = p.toScreen(m.x, m.y);
        if (sx > -NUDGE_MAX && sx < p.viewW + NUDGE_MAX && sy > -NUDGE_MAX && sy < p.viewH + NUDGE_MAX) {
          at = NUDGES.find(([dx, dy]) => {
            const b: [number, number, number, number] = [sx + dx - R, sy + dy - R, sx + dx + R, sy + dy + R];
            return b[2] > 0 && b[0] < p.viewW && b[3] > 0 && b[1] < p.viewH && !p.taken.hits(...b) && !p.dotBoxes.hits(...b) && !p.own.hits(...b);
          });
          if (at) {
            const b: [number, number, number, number] = [sx + at[0] - R, sy + at[1] - R, sx + at[0] + R, sy + at[1] + R];
            p.own.add(...b);
            shownBoxes.push(b);
          }
        }
      }
      if (at) {
        m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
        if (m.dx !== at[0] || m.dy !== at[1]) {
          m.dx = at[0];
          m.dy = at[1];
          m.at.setAttribute('transform', `translate(${at[0]},${at[1]})`);
          m.lead.setAttribute('x1', String(-at[0]));
          m.lead.setAttribute('y1', String(-at[1]));
          if (at[0] || at[1]) m.lead.removeAttribute('display');
          else m.lead.setAttribute('display', 'none');
        }
        m.el.removeAttribute('display');
      } else {
        m.el.setAttribute('display', 'none');
      }
    }
    for (const b of shownBoxes) p.dotBoxes.add(...b);
  }

  const sourceOf = (target: Element): MthSource | null => {
    const el = target.closest('.mth[data-mth]');
    return el && data ? (data.sources[Number(el.getAttribute('data-mth'))] ?? null) : null;
  };
  const latestRated = (src: MthSource) => src.plumes.find((r) => r[2] != null);

  function tip(target: Element): string {
    const src = sourceOf(target);
    if (!src || !layerOn.methane || !data) return '';
    const last = src.plumes[0];
    const rated = latestRated(src);
    return `<strong>${esc(typeName(src))}</strong><span>${esc(
      [where(src), last ? `${s('latest')} ${day(last[0])}` : '', rated ? rateText(rated[2], null) : ''].filter(Boolean).join(' · '),
    )}</span>`;
  }

  const row = (key: SKey, value: string | undefined, attrs = '') =>
    value == null || value === '' ? '' : `<li><span>${esc(s(key))}</span><b${attrs}>${esc(value)}</b></li>`;
  const yn = (v: string | null) => (v === 'Yes' ? s('yes') : v === 'No' ? s('no') : undefined);

  function sourceCard(src: MthSource, d: MethaneData): string {
    const last = src.plumes[0];
    const first = src.plumes[src.plumes.length - 1];
    const rated = latestRated(src);
    const sat = (r: PlumeRow | undefined) => (r ? satName(d.satellites[r[1]]) : undefined);
    const SHOW = 8;
    const hist = src.plumes.length > 1
      ? `<p class="mth-sub">${esc(s('history'))}</p><ul class="mth-list">${src.plumes
        .slice(0, SHOW)
        .map((r) => `<li><b>${esc(day(r[0]))}</b> · ${esc(rateText(r[2], null))} · <span lang="en">${esc(sat(r) ?? '')}</span></li>`)
        .join('')}${src.plumes.length > SHOW ? `<li>${esc(s('more').replace('{n}', fmt(src.plumes.length - SHOW)))}</li>` : ''}</ul>`
      : '';
    const notifiedShown = src.notified === 'Yes' || src.notified === 'No';
    return `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips"><span>${esc(s('layer'))}</span><span>${esc(s('chip'))}</span></div>
      <h3 class="mth-head"><svg viewBox="-7 -9 26 18" aria-hidden="true"><g class="mth mth--${src.sector}">${markSvg(src, sizeClass(src.maxRate), windAngle(src))}</g></svg><span>${esc(typeName(src))}</span></h3>
      <p class="pop__place">${esc(where(src))}</p>
      <ul class="pop__og">
        ${row('latest', last ? day(last[0]) : undefined)}
        ${row('rate', last ? rateText(last[2], last[3]) : undefined)}
        ${rated && rated !== last ? row('rate', `${rateText(rated[2], rated[3])} (${day(rated[0])})`) : ''}
        ${row('satellite', sat(last), ' lang="en"')}
        ${row('sector', s(src.sector))}
        ${row('count', `${fmt(src.n)}${first && src.n > 1 ? ` · ${s('since')} ${day(first[0])}` : ''}`)}
        ${src.n > 1 && src.maxRate != null ? row('biggest', rateText(src.maxRate, null)) : ''}
        ${row('howOften', word(OFTEN, src.persistencyCat))}
        ${row('statusNow', word(STATUS, src.status))}
        ${notifiedShown ? row('notified', yn(src.notified)) : ''}
        ${notifiedShown && (src.feedback === 'Yes' || src.feedback === 'No') ? row('feedback', yn(src.feedback)) : ''}
      </ul>
      ${hist}
      <p class="pop__note">${esc(s('cardNote'))}</p>
      <div class="pop__meta">${creditHtml(d)}${d.sourceFileTime ? ` · ${esc(s('updated'))} ${esc(formatTime(d.sourceFileTime, lang))}` : ''}</div>`;
  }

  /** Tap on a source: the card, and the element to mark active. */
  function card(target: Element): { html: string; el: Element | null } | null {
    if (!data || !layerOn.methane) return null;
    const src = sourceOf(target);
    return src ? { html: sourceCard(src, data), el: target.closest('.mth') } : null;
  }

  return { sync, place, tip, card };
}
