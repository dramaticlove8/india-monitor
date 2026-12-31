import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, safeUrl } from '../lib/html';
import { pick, t, type StringKey } from '../lib/i18n';
import { layerOn, switchLayerOn } from './mapLayers';
import '../styles/powerplants.css';

// The "Power plants" map layer: India's coal, gas & oil, hydro, nuclear, solar,
// wind and bioenergy plants as fixed markers, from public/data/powerplants.json
// (made by `npm run powerplants` from seven Global Energy Monitor trackers, CC BY 4.0;
// some solar rows from TransitionZero, CC BY-NC 4.0). Each fuel has its own
// marker shape; the marker's size follows the plant's capacity (MW).
// These are FIXED PLACES with listed capacity, not live output.
// The file is fetched only when the visitor first switches the layer on.
// liveMap.ts calls place() after every other marker and name (so plants give way
// to them; at all-India view only the biggest plants show), and tip()/card() for
// hover and tap.

export type PlantFuel = 'coal' | 'gas' | 'hydro' | 'nuclear' | 'solar' | 'wind' | 'bio';
export type PlantStatus = 'operating' | 'construction' | 'proposed';

export interface PowerPlant {
  fuel: PlantFuel;
  /** Name exactly as GEM gives it. */
  name: string;
  /** operating if any unit works, else construction if any is being built, else proposed. */
  status: PlantStatus;
  /** Capacity of all shown units, MW. */
  mw: number;
  mwOperating?: number;
  mwConstruction?: number;
  mwProposed?: number;
  /** Units (or phases) GEM lists at this plant. */
  units: number;
  /** First year a working unit started. */
  started?: number;
  /** First planned year of a unit not yet working. */
  planned?: number;
  owner?: string;
  operator?: string;
  tech?: string;
  /** Coal type, or the gas tracker's fuel (e.g. "fossil gas: natural gas"). */
  fuelText?: string;
  /** Solar: MWac or MWp. */
  rating?: string;
  river?: string;
  /** Hydro plants shared with another country. */
  shared?: string;
  lat: number;
  lon: number;
  /** GEM marks the location as approximate. */
  approx?: boolean;
  place?: string;
  st?: string;
  /** Solar: some rows come from TransitionZero (CC BY-NC 4.0). */
  tz?: boolean;
  /** GEM.wiki page name (after https://www.gem.wiki/). */
  wiki?: string;
  /** Climate TRACE estimate: tonnes CO2e emitted in sources.co2.year (to the nearest 1,000 t). Only where a match was sure. */
  co2?: number;
  /** Climate TRACE, per year in sources.co2.years: tonnes CO2e, and estimated output as % of capacity (null: no full year). */
  co2Years?: (number | null)[];
  loadYears?: (number | null)[];
  /** Units or phases (plants with more than one): [name as GEM gives it, MW, 'o' | 'c' | 'p' status, start or planned year]. */
  unitList?: [string, number, 'o' | 'c' | 'p', number | null][];
}

type Source = { name: string; dataset: string; release: string; citation: string; url: string; licence: string; licenceUrl: string };
/** Climate TRACE (CC BY 4.0): the year its CO2 figures are for, and what we changed. */
type Co2Source = Source & { year: number; years?: number[]; changes: string };
export interface PowerPlantsData {
  sources: Record<PlantFuel | 'solarTz', Source> & { co2?: Co2Source };
  generatedAt: string;
  minMw: number;
  plants: PowerPlant[];
  /** State page panel: per state code (IN = all India), per fuel: [MW working, MW being built, MW planned, working plants], every size the trackers list. */
  states?: Record<string, Partial<Record<PlantFuel, [number, number, number, number]>>>;
  /** Working solar MW from TransitionZero rows (CC BY-NC 4.0), per state code. */
  statesTz?: Record<string, number>;
  /** Climate TRACE estimate per state code (IN = all India): tonnes CO2e in sources.co2.year, every fossil and biomass plant it lists. */
  statesCo2?: Record<string, number>;
}

let plantsPromise: Promise<PowerPlantsData> | null = null;
/** powerplants.json, fetched once for the map layer and the state page panel. */
export function loadPowerPlants(): Promise<PowerPlantsData> {
  if (!plantsPromise) {
    plantsPromise = fetch('./data/powerplants.json').then((r) => {
      if (!r.ok) throw new Error(`powerplants.json: ${r.status}`);
      return r.json() as Promise<PowerPlantsData>;
    });
    plantsPromise.catch(() => (plantsPromise = null));
  }
  return plantsPromise;
}

type Box = [number, number, number, number];
/** The map's box grid (liveMap.ts BoxGrid): markers and names never overlap what is in it. */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}
type Side = 'r' | 'l' | 't' | 'b';

const FUELS: PlantFuel[] = ['coal', 'gas', 'hydro', 'nuclear', 'solar', 'wind', 'bio'];
const STATUSES: PlantStatus[] = ['operating', 'construction', 'proposed'];
const FUEL_KEY: Record<PlantFuel, StringKey> = {
  coal: 'ppFuelCoal', gas: 'ppFuelGas', hydro: 'ppFuelHydro', nuclear: 'ppFuelNuclear', solar: 'ppFuelSolar', wind: 'ppFuelWind', bio: 'ppFuelBio',
};
const KIND_KEY: Record<PlantFuel, StringKey> = {
  coal: 'ppKindCoal', gas: 'ppKindGas', hydro: 'ppKindHydro', nuclear: 'ppKindNuclear', solar: 'ppKindSolar', wind: 'ppKindWind', bio: 'ppKindBio',
};
const STATUS_KEY: Record<PlantStatus, StringKey> = { operating: 'ppStOperating', construction: 'ppStConstruction', proposed: 'ppStProposed' };

/** Which fuels and statuses are shown (switches in the key). Kept while the visitor moves between pages. */
export const ppShowFuel: Record<PlantFuel, boolean> = { coal: true, gas: true, hydro: true, nuclear: true, solar: true, wind: true, bio: true };
export const ppShow: Record<PlantStatus, boolean> = { operating: true, construction: true, proposed: true };

/**
 * Smallest plant shown at each zoom. At all-India view only plants of 1,000 MW or more,
 * so the map stays readable on a phone; smaller ones appear as you zoom in.
 */
const MIN_MW_AT: [number, number][] = [[4.8, 0], [3.4, 100], [2.4, 200], [1.6, 500], [0, 1000]];
const minMwAt = (k: number) => MIN_MW_AT.find(([z]) => k >= z)![1];
/** Plant names: big plants (1,000 MW+) from NAME_AT_BIG, the rest from NAME_AT. */
const NAME_AT_BIG = 2.4;
const NAME_AT = 4;
const NAME_PX = 10;
/** Planned plants wait for this zoom: big dotted outlines at all-India view would look like working plants. */
const PROPOSED_AT = 2.4;

/** Marker radius in screen pixels, from capacity: 50 MW ≈ 3.8 px, 1,000 MW ≈ 6.8 px, 4,000 MW+ = 10 px. */
export const plantR = (mw: number) => Math.min(10, 3 + 1.2 * Math.sqrt(mw / 100));

/** "Vindhyachal power station" → "Vindhyachal" (the marker shape already says what it is). */
const shortName = (n: string) =>
  n.replace(/\s+(super\s+)?(thermal\s+)?(power\s+)?(station|plant|project)$/i, '')
    .replace(/\s+(combined\s+cycle|gas|nuclear|hydroelectric|thermal|ultra\s+mega)(\s+power)?$/i, '')
    .replace(/\s+(solar|wind|hybrid wind)\s+(farm|park|project)$/i, '')
    .trim() || n;

/** The marker shape for each fuel, drawn for radius r (centre 0,0). */
function shape(fuel: PlantFuel, r: number): string {
  const f = (n: number) => n.toFixed(1);
  const poly = (pts: [number, number][]) => `<path class="pp__s" d="M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z"/>`;
  const ring = (n: number, turn: number, rr = r) =>
    poly(Array.from({ length: n }, (_, i) => {
      const a = turn + (i * 2 * Math.PI) / n;
      return [rr * Math.cos(a), rr * Math.sin(a)] as [number, number];
    }));
  switch (fuel) {
    case 'coal': { const s = r * 0.86; return poly([[-s, -s], [s, -s], [s, s], [-s, s]]); } // square
    case 'gas': return `<circle class="pp__s" r="${f(r)}"/>`; // circle
    case 'hydro': // water drop
      return `<path class="pp__s" d="M0 ${f(-r * 1.1)}C${f(r * 0.55)} ${f(-r * 0.35)} ${f(r * 0.9)} ${f(r * 0.05)} ${f(r * 0.9)} ${f(r * 0.32)}A${f(r * 0.9)} ${f(r * 0.9)} 0 0 1 ${f(-r * 0.9)} ${f(r * 0.32)}C${f(-r * 0.9)} ${f(r * 0.05)} ${f(-r * 0.55)} ${f(-r * 0.35)} 0 ${f(-r * 1.1)}Z"/>`;
    case 'nuclear': return ring(6, Math.PI / 6, r * 1.02) + `<circle class="pp__core" r="${f(Math.max(1.2, r * 0.3))}"/>`; // hexagon with a core
    case 'solar': return ring(4, -Math.PI / 2, r * 1.15); // diamond
    case 'wind': return ring(3, -Math.PI / 2, r * 1.2); // triangle
    case 'bio': return ring(5, -Math.PI / 2, r * 1.05); // pentagon
  }
}

const link = (url: string, text: string, attrs = '') =>
  `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${attrs}>${esc(text)} ↗</a>`;
const licence = (s: Source) =>
  `<a href="${esc(safeUrl(s.licenceUrl))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(s.licence)}</a>`;

const mwText = (n: number, lang: Lang) => `${Math.round(n).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')} ${t('ppMW', lang)}`;

/** Tonnes as "33.4 million tonnes" or "740,000 tonnes". */
function tonnesText(tn: number, lang: Lang): string {
  const loc = lang === 'hi' ? 'hi-IN' : 'en-IN';
  if (tn >= 1e6) return t('ppMt', lang).replace('{n}', (tn / 1e6).toLocaleString(loc, { maximumFractionDigits: tn >= 1e7 ? 0 : 1 }));
  return t('ppTonnes', lang).replace('{n}', (Math.round(tn / 1000) * 1000).toLocaleString(loc));
}

/** Owner names in a plant's owner text: "NTPC Ltd [50%]; X Ltd [50%]" -> ["NTPC Ltd", "X Ltd"]. */
const ownersOf = (p: PowerPlant) =>
  (p.owner ?? '').split(/;\s*/).map((o) => o.replace(/\s*\[[^\]]*\]\s*/g, '').replace(/\s*\(\+\d+\)$/, '').trim()).filter((o) => o && !/^(unknown|n\/a)$/i.test(o));

/** A state page asked the map to open a plant (set by the panel's links, read once the layer has loaded). */
const OPEN_KEY = 'pp-open';
const plantKey = (p: PowerPlant) => `${p.name}|${p.lat}|${p.lon}`;

/** The official national figures (CEA, Ministry of Power). Linked only: CEA asks for permission before its numbers are reused. */
const CEA_URL = 'https://cea.nic.in/reports/dashboardView?headingId=107&subHeadingId=1003&subSubHeadingId=10014&title=Installed%20Capacity&lang=en';

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(s: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return s.length * 6;
  measureCtx.font = `600 ${NAME_PX}px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif`;
  return Math.ceil(measureCtx.measureText(s).width);
}

/** Key, note and source under the map (shown while the layer is on). Every line in the key is a switch. */
export function powerPlantsShell(lang: Lang): string {
  const fuel = (fu: PlantFuel) =>
    `<li><button type="button" class="pp-sw" data-ppf="${fu}" aria-pressed="${ppShowFuel[fu]}" title="${esc(t('ppSwitchHint', lang))}">
      <svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="pp pp--operating pp--${fu}">${shape(fu, 5.5)}</g></svg>${esc(t(FUEL_KEY[fu], lang))}</button></li>`;
  const status = (s: PlantStatus) =>
    `<li><button type="button" class="pp-sw" data-pps="${s}" aria-pressed="${ppShow[s]}" title="${esc(t('ppSwitchHint', lang))}">
      <svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="pp pp--${s} pp--gas">${shape('gas', 5.5)}</g></svg>${esc(t(STATUS_KEY[s], lang))}</button></li>`;
  const size = [100, 1000, 4000]
    .map((mw) => `<svg viewBox="-13 -13 26 26" aria-hidden="true"><g class="pp pp--operating pp--gas">${shape('gas', plantR(mw))}</g></svg>`)
    .join('');
  return `
      <div class="livemap__pp" hidden>
        <span class="livemap__pphead">${esc(t('ppLayer', lang))}:</span>
        <form class="pp-find" role="search">
          <label class="visually-hidden" for="pp-find-in">${esc(t('ppFind', lang))}</label>
          <input id="pp-find-in" type="search" list="pp-find-list" autocomplete="off" placeholder="${esc(t('ppFind', lang))}" enterkeyhint="search">
          <datalist id="pp-find-list"></datalist>
          <button type="submit">${esc(t('ppFindGo', lang))}</button>
          <span class="pp-find__msg" role="status"></span>
          <button type="button" class="pp-find__clear" hidden>${esc(t('ppOwnerClear', lang))}</button>
        </form>
        <ul>${FUELS.map(fuel).join('')}</ul>
        <ul>${STATUSES.map(status).join('')}
          <li class="pp-size">${size}<span>${esc(t('ppSizeKey', lang))}</span></li>
        </ul>
        <p class="livemap__ppnote">${esc(t('ppNote', lang))}</p>
        <p class="livemap__ppsrc"></p>
      </div>`;
}

/** GEM's credit for one fuel (linked), plus TransitionZero for solar plants that use its rows. */
function credit(d: PowerPlantsData, p: PowerPlant): string {
  const s = d.sources[p.fuel];
  const tz = p.tz ? d.sources.solarTz : null;
  return `${link(s.url, `${s.name}, ${s.dataset} (${s.release})`, ' lang="en"')} ${licence(s)}${
    tz ? ` · ${link(tz.url, `${tz.name}, ${tz.dataset} (${tz.release})`, ' lang="en"')} ${licence(tz)}` : ''}`;
}

/** Climate TRACE's credit: linked, with the version, licence and what we changed (CC BY asks for that). */
function co2Credit(s: Co2Source): string {
  return `CO₂: ${link(s.url, `${s.name}, ${s.release}`, ' lang="en"')} ${licence(s)} <span lang="en">(${esc(s.changes)})</span>`;
}

/** Under the map: every tracker used, linked, and the licences. */
function sourceLine(d: PowerPlantsData, shown: number, lang: Lang, more = false): string {
  const gem = FUELS.map((f) => link(d.sources[f].url, `${t(FUEL_KEY[f], lang)} (${d.sources[f].release})`)).join(', ');
  // TransitionZero (CC BY-NC) only when a shown solar plant uses its rows (today none do: all are under 20 MW).
  const tz = d.plants.some((p) => p.tz) ? d.sources.solarTz : null;
  const total = d.plants.length.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN');
  return `${esc(t('ppLayer', lang))}: <span lang="en">Global Energy Monitor</span> ${esc(t('ppTrackers', lang))}: ${gem} ${licence(d.sources.coal)}
    ${tz ? `· ${esc(t('ppSomeSolar', lang))}: ${link(tz.url, `${tz.name}, ${tz.dataset}`, ' lang="en"')} ${licence(tz)}` : ''}
    ${d.sources.co2 ? `· ${co2Credit(d.sources.co2)}` : ''}
    · ${esc(t('ppCount', lang).replace('{n}', String(shown)).replace('{total}', total))}${more ? ` (${esc(t('ppZoomMore', lang))})` : ''}`.replace(/\s+/g, ' ');
}

export function createPowerPlantsLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  lang: Lang;
  /** Called when the layer is drawn or a switch flips, so the map places it again. */
  redraw: () => void;
  /** Centre the map on a point (map units) at zoom k. */
  focus: (x: number, y: number, k: number) => void;
  /** Show a card in the map's pop-up and mark the element active. */
  openPop: (html: string, el: Element | null) => void;
}) {
  const { section, svgEl, project, lang } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-powerplants')!;
  let data: PowerPlantsData | null = null;
  let requested = false;
  type Mark = { p: PowerPlant; x: number; y: number; r: number; el: SVGGElement; name: SVGTextElement; label: string; w: number; side?: Side; shown: boolean; sx: number; sy: number };
  let marks: Mark[] = [];
  let lastShown = -1;
  let lastMore = false;

  section.querySelector('.livemap__pp')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.pp-sw');
    if (!b) return;
    if (b.dataset.ppf) {
      const f = b.dataset.ppf as PlantFuel;
      ppShowFuel[f] = !ppShowFuel[f];
      b.setAttribute('aria-pressed', String(ppShowFuel[f]));
    } else {
      const s = b.dataset.pps as PlantStatus;
      ppShow[s] = !ppShow[s];
      b.setAttribute('aria-pressed', String(ppShow[s]));
    }
    o.redraw();
  });

  // ---- "Find a plant": pick a name, the map zooms to it and opens its card
  const findForm = section.querySelector<HTMLFormElement>('.pp-find');
  const findIn = section.querySelector<HTMLInputElement>('#pp-find-in');
  const findMsg = section.querySelector<HTMLElement>('.pp-find__msg');
  let findKeys: { key: string; i: number }[] = [];
  let ownerKeys: { key: string; owner: string; list: number[] }[] = [];
  /** Plants marked by an owner search (indexes into data.plants); shown first and at every zoom. */
  let marked = new Set<number>();
  const clearBtn = section.querySelector<HTMLButtonElement>('.pp-find__clear');
  /** Search list: plant names; a name used twice gets its state added so each option is one plant. */
  function fillFind(d: PowerPlantsData) {
    const count = new Map<string, number>();
    for (const p of d.plants) count.set(p.name, (count.get(p.name) ?? 0) + 1);
    findKeys = d.plants.map((p, i) => {
      const st = p.st ? getState(p.st) : undefined;
      const key = (count.get(p.name) ?? 0) > 1 ? `${p.name} (${[st ? pick(st.name, lang) : '', t(FUEL_KEY[p.fuel], lang)].filter(Boolean).join(', ')})` : p.name;
      return { key, i };
    });
    // Owners with two plants or more: "Owner: NTPC Ltd (31 plants)".
    const byOwner = new Map<string, number[]>();
    d.plants.forEach((p, i) => { for (const o of new Set(ownersOf(p))) byOwner.set(o, [...(byOwner.get(o) ?? []), i]); });
    ownerKeys = [...byOwner].filter(([, l]) => l.length > 1)
      .map(([owner, l]) => ({ key: t('ppFindOwner', lang).replace('{o}', owner).replace('{n}', String(l.length)), owner, list: l }))
      .sort((a, b) => b.list.length - a.list.length);
    const list = section.querySelector('#pp-find-list');
    if (list) list.innerHTML = [...findKeys].sort((a, b) => a.key.localeCompare(b.key)).map((k) => `<option value="${esc(k.key)}"></option>`).join('')
      + ownerKeys.map((k) => `<option value="${esc(k.key)}"></option>`).join('');
  }
  function findPlant(q: string): number | null {
    const n = q.trim().toLowerCase();
    if (!n) return null;
    const exact = findKeys.find((k) => k.key.toLowerCase() === n);
    if (exact) return exact.i;
    // Otherwise the biggest plant whose name contains every word typed (plants are sorted biggest first).
    const words = n.split(/\s+/);
    const hit = findKeys.find((k) => words.every((w) => k.key.toLowerCase().includes(w)));
    return hit ? hit.i : null;
  }
  const FIND_ZOOM = 6; // close enough that every plant size shows
  function goTo(i: number) {
    if (!data) return;
    const p = data.plants[i];
    // Make sure its fuel and status are switched on, or the marker would stay hidden.
    if (!ppShowFuel[p.fuel]) { ppShowFuel[p.fuel] = true; section.querySelector(`.pp-sw[data-ppf="${p.fuel}"]`)?.setAttribute('aria-pressed', 'true'); }
    if (!ppShow[p.status]) { ppShow[p.status] = true; section.querySelector(`.pp-sw[data-pps="${p.status}"]`)?.setAttribute('aria-pressed', 'true'); }
    const [x, y] = project(p.lon, p.lat);
    o.focus(x, y, FIND_ZOOM);
    o.redraw();
    o.openPop(plantCard(p, data), group.querySelector(`.pp[data-pp="${i}"]`));
  }
  /** Owner search: mark all its plants and fit the map around them. */
  function markOwner(k: { owner: string; list: number[] }) {
    if (!data) return;
    marked = new Set(k.list);
    for (const i of k.list) {
      const p = data.plants[i];
      if (!ppShowFuel[p.fuel]) { ppShowFuel[p.fuel] = true; section.querySelector(`.pp-sw[data-ppf="${p.fuel}"]`)?.setAttribute('aria-pressed', 'true'); }
      if (!ppShow[p.status]) { ppShow[p.status] = true; section.querySelector(`.pp-sw[data-pps="${p.status}"]`)?.setAttribute('aria-pressed', 'true'); }
    }
    group.querySelectorAll('.pp--marked').forEach((el) => el.classList.remove('pp--marked'));
    for (const i of k.list) group.querySelector(`.pp[data-pp="${i}"]`)?.classList.add('pp--marked');
    const pts = k.list.map((i) => project(data!.plants[i].lon, data!.plants[i].lat));
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    const vb = svgEl.viewBox.baseVal;
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    const kz = Math.max(1, Math.min(6, 0.7 * Math.min(vb.width / Math.max(w, 1), vb.height / Math.max(h, 1))));
    o.focus((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2, kz);
    if (findMsg) findMsg.textContent = t('ppOwnerShown', lang).replace('{n}', String(k.list.length)).replace('{o}', k.owner);
    if (clearBtn) clearBtn.hidden = false;
    o.redraw();
  }
  function clearMarks() {
    marked = new Set();
    group.querySelectorAll('.pp--marked').forEach((el) => el.classList.remove('pp--marked'));
    if (clearBtn) clearBtn.hidden = true;
    if (findMsg) findMsg.textContent = '';
    o.redraw();
  }
  clearBtn?.addEventListener('click', () => { clearMarks(); if (findIn) findIn.value = ''; });
  const ownerOf = (q: string) => {
    const n = q.trim().toLowerCase();
    return n ? ownerKeys.find((k) => k.key.toLowerCase() === n || k.owner.toLowerCase() === n) : undefined;
  };
  findForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!findIn || !findMsg) return;
    const ow = ownerOf(findIn.value);
    if (ow) { markOwner(ow); return; }
    const i = findPlant(findIn.value);
    if (marked.size) clearMarks();
    findMsg.textContent = i == null ? t('ppFindNone', lang) : '';
    if (i != null) goTo(i);
  });
  // Picking a name from the list fills the box exactly: go there at once.
  findIn?.addEventListener('input', () => {
    if (findMsg) findMsg.textContent = '';
    const v = findIn.value.trim().toLowerCase();
    const ow = v ? ownerKeys.find((x) => x.key.toLowerCase() === v) : undefined;
    if (ow) { markOwner(ow); return; }
    const k = v && findKeys.find((x) => x.key.toLowerCase() === v);
    if (k) { if (marked.size) clearMarks(); goTo(k.i); }
  });

  function draw(d: PowerPlantsData) {
    // Biggest first in the data; drawn smallest first so big plants sit on top.
    const html = d.plants
      .map((p, i) => {
        const r = plantR(p.mw);
        const label = `${p.name} (${t(FUEL_KEY[p.fuel], lang)}, ${mwText(p.mw, lang)}, ${t(STATUS_KEY[p.status], lang)})`;
        return `<g class="pp pp--${p.fuel} pp--${p.status}" data-pp="${i}" display="none" tabindex="0" role="button" aria-label="${esc(label)}">${shape(p.fuel, r)}<text class="pp__name" display="none" dy="0.35em">${esc(shortName(p.name))}</text></g>`;
      })
      .reverse()
      .join('');
    group.innerHTML = html;
    const els = new Map<number, SVGGElement>();
    group.querySelectorAll<SVGGElement>('.pp').forEach((el) => els.set(Number(el.dataset.pp), el));
    marks = d.plants.map((p, i) => {
      const [x, y] = project(p.lon, p.lat);
      const el = els.get(i)!;
      const label = shortName(p.name);
      return { p, x, y, r: plantR(p.mw), el, name: el.querySelector('text')!, label, w: textWidth(label), shown: false, sx: 0, sy: 0 };
    });
    lastShown = -1;
    o.redraw();
  }

  function ensure() {
    if (!layerOn.powerplants || requested) return;
    requested = true;
    loadPowerPlants()
      .then((d) => {
        if (!section.isConnected) return;
        data = d;
        fillFind(d);
        draw(d);
        const want = sessionStorage.getItem(OPEN_KEY);
        if (want) {
          sessionStorage.removeItem(OPEN_KEY);
          const i = d.plants.findIndex((p) => plantKey(p) === want);
          if (i >= 0) requestAnimationFrame(() => goTo(i));
        }
      })
      .catch((err) => {
        console.error(err);
        requested = false;
        section.querySelector('.livemap__ppsrc')!.textContent = t('ppLoadError', lang);
      });
  }

  function sync() {
    section.querySelector<HTMLElement>('.livemap__pp')!.hidden = !layerOn.powerplants;
    ensure();
  }

  /**
   * After all other markers and names: plants only go where nothing else is, biggest first.
   * They reserve their room in dotBoxes, so the fire circles placed after them keep clear too.
   */
  function place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; k: number; taken: Boxes; dotBoxes: Boxes; own: Boxes }) {
    const on = !!layerOn.powerplants;
    const minMw = minMwAt(p.k);
    let shown = 0;
    const order = marked.size ? [...marks.filter((_, i) => marked.has(i)), ...marks.filter((_, i) => !marked.has(i))] : marks;
    for (const m of order) {
      const isMarked = marked.size > 0 && marked.has(marks.indexOf(m));
      // While an owner is picked, only its plants show (at every zoom), so they are not crowded out.
      let show = on && ppShowFuel[m.p.fuel] && ppShow[m.p.status] && (marked.size ? isMarked : m.p.mw >= minMw && (m.p.status !== 'proposed' || p.k >= PROPOSED_AT));
      if (show) {
        const [sx, sy] = p.toScreen(m.x, m.y);
        m.sx = sx;
        m.sy = sy;
        const r = m.r;
        const inner = r * 0.6; // plants may touch each other a little
        show = sx > -r && sx < p.viewW + r && sy > -r && sy < p.viewH + r &&
          !p.taken.hits(sx - r, sy - r, sx + r, sy + r) && !p.dotBoxes.hits(sx - r, sy - r, sx + r, sy + r) &&
          !p.own.hits(sx - inner, sy - inner, sx + inner, sy + inner);
        if (show) {
          p.own.add(sx - r, sy - r, sx + r, sy + r);
          p.dotBoxes.add(sx - r, sy - r, sx + r, sy + r);
          shown++;
        }
      }
      m.shown = show;
      if (show) {
        m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale}`);
        m.el.removeAttribute('display');
      } else {
        m.el.setAttribute('display', 'none');
        m.name.setAttribute('display', 'none');
      }
    }

    // Names last, biggest plants first, only where no other name, marker or plant is.
    const h = NAME_PX + 4;
    for (const m of marks) {
      if (!m.shown) continue;
      const { sx, sy } = m;
      const R = m.r + 1;
      const nameBox = (sd: Side): Box => {
        switch (sd) {
          case 'r': return [sx + R, sy - h / 2, sx + R + 3 + m.w, sy + h / 2];
          case 'l': return [sx - R - 3 - m.w, sy - h / 2, sx - R, sy + h / 2];
          case 't': return [sx - m.w / 2 - 2, sy - R - h, sx + m.w / 2 + 2, sy - R];
          case 'b': return [sx - m.w / 2 - 2, sy + R, sx + m.w / 2 + 2, sy + R + h];
        }
      };
      let side: Side | undefined;
      if (p.k >= (m.p.mw >= 1000 ? NAME_AT_BIG : NAME_AT) && m.p.status !== 'proposed') {
        side = (['r', 'l', 'b', 't'] as Side[]).find((sd) => {
          const b = nameBox(sd);
          return b[0] >= 0 && b[2] <= p.viewW && !p.taken.hits(...b) && !p.dotBoxes.hits(...b);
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

    const more = p.k < MIN_MW_AT[0][0];
    if (data && (shown !== lastShown || more !== lastMore)) {
      lastShown = shown;
      lastMore = more;
      section.querySelector('.livemap__ppsrc')!.innerHTML = sourceLine(data, shown, lang, more);
    }
  }

  const plantOf = (target: Element): PowerPlant | null => {
    const el = target.closest('.pp[data-pp]');
    return el && data && layerOn.powerplants ? (data.plants[Number(el.getAttribute('data-pp'))] ?? null) : null;
  };

  const placeLine = (p: PowerPlant) => {
    const st = p.st ? getState(p.st) : undefined;
    // GEM's place text is in English; on the Hindi page the state name is ours.
    if (lang === 'hi' && st) return [p.place?.split(', ').slice(0, -1).join(', '), pick(st.name, lang)].filter(Boolean).join(', ');
    return p.place ?? (st ? pick(st.name, lang) : '');
  };

  function tip(target: Element): string {
    const p = plantOf(target);
    if (!p) return '';
    return `<strong>${esc(p.name)}</strong><span>${esc([t(KIND_KEY[p.fuel], lang), mwText(p.mw, lang), t(STATUS_KEY[p.status], lang)].join(' · '))}</span>`;
  }

  const row = (key: StringKey, value: string | number | undefined, attrs = '') =>
    value == null || value === '' ? '' : `<li><span>${esc(t(key, lang))}</span><b${attrs}>${esc(String(value))}</b></li>`;

  /** Five small bars: CO2 per year, with the year and how hard the plant ran under each. */
  function trendHtml(p: PowerPlant, d: PowerPlantsData): string {
    const years = d.sources.co2?.years;
    const co2 = p.co2Years, load = p.loadYears;
    if (!years || !co2 || co2.filter((v) => v != null).length < 2) return '';
    const max = Math.max(...co2.map((v) => v ?? 0), 1);
    const label = years.map((y, i) => (co2[i] == null ? '' : t('ppTrendCol', lang).replace('{y}', String(y)).replace('{t}', tonnesText(co2[i]!, lang)).replace('{p}', String(load?.[i] ?? '–'))));
    const cols = years.map((y, i) => {
      const v = co2[i];
      return `<li class="pp-trend__col" title="${esc(label[i] || String(y))}">
        <span class="pp-trend__bar"><i style="height:${v == null ? 0 : Math.max(3, (v / max) * 100).toFixed(0)}%"></i></span>
        <b>${load?.[i] != null ? `${load[i]}%` : '–'}</b><small>${y}</small></li>`;
    }).join('');
    return `<div class="pp-trend"><p class="pp-trend__head">${esc(t('ppTrendHead', lang))}</p>
      <ol class="pp-trend__cols" aria-label="${esc(label.filter(Boolean).join('; '))}">${cols}</ol>
      <p class="pp-trend__key">${esc(t('ppTrendKey', lang))}</p></div>`;
  }

  /** The units or phases GEM lists, in a fold-out table. */
  function unitsHtml(p: PowerPlant): string {
    const u = p.unitList;
    if (!u || u.length < 2) return '';
    const st = { o: t('ppStOperating', lang), c: t('ppStConstruction', lang), p: t('ppStProposed', lang) };
    const name = (n: string) => (/^\d+$/.test(n) ? `${t('ppUnitWord', lang)} ${n}` : n || '–');
    const rows = u.map(([n, mw, s, y]) => `<tr><td lang="en">${esc(name(n))}</td><td>${esc(mwText(mw, lang))}</td><td>${esc(st[s])}</td><td>${y ?? '–'}</td></tr>`).join('');
    return `<details class="pp-units"><summary>${esc(t('ppUnitsHead', lang).replace('{n}', String(u.length)))}</summary>
      <table><thead><tr><th>${esc(t('ppUnitName', lang))}</th><th>${esc(t('ppMW', lang))}</th><th>${esc(t('ppUnitStatus', lang))}</th><th>${esc(t('ppUnitYear', lang))}</th></tr></thead><tbody>${rows}</tbody></table></details>`;
  }

  function plantCard(p: PowerPlant, d: PowerPlantsData): string {
    const load = p.loadYears?.[p.loadYears.length - 1] ?? null;
    const mw = (n: number | undefined) => (n ? mwText(n, lang) + (p.rating ? ` (${p.rating})` : '') : undefined);
    return `
      <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <div class="pop__chips">
        <span class="pp-chip"><svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="pp pp--operating pp--${p.fuel}">${shape(p.fuel, 5.5)}</g></svg>${esc(t(KIND_KEY[p.fuel], lang))}</span>
        <span>${esc(t('ppNotLive', lang))}</span>
      </div>
      <h3>${esc(p.name)}</h3>
      <p class="pop__place"><span class="pp-st pp-st--${p.status}">${esc(t(STATUS_KEY[p.status], lang))}</span>${placeLine(p) ? ` · ${esc(placeLine(p))}` : ''}</p>
      <ul class="pop__og">
        ${row('ppCapOperating', mw(p.mwOperating))}
        ${row('ppCapConstruction', mw(p.mwConstruction))}
        ${row('ppCapProposed', mw(p.mwProposed))}
        ${row('ppUnits', p.units > 1 ? p.units : undefined)}
        ${row('ppOwner', p.owner, ' lang="en"')}
        ${row('ppOperator', p.operator, ' lang="en"')}
        ${row('ppStarted', p.started)}
        ${row('ppPlanned', p.planned)}
        ${row('ppTech', p.tech, ' lang="en"')}
        ${row('ppFuelText', p.fuelText, ' lang="en"')}
        ${row('ppRiver', p.river, ' lang="en"')}
        ${row('ppShared', p.shared, ' lang="en"')}
        ${p.co2 && d.sources.co2 ? row('ppCo2', `${t('ppAbout', lang)} ${tonnesText(p.co2, lang)}`).replace('{y}', String(d.sources.co2.year)) : ''}
        ${load != null && d.sources.co2 ? row('ppLoad', t('ppLoadVal', lang).replace('{p}', String(load))).replace('{y}', String(d.sources.co2.year)) : ''}
      </ul>
      ${trendHtml(p, d)}
      ${unitsHtml(p)}
      <p class="og-acc${p.approx ? ' og-acc--approx' : ''}">${esc(t(p.approx ? 'ppApprox' : 'ppExact', lang))}</p>
      ${p.wiki ? `<p>${link(`https://www.gem.wiki/${p.wiki}`, t('ppMore', lang), ' class="og-wiki"')}</p>` : ''}
      <p class="pop__note">${esc(t('ppCardNote', lang))}${p.co2 && d.sources.co2 ? ` ${esc(t('ppCo2Note', lang))}` : ''}${p.loadYears && d.sources.co2 ? ` ${esc(t('ppLoadNote', lang))}` : ''}</p>
      <p class="pp-asof">${esc(t('ppAsOf', lang).replace('{date}', d.sources[p.fuel].release).replace('{dataset}', d.sources[p.fuel].dataset))}</p>
      <div class="pop__meta">${credit(d, p)}${p.co2 && d.sources.co2 ? ` · ${co2Credit(d.sources.co2)}` : ''}</div>`;
  }

  /** Tap on a plant: the card, and the element to mark active. */
  function card(target: Element): { html: string; el: Element | null } | null {
    const p = plantOf(target);
    if (!p || !data) return null;
    return { html: plantCard(p, data), el: target.closest('.pp') };
  }

  return { sync, place, tip, card };
}

// ---------- State page panel: the state's power mix (filled into [data-sd-pp]) ----------

const NON_FOSSIL: PlantFuel[] = ['hydro', 'nuclear', 'solar', 'wind', 'bio'];

/** The power mix panel for one state, or '' when the trackers list no plant there. */
export function powerStatePanelHtml(d: PowerPlantsData, code: string, lang: Lang): string {
  const mine = d.states?.[code];
  const india = d.states?.IN;
  if (!mine || !india) return '';
  const loc = lang === 'hi' ? 'hi-IN' : 'en-IN';
  const n = (v: number) => Math.round(v).toLocaleString(loc);
  const pct = (v: number) => (v > 0 && v < 0.1 ? '<0.1%' : `${v < 10 && v > 0 ? v.toFixed(1) : Math.round(v)}%`);
  const rows = FUELS.map((f) => ({ f, r: mine[f] ?? [0, 0, 0, 0] }))
    .filter(({ r }) => r[0] + r[1] + r[2] > 0)
    .sort((a, b) => b.r[0] - a.r[0] || b.r[1] + b.r[2] - (a.r[1] + a.r[2]));
  const working = rows.reduce((s, { r }) => s + r[0], 0);
  const indiaWorking = FUELS.reduce((s, f) => s + (india[f]?.[0] ?? 0), 0);
  const nonFossil = rows.filter(({ f }) => NON_FOSSIL.includes(f)).reduce((s, { r }) => s + r[0], 0);
  const max = Math.max(1, ...rows.map(({ r }) => r[0]));
  const row = ({ f, r }: { f: PlantFuel; r: [number, number, number, number] }) => {
    const extra = [
      r[3] ? t(r[3] === 1 ? 'ppSdPlant' : 'ppSdPlants', lang).replace('{n}', n(r[3])) : '',
      r[1] ? `${mwText(r[1], lang)} ${t('ppSdBuilding', lang)}` : '',
      r[2] ? `${mwText(r[2], lang)} ${t('ppSdPlanned', lang)}` : '',
    ].filter(Boolean).join(' · ');
    return `<li class="ppsd__row">
        <svg class="ppsd__ico pp" viewBox="-7 -7 14 14" aria-hidden="true">${shape(f, 5)}</svg>
        <span class="ppsd__fuel">${esc(t(FUEL_KEY[f], lang))}</span>
        <b class="ppsd__mw">${r[0] ? esc(mwText(r[0], lang)) : '–'}</b>
        <span class="ppsd__bar" title="${esc(`${t(FUEL_KEY[f], lang)}: ${mwText(r[0], lang)} ${t('ppSdWorkingWord', lang)}`)}"><i style="width:${((r[0] / max) * 100).toFixed(1)}%"></i></span>
        ${extra ? `<small class="ppsd__extra">${esc(extra)}</small>` : ''}
      </li>`;
  };
  const gem = FUELS.map((f) => link(d.sources[f].url, `${t(FUEL_KEY[f], lang)} (${d.sources[f].release})`)).join(', ');
  const tzMw = d.statesTz?.[code] ?? 0;
  const co2 = d.statesCo2?.[code];
  const co2In = d.statesCo2?.IN;
  // Largest working plants and biggest emitters in the state (plants on the map); each opens on the home map.
  const inState = d.plants.filter((p) => p.st === code);
  const openLink = (p: PowerPlant, value: string) =>
    `<li><a href="#/" data-pp-open="${esc(plantKey(p))}"><svg class="ppsd__ico pp" viewBox="-7 -7 14 14" aria-hidden="true">${shape(p.fuel, 5)}</svg><span>${esc(p.name)}</span><b>${esc(value)}</b></a></li>`;
  const topMw = inState.filter((p) => p.mwOperating).sort((a, b) => b.mwOperating! - a.mwOperating!).slice(0, 5);
  const topCo2 = inState.filter((p) => p.co2).sort((a, b) => b.co2! - a.co2!).slice(0, 5);
  const topLists = (topMw.length > 1 ? `<h3 class="ppsd__h">${esc(t('ppSdTopMw', lang))}</h3><ol class="ppsd__top">${topMw.map((p) => openLink(p, mwText(p.mwOperating!, lang))).join('')}</ol>` : '')
    + (topCo2.length > 1 && d.sources.co2 ? `<h3 class="ppsd__h">${esc(t('ppSdTopCo2', lang).replace('{y}', String(d.sources.co2.year)))}</h3><ol class="ppsd__top">${topCo2.map((p) => openLink(p, tonnesText(p.co2!, lang))).join('')}</ol>` : '')
    + (topMw.length > 1 ? `<p class="sdash__note">${esc(t('ppSdTopNote', lang))}</p>` : '');
  const co2Line = co2 && co2In && d.sources.co2
    ? `<p class="ppsd__co2"><b>${esc(t('ppAbout', lang))} ${esc(tonnesText(co2, lang))}</b> ${esc(t('ppSdCo2', lang).replace('{y}', String(d.sources.co2.year)).replace('{p}', pct((co2 / co2In) * 100)))}</p>`
    : '';
  const tz = tzMw ? d.sources.solarTz : null;
  return `
    <header class="panel__head"><h2 id="sd-pp">${esc(t('ppLayer', lang))}</h2>
      <span class="wpanel__count">${esc(mwText(working, lang))} ${esc(t('ppSdWorkingWord', lang))}</span></header>
    <div class="panel__body ppsd">
      ${working ? `<p class="ppsd__hero"><b>${pct((nonFossil / working) * 100)}</b> <span>${esc(t('ppSdNonFossil', lang))}</span></p>
      <p class="sdash__note">${esc(t('ppSdShare', lang).replace('{p}', pct((working / indiaWorking) * 100)))}</p>` : `<p class="sdash__note">${esc(t('ppSdNoneWorking', lang))}</p>`}
      <ul class="ppsd__rows">${rows.map(row).join('')}</ul>
      ${co2Line}
      ${topLists}
      <p class="sdash__note">${esc(t('ppSdNote', lang))}</p>
      <p class="sdash__note">${esc(t('ppSdOfficial', lang))} ${link(CEA_URL, t('ppSdOfficialLink', lang))}</p>
      <p class="sdash__src"><span lang="en">Global Energy Monitor</span> ${esc(t('ppTrackers', lang))}: ${gem} ${licence(d.sources.coal)}${
        tz ? ` · ${esc(t('ppSdTz', lang).replace('{mw}', mwText(tzMw, lang)))}: ${link(tz.url, `${tz.name}, ${tz.dataset} (${tz.release})`, ' lang="en"')} ${licence(tz)}` : ''}${co2Line ? ` · ${co2Credit(d.sources.co2!)}` : ''}</p>
    </div>`;
}

/** Fills the power mix panel on a state page (`[data-sd-pp]`). Safe to call after every render. */
export function fillPowerStateDash(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-pp]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadPowerPlants()
    .then((d) => {
      if (!panel.isConnected) return;
      const html = powerStatePanelHtml(d, code, lang);
      panel.innerHTML = html;
      panel.hidden = !html;
      // A plant in the top lists: remember it, switch the layer on, and let the home map open it.
      panel.onclick = (e) => {
        const a = (e.target as Element).closest<HTMLAnchorElement>('a[data-pp-open]');
        if (!a) return;
        sessionStorage.setItem(OPEN_KEY, a.dataset.ppOpen!);
        switchLayerOn('powerplants');
      };
    })
    .catch((err) => console.error(err));
}
