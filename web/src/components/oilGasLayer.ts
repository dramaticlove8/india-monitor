import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, safeUrl } from '../lib/html';
import { pick, t, type StringKey } from '../lib/i18n';
import { gasFuelName } from './gasRoutesLayer'; // oil & gas pipelines: fuel names

// The "Oil & gas" map layer: India's oil and gas fields as fixed markers,
// from public/data/oil-gas.json (made by `npm run oilgas` from Global Energy
// Monitor's Global Oil and Gas Extraction Tracker, CC BY 4.0).
// These are FIXED LOCATIONS (about the middle of each field), not live tracking.
// The file is fetched only when the visitor first switches the layer on.
// liveMap.ts places the markers and names (never over other labels) and opens
// the card; this file only builds the pieces.

export interface OilGasSite {
  id: string;
  /** Short name for the map, e.g. "Mumbai High". */
  name: string;
  /** Name exactly as GEM gives it. */
  fullName: string;
  /** field = one field; project = a group of fields GEM tracks together. */
  kind: 'field' | 'project';
  fuel?: string;
  status?: string;
  operator?: string;
  owners?: string;
  discovered?: number;
  started?: number;
  setting?: 'offshore' | 'onshore';
  lat: number;
  lon: number;
  accuracy?: string;
  basin?: string;
  /** State code: the state it is in, or (offshore) the nearest coastal state. */
  state?: string;
  /** Offshore only: km from that state's coast. */
  offKm?: number;
  wiki?: string;
  /** Nearest operating pipeline within 50 km (GEM's mapped routes). Not necessarily connected to the field. */
  nearPipe?: { id: string; name: string; fuel: 'gas' | 'oil' | 'ngl'; km: number };
  /** GEM's production figures: amount in million barrels (oil) or million m³ (gas) a year. */
  production?: OilGasFigure[];
  /** GEM's reserves figures: amount in million barrels (oil) or million m³ (gas). */
  reserves?: OilGasFigure[];
}

export interface OilGasFigure {
  fuel: 'oil' | 'gas';
  amount: number;
  condensate?: boolean;
  /** GEM's data year (field level only). */
  year?: number;
  /** Reserves only: remaining | recoverable (expected total) | inPlace (not all recoverable) | probable. */
  kind?: 'remaining' | 'recoverable' | 'inPlace' | 'probable';
  /** Reserves only: GEM's own wording, e.g. "remaining recoverable reserves". */
  gemClass?: string;
}

export interface OilGasData {
  source: { name: string; dataset: string; release: string; citation: string; url: string; licence: string; licenceUrl: string };
  generatedAt: string;
  sites: OilGasSite[];
}

/** Sites GEM puts at exactly the same point share one marker. */
export interface OilGasMarker {
  sites: OilGasSite[];
  lat: number;
  lon: number;
  offshore: boolean;
  /** At least one site is a group of fields: drawn a little bigger. */
  big: boolean;
}

export function groupSites(sites: OilGasSite[]): OilGasMarker[] {
  const byPoint = new Map<string, OilGasSite[]>();
  for (const s of sites) {
    const key = `${s.lat},${s.lon}`;
    byPoint.set(key, [...(byPoint.get(key) ?? []), s]);
  }
  return [...byPoint.values()].map((list) => {
    // Groups of fields first, so the marker is named after the bigger thing.
    list.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'project' ? -1 : 1));
    return {
      sites: list,
      lat: list[0].lat,
      lon: list[0].lon,
      offshore: list.some((s) => s.setting === 'offshore'),
      big: list.some((s) => s.kind === 'project'),
    };
  });
}

/** Marker radius in screen pixels (liveMap keeps it this size at every zoom). */
export const markerRadius = (m: OilGasMarker): number => (m.big ? 6 : 5);

/** Map label for a marker: its first name, plus "+2" when more sites share the spot. */
export function markerLabel(m: OilGasMarker): string {
  return m.sites.length > 1 ? `${m.sites[0].name} +${m.sites.length - 1}` : m.sites[0].name;
}

/** A small platform/derrick sign on a dark disc. Rose = offshore, sand = onshore. */
function glyph(r: number): string {
  const s = r / 6;
  return `<path class="og__sign" transform="scale(${s.toFixed(2)})" d="M-3 3.6L0-4L3 3.6M-1.8 0.6H1.8M-4 3.6H4"/>`;
}

export function markerSvg(m: OilGasMarker, i: number, lang: Lang): string {
  const r = markerRadius(m);
  const cls = `og og--${m.offshore ? 'off' : 'on'}${m.big ? ' og--big' : ''}`;
  const names = m.sites.map((s) => s.name).join(', ');
  return `<g class="${cls}" data-og="${i}" display="none" tabindex="0" role="button" aria-label="${esc(names)} (${esc(t('layerOilGasName', lang))})">
    <circle class="og__disc" r="${r}"/>${glyph(r)}</g>`;
}

const STATUS_KEY: Record<string, StringKey> = {
  operating: 'ogStOperating',
  'in-development': 'ogStDevelopment',
  discovered: 'ogStDiscovered',
};
const FUEL_KEY: Record<string, StringKey> = { oil: 'ogFuelOil', gas: 'ogFuelGas', 'oil and gas': 'ogFuelBoth' };

function statusName(s: string | undefined, lang: Lang): string | undefined {
  if (!s) return undefined;
  return STATUS_KEY[s] ? t(STATUS_KEY[s], lang) : s;
}
function fuelName(s: string | undefined, lang: Lang): string | undefined {
  if (!s) return undefined;
  return FUEL_KEY[s] ? t(FUEL_KEY[s], lang) : s;
}

/** "Offshore · 137 km off the coast of Maharashtra", or "Onshore · Assam". */
function placeLine(s: OilGasSite, lang: Lang): string {
  const st = s.state ? getState(s.state) : undefined;
  const stateName = st ? pick(st.name, lang) : '';
  if (s.setting === 'offshore') {
    const where = stateName && s.offKm != null
      ? t('ogOffCoast', lang).replace('{n}', String(s.offKm)).replace('{state}', stateName)
      : stateName;
    return [t('ogOffshore', lang), where].filter(Boolean).join(' · ');
  }
  return [s.setting === 'onshore' ? t('ogOnshore', lang) : '', stateName].filter(Boolean).join(' · ');
}

export function ogTip(m: OilGasMarker, lang: Lang): string {
  const s = m.sites[0];
  const more = m.sites.length > 1 ? ` +${m.sites.length - 1}` : '';
  return `<strong>${esc(s.name)}${more}</strong><span>${esc(t(s.kind === 'project' ? 'ogKindProject' : 'ogKindField', lang))} · ${esc(placeLine(s, lang))}</span>`;
}

// Number words: English counts in thousand / million / billion, Hindi in हज़ार / लाख / करोड़ / अरब.
const SCALES: Record<Lang, [number, string][]> = {
  en: [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']],
  hi: [[1e9, 'अरब'], [1e7, 'करोड़'], [1e5, 'लाख'], [1e3, 'हज़ार']],
};
const RES_KEY: Record<NonNullable<OilGasFigure['kind']>, StringKey> = {
  remaining: 'ogResRemaining',
  recoverable: 'ogResRecoverable',
  inPlace: 'ogResInPlace',
  probable: 'ogResProbable',
};

/** "48.9 million barrels a year" / "4.89 करोड़ बैरल प्रति वर्ष". `amount` is in millions. */
export function amountText(f: OilGasFigure, perYear: boolean, lang: Lang): string {
  const n = f.amount * 1e6;
  const [div, word] = SCALES[lang].find(([d]) => n >= d) ?? [1, ''];
  const num = String(Number((n / div).toPrecision(3)));
  const unit = t(f.fuel === 'oil' ? 'ogUnitBarrels' : 'ogUnitM3', lang);
  return [num, word, unit, perYear ? t('ogPerYear', lang) : ''].filter(Boolean).join(' ');
}

function figureRows(list: OilGasFigure[] | undefined, perYear: boolean, lang: Lang): string {
  if (!list?.length) return '';
  const sorted = [...list].sort((a, b) => (a.fuel === b.fuel ? 0 : a.fuel === 'oil' ? -1 : 1));
  return sorted.map((f) => {
    const fuel = t(f.fuel === 'gas' ? 'ogFigGas' : f.condensate ? 'ogFigOilCond' : 'ogFigOil', lang);
    const kind = f.kind ? ` · ${t(RES_KEY[f.kind], lang)}` : '';
    const title = f.gemClass ? ` title="GEM: ${esc(f.gemClass)}"` : '';
    return `<li${title}><span>${esc(fuel + kind)}</span><b>${esc(amountText(f, perYear, lang))}${f.year ? ` <small>(${f.year})</small>` : ''}</b></li>`;
  }).join('');
}

const PIPE_FUEL = gasFuelName; // oil & gas pipelines: fuel names from that layer

/** "Nearest mapped pipeline: …, gas, about 3 km away", with the "not necessarily connected" note. */
function pipeLine(s: OilGasSite, lang: Lang): string {
  const p = s.nearPipe;
  if (!p) return '';
  const km = p.km < 1 ? t('ogUnder1Km', lang) : t('ogAboutKm', lang).replace('{n}', String(p.km));
  return `<p class="og-near"><span>${esc(t('ogNearPipe', lang))}</span> <b>${esc(p.name)}</b> · ${esc(PIPE_FUEL(p.fuel))} · ${esc(km)}<br><small>${esc(t('ogNearPipeNote', lang))}</small></p>`;
}

/** Production and reserves, when GEM gives them. */
function figuresBlock(s: OilGasSite, lang: Lang): string {
  const prod = figureRows(s.production, true, lang);
  const res = figureRows(s.reserves, false, lang);
  if (!prod && !res) return '';
  return `
      <div class="og-figs">
        ${prod ? `<h4>${esc(t('ogProduction', lang))}</h4><ul>${prod}</ul>` : ''}
        ${res ? `<h4>${esc(t('ogReserves', lang))}</h4><ul>${res}</ul>` : ''}
      </div>`;
}

function siteBlock(s: OilGasSite, lang: Lang): string {
  const row = (key: StringKey, value: string | number | undefined) =>
    value == null || value === '' ? '' : `<li><span>${esc(t(key, lang))}</span><b>${esc(String(value))}</b></li>`;
  const approx = s.accuracy === 'approximate';
  return `
    <div class="og-site">
      <h3>${esc(s.name)}</h3>
      <p class="pop__place">${esc(t(s.kind === 'project' ? 'ogKindProject' : 'ogKindField', lang))} · ${esc(placeLine(s, lang))}</p>
      <ul class="pop__og">
        ${row('ogOperator', s.operator)}
        ${row('ogStatus', statusName(s.status, lang))}
        ${row('ogFuel', fuelName(s.fuel, lang))}
        ${row('ogStarted', s.started)}
        ${s.started ? '' : row('ogDiscovered', s.discovered)}
        ${row('ogBasin', s.basin)}
      </ul>${figuresBlock(s, lang)}${pipeLine(s, lang)}
      <p class="og-acc${approx ? ' og-acc--approx' : ''}">${esc(t(approx ? 'ogApprox' : s.accuracy === 'exact' ? 'ogExact' : 'ogNoAcc', lang))}</p>
      ${s.wiki ? `<a class="og-wiki" href="${esc(safeUrl(s.wiki))}" target="_blank" rel="noopener noreferrer" title="${esc(s.fullName)}">${esc(t('ogMore', lang))} ↗</a>` : ''}
    </div>`;
}

/** The card that opens when a marker is tapped. Always shows the source and the "not live" note. */
export function ogPop(m: OilGasMarker, data: OilGasData, lang: Lang): string {
  return `
    <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
    <div class="pop__chips">
      <span>${esc(t('layerOilGasName', lang))}</span>
      <span>${esc(t('ogNotLive', lang))}</span>
    </div>
    ${m.sites.length > 1 ? `<p class="og-same">${m.sites.length} ${esc(t('ogSameSpot', lang))}</p>` : ''}
    <div class="og-list">${m.sites.map((s) => siteBlock(s, lang)).join('')}</div>
    <div class="og-ch4" data-og-ch4 hidden></div>
    <p class="pop__note">${esc(t('ogNote', lang))}${m.sites.some((s) => s.production || s.reserves) ? ` ${esc(t('ogFigNote', lang))}` : ''}</p>
    <div class="pop__meta">${ogCredit(data)}</div>`;
}

function ogCredit(data: OilGasData): string {
  const src = data.source;
  return `<a href="${esc(safeUrl(src.url))}" target="_blank" rel="noopener noreferrer">${esc(src.name)}, ${esc(src.dataset)} (${esc(src.release)}) ↗</a>
    <a href="${esc(safeUrl(src.licenceUrl))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(src.licence)}</a>`.replace(/\s+/g, ' ');
}

/** Key under the map, shown while the layer is on. */
export function ogLegend(lang: Lang): string {
  const sw = (cls: string, r: number, key: StringKey) =>
    `<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="og ${cls}"><circle class="og__disc" r="${r}"/>${glyph(r)}</g></svg>${esc(t(key, lang))}</li>`;
  return `<span class="livemap__oghead">${esc(t('layerOilGasName', lang))}:</span>
    <ul>${sw('og--off', 5, 'ogLegendOffshore')}${sw('og--on', 5, 'ogLegendOnshore')}${sw('og--off og--big', 6, 'ogLegendGroup')}</ul>
    <p class="livemap__ognote">${esc(t('ogNote', lang))} ${esc(t('ogZoomHint', lang))}</p>`;
}

export function ogSourceLine(data: OilGasData, lang: Lang): string {
  return `${esc(t('layerOilGasName', lang))}: ${ogCredit(data)} · ${data.sites.length} ${esc(t('ogSitesCount', lang))}`;
}

// ---------- methane seen from space near a marker (UNEP IMEO, via the Methane layer's file) ----------

interface MethaneSource { id: string; lat: number; lon: number; sector: string; maxRate?: number; plumes: [string, ...unknown[]][] }
interface MethaneFile { source: { name: string; url: string; licence: string; licenceUrl: string }; sources: MethaneSource[] }

/** Oil and gas plume sites this close to a field are mentioned in its card. */
const CH4_KM = 25;
let methaneFile: Promise<MethaneFile> | null = null;
function loadMethane(): Promise<MethaneFile> {
  if (!methaneFile) {
    methaneFile = fetch('./data/methane.json').then((r) => {
      if (!r.ok) throw new Error(`methane.json: ${r.status}`);
      return r.json() as Promise<MethaneFile>;
    });
    methaneFile.catch(() => (methaneFile = null));
  }
  return methaneFile;
}
function km(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * r) / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLon - aLon) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Fills the card's methane line (`[data-og-ch4]`) when the Methane layer's file lists oil and gas plumes nearby. Shows nothing otherwise. */
export function fillOgMethane(pop: HTMLElement, m: OilGasMarker, lang: Lang): void {
  const box = pop.querySelector<HTMLElement>('[data-og-ch4]');
  if (!box) return;
  loadMethane()
    .then((d) => {
      if (!box.isConnected) return;
      const near = d.sources
        .filter((x) => x.sector === 'oilgas')
        .map((x) => ({ x, d: km(m.lat, m.lon, x.lat, x.lon) }))
        .filter((o) => o.d <= CH4_KM)
        .sort((a, b) => (b.x.maxRate ?? 0) - (a.x.maxRate ?? 0));
      if (!near.length) return;
      const top = near[0].x;
      // The biggest plume of the biggest source: its rate and the day it was seen (plume row: [time, satellite, kg/h, …]).
      const big = [...top.plumes].sort((a, b) => Number(b[2] ?? 0) - Number(a[2] ?? 0))[0];
      const when = big?.[0] ? new Date(big[0]).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
      const rate = top.maxRate ? `${top.maxRate.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')} ${t('ogKgH', lang)}` : '';
      box.innerHTML = `
        <h4>${esc(t('ogCh4Head', lang))}</h4>
        <p>${esc(t(near.length === 1 ? 'ogCh4Line1' : 'ogCh4Line', lang).replace('{n}', String(near.length)).replace('{km}', String(CH4_KM)))}${rate ? ` ${esc(t('ogCh4Biggest', lang))} <b>${esc(rate)}</b>` : ''}${when ? ` (${esc(when)})` : ''}.</p>
        <p class="og-ch4__note">${esc(t('ogCh4Note', lang))}</p>
        <p class="og-ch4__src"><a href="${esc(safeUrl(d.source.url))}" target="_blank" rel="noopener noreferrer">${esc(d.source.name)} ↗</a> <a href="${esc(safeUrl(d.source.licenceUrl))}" target="_blank" rel="noopener noreferrer" lang="en">${esc(d.source.licence)}</a></p>`;
      box.hidden = false;
    })
    .catch(() => {});
}

// ---------- biggest producers (under the map while the layer is on) ----------

/** Top 5 oil and top 5 gas producers by GEM's figures. Groups and single fields are listed as GEM gives them. */
export function ogTopHtml(data: OilGasData, lang: Lang): string {
  const rows = (fuel: 'oil' | 'gas') =>
    data.sites
      .flatMap((s) => (s.production ?? []).filter((f) => f.fuel === fuel).map((f) => ({ s, f })))
      .sort((a, b) => b.f.amount - a.f.amount)
      .slice(0, 5)
      .map(({ s, f }) => `<li><span>${esc(s.name)}</span><b>${esc(amountText(f, true, lang))}${f.year ? ` <small>(${f.year})</small>` : ''}</b></li>`)
      .join('');
  const oil = rows('oil');
  const gas = rows('gas');
  if (!oil && !gas) return '';
  return `<details class="og-top"><summary>${esc(t('ogTopHead', lang))}</summary>
    <div class="og-figs">
      ${oil ? `<h4>${esc(t('ogFigOil', lang))}</h4><ol>${oil}</ol>` : ''}
      ${gas ? `<h4>${esc(t('ogFigGas', lang))}</h4><ol>${gas}</ol>` : ''}
    </div>
    <p class="livemap__ognote">${esc(t('ogTopNote', lang))}</p></details>`;
}

// ---------- state pages: an "Oil & gas fields" panel ([data-sd-og]) ----------

let oilGasFile: Promise<OilGasData> | null = null;
function loadOilGas(): Promise<OilGasData> {
  if (!oilGasFile) {
    oilGasFile = fetch('./data/oil-gas.json').then((r) => {
      if (!r.ok) throw new Error(`oil-gas.json: ${r.status}`);
      return r.json() as Promise<OilGasData>;
    });
    oilGasFile.catch(() => (oilGasFile = null));
  }
  return oilGasFile;
}

/** A field's yearly output in one short line: "Oil 48.9 million barrels a year · Gas 13 billion m³ a year". */
function prodShort(s: OilGasSite, lang: Lang): string {
  return [...(s.production ?? [])]
    .sort((a, b) => (a.fuel === b.fuel ? 0 : a.fuel === 'oil' ? -1 : 1))
    .map((f) => `${t(f.fuel === 'oil' ? 'ogFigOil' : 'ogFigGas', lang)} ${amountText(f, true, lang)}${f.year ? ` (${f.year})` : ''}`)
    .join(' · ');
}
const outputOf = (s: OilGasSite) => (s.production ?? []).reduce((n, f) => n + (f.fuel === 'oil' ? f.amount * 0.159 : f.amount / 1000), 0);

/** The panel's HTML for one state, or '' when the state has no field (on land or off its coast). */
export function ogStatePanelHtml(d: OilGasData, code: string, lang: Lang): string {
  const sites = d.sites
    .filter((s) => s.state === code)
    .sort((a, b) => outputOf(b) - outputOf(a) || (a.kind === b.kind ? 0 : a.kind === 'project' ? -1 : 1) || a.name.localeCompare(b.name));
  if (!sites.length) return '';
  const row = (s: OilGasSite) => {
    const out = prodShort(s, lang);
    return `<li><b>${esc(s.name)}</b> · ${esc(t(s.kind === 'project' ? 'ogKindProject' : 'ogKindField', lang))} · ${esc(placeLine(s, lang))}
      ${s.operator || s.status ? `<br><small>${esc([s.operator, statusName(s.status, lang)].filter(Boolean).join(' · '))}</small>` : ''}
      ${out ? `<br><small>${esc(out)}</small>` : ''}</li>`;
  };
  const off = sites.filter((s) => s.setting === 'offshore').length;
  const first = sites.slice(0, 6).map(row).join('');
  const rest = sites.slice(6).map(row).join('');
  return `
    <header class="panel__head"><h2 id="sd-og">${esc(t('layerOilGasName', lang))}</h2>
      <span class="wpanel__count">${sites.length} ${esc(t('ogSitesCount', lang))}${off ? ` · ${off} ${esc(t('ogOffshore', lang).toLowerCase())}` : ''}</span></header>
    <div class="panel__body og-sd">
      <ul class="og-units">${first}</ul>
      ${rest ? `<details><summary>${esc(t('ogShowAll', lang))} (${sites.length})</summary><ul class="og-units">${rest}</ul></details>` : ''}
      <p class="sdash__note">${esc(t('ogSdNote', lang))}</p>
      <p class="sdash__src">${ogCredit(d)}</p>
    </div>`;
}

/** Fills the oil & gas panel on a state page (`[data-sd-og]`). Safe to call after every render. */
export function fillOilGasStateDash(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-og]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadOilGas()
    .then((d) => {
      if (!panel.isConnected) return;
      const html = ogStatePanelHtml(d, code, lang);
      panel.innerHTML = html;
      panel.hidden = !html;
    })
    .catch((err) => console.error(err));
}
