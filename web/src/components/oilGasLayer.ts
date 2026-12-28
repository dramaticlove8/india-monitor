import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, safeUrl } from '../lib/html';
import { pick, t, type StringKey } from '../lib/i18n';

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
      </ul>${figuresBlock(s, lang)}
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
