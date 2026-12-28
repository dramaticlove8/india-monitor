import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, safeUrl } from '../lib/html';
import { pick, t, type StringKey } from '../lib/i18n';

// The Ports map layer: India's seaports as fixed points (not live ships),
// from public/data/ports.json (made by web/scripts/prepare-ports.mjs from
// OpenStreetMap, with the Ministry of Ports' official names for the 12 major ports).
// The file is fetched only when the visitor first switches the layer on.
// liveMap.ts places the markers and names (never over other labels) and opens
// the card; this file only builds the pieces.

export type PortKind = 'major' | 'minor' | 'other';

export interface Port {
  id: string;
  en: string;
  hi?: string;
  kind: PortKind;
  /** State code, e.g. "TN". */
  st: string;
  lat: number;
  lon: number;
  /** OSM object, e.g. "way/97246721". */
  osm: string;
  /** Major ports: the official authority name (Ministry of Ports, Shipping and Waterways). */
  authority?: string;
  /** Other ports: operator as tagged on OpenStreetMap. */
  operator?: string;
  /** The OSM name, when it differs from the official name. */
  osmName?: string;
  locode?: string;
  /** The marker sits at a named terminal inside the port. */
  via?: boolean;
}

export interface PortsData {
  licence: { name: string; url: string; note: string };
  sources: { id: string; name: string; url: string; credit: string; dataAsOf?: string }[];
  ports: Port[];
}

let portsFile: Promise<PortsData> | null = null;
export function loadPorts(): Promise<PortsData> {
  portsFile ??= fetch('./data/ports.json').then((r) => {
    if (!r.ok) throw new Error(`ports.json: ${r.status}`);
    return r.json() as Promise<PortsData>;
  });
  portsFile.catch(() => (portsFile = null)); // allow a retry next time
  return portsFile;
}

/** Zoom level at which each kind's marker, and then its name, appears. */
export const PORT_SHOW_AT: Record<PortKind, { mark: number; name: number }> = {
  major: { mark: 1, name: 1.6 },
  minor: { mark: 1.8, name: 3 },
  other: { mark: 3, name: 5 },
};

/** Marker radius in screen pixels. */
export const PORT_R: Record<PortKind, number> = { major: 8, minor: 6, other: 3 };

const KIND_KEY: Record<PortKind, StringKey> = { major: 'portMajor', minor: 'portMinor', other: 'portOther' };

/** Our own anchor drawing, centred on 0,0 and about 10 units tall. */
const ANCHOR = 'M0-3.2V4.6M-2.6-1.4H2.6M-4.2 1.6Q-3.8 4.6 0 4.6Q3.8 4.6 4.2 1.6';

function markShape(kind: PortKind): string {
  if (kind === 'other') return `<circle class="pt__ring" r="${PORT_R.other}"/>`;
  const s = kind === 'major' ? 1 : 0.72;
  return `<circle class="pt__ring" r="${PORT_R[kind]}"/>
    <g transform="scale(${s})"><circle class="pt__eye" cy="-4.4" r="1.3"/><path class="pt__anchor" d="${ANCHOR}"/></g>`;
}

export function portName(p: Port, lang: Lang): string {
  return lang === 'hi' && p.hi ? p.hi : p.en;
}

/** Invisible tap area around a map marker (screen pixels), so even the small harbour dots are easy to tap on a phone. */
const HIT_R = 12;

/** One marker with its (hidden until placed) name. data-pt = index in the ports list. */
export function portSvg(p: Port, i: number, lang: Lang): string {
  return `<g class="pt pt--${p.kind}" data-pt="${i}" display="none" tabindex="0" role="button"
      aria-label="${esc(portName(p, lang))}, ${esc(t(KIND_KEY[p.kind], lang))}">
      <circle class="pt__hit" r="${HIT_R}"/>
      ${markShape(p.kind)}
      <text class="pt__name" x="${PORT_R[p.kind] + 3}" dy="0.35em" display="none">${esc(portName(p, lang))}</text>
    </g>`;
}

export function portTip(p: Port, lang: Lang): string {
  const st = getState(p.st);
  return `<strong>${esc(portName(p, lang))}</strong><span>${esc(t(KIND_KEY[p.kind], lang))}${st ? ` · ${esc(pick(st.name, lang))}` : ''}</span>`;
}

const osmUrl = (p: Port) => `https://www.openstreetmap.org/${p.osm}`;

/** The card that opens when a port is tapped: name, kind, state, who runs it, credit and links. */
export function portPop(p: Port, data: PortsData, lang: Lang): string {
  const st = getState(p.st);
  const osm = data.sources.find((s) => s.id === 'osm');
  const ministry = data.sources.find((s) => s.id === 'mopsw');
  const row = (key: StringKey, value: string) => `<li><span>${esc(t(key, lang))}</span><b>${esc(value)}</b></li>`;
  return `
    <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
    <div class="pop__chips"><span>${esc(t(KIND_KEY[p.kind], lang))}</span></div>
    <h3 class="pop__pthead"><svg viewBox="-9 -9 18 18" aria-hidden="true" class="pt pt--${p.kind === 'other' ? 'minor' : p.kind}">${markShape(p.kind === 'other' ? 'minor' : p.kind)}</svg>${esc(portName(p, lang))}</h3>
    ${lang === 'hi' && !p.hi ? `<p class="pop__note">${esc(t('portEnglishName', lang))}</p>` : ''}
    <ul class="pop__ptrows">
      ${st ? row('portState', pick(st.name, lang)) : ''}
      ${p.authority ? row('portAuthority', p.authority) : ''}
      ${p.operator ? row('portOperator', p.operator) : ''}
      ${p.osmName ? row('portOsmName', p.osmName) : ''}
      ${p.locode ? row('portLocode', p.locode) : ''}
    </ul>
    ${p.kind === 'major' ? `<p class="pop__note">${esc(t('portMajorNote', lang))}</p>` : ''}
    ${p.via ? `<p class="pop__note">${esc(t('portVia', lang))}</p>` : ''}
    <div class="pop__meta">
      <a href="${esc(safeUrl(osmUrl(p)))}" target="_blank" rel="noopener noreferrer">${esc(t('portOnOsm', lang))} ↗</a>
      ${p.kind === 'major' && ministry ? `<a href="${esc(safeUrl(ministry.url))}" target="_blank" rel="noopener noreferrer">${esc(t('portMinistry', lang))} ↗</a>` : ''}
    </div>
    <p class="pop__note">${osm ? `${esc(osm.credit)} (${esc(data.licence.name)})` : ''}${p.kind === 'major' && ministry ? ` · ${esc(ministry.credit)}` : ''}</p>`;
}

/** Key under the map while the layer is on. */
export function portsLegend(lang: Lang): string {
  const item = (kind: PortKind) =>
    `<li><svg viewBox="-9 -9 18 18" aria-hidden="true" class="pt pt--${kind}">${markShape(kind)}</svg>${esc(t(KIND_KEY[kind], lang))}</li>`;
  return `<span class="livemap__wxhead">${esc(t('portsLegend', lang))}</span><ul>${item('major')}${item('minor')}${item('other')}</ul>
    <p class="livemap__wxhint">${esc(t('portsFixed', lang))} ${esc(t('portsZoomHint', lang))}</p>`;
}

export function portsSourceLine(data: PortsData, lang: Lang): string {
  const osm = data.sources.find((s) => s.id === 'osm');
  const ministry = data.sources.find((s) => s.id === 'mopsw');
  const link = (url: string, text: string) => `<a href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>`;
  return `${esc(t('portsName', lang))}: ${osm ? link(osm.url, osm.credit) : ''}, ${link(data.licence.url, data.licence.name)}${ministry ? ` · ${link(ministry.url, ministry.credit)}` : ''}`;
}
