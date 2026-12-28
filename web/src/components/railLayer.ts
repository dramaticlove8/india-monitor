import type { Bilingual, Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/rail.css';

// The "Railways and flights" map layer: India's main and branch railway lines, big stations
// (junctions, termini and city stations) and airports with scheduled flights, from
// public/data/rail.json (made by `npm run rail` from OpenStreetMap, ODbL, and OurAirports,
// public domain). FIXED PLACES ONLY: no live trains, delays or flights, because no source we
// checked allows showing them (docs/rail-flight-sources.md).
// The file is fetched only when the visitor first switches the layer on.
// liveMap.ts calls place() before it places labels (markers reserve their room), placeNames()
// after (names and airport codes only go where there is room), and tip()/card() for hover and tap.

export type RailKind = 'main' | 'branch' | 'freight';
type Gauge = 'broad' | 'metre' | 'narrow' | 'standard' | 'unknown';
type Elec = 'yes' | 'no' | 'building';
export interface RailLineGroup {
  kind: RailKind;
  gauge: Gauge;
  elec: Elec;
  /** Each line: delta-coded thousandths of a degree [lon0, lat0, dlon1, dlat1, ...]. */
  lines: number[][];
}
export type StationKind = 'terminus' | 'junction' | 'city';
export interface Station {
  osm: string;
  name: string;
  hi?: string;
  code?: string;
  kind: StationKind;
  operator?: string;
  st?: string;
  lat: number;
  lon: number;
}
export type AirportSize = 'large' | 'medium' | 'small';
export interface Airport {
  id: string;
  name: string;
  size: AirportSize;
  iata?: string;
  icao?: string;
  city?: string;
  st?: string;
  lat: number;
  lon: number;
  elevFt?: number;
  wiki?: string;
}
interface Src { name: string; credit: string; url: string; licence: string; licenceUrl?: string; dataDate?: string }
export interface RailData {
  sources: { osm: Src; ourairports: Src };
  generatedAt: string;
  lineGroups: RailLineGroup[];
  stations: Station[];
  airports: Airport[];
}

type Box = [number, number, number, number];
/** The map's box grid (liveMap.ts BoxGrid): labels and markers never overlap what is in it. */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}
type Side = 'r' | 'l' | 't' | 'b';

// ---- the layer's own text (kept here, so it does not touch the shared string list)
const S = {
  layer: { en: 'Railways and flights', hi: 'रेल और उड़ानें' },
  notLive: { en: 'Fixed map, not live', hi: 'तय नक़्शा, लाइव नहीं' },
  note: {
    en: 'Railway lines, big stations and airports with scheduled flights. No live trains, delays or flights: no source we checked allows showing them.',
    hi: 'रेल लाइनें, बड़े स्टेशन और नियमित उड़ानों वाले हवाई अड्डे। लाइव ट्रेनें, देरी या उड़ानें नहीं: हमने जिन स्रोतों को जांचा, उनमें से कोई इन्हें दिखाने की अनुमति नहीं देता।',
  },
  swLines: { en: 'Railway lines', hi: 'रेल लाइनें' },
  swStations: { en: 'Stations', hi: 'स्टेशन' },
  swAirports: { en: 'Airports', hi: 'हवाई अड्डे' },
  switchHint: { en: 'Tap to hide or show', hi: 'छिपाने या दिखाने के लिए टैप करें' },
  main: { en: 'Main line', hi: 'मुख्य लाइन' },
  branch: { en: 'Branch line', hi: 'शाखा लाइन' },
  freight: { en: 'Dedicated freight corridor', hi: 'समर्पित माल ढुलाई गलियारा' },
  freightShort: { en: 'Freight corridor', hi: 'माल गलियारा' },
  terminus: { en: 'Terminus / central station', hi: 'टर्मिनस / सेंट्रल स्टेशन' },
  junction: { en: 'Junction station', hi: 'जंक्शन स्टेशन' },
  city: { en: 'Main city station', hi: 'शहर का मुख्य स्टेशन' },
  bigStation: { en: 'Big station', hi: 'बड़ा स्टेशन' },
  large: { en: 'Large airport', hi: 'बड़ा हवाई अड्डा' },
  medium: { en: 'Medium airport', hi: 'मध्यम हवाई अड्डा' },
  small: { en: 'Small airport', hi: 'छोटा हवाई अड्डा' },
  gauge: { en: 'Gauge', hi: 'गेज' },
  broad: { en: 'Broad gauge (1,676 mm)', hi: 'बड़ी लाइन (1,676 मिमी)' },
  metre: { en: 'Metre gauge (1,000 mm)', hi: 'मीटर गेज (1,000 मिमी)' },
  narrow: { en: 'Narrow gauge', hi: 'छोटी लाइन (नैरो गेज)' },
  standard: { en: 'Standard gauge (1,435 mm)', hi: 'स्टैंडर्ड गेज (1,435 मिमी)' },
  unknown: { en: 'Not given', hi: 'जानकारी नहीं' },
  electric: { en: 'Electrified', hi: 'बिजलीकरण' },
  elecYes: { en: 'Yes', hi: 'हां' },
  elecNo: { en: 'No (or not mapped)', hi: 'नहीं (या नक़्शे में दर्ज नहीं)' },
  elecBuilding: { en: 'Being electrified', hi: 'बिजलीकरण जारी' },
  code: { en: 'Station code', hi: 'स्टेशन कोड' },
  zone: { en: 'Railway zone', hi: 'रेलवे ज़ोन' },
  state: { en: 'State', hi: 'राज्य' },
  type: { en: 'Type', hi: 'प्रकार' },
  codes: { en: 'IATA / ICAO', hi: 'IATA / ICAO' },
  serves: { en: 'Serves', hi: 'शहर' },
  height: { en: 'Height above sea', hi: 'समुद्र तल से ऊंचाई' },
  lineNote: {
    en: 'Line drawn from OpenStreetMap, simplified, so it is not exact. Not live train running.',
    hi: 'लाइन OpenStreetMap से बनाई गई है और सरल की गई है, इसलिए सटीक नहीं है। ट्रेनों की लाइव स्थिति नहीं।',
  },
  stationNote: {
    en: 'Shown because its name marks a junction or terminus, or it is the main station of a big city. No train times or delays here.',
    hi: 'यह इसलिए दिखाया गया है क्योंकि इसके नाम में जंक्शन या टर्मिनस है, या यह किसी बड़े शहर का मुख्य स्टेशन है। यहां ट्रेनों का समय या देरी नहीं।',
  },
  airportNote: {
    en: 'Airport with scheduled flights, as OurAirports marks it. No live flights or delays here.',
    hi: 'नियमित उड़ानों वाला हवाई अड्डा, जैसा OurAirports में दर्ज है। यहां लाइव उड़ानें या देरी नहीं।',
  },
  onOsm: { en: 'On OpenStreetMap', hi: 'OpenStreetMap पर' },
  onOa: { en: 'On OurAirports', hi: 'OurAirports पर' },
  wiki: { en: 'Wikipedia', hi: 'विकिपीडिया' },
  countSt: { en: 'stations', hi: 'स्टेशन' },
  countAp: { en: 'airports', hi: 'हवाई अड्डे' },
  publicDomain: { en: 'public domain', hi: 'सार्वजनिक डोमेन' },
  loadError: { en: 'Railway and airport data could not be loaded.', hi: 'रेल और हवाई अड्डों का डेटा लोड नहीं हो सका।' },
} satisfies Record<string, Bilingual>;
type Key = keyof typeof S;

/** Screen sizes in pixels. */
const AP_R = { large: 6.5, medium: 5.5, small: 4.5 } as const;
const ST_R = { terminus: 4, city: 4, junction: 3 } as const;
/** Zoom at which each marker appears, and its name / code. */
const AP_AT: Record<AirportSize, { mark: number; name: number }> = {
  large: { mark: 1, name: 1.6 },
  medium: { mark: 1.6, name: 2.4 },
  small: { mark: 2.6, name: 3.6 },
};
const ST_AT: Record<StationKind, { mark: number; name: number }> = {
  terminus: { mark: 1.8, name: 2.6 },
  city: { mark: 1.8, name: 2.6 },
  junction: { mark: 3, name: 4.5 },
};
/** Below this zoom, lines are drawn plain and thin (cheap phones, busy full-India view). */
const FAR_K = 1.8;
const NAME_PX = 10;

/** Which parts are shown (switches in the key). Kept while the visitor moves between pages. */
export const railShow = { lines: true, stations: true, airports: true };
type Part = keyof typeof railShow;

const link = (url: string, text: string, attrs = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${attrs}>${esc(text)} ↗</a>`;

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(s: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return s.length * 6;
  measureCtx.font = `600 ${NAME_PX}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(s).width);
}

/** A small plane (seen from above) on a dark disc. */
function planeGlyph(r: number): string {
  const s = (r / 6.5).toFixed(2);
  return `<circle class="rl-a__disc" r="${r}"/><path class="rl-a__sign" transform="scale(${s})" d="M0-4.6c.5 0 .8.5.8 1.1v2.2l3.9 2.2v1.1L.8-.9v2.6l1.2 1v.9L0 3.1-2 3.6v-.9l1.2-1V-.9l-3.9 1.4V-.6l3.9-2.2v-2.2c0-.6.3-1.1.8-1.1Z"/>`;
}
/** A station: a small square (bigger and filled for termini and city stations). */
function stationGlyph(k: StationKind): string {
  const r = ST_R[k];
  return `<rect class="rl-s__sq" x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" rx="0.8"/>`;
}
/** A short line in the key, drawn like the map's lines. */
function keyLine(kind: RailKind): string {
  return `<svg viewBox="0 -4 26 8" aria-hidden="true"><path class="rl-l rl-l--${kind}" d="M1 0H25"/><path class="rl-x rl-x--${kind}" d="M1 0H25"/></svg>`;
}

const stName = (s: Station, lang: Lang) => (lang === 'hi' && s.hi ? s.hi : s.name);
/** On the map an airport shows its short IATA code ("DEL"); the card has the full name. */
const apLabel = (a: Airport) => a.iata ?? a.icao ?? a.name;

/** Key, note and source under the map (shown while the layer is on). */
export function railShell(lang: Lang): string {
  const L = (k: Key) => esc(pick(S[k], lang));
  const sw = (p: Part, icon: string, label: Key) =>
    `<li><button type="button" class="rl-sw" data-rl="${p}" aria-pressed="${railShow[p]}" title="${L('switchHint')}">${icon}${L(label)}</button></li>`;
  return `
      <div class="livemap__rl" hidden>
        <span class="livemap__rlhead">${L('layer')}:</span>
        <ul>
          ${sw('lines', keyLine('main'), 'swLines')}
          ${sw('stations', `<svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="rl-s rl-s--terminus">${stationGlyph('terminus')}</g></svg>`, 'swStations')}
          ${sw('airports', `<svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="rl-a">${planeGlyph(6.5)}</g></svg>`, 'swAirports')}
        </ul>
        <ul>
          <li>${keyLine('main')}${L('main')}</li>
          <li>${keyLine('branch')}${L('branch')}</li>
          <li>${keyLine('freight')}${L('freightShort')}</li>
          <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="rl-s rl-s--terminus">${stationGlyph('terminus')}</g></svg>${L('bigStation')}</li>
          <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="rl-s rl-s--junction">${stationGlyph('junction')}</g></svg>${L('junction')}</li>
        </ul>
        <p class="livemap__rlnote">${L('note')}</p>
        <p class="livemap__rlsrc"></p>
      </div>`;
}

/** Credits: OpenStreetMap (ODbL) and/or OurAirports (public domain). */
function credit(d: RailData, lang: Lang, which: 'osm' | 'oa' | 'both' = 'both'): string {
  const osm = d.sources.osm;
  const oa = d.sources.ourairports;
  const osmC = `${link(osm.url, osm.credit, ' lang="en"')} <a href="${esc(safeUrl(osm.licenceUrl ?? osm.url))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(osm.licence)}</a>`;
  const oaC = `${link(oa.url, oa.name, ' lang="en"')} (${esc(pick(S.publicDomain, lang))})`;
  return which === 'osm' ? osmC : which === 'oa' ? oaC : `${osmC} · ${oaC}`;
}

export function createRailLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the layer is drawn, so the map places it. */
  redraw: () => void;
}) {
  const { section, svgEl, project, lang } = o;
  const L = (k: Key) => pick(S[k], lang);
  const group = svgEl.querySelector<SVGGElement>('.layer-rail')!;
  // Lines go under every other layer (and under all labels), so they never cover a marker.
  const firstLayer = svgEl.querySelector('.zoomable > .layer');
  if (firstLayer && firstLayer !== group) firstLayer.before(group);

  let data: RailData | null = null;
  let requested = false;
  type Mark = { x: number; y: number; r: number; el: SVGGElement; name: SVGTextElement; w: number; side?: Side; sx: number; sy: number; shown: boolean; at: { mark: number; name: number } };
  let aps: Mark[] = [];
  let sts: Mark[] = [];

  function applyShow() {
    for (const p of Object.keys(railShow) as Part[]) group.classList.toggle(`rl-hide-${p}`, !railShow[p]);
  }
  applyShow();
  section.querySelector('.livemap__rl')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.rl-sw');
    if (!b) return;
    const p = b.dataset.rl as Part;
    railShow[p] = !railShow[p];
    b.setAttribute('aria-pressed', String(railShow[p]));
    applyShow();
    o.redraw();
  });

  function draw(d: RailData) {
    const pathOf = (g: RailLineGroup) =>
      g.lines
        .map((flat) => {
          let x = 0, y = 0;
          const pts: string[] = [];
          for (let i = 0; i < flat.length; i += 2) {
            x += flat[i];
            y += flat[i + 1];
            const [px, py] = project(x / 1000, y / 1000);
            pts.push(`${px.toFixed(1)} ${py.toFixed(1)}`);
          }
          return 'M' + pts.join('L');
        })
        .join('');
    const paths = d.lineGroups.map(pathOf);
    const cls = (g: RailLineGroup) => `rl-l rl-l--${g.kind} rl-g--${g.gauge}`;
    group.innerHTML = `
      <g class="rl-lines">
        ${d.lineGroups.map((g, i) => `<path class="${cls(g)}" d="${paths[i]}"/>`).join('')}
        ${d.lineGroups.map((g, i) => `<path class="rl-x rl-x--${g.kind} rl-g--${g.gauge}" d="${paths[i]}"/>`).join('')}
      </g>
      <g class="rl-hits">${d.lineGroups
        .map((_g, i) => `<path class="rl-hit" data-rlg="${i}" d="${paths[i]}" tabindex="-1"/>`)
        .join('')}</g>
      <g class="rl-sts">${d.stations
        .map((s, i) => `<g class="rl-s rl-s--${s.kind}" data-rls="${i}" display="none" tabindex="0" role="button"
            aria-label="${esc(`${stName(s, lang)} (${L(s.kind)})`)}">${stationGlyph(s.kind)}<text class="rl-s__name" display="none" dy="0.35em">${esc(stName(s, lang))}</text></g>`)
        .join('')}</g>
      <g class="rl-aps">${d.airports
        .map((a, i) => `<g class="rl-a rl-a--${a.size}" data-rla="${i}" display="none" tabindex="0" role="button"
            aria-label="${esc(`${a.name} (${L(a.size)})`)}">${planeGlyph(AP_R[a.size])}<text class="rl-a__name" display="none" dy="0.35em" lang="en">${esc(apLabel(a))}</text></g>`)
        .join('')}</g>`;
    const mk = (el: SVGGElement, lon: number, lat: number, r: number, label: string, at: Mark['at']): Mark => {
      const [x, y] = project(lon, lat);
      return { x, y, r, el, name: el.querySelector('text')!, w: textWidth(label), sx: 0, sy: 0, shown: false, at };
    };
    const apEls = group.querySelectorAll<SVGGElement>('.rl-a');
    aps = d.airports.map((a, i) => mk(apEls[i], a.lon, a.lat, AP_R[a.size], apLabel(a), AP_AT[a.size]));
    const stEls = group.querySelectorAll<SVGGElement>('.rl-s');
    sts = d.stations.map((s, i) => mk(stEls[i], s.lon, s.lat, ST_R[s.kind], stName(s, lang), ST_AT[s.kind]));
    // Bigger stations get room first.
    const rank = { terminus: 0, city: 0, junction: 1 };
    sts = sts.map((m, i) => ({ m, k: rank[d.stations[i].kind] })).sort((a, b) => a.k - b.k).map((x) => x.m);
    section.querySelector('.livemap__rlsrc')!.innerHTML =
      `${esc(L('layer'))}: ${credit(d, lang)} · ${d.stations.length} ${esc(L('countSt'))} · ${d.airports.length} ${esc(L('countAp'))}`;
    o.redraw();
  }

  function ensure() {
    if (!layerOn.rail || requested) return;
    requested = true;
    fetch('./data/rail.json')
      .then((r) => {
        if (!r.ok) throw new Error(`rail.json: ${r.status}`);
        return r.json() as Promise<RailData>;
      })
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        draw(d);
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__rlsrc')!.textContent = L('loadError');
      });
  }

  function sync() {
    section.querySelector<HTMLElement>('.livemap__rl')!.hidden = !layerOn.rail;
    ensure();
  }

  /** Before labels: airport and station markers (fixed screen size) reserve their room, like story dots. */
  function place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; k: number; dotBoxes: Boxes; avoid?: Boxes[] }) {
    const on = !!layerOn.rail;
    group.classList.toggle('rl-far', p.k < FAR_K);
    const own: Box[] = [];
    const hitsOwn = (b: Box) => own.some((o2) => b[0] < o2[2] && b[2] > o2[0] && b[1] < o2[3] && b[3] > o2[1]);
    const placeSet = (list: Mark[], partOn: boolean) => {
      for (const m of list) {
        let show = on && partOn && p.k >= m.at.mark;
        if (show) {
          [m.sx, m.sy] = p.toScreen(m.x, m.y);
          const r = m.r + 1;
          const b: Box = [m.sx - r, m.sy - r, m.sx + r, m.sy + r];
          show = m.sx > -10 && m.sx < p.viewW + 10 && m.sy > -10 && m.sy < p.viewH + 10 && !hitsOwn(b) && !p.dotBoxes.hits(...b) && !(p.avoid ?? []).some((g) => g.hits(...b));
          if (show) {
            own.push(b);
            p.dotBoxes.add(...b);
          }
        }
        m.shown = show;
        if (show) {
          m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
          m.el.removeAttribute('display');
        } else {
          m.el.setAttribute('display', 'none');
        }
      }
    };
    // Only where there is room (story dots, ports and their tap circles, terminals and other markers win); large airports pick first.
    placeSet(aps, railShow.airports);
    placeSet(sts, railShow.stations);
  }

  /** After all other labels: airport codes and station names, only where nothing else is. */
  function placeNames(p: { k: number; taken: Boxes; dotBoxes: Boxes }) {
    const h = NAME_PX + 4;
    for (const m of [...aps, ...sts]) {
      const R = m.r + 1;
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
      if (m.shown && p.k >= m.at.name) {
        side = (['r', 'l', 'b', 't'] as Side[]).find((sd) => {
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

  const idx = (target: Element, sel: string, attr: string) => {
    const el = target.closest(sel);
    return el ? Number(el.getAttribute(attr)) : -1;
  };
  const lineOf = (t2: Element) => (data ? data.lineGroups[idx(t2, '.rl-hit', 'data-rlg')] : undefined);
  const stationOf = (t2: Element) => (data ? data.stations[idx(t2, '.rl-s', 'data-rls')] : undefined);
  const airportOf = (t2: Element) => (data ? data.airports[idx(t2, '.rl-a', 'data-rla')] : undefined);
  const stateName = (code?: string) => {
    const s = code ? getState(code) : undefined;
    return s ? pick(s.name, lang) : undefined;
  };
  const elecKey: Record<Elec, Key> = { yes: 'elecYes', no: 'elecNo', building: 'elecBuilding' };

  function tip(target: Element): string {
    if (!layerOn.rail || !data) return '';
    const a = airportOf(target);
    if (a) return `<strong lang="en">${esc(a.name)}</strong><span>${esc([L(a.size), a.iata, a.city].filter(Boolean).join(' · '))}</span>`;
    const s = stationOf(target);
    if (s) return `<strong>${esc(stName(s, lang))}</strong><span>${esc([L(s.kind), s.code].filter(Boolean).join(' · '))}</span>`;
    const g = lineOf(target);
    if (g) return `<strong>${esc(L(g.kind))}</strong><span>${esc([L(g.gauge), `${L('electric')}: ${L(elecKey[g.elec])}`].join(' · '))}</span>`;
    return '';
  }

  const row = (key: Key, value: string | number | undefined, attrs = '') =>
    value == null || value === '' ? '' : `<li><span>${esc(L(key))}</span><b${attrs}>${esc(String(value))}</b></li>`;
  const top = () => `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips"><span>${esc(L('layer'))}</span><span>${esc(L('notLive'))}</span></div>`;

  function lineCard(g: RailLineGroup, d: RailData): string {
    return `${top()}
      <h3>${esc(L(g.kind))}</h3>
      <ul class="pop__og">
        ${row('gauge', L(g.gauge))}
        ${row('electric', L(elecKey[g.elec]))}
      </ul>
      <p class="pop__note">${esc(L('lineNote'))}</p>
      <div class="pop__meta">${credit(d, lang, 'osm')}</div>`;
  }
  function stationCard(s: Station, d: RailData): string {
    const other = lang === 'hi' && s.hi ? s.name : lang === 'en' && s.hi ? s.hi : '';
    return `${top()}
      <h3>${esc(stName(s, lang))}</h3>
      <p class="pop__place">${other ? `<span${lang === 'hi' ? ' lang="en"' : ' lang="hi"'}>${esc(other)}</span> · ` : ''}${esc(L(s.kind))}</p>
      <ul class="pop__og">
        ${row('code', s.code, ' lang="en"')}
        ${row('zone', s.operator, ' lang="en"')}
        ${row('state', stateName(s.st))}
      </ul>
      <p class="pop__note">${esc(L('stationNote'))}</p>
      <p>${link(`https://www.openstreetmap.org/${s.osm}`, L('onOsm'), ' class="og-wiki"')}</p>
      <div class="pop__meta">${credit(d, lang, 'osm')}</div>`;
  }
  function airportCard(a: Airport, d: RailData): string {
    const m = a.elevFt != null ? Math.round(a.elevFt * 0.3048) : undefined;
    return `${top()}
      <h3 lang="en">${esc(a.name)}</h3>
      <p class="pop__place">${esc(L(a.size))}</p>
      <ul class="pop__og">
        ${row('codes', [a.iata, a.icao].filter(Boolean).join(' / '), ' lang="en"')}
        ${row('serves', a.city, ' lang="en"')}
        ${row('state', stateName(a.st))}
        ${row('height', m != null ? `${m.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')} m` : undefined)}
      </ul>
      <p class="pop__note">${esc(L('airportNote'))}</p>
      <p>${a.wiki ? `${link(a.wiki, L('wiki'), ' class="og-wiki"')} · ` : ''}${link(`https://ourairports.com/airports/${encodeURIComponent(a.id)}/`, L('onOa'), ' class="og-wiki"')}</p>
      <div class="pop__meta">${credit(d, lang, 'oa')}</div>`;
  }

  /** Tap on a line, station or airport: the card, and the element to mark active. */
  function card(target: Element): { html: string; el: Element | null } | null {
    if (!data || !layerOn.rail) return null;
    const a = airportOf(target);
    if (a) return { html: airportCard(a, data), el: target.closest('.rl-a') };
    const s = stationOf(target);
    if (s) return { html: stationCard(s, data), el: target.closest('.rl-s') };
    const g = lineOf(target);
    if (g) return { html: lineCard(g, data), el: null };
    return null;
  }

  return { sync, place, placeNames, tip, card };
}
