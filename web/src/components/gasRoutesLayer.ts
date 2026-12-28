import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, safeUrl } from '../lib/html';
import { t, type StringKey } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/gas.css';

// The "Oil & gas pipelines" map layer: India's gas, crude oil and LPG pipelines
// (lines, coloured by what they carry) and LNG terminals (markers), from
// public/data/gas-routes.json (made by `npm run gasroutes` from Global Energy
// Monitor's Global Gas Infrastructure Tracker and Global Oil Infrastructure
// Tracker, both CC BY 4.0). These are MAPPED ROUTES and FIXED PLACES, not live flows.
// Shown: operating, under construction and proposed (owner's choice).
// The file is fetched only when the visitor first switches the layer on.
// liveMap.ts calls place() before it places labels (terminal markers reserve
// their room), placeNames() after (terminal names only go where there is room),
// and tip()/card() for hover and tap.

export type GasStatus = 'operating' | 'construction' | 'proposed';
/** What a pipeline carries: gas, crude oil, or LPG (GEM: NGL). */
export type GasFuel = 'gas' | 'oil' | 'ngl';

export interface GasPipeline {
  id: string;
  name: string;
  segment?: string;
  fuel?: GasFuel;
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
  /** States the mapped route passes through (worked out by India Monitor from GEM's route). */
  states?: string[];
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
  /** Our state code. */
  st?: string;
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

type GemSource = { name: string; dataset: string; release: string; citation: string; url: string; licence: string; licenceUrl: string };
export interface GasRoutesData {
  /** Gas pipelines and LNG terminals (GGIT). */
  source: GemSource;
  /** Oil and LPG pipelines (GOIT). */
  oilSource?: GemSource;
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

/** Which statuses are shown (switches in the key). Kept while the visitor moves between pages. */
export const gasShow: Record<GasStatus, boolean> = { operating: true, construction: true, proposed: true };
const STATUSES: GasStatus[] = ['operating', 'construction', 'proposed'];
/** Which fuels are shown (switches in the key). Gas off also hides the LNG terminals. */
export const gasShowFuel: Record<GasFuel, boolean> = { gas: true, oil: true, ngl: true };
const FUELS: GasFuel[] = ['gas', 'oil', 'ngl'];
const FUEL_KEY: Record<GasFuel, StringKey> = { gas: 'grFuelGas', oil: 'grFuelOil', ngl: 'grFuelNgl' };
const CARRIES_KEY: Record<GasFuel, StringKey> = { gas: 'grCarriesGas', oil: 'grCarriesOil', ngl: 'grCarriesNgl' };
const fuelOf = (p: GasPipeline): GasFuel => p.fuel ?? 'gas';
const pipeShown = (p: GasPipeline) => gasShow[p.status] && gasShowFuel[fuelOf(p)];

/** Pipeline names on the map: long pipelines from PIPE_NAME_AT, the rest from PIPE_NAME_AT_SHORT. */
const PIPE_NAME_AT = 2.4;
const PIPE_NAME_AT_SHORT = 3.6;
const PIPE_LONG_KM = 400;
/** "Dahej-Vijaipur Gas Pipeline (DVPL-I)" → "Dahej-Vijaipur (DVPL-I)". */
const pipeShort = (p: GasPipeline) => {
  const full = p.name.replace(/\s*\(India\)/, '');
  // Oil and LPG lines keep what they carry: "Salaya–Mathura Oil", "Jamnagar-Loni LPG".
  if (fuelOf(p) !== 'gas') return full.replace(/\s+Pipeline(?=$|\s*\()/i, '') + (p.segment ? ` (${p.segment})` : '');
  const short = full
    .replace(/\s+Natural\s+Gas\s+Pipeline\s+Grid\s+Project$/i, ' Gas Grid')
    .replace(/\s+(Natural\s+)?Gas\s+Pipeline(?=$|\s*\()/i, '')
    .replace(/\s+Pipeline(?=$|\s*\()/i, '');
  // Keep "Gas Pipeline" when the rest would not say what it is ("East West", "Rajasthan (Focus)").
  const name = /[-–]|\bto\b|Network|Grid|Line|Basin/i.test(short) ? short : full;
  return name + (p.segment ? ` (${p.segment})` : '');
};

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
  // Each line in the key is also a switch: tap to hide or show that status (lines and terminals).
  const line = (s: GasStatus) =>
    `<li><button type="button" class="gr-sw" data-grs="${s}" aria-pressed="${gasShow[s]}" title="${esc(t('grSwitchHint', lang))}">
      <svg viewBox="0 -4 22 8" aria-hidden="true"><path class="gr-l gr-l--${s} gr-l--key" d="M1 0H21"/></svg>${esc(t(STATUS_KEY[s], lang))}</button></li>`;
  // Colour = what the pipeline carries; also switches.
  const fuel = (f: GasFuel) =>
    `<li><button type="button" class="gr-sw" data-grf="${f}" aria-pressed="${gasShowFuel[f]}" title="${esc(t('grSwitchHint', lang))}">
      <svg viewBox="0 -4 22 8" aria-hidden="true"><path class="gr-l gr-l--f-${f}" d="M1 0H21"/></svg>${esc(t(FUEL_KEY[f], lang))}</button></li>`;
  const term = (s: GasStatus) =>
    `<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="gr-t gr-t--${s}">${termGlyph()}</g></svg>${esc(t('grTerminalKey', lang))}: ${esc(t(STATUS_KEY[s], lang))}</li>`;
  return `
      <div class="livemap__gr" hidden>
        <span class="livemap__grhead">${esc(t('grLayer', lang))}:</span>
        <ul>
          ${fuel('gas')}${fuel('oil')}${fuel('ngl')}
        </ul>
        <ul>
          ${line('operating')}${line('construction')}${line('proposed')}
          ${term('operating')}${term('construction')}${term('proposed')}
        </ul>
        <p class="livemap__grnote">${esc(t('grNote', lang))}</p>
        <p class="livemap__grsrc"></p>
      </div>`;
}

/** GEM's credit with a link, plus the licence: gas (GGIT), oil (GOIT), or both. */
function credit(d: GasRoutesData, which: 'gas' | 'oil' | 'both' = 'both'): string {
  if (which === 'both') return d.oilSource ? `${credit(d, 'gas')} · ${credit(d, 'oil')}` : credit(d, 'gas');
  const s = which === 'oil' && d.oilSource ? d.oilSource : d.source;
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
  type PipeName = { p: GasPipeline; el: SVGTextElement; w: number; pts: [number, number][] };
  let pipeNames: PipeName[] = [];
  let lastToScreen: ((x: number, y: number) => [number, number]) | null = null;
  let lastScale = '';
  let lastView = { w: 0, h: 0 };

  /** Hides the statuses switched off in the key (CSS classes on the layer group). */
  function applyShow() {
    for (const s of STATUSES) group.classList.toggle(`gr-hide-${s}`, !gasShow[s]);
    for (const f of FUELS) group.classList.toggle(`gr-hide-f-${f}`, !gasShowFuel[f]);
  }
  applyShow();
  section.querySelector('.livemap__gr')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.gr-sw');
    if (!b) return;
    if (b.dataset.grf) {
      const f = b.dataset.grf as GasFuel;
      gasShowFuel[f] = !gasShowFuel[f];
      b.setAttribute('aria-pressed', String(gasShowFuel[f]));
    } else {
      const s = b.dataset.grs as GasStatus;
      gasShow[s] = !gasShow[s];
      b.setAttribute('aria-pressed', String(gasShow[s]));
    }
    applyShow();
    o.redraw();
  });

  function draw(d: GasRoutesData) {
    const pathOf = (p: GasPipeline) =>
      p.lines.map((l) => 'M' + l.map(([lon, lat]) => project(lon, lat).map((v) => v.toFixed(1)).join(' ')).join('L')).join('');
    // Planned first, working last, so working pipelines are drawn (and tapped) on top.
    const order = d.pipelines.map((p, i) => ({ p, i, d: pathOf(p) })).reverse();
    group.innerHTML = `
      <g class="gr-lines">${order.map(({ p, d: dd }) => `<path class="gr-l gr-l--${p.status} gr-l--f-${fuelOf(p)}" d="${dd}"/>`).join('')}</g>
      <path class="gr-sel" d=""/>
      <g class="gr-hits">${order
        .map(({ p, i, d: dd }) =>
          `<path class="gr-hit gr-hit--${p.status} gr-hit--f-${fuelOf(p)}" data-gr="${i}" d="${dd}" tabindex="0" role="button" aria-label="${esc(`${p.name} (${t(FUEL_KEY[fuelOf(p)], lang)}, ${t(STATUS_KEY[p.status], lang)})`)}"/>`)
        .join('')}</g>
      <g class="gr-names">${d.pipelines.map((p) => `<text class="gr-n gr-n--${p.status} gr-n--f-${fuelOf(p)}" display="none" text-anchor="middle" dy="0.35em">${esc(pipeShort(p))}</text>`).join('')}</g>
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
    // Names: tried at points along the pipeline (the part in view, middle first) until one has room.
    const nameEls = group.querySelectorAll<SVGTextElement>('.gr-n');
    pipeNames = d.pipelines
      .map((p, i) => ({ p, el: nameEls[i], w: textWidth(pipeShort(p)), pts: p.lines.flat().map(([lon, lat]) => project(lon, lat)) }))
      .sort((a, b) => (b.p.km ?? 0) - (a.p.km ?? 0));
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
    lastToScreen = p.toScreen;
    lastScale = p.scale;
    lastView = { w: p.viewW, h: p.viewH };
    for (const m of terms) {
      let show = on && gasShow[m.t.status] && gasShowFuel.gas;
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

    // Pipeline names last, longest pipelines first, never over anything else.
    const toScreen = lastToScreen;
    for (const n of pipeNames) {
      const minK = (n.p.km ?? 0) >= PIPE_LONG_KM ? PIPE_NAME_AT : PIPE_NAME_AT_SHORT;
      let at: [number, number] | undefined;
      if (toScreen && layerOn.gasroutes && pipeShown(n.p) && n.p.status !== 'proposed' && p.k >= minK) {
        const boxAt = ([x, y]: [number, number]): Box => {
          const [sx, sy] = toScreen(x, y);
          return [sx - n.w / 2 - 3, sy - h / 2, sx + n.w / 2 + 3, sy + h / 2];
        };
        const inView = n.pts.filter((pt) => {
          const b = boxAt(pt);
          return b[0] >= 0 && b[2] <= lastView.w && b[1] >= 0 && b[3] <= lastView.h;
        });
        // At most 9 tries, spread over the part in view, starting from its middle.
        const tries = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9].map((f) => inView[Math.round(f * (inView.length - 1))]).filter(Boolean);
        at = tries.find((pt) => {
          const b = boxAt(pt);
          if (p.taken.hits(...b) || p.dotBoxes.hits(...b)) return false;
          p.taken.add(...b);
          return true;
        });
      }
      if (at) {
        n.el.setAttribute('transform', `translate(${at[0]},${at[1]}) ${lastScale}`);
        n.el.removeAttribute('display');
      } else {
        n.el.setAttribute('display', 'none');
      }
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
    if (p) return `<strong>${esc(p.name)}</strong><span>${esc([t(FUEL_KEY[fuelOf(p)], lang), t(STATUS_KEY[p.status], lang), km(p)].filter(Boolean).join(' · '))}</span>`;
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
  function end(d: GasRoutesData, wiki: string | undefined, note: StringKey, which: 'gas' | 'oil'): string {
    return `${wiki ? `<p>${link(wiki, t('grMore', lang), ' class="og-wiki"')}</p>` : ''}
      <p class="pop__note">${esc(t(note, lang))}</p>
      <div class="pop__meta">${credit(d, which)}</div>`;
  }

  function pipeCard(p: GasPipeline, d: GasRoutesData): string {
    const acc = p.routeAccuracy;
    const rough = !acc || acc === 'low' || acc.startsWith('very low');
    return `${top()}
      <h3>${esc(p.name)}</h3>
      <p class="pop__place"><span class="gr-st gr-st--${p.status}">${esc(t(STATUS_KEY[p.status], lang))}</span>${p.segment ? ` · ${esc(p.segment)}` : ''}</p>
      <ul class="pop__og">
        ${row('grCarries', t(CARRIES_KEY[fuelOf(p)], lang))}
        ${row('grOwner', p.owner)}
        ${row('grFrom', p.from)}
        ${row('grTo', p.to)}
        ${row('grLength', km(p))}
        ${row('grCapacity', p.capacity != null ? `${p.capacity} ${p.capacityUnits ?? ''}`.trim() : undefined, ' lang="en"')}
        ${row('grStarted', p.started)}
        ${row('grCountries', p.countries, ' lang="en"')}
      </ul>
      <p class="og-acc${rough ? ' og-acc--approx' : ''}">${esc(t('grRouteAcc', lang))}: ${esc(acc ? (ACC_KEY[acc] ? t(ACC_KEY[acc], lang) : acc) : t('grAccNone', lang))}</p>
      ${end(d, p.wiki, 'grPipeNote', fuelOf(p) === 'gas' ? 'gas' : 'oil')}`;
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
      ${end(d, tm.wiki, 'grTermNote', 'gas')}`;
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

// ---------- state pages: an "Oil & gas pipelines" panel ([data-sd-gas]) ----------

let gasFile: Promise<GasRoutesData> | null = null;
function loadGas(): Promise<GasRoutesData> {
  gasFile ??= fetch('./data/gas-routes.json').then((r) => {
    if (!r.ok) throw new Error(`gas-routes.json: ${r.status}`);
    return r.json() as Promise<GasRoutesData>;
  });
  gasFile.catch(() => (gasFile = null));
  return gasFile;
}

const STATUS_ORDER: GasStatus[] = ['operating', 'construction', 'proposed'];

/** The panel's HTML for one state, or '' when the state has no terminal and no mapped pipeline. */
export function gasStatePanelHtml(d: GasRoutesData, code: string, lang: Lang): string {
  const terms = d.terminals.filter((x) => x.st === code);
  const pipes = d.pipelines
    .filter((p) => p.states?.includes(code))
    .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || (b.km ?? 0) - (a.km ?? 0));
  if (!terms.length && !pipes.length) return '';
  const st = (s: GasStatus) => `<span class="gr-st gr-st--${s}">${esc(t(STATUS_KEY[s], lang))}</span>`;
  const termRows = terms
    .map((x) => {
      const cap = x.mtpaOperating ?? x.mtpaConstruction ?? x.mtpaProposed;
      return `<li><b>${esc(x.name)}</b> · ${st(x.status)}${cap ? ` · ${cap} ${esc(t('grMtpa', lang))}` : ''}</li>`;
    })
    .join('');
  // GEM's start and end places name a state ("Hazira, Gujarat"); a pipeline that does not
  // start or end here only passes through (from its mapped route).
  const stName = getState(code)?.name.en.toLowerCase();
  const isHere = (place?: string) => !!stName && !!place && place.toLowerCase().endsWith(stName);
  const kind = (p: GasPipeline): StringKey => {
    const a = isHere(p.from);
    const b = isHere(p.to);
    return a && b ? 'grSdWithin' : a ? 'grSdStarts' : b ? 'grSdEnds' : 'grSdCrosses';
  };
  const pipeRow = (p: GasPipeline) =>
    `<li><i class="gr-fdot gr-fdot--${fuelOf(p)}" title="${esc(t(FUEL_KEY[fuelOf(p)], lang))}"></i><b>${esc(pipeShort(p))}</b> · ${esc(t(FUEL_KEY[fuelOf(p)], lang))} · ${st(p.status)} · <small>${esc(t(kind(p), lang))}</small>${p.km != null ? ` · ${p.kmEstimated ? '~' : ''}${p.km.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')} km` : ''}</li>`;
  const first = pipes.slice(0, 6).map(pipeRow).join('');
  const rest = pipes.slice(6).map(pipeRow).join('');
  return `
    <header class="panel__head"><h2 id="sd-gas">${esc(t('grLayer', lang))}</h2>
      <span class="wpanel__count">${pipes.length} ${esc(t('grPipelinesCount', lang))} · ${terms.length} ${esc(t('grTerminalsCount', lang))}</span></header>
    <div class="panel__body gr-sd">
      ${terms.length ? `<h3>${esc(t('grTerminalsHead', lang))}</h3><ul class="gr-units">${termRows}</ul>` : ''}
      ${pipes.length ? `<h3>${esc(t('grPipesHead', lang))}</h3><ul class="gr-units">${first}</ul>` : ''}
      ${rest ? `<details><summary>${esc(t('grShowAll', lang))} (${pipes.length})</summary><ul class="gr-units">${rest}</ul></details>` : ''}
      <p class="sdash__note">${esc(t('grSdNote', lang))}</p>
      <p class="sdash__src">${credit(d)}</p>
    </div>`;
}

/** Fills the gas panel on a state page (`[data-sd-gas]`). Safe to call after every render. */
export function fillGasStateDash(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-gas]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadGas()
    .then((d) => {
      if (!panel.isConnected) return;
      const html = gasStatePanelHtml(d, code, lang);
      panel.innerHTML = html;
      panel.hidden = !html;
    })
    .catch((err) => console.error(err));
}
