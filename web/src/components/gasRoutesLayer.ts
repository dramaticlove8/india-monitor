import type { Lang } from '../data/types';
import { esc, safeUrl } from '../lib/html';
import { t, type StringKey } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/gas.css';

// The "Gas pipelines & LNG" map layer: India's gas transmission pipelines (lines)
// and LNG terminals (markers), from public/data/gas-routes.json (made by
// `npm run gasroutes` from Global Energy Monitor's Global Gas Infrastructure
// Tracker, CC BY 4.0). These are MAPPED ROUTES and FIXED PLACES, not live gas flows.
// Shown: operating, under construction and proposed (owner's choice).
// The file is fetched only when the visitor first switches the layer on.
// liveMap.ts calls place() before it places labels (terminal markers reserve
// their room), placeNames() after (terminal names only go where there is room),
// and tip()/card() for hover and tap.

export type GasStatus = 'operating' | 'construction' | 'proposed';

export interface GasPipeline {
  id: string;
  name: string;
  segment?: string;
  status: GasStatus;
  owner?: string;
  parent?: string;
  /** Only for pipelines that leave India: GEM's list of countries. */
  countries?: string;
  from?: string;
  to?: string;
  km?: number;
  /** GEM only estimated the length. */
  kmEstimated?: boolean;
  capacity?: number;
  capacityUnits?: string;
  started?: number;
  /** high, medium, low, or "very low (straight line/schematic)" */
  routeAccuracy?: string;
  wiki?: string;
  /** Route parts, each a list of [lon, lat]. */
  lines: [number, number][][];
}

export interface GasTerminal {
  id: string;
  name: string;
  type?: string;
  status: GasStatus;
  owner?: string;
  operator?: string;
  place?: string;
  state?: string;
  lat: number;
  lon: number;
  accuracy?: string;
  floating?: boolean;
  mtpaOperating?: number;
  mtpaConstruction?: number;
  mtpaProposed?: number;
  started?: number;
  units: { name?: string; status: GasStatus; mtpa?: number; started?: number; planned?: number }[];
  wiki?: string;
}

export interface GasRoutesData {
  source: { name: string; dataset: string; release: string; citation: string; url: string; licence: string; licenceUrl: string };
  generatedAt: string;
  pipelines: GasPipeline[];
  terminals: GasTerminal[];
}

type Box = [number, number, number, number];
/** The map's box grid (liveMap.ts BoxGrid): labels and markers never overlap what is in it. */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}
type Side = 'r' | 'l' | 't' | 'b';

/** Terminal marker radius in screen pixels. */
const TERM_R = 5.5;
/** Zoom at which terminal names may appear. */
const NAME_AT: Record<GasStatus, number> = { operating: 1.6, construction: 2.4, proposed: 2.4 };
const NAME_PX = 10;

const STATUS_KEY: Record<GasStatus, StringKey> = { operating: 'grStOperating', construction: 'grStConstruction', proposed: 'grStProposed' };
const ACC_KEY: Record<string, StringKey> = {
  high: 'grAccHigh',
  medium: 'grAccMedium',
  low: 'grAccLow',
  'very low (straight line/schematic)': 'grAccVeryLow',
};

const link = (url: string, text: string, attrs = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${attrs}>${esc(text)} ↗</a>`;

/** Name on the map: "Dahej LNG Terminal" → "Dahej LNG"; FSRUs keep their name. */
const shortName = (n: string) => n.replace(/\s+LNG Terminal$/i, ' LNG');

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(s: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return s.length * 6;
  measureCtx.font = `600 ${NAME_PX}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(s).width);
}

/** A small LNG tank (dome) on a dark disc. */
function termGlyph(): string {
  return '<circle class="gr-t__disc" r="5.5"/><path class="gr-t__sign" d="M-2.8 2.4V0A2.8 2.8 0 0 1 2.8 0V2.4Z"/>';
}

/** Key, note and source under the map (shown while the layer is on). */
export function gasShell(lang: Lang): string {
  const line = (s: GasStatus) =>
    `<li><svg viewBox="0 -4 22 8" aria-hidden="true"><path class="gr-l gr-l--${s}" d="M1 0H21"/></svg>${esc(t(STATUS_KEY[s], lang))}</li>`;
  const term = (s: GasStatus) =>
    `<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="gr-t gr-t--${s}">${termGlyph()}</g></svg>${esc(t('grTerminalKey', lang))}: ${esc(t(STATUS_KEY[s], lang))}</li>`;
  return `
      <div class="livemap__gr" hidden>
        <span class="livemap__grhead">${esc(t('grLayer', lang))}:</span>
        <ul>
          ${line('operating')}${line('construction')}${line('proposed')}
          ${term('operating')}${term('construction')}${term('proposed')}
        </ul>
        <p class="livemap__grnote">${esc(t('grNote', lang))}</p>
        <p class="livemap__grsrc"></p>
      </div>`;
}

/** GEM's credit with a link, plus the licence. */
function credit(d: GasRoutesData): string {
  const s = d.source;
  return `${link(s.url, `${s.name}, ${s.dataset} (${s.release})`, ' lang="en"')}
    <a href="${esc(safeUrl(s.licenceUrl))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(s.licence)}</a>`.replace(/\s+/g, ' ');
}

export function createGasLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
}) {
  const { section, svgEl, project, lang } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-gasroutes')!;
  // Lines go under every other layer (and under all labels), so they never cover a marker.
  const firstLayer = svgEl.querySelector('.zoomable > .layer');
  if (firstLayer && firstLayer !== group) firstLayer.before(group);

  let data: GasRoutesData | null = null;
  let requested = false;
  let sel: SVGPathElement | null = null;
  type Term = { t: GasTerminal; x: number; y: number; el: SVGGElement; name: SVGTextElement; w: number; side?: Side; sx: number; sy: number; shown: boolean };
  let terms: Term[] = [];

  function draw(d: GasRoutesData) {
    const pathOf = (p: GasPipeline) =>
      p.lines.map((l) => 'M' + l.map(([lon, lat]) => project(lon, lat).map((v) => v.toFixed(1)).join(' ')).join('L')).join('');
    // Planned first, working last, so working pipelines are drawn (and tapped) on top.
    const order = d.pipelines.map((p, i) => ({ p, i, d: pathOf(p) })).reverse();
    group.innerHTML = `
      <g class="gr-lines">${order.map(({ p, d: dd }) => `<path class="gr-l gr-l--${p.status}" d="${dd}"/>`).join('')}</g>
      <path class="gr-sel" d=""/>
      <g class="gr-hits">${order
        .map(({ p, i, d: dd }) =>
          `<path class="gr-hit" data-gr="${i}" d="${dd}" tabindex="0" role="button" aria-label="${esc(`${p.name} (${t(STATUS_KEY[p.status], lang)})`)}"/>`)
        .join('')}</g>
      <g class="gr-terms">${d.terminals
        .map((tm, i) => `<g class="gr-t gr-t--${tm.status}" data-gt="${i}" display="none" tabindex="0" role="button"
            aria-label="${esc(`${tm.name} (${t(STATUS_KEY[tm.status], lang)})`)}">${termGlyph()}<text class="gr-t__name" display="none" dy="0.35em">${esc(shortName(tm.name))}</text></g>`)
        .join('')}</g>`;
    sel = group.querySelector('.gr-sel');
    const els = group.querySelectorAll<SVGGElement>('.gr-t');
    terms = d.terminals.map((tm, i) => {
      const [x, y] = project(tm.lon, tm.lat);
      const el = els[i];
      return { t: tm, x, y, el, name: el.querySelector('text')!, w: textWidth(shortName(tm.name)), sx: 0, sy: 0, shown: false };
    });
    section.querySelector('.livemap__grsrc')!.innerHTML =
      `${esc(t('grLayer', lang))}: ${credit(d)} · ${d.pipelines.length} ${esc(t('grPipelinesCount', lang))} · ${d.terminals.length} ${esc(t('grTerminalsCount', lang))}`;
    o.redraw();
  }

  function ensure() {
    if (!layerOn.gasroutes || requested) return;
    requested = true;
    fetch('./data/gas-routes.json')
      .then((r) => {
        if (!r.ok) throw new Error(`gas-routes.json: ${r.status}`);
        return r.json() as Promise<GasRoutesData>;
      })
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw(d);
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__grsrc')!.textContent = t('grLoadError', lang);
      });
  }

  function sync() {
    section.querySelector<HTMLElement>('.livemap__gr')!.hidden = !layerOn.gasroutes;
    ensure();
  }

  /** Before labels: terminal markers (fixed screen size) reserve their room, like story dots. */
  function place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; dotBoxes: Boxes }) {
    const on = !!layerOn.gasroutes;
    for (const m of terms) {
      let show = on;
      if (show) {
        [m.sx, m.sy] = p.toScreen(m.x, m.y);
        show = m.sx > -10 && m.sx < p.viewW + 10 && m.sy > -10 && m.sy < p.viewH + 10;
        if (show) p.dotBoxes.add(m.sx - TERM_R, m.sy - TERM_R, m.sx + TERM_R, m.sy + TERM_R);
      }
      m.shown = show;
      if (show) {
        m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
        m.el.removeAttribute('display');
      } else {
        m.el.setAttribute('display', 'none');
      }
    }
  }

  /** After all other labels: terminal names, only where nothing else is. */
  function placeNames(p: { k: number; taken: Boxes; dotBoxes: Boxes }) {
    const R = TERM_R + 1;
    const h = NAME_PX + 4;
    for (const m of terms) {
      const nameBox = (sd: Side): Box => {
        const { sx, sy, w } = m;
        switch (sd) {
          case 'r': return [sx + R, sy - h / 2, sx + R + 3 + w, sy + h / 2];
          case 'l': return [sx - R - 3 - w, sy - h / 2, sx - R, sy + h / 2];
          case 't': return [sx - w / 2 - 2, sy - R - h, sx + w / 2 + 2, sy - R];
          case 'b': return [sx - w / 2 - 2, sy + R, sx + w / 2 + 2, sy + R + h];
        }
      };
      let side: Side | undefined;
      if (m.shown && p.k >= NAME_AT[m.t.status]) {
        side = (['r', 'l', 't', 'b'] as Side[]).find((sd) => {
          const b = nameBox(sd);
          return !p.taken.hits(...b) && !p.dotBoxes.hits(...b);
        });
        if (side) p.taken.add(...nameBox(side));
      }
      if (!side) {
        m.name.setAttribute('display', 'none');
        continue;
      }
      if (m.side !== side) {
        m.side = side;
        const pos: Record<Side, [number, number, string]> = {
          r: [R + 2, 0, 'start'], l: [-R - 2, 0, 'end'], t: [0, -R - h / 2, 'middle'], b: [0, R + h / 2, 'middle'],
        };
        const [x, y, anchor] = pos[side];
        m.name.setAttribute('x', String(x));
        m.name.setAttribute('y', String(y));
        m.name.setAttribute('text-anchor', anchor);
      }
      m.name.removeAttribute('display');
    }
  }

  const pipeOf = (target: Element): GasPipeline | null => {
    const el = target.closest('.gr-hit');
    return el && data ? (data.pipelines[Number(el.getAttribute('data-gr'))] ?? null) : null;
  };
  const termOf = (target: Element): GasTerminal | null => {
    const el = target.closest('.gr-t');
    return el && data ? (data.terminals[Number(el.getAttribute('data-gt'))] ?? null) : null;
  };

  const km = (p: GasPipeline) => (p.km != null ? `${p.kmEstimated ? '~' : ''}${p.km.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')} km` : '');

  function tip(target: Element): string {
    const p = pipeOf(target);
    if (p) return `<strong>${esc(p.name)}</strong><span>${esc([t(STATUS_KEY[p.status], lang), km(p)].filter(Boolean).join(' · '))}</span>`;
    const tm = termOf(target);
    if (tm) return `<strong>${esc(tm.name)}</strong><span>${esc([t('grTerminalKey', lang), t(STATUS_KEY[tm.status], lang), tm.place].filter(Boolean).join(' · '))}</span>`;
    return '';
  }

  const row = (key: StringKey, value: string | number | undefined, attrs = '') =>
    value == null || value === '' ? '' : `<li><span>${esc(t(key, lang))}</span><b${attrs}>${esc(String(value))}</b></li>`;
  const mtpa = (n: number | undefined) => (n ? `${n} ${t('grMtpa', lang)}` : undefined);

  function top(): string {
    return `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips"><span>${esc(t('grLayer', lang))}</span><span>${esc(t('grNotLive', lang))}</span></div>`;
  }
  function end(d: GasRoutesData, wiki: string | undefined, note: StringKey): string {
    return `${wiki ? `<p>${link(wiki, t('grMore', lang), ' class="og-wiki"')}</p>` : ''}
      <p class="pop__note">${esc(t(note, lang))}</p>
      <div class="pop__meta">${credit(d)}</div>`;
  }

  function pipeCard(p: GasPipeline, d: GasRoutesData): string {
    const acc = p.routeAccuracy;
    const rough = !acc || acc === 'low' || acc.startsWith('very low');
    return `${top()}
      <h3>${esc(p.name)}</h3>
      <p class="pop__place"><span class="gr-st gr-st--${p.status}">${esc(t(STATUS_KEY[p.status], lang))}</span>${p.segment ? ` · ${esc(p.segment)}` : ''}</p>
      <ul class="pop__og">
        ${row('grOwner', p.owner)}
        ${row('grFrom', p.from)}
        ${row('grTo', p.to)}
        ${row('grLength', km(p))}
        ${row('grCapacity', p.capacity != null ? `${p.capacity} ${p.capacityUnits ?? ''}`.trim() : undefined, ' lang="en"')}
        ${row('grStarted', p.started)}
        ${row('grCountries', p.countries, ' lang="en"')}
      </ul>
      <p class="og-acc${rough ? ' og-acc--approx' : ''}">${esc(t('grRouteAcc', lang))}: ${esc(acc ? (ACC_KEY[acc] ? t(ACC_KEY[acc], lang) : acc) : t('grAccNone', lang))}</p>
      ${end(d, p.wiki, 'grPipeNote')}`;
  }

  function termCard(tm: GasTerminal, d: GasRoutesData): string {
    const approx = tm.accuracy === 'approximate';
    const units = tm.units.length > 1
      ? `<p class="gr-unitshead">${esc(t('grUnits', lang))}</p><ul class="gr-units">${tm.units
        .map((u) => `<li><b>${esc(u.name ?? t('grUnitMain', lang))}</b> · ${esc(t(STATUS_KEY[u.status], lang))}${u.mtpa ? ` · ${esc(mtpa(u.mtpa)!)}` : ''}${u.started ? ` · ${u.started}` : u.planned ? ` · ${esc(t('grPlanned', lang))} ${u.planned}` : ''}</li>`)
        .join('')}</ul>`
      : '';
    return `${top()}
      <h3>${esc(tm.name)}</h3>
      <p class="pop__place">${esc(t(tm.type === 'export' ? 'grExport' : 'grImport', lang))}${tm.floating ? ` (${esc(t('grFloating', lang))})` : ''}${tm.place ? ` · ${esc(tm.place)}` : ''}</p>
      <ul class="pop__og">
        ${row('grStatus', t(STATUS_KEY[tm.status], lang))}
        ${row('grOwner', tm.owner)}
        ${row('grOperator', tm.operator !== tm.owner ? tm.operator : undefined)}
        ${row('grCapOperating', mtpa(tm.mtpaOperating))}
        ${row('grCapConstruction', mtpa(tm.mtpaConstruction))}
        ${row('grCapProposed', mtpa(tm.mtpaProposed))}
        ${row('grStarted', tm.started)}
      </ul>
      ${units}
      <p class="og-acc${approx ? ' og-acc--approx' : ''}">${esc(t(approx ? 'grApprox' : tm.accuracy === 'exact' ? 'grExact' : 'grNoAcc', lang))}</p>
      ${end(d, tm.wiki, 'grTermNote')}`;
  }

  /** Tap on a pipeline or terminal: the card, and the element to mark active. */
  function card(target: Element): { html: string; el: Element | null } | null {
    if (!data || !layerOn.gasroutes) return null;
    const p = pipeOf(target);
    if (p) {
      if (sel) sel.setAttribute('d', target.closest('.gr-hit')!.getAttribute('d') ?? '');
      return { html: pipeCard(p, data), el: sel };
    }
    const tm = termOf(target);
    if (tm) return { html: termCard(tm, data), el: target.closest('.gr-t') };
    return null;
  }

  return { sync, place, placeNames, tip, card };
}
