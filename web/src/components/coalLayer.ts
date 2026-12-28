import type { Bilingual, Lang } from '../data/types';
import { esc, safeUrl } from '../lib/html';
import { t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/coal.css';

// The "Coal mines & terminals" map layer: India's coal mines (hexagons, sized by
// output) and coal terminals at ports (squares), from public/data/coal.json
// (made by `npm run coal` from Global Energy Monitor's Global Coal Mine Tracker
// and Global Coal Terminals Tracker, both CC BY 4.0). FIXED PLACES with the
// latest yearly figures GEM gives, not live output.
// Shown: operating, being built and planned (same rule as the pipelines layer).
// The file is fetched only when the visitor first switches the layer on.
//
// Coal markers give way: liveMap.ts calls place() after every other label and
// marker (only fires come later), so a coal marker appears only where nothing
// else is. Biggest mines go first; a terminal that would cover a port marker
// moves a little to one side, with a short line to its real place.

/** Working, being built, planned. GEM's mine status "proposed" includes "being built" (its status detail says so). */
export type CoalStage = 'operating' | 'construction' | 'proposed';

export interface CoalMine {
  id: string;
  name: string;
  aka?: string;
  status: 'operating' | 'proposed';
  /** GEM's status detail: Announced, Pre-Permit, Permitted, Construction, Test Operation. */
  detail?: string;
  project?: string;
  owner?: string;
  parent?: string;
  /** Million tonnes a year. */
  capacity?: number;
  production?: number;
  year?: number;
  type?: 'surface' | 'underground' | 'both';
  method?: string;
  coal?: string;
  grade?: string;
  workforce?: number;
  reserves?: number;
  opened?: number;
  coalfield?: string;
  district?: string;
  state?: string;
  st?: string;
  lat: number;
  lon: number;
  accuracy?: string;
  buyer?: string;
  wiki?: string;
}

export interface CoalTerminal {
  id: string;
  name: string;
  port?: string;
  status: CoalStage;
  owner?: string;
  cargo?: string;
  trade?: string;
  capOperating?: number;
  capConstruction?: number;
  capProposed?: number;
  place?: string;
  state?: string;
  st?: string;
  lat: number;
  lon: number;
  accuracy?: string;
  from?: string;
  parts: { name?: string; status: CoalStage; expansion?: boolean; cap?: number; year?: number }[];
  wiki?: string;
}

type GemSource = { name: string; dataset: string; release: string; citation: string; url: string; licence: string; licenceUrl: string };
export interface CoalData {
  source: GemSource;
  terminalSource: GemSource;
  generatedAt: string;
  mines: CoalMine[];
  terminals: CoalTerminal[];
}

type Box = [number, number, number, number];
/** The map's box grid (liveMap.ts BoxGrid). */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}
type Side = 'r' | 'l' | 't' | 'b';

// ---------- text (English and Hindi) ----------

const S = {
  layer: { en: 'Coal mines & terminals', hi: 'कोयला खदानें और टर्मिनल' },
  notLive: { en: 'Fixed places, not live', hi: 'तय जगहें, लाइव नहीं' },
  note: {
    en: 'Coal mines and port terminals that handle coal, as tracked by Global Energy Monitor: only mines and terminals of about 1 million tonnes a year or more. Output is the latest yearly figure the source gives, not live. Bigger hexagons mined more coal. Where mines are close together, zoom in to see them all. Tap a marker for details.',
    hi: 'कोयला खदानें और कोयला संभालने वाले बंदरगाह टर्मिनल, जैसा Global Energy Monitor ने दर्ज किया है: सिर्फ़ लगभग 10 लाख टन सालाना या उससे बड़ी खदानें और टर्मिनल। उत्पादन स्रोत का सबसे ताज़ा सालाना आंकड़ा है, लाइव नहीं। बड़ा षट्कोण यानी ज़्यादा कोयला निकाला गया। जहां खदानें पास-पास हैं, सब देखने के लिए ज़ूम करें। जानकारी के लिए किसी निशान पर टैप करें।',
  },
  mines: { en: 'Mines', hi: 'खदानें' },
  terminals: { en: 'Terminals', hi: 'टर्मिनल' },
  mine: { en: 'Coal mine', hi: 'कोयला खदान' },
  terminal: { en: 'Coal terminal', hi: 'कोयला टर्मिनल' },
  minesCount: { en: 'mines', hi: 'खदानें' },
  terminalsCount: { en: 'terminals', hi: 'टर्मिनल' },
  stOperating: { en: 'Working', hi: 'चालू' },
  stConstruction: { en: 'Being built', hi: 'निर्माणाधीन' },
  stProposed: { en: 'Planned', hi: 'प्रस्तावित' },
  switchHint: { en: 'Tap to hide or show', hi: 'छिपाने या दिखाने के लिए टैप करें' },
  sizeKey: { en: 'Size = coal mined a year', hi: 'आकार = सालाना कोयला उत्पादन' },
  zoomMore: { en: 'more mines and terminals in view are hidden so they do not cover each other or other markers: zoom in to see them. “+12” by a mine = 12 more close by.', hi: 'और खदानें और टर्मिनल इस नज़ारे में छिपे हैं, ताकि एक-दूसरे या दूसरे निशानों को न ढकें: देखने के लिए ज़ूम करें। खदान के पास “+12” = पास में 12 और।' },
  status: { en: 'Status', hi: 'स्थिति' },
  stage: { en: 'Stage', hi: 'चरण' },
  owner: { en: 'Owner', hi: 'मालिक' },
  parent: { en: 'Parent company', hi: 'मूल कंपनी' },
  output: { en: 'Coal mined', hi: 'कोयला निकाला' },
  capacity: { en: 'Capacity', hi: 'क्षमता' },
  mtpa: { en: 'million tonnes a year', hi: 'मिलियन टन प्रति वर्ष' },
  mt: { en: 'million tonnes', hi: 'मिलियन टन' },
  inYear: { en: 'in', hi: 'साल' },
  kind: { en: 'Mine type', hi: 'खदान का प्रकार' },
  surface: { en: 'Open-cast (surface)', hi: 'खुली खदान (सतह)' },
  underground: { en: 'Underground', hi: 'भूमिगत' },
  both: { en: 'Underground and open-cast', hi: 'भूमिगत और खुली खदान' },
  coalType: { en: 'Coal', hi: 'कोयला' },
  coalfield: { en: 'Coalfield', hi: 'कोयला क्षेत्र' },
  district: { en: 'District', hi: 'ज़िला' },
  opened: { en: 'Opened', hi: 'शुरू हुई' },
  workforce: { en: 'Workers (about)', hi: 'कर्मचारी (लगभग)' },
  reserves: { en: 'Reserves', hi: 'भंडार' },
  buyer: { en: 'Main buyer', hi: 'मुख्य ख़रीदार' },
  projectNew: { en: 'new mine', hi: 'नई खदान' },
  projectExpansion: { en: 'expansion', hi: 'विस्तार' },
  projectExtension: { en: 'extension', hi: 'विस्तार' },
  port: { en: 'Port', hi: 'बंदरगाह' },
  cargo: { en: 'Handles', hi: 'क्या संभालता है' },
  cargoCoal: { en: 'Coal only', hi: 'सिर्फ़ कोयला' },
  cargoAll: { en: 'Coal and other cargo', hi: 'कोयला और दूसरा माल' },
  imports: { en: 'Coal imports', hi: 'कोयला आयात' },
  exports: { en: 'Coal exports', hi: 'कोयला निर्यात' },
  coalFrom: { en: 'Coal comes from', hi: 'कोयला कहां से आता है' },
  capOperating: { en: 'Capacity working', hi: 'चालू क्षमता' },
  capConstruction: { en: 'Being built', hi: 'निर्माणाधीन क्षमता' },
  capProposed: { en: 'Planned', hi: 'प्रस्तावित क्षमता' },
  parts: { en: 'Parts of this terminal:', hi: 'इस टर्मिनल के हिस्से:' },
  partMain: { en: 'Main terminal', hi: 'मुख्य टर्मिनल' },
  partExpansion: { en: 'Expansion', hi: 'विस्तार' },
  exact: { en: 'Exact location (as given by the source)', hi: 'सटीक जगह (स्रोत के अनुसार)' },
  approx: { en: 'Approximate location', hi: 'अनुमानित जगह' },
  noAcc: { en: 'Location accuracy not given', hi: 'जगह कितनी सटीक है, यह नहीं बताया गया' },
  moved: { en: 'Drawn a little to one side so it does not cover another marker; the line points to its place.', hi: 'दूसरे निशान को न ढके, इसलिए थोड़ा हटाकर दिखाया गया है; रेखा असली जगह बताती है।' },
  more: { en: 'More on GEM.wiki', hi: 'GEM.wiki पर और जानकारी' },
  mineNote: {
    en: 'Figures as given by Global Energy Monitor, for the year shown; they are not live. Capacity is the most the mine may produce in a year.',
    hi: 'आंकड़े Global Energy Monitor के अनुसार, दिखाए गए साल के; लाइव नहीं। क्षमता यानी खदान साल में अधिकतम कितना निकाल सकती है।',
  },
  termNote: {
    en: 'A port terminal where ships load or unload coal. Capacity is the most it can handle in a year, not what it handles today. From the source’s December 2024 release, so some details may have changed.',
    hi: 'बंदरगाह का टर्मिनल जहां जहाज़ों पर कोयला चढ़ाया या उतारा जाता है। क्षमता साल में अधिकतम मात्रा है, आज कितना आ रहा है वह नहीं। स्रोत की दिसंबर 2024 की रिलीज़ से, इसलिए कुछ जानकारी बदल चुकी हो सकती है।',
  },
  loadError: { en: 'Coal data could not be loaded.', hi: 'कोयले का डेटा लोड नहीं हो सका।' },
} satisfies Record<string, Bilingual>;
type Key = keyof typeof S;
const STAGE_KEY: Record<CoalStage, Key> = { operating: 'stOperating', construction: 'stConstruction', proposed: 'stProposed' };

/** A mine's stage: GEM's "proposed" with detail "Construction" or "Test Operation" is being built. */
export const mineStage = (m: CoalMine): CoalStage =>
  m.status === 'operating' ? 'operating' : /^(construction|test operation)$/i.test(m.detail ?? '') ? 'construction' : 'proposed';
/** Coal mined a year (else capacity), for the marker size. */
const sizeOf = (m: CoalMine) => m.production ?? m.capacity ?? 0;
/** Hexagon radius in screen pixels: three sizes by coal mined a year. */
const mineR = (m: CoalMine) => (sizeOf(m) >= 20 ? 7.5 : sizeOf(m) >= 5 ? 6 : 4.8);
/** Terminal square: half its side, in screen pixels. */
const TERM_H = 5.5;

/** Names: big mines (10+ Mt a year) and working terminals from these zooms; the rest later. */
const NAME_AT_BIG = 2.2;
const NAME_AT = 4;
const NAME_PX = 10;

/** Which stages and kinds are shown (switches in the key). Kept while the visitor moves between pages. */
export const coalShow: Record<CoalStage, boolean> = { operating: true, construction: true, proposed: true };
export const coalShowKind = { mines: true, terminals: true };

const hexPath = (r: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${i ? 'L' : 'M'}${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
  }).join('') + 'Z';

/** A mine: a dark hexagon with a lump of coal (a smaller hexagon) inside. */
function mineGlyph(r: number): string {
  return `<circle class="cl-hit" r="${r + 3}"/><path class="cl-m__hex" d="${hexPath(r)}"/><path class="cl-m__lump" d="${hexPath(r * 0.42)}"/>`;
}
/** A terminal: a dark rounded square with a heap of coal on a quay line. */
function termGlyph(): string {
  const h = TERM_H;
  return `<circle class="cl-hit" r="${h + 4}"/><rect class="cl-t__box" x="${-h}" y="${-h}" width="${2 * h}" height="${2 * h}" rx="1.6"/>
    <path class="cl-t__heap" d="M-3.4 1.6L0-2.4L3.4 1.6Z"/><path class="cl-t__quay" d="M-3.6 3.2H3.6"/>`;
}

const link = (url: string, text: string, attrs = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${attrs}>${esc(text)} ↗</a>`;
function credit(s: GemSource): string {
  return `${link(s.url, `${s.name}, ${s.dataset} (${s.release})`, ' lang="en"')} <a href="${esc(safeUrl(s.licenceUrl))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(s.licence)}</a>`;
}

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(s: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return s.length * 6;
  measureCtx.font = `600 ${NAME_PX}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(s).width);
}
/** "Gevra Coal Mine" → "Gevra"; "Mundra Port Coal Terminal" → "Mundra". */
const mineShort = (n: string) => n.replace(/\s+(Coal|Lignite)\s+(Mine|Project|Block)s?$/i, '').replace(/\s+(Mine|Project)$/i, '');
const termShort = (n: string) => n.replace(/\s+(Port\s+)?(Coal\s+|Dry Bulk\s+)?Terminal$/i, '').replace(/^Port of /i, '');

/** Key, note and source under the map (shown while the layer is on). */
export function coalShell(lang: Lang): string {
  const c = (k: Key) => esc(S[k][lang]);
  const hint = c('switchHint');
  const kind = (k: 'mines' | 'terminals') =>
    `<li><button type="button" class="cl-sw" data-clk="${k}" aria-pressed="${coalShowKind[k]}" title="${hint}">
      <svg viewBox="-8 -8 16 16" aria-hidden="true">${k === 'mines' ? `<g class="cl-m cl-m--operating">${mineGlyph(5.5)}</g>` : `<g class="cl-t cl-t--operating">${termGlyph()}</g>`}</svg>${c(k)}</button></li>`;
  const stage = (s: CoalStage) =>
    `<li><button type="button" class="cl-sw" data-cls="${s}" aria-pressed="${coalShow[s]}" title="${hint}">
      <svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="cl-m cl-m--${s}">${mineGlyph(5.5)}</g></svg>${c(STAGE_KEY[s])}</button></li>`;
  const size = [4.8, 6, 7.5].map((r) => `<g class="cl-m cl-m--operating" transform="translate(${r === 4.8 ? -10 : r === 6 ? 2 : 16} 0)">${mineGlyph(r)}</g>`).join('');
  return `
      <div class="livemap__cl" hidden>
        <span class="livemap__clhead">${c('layer')}:</span>
        <ul>${kind('mines')}${kind('terminals')}</ul>
        <ul>${stage('operating')}${stage('construction')}${stage('proposed')}
          <li class="cl-size"><svg viewBox="-16 -9 42 18" aria-hidden="true">${size}</svg>${c('sizeKey')} <small lang="en">(&lt;5 · 5–20 · 20+ Mt)</small></li>
        </ul>
        <p class="livemap__clmore" hidden></p>
        <p class="livemap__clnote">${c('note')}</p>
        <p class="livemap__clsrc"></p>
      </div>`;
}

export function createCoalLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the layer is drawn or a switch changes, so the map places it. */
  redraw: () => void;
}) {
  const { section, svgEl, project, lang } = o;
  const c = (k: Key) => S[k][lang];
  const group = svgEl.querySelector<SVGGElement>('.layer-coal')!;
  const keyEl = section.querySelector<HTMLElement>('.livemap__cl')!;
  const moreEl = keyEl.querySelector<HTMLElement>('.livemap__clmore')!;
  const nf = new Intl.NumberFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { maximumFractionDigits: 2 });

  let data: CoalData | null = null;
  let requested = false;
  type Mark = {
    kind: 'mine' | 'term';
    i: number;
    stage: CoalStage;
    x: number;
    y: number;
    /** Half the marker's size in screen pixels. */
    r: number;
    el: SVGGElement;
    body: SVGGElement;
    leader: SVGPathElement | null;
    name: SVGTextElement;
    /** "+12": how many more mines close by are hidden (mines only). */
    cnt: SVGTextElement | null;
    more: number;
    w: number;
    big: boolean;
    sx: number;
    sy: number;
    dx: number;
    dy: number;
    side?: Side;
    shown: boolean;
  };
  let marks: Mark[] = [];

  keyEl.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.cl-sw');
    if (!b) return;
    if (b.dataset.clk) {
      const k = b.dataset.clk as 'mines' | 'terminals';
      coalShowKind[k] = !coalShowKind[k];
      b.setAttribute('aria-pressed', String(coalShowKind[k]));
    } else {
      const s = b.dataset.cls as CoalStage;
      coalShow[s] = !coalShow[s];
      b.setAttribute('aria-pressed', String(coalShow[s]));
    }
    o.redraw();
  });

  function draw(d: CoalData) {
    const termSvg = d.terminals
      .map((tm, i) => `<g class="cl-t cl-t--${tm.status}" data-ct="${i}" display="none" tabindex="0" role="button"
          aria-label="${esc(`${tm.name} (${c('terminal')}, ${c(STAGE_KEY[tm.status])})`)}"><path class="cl-lead" d=""/><g class="cl-body">${termGlyph()}</g><text class="cl-name" display="none" dy="0.35em" lang="en">${esc(termShort(tm.name))}</text></g>`)
      .join('');
    // Small mines first in the DOM, so big ones are drawn (and tapped) on top.
    const mineOrder = d.mines.map((_, i) => i).reverse();
    const mineSvg = mineOrder
      .map((i) => {
        const m = d.mines[i];
        const st = mineStage(m);
        return `<g class="cl-m cl-m--${st}" data-cm="${i}" display="none" tabindex="0" role="button"
          aria-label="${esc(`${m.name} (${c('mine')}, ${c(STAGE_KEY[st])})`)}"><g class="cl-body">${mineGlyph(mineR(m))}</g><text class="cl-cnt" display="none"></text><text class="cl-name" display="none" dy="0.35em" lang="en">${esc(mineShort(m.name))}</text></g>`;
      })
      .join('');
    group.innerHTML = `<g class="cl-mines">${mineSvg}</g><g class="cl-terms">${termSvg}</g>`;
    const mk = (kind: 'mine' | 'term', i: number, el: SVGGElement, lat: number, lon: number, r: number, stage: CoalStage, label: string, big: boolean): Mark => {
      const [x, y] = project(lon, lat);
      return {
        kind, i, stage, x, y, r, el, big,
        body: el.querySelector<SVGGElement>('.cl-body')!,
        leader: el.querySelector<SVGPathElement>('.cl-lead'),
        name: el.querySelector<SVGTextElement>('.cl-name')!,
        cnt: el.querySelector<SVGTextElement>('.cl-cnt'),
        more: 0,
        w: textWidth(label), sx: 0, sy: 0, dx: 0, dy: 0, shown: false,
      };
    };
    // Placing order: terminals first (few, at ports), then mines from the biggest.
    marks = [
      ...d.terminals.map((tm, i) =>
        mk('term', i, group.querySelector<SVGGElement>(`[data-ct="${i}"]`)!, tm.lat, tm.lon, TERM_H, tm.status, termShort(tm.name), tm.status === 'operating')),
      ...d.mines.map((m, i) =>
        mk('mine', i, group.querySelector<SVGGElement>(`[data-cm="${i}"]`)!, m.lat, m.lon, mineR(m), mineStage(m), mineShort(m.name), sizeOf(m) >= 10)),
    ];
    keyEl.querySelector('.livemap__clsrc')!.innerHTML =
      `${esc(c('layer'))}: ${credit(d.source)} · ${credit(d.terminalSource)} · ${d.mines.length} ${esc(c('minesCount'))} · ${d.terminals.length} ${esc(c('terminalsCount'))}`;
    o.redraw();
  }

  function ensure() {
    if (!layerOn.coal || requested) return;
    requested = true;
    fetch('./data/coal.json')
      .then((r) => {
        if (!r.ok) throw new Error(`coal.json: ${r.status}`);
        return r.json() as Promise<CoalData>;
      })
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw(d);
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        keyEl.querySelector('.livemap__clsrc')!.textContent = c('loadError');
      });
  }

  function sync() {
    keyEl.hidden = !layerOn.coal;
    ensure();
  }

  /**
   * Screen boxes of markers that are not in the shared grids (earthquake circles, internet icons, oil & gas signs),
   * and the tap circles of port markers: the port's own box in dotBoxes is only its ring, but a coal sign inside
   * its bigger tap circle would crowd the port and catch taps meant for it.
   */
  function otherMarkers(): Box[] {
    const rect = svgEl.getBoundingClientRect();
    const out: Box[] = [];
    svgEl.querySelectorAll('.layer-earthquakes .eq__c, .net-ic, .layer-oilgas .og, .layer-ports .pt__hit').forEach((el) => {
      if (el.closest('[display="none"]')) return;
      const r = el.getBoundingClientRect();
      if (r.width || r.height) out.push([r.left - rect.left, r.top - rect.top, r.right - rect.left, r.bottom - rect.top]);
    });
    return out;
  }

  /**
   * After every other label and marker (only fire circles come later): each coal marker
   * goes only where nothing else is, then reserves its room (in dotBoxes) so fires keep off it.
   * Names follow, where there is still room.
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
    const on = !!layerOn.coal && !!data;
    const others = on ? otherMarkers() : [];
    const hitsOther = (b: Box) => others.some((x) => b[0] < x[2] && b[2] > x[0] && b[1] < x[3] && b[3] > x[1]);
    const clear = (b: Box) => !p.taken.hits(...b) && !p.dotBoxes.hits(...b) && !p.own.hits(...b) && !hitsOther(b);
    // Coal markers may touch each other a little (only their inner half must be clear of other coal markers),
    // but never another layer's label or marker. Their boxes go into dotBoxes after this loop, so fires keep off them.
    const clearOf = (b: Box, inner: Box) => !p.taken.hits(...b) && !p.dotBoxes.hits(...b) && !p.own.hits(...inner) && !hitsOther(b);
    const placed: Box[] = [];
    let hidden = 0;
    const hiddenMines: Mark[] = [];
    for (const m of marks) {
      m.more = 0;
      let show = on && coalShow[m.stage] && (m.kind === 'mine' ? coalShowKind.mines : coalShowKind.terminals);
      m.dx = 0;
      m.dy = 0;
      if (show) {
        [m.sx, m.sy] = p.toScreen(m.x, m.y);
        const inView = m.sx > -m.r && m.sx < p.viewW + m.r && m.sy > -m.r && m.sy < p.viewH + m.r;
        show = false;
        if (inView) {
          const R = m.r + 1;
          // A terminal may move a little to one side (up, right, down, left) when its place is taken,
          // then a little further (clear of a port's tap circle).
          const d = 2 * R + 3;
          const d2 = R + 15;
          const tries: [number, number][] = m.kind === 'term'
            ? [[0, 0], [0, -d], [d, 0], [0, d], [-d, 0], [0, -d2], [d2, 0], [0, d2], [-d2, 0]]
            : [[0, 0]];
          const q = R * 0.5;
          const at = tries.find(([dx, dy]) =>
            clearOf([m.sx + dx - R, m.sy + dy - R, m.sx + dx + R, m.sy + dy + R], [m.sx + dx - q, m.sy + dy - q, m.sx + dx + q, m.sy + dy + q]));
          if (at) {
            [m.dx, m.dy] = at;
            const b: Box = [m.sx + m.dx - R, m.sy + m.dy - R, m.sx + m.dx + R, m.sy + m.dy + R];
            p.own.add(...b);
            placed.push(b);
            show = true;
          } else {
            hidden++;
            if (m.kind === 'mine') hiddenMines.push(m);
          }
        }
      }
      m.shown = show;
      if (show) {
        m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
        m.body.setAttribute('transform', m.dx || m.dy ? `translate(${m.dx} ${m.dy})` : '');
        m.leader?.setAttribute('d', m.dx || m.dy ? `M0 0L${m.dx * 0.6} ${m.dy * 0.6}` : '');
        m.el.classList.toggle('is-moved', !!(m.dx || m.dy));
        m.el.removeAttribute('display');
      } else {
        m.el.setAttribute('display', 'none');
        m.name.setAttribute('display', 'none');
      }
    }
    for (const b of placed) p.dotBoxes.add(...b);
    moreEl.hidden = !on || !hidden;
    if (on && hidden) moreEl.textContent = `${nf.format(hidden)} ${c('zoomMore')}`;

    // Each hidden mine counts towards the nearest shown mine (within 40 px): "+12" by its hexagon.
    const shownMines = marks.filter((m) => m.shown && m.kind === 'mine');
    for (const hm of hiddenMines) {
      let best: Mark | undefined;
      let bestD = 40 * 40;
      for (const sm of shownMines) {
        const dd = (sm.sx - hm.sx) ** 2 + (sm.sy - hm.sy) ** 2;
        if (dd < bestD) { bestD = dd; best = sm; }
      }
      if (best) best.more++;
    }
    for (const m of marks) {
      if (!m.cnt) continue;
      let ok = m.shown && m.more > 0;
      if (ok) {
        const label = `+${nf.format(m.more)}`;
        const w = label.length * 5.6 + 2;
        // Just above the hexagon's top-right corner, clear of its own room.
        const b: Box = [m.sx + m.r * 0.3, m.sy - m.r - 11.5, m.sx + m.r * 0.3 + w, m.sy - m.r - 1.5];
        ok = clear(b);
        if (ok) {
          p.taken.add(...b);
          m.cnt.textContent = label;
          m.cnt.setAttribute('x', (m.r * 0.3 + 1).toFixed(1));
          m.cnt.setAttribute('y', (-m.r - 3.5).toFixed(1));
        }
      }
      if (ok) m.cnt.removeAttribute('display');
      else m.cnt.setAttribute('display', 'none');
    }

    // Names: terminals and big mines first, only where nothing else is.
    const h = NAME_PX + 4;
    for (const m of marks) {
      if (!m.shown) continue;
      const R = m.r + 1;
      const cx = m.sx + m.dx;
      const cy = m.sy + m.dy;
      const nameBox = (sd: Side): Box => {
        switch (sd) {
          case 'r': return [cx + R, cy - h / 2, cx + R + 3 + m.w, cy + h / 2];
          case 'l': return [cx - R - 3 - m.w, cy - h / 2, cx - R, cy + h / 2];
          case 't': return [cx - m.w / 2 - 2, cy - R - h, cx + m.w / 2 + 2, cy - R];
          case 'b': return [cx - m.w / 2 - 2, cy + R, cx + m.w / 2 + 2, cy + R + h];
        }
      };
      let side: Side | undefined;
      if (p.k >= (m.big ? NAME_AT_BIG : NAME_AT)) {
        side = (['r', 'l', 't', 'b'] as Side[]).find((sd) => {
          const b = nameBox(sd);
          return b[0] >= 0 && b[2] <= p.viewW && clear(b);
        });
        if (side) p.taken.add(...nameBox(side));
      }
      if (!side) {
        m.name.setAttribute('display', 'none');
        continue;
      }
      {
        m.side = side;
        const pos: Record<Side, [number, number, string]> = {
          r: [R + 2, 0, 'start'], l: [-R - 2, 0, 'end'], t: [0, -R - h / 2, 'middle'], b: [0, R + h / 2, 'middle'],
        };
        const [x, y, anchor] = pos[side];
        m.name.setAttribute('x', String(x + m.dx));
        m.name.setAttribute('y', String(y + m.dy));
        m.name.setAttribute('text-anchor', anchor);
      }
      m.name.removeAttribute('display');
    }
  }

  const mineOf = (target: Element): CoalMine | null => {
    const el = target.closest('.cl-m[data-cm]');
    return el && data ? (data.mines[Number(el.getAttribute('data-cm'))] ?? null) : null;
  };
  const termOf = (target: Element): CoalTerminal | null => {
    const el = target.closest('.cl-t[data-ct]');
    return el && data ? (data.terminals[Number(el.getAttribute('data-ct'))] ?? null) : null;
  };

  const amount = (n: number | undefined, unit: Key) => (n != null ? `${nf.format(n)} ${c(unit)}` : undefined);
  const output = (m: CoalMine) =>
    m.production != null ? `${amount(m.production, 'mtpa')}${m.year ? ` (${c('inYear')} ${m.year})` : ''}` : undefined;

  function tip(target: Element): string {
    const m = mineOf(target);
    if (m) {
      const st = mineStage(m);
      const fig = m.production != null ? `${nf.format(m.production)} Mt${m.year ? ` (${m.year})` : ''}` : m.capacity != null ? `${c('capacity')} ${nf.format(m.capacity)} Mt` : '';
      return `<strong lang="en">${esc(m.name)}</strong><span>${esc([c('mine'), c(STAGE_KEY[st]), fig].filter(Boolean).join(' · '))}</span>`;
    }
    const tm = termOf(target);
    if (tm) return `<strong lang="en">${esc(tm.name)}</strong><span>${esc([c('terminal'), c(STAGE_KEY[tm.status]), tm.place].filter(Boolean).join(' · '))}</span>`;
    return '';
  }

  const row = (key: Key, value: string | number | undefined, attrs = '') =>
    value == null || value === '' ? '' : `<li><span>${esc(c(key))}</span><b${attrs}>${esc(String(value))}</b></li>`;
  const top = () => `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips"><span>${esc(c('layer'))}</span><span>${esc(c('notLive'))}</span></div>`;
  const accLine = (acc: string | undefined, moved: boolean) =>
    `<p class="og-acc${acc === 'approximate' ? ' og-acc--approx' : ''}">${esc(c(acc === 'approximate' ? 'approx' : acc === 'exact' ? 'exact' : 'noAcc'))}</p>${moved ? `<p class="pop__note">${esc(c('moved'))}</p>` : ''}`;
  const end = (wiki: string | undefined, note: Key, s: GemSource) =>
    `${wiki ? `<p>${link(wiki, c('more'), ' class="og-wiki"')}</p>` : ''}
      <p class="pop__note">${esc(c(note))}</p>
      <div class="pop__meta">${credit(s)}</div>`;

  function mineCard(m: CoalMine, d: CoalData): string {
    const st = mineStage(m);
    const project = m.project ? ({ new: 'projectNew', expansion: 'projectExpansion', extension: 'projectExtension' } as Record<string, Key>)[m.project.toLowerCase()] : undefined;
    const stage = st !== 'operating' ? [m.detail, project ? c(project) : m.project].filter(Boolean).join(' · ') : undefined;
    const coal = [m.coal, m.grade].filter(Boolean).join(', ');
    const placeLine = [m.district, m.state].filter(Boolean).join(', ');
    const mk = data ? marks.find((x) => x.kind === 'mine' && data!.mines[x.i] === m) : undefined;
    return `${top()}
      <h3 lang="en">${esc(m.name)}</h3>
      <p class="pop__place"><span class="cl-st cl-st--${st}">${esc(c(STAGE_KEY[st]))}</span> · ${esc(c('mine'))}${placeLine ? ` · <span lang="en">${esc(placeLine)}</span>` : ''}</p>
      <ul class="pop__og">
        ${row('stage', stage, ' lang="en"')}
        ${row('owner', m.owner, ' lang="en"')}
        ${row('parent', m.parent, ' lang="en"')}
        ${row('output', output(m))}
        ${row('capacity', amount(m.capacity, 'mtpa'))}
        ${row('kind', m.type ? c(m.type) : undefined)}
        ${row('coalType', coal || undefined, ' lang="en"')}
        ${row('coalfield', m.coalfield, ' lang="en"')}
        ${row('opened', m.opened)}
        ${row('workforce', m.workforce != null ? nf.format(m.workforce) : undefined)}
        ${row('reserves', amount(m.reserves, 'mt'))}
        ${row('buyer', m.buyer, ' lang="en"')}
      </ul>
      ${accLine(m.accuracy, !!mk && !!(mk.dx || mk.dy))}
      ${end(m.wiki, 'mineNote', d.source)}`;
  }

  function termCard(tm: CoalTerminal, d: CoalData): string {
    const parts = tm.parts.length > 1
      ? `<p class="cl-partshead">${esc(c('parts'))}</p><ul class="cl-parts">${tm.parts
        .map((u) => `<li><b>${u.name ? `<span lang="en">${esc(u.name)}</span>` : esc(c(u.expansion ? 'partExpansion' : 'partMain'))}</b> · ${esc(c(STAGE_KEY[u.status]))}${u.cap ? ` · ${esc(amount(u.cap, 'mtpa')!)}` : ''}${u.year ? ` · ${u.year}` : ''}</li>`)
        .join('')}</ul>`
      : '';
    const mk = data ? marks.find((x) => x.kind === 'term' && data!.terminals[x.i] === tm) : undefined;
    const cargo = tm.cargo ? c(/^coal$/i.test(tm.cargo) ? 'cargoCoal' : 'cargoAll') : undefined;
    const trade = tm.trade ? (/export/i.test(tm.trade) ? c('exports') : c('imports')) : undefined;
    return `${top()}
      <h3 lang="en">${esc(tm.name)}</h3>
      <p class="pop__place"><span class="cl-st cl-st--${tm.status}">${esc(c(STAGE_KEY[tm.status]))}</span> · ${esc(trade ?? c('terminal'))}${tm.place ? ` · <span lang="en">${esc([tm.place, tm.state].filter(Boolean).join(', '))}</span>` : ''}</p>
      <ul class="pop__og">
        ${row('port', tm.port, ' lang="en"')}
        ${row('owner', tm.owner, ' lang="en"')}
        ${row('cargo', cargo)}
        ${row('capOperating', amount(tm.capOperating, 'mtpa'))}
        ${row('capConstruction', amount(tm.capConstruction, 'mtpa'))}
        ${row('capProposed', amount(tm.capProposed, 'mtpa'))}
        ${row('coalFrom', tm.from, ' lang="en"')}
      </ul>
      ${parts}
      ${accLine(tm.accuracy, !!mk && !!(mk.dx || mk.dy))}
      ${end(tm.wiki, 'termNote', d.terminalSource)}`;
  }

  /** Tap on a mine or terminal: the card, and the element to mark active. */
  function card(target: Element): { html: string; el: Element | null } | null {
    if (!data || !layerOn.coal) return null;
    const m = mineOf(target);
    if (m) return { html: mineCard(m, data), el: target.closest('.cl-m') };
    const tm = termOf(target);
    if (tm) return { html: termCard(tm, data), el: target.closest('.cl-t') };
    return null;
  }

  return { sync, place, tip, card };
}
