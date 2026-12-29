import type { ZoomTransform } from 'd3-zoom';
import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatTime, safeUrl } from '../lib/html';
import { pick, t, type StringKey } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/fires.css';

// Forest and farm fires layer: satellite heat detections from NASA FIRMS (VIIRS on
// NOAA-20/21, MODIS on Aqua), last 48 hours. Data: web/public/data/fires.json, written by
// pipeline/fires.mjs. Terms and credit: docs/fire-sources.md.
//
// Fast on cheap phones: at India zoom one circle per district shows the number of
// detections; zoomed in, every detection is a dot, but all dots together are only six
// SVG paths (zero-length lines with round caps that keep their screen size), and a tap
// finds the nearest dot by distance instead of needing one element per dot.
//
// liveMap.ts calls this file at a few marked spots ("fires layer").

interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}

export interface FiresData {
  sample: boolean;
  generatedAt: string;
  windowHours: number;
  source: { name: string; url: string; terms: string };
  credit: string;
  satellites: { id: string; satellite: string; instrument: string; ok: boolean }[];
  total: number;
  truncated: boolean;
  timeBase: string;
  /** [lat, lon, minutes after timeBase, satellite index, confidence (l/n/h or %), FRP MW or null, 1 = night, district index] */
  points: [number, number, number, number, string | number | null, number | null, 0 | 1, number][];
  /** [state code, district name, district index, detections, highest FRP, latest detection] */
  districts: [string, string, number, number, number, string][];
}

interface Fire {
  lat: number;
  lon: number;
  t: number;
  sat: number;
  conf: string | number | null;
  frp: number | null;
  night: boolean;
  d: number;
  x: number;
  y: number;
}

interface Bubble {
  st: string;
  name: string;
  n: number;
  frp: number;
  last: string;
  x: number;
  y: number;
  el: SVGGElement;
  circle: SVGCircleElement;
  label: SVGTextElement;
  /** Radius drawn last time, so the circle is only touched when it changes. */
  r: number;
}

/** Zoom level from which single dots replace the district circles (same as district names). */
export const FIRE_DOTS_AT = 2.8;
/** Below this zoom (all of India) circles are smaller and only busy districts show. */
const FIRE_WIDE_BELOW = 1.8;
const WIDE_MIN = 5; // detections a district needs to show at India zoom
const SMALL_R = 2.4; // tiny ring where a full circle would cover a name
const HOUR = 3600_000;
const HIT_PX = 12;
type Strength = 'weak' | 'mid' | 'strong';
const STRENGTHS: Strength[] = ['weak', 'mid', 'strong'];
const STRENGTH_KEY: Record<Strength, StringKey> = { weak: 'fiWeak', mid: 'fiMedium', strong: 'fiStrong' };

const strength = (frp: number | null): Strength => (frp == null || frp < 5 ? 'weak' : frp < 20 ? 'mid' : 'strong');
const isLow = (c: Fire['conf']) => c === 'l' || (typeof c === 'number' && c < 30);
const bubbleR = (n: number, wide: boolean) => (wide ? Math.min(9, 2.5 + 0.8 * Math.sqrt(n)) : Math.min(13, 2.6 + 1.2 * Math.sqrt(n)));

function ago(ms: number, lang: Lang, now = Date.now()): string {
  const mins = Math.max(1, Math.round((now - ms) / 60000));
  if (mins < 60) return lang === 'hi' ? `${mins} मिनट पहले` : `${mins} min ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return lang === 'hi' ? `${h} घंटे पहले` : `${h} h ago`;
  const d = Math.floor(h / 24);
  return lang === 'hi' ? `${d} दिन पहले` : `${d} day${d === 1 ? '' : 's'} ago`;
}

const link = (url: string, text: string) => `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`;

function confText(c: Fire['conf'], lang: Lang): string {
  if (c === 'l') return t('fiConfLow', lang);
  if (c === 'n') return t('fiConfNominal', lang);
  if (c === 'h') return t('fiConfHigh', lang);
  return typeof c === 'number' ? `${c} %` : '–';
}

function stateName(code: string, lang: Lang): string {
  const s = getState(code);
  return s ? pick(s.name, lang) : code;
}

/** One fetch of fires.json, shared by the map layer and the state page panel. */
let firesPromise: Promise<FiresData> | null = null;
function loadFires(): Promise<FiresData> {
  firesPromise ??= fetch('./data/fires.json')
    .then((r) => {
      if (!r.ok) throw new Error(`fires.json: ${r.status}`);
      return r.json() as Promise<FiresData>;
    })
    .catch((err) => {
      firesPromise = null; // try again next time
      throw err;
    });
  return firesPromise;
}

/** Key, note and source line under the map. Filled in once the data has loaded. */
export function firesShell(lang: Lang): string {
  const dot = (s: Strength, low = false) =>
    `<svg viewBox="-6 -6 12 12" aria-hidden="true"><path class="fi-d fi-d--${s}${low ? ' fi-d--low' : ''}" d="M0 0h0"/></svg>`;
  return `
      <div class="livemap__fi" hidden>
        <span class="livemap__fihead">${esc(t('fiLegend', lang))}</span>
        <ul>
          ${STRENGTHS.map((s) => `<li>${dot(s)}${esc(t(STRENGTH_KEY[s], lang))}</li>`).join('')}
          <li>${dot('mid', true)}${esc(t('fiLowConf', lang))}</li>
          <li><svg viewBox="-9 -9 18 18" aria-hidden="true"><circle class="fi-b__c" r="7.5"/></svg>${esc(t('fiBubbleKey', lang))}</li>
        </ul>
        <p class="livemap__finote">${esc(t('fiNote', lang))}</p>
        <p class="livemap__fisrc"></p>
      </div>`;
}

function sourceLine(d: FiresData, shown: number, districts: number, lang: Lang): string {
  const old = !d.sample && Date.now() - new Date(d.generatedAt).getTime() > 6 * HOUR;
  const count = shown
    ? `${shown.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')} ${t(shown === 1 ? 'fiCountOne' : 'fiCount', lang)} · ${t('fiInDistricts', lang).replace('{n}', String(districts))}`
    : t('fiNone', lang);
  const missing = d.satellites.filter((s) => !s.ok).map((s) => `${s.instrument} ${s.satellite}`);
  return [
    `${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(t('fiLayer', lang))}: ${esc(count)}`,
    d.truncated ? esc(t('fiTruncated', lang).replace('{n}', String(d.points.length))) : '',
    missing.length ? esc(t('fiSatMissing', lang).replace('{sat}', missing.join(', '))) : '',
    link(d.source.url, t('fiCredit', lang)),
    `${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}${old ? ` · <b class="fi-old">${esc(t('fiOld', lang))}</b>` : ''}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function createFiresLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  getTransform: () => ZoomTransform;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
}) {
  const { section, svgEl, project, lang } = o;
  let data: FiresData | null = null;
  let requested = false;
  let fires: Fire[] = [];
  let bubbles: Bubble[] = [];
  let sel: SVGPathElement | null = null;
  let dotsG: SVGGElement | null = null;

  function draw() {
    const d = data;
    if (!d) return;
    const now = Date.now();
    const base = new Date(d.timeBase).getTime();
    const since = now - d.windowHours * HOUR;
    fires = d.points
      .map(([lat, lon, min, sat, conf, frp, night, di]) => {
        const [x, y] = project(lon, lat);
        return { lat, lon, t: base + min * 60000, sat, conf, frp, night: night === 1, d: di, x, y };
      })
      .filter((f) => f.t >= since);

    // Dots: one path per strength and confidence; weak first, so strong ones sit on top.
    const paths = new Map<string, string[]>();
    for (const s of STRENGTHS) for (const low of [true, false]) paths.set(`${s}${low ? ' fi-d--low' : ''}`, []);
    for (const f of fires) paths.get(`${strength(f.frp)}${isLow(f.conf) ? ' fi-d--low' : ''}`)!.push(`M${f.x.toFixed(1)} ${f.y.toFixed(1)}h0`);

    // District circles: count from the job (covers every detection), placed at the
    // middle of the district's detections. Big circles first, so small ones stay visible.
    const where = new Map<number, { x: number; y: number; n: number }>();
    for (const f of fires) {
      const w = where.get(f.d) ?? { x: 0, y: 0, n: 0 };
      w.x += f.x;
      w.y += f.y;
      w.n++;
      where.set(f.d, w);
    }
    const rows = d.districts.filter(([, , i]) => where.has(i)).sort((a, b) => b[3] - a[3]);

    const g = svgEl.querySelector<SVGGElement>('.layer-fires')!;
    g.innerHTML = `
      <g class="fi-dots">
        <path class="fi-sel" d=""/>
        ${[...paths].map(([cls, segs]) => `<path class="fi-d fi-d--${cls}" d="${segs.join('')}"/>`).join('')}
      </g>
      <g class="fi-bubbles">${rows
        .map(
          ([st, name, , n], k) => `<g class="fi-b" data-fb="${k}" display="none" tabindex="0" role="button"
              aria-label="${esc(`${name}, ${stateName(st, lang)}: ${n} ${t(n === 1 ? 'fiCountOne' : 'fiCount', lang)}`)}">
              <circle class="fi-b__c" r="0"/><text class="fi-b__n" dy="0.35em" display="none">${n}</text></g>`,
        )
        .join('')}</g>`;
    dotsG = g.querySelector('.fi-dots');
    sel = g.querySelector('.fi-sel');
    const els = g.querySelectorAll<SVGGElement>('.fi-b');
    bubbles = rows.map(([st, name, i, n, frp, last], k) => {
      const w = where.get(i)!;
      const el = els[k];
      return { st, name, n, frp, last, x: w.x / w.n, y: w.y / w.n, el, circle: el.querySelector('circle')!, label: el.querySelector('text')!, r: 0 };
    });
    section.querySelector('.livemap__fisrc')!.innerHTML = sourceLine(d, fires.length, rows.length, lang);
    o.redraw();
  }

  function ensure() {
    if (!layerOn.fires || requested) return;
    requested = true;
    loadFires()
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw();
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__fisrc')!.textContent = t('fiLoadError', lang);
      });
  }

  // Redrawn every 10 minutes, so detections older than 48 hours drop off while the page stays open.
  const timer = window.setInterval(() => {
    if (!section.isConnected) return window.clearInterval(timer);
    if (data && layerOn.fires) draw();
  }, 10 * 60_000);

  function sync() {
    section.querySelector<HTMLElement>('.livemap__fi')!.hidden = !layerOn.fires;
    ensure();
  }

  /**
   * Called last in the map's placing pass, after every name and marker: a circle shows
   * only where it covers no name, no other marker and no bigger fire circle. At India
   * zoom circles are smaller and only districts with WIDE_MIN+ detections show.
   * Dots (zoomed in) are tiny and drawn everywhere.
   */
  function place(p: {
    toScreen: (x: number, y: number) => [number, number];
    scale: string;
    viewW: number;
    viewH: number;
    k: number;
    taken: Boxes;
    dotBoxes: Boxes;
    own: Boxes;
  }) {
    const dots = !!layerOn.fires && p.k >= FIRE_DOTS_AT;
    const wide = p.k < FIRE_WIDE_BELOW;
    if (dotsG) dotsG.style.display = dots ? '' : 'none';
    for (const b of bubbles) {
      let show = !!layerOn.fires && !dots && (!wide || b.n >= WIDE_MIN);
      let r = bubbleR(b.n, wide);
      if (show) {
        const [sx, sy] = p.toScreen(b.x, b.y);
        const fits = (rr: number) => {
          const box: [number, number, number, number] = [sx - rr, sy - rr, sx + rr, sy + rr];
          const inner = rr * 0.7; // fire circles may touch each other a little
          return (
            box[2] > 0 && box[0] < p.viewW && box[3] > 0 && box[1] < p.viewH &&
            !p.taken.hits(...box) && !p.dotBoxes.hits(...box) &&
            !p.own.hits(sx - inner, sy - inner, sx + inner, sy + inner)
          );
        };
        // Full ring where there is room; otherwise a tiny ring, which fits in the gaps
        // between names, badges and markers.
        if (!fits(r)) r = fits(SMALL_R) ? SMALL_R : 0;
        show = r > 0;
        if (show) p.own.add(sx - r, sy - r, sx + r, sy + r);
      }
      if (show && r !== b.r) {
        b.r = r;
        b.circle.setAttribute('r', r.toFixed(1));
        if (r >= 7.5) b.label.removeAttribute('display');
        else b.label.setAttribute('display', 'none');
      }
      if (show) {
        b.el.setAttribute('transform', `translate(${b.x},${b.y}) ${p.scale}`);
        b.el.removeAttribute('display');
      } else {
        b.el.setAttribute('display', 'none');
      }
    }
  }

  /** Taps on other markers (stories, quakes, ports…) are theirs, not ours. */
  const otherMarker = (target: Element) => !!target.closest('.dot, .eq, .pt, .og, .wx, .aq, .net-st, .ind, .pp, .livemap__pop');

  function bubbleOf(target: Element): Bubble | null {
    const el = target.closest('.fi-b');
    return el ? (bubbles[Number(el.getAttribute('data-fb'))] ?? null) : null;
  }

  /** Detections near a screen point (zoomed in only): nearest first. */
  function near(clientX: number, clientY: number): Fire[] {
    const tr = o.getTransform();
    if (!layerOn.fires || tr.k < FIRE_DOTS_AT || !fires.length) return [];
    const ctm = svgEl.getScreenCTM();
    if (!ctm) return [];
    const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    const [mx, my] = tr.invert([pt.x, pt.y]);
    const perPx = 1 / (ctm.a * tr.k); // map units per screen pixel
    const max = (HIT_PX * perPx) ** 2;
    return fires
      .map((f) => ({ f, d2: (f.x - mx) ** 2 + (f.y - my) ** 2 }))
      .filter((h) => h.d2 <= max)
      .sort((a, b) => a.d2 - b.d2 || b.f.t - a.f.t)
      .map((h) => h.f);
  }

  function satName(f: Fire): string {
    const s = data?.satellites[f.sat];
    return s ? `${s.instrument} · ${s.satellite}` : '–';
  }

  function placeLine(st: string, name: string): string {
    return `${name}, ${stateName(st, lang)}`;
  }

  function districtOf(f: Fire): [string, string] {
    const row = data?.districts.find((r) => r[2] === f.d);
    return row ? [row[0], row[1]] : ['', ''];
  }

  const row = (key: StringKey, value: string, attrs = '') => `<li><span>${esc(t(key, lang))}</span><b${attrs}>${esc(value)}</b></li>`;

  function cardTop(d: FiresData): string {
    return `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips">${d.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}<span>${esc(t('fiName', lang))}</span></div>`;
  }
  function cardEnd(d: FiresData): string {
    return `<p class="pop__note fi-pop__note">${esc(t('fiNote', lang))}</p>
      <div class="pop__meta">${link(d.source.url, t('fiFirmsMap', lang))}</div>
      <p class="pop__note">${esc(t('fiCredit', lang))}</p>`;
  }

  function dotCard(list: Fire[], d: FiresData): string {
    const f = list[0];
    const [st, name] = districtOf(f);
    const s = strength(f.frp);
    return `${cardTop(d)}
      <h3 class="pop__fihead"><svg viewBox="-7 -7 14 14" aria-hidden="true"><path class="fi-d fi-d--${s}${isLow(f.conf) ? ' fi-d--low' : ''}" d="M0 0h0"/></svg>${esc(st ? placeLine(st, name) : t('fiName', lang))}</h3>
      <ul class="pop__ptrows">
        ${row('fiTime', `${formatTime(new Date(f.t).toISOString(), lang)} (${ago(f.t, lang)}, ${t(f.night ? 'fiNight' : 'fiDay', lang)})`)}
        ${row('fiSatellite', satName(f), ' lang="en"')}
        ${row('fiConfidence', confText(f.conf, lang))}
        ${row('fiStrength', f.frp != null ? `${f.frp} ${t('fiMW', lang)} · ${t(STRENGTH_KEY[s], lang)}` : '–')}
        ${row('fiPosition', `${f.lat.toFixed(3)}, ${f.lon.toFixed(3)}`)}
      </ul>
      ${list.length > 1 ? `<p class="pop__note">${esc(t('fiNearby', lang).replace('{n}', String(list.length - 1)))}</p>` : ''}
      ${cardEnd(d)}`;
  }

  function bubbleCard(b: Bubble, d: FiresData): string {
    return `${cardTop(d)}
      <h3 class="pop__fihead"><svg viewBox="-9 -9 18 18" aria-hidden="true"><circle class="fi-b__c" r="7.5"/></svg>${esc(placeLine(b.st, b.name))}</h3>
      <ul class="pop__ptrows">
        ${row('fiDetections', String(b.n))}
        ${row('fiStrongest', b.frp ? `${b.frp} ${t('fiMW', lang)}` : '–')}
        ${row('fiLatest', `${formatTime(b.last, lang)} (${ago(new Date(b.last).getTime(), lang)})`)}
      </ul>
      <p class="pop__note">${esc(t('fiZoomIn', lang))}</p>
      ${cardEnd(d)}`;
  }

  function showSel(f: Fire | null) {
    if (!sel) return;
    sel.setAttribute('d', f ? `M${f.x.toFixed(1)} ${f.y.toFixed(1)}h0` : '');
    sel.classList.toggle('is-active', !!f);
  }

  return {
    sync,
    place,
    /** Hover text, or '' if the pointer is not on a fire circle or dot. */
    tip(target: Element, clientX: number, clientY: number): string {
      if (!data || !layerOn.fires || otherMarker(target)) return '';
      const b = bubbleOf(target);
      if (b) return `<strong>${esc(placeLine(b.st, b.name))}</strong><span>${b.n} ${esc(t(b.n === 1 ? 'fiCountOne' : 'fiCount', lang))} · 48 h</span>`;
      const list = near(clientX, clientY);
      if (!list.length) return '';
      const f = list[0];
      return `<strong>${esc(t('fiName', lang))}${f.frp != null ? ` · ${f.frp} ${esc(t('fiMW', lang))}` : ''}</strong><span>${esc(ago(f.t, lang))} · ${esc(satName(f))}${list.length > 1 ? ` · +${list.length - 1}` : ''}</span>`;
    },
    /** The tap card for a fire circle or dot, or null. */
    card(target: Element, at?: { x: number; y: number }): { html: string; el: Element | null } | null {
      if (!data || !layerOn.fires || otherMarker(target)) return null;
      const b = bubbleOf(target);
      if (b) {
        showSel(null);
        return { html: bubbleCard(b, data), el: b.el };
      }
      const list = at ? near(at.x, at.y) : [];
      if (!list.length) return null;
      showSel(list[0]);
      return { html: dotCard(list, data), el: sel };
    },
  };
}

/**
 * Fires panel on a state page: detections in this state in the file's 48 hours, the last
 * 24 hours against the 24 hours before, and the busiest districts. Hidden when there were none.
 * The two halves are counted back from the file's own time, so each holds the same satellite passes.
 * stateDash.ts gives the empty <section data-sd-fi>; main.ts calls this after each render.
 */
export function fillFiresStateDash(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-fi]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadFires()
    .then((d) => {
      if (!panel.isConnected) return;
      const mine = new Map(d.districts.filter((r) => r[0] === code).map((r) => [r[2], r]));
      if (!mine.size) return; // nothing seen in this state: the panel stays hidden
      const base = new Date(d.timeBase).getTime();
      const end = new Date(d.generatedAt).getTime();
      let recent = 0;
      let before = 0;
      const recentBy = new Map<number, number>();
      for (const p of d.points) {
        if (!mine.has(p[7])) continue;
        const at = base + p[2] * 60_000;
        if (at > end - 24 * HOUR) {
          recent++;
          recentBy.set(p[7], (recentBy.get(p[7]) ?? 0) + 1);
        } else if (at > end - 48 * HOUR) before++;
      }
      const total = [...mine.values()].reduce((s, r) => s + r[3], 0);
      const fmt = (n: number) => n.toLocaleString('en-IN');
      const diff = recent - before;
      const same = Math.abs(diff) <= Math.max(2, 0.15 * before);
      const trend = same
        ? `<span class="fi-sd__same">${esc(t('fiSdSame', lang))}</span>`
        : diff > 0
          ? `<span class="fi-sd__up">↑ ${esc(t('fiSdMore', lang).replace('{n}', fmt(diff)))}</span>`
          : `<span class="fi-sd__down">↓ ${esc(t('fiSdFewer', lang).replace('{n}', fmt(-diff)))}</span>`;
      const top = [...mine.values()].sort((a, b) => b[3] - a[3] || b[4] - a[4]).slice(0, 6);
      const max = top[0][3];
      const row = ([, name, i, n, frp, last]: FiresData['districts'][number]) => {
        const r24 = recentBy.get(i) ?? 0;
        return `<li class="fi-sd__row">
          <span class="fi-sd__name" lang="en">${esc(name)}</span>
          <b>${fmt(n)}</b>
          <span class="fi-sd__bar" aria-hidden="true"><i style="width:${Math.max(4, Math.round((n / max) * 100))}%"></i></span>
          <span class="fi-sd__meta">${esc(t('fiSdIn24', lang).replace('{n}', fmt(r24)))} · ${esc(t('fiSdStrongest', lang))}: ${esc(t(STRENGTH_KEY[strength(frp)], lang).replace(/\s*\(.*\)$/, '').toLowerCase())} · ${esc(t('fiSdLast', lang))} ${esc(ago(new Date(last).getTime(), lang))}</span>
        </li>`;
      };
      const rest = mine.size - top.length;
      panel.innerHTML = `
        <header class="panel__head"><h2 id="sd-fi">${esc(t('fiSdTitle', lang))}</h2>
          <span class="wpanel__count">${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${fmt(total)}</span></header>
        <div class="panel__body fi-sd">
          <p class="fi-sd__trend"><span>${esc(t('fiSdLast24', lang))}: <b>${fmt(recent)}</b></span><span>${esc(t('fiSdBefore', lang))}: <b>${fmt(before)}</b></span>${trend}</p>
          <ul class="fi-sd__list">${top.map(row).join('')}</ul>
          ${rest > 0 ? `<p class="sdash__note">${esc(t('fiSdRest', lang).replace('{n}', String(rest)))}</p>` : ''}
          <p class="sdash__note">${esc(t('fiSdNote', lang))}</p>
          <p class="sdash__src">${link(d.source.url, t('fiCredit', lang))} · ${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}</p>
          <button type="button" class="wpanel__map" data-action="show-fires">${esc(t('fiSdMap', lang))} →</button>
        </div>`;
      panel.hidden = false;
    })
    .catch((err) => console.error(err));
}
