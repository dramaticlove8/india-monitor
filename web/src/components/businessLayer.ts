import type { Feature, Geometry } from 'geojson';
import type { GeoPath } from 'd3-geo';
import type { Lang, Story } from '../data/types';
import { getState } from '../data/states';
import { esc, formatTime, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import { areaOwner, layerOn } from './mapLayers';
import { credit } from './storyCard';
import '../styles/business.css';

// The "Business news" map layer: business and economy stories from the site's own news file
// (stories.json, made by the news job; this layer only reads it). One square tile per place
// with the number of stories: at the city or district when the news job found one (story.place),
// otherwise at the state's centre. Stories not tied to one state are listed under the map.
// Headlines and summaries are shown exactly as the source wrote them, with the source's name
// and link right next to each one, plus writer and licence when the source asks for them (PARI).
// The site is English only (user rule 12, 29 Dec 2026), so this layer's own text is English.
//
// Under the tiles, states are shaded by per person income (per capita NSDP, current prices) from RBI's
// Handbook of Statistics on Indian States (data/state-economy.json, made by pipeline/rbi-state-economy.mjs;
// original source NSO, MoSPI). Figures are shown exactly as RBI prints them, with the year and credit.

/** Topics this layer shows. */
const TOPICS = new Set(['economy', 'business']);
/** "Across India" stories shown before "Show all". */
const NATIONAL_MAX = 5;
/** A tile gets a "new" ring when one of its stories is younger than this. */
const NEW_MS = 24 * 3600 * 1000;

const TXT = {
  layer: 'Business news',
  keyTile: 'Business and economy stories (number). At the city when the story names one, else the state',
  keyNew: 'New in the last 24 hours',
  one: 'business story',
  many: 'business stories',
  national: 'Across India:',
  showAll: (n: number) => `Show all ${n}`,
  none: 'No business or economy stories in the last 7 days.',
  sample: 'Shown only with real news.',
  official: 'Official',
  outlet: 'News outlet',
  note: 'Business and economy stories from this site’s news sources, last 7 days. Headlines and summaries exactly as each source wrote them, with its link.',
  shadeHead: (y: string) => `States shaded by per person income (per capita NSDP, current prices), ${y}:`,
  perCapita: 'Per person income (per capita NSDP)',
  gsdp: 'State GDP (GSDP)',
  current: 'Current prices',
  notGiven: 'not given',
  econLoadError: 'State income figures could not be loaded.',
};

type EconState = { name: string; perCapita: Record<string, string>; gsdp: Record<string, string>; mapValue: number | null };
type EconData = {
  mapYear: string;
  source: { name: string; publication: string; published: string; url: string; terms: string; original: string; notes: string[];
    tables: { perCapita: { table: number; unit: string }; gsdp: { table: number; unit: string } } };
  states: Record<string, EconState>;
};
/** Five shades, lightest = lowest per person income. */
const SHADES = 5;
let econFile: Promise<EconData | null> | undefined;
function loadEcon(): Promise<EconData | null> {
  econFile ??= fetch('./data/state-economy.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? (r.json() as Promise<EconData>) : null))
    .catch(() => null);
  return econFile;
}
/** The latest year with a figure, and that figure as printed. */
function latest(rec: Record<string, string>): [string, string] | null {
  const years = Object.keys(rec).sort();
  const y = years[years.length - 1];
  return y ? [y, rec[y]] : null;
}
function econCredit(d: EconData): string {
  const s = d.source;
  return `Source: <a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.name)}, ${esc(s.publication)} ↗</a>`
    + ` (Tables ${s.tables.perCapita.table} and ${s.tables.gsdp.table}); original data: ${esc(s.original)}.`;
}
/** Figure lines for one state's card: per person income and GSDP, map year and latest year, as printed. */
function econLines(d: EconData, code: string): string {
  const st = d.states[code];
  if (!st) return '';
  const line = (label: string, rec: Record<string, string>, unit: string) => {
    const map = rec[d.mapYear];
    const last = latest(rec);
    const parts = [map ? `${d.mapYear}: ${unit === '₹' ? '₹' + map : `₹${map} lakh`}` : `${d.mapYear}: ${TXT.notGiven}`];
    if (last && last[0] !== d.mapYear) parts.push(`${last[0]}: ${unit === '₹' ? '₹' + last[1] : `₹${last[1]} lakh`}`);
    return `<li><span class="biz-econ__k">${esc(label)}</span> ${esc(parts.join(' · '))}</li>`;
  };
  return `<ul class="biz-econ">${line(TXT.perCapita, st.perCapita, '₹')}${line(TXT.gsdp, st.gsdp, '₹ lakh')}</ul>
    <p class="pop__note biz-econ__src">${esc(TXT.current)}. ${econCredit(d)}</p>`;
}

type Tile = { key: string; label: string; stories: Story[]; x: number; y: number; fresh: boolean; el: SVGGElement };

export function isBusinessStory(s: Story): boolean {
  return TOPICS.has(s.topic as string);
}

/**
 * For other layers' cards (heavy industry, prices…): business/economy stories whose headline or
 * summary names one of `names` as a whole word (e.g. a plant's owner "JSW Steel", or "onion").
 * Names shorter than 3 letters are ignored. Newest first, at most `max`.
 */
export function businessStoriesNaming(stories: Story[], names: string[], max = 3): Story[] {
  const words = names.map((n) => n.trim()).filter((n) => n.length >= 3);
  if (!words.length) return [];
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}])`, 'iu');
  return stories
    .filter((s) => isBusinessStory(s) && (re.test(s.headline.en) || re.test(s.summary.en)))
    .sort(newestFirst)
    .slice(0, max);
}

/** The same story line the business card uses, for other layers' cards. */
export function businessStoryLine(s: Story, lang: Lang): string {
  return `<ul class="biz-list biz-list--card">${storyItem(s, lang, false)}</ul>`;
}

/** Key, "across India" list and note under the map (shown while the layer is on). */
export function businessShell(_lang: Lang): string {
  return `
      <div class="livemap__biz" hidden>
        <span class="livemap__bizhead">${esc(TXT.layer)}:</span>
        <ul>
          <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="biz">${tileGlyph('3', false, false)}</g></svg>${esc(TXT.keyTile)}</li>
          <li><svg viewBox="-11 -11 22 22" aria-hidden="true"><g class="biz">${tileGlyph('1', true, false)}</g></svg>${esc(TXT.keyNew)}</li>
        </ul>
        <div class="livemap__bizshade"></div>
        <div class="livemap__biznat"></div>
        <p class="livemap__biznote">${esc(TXT.note)}</p>
      </div>`;
}

/** The tile: optional "new" ring, yellow square with the count, and (on the map) a bigger invisible tap area. */
function tileGlyph(n: string, fresh: boolean, hit = true): string {
  return (
    (hit ? '<rect class="biz__hit" x="-16" y="-16" width="32" height="32"/>' : '') +
    (fresh ? '<rect class="biz__new" x="-10" y="-10" width="20" height="20" rx="4"/>' : '') +
    `<rect class="biz__box" x="-7" y="-7" width="14" height="14" rx="2.5"/><text class="biz__n" dy="0.36em" text-anchor="middle">${esc(n)}</text>`
  );
}

function newestFirst(a: Story, b: Story): number {
  return b.updatedAt.localeCompare(a.updatedAt);
}

function isFresh(s: Story, now: number): boolean {
  const age = now - new Date(s.updatedAt).getTime();
  return age >= 0 && age < NEW_MS;
}

/** One story: headline, summary (card only), then source link, writer/licence, kind, outlets, time. */
function storyItem(s: Story, lang: Lang, full: boolean): string {
  const textLang = s.lang ? ` lang="${esc(s.lang)}"` : '';
  const url = safeUrl(s.source.url);
  const kind = s.sourceKind ? `<span class="biz-kind biz-kind--${esc(s.sourceKind)}">${esc(s.sourceKind === 'official' ? TXT.official : TXT.outlet)}</span>` : '';
  return `<li><span class="biz-h"${textLang}>${esc(pick(s.headline, lang))}</span>
    ${full && pick(s.summary, lang) ? `<span class="biz-sum"${textLang}>${esc(pick(s.summary, lang))}</span>` : ''}
    ${full && !s.confirmed ? `<span class="biz-warn">${esc(t('unconfirmed', lang))}</span>` : ''}
    <span class="biz-meta"><a class="biz-src" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(s.source.name)} ↗</a>
    ${credit(s)}${kind}
    ${s.outlets > 1 ? `<span>${s.outlets} ${esc(t('outlets', lang))}</span>` : ''}
    <time class="biz-time" datetime="${esc(s.updatedAt)}">${esc(formatTime(s.updatedAt, lang))}</time></span></li>`;
}

export function createBusinessLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  project: (lon: number, lat: number) => [number, number];
  /** Centre of a state on the map (same point the news dots use), or undefined. */
  centreOf: (code: string) => [number, number] | undefined;
  stories: Story[];
  /** True when stories.json is SAMPLE data: then the layer shows nothing. */
  sample: boolean;
  lang: Lang;
  /** State shapes, for the income shading. */
  features: Feature<Geometry, { code: string }>[];
  path: GeoPath;
  /** Called once the shading is drawn. */
  redraw: () => void;
}) {
  const { section, svgEl, lang } = o;
  const now = Date.now();
  const group = svgEl.querySelector<SVGGElement>('.layer-business')!;
  const list = o.sample ? [] : o.stories.filter(isBusinessStory).sort(newestFirst);

  // A story with a place goes to that place; one with only a state to the state's centre;
  // the rest ("national", or a state we can't draw) are listed under the map.
  const groups = new Map<string, Omit<Tile, 'el' | 'fresh'>>();
  const national: Story[] = [];
  for (const s of list) {
    const stName = getState(s.state) ? pick(getState(s.state)!.name, lang) : '';
    let key = '';
    let label = '';
    let xy: [number, number] | undefined;
    if (s.place && Number.isFinite(s.place.lat) && Number.isFinite(s.place.lon)) {
      const name = pick(s.place.name, lang);
      key = `p:${name}|${s.place.lat.toFixed(2)},${s.place.lon.toFixed(2)}`;
      label = stName && stName !== name ? `${name}, ${stName}` : name;
      xy = o.project(s.place.lon, s.place.lat);
    } else if (s.state && s.state !== 'national' && o.centreOf(s.state)) {
      key = `s:${s.state}`;
      label = stName || s.state;
      xy = o.centreOf(s.state);
    }
    if (!xy) {
      national.push(s);
      continue;
    }
    const g = groups.get(key) ?? { key, label, stories: [], x: xy[0], y: xy[1] };
    g.stories.push(s);
    groups.set(key, g);
  }

  const gs = [...groups.values()];
  group.innerHTML = `<g class="biz-shade"></g><g class="biz-tiles"></g>`;
  const shadeG = group.querySelector<SVGGElement>('.biz-shade')!;
  const tileG = group.querySelector<SVGGElement>('.biz-tiles')!;
  tileG.innerHTML = gs
    .map((g, i) => {
      const n = g.stories.length;
      return `<g class="biz" data-biz="${i}" display="none" tabindex="0" role="button"
        aria-label="${esc(`${g.label}: ${n} ${n === 1 ? TXT.one : TXT.many}`)}">${tileGlyph(String(n), g.stories.some((s) => isFresh(s, now)))}</g>`;
    })
    .join('');
  const els = tileG.querySelectorAll<SVGGElement>('.biz');
  const tiles: Tile[] = gs.map((g, i) => ({ ...g, fresh: g.stories.some((s) => isFresh(s, now)), el: els[i] }));

  const nat = section.querySelector<HTMLElement>('.livemap__biznat')!;
  if (o.sample) nat.innerHTML = `<p class="livemap__bizempty">${esc(TXT.sample)}</p>`;
  else if (!list.length) nat.innerHTML = `<p class="livemap__bizempty">${esc(TXT.none)}</p>`;
  else if (national.length) {
    const first = national.slice(0, NATIONAL_MAX).map((s) => storyItem(s, lang, false)).join('');
    const rest = national.slice(NATIONAL_MAX);
    nat.innerHTML = `<p class="livemap__bizsub">${esc(TXT.national)}</p>
      <ul class="biz-list">${first}</ul>
      ${rest.length ? `<details class="biz-more"><summary>${esc(TXT.showAll(national.length))}</summary>
        <ul class="biz-list">${rest.map((s) => storyItem(s, lang, false)).join('')}</ul></details>` : ''}`;
  } else nat.innerHTML = '';

  // ---- state shading (RBI state income figures), loaded the first time the layer is on
  let econ: EconData | null = null;
  let econAsked = false;
  function drawShade(d: EconData) {
    const vals = Object.values(d.states).map((s) => s.mapValue).filter((v): v is number => v != null).sort((a, b) => a - b);
    // Equal-count classes (quintiles): each shade holds about a fifth of the states and UTs.
    const cut = (i: number) => vals[Math.min(vals.length - 1, Math.floor((i * vals.length) / SHADES))];
    const lows = Array.from({ length: SHADES }, (_, i) => cut(i));
    const classOf = (v: number) => { let c = 0; for (let i = 1; i < SHADES; i++) if (v >= lows[i]) c = i; return c; };
    const printed = (v: number) => Object.values(d.states).find((s) => s.mapValue === v)!.perCapita[d.mapYear];
    shadeG.innerHTML = o.features.map((f) => {
      const code = f.properties.code;
      const st = d.states[code];
      if (!st || st.mapValue == null) return '';
      const name = getState(code) ? pick(getState(code)!.name, lang) : st.name;
      return `<path class="biz-st biz-st--${classOf(st.mapValue)}" d="${o.path(f) ?? ''}" data-bizst="${esc(code)}" tabindex="0" role="button"
        aria-label="${esc(`${name}: ${TXT.perCapita} ${d.mapYear} ₹${st.perCapita[d.mapYear]}`)}"></path>`;
    }).join('');
    // Key: each shade with the lowest and highest state figure in it, exactly as printed.
    const ranges = lows.map((_lo, i) => {
      const inClass = vals.filter((v) => classOf(v) === i);
      return inClass.length ? `₹${printed(inClass[0])} – ₹${printed(inClass[inClass.length - 1])}` : '';
    });
    section.querySelector<HTMLElement>('.livemap__bizshade')!.innerHTML = `
      <p class="livemap__bizsub">${esc(TXT.shadeHead(d.mapYear))}</p>
      <ul class="biz-shadekey">${ranges.map((r, i) => (r ? `<li><span class="biz-sw biz-st--${i}"></span>${esc(r)}</li>` : '')).join('')}</ul>
      <p class="livemap__biznote">${esc(TXT.current)}. ${econCredit(d)} ${d.source.notes.map(esc).join(' ')}</p>`;
    o.redraw();
  }
  function ensureEcon() {
    if (!layerOn.business || econAsked) return;
    econAsked = true;
    void loadEcon().then((d) => {
      if (!d) {
        section.querySelector<HTMLElement>('.livemap__bizshade')!.innerHTML = `<p class="livemap__bizempty">${esc(TXT.econLoadError)}</p>`;
        return;
      }
      econ = d;
      drawShade(d);
    });
  }

  function sync() {
    section.querySelector<HTMLElement>('.livemap__biz')!.hidden = !layerOn.business;
    // One area-colour layer at a time (mapLayers AREA_LAYERS): the shading and its key show only while
    // this layer owns the area colours; the tiles and story list stay either way.
    section.querySelector<HTMLElement>('.livemap__bizshade')!.hidden = areaOwner() !== 'business';
    ensureEcon();
  }

  /**
   * Before labels: tiles keep a fixed screen size and sit just above-right of their point,
   * clear of the news dot there. A tile tries a few spots; if none is free it uses the first one anyway.
   */
  function place(p: {
    toScreen: (x: number, y: number) => [number, number];
    scale: string;
    viewW: number;
    viewH: number;
    dotBoxes: { add(a: number, b: number, c: number, d: number): void; hits(a: number, b: number, c: number, d: number): boolean };
  }) {
    const on = !!layerOn.business;
    const R = 8;
    const spots: [number, number][] = [[16, -14], [-16, -14], [16, 14], [-16, 14], [0, -22], [26, -24], [-26, -24], [0, 28], [30, 0], [-30, 0]];
    for (const m of tiles) {
      let shown = false;
      if (on) {
        const [sx, sy] = p.toScreen(m.x, m.y);
        for (const [dx, dy] of spots) {
          const cx = sx + dx;
          const cy = sy + dy;
          if (cx < -R || cx > p.viewW + R || cy < -R || cy > p.viewH + R) continue;
          if (p.dotBoxes.hits(cx - R, cy - R, cx + R, cy + R)) continue;
          p.dotBoxes.add(cx - R, cy - R, cx + R, cy + R);
          // dx/dy are screen pixels; the group sits in map units, so divide by the zoom via the scale string.
          m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale} translate(${dx},${dy})`);
          m.el.removeAttribute('display');
          shown = true;
          break;
        }
        // No free spot: still show the tile at the first spot (a tile is small, and hiding it would hide the news).
        if (!shown && sx > -R && sx < p.viewW + R && sy > -R && sy < p.viewH + R) {
          const [dx, dy] = spots[0];
          m.el.setAttribute('transform', `translate(${m.x},${m.y}) ${p.scale} translate(${dx},${dy})`);
          m.el.removeAttribute('display');
          shown = true;
        }
      }
      if (!shown) m.el.setAttribute('display', 'none');
    }
  }

  function tileOf(target: Element): Tile | undefined {
    const i = target.closest('.biz')?.getAttribute('data-biz');
    return i != null && i !== '' ? tiles[Number(i)] : undefined;
  }

  function stateOf(target: Element): string | undefined {
    return target.closest('.biz-st')?.getAttribute('data-bizst') ?? undefined;
  }

  function tip(target: Element): string {
    const code = stateOf(target);
    if (code && econ?.states[code]) {
      const st = econ.states[code];
      const name = getState(code) ? pick(getState(code)!.name, lang) : st.name;
      return `<strong>${esc(name)}</strong><span>${esc(TXT.perCapita)}, ${esc(econ.mapYear)}: ₹${esc(st.perCapita[econ.mapYear])}</span>`;
    }
    const m = tileOf(target);
    if (!m) return '';
    const n = m.stories.length;
    return `<strong>${esc(m.label)}</strong><span>${n} ${esc(n === 1 ? TXT.one : TXT.many)}</span>`;
  }

  /** Tap on a tile: the place's business stories, newest first, each with its source link. */
  function card(target: Element): { html: string; el: Element } | null {
    if (!layerOn.business) return null;
    const code = stateOf(target);
    if (code && econ) {
      const el = target.closest('.biz-st')!;
      const name = getState(code) ? pick(getState(code)!.name, lang) : econ.states[code]?.name ?? code;
      const own = tiles.filter((m) => m.stories.some((s) => s.state === code)).flatMap((m) => m.stories.filter((s) => s.state === code));
      return {
        el,
        html: `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
          <div class="pop__chips"><span>${esc(TXT.layer)}</span></div>
          <h3>${esc(name)}</h3>
          ${econLines(econ, code)}
          ${own.length ? `<ul class="biz-list biz-list--card">${own.sort(newestFirst).map((s) => storyItem(s, lang, true)).join('')}</ul>` : ''}
          <a class="pop__state" href="#/state/${esc(code)}">${esc(t('openState', lang))}: ${esc(name)} →</a>`,
      };
    }
    const m = tileOf(target);
    if (!m) return null;
    const stCode = m.stories[0]?.state;
    return {
      el: m.el,
      html: `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
        <div class="pop__chips"><span>${esc(TXT.layer)}</span></div>
        <h3>${esc(m.label)}</h3>
        <ul class="biz-list biz-list--card">${m.stories.map((s) => storyItem(s, lang, true)).join('')}</ul>
        <p class="pop__note">${esc(TXT.note)}</p>
        ${econ && stCode && m.stories.every((s) => s.state === stCode) ? econLines(econ, stCode) : ''}`,
    };
  }

  return { sync, place, tip, card };
}
