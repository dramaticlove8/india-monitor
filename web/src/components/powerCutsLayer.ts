import type { Feature, Geometry } from 'geojson';
import type { GeoPath } from 'd3-geo';
import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatDate, formatTime, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/power.css';

// The "Power cuts" map layer: yesterday's electricity shortage in each state, as the states
// reported it to the Ministry of Power (Vidyut PRAVAH), from public/data/power.json
// (written once a day by pipeline/power.mjs).
//   - States with a shortage are filled with a yellow dot screen, denser for a bigger
//     shortage at peak demand (as % of what was needed). Dots, not a flat fill,
//     so the layer still reads where it overlaps the Internet layer's shading.
//   - A small badge (bolt + peak %) sits in the state when there is room for it; it never
//     covers another marker or a name (place() runs after all names).
//   - The key under the map has the All India figures, the biggest shortages and the credit.
// We never say where in the state, for how long, or why: the source does not say.
// The file is fetched only when the visitor first switches the layer on.
// liveMap.ts calls sync() when layers change, place() after names, and tip()/card().

export interface PowerState {
  code: string;
  peakMW: number;
  peakPct: number;
  energyMU: number;
  energyPct: number;
  url: string;
}

export interface PowerData {
  sample: boolean;
  generatedAt: string;
  /** The day the figures are for (India date, YYYY-MM-DD). */
  forDate: string;
  complete: boolean;
  source: { name: string; url: string; note: string };
  india: { peakMW: number; peakPct: number; energyMU: number; energyPct: number };
  /** States and UTs Vidyut PRAVAH has no page for. */
  noPage: string[];
  failed: string[];
  states: PowerState[];
}

type Tier = 'high' | 'mid' | 'low' | 'energy';
const TIERS: Tier[] = ['high', 'mid', 'low', 'energy'];
const TIER_KEY = { high: 'pwKeyHigh', mid: 'pwKeyMid', low: 'pwKeyLow', energy: 'pwKeyEnergy' } as const;

/** null = no shortage reported. */
function tierOf(s: PowerState): Tier | null {
  if (s.peakMW > 0 || s.peakPct > 0) return s.peakPct >= 3 ? 'high' : s.peakPct >= 1 ? 'mid' : 'low';
  return s.energyMU > 0 ? 'energy' : null;
}

type Box = [number, number, number, number];
/** The map's box grid (liveMap.ts BoxGrid). */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}

const BADGE_H = 16;
const num = (v: number, lang: Lang, d = 0) =>
  v.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', { maximumFractionDigits: d, minimumFractionDigits: d });
const pct = (v: number, lang: Lang) => `${num(v, lang, v < 10 ? 1 : 0)} %`;
const stateName = (code: string, lang: Lang) => {
  const s = getState(code);
  return s ? pick(s.name, lang) : code;
};
/** "27 Dec 2026 (yesterday)" when the figures are for yesterday, India time. */
function dayText(d: PowerData, lang: Lang): string {
  const ist = new Date(Date.now() + 5.5 * 3600000);
  ist.setUTCDate(ist.getUTCDate() - 1);
  const isYesterday = ist.toISOString().slice(0, 10) === d.forDate;
  return `${formatDate(d.forDate, lang)}${isYesterday ? ` (${t('pwYesterday', lang)})` : ''}`;
}
const isOld = (d: PowerData) => Date.now() - Date.parse(`${d.forDate}T23:59:59+05:30`) > 2 * 86400000;

/** The bolt drawn in badges and the key, centred on 0,0, about 10 units tall. */
const BOLT = '<path class="pw-bolt" d="M1.2 -5.2L-3.2 0.8H-0.2L-1.2 5.2L3.2 -0.8H0.2Z"/>';

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(s: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return s.length * 6;
  measureCtx.font = '700 10px system-ui, sans-serif';
  return measureCtx.measureText(s).width;
}

let file: Promise<PowerData> | null = null;
function loadPower(): Promise<PowerData> {
  file ??= fetch('./data/power.json', { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`power.json: ${r.status}`);
    return r.json() as Promise<PowerData>;
  });
  file.catch(() => (file = null)); // allow a retry next time
  return file;
}

/** Key, note and source under the map (shown while the layer is on). */
export function powerShell(lang: Lang): string {
  const key = (tr: Tier) =>
    `<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="pw-key pw-key--${tr}" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(t(TIER_KEY[tr], lang))}</li>`;
  return `
      <div class="livemap__pw" hidden>
        <span class="livemap__pwhead">${esc(t('pwHead', lang))}</span>
        <ul>${TIERS.map(key).join('')}</ul>
        <div class="livemap__pwbody"><p class="livemap__pwnote">${esc(t('pwLoading', lang))}</p></div>
        <p class="livemap__pwnote">${esc(t('pwNote', lang))}</p>
        <p class="livemap__pwsrc"></p>
      </div>`;
}

export function createPowerLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  features: Feature<Geometry, { code: string }>[];
  path: GeoPath;
  lang: Lang;
  /** Called when the layer is drawn, so the map places the badges. */
  redraw: () => void;
  /** Opens the map card with this HTML; `el` is marked as the active shape. */
  openPop: (html: string, el: Element | null) => void;
}) {
  const { section, svgEl, features, path, lang } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-power')!;
  const panel = section.querySelector<HTMLElement>('.livemap__pw')!;
  const body = panel.querySelector<HTMLElement>('.livemap__pwbody')!;
  const srcEl = panel.querySelector<HTMLElement>('.livemap__pwsrc')!;
  let data: PowerData | null = null;
  let byCode = new Map<string, PowerState>();
  let requested = false;
  type Badge = { s: PowerState; el: SVGGElement; x: number; y: number; w: number };
  let badges: Badge[] = [];

  function credit(d: PowerData): string {
    return `${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(t('pwSource', lang))}:
      <a href="${esc(safeUrl(d.source.url))}" target="_blank" rel="noopener noreferrer">${esc(t('pwCredit', lang))} ↗</a>
      · ${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}`.replace(/\s+/g, ' ');
  }

  function draw(d: PowerData) {
    byCode = new Map(d.states.map((s) => [s.code, s]));
    const shapes: string[] = [];
    const marks: string[] = [];
    for (const f of features) {
      const s = byCode.get(f.properties.code);
      const tr = s ? tierOf(s) : null;
      if (!s || !tr) continue;
      const name = stateName(s.code, lang);
      const label = `${name}: ${t('pwPeak', lang)} ${num(s.peakMW, lang)} MW (${pct(s.peakPct, lang)})`;
      shapes.push(`<path class="pw-st pw-st--${tr}" d="${path(f) ?? ''}" data-pw="${esc(s.code)}" tabindex="0" role="button" aria-label="${esc(label)}"></path>`);
      const [x, y] = path.centroid(f);
      const text = tr === 'energy' ? `${num(s.energyMU, lang, s.energyMU < 10 ? 1 : 0)} MU` : pct(s.peakPct, lang);
      marks.push(`<g class="pw-b pw-b--${tr}" data-pw="${esc(s.code)}" data-x="${x.toFixed(1)}" data-y="${y.toFixed(1)}" data-w="${(textWidth(text) + 20).toFixed(0)}" display="none" aria-hidden="true">
        <rect class="pw-b__bg" y="${-BADGE_H / 2}" height="${BADGE_H}" rx="${BADGE_H / 2}"></rect>
        <g transform="translate(8,0)">${BOLT}</g><text class="pw-b__t" x="15" dy="0.35em">${esc(text)}</text></g>`);
    }
    // Two dot screens per tier: the dot spacing (in map units) gives the shade.
    const dots = (id: string, gap: number, r: number) =>
      `<pattern id="${id}" width="${gap}" height="${gap}" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="${gap / 2}" cy="${gap / 2}" r="${r}" class="pw-dot"></circle></pattern>`;
    group.innerHTML = `
      <defs>${dots('pw-dots-high', 3.2, 1.25)}${dots('pw-dots-mid', 4.2, 1.1)}${dots('pw-dots-low', 5.4, 0.95)}${dots('pw-dots-energy', 6.5, 0.8)}</defs>
      <g class="pw-shapes">${shapes.join('')}</g>
      <g class="pw-badges">${marks.join('')}</g>`;
    badges = [...group.querySelectorAll<SVGGElement>('.pw-b')].map((el) => {
      const w = Number(el.dataset.w);
      el.querySelector('rect')!.setAttribute('width', String(w));
      el.querySelector('rect')!.setAttribute('x', '0');
      return { s: byCode.get(el.dataset.pw!)!, el, x: Number(el.dataset.x), y: Number(el.dataset.y), w };
    });
    // Biggest shortage first, so it wins the room.
    badges.sort((a, b) => b.s.peakPct - a.s.peakPct || b.s.energyPct - a.s.energyPct);
    body.innerHTML = bodyHtml(d);
    srcEl.innerHTML = credit(d);
  }

  function bodyHtml(d: PowerData): string {
    const short = d.states.filter((s) => tierOf(s));
    const none = d.states.filter((s) => !tierOf(s));
    const parts: string[] = [];
    parts.push(`<p class="livemap__pwday"><strong>${esc(t('pwFor', lang))}:</strong> ${esc(dayText(d, lang))}${isOld(d) ? ` <span class="livemap__pwold">${esc(t('pwOld', lang))}</span>` : ''}</p>`);
    parts.push(`<p class="livemap__pwindia"><strong>${esc(t('pwIndia', lang))}:</strong>
      ${esc(t('pwPeak', lang))} <b>${esc(num(d.india.peakMW, lang))} MW</b> (${esc(pct(d.india.peakPct, lang))}) ·
      ${esc(t('pwEnergy', lang))} <b>${esc(num(d.india.energyMU, lang, d.india.energyMU < 10 ? 1 : 0))} MU</b> (${esc(pct(d.india.energyPct, lang))})</p>`);
    if (!short.length) parts.push(`<p class="livemap__pwnote">${esc(t('pwNone', lang))}</p>`);
    else {
      parts.push(`<div class="livemap__pwtop"><strong>${esc(t('pwTop', lang))}</strong>
        ${short.slice(0, 6).map((s) => {
          const tr = tierOf(s)!;
          const fig = tr === 'energy' ? `${num(s.energyMU, lang, 1)} MU` : `${num(s.peakMW, lang)} MW · ${pct(s.peakPct, lang)}`;
          return `<button type="button" class="livemap__pwrow" data-pw-row="${esc(s.code)}"><i class="pw-sw pw-sw--${tr}"></i>${esc(stateName(s.code, lang))} · ${esc(fig)}</button>`;
        }).join('')}</div>`);
    }
    const missing = [...d.noPage, ...d.failed.filter((c) => !byCode.has(c))];
    const notes: string[] = [];
    if (none.length) notes.push(none.length === 1 ? t('pwNoShortOne', lang) : t('pwNoShortCount', lang).replace('{n}', num(none.length, lang)));
    if (missing.length) notes.push(t('pwNoData', lang).replace('{list}', missing.map((c) => stateName(c, lang)).join(', ')));
    if (notes.length) parts.push(`<p class="livemap__pwnote">${esc(notes.join(' '))}</p>`);
    return parts.join('');
  }

  function cardHtml(s: PowerState, d: PowerData): string {
    const tr = tierOf(s);
    return `
      <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <h3>${esc(stateName(s.code, lang))}</h3>
      <div class="pop__chips">
        <span class="pw-chip pw-chip--${tr ?? 'none'}">${esc(t('pwLayer', lang))}</span>
        ${d.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}
      </div>
      <p><strong>${esc(t('pwFor', lang))}:</strong> ${esc(dayText(d, lang))}</p>
      <dl class="pw-figs">
        <dt>${esc(t('pwPeak', lang))}</dt>
        <dd><b>${esc(num(s.peakMW, lang))} MW</b> · ${esc(t('pwOfNeed', lang).replace('{p}', pct(s.peakPct, lang)))}</dd>
        <dt>${esc(t('pwEnergy', lang))}</dt>
        <dd><b>${esc(num(s.energyMU, lang, 2))} MU</b> · ${esc(t('pwOfNeed', lang).replace('{p}', pct(s.energyPct, lang)))}</dd>
      </dl>
      <p class="pw-card-note">${esc(t('pwCardNote', lang))}${isOld(d) ? ` ${esc(t('pwOld', lang))}` : ''}</p>
      <div class="pop__meta">
        <a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(t('pwStatePage', lang))} ↗</a>
      </div>
      <p class="pw-card-src">${esc(t('pwSource', lang))}: ${esc(t('pwCredit', lang))}</p>`;
  }

  panel.addEventListener('click', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-pw-row]');
    const s = row && byCode.get(row.dataset.pwRow!);
    if (!s || !data) return;
    o.openPop(cardHtml(s, data), group.querySelector(`.pw-st[data-pw="${CSS.escape(s.code)}"]`));
    section.querySelector('#india-map, .livemap__stage')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  return {
    /** Call when layers change: loads the file the first time the layer is switched on. */
    sync() {
      panel.hidden = !layerOn.power;
      if (!layerOn.power || requested) return;
      requested = true;
      loadPower()
        .then((d) => {
          if (!section.isConnected) return;
          data = d;
          draw(d);
          o.redraw();
        })
        .catch((err) => {
          console.error(err);
          requested = false;
          body.innerHTML = `<p class="livemap__pwnote">${esc(t('pwLoadError', lang))}</p>`;
        });
    },

    /** After every name and marker: a badge goes only where nothing else is, a little below the
     *  state's centre (the capital marker and name sit at the centre), else a little above. */
    place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; taken: Boxes; dotBoxes: Boxes }) {
      const on = !!layerOn.power;
      for (const b of badges) {
        let at: Box | null = null;
        let dx = 0;
        let dy = 0;
        if (on) {
          const [sx, sy] = p.toScreen(b.x, b.y);
          // [left edge from the centre, top from the centre], in screen pixels
          const spots: [number, number][] = [
            [-b.w / 2, 14], [-b.w / 2, -14 - BADGE_H], [-b.w / 2, 30], [-b.w / 2, -30 - BADGE_H],
            [16, -BADGE_H / 2], [-16 - b.w, -BADGE_H / 2], [24, 14], [-24 - b.w, 14],
          ];
          for (const [ox, oy] of spots) {
            const box: Box = [sx + ox - 1, sy + oy - 1, sx + ox + b.w + 1, sy + oy + BADGE_H + 1];
            const inView = box[0] > 0 && box[2] < p.viewW && box[1] > 0 && box[3] < p.viewH;
            if (inView && !p.taken.hits(...box) && !p.dotBoxes.hits(...box)) {
              at = box;
              dx = ox;
              dy = oy + BADGE_H / 2;
              break;
            }
          }
        }
        if (at) {
          p.taken.add(...at);
          b.el.setAttribute('transform', `translate(${b.x},${b.y}) ${p.scale} translate(${dx},${dy})`);
          b.el.removeAttribute('display');
        } else {
          b.el.setAttribute('display', 'none');
        }
      }
    },

    /** Hover text, or '' if the pointer is not on this layer. */
    tip(target: Element): string {
      const code = target.closest('[data-pw]')?.getAttribute('data-pw');
      const s = code ? byCode.get(code) : undefined;
      if (!s || !layerOn.power) return '';
      return `<strong>${esc(stateName(s.code, lang))}</strong><span>${esc(t('pwLayer', lang))}: ${esc(num(s.peakMW, lang))} MW (${esc(pct(s.peakPct, lang))}) · ${esc(num(s.energyMU, lang, 1))} MU</span>`;
    },

    /** The tap card for a shaded state or a badge, or null. */
    card(target: Element): { html: string; el: Element | null } | null {
      const code = target.closest('[data-pw]')?.getAttribute('data-pw');
      const s = code ? byCode.get(code) : undefined;
      if (!s || !data || !layerOn.power) return null;
      return { html: cardHtml(s, data), el: group.querySelector(`.pw-st[data-pw="${CSS.escape(s.code)}"]`) };
    },
  };
}
