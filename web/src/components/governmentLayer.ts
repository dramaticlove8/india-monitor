import type { Feature, Geometry } from 'geojson';
import type { GeoPath } from 'd3-geo';
import type { Bilingual, Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatDate, formatTime, safeUrl } from '../lib/html';
import { pick } from '../lib/i18n';
import { MAP_LAYERS, layerOn } from './mapLayers';
import '../styles/government.css';

// Government updates layer: recent official press releases, placed on the state whose government
// issued them. Data: web/public/data/government.json, written by pipeline/government.mjs.
// Sources and their terms: docs/government-sources.md.
//   - Headlines are shown exactly as the source wrote them, each with a link to the source.
//     We never write a summary of our own and never translate.
//   - Each state with a source gets a small purple "notice" icon (a page with a folded corner and a
//     count). States whose source has nothing in the last 7 days get a hollow icon, so a visitor can
//     still see the source was checked.
// liveMap.ts calls this file at a few marked spots ("government updates layer").

export interface GovItem {
  id: string;
  source: string;
  /** State code of the government that issued it. */
  state: string;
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
  url: string;
  terms: string;
  ok: boolean;
  error?: string;
  checkedAt: string;
  /** Date of the newest release on the source's list, even if older than the window. */
  latest?: string | null;
}

export interface GovData {
  sample: boolean;
  generatedAt: string;
  windowDays: number;
  sources: GovSource[];
  items: GovItem[];
}

// This layer's words (kept here so the shared i18n file is not touched).
const S = {
  loading: { en: 'Loading government updates…', hi: 'सरकारी सूचनाएं लोड हो रही हैं…' },
  loadError: { en: 'Government updates could not be loaded.', hi: 'सरकारी सूचनाएं लोड नहीं हो सकीं।' },
  keyNew: { en: 'Press releases in the last 7 days (number shown)', hi: 'पिछले 7 दिनों की प्रेस विज्ञप्तियां (संख्या दिखाई गई है)' },
  keyNone: { en: 'Source checked, nothing in the last 7 days', hi: 'स्रोत देखा गया, पिछले 7 दिनों में कुछ नहीं' },
  only: {
    en: 'Only states whose official press office lets websites reuse its releases without asking first, and that publish a list we can read, are shown. More states will be added as they allow it.',
    hi: 'सिर्फ़ वे राज्य दिखाए गए हैं जिनका आधिकारिक प्रेस कार्यालय वेबसाइटों को बिना पूछे अपनी विज्ञप्तियां दोबारा दिखाने देता है और जिनकी सूची हम पढ़ सकते हैं। अनुमति मिलने पर और राज्य जोड़े जाएंगे।',
  },
  sources: { en: 'Government updates', hi: 'सरकारी सूचनाएं' },
  terms: { en: 'terms', hi: 'शर्तें' },
  newest: { en: 'newest release', hi: 'सबसे नई विज्ञप्ति' },
  notChecked: { en: '(could not be read this time)', hi: '(इस बार पढ़ा नहीं जा सका)' },
  updated: { en: 'Checked', hi: 'जांचा गया' },
  asIssued: {
    en: 'Headlines exactly as the government published them. Tap one to open the official release.',
    hi: 'शीर्षक ठीक वैसे ही जैसे सरकार ने जारी किए। आधिकारिक विज्ञप्ति खोलने के लिए शीर्षक पर टैप करें।',
  },
  notTranslated: { en: '', hi: 'शीर्षक स्रोत की भाषा में हैं, अनुवाद नहीं किया गया।' },
  noneRecent: { en: 'No press release in the last 7 days.', hi: 'पिछले 7 दिनों में कोई प्रेस विज्ञप्ति नहीं।' },
  issuedBy: { en: 'Issued by', hi: 'जारीकर्ता' },
  releases: { en: 'press releases, last 7 days', hi: 'प्रेस विज्ञप्तियां, पिछले 7 दिन' },
  releaseOne: { en: 'press release, last 7 days', hi: 'प्रेस विज्ञप्ति, पिछले 7 दिन' },
  allReleases: { en: 'All releases', hi: 'सभी विज्ञप्तियां' },
} satisfies Record<string, Bilingual>;
const w = (k: keyof typeof S, lang: Lang) => pick(S[k], lang);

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
function current(d: GovData, now = Date.now()): GovItem[] {
  const cutoff = indiaToday(now - (d.windowDays - 1) * 86400000);
  return d.items.filter((i) => i.date >= cutoff);
}

const stateName = (code: string, lang: Lang) => {
  const s = getState(code);
  return s ? pick(s.name, lang) : code;
};

/** The notice icon, centred on 0,0, about 18 units tall: a page with a folded corner and three lines. */
function iconSvg(n: number): string {
  const count = n > 0
    ? `<g class="gov-ic__n" transform="translate(7,-8)"><rect x="${n > 9 ? -8 : -6}" y="-5.5" width="${n > 9 ? 16 : 12}" height="11" rx="5.5"></rect><text y="3.3">${n > 99 ? '99+' : n}</text></g>`
    : '';
  return `<path class="gov-ic__page" d="M-6.5 -9H3L7 -5V9H-6.5Z"></path>
    <path class="gov-ic__fold" d="M3 -9V-5H7"></path>
    <path class="gov-ic__lines" d="M-3.5 -2.5H4M-3.5 1H4M-3.5 4.5H1.5"></path>${count}`;
}

function sourceLink(src: GovSource | undefined): string {
  return src ? `<a href="${esc(safeUrl(src.url))}" target="_blank" rel="noopener noreferrer">${esc(src.short)} ↗</a>` : '';
}

function popHtml(code: string, items: GovItem[], d: GovData, lang: Lang): string {
  const srcs = d.sources.filter((s) => s.state === code);
  // Grouped by release date (items are already newest first).
  const days = new Map<string, GovItem[]>();
  for (const i of items) days.set(i.date, [...(days.get(i.date) ?? []), i]);
  const list = items.length
    ? [...days]
        .map(([date, day]) => `<h4 class="govc__day"><time datetime="${esc(date)}">${esc(formatDate(date, lang))}</time></h4>
          <ul class="govc__list">${day
            .map((i) => `<li><a class="govc__t" href="${esc(safeUrl(i.url))}" target="_blank" rel="noopener noreferrer">${esc(i.title)} <span aria-hidden="true">↗</span></a></li>`)
            .join('')}</ul>`)
        .join('')
    : `<p class="govc__none">${esc(w('noneRecent', lang))}${srcs.map((s) => (s.latest ? ` ${esc(w('newest', lang))}: ${esc(formatDate(s.latest, lang))}${lang === 'hi' ? '।' : '.'}` : '')).join('')}</p>`;
  const note = [w('asIssued', lang), w('notTranslated', lang)].filter(Boolean).join(' ');
  return `
    <button type="button" class="pop__close" aria-label="${esc(lang === 'hi' ? 'बंद करें' : 'Close')}">×</button>
    <div class="pop__chips">
      <span class="govc__chip">${esc(pick(MAP_LAYERS.find((l) => l.id === 'government')!.name, lang))}</span>
      ${d.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}
    </div>
    <h3>${esc(stateName(code, lang))}</h3>
    <p class="govc__note">${esc(note)}</p>
    <div class="govc">${list}</div>
    <div class="pop__meta">
      ${srcs.map((s) => `<span>${esc(w('issuedBy', lang))}: ${esc(s.name)}</span> <a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(w('allReleases', lang))} ↗</a>`).join('')}
    </div>`;
}

/** Legend and source line under the map. */
export function governmentShell(lang: Lang): string {
  return `
      <div class="livemap__gov" hidden>
        <ul>
          <li><svg viewBox="-10 -12 22 22" aria-hidden="true"><g class="gov-ic">${iconSvg(3)}</g></svg>${esc(w('keyNew', lang))}</li>
          <li><svg viewBox="-10 -12 22 22" aria-hidden="true"><g class="gov-ic gov-ic--none">${iconSvg(0)}</g></svg>${esc(w('keyNone', lang))}</li>
        </ul>
        <p class="livemap__govnote">${esc(w('only', lang))}</p>
        <p class="livemap__govsrc"></p>
      </div>`;
}

export interface GovernmentLayerContext {
  section: HTMLElement;
  /** The map's `<g class="layer-government">`. */
  group: SVGGElement;
  features: Feature<Geometry, { code: string }>[];
  path: GeoPath;
  lang: Lang;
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
  const { section, group, features, path, lang } = ctx;
  const panel = section.querySelector<HTMLElement>('.livemap__gov')!;
  const srcLine = panel.querySelector<HTMLElement>('.livemap__govsrc')!;
  let data: GovData | null = null;
  let byState = new Map<string, GovItem[]>();
  let requested = false;
  let lastScale = 1;

  function draw(d: GovData) {
    const list = current(d);
    byState = new Map();
    for (const s of d.sources) if (!byState.has(s.state)) byState.set(s.state, []);
    for (const i of list) byState.set(i.state, [...(byState.get(i.state) ?? []), i]);
    const out: string[] = [];
    for (const f of features) {
      const code = f.properties.code;
      const items = byState.get(code);
      if (!items) continue;
      const [x, y] = path.centroid(f);
      const n = items.length;
      const label = `${stateName(code, lang)}: ${n} ${w(n === 1 ? 'releaseOne' : 'releases', lang)}`;
      // Drawn on the state's centre, nudged 6 px down so the internet layer's icon (18 px above the
      // centre) stays clear. Small states such as Tripura are only a few pixels wide at India zoom.
      out.push(`<g class="gov-ic${n ? '' : ' gov-ic--none'}" data-gov="${esc(code)}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})" tabindex="0" role="button" aria-label="${esc(label)}"><g class="gov-ic__s" transform="scale(${lastScale})"><g transform="translate(0,6)"><rect class="gov-ic__hit" x="-11" y="-14" width="26" height="26"></rect>${iconSvg(n)}</g></g></g>`);
    }
    group.innerHTML = out.join('');
    const srcs = d.sources.map((s) =>
      `${sourceLink(s)} (<a href="${esc(safeUrl(s.terms))}" target="_blank" rel="noopener noreferrer">${esc(w('terms', lang))}</a>)${s.latest ? `, ${esc(w('newest', lang))} ${esc(formatDate(s.latest, lang))}` : ''}${s.ok ? '' : ` <span class="livemap__govfail">${esc(w('notChecked', lang))}</span>`}`);
    srcLine.innerHTML = `${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(w('sources', lang))}: ${srcs.join(' · ')} · ${esc(w('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}${lang === 'hi' ? '।' : '.'}`;
  }

  return {
    sync() {
      panel.hidden = !layerOn.government;
      if (!layerOn.government || requested) return;
      requested = true;
      srcLine.textContent = w('loading', lang);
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
          srcLine.textContent = w('loadError', lang);
        });
    },
    resize(scale) {
      lastScale = scale;
      group.querySelectorAll('.gov-ic__s').forEach((el) => el.setAttribute('transform', `scale(${scale})`));
    },
    activate(target) {
      const el = target.closest('[data-gov]');
      if (!el || !data) return false;
      const code = el.getAttribute('data-gov')!;
      const items = byState.get(code);
      if (!items) return false;
      ctx.openPop(popHtml(code, items, data, lang), el);
      return true;
    },
    tip(target) {
      const code = target.closest('[data-gov]')?.getAttribute('data-gov');
      const items = code ? byState.get(code) : undefined;
      if (!code || !items) return '';
      const n = items.length;
      return `<strong>${esc(stateName(code, lang))}</strong><span>${esc(pick(MAP_LAYERS.find((l) => l.id === 'government')!.name, lang))}: ${n} ${esc(w(n === 1 ? 'releaseOne' : 'releases', lang))}</span>`;
    },
  };
}
