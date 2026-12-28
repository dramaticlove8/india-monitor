import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, safeUrl } from '../lib/html';
import { t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/industry.css';

// The "Heavy industry" map layer: India's big steel, cement and chemical plants,
// from public/data/industry.json (made by `npm run industry` from Global Energy
// Monitor's Global Iron and Steel Tracker, Global Cement and Concrete Tracker and
// Global Chemicals Tracker, all CC BY 4.0). FIXED PLACES with GEM's capacity,
// owner and status; not live output.
// Shown: operating, under construction and announced plants (owner's choice).
// The file is fetched only when the visitor first switches the layer on.
// liveMap.ts calls place() after all names and other markers (plants give way to
// them and to each other; bigger plants first), and tip()/card() for hover and tap.

export type IndSector = 'steel' | 'cement' | 'chem';
export type IndStatus = 'operating' | 'construction' | 'announced';
type ByStatus = Partial<Record<IndStatus, number>>;

export interface IndPlant {
  id: string;
  sector: IndSector;
  name: string;
  otherNames?: string;
  owner?: string;
  parent?: string;
  place?: string;
  stateName?: string;
  /** Our state code. */
  st?: string;
  lat: number;
  lon: number;
  accuracy?: string;
  wiki?: string;
  status: IndStatus;
  started?: number;
  /** Million tonnes a year, used for the marker size. */
  size: number;
  // steel
  steelMt?: ByStatus;
  ironMt?: ByStatus;
  equipment?: string;
  products?: string;
  workforce?: number;
  soe?: string;
  units?: { status: IndStatus; gemStatus?: string; equipment?: string; steelMt?: number; ironMt?: number; started?: number }[];
  // cement
  plantType?: string;
  cementMt?: number;
  clinkerMt?: number;
  productionMt?: number;
  cementType?: string;
  kilns?: number;
  kilnsDeveloping?: number;
  // chemicals
  chemProducts?: string;
  secondary?: string;
  feedstock?: string;
  capacities?: { product: string; status: IndStatus; gemStatus?: string; kt?: number; planned?: number }[];
}

type GemSource = { name: string; dataset: string; release: string; citation: string; url: string; licence: string; licenceUrl: string };
export interface IndustryData {
  sources: Record<IndSector, GemSource>;
  generatedAt: string;
  plants: IndPlant[];
}

type Box = [number, number, number, number];
/** The map's box grid (liveMap.ts BoxGrid). */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}
type Side = 'r' | 'l' | 't' | 'b';

// ---------- text (this layer's own, in both languages) ----------

const S = {
  layer: { en: 'Heavy industry', hi: 'भारी उद्योग' },
  notLive: { en: 'Fixed place, not live', hi: 'तय जगह, लाइव नहीं' },
  steel: { en: 'Steel', hi: 'इस्पात' },
  cement: { en: 'Cement', hi: 'सीमेंट' },
  chem: { en: 'Chemicals', hi: 'रसायन' },
  iron: { en: 'Iron', hi: 'लोहा' },
  steelPlant: { en: 'Steel plant', hi: 'इस्पात संयंत्र' },
  cementPlant: { en: 'Cement plant', hi: 'सीमेंट संयंत्र' },
  chemPlant: { en: 'Chemical plant', hi: 'रसायन संयंत्र' },
  operating: { en: 'Working', hi: 'चालू' },
  construction: { en: 'Being built', hi: 'बन रहा है' },
  announced: { en: 'Planned', hi: 'योजना में' },
  switchHint: { en: 'Tap to hide or show', hi: 'छिपाने या दिखाने के लिए दबाएं' },
  note: {
    en: 'Big plants only, as tracked by Global Energy Monitor (steel: 0.5 million tonnes a year or more). Bigger sign = bigger plant. Some plants give way to names and other markers until you zoom in.',
    hi: 'सिर्फ़ बड़े संयंत्र, जैसे ग्लोबल एनर्जी मॉनिटर दर्ज करता है (इस्पात: साल में 5 लाख टन या ज़्यादा)। बड़ा निशान = बड़ा संयंत्र। कुछ संयंत्र नाम और दूसरे निशानों के लिए जगह छोड़ते हैं; ज़ूम करने पर दिखते हैं।',
  },
  plants: { en: 'plants', hi: 'संयंत्र' },
  loadError: { en: 'Heavy industry data could not be loaded.', hi: 'भारी उद्योग का डेटा लोड नहीं हो सका।' },
  status: { en: 'Status', hi: 'स्थिति' },
  owner: { en: 'Owner', hi: 'मालिक' },
  parent: { en: 'Parent company', hi: 'मूल कंपनी' },
  soe: { en: 'Owned by government', hi: 'सरकारी स्वामित्व' },
  soePartial: { en: 'partly', hi: 'आंशिक' },
  soeFull: { en: 'fully', hi: 'पूरी तरह' },
  started: { en: 'Started', hi: 'शुरू' },
  planned: { en: 'Planned start', hi: 'शुरू होने की योजना' },
  steelCap: { en: 'Steel capacity', hi: 'इस्पात क्षमता' },
  ironCap: { en: 'Iron capacity', hi: 'लोहा क्षमता' },
  cementCap: { en: 'Cement capacity', hi: 'सीमेंट क्षमता' },
  clinkerCap: { en: 'Clinker capacity', hi: 'क्लिंकर क्षमता' },
  production: { en: 'Cement made (2024-25)', hi: 'सीमेंट उत्पादन (2024-25)' },
  plantType: { en: 'Plant type', hi: 'संयंत्र का प्रकार' },
  kilns: { en: 'Kilns', hi: 'भट्ठे' },
  kilnsDev: { en: 'Kilns planned or being built', hi: 'योजना में या बन रहे भट्ठे' },
  equipment: { en: 'Furnaces', hi: 'भट्ठियां' },
  products: { en: 'Products', hi: 'उत्पाद' },
  secondary: { en: 'Other products', hi: 'दूसरे उत्पाद' },
  feedstock: { en: 'Made from', hi: 'कच्चा माल' },
  workforce: { en: 'Workers', hi: 'कर्मचारी' },
  units: { en: 'Capacity by status', hi: 'स्थिति के हिसाब से क्षमता' },
  capHead: { en: 'Capacity (thousand tonnes a year)', hi: 'क्षमता (हज़ार टन प्रति वर्ष)' },
  mtpa: { en: 'million tonnes a year', hi: 'मिलियन टन प्रति वर्ष' },
  mt: { en: 'million tonnes', hi: 'मिलियन टन' },
  exact: { en: 'Location: exact, as GEM marks it.', hi: 'जगह: सटीक (GEM के अनुसार)।' },
  approx: { en: 'Location: approximate, as GEM marks it.', hi: 'जगह: अनुमानित (GEM के अनुसार)।' },
  more: { en: 'More on GEM.wiki', hi: 'GEM.wiki पर और जानकारी' },
  cardNote: {
    en: 'Capacity is what the plant can make in a year, not what it makes now. Data from Global Energy Monitor; not live.',
    hi: 'क्षमता यानी संयंत्र साल में कितना बना सकता है, यह नहीं कि अभी कितना बना रहा है। डेटा ग्लोबल एनर्जी मॉनिटर से; लाइव नहीं।',
  },
  integrated: { en: 'integrated (makes clinker and cement)', hi: 'एकीकृत (क्लिंकर और सीमेंट दोनों)' },
  grinding: { en: 'grinding unit (grinds clinker into cement)', hi: 'ग्राइंडिंग यूनिट (क्लिंकर पीसकर सीमेंट)' },
  'clinker only': { en: 'clinker only', hi: 'सिर्फ़ क्लिंकर' },
} as const;
type SKey = keyof typeof S;
const s = (key: SKey, lang: Lang): string => S[key][lang];

// ---------- look ----------

const SECTORS: IndSector[] = ['steel', 'cement', 'chem'];
const STATUSES: IndStatus[] = ['operating', 'construction', 'announced'];
const PLANT_KEY: Record<IndSector, SKey> = { steel: 'steelPlant', cement: 'cementPlant', chem: 'chemPlant' };

/** Size class from capacity (million tonnes a year): 2 big, 1 middle, 0 small. */
const BIG: Record<IndSector, [number, number]> = { steel: [2, 5], cement: [2, 4], chem: [0.5, 1.5] };
const sizeClass = (p: IndPlant): 0 | 1 | 2 => (p.size >= BIG[p.sector][1] ? 2 : p.size >= BIG[p.sector][0] ? 1 : 0);
/** Marker radius in screen pixels, by size class. */
const RADIUS = [5, 6.2, 7.6];
/** Zoom at which a plant may appear, by size class (it still gives way to everything else). */
const SHOW_AT = [2, 1.3, 1];
/** Zoom at which a plant's name may appear, by size class. */
const NAME_AT = [4.2, 3, 2.2];
const NAME_PX = 10;

/** Own factory signs, drawn in a 10 × 10 box around the centre; scaled with the disc. */
const GLYPH: Record<IndSector, string> = {
  // Steel: a works hall with a saw-tooth roof and a tall chimney.
  steel: '<path class="ind__sign" d="M-3.6 3V-0.6L-1.8 -1.8V-0.6L0 -1.8V-0.6L1.4 -1.6V-4H2.8V3Z"/>',
  // Cement: two silos side by side, with a short kiln pipe.
  cement: '<path class="ind__sign" d="M-3.4 3V-2.2A1.3 1.3 0 0 1 -0.8 -2.2V3ZM0.2 3V-3A1.3 1.3 0 0 1 2.8 -3V3Z"/><path class="ind__sign" d="M-0.8 0.4H0.2V1.4H-0.8Z"/>',
  // Chemicals: a round flask with a neck.
  chem: '<path class="ind__sign" d="M-0.9 -3.6H0.9V-1.2L3.2 2.4A0.8 0.8 0 0 1 2.5 3.4H-2.5A0.8 0.8 0 0 1 -3.2 2.4L-0.9 -1.2Z"/>',
};
function markerSvg(p: IndPlant, r: number): string {
  const k = (r / 5).toFixed(2);
  return `<circle class="ind__disc" r="${r}"/><g transform="scale(${k})">${GLYPH[p.sector]}</g>`;
}

const link = (url: string, text: string, attrs = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${attrs}>${esc(text)} ↗</a>`;

/** "JSW Steel Vijayanagar steel plant" → "JSW Steel Vijayanagar"; "X ammonia plant" → "X ammonia". */
const shortName = (n: string) => n.replace(/\s+(steel|cement|chemical)\s+plant$/i, '').replace(/\s+plant$/i, '');

/** Which sectors and statuses are shown (switches in the key). Kept while the visitor moves between pages. */
export const indShowSector: Record<IndSector, boolean> = { steel: true, cement: true, chem: true };
export const indShowStatus: Record<IndStatus, boolean> = { operating: true, construction: true, announced: true };
const shown = (p: IndPlant) => indShowSector[p.sector] && indShowStatus[p.status];

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(str: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return str.length * 6;
  measureCtx.font = `600 ${NAME_PX}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(str).width);
}

/** Key, note and source under the map (shown while the layer is on). */
export function industryShell(lang: Lang): string {
  const sector = (x: IndSector) =>
    `<li><button type="button" class="ind-sw" data-inds="${x}" aria-pressed="${indShowSector[x]}" title="${esc(s('switchHint', lang))}">
      <svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="ind ind--${x}">${markerSvg({ sector: x } as IndPlant, 6)}</g></svg>${esc(s(x, lang))}</button></li>`;
  const status = (x: IndStatus) =>
    `<li><button type="button" class="ind-sw" data-indt="${x}" aria-pressed="${indShowStatus[x]}" title="${esc(s('switchHint', lang))}">
      <svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="ind ind--key ind--${x}"><circle class="ind__disc" r="6"/></g></svg>${esc(s(x, lang))}</button></li>`;
  return `
      <div class="livemap__ind" hidden>
        <span class="livemap__indhead">${esc(s('layer', lang))}:</span>
        <ul>${SECTORS.map(sector).join('')}</ul>
        <ul>${STATUSES.map(status).join('')}</ul>
        <p class="livemap__indnote">${esc(s('note', lang))}</p>
        <p class="livemap__indsrc"></p>
      </div>`;
}

/** GEM's credit with a link, plus the licence, for one sector or all three. */
function credit(d: IndustryData, which?: IndSector): string {
  if (!which) return SECTORS.map((x) => credit(d, x)).join(' · ');
  const src = d.sources[which];
  return `${link(src.url, `${src.name}, ${src.dataset} (${src.release})`, ' lang="en"')}
    <a href="${esc(safeUrl(src.licenceUrl))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(src.licence)}</a>`.replace(/\s+/g, ' ');
}

export function createIndustryLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
}) {
  const { section, svgEl, project, lang } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-industry')!;

  let data: IndustryData | null = null;
  let requested = false;
  type Mark = { p: IndPlant; x: number; y: number; r: number; cls: 0 | 1 | 2; el: SVGGElement; name: SVGTextElement; w: number; side?: Side };
  let marks: Mark[] = [];

  section.querySelector('.livemap__ind')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.ind-sw');
    if (!b) return;
    if (b.dataset.inds) {
      const x = b.dataset.inds as IndSector;
      indShowSector[x] = !indShowSector[x];
      b.setAttribute('aria-pressed', String(indShowSector[x]));
    } else {
      const x = b.dataset.indt as IndStatus;
      indShowStatus[x] = !indShowStatus[x];
      b.setAttribute('aria-pressed', String(indShowStatus[x]));
    }
    o.redraw();
  });

  function draw(d: IndustryData) {
    // The file is sorted biggest first: bigger plants get the room first, and are drawn on top.
    const list = d.plants.map((p) => ({ p, cls: sizeClass(p) }));
    group.innerHTML = list
      .map(({ p, cls }, i) => `<g class="ind ind--${p.sector} ind--${p.status}" data-ind="${i}" display="none" tabindex="0" role="button"
          aria-label="${esc(`${p.name} (${s(PLANT_KEY[p.sector], lang)}, ${s(p.status, lang)})`)}">${markerSvg(p, RADIUS[cls])}<text class="ind__name" display="none" dy="0.35em">${esc(shortName(p.name))}</text></g>`)
      .reverse() // smallest drawn first, so the biggest sit on top
      .join('');
    const byIndex = new Map<number, SVGGElement>();
    group.querySelectorAll<SVGGElement>('.ind').forEach((el) => byIndex.set(Number(el.dataset.ind), el));
    marks = list.map(({ p, cls }, i) => {
      const [x, y] = project(p.lon, p.lat);
      const el = byIndex.get(i)!;
      return { p, x, y, r: RADIUS[cls], cls, el, name: el.querySelector('text')!, w: textWidth(shortName(p.name)) };
    });
    const n = (x: IndSector) => d.plants.filter((p) => p.sector === x).length;
    section.querySelector('.livemap__indsrc')!.innerHTML =
      `${esc(s('layer', lang))}: ${credit(d)} · ${SECTORS.map((x) => `${esc(s(x, lang))} ${n(x)}`).join(', ')} ${esc(s('plants', lang))}`;
    o.redraw();
  }

  function ensure() {
    if (!layerOn.industry || requested) return;
    requested = true;
    fetch('./data/industry.json')
      .then((r) => {
        if (!r.ok) throw new Error(`industry.json: ${r.status}`);
        return r.json() as Promise<IndustryData>;
      })
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw(d);
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__indsrc')!.textContent = s('loadError', lang);
      });
  }

  function sync() {
    section.querySelector<HTMLElement>('.livemap__ind')!.hidden = !layerOn.industry;
    ensure();
  }

  /**
   * After every name and every other layer's marker: a plant shows only where it covers
   * no name, badge, story dot, port, terminal, field, quake or internet sign, and no bigger
   * plant. Its box then goes into dotBoxes, so fire circles (placed after) keep off it.
   */
  function place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; k: number; taken: Boxes; dotBoxes: Boxes; own: Boxes }) {
    const on = !!layerOn.industry;
    if (!on) {
      for (const m of marks) m.el.setAttribute('display', 'none');
      return;
    }
    // Markers other layers draw without putting them in the shared grids.
    const rect = svgEl.getBoundingClientRect();
    const others = svgEl.querySelectorAll('.layer-oilgas .og, .layer-earthquakes .eq__c, .net-ic');
    others.forEach((el) => {
      if (el.closest('[display="none"]')) return;
      const r = el.getBoundingClientRect();
      if (r.width || r.height) p.own.add(r.left - rect.left, r.top - rect.top, r.right - rect.left, r.bottom - rect.top);
    });
    const R = (m: Mark) => m.r + 1;
    const visible: Mark[] = [];
    for (const m of marks) {
      let show = shown(m.p) && p.k >= SHOW_AT[m.cls];
      if (show) {
        const [sx, sy] = p.toScreen(m.x, m.y);
        const r = R(m);
        const box: Box = [sx - r, sy - r, sx + r, sy + r];
        const inner = r * 0.6; // plants may touch each other a little
        show = box[2] > 0 && box[0] < p.viewW && box[3] > 0 && box[1] < p.viewH &&
          !p.taken.hits(...box) && !p.dotBoxes.hits(...box) && !p.own.hits(sx - inner, sy - inner, sx + inner, sy + inner);
        if (show) {
          p.own.add(...box);
          visible.push(m);
        }
      }
      if (show) {
        m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
        m.el.removeAttribute('display');
      } else {
        m.el.setAttribute('display', 'none');
      }
    }
    // Names: only zoomed in, only in free room, bigger plants first.
    const h = NAME_PX + 4;
    for (const m of visible) {
      const [sx, sy] = p.toScreen(m.x, m.y);
      const r = R(m);
      const nameBox = (sd: Side): Box => {
        switch (sd) {
          case 'r': return [sx + r, sy - h / 2, sx + r + 3 + m.w, sy + h / 2];
          case 'l': return [sx - r - 3 - m.w, sy - h / 2, sx - r, sy + h / 2];
          case 't': return [sx - m.w / 2 - 2, sy - r - h, sx + m.w / 2 + 2, sy - r];
          case 'b': return [sx - m.w / 2 - 2, sy + r, sx + m.w / 2 + 2, sy + r + h];
        }
      };
      let side: Side | undefined;
      if (p.k >= NAME_AT[m.cls]) {
        side = (['r', 'l', 'b', 't'] as Side[]).find((sd) => {
          const b = nameBox(sd);
          return b[0] >= 0 && b[2] <= p.viewW && !p.taken.hits(...b) && !p.dotBoxes.hits(...b) && !p.own.hits(...b);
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
          r: [r + 2, 0, 'start'], l: [-r - 2, 0, 'end'], t: [0, -r - h / 2, 'middle'], b: [0, r + h / 2, 'middle'],
        };
        const [x, y, anchor] = pos[side];
        m.name.setAttribute('x', String(x));
        m.name.setAttribute('y', String(y));
        m.name.setAttribute('text-anchor', anchor);
      }
      m.name.removeAttribute('display');
    }
    // Fire circles come after: they keep off the plants.
    for (const m of visible) {
      const [sx, sy] = p.toScreen(m.x, m.y);
      const r = R(m);
      p.dotBoxes.add(sx - r, sy - r, sx + r, sy + r);
    }
  }

  const plantOf = (target: Element): IndPlant | null => {
    const el = target.closest('.ind[data-ind]');
    return el && data ? (data.plants[Number(el.getAttribute('data-ind'))] ?? null) : null;
  };

  const loc = lang === 'hi' ? 'hi-IN' : 'en-IN';
  const fmt = (n: number) => n.toLocaleString(loc, { maximumFractionDigits: 2 });
  const mtpa = (n: number | undefined) => (n ? `${fmt(n)} ${s('mtpa', lang)}` : undefined);
  /** The plant's headline capacity: working, else being built, else planned. */
  function headCap(p: IndPlant): string | undefined {
    const pick = (b?: ByStatus) => (b ? STATUSES.map((x) => b[x]).find((v) => v) : undefined);
    if (p.sector === 'steel') return mtpa(pick(p.steelMt) ?? pick(p.ironMt));
    if (p.sector === 'cement') return mtpa(p.cementMt ?? p.clinkerMt);
    return p.size ? mtpa(p.size) : undefined;
  }
  const where = (p: IndPlant) => {
    const st = p.st ? getState(p.st) : undefined;
    const stName = st ? st.name[lang] : p.stateName;
    return [p.place, stName].filter(Boolean).join(', ');
  };

  function tip(target: Element): string {
    const p = plantOf(target);
    if (!p || !layerOn.industry) return '';
    return `<strong>${esc(p.name)}</strong><span>${esc([s(PLANT_KEY[p.sector], lang), s(p.status, lang), headCap(p), where(p)].filter(Boolean).join(' · '))}</span>`;
  }

  const row = (key: SKey, value: string | number | undefined, attrs = '') =>
    value == null || value === '' ? '' : `<li><span>${esc(s(key, lang))}</span><b${attrs}>${esc(String(value))}</b></li>`;
  const byStatus = (b?: ByStatus) =>
    b ? STATUSES.filter((x) => b[x]).map((x) => `${fmt(b[x]!)} (${s(x, lang)})`).join(', ') + (Object.keys(b).length ? ` · ${s('mtpa', lang)}` : '') : undefined;

  function details(p: IndPlant): string {
    if (p.sector === 'steel') {
      const units = (p.units?.length ?? 0) > 1
        ? `<p class="ind-sub">${esc(s('units', lang))}</p><ul class="ind-list">${p.units!
          .map((u) => `<li><b>${esc(s(u.status, lang))}</b>${u.equipment ? ` · <span lang="en">${esc(u.equipment)}</span>` : ''}${u.steelMt ? ` · ${esc(s('steel', lang))} ${fmt(u.steelMt)}` : ''}${u.ironMt ? ` · ${esc(s('iron', lang))} ${fmt(u.ironMt)}` : ''}${u.started ? ` · ${u.started}` : ''}</li>`)
          .join('')}</ul>`
        : '';
      return `<ul class="pop__og">
          ${row('steelCap', byStatus(p.steelMt))}
          ${row('ironCap', byStatus(p.ironMt))}
          ${row('equipment', p.equipment, ' lang="en"')}
          ${row('products', p.products, ' lang="en"')}
          ${row('workforce', p.workforce ? fmt(p.workforce) : undefined)}
        </ul>${units}`;
    }
    if (p.sector === 'cement') {
      const type = p.plantType && p.plantType in S ? s(p.plantType as SKey, lang) : p.plantType;
      return `<ul class="pop__og">
          ${row('plantType', type)}
          ${row('cementCap', mtpa(p.cementMt))}
          ${row('clinkerCap', mtpa(p.clinkerMt))}
          ${row('production', p.productionMt ? `${fmt(p.productionMt)} ${s('mt', lang)}` : undefined)}
          ${row('kilns', p.kilns)}
          ${row('kilnsDev', p.kilnsDeveloping)}
        </ul>`;
    }
    const caps = p.capacities?.length
      ? `<p class="ind-sub">${esc(s('capHead', lang))}</p><ul class="ind-list">${p.capacities
        .map((c) => `<li><b lang="en">${esc(c.product)}</b>${c.kt ? ` · ${fmt(c.kt)}` : ''} · ${esc(s(c.status, lang))}${c.planned && c.status !== 'operating' ? ` · ${c.planned}` : ''}</li>`)
        .join('')}</ul>`
      : '';
    return `<ul class="pop__og">
        ${row('products', p.chemProducts, ' lang="en"')}
        ${row('secondary', p.secondary, ' lang="en"')}
        ${row('feedstock', p.feedstock, ' lang="en"')}
      </ul>${caps}`;
  }

  function plantCard(p: IndPlant, d: IndustryData): string {
    const approx = p.accuracy === 'approximate';
    return `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips"><span>${esc(s('layer', lang))}</span><span>${esc(s('notLive', lang))}</span></div>
      <h3 class="ind-head"><svg viewBox="-9 -9 18 18" aria-hidden="true"><g class="ind ind--${p.sector} ind--${p.status}">${markerSvg(p, 7)}</g></svg><span>${esc(p.name)}</span></h3>
      <p class="pop__place">${esc(s(PLANT_KEY[p.sector], lang))}${where(p) ? ` · ${esc(where(p))}` : ''}</p>
      <ul class="pop__og">
        ${row('status', s(p.status, lang))}
        ${row('owner', p.owner, ' lang="en"')}
        ${row('parent', p.parent, ' lang="en"')}
        ${row('soe', p.soe === 'Partial' ? s('soePartial', lang) : p.soe === 'Full' ? s('soeFull', lang) : p.soe)}
        ${row(p.status === 'operating' ? 'started' : 'planned', p.started)}
      </ul>
      ${details(p)}
      <p class="og-acc${approx ? ' og-acc--approx' : ''}">${esc(s(approx ? 'approx' : 'exact', lang))}</p>
      ${p.wiki ? `<p>${link(p.wiki, s('more', lang), ' class="og-wiki"')}</p>` : ''}
      <p class="pop__note">${esc(s('cardNote', lang))}</p>
      <div class="pop__meta">${credit(d, p.sector)}</div>`;
  }

  /** Tap on a plant: the card, and the element to mark active. */
  function card(target: Element): { html: string; el: Element | null } | null {
    if (!data || !layerOn.industry) return null;
    const p = plantOf(target);
    return p ? { html: plantCard(p, data), el: target.closest('.ind') } : null;
  }

  return { sync, place, tip, card };
}
