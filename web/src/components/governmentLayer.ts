import type { Feature, Geometry } from 'geojson';
import type { GeoPath } from 'd3-geo';
import type { Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatDate, formatTime, safeUrl } from '../lib/html';
import { layerOn } from './mapLayers';
import '../styles/government.css';

// Government updates layer: recent official press releases and notices, placed on the state whose
// government issued them. Data: web/public/data/government.json, written by pipeline/government.mjs.
// Sources and their terms: docs/government-sources.md. English only (project rule 12).
//   - Headlines are shown exactly as the source wrote them, each with a link to the source.
//     We never write a summary of our own and never translate.
//   - Tripura often issues one release in several languages, each with its own headline that differs
//     only by a label such as "Eng PR #" or "Kokborok Press Release:". Those are grouped into one row:
//     one headline exactly as published (the English one if there is one), the other versions as small
//     links named with the source's own label (their full headline is the link's tooltip).
//   - Each state with a source gets a small purple "notice" icon (a page with a folded corner and a
//     count). States whose sources have nothing in the last 7 days get a hollow icon, so a visitor can
//     still see the sources were checked.
// liveMap.ts calls this file at a few marked spots ("government updates layer").

export type GovKind = 'press' | 'notice' | 'announcement';

export interface GovItem {
  id: string;
  source: string;
  /** State code of the government that issued it. */
  state: string;
  /** Which list it came from (older files have none: press). */
  kind?: GovKind;
  /** Headline exactly as the source wrote it. */
  title: string;
  url: string;
  /** Release date (YYYY-MM-DD, India date) as the source gives it. */
  date: string;
}

export interface GovSource {
  id: string;
  state: string;
  name: string;
  short: string;
  kind?: GovKind;
  url: string;
  terms: string;
  ok: boolean;
  error?: string;
  checkedAt: string;
  /** 'india' = read by the owner's computer in India, because the site refuses servers abroad. */
  via?: 'india';
  /** Date of the newest item on the source's list, even if older than the window. */
  latest?: string | null;
}

export interface GovData {
  sample: boolean;
  generatedAt: string;
  windowDays: number;
  sources: GovSource[];
  items: GovItem[];
}

const LANG: Lang = 'en';
const KIND_LIST: Record<GovKind, string> = { press: 'press releases', notice: 'notifications', announcement: 'announcements' };
const KIND_CHIP: Record<GovKind, string> = { press: '', notice: 'Notification', announcement: 'Announcement' };

let file: Promise<GovData> | null = null;
export function loadGovernment(): Promise<GovData> {
  file ??= fetch('./data/government.json', { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`government.json: ${r.status}`);
    return r.json() as Promise<GovData>;
  });
  file.catch(() => (file = null)); // allow a retry next time
  return file;
}

/** Today's date in India as YYYY-MM-DD. */
const indiaToday = (now = Date.now()) => new Date(now + 5.5 * 3600000).toISOString().slice(0, 10);

/** Items still inside the window (the job already filters; this keeps an open page honest). */
export function currentGov(d: GovData, now = Date.now()): GovItem[] {
  const cutoff = indiaToday(now - (d.windowDays - 1) * 86400000);
  return d.items.filter((i) => i.date >= cutoff);
}

const stateName = (code: string) => getState(code)?.name.en ?? code;

// ---------- grouping one release issued in several languages

/** The source's own language label at the start of a headline, e.g. "Eng PR #", "Kokborok Press Release :". */
const LABEL = /^\s*((?:eng(?:lish)?|kokborok|bengali|bangla|hindi)\s*(?:press\s*release|pr\b)\s*(?:#|:|-)?)\s*/i;

function splitLabel(title: string): { label: string | null; rest: string } {
  const m = title.match(LABEL);
  return m ? { label: m[1].replace(/\s*[:-]\s*$/, '').replace(/\s+(?=#)/g, ' ').trim(), rest: title.slice(m[0].length) } : { label: null, rest: title };
}
/** Grouping key: headline without the language label and the release number in brackets at the end. */
function groupKey(i: GovItem): string {
  return `${i.source}|${splitLabel(i.title).rest.replace(/\(\s*[\d\s/_-]+\)\s*$/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase()}`;
}

export interface GovRow {
  /** The item whose headline is shown (English version if there is one). */
  main: GovItem;
  /** Other language versions of the same release. */
  others: { item: GovItem; label: string }[];
}

/** Items (newest first) → rows, one per release; each row sits on the date of the version whose headline is shown. */
export function groupGov(items: GovItem[]): GovRow[] {
  const groups = new Map<string, GovItem[]>();
  for (const i of items) {
    const k = groupKey(i);
    groups.set(k, [...(groups.get(k) ?? []), i]);
  }
  return [...groups.values()].map((g) => {
    const eng = g.find((i) => /^eng/i.test(splitLabel(i.title).label ?? ''));
    const plain = g.find((i) => !splitLabel(i.title).label);
    const main = eng ?? plain ?? g[0];
    const others = g.filter((i) => i !== main).map((item) => ({ item, label: splitLabel(item.title).label ?? 'Other version' }));
    return { main, others };
  });
}

const link = (url: string, text: string, cls = '', title = '') =>
  `<a${cls ? ` class="${cls}"` : ''} href="${esc(safeUrl(url))}" target="_blank" rel="noopener noreferrer"${title ? ` title="${esc(title)}"` : ''}>${text}</a>`;

/** One release row: kind chip, exact headline linked, other language versions. */
function rowHtml(r: GovRow): string {
  const chip = KIND_CHIP[r.main.kind ?? 'press'];
  const others = r.others.length
    ? `<span class="govc__also">Also: ${r.others.map((o) => link(o.item.url, `${esc(o.label)} ↗`, '', o.item.title)).join(' · ')}</span>`
    : '';
  return `<li>${chip ? `<span class="govc__kind">${esc(chip)}</span>` : ''}${link(r.main.url, `${esc(r.main.title)} <span aria-hidden="true">↗</span>`, 'govc__t')}${others}</li>`;
}

/** Rows grouped under date headings (newest first). Also used outside the map (state page). */
export function govListHtml(items: GovItem[]): string {
  const days = new Map<string, GovRow[]>();
  for (const r of groupGov(items)) days.set(r.main.date, [...(days.get(r.main.date) ?? []), r]);
  return [...days]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([date, rows]) => `<h4 class="govc__day"><time datetime="${esc(date)}">${esc(formatDate(date, LANG))}</time></h4>
      <ul class="govc__list">${rows.map(rowHtml).join('')}</ul>`)
    .join('');
}

/** "meghalaya.gov.in: press releases ↗ · notifications ↗ (terms)" for one state's sources. */
function sitesHtml(srcs: GovSource[], withStatus: boolean): string {
  const sites = new Map<string, GovSource[]>();
  for (const s of srcs) sites.set(s.short, [...(sites.get(s.short) ?? []), s]);
  return [...sites]
    .map(([short, list]) => {
      const lists = list.map((s) => `${link(s.url, `${KIND_LIST[s.kind ?? 'press']} ↗`)}${withStatus && !s.ok ? ' <span class="livemap__govfail">(could not be read this time)</span>' : ''}`).join(', ');
      const latest = list.map((s) => s.latest ?? '').sort().slice(-1)[0];
      return `${esc(short)}: ${lists} (${link(list[0].terms, 'terms')})${withStatus && latest ? `, newest ${esc(formatDate(latest, LANG))}` : ''}`;
    })
    .join(' · ');
}

/** The notice icon, centred on 0,0, about 18 units tall: a page with a folded corner and three lines. */
function iconSvg(n: number): string {
  const count = n > 0
    ? `<g class="gov-ic__n" transform="translate(7,-8)"><rect x="${n > 9 ? -8 : -6}" y="-5.5" width="${n > 9 ? 16 : 12}" height="11" rx="5.5"></rect><text y="3.3">${n > 99 ? '99+' : n}</text></g>`
    : '';
  return `<path class="gov-ic__page" d="M-6.5 -9H3L7 -5V9H-6.5Z"></path>
    <path class="gov-ic__fold" d="M3 -9V-5H7"></path>
    <path class="gov-ic__lines" d="M-3.5 -2.5H4M-3.5 1H4M-3.5 4.5H1.5"></path>${count}`;
}

const countText = (n: number) => `${n} official ${n === 1 ? 'release' : 'releases'}, last 7 days`;

function popHtml(code: string, items: GovItem[], d: GovData): string {
  const srcs = d.sources.filter((s) => s.state === code);
  const latest = srcs.map((s) => s.latest ?? '').sort().slice(-1)[0];
  const list = items.length
    ? govListHtml(items)
    : `<p class="govc__none">Nothing in the last 7 days.${latest ? ` Newest: ${esc(formatDate(latest, LANG))}.` : ''}</p>`;
  const issuers = [...new Set(srcs.map((s) => s.name))];
  return `
    <button type="button" class="pop__close" aria-label="Close">×</button>
    <div class="pop__chips">
      <span class="govc__chip">Government updates</span>
      ${d.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}
    </div>
    <h3>${esc(stateName(code))}</h3>
    <p class="govc__note">Headlines exactly as the government published them. Tap one to open the official release.</p>
    <div class="govc">${list}</div>
    <div class="pop__meta">
      <span>Issued by: ${esc(issuers.join(', '))}</span>
      <span>${sitesHtml(srcs, false)}</span>
    </div>`;
}

/** Legend and source line under the map. */
export function governmentShell(_lang?: Lang): string {
  return `
      <div class="livemap__gov" hidden>
        <ul>
          <li><svg viewBox="-10 -12 22 22" aria-hidden="true"><g class="gov-ic">${iconSvg(3)}</g></svg>Official releases and notices in the last 7 days (number shown)</li>
          <li><svg viewBox="-10 -12 22 22" aria-hidden="true"><g class="gov-ic gov-ic--none">${iconSvg(0)}</g></svg>Sources checked, nothing in the last 7 days</li>
        </ul>
        <p class="livemap__govnote">Only states whose official press office lets websites reuse its releases without asking first, and that publish a list we can read, are shown. More states will be added as they allow it.</p>
        <p class="livemap__govsrc"></p>
      </div>`;
}

export interface GovernmentLayerContext {
  section: HTMLElement;
  /** The map's `<g class="layer-government">`. */
  group: SVGGElement;
  features: Feature<Geometry, { code: string }>[];
  path: GeoPath;
  /** Kept for the map's call; the site is English only. */
  lang?: Lang;
  /** Opens the map card with this HTML; `el` is marked as the active shape. */
  openPop: (html: string, el: Element | null) => void;
  /** Called after the layer is drawn, so the map sets the icon size for the current screen and zoom. */
  onDrawn: () => void;
}

export interface GovernmentLayer {
  /** Call when layers change: loads the file the first time the layer is switched on. */
  sync(): void;
  /** Keeps the icons the same size on screen at any zoom (scale = map units per screen pixel / zoom). */
  resize(scale: number): void;
  /** Handles a tap on the layer. Returns true if it did. */
  activate(target: Element): boolean;
  /** Hover text, or '' if the pointer is not on this layer. */
  tip(target: Element): string;
}

export function governmentLayer(ctx: GovernmentLayerContext): GovernmentLayer {
  const { section, group, features, path } = ctx;
  const panel = section.querySelector<HTMLElement>('.livemap__gov')!;
  const srcLine = panel.querySelector<HTMLElement>('.livemap__govsrc')!;
  let data: GovData | null = null;
  let byState = new Map<string, GovItem[]>();
  let requested = false;
  let lastScale = 1;
  /** Each icon's state centre in map units, before any nudge. */
  let spots: { el: SVGGElement; x: number; y: number }[] = [];

  /** Nearest two icons may come on screen, in pixels (an icon is about 26 px across). */
  const GAP_PX = 30;

  /**
   * Moves icons that would overlap on screen apart along the line between them, each by half of
   * what is missing, so Meghalaya and Tripura stay apart at India zoom on a phone. When zoomed in
   * far enough they need no nudge and sit on their state centres again.
   */
  function place() {
    const pos = spots.map((p) => ({ x: p.x, y: p.y }));
    const gap = GAP_PX * lastScale;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < pos.length; i++) {
        for (let j = i + 1; j < pos.length; j++) {
          let dx = pos[j].x - pos[i].x;
          let dy = pos[j].y - pos[i].y;
          let d = Math.hypot(dx, dy);
          if (d >= gap) continue;
          if (d < 1e-6) { dx = 1; dy = 0; d = 1; }
          const push = (gap - d) / 2;
          const ux = dx / d;
          const uy = dy / d;
          pos[i].x -= ux * push; pos[i].y -= uy * push;
          pos[j].x += ux * push; pos[j].y += uy * push;
        }
      }
    }
    spots.forEach((p, k) => p.el.setAttribute('transform', `translate(${pos[k].x.toFixed(1)},${pos[k].y.toFixed(1)})`));
  }

  /** Number of releases (language versions of one release count once). */
  const releases = (code: string) => groupGov(byState.get(code) ?? []).length;

  function draw(d: GovData) {
    const list = currentGov(d);
    byState = new Map();
    for (const s of d.sources) if (!byState.has(s.state)) byState.set(s.state, []);
    for (const i of list) byState.set(i.state, [...(byState.get(i.state) ?? []), i]);
    const out: string[] = [];
    for (const f of features) {
      const code = f.properties.code;
      if (!byState.has(code)) continue;
      const [x, y] = path.centroid(f);
      const n = releases(code);
      const label = `${stateName(code)}: ${countText(n)}`;
      // Drawn on the state's centre, nudged 6 px down so the internet layer's icon (18 px above the
      // centre) stays clear. Small states such as Tripura are only a few pixels wide at India zoom;
      // place() then moves icons that would overlap apart.
      out.push(`<g class="gov-ic${n ? '' : ' gov-ic--none'}" data-gov="${esc(code)}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})" tabindex="0" role="button" aria-label="${esc(label)}"><g class="gov-ic__s" transform="scale(${lastScale})"><g transform="translate(0,6)"><rect class="gov-ic__hit" x="-11" y="-14" width="26" height="26"></rect>${iconSvg(n)}</g></g></g>`);
    }
    group.innerHTML = out.join('');
    spots = [...group.querySelectorAll<SVGGElement>('.gov-ic')].map((el) => {
      const f = features.find((g) => g.properties.code === el.getAttribute('data-gov'))!;
      const [x, y] = path.centroid(f);
      return { el, x, y };
    });
    place();
    const states = [...new Set(d.sources.map((s) => s.state))];
    srcLine.innerHTML = `${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}Government updates: ${states
      .map((st) => `${esc(stateName(st))}: ${sitesHtml(d.sources.filter((s) => s.state === st), true)}`)
      .join(' · ')} · Checked ${esc(formatTime(d.generatedAt, LANG))}.`;
  }

  return {
    sync() {
      panel.hidden = !layerOn.government;
      if (!layerOn.government || requested) return;
      requested = true;
      srcLine.textContent = 'Loading government updates…';
      loadGovernment()
        .then((d) => {
          if (!section.isConnected) return;
          data = d;
          draw(d);
          ctx.onDrawn(); // icons start at scale 1; the map's next update gives them their screen size
        })
        .catch((err) => {
          console.error(err);
          requested = false;
          srcLine.textContent = 'Government updates could not be loaded.';
        });
    },
    resize(scale) {
      lastScale = scale;
      group.querySelectorAll('.gov-ic__s').forEach((el) => el.setAttribute('transform', `scale(${scale})`));
      place();
    },
    activate(target) {
      const el = target.closest('[data-gov]');
      if (!el || !data) return false;
      const code = el.getAttribute('data-gov')!;
      const items = byState.get(code);
      if (!items) return false;
      ctx.openPop(popHtml(code, items, data), el);
      return true;
    },
    tip(target) {
      const code = target.closest('[data-gov]')?.getAttribute('data-gov');
      if (!code || !byState.has(code)) return '';
      return `<strong>${esc(stateName(code))}</strong><span>Government updates: ${esc(countText(releases(code)))}</span>`;
    },
  };
}

// ---------- outside the map: state page panel and search results (government updates layer)

/** State page: the state's official releases from the last 7 days. Hidden when the state has no source. */
export function fillGovStateDash(root: HTMLElement): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-gov]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadGovernment()
    .then((d) => {
      if (!panel.isConnected) return;
      const srcs = d.sources.filter((s) => s.state === code);
      if (!srcs.length) return; // no allowed source for this state: the panel stays hidden
      const items = currentGov(d).filter((i) => i.state === code);
      const n = groupGov(items).length;
      const latest = srcs.map((s) => s.latest ?? '').sort().slice(-1)[0];
      panel.innerHTML = `
        <header class="panel__head"><h2 id="sd-gov">Government updates, last 7 days</h2>
          <span class="wpanel__count">${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${n}</span></header>
        <div class="panel__body gov-sd">
          ${items.length ? `<div class="govc">${govListHtml(items)}</div>` : `<p class="govc__none">Nothing in the last 7 days.${latest ? ` Newest: ${esc(formatDate(latest, LANG))}.` : ''}</p>`}
          <p class="sdash__note">Headlines exactly as the government published them; each links to the official release.</p>
          <p class="sdash__src">${sitesHtml(srcs, true)} · Checked ${esc(formatTime(d.generatedAt, LANG))}</p>
          <button type="button" class="wpanel__map" data-action="show-government">Show on the map →</button>
        </div>`;
      panel.hidden = false;
    })
    .catch((err) => console.error(err));
}

/** Search page: official releases whose headline (or state) has every word of the query. */
export function fillGovSearch(root: HTMLElement, query: string): void {
  const box = root.querySelector<HTMLElement>('[data-search-gov]');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!box || !words.length) return;
  loadGovernment()
    .then((d) => {
      if (!box.isConnected) return;
      const hits = currentGov(d).filter((i) => {
        const hay = `${i.title} ${stateName(i.state)}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      });
      if (!hits.length) return;
      const states = [...new Set(hits.map((i) => i.state))];
      box.innerHTML = `
        <h2 class="section-title">Government updates · ${groupGov(hits).length}</h2>
        <div class="gov-search">${states
          .map((st) => `<section class="gov-search__state"><h3><a href="#/state/${esc(st)}">${esc(stateName(st))}</a></h3>
            <div class="govc">${govListHtml(hits.filter((i) => i.state === st))}</div></section>`)
          .join('')}</div>
        <p class="sdash__note">Official releases from the last 7 days, headlines exactly as published.</p>`;
      box.hidden = false;
    })
    .catch((err) => console.error(err));
}
