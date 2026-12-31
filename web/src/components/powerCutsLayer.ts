import type { Feature, Geometry } from 'geojson';
import type { GeoPath } from 'd3-geo';
import type { Lang, Story } from '../data/types';
import { getState } from '../data/states';
import { esc, formatDate, formatTime, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import { layerOn } from './mapLayers';
import '../styles/power.css';

// The "Power cuts" map layer: yesterday's electricity shortage in each state, as the states
// reported it to the Ministry of Power (Vidyut PRAVAH), from public/data/power.json
// (written once a day by pipeline/power.mjs on the owner's computer, see power-local.mjs).
//   - States with a shortage are filled with a yellow dot screen, denser for a bigger
//     shortage (as % of what was needed). Visitors choose the measure in the key: at peak
//     demand (MW) or over the whole day (MU). Dots, not a flat fill, so the layer still reads
//     where it overlaps the Internet layer's shading.
//   - A small badge (bolt + %) sits in the state when there is room for it; it never
//     covers another marker or a name (place() runs after all names).
//   - The key under the map has the All India figures, the biggest shortages and the credit.
//   - The tap card has the day's figures, the last 30 days as small bars (days the job could
//     not read are gaps), and news stories about power cuts in that state from our news sources.
//   - Figures more than 2 days old are faded and marked as old.
//   - State pages get a panel with the same figures (fillPowerCutsStateDash).
// We never say where in the state, for how long, or why: the source does not say.
// The file is fetched only when the visitor first switches the layer on (or opens a state page).
// liveMap.ts calls sync() when layers change, place() after names, and tip()/card().

export interface PowerState {
  code: string;
  peakMW: number;
  peakPct: number;
  energyMU: number;
  energyPct: number;
  url: string;
}

/** [peak MW, peak %, energy MU, energy %] */
type Row = [number, number, number, number];

export interface PowerData {
  sample: boolean;
  generatedAt: string;
  /** The day the figures are for (India date, YYYY-MM-DD). */
  forDate: string;
  complete: boolean;
  source: { name: string; url: string; note: string };
  india: { peakMW: number; peakPct: number; energyMU: number; energyPct: number };
  /** States and UTs with no figures at Vidyut PRAVAH. */
  noPage: string[];
  failed: string[];
  states: PowerState[];
  /** The last 30 days, newest first (missing in files written before 29 Dec 2026). */
  history?: { d: string; india: Row; s: Record<string, Row> }[];
  /** Every figure equals the last day read before it: the source may not have updated. */
  sameAsDayBefore?: boolean;
  /** The first day of that run of identical days (files from 31 Dec 2026 on). */
  sameSince?: string | null;
}

/** What the shading measures: shortage at peak demand, or energy not supplied over the day. */
type Measure = 'peak' | 'day';
let measure: Measure = 'peak';

type Tier = 'high' | 'mid' | 'low' | 'energy';
const TIERS: Record<Measure, Tier[]> = { peak: ['high', 'mid', 'low', 'energy'], day: ['high', 'mid', 'low'] };
const TIER_KEY = {
  peak: { high: 'pwKeyHigh', mid: 'pwKeyMid', low: 'pwKeyLow', energy: 'pwKeyEnergy' },
  day: { high: 'pwKeyHighDay', mid: 'pwKeyMidDay', low: 'pwKeyLowDay', energy: 'pwKeyLowDay' },
} as const;

const pctTier = (p: number): Tier => (p >= 3 ? 'high' : p >= 1 ? 'mid' : 'low');
/** null = no shortage reported. */
function tierOf(s: Pick<PowerState, 'peakMW' | 'peakPct' | 'energyMU' | 'energyPct'>, m: Measure = measure): Tier | null {
  if (m === 'day') {
    if (s.energyMU > 0 || s.energyPct > 0) return pctTier(s.energyPct);
    return s.peakMW > 0 || s.peakPct > 0 ? 'low' : null;
  }
  if (s.peakMW > 0 || s.peakPct > 0) return pctTier(s.peakPct);
  return s.energyMU > 0 ? 'energy' : null;
}
/** The % that ranks and labels a state under the current measure. */
const share = (s: PowerState, m: Measure = measure) => (m === 'day' ? s.energyPct : s.peakPct);

type Box = [number, number, number, number];
/** The map's box grid (liveMap.ts BoxGrid). */
interface Boxes {
  hits(x0: number, y0: number, x1: number, y1: number): boolean;
  add(x0: number, y0: number, x1: number, y1: number): void;
}

const BADGE_H = 16;
const num = (v: number, lang: Lang, d = 0) =>
  v.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', { maximumFractionDigits: d, minimumFractionDigits: d });
const pct = (v: number, lang: Lang) => `${num(v, lang, v < 10 ? 1 : 0)} %`;
const mu = (v: number, lang: Lang) => `${num(v, lang, v < 10 ? 1 : 0)} MU`;
const stateName = (code: string, lang: Lang) => {
  const s = getState(code);
  return s ? pick(s.name, lang) : code;
};
const istToday = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
const dayBefore = (ymd: string) => new Date(Date.parse(`${ymd}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
/** "27 Dec 2026 (yesterday)" when the figures are for yesterday, India time. */
function dayText(d: PowerData, lang: Lang): string {
  return `${formatDate(d.forDate, lang)}${dayBefore(istToday()) === d.forDate ? ` (${t('pwYesterday', lang)})` : ''}`;
}
const isOld = (d: PowerData) => Date.now() - Date.parse(`${d.forDate}T23:59:59+05:30`) > 2 * 86400000;

/** The bolt drawn in badges and the key, centred on 0,0, about 10 units tall. */
const BOLT = '<path class="pw-bolt" d="M1.2 -5.2L-3.2 0.8H-0.2L-1.2 5.2L3.2 -0.8H0.2Z"/>';

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(s: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return s.length * 6;
  measureCtx.font = '700 10px system-ui, sans-serif';
  return measureCtx.measureText(s).width;
}

let file: Promise<PowerData> | null = null;
function loadPower(): Promise<PowerData> {
  file ??= fetch('./data/power.json', { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`power.json: ${r.status}`);
    return r.json() as Promise<PowerData>;
  });
  file.catch(() => (file = null)); // allow a retry next time
  return file;
}

// ---------- the last 30 days

/** One entry per day from the oldest kept day to the figures' day; null where the job could not read. */
function days(d: PowerData, code: string | null): { d: string; r: Row | null }[] {
  const hist = d.history ?? [];
  const byDay = new Map(hist.map((h) => [h.d, code ? h.s[code] ?? null : h.india]));
  if (!hist.length) return [];
  const out: { d: string; r: Row | null }[] = [];
  const oldest = hist[hist.length - 1].d;
  for (let day = d.forDate; day >= oldest && out.length < 30; day = dayBefore(day)) out.push({ d: day, r: byDay.get(day) ?? null });
  return out.reverse();
}

/** Small bar chart of the last 30 days for the current measure (gaps = no figures), plus a summary line. */
function trendHtml(d: PowerData, code: string | null, lang: Lang): string {
  const list = days(d, code);
  const known = list.filter((x) => x.r);
  if (known.length < 2) return '';
  const val = (r: Row) => (measure === 'day' ? r[3] : r[1]);
  const short = known.filter((x) => (measure === 'day' ? x.r![2] > 0 || x.r![3] > 0 : x.r![0] > 0 || x.r![1] > 0));
  const top = Math.max(1, ...known.map((x) => val(x.r!)));
  const W = 4;
  const H = 28;
  const bars = list.map((x, i) => {
    const xPos = i * (W + 1);
    if (!x.r) return `<rect class="pw-tr__gap" x="${xPos}" y="${H - 2}" width="${W}" height="2"><title>${esc(formatDate(x.d, lang))}: ${esc(t('pwTrendGap', lang))}</title></rect>`;
    const v = val(x.r);
    const h = v > 0 ? Math.max(2, (v / top) * H) : 1;
    const tr = tierOf({ peakMW: x.r[0], peakPct: x.r[1], energyMU: x.r[2], energyPct: x.r[3] }) ?? 'none';
    return `<rect class="pw-tr__bar pw-tr__bar--${tr}" x="${xPos}" y="${(H - h).toFixed(1)}" width="${W}" height="${h.toFixed(1)}"><title>${esc(formatDate(x.d, lang))}: ${esc(pct(v, lang))}</title></rect>`;
  });
  const width = list.length * (W + 1) - 1;
  const best = known.reduce((a, b) => (val(b.r!) >= val(a.r!) ? b : a)); // the newest day wins a tie
  const summary = t(measure === 'day' ? 'pwTrendDay' : 'pwTrendPeak', lang)
    .replace('{n}', num(short.length, lang))
    .replace('{m}', num(known.length, lang));
  const highest = val(best.r!) > 0 ? ` ${t('pwTrendTop', lang).replace('{p}', pct(val(best.r!), lang)).replace('{d}', formatDate(best.d, lang))}` : '';
  return `
    <div class="pw-tr">
      <svg class="pw-tr__svg" viewBox="0 0 ${width} ${H}" width="${width}" height="${H}" role="img" aria-label="${esc(summary)}">${bars.join('')}</svg>
      <p class="pw-tr__txt">${esc(summary + highest)}</p>
    </div>`;
}

// ---------- power cuts in the news (stories.json, from our checked news sources)

const NEWS_WORDS = /\b(power cuts?|power outages?|power shortages?|electricity (cuts?|outages?|shortages?|crisis)|load[- ]?shedding|blackouts?|powercuts?|without (power|electricity)|power supply (disrupted|hit|cut))\b/i;
/** Real stories (never SAMPLE ones) in this state whose headline or summary is about power cuts, newest first. */
function powerNews(stories: Story[], code: string): Story[] {
  return stories
    .filter((s) => s.state === code && NEWS_WORDS.test(`${s.headline.en} ${s.summary.en}`))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 3);
}
function newsHtml(list: Story[], lang: Lang): string {
  if (!list.length) return '';
  return `
    <div class="pw-news">
      <strong>${esc(t('pwNewsHead', lang))}</strong>
      <ul>${list.map((s) => `<li><a href="${esc(safeUrl(s.source.url))}" target="_blank" rel="noopener noreferrer">${esc(s.headline.en)} ↗</a>
        <span>${esc(s.source.name)} · ${esc(formatTime(s.updatedAt, lang))}</span></li>`).join('')}</ul>
      <p class="pw-news__note">${esc(t('pwNewsNote', lang))}</p>
    </div>`;
}

// ---------- shared pieces of the card and the state panel

function figuresHtml(s: PowerState, lang: Lang): string {
  return `
      <dl class="pw-figs">
        <dt>${esc(t('pwPeak', lang))}</dt>
        <dd><b>${esc(num(s.peakMW, lang))} MW</b> · ${esc(t('pwOfNeed', lang).replace('{p}', pct(s.peakPct, lang)))}</dd>
        <dt>${esc(t('pwEnergy', lang))}</dt>
        <dd><b>${esc(num(s.energyMU, lang, 2))} MU</b> · ${esc(t('pwOfNeed', lang).replace('{p}', pct(s.energyPct, lang)))}</dd>
      </dl>`;
}
type Day = NonNullable<PowerData['history']>[number];
/** Two days read have the same figures: All India and every state with figures on both. */
function sameDay(a: Day, b: Day): boolean {
  const eq = (x?: Row, y?: Row) => !!x && !!y && x.every((v, i) => v === y[i]);
  const common = Object.keys(a.s).filter((c) => b.s[c]);
  return eq(a.india, b.india) && common.length > 0 && common.every((c) => eq(a.s[c], b.s[c]));
}
/**
 * How many days read in a row, ending with the newest, have exactly the same figures, and the
 * first of them. Worked out from the history, so a missed day in between does not hide it.
 */
function sameRun(d: PowerData): { days: number; since: string } | null {
  const h = d.history ?? [];
  if (h.length < 2) return d.sameAsDayBefore ? { days: 2, since: dayBefore(d.forDate) } : null;
  let i = 0;
  while (h[i + 1] && sameDay(h[i], h[i + 1])) i++;
  return i > 0 ? { days: i + 1, since: h[i].d } : null;
}
function sameText(d: PowerData, lang: Lang): string {
  const run = sameRun(d);
  if (!run) return '';
  return t('pwSame', lang).replace('{n}', String(run.days)).replace('{d}', formatDate(run.since, lang));
}
/** The repeated-figures note, for a state only if it had figures on the day read before. */
function sameNote(d: PowerData, code: string, lang: Lang): string {
  const text = sameText(d, lang);
  if (!text || !d.history?.[1]?.s[code]) return '';
  return `<p class="pw-old-note">${esc(text)}</p>`;
}
const creditText = (lang: Lang) => `${t('pwSource', lang)}: ${t('pwCredit', lang)}`;

/** Key, note and source under the map (shown while the layer is on). */
export function powerShell(lang: Lang): string {
  return `
      <div class="livemap__pw" hidden>
        <span class="livemap__pwhead">${esc(t('pwHead', lang))}</span>
        <div class="livemap__pwmeasure" role="group" aria-label="${esc(t('pwMeasure', lang))}">
          <span>${esc(t('pwMeasure', lang))}:</span>
          <button type="button" data-pw-measure="peak" aria-pressed="${measure === 'peak'}">${esc(t('pwMeasurePeak', lang))}</button>
          <button type="button" data-pw-measure="day" aria-pressed="${measure === 'day'}">${esc(t('pwMeasureDay', lang))}</button>
        </div>
        <ul class="livemap__pwkey">${keyItems(lang)}</ul>
        <div class="livemap__pwbody"><p class="livemap__pwnote">${esc(t('pwLoading', lang))}</p></div>
        <p class="livemap__pwnote">${esc(t('pwNote', lang))}</p>
        <p class="livemap__pwsrc"></p>
      </div>`;
}
function keyItems(lang: Lang): string {
  return TIERS[measure]
    .map((tr) => `<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="pw-key pw-key--${tr}" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(t(TIER_KEY[measure][tr], lang))}</li>`)
    .join('');
}

export function createPowerLayer(o: {
  section: HTMLElement;
  svgEl: SVGSVGElement;
  features: Feature<Geometry, { code: string }>[];
  path: GeoPath;
  lang: Lang;
  /** stories.json, for power cuts in the news (SAMPLE stories are never used). */
  stories: Story[];
  storiesSample: boolean;
  /** Called when the layer is drawn, so the map places the badges. */
  redraw: () => void;
  /** Opens the map card with this HTML; `el` is marked as the active shape. */
  openPop: (html: string, el: Element | null) => void;
}) {
  const { section, svgEl, features, path, lang } = o;
  const stories = o.storiesSample ? [] : o.stories;
  const group = svgEl.querySelector<SVGGElement>('.layer-power')!;
  const panel = section.querySelector<HTMLElement>('.livemap__pw')!;
  const body = panel.querySelector<HTMLElement>('.livemap__pwbody')!;
  const keyEl = panel.querySelector<HTMLElement>('.livemap__pwkey')!;
  const srcEl = panel.querySelector<HTMLElement>('.livemap__pwsrc')!;
  let data: PowerData | null = null;
  let byCode = new Map<string, PowerState>();
  let requested = false;
  type Badge = { s: PowerState; el: SVGGElement; x: number; y: number; w: number };
  let badges: Badge[] = [];

  function credit(d: PowerData): string {
    return `${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(t('pwSource', lang))}:
      <a href="${esc(safeUrl(d.source.url))}" target="_blank" rel="noopener noreferrer">${esc(t('pwCredit', lang))} ↗</a>
      · ${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}`.replace(/\s+/g, ' ');
  }

  function draw(d: PowerData) {
    byCode = new Map(d.states.map((s) => [s.code, s]));
    const shapes: string[] = [];
    const marks: string[] = [];
    for (const f of features) {
      const s = byCode.get(f.properties.code);
      const tr = s ? tierOf(s) : null;
      if (!s || !tr) continue;
      const name = stateName(s.code, lang);
      const label = measure === 'day'
        ? `${name}: ${t('pwEnergy', lang)} ${mu(s.energyMU, lang)} (${pct(s.energyPct, lang)})`
        : `${name}: ${t('pwPeak', lang)} ${num(s.peakMW, lang)} MW (${pct(s.peakPct, lang)})`;
      shapes.push(`<path class="pw-st pw-st--${tr}" d="${path(f) ?? ''}" data-pw="${esc(s.code)}" tabindex="0" role="button" aria-label="${esc(label)}"></path>`);
      const [x, y] = path.centroid(f);
      const text = tr === 'energy' ? mu(s.energyMU, lang) : pct(share(s), lang);
      marks.push(`<g class="pw-b pw-b--${tr}" data-pw="${esc(s.code)}" data-x="${x.toFixed(1)}" data-y="${y.toFixed(1)}" data-w="${(textWidth(text) + 20).toFixed(0)}" display="none" aria-hidden="true">
        <rect class="pw-b__bg" y="${-BADGE_H / 2}" height="${BADGE_H}" rx="${BADGE_H / 2}"></rect>
        <g transform="translate(8,0)">${BOLT}</g><text class="pw-b__t" x="15" dy="0.35em">${esc(text)}</text></g>`);
    }
    // Two dot screens per tier: the dot spacing (in map units) gives the shade.
    const dots = (id: string, gap: number, r: number) =>
      `<pattern id="${id}" width="${gap}" height="${gap}" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="${gap / 2}" cy="${gap / 2}" r="${r}" class="pw-dot"></circle></pattern>`;
    group.innerHTML = `
      <defs>${dots('pw-dots-high', 3.2, 1.25)}${dots('pw-dots-mid', 4.2, 1.1)}${dots('pw-dots-low', 5.4, 0.95)}${dots('pw-dots-energy', 6.5, 0.8)}</defs>
      <g class="pw-shapes">${shapes.join('')}</g>
      <g class="pw-badges">${marks.join('')}</g>`;
    // Old figures: faded, so nobody reads them as today's.
    group.classList.toggle('pw-old', isOld(d));
    badges = [...group.querySelectorAll<SVGGElement>('.pw-b')].map((el) => {
      const w = Number(el.dataset.w);
      el.querySelector('rect')!.setAttribute('width', String(w));
      el.querySelector('rect')!.setAttribute('x', '0');
      return { s: byCode.get(el.dataset.pw!)!, el, x: Number(el.dataset.x), y: Number(el.dataset.y), w };
    });
    // Biggest shortage first, so it wins the room.
    badges.sort((a, b) => share(b.s) - share(a.s) || b.s.energyPct - a.s.energyPct);
    keyEl.innerHTML = keyItems(lang);
    panel.querySelectorAll<HTMLButtonElement>('[data-pw-measure]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pwMeasure === measure)));
    body.innerHTML = bodyHtml(d);
    srcEl.innerHTML = credit(d);
  }

  function bodyHtml(d: PowerData): string {
    const short = d.states.filter((s) => tierOf(s)).sort((a, b) => share(b) - share(a) || b.energyMU - a.energyMU);
    const none = d.states.filter((s) => !tierOf(s));
    const parts: string[] = [];
    parts.push(`<p class="livemap__pwday"><strong>${esc(t('pwFor', lang))}:</strong> ${esc(dayText(d, lang))}${isOld(d) ? ` <span class="livemap__pwold">${esc(t('pwOld', lang))}</span>` : ''}</p>`);
    const same = sameText(d, lang);
    if (same) parts.push(`<p class="livemap__pwold">${esc(same)}</p>`);
    parts.push(`<p class="livemap__pwindia"><strong>${esc(t('pwIndia', lang))}:</strong>
      ${esc(t('pwPeak', lang))} <b>${esc(num(d.india.peakMW, lang))} MW</b> (${esc(pct(d.india.peakPct, lang))}) ·
      ${esc(t('pwEnergy', lang))} <b>${esc(mu(d.india.energyMU, lang))}</b> (${esc(pct(d.india.energyPct, lang))})</p>`);
    parts.push(trendHtml(d, null, lang));
    if (!short.length) parts.push(`<p class="livemap__pwnote">${esc(t('pwNone', lang))}</p>`);
    else {
      parts.push(`<div class="livemap__pwtop"><strong>${esc(t('pwTop', lang))}</strong>
        ${short.slice(0, 6).map((s) => {
          const tr = tierOf(s)!;
          const fig = measure === 'day' || tr === 'energy'
            ? `${mu(s.energyMU, lang)} · ${pct(s.energyPct, lang)}`
            : `${num(s.peakMW, lang)} MW · ${pct(s.peakPct, lang)}`;
          return `<button type="button" class="livemap__pwrow" data-pw-row="${esc(s.code)}"><i class="pw-sw pw-sw--${tr}"></i>${esc(stateName(s.code, lang))} · ${esc(fig)}</button>`;
        }).join('')}</div>`);
    }
    const missing = [...d.noPage, ...d.failed.filter((c) => !byCode.has(c))];
    const notes: string[] = [];
    if (none.length) notes.push(none.length === 1 ? t('pwNoShortOne', lang) : t('pwNoShortCount', lang).replace('{n}', num(none.length, lang)));
    if (missing.length) notes.push(t('pwNoData', lang).replace('{list}', missing.map((c) => stateName(c, lang)).join(', ')));
    if (notes.length) parts.push(`<p class="livemap__pwnote">${esc(notes.join(' '))}</p>`);
    return parts.join('');
  }

  function cardHtml(s: PowerState, d: PowerData): string {
    const tr = tierOf(s);
    return `
      <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
      <h3>${esc(stateName(s.code, lang))}</h3>
      <div class="pop__chips">
        <span class="pw-chip pw-chip--${tr ?? 'none'}">${esc(t('pwLayer', lang))}</span>
        ${d.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}
      </div>
      <p><strong>${esc(t('pwFor', lang))}:</strong> ${esc(dayText(d, lang))}${isOld(d) ? ` <span class="pw-old-note">${esc(t('pwOld', lang))}</span>` : ''}</p>
      ${sameNote(d, s.code, lang)}
      ${figuresHtml(s, lang)}
      ${trendHtml(d, s.code, lang)}
      <p class="pw-card-note">${esc(t('pwCardNote', lang))}</p>
      ${newsHtml(powerNews(stories, s.code), lang)}
      <div class="pop__meta">
        <a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(t('pwStatePage', lang))} ↗</a>
        <a href="#/state/${esc(s.code)}">${esc(t('pwStatePageOurs', lang))} →</a>
      </div>
      <p class="pw-card-src">${esc(creditText(lang))}</p>`;
  }

  panel.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const m = target.closest<HTMLElement>('[data-pw-measure]')?.dataset.pwMeasure as Measure | undefined;
    if (m && m !== measure) {
      measure = m;
      if (data) {
        draw(data);
        o.redraw();
      }
      return;
    }
    const row = target.closest<HTMLElement>('[data-pw-row]');
    const s = row && byCode.get(row.dataset.pwRow!);
    if (!s || !data) return;
    o.openPop(cardHtml(s, data), group.querySelector(`.pw-st[data-pw="${CSS.escape(s.code)}"]`));
    section.querySelector('#india-map, .livemap__stage')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  return {
    /** Call when layers change: loads the file the first time the layer is switched on. */
    sync() {
      panel.hidden = !layerOn.power;
      if (!layerOn.power || requested) return;
      requested = true;
      loadPower()
        .then((d) => {
          if (!section.isConnected) return;
          data = d;
          draw(d);
          o.redraw();
        })
        .catch((err) => {
          console.error(err);
          requested = false;
          body.innerHTML = `<p class="livemap__pwnote">${esc(t('pwLoadError', lang))}</p>`;
        });
    },

    /** After every name and marker: a badge goes only where nothing else is, a little below the
     *  state's centre (the capital marker and name sit at the centre), else a little above. */
    place(p: { toScreen: (x: number, y: number) => [number, number]; scale: string; viewW: number; viewH: number; taken: Boxes; dotBoxes: Boxes }) {
      const on = !!layerOn.power;
      for (const b of badges) {
        let at: Box | null = null;
        let dx = 0;
        let dy = 0;
        if (on) {
          const [sx, sy] = p.toScreen(b.x, b.y);
          // [left edge from the centre, top from the centre], in screen pixels
          const spots: [number, number][] = [
            [-b.w / 2, 14], [-b.w / 2, -14 - BADGE_H], [-b.w / 2, 30], [-b.w / 2, -30 - BADGE_H],
            [16, -BADGE_H / 2], [-16 - b.w, -BADGE_H / 2], [24, 14], [-24 - b.w, 14],
          ];
          for (const [ox, oy] of spots) {
            const box: Box = [sx + ox - 1, sy + oy - 1, sx + ox + b.w + 1, sy + oy + BADGE_H + 1];
            const inView = box[0] > 0 && box[2] < p.viewW && box[1] > 0 && box[3] < p.viewH;
            if (inView && !p.taken.hits(...box) && !p.dotBoxes.hits(...box)) {
              at = box;
              dx = ox;
              dy = oy + BADGE_H / 2;
              break;
            }
          }
        }
        if (at) {
          p.taken.add(...at);
          b.el.setAttribute('transform', `translate(${b.x},${b.y}) ${p.scale} translate(${dx},${dy})`);
          b.el.removeAttribute('display');
        } else {
          b.el.setAttribute('display', 'none');
        }
      }
    },

    /** Hover text, or '' if the pointer is not on this layer. */
    tip(target: Element): string {
      const code = target.closest('[data-pw]')?.getAttribute('data-pw');
      const s = code ? byCode.get(code) : undefined;
      if (!s || !layerOn.power) return '';
      return `<strong>${esc(stateName(s.code, lang))}</strong><span>${esc(t('pwLayer', lang))}: ${esc(num(s.peakMW, lang))} MW (${esc(pct(s.peakPct, lang))}) · ${esc(mu(s.energyMU, lang))} (${esc(pct(s.energyPct, lang))})</span>`;
    },

    /** The tap card for a shaded state or a badge, or null. */
    card(target: Element): { html: string; el: Element | null } | null {
      const code = target.closest('[data-pw]')?.getAttribute('data-pw');
      const s = code ? byCode.get(code) : undefined;
      if (!s || !data || !layerOn.power) return null;
      return { html: cardHtml(s, data), el: group.querySelector(`.pw-st[data-pw="${CSS.escape(s.code)}"]`) };
    },
  };
}

/** State page panel: the state's shortage for the latest day, its last 30 days, power cuts in the
 *  news, and a button to the map. Stays hidden for states with no figures. */
export function fillPowerCutsStateDash(root: HTMLElement, lang: Lang, stories: Story[], storiesSample: boolean): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-pw]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  loadPower()
    .then((d) => {
      if (!panel.isConnected) return;
      const s = d.states.find((x) => x.code === code);
      if (!s) return; // no figures for this state: the panel stays hidden
      const saved = measure;
      measure = 'peak'; // the panel always shows the peak trend
      const trend = trendHtml(d, code, lang);
      measure = saved;
      const tr = tierOf(s, 'peak');
      panel.innerHTML = `
        <header class="panel__head"><h2 id="sd-pw">${esc(t('pwSdTitle', lang))}</h2>
          ${d.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}</header>
        <div class="panel__body pw-sd${isOld(d) ? ' pw-sd--old' : ''}">
          <p class="pw-sd__day"><span class="pw-chip pw-chip--${tr ?? 'none'}">${esc(tr ? t('pwSdShort', lang) : t('pwSdNone', lang))}</span>
            ${esc(t('pwFor', lang))} ${esc(dayText(d, lang))}${isOld(d) ? ` <span class="pw-old-note">${esc(t('pwOld', lang))}</span>` : ''}</p>
          ${sameNote(d, s.code, lang)}
          ${figuresHtml(s, lang)}
          ${trend}
          ${newsHtml(powerNews(storiesSample ? [] : stories, code), lang)}
          <p class="sdash__note">${esc(t('pwCardNote', lang))}</p>
          <p class="sdash__src">${esc(creditText(lang))} · <a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(t('pwStatePage', lang))} ↗</a></p>
          <button type="button" class="wpanel__map" data-action="show-power">${esc(t('pwSdMap', lang))} →</button>
        </div>`;
      panel.hidden = false;
    })
    .catch((err) => console.error(err));
}
