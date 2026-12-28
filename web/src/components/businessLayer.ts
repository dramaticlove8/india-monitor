import type { Lang, Story } from '../data/types';
import { getState } from '../data/states';
import { esc, formatTime, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/business.css';

// The "Business news" map layer: business and economy stories from the site's own news file
// (stories.json, made by the news job; this layer only reads it). One square tile per state
// with the number of stories; stories not tied to one state are listed under the map.
// Headlines are shown exactly as the source wrote them, in the source's language, with the
// source's name and a link right next to each one (news session's rule).

/** Topics this layer shows. 'business' is added by the news job; 'economy' already exists. */
const TOPICS = new Set(['economy', 'business']);
/** At most this many "across India" stories under the map. */
const NATIONAL_MAX = 5;

type Tile = { code: string; stories: Story[]; x: number; y: number; el: SVGGElement };

export function isBusinessStory(s: Story): boolean {
  return TOPICS.has(s.topic as string);
}

/** Key, "across India" list and note under the map (shown while the layer is on). */
export function businessShell(lang: Lang): string {
  return `
      <div class="livemap__biz" hidden>
        <span class="livemap__bizhead">${esc(t('bizLayer', lang))}:</span>
        <ul>
          <li><svg viewBox="-8 -8 16 16" aria-hidden="true"><g class="biz">${tileGlyph('3')}</g></svg>${esc(t('bizKeyTile', lang))}</li>
        </ul>
        <div class="livemap__biznat"></div>
        <p class="livemap__biznote">${esc(t('bizNote', lang))}</p>
      </div>`;
}

function tileGlyph(n: string): string {
  return `<rect class="biz__box" x="-7" y="-7" width="14" height="14" rx="2.5"/><text class="biz__n" dy="0.36em" text-anchor="middle">${esc(n)}</text>`;
}

/** One story as a list item: headline (source language) and the source link right next to it. */
function storyItem(s: Story, lang: Lang): string {
  const textLang = s.lang ? ` lang="${esc(s.lang)}"` : '';
  const url = safeUrl(s.source.url);
  return `<li><span class="biz-h"${textLang}>${esc(pick(s.headline, lang))}</span>
    <a class="biz-src" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(s.source.name)} ↗</a>
    <time class="biz-time" datetime="${esc(s.updatedAt)}">${esc(formatTime(s.updatedAt, lang))}</time></li>`;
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
}) {
  const { section, svgEl, lang } = o;
  const group = svgEl.querySelector<SVGGElement>('.layer-business')!;
  const list = o.sample ? [] : o.stories.filter(isBusinessStory);

  // Stories with one state get a tile on that state; the rest are listed under the map.
  const byState = new Map<string, Story[]>();
  const national: Story[] = [];
  for (const s of list) {
    if (s.state && s.state !== 'national' && o.centreOf(s.state)) {
      const a = byState.get(s.state) ?? [];
      a.push(s);
      byState.set(s.state, a);
    } else national.push(s);
  }

  group.innerHTML = [...byState.entries()]
    .map(([code, ss]) => {
      const name = getState(code) ? pick(getState(code)!.name, lang) : code;
      return `<g class="biz" data-biz="${esc(code)}" display="none" tabindex="0" role="button"
        aria-label="${esc(`${name}: ${ss.length} ${t(ss.length === 1 ? 'bizOne' : 'bizMany', lang)}`)}">${tileGlyph(String(ss.length))}</g>`;
    })
    .join('');
  const els = group.querySelectorAll<SVGGElement>('.biz');
  const tiles: Tile[] = [...byState.entries()].map(([code, stories], i) => {
    const [x, y] = o.centreOf(code)!;
    return { code, stories, x, y, el: els[i] };
  });

  const nat = section.querySelector<HTMLElement>('.livemap__biznat')!;
  if (o.sample) nat.innerHTML = `<p class="livemap__bizempty">${esc(t('bizSample', lang))}</p>`;
  else if (!list.length) nat.innerHTML = `<p class="livemap__bizempty">${esc(t('bizNone', lang))}</p>`;
  else if (national.length)
    nat.innerHTML = `<p class="livemap__bizsub">${esc(t('bizNational', lang))}</p>
      <ul class="biz-list">${national.slice(0, NATIONAL_MAX).map((s) => storyItem(s, lang)).join('')}</ul>`;
  else nat.innerHTML = '';

  function sync() {
    section.querySelector<HTMLElement>('.livemap__biz')!.hidden = !layerOn.business;
  }

  /**
   * Before labels: tiles keep a fixed screen size and sit just above-right of the state's centre,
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
    const code = target.closest('.biz')?.getAttribute('data-biz');
    return code ? tiles.find((m) => m.code === code) : undefined;
  }

  function tip(target: Element): string {
    const m = tileOf(target);
    if (!m) return '';
    const st = getState(m.code);
    return `<strong>${esc(st ? pick(st.name, lang) : m.code)}</strong><span>${m.stories.length} ${esc(t(m.stories.length === 1 ? 'bizOne' : 'bizMany', lang))}</span>`;
  }

  /** Tap on a tile: the state's business stories, each with its source link. */
  function card(target: Element): { html: string; el: Element } | null {
    if (!layerOn.business) return null;
    const m = tileOf(target);
    if (!m) return null;
    const st = getState(m.code);
    return {
      el: m.el,
      html: `<button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
        <div class="pop__chips"><span>${esc(t('bizLayer', lang))}</span></div>
        <h3>${esc(st ? pick(st.name, lang) : m.code)}</h3>
        <ul class="biz-list biz-list--card">${m.stories.map((s) => storyItem(s, lang)).join('')}</ul>
        <p class="pop__note">${esc(t('bizNote', lang))}</p>`,
    };
  }

  return { sync, place, tip, card };
}
