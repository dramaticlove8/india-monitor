// Fires panels outside the map (fires layer): the home page "Fires today" panel, the state
// page panel, and the stubble-burning season chart for Punjab and Haryana.
// Data: fires.json (last 48 hours, with "likely industrial" tags) and fires-history.json
// (detections per state per day, IST), both written by pipeline/fires.mjs from NASA FIRMS.

import type { Lang } from '../data/types';
import { esc, formatTime } from '../lib/html';
import { t, type StringKey } from '../lib/i18n';
import { HOUR, STRENGTH_KEY, ago, districtDays, isIndRow, link, loadDistricts, loadFires, parkName, stateName, strength, type FiresData, type FiresDistricts } from './firesLayer';

interface FiresHistory {
  sample?: boolean;
  generatedAt: string;
  /** "2026-12-29" (IST) → done = whole day covered; st = state code → [all, likely industrial] */
  days: Record<string, { done: boolean; st: Record<string, [number, number]> }>;
  /** Delhi PM2.5, daily mean (IST) in µg/m³: CAMS model estimate via Open-Meteo. Older files: none. */
  delhiPm25?: Record<string, number>;
  delhiPm25Source?: { name: string; url: string; licence: string };
}

let historyPromise: Promise<FiresHistory | null> | null = null;
/** The daily history; null when the file is not there yet (the panels then leave the charts out). */
function loadHistory(): Promise<FiresHistory | null> {
  historyPromise ??= fetch('./data/fires-history.json')
    .then((r) => (r.ok ? (r.json() as Promise<FiresHistory>) : null))
    .catch(() => null);
  return historyPromise;
}

interface FsiCounts {
  source: { name: string; url: string };
  seasons: string[];
  /** state code → detections per season (null = not given) */
  states: Record<string, (number | null)[]>;
}
let fsiPromise: Promise<FsiCounts | null> | null = null;
/** Forest Survey of India yearly counts (fires-fsi.json, from two Rajya Sabha answers). */
function loadFsi(): Promise<FsiCounts | null> {
  fsiPromise ??= fetch('./data/fires-fsi.json')
    .then((r) => (r.ok ? (r.json() as Promise<FsiCounts>) : null))
    .catch(() => null);
  return fsiPromise;
}

/** Forest fires per fire season (Nov–June) for one state, as small bars; '' when the state has none. */
function fsiBlock(f: FsiCounts | null, code: string, lang: Lang): string {
  const v = f?.states[code];
  if (!f || !v || !v.some((x) => (x ?? 0) > 0)) return '';
  const rows = f.seasons.map((s, i) => [s, v[i]] as const).filter(([, n]) => n != null) as [string, number][];
  const max = Math.max(...rows.map(([, n]) => n), 1);
  return `<div class="fi-fsi">
      <p class="fi-ch__title">${esc(t('fiFsiTitle', lang))}</p>
      <ul class="fi-fsi__list">${rows
        .map(
          ([s, n]) => `<li><span>${esc(s)}</span><span class="fi-sd__bar" aria-hidden="true"><i style="width:${Math.max(2, Math.round((n / max) * 100))}%"></i></span><b>${fmt(n)}</b></li>`,
        )
        .join('')}</ul>
      <p class="sdash__note">${esc(t('fiFsiNote', lang))} ${link(f.source.url, t('fiFsiCredit', lang))}</p>
    </div>`;
}

const DAY = 86400_000;
const fmt = (n: number) => n.toLocaleString('en-IN');
const istToday = () => new Date(Date.now() + 5.5 * HOUR).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const shortDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

interface SeasonCfg {
  from: string;
  to: string;
  states: string[];
  title: StringKey;
  note: StringKey;
  /** the stubble season: link to air quality, and Delhi's PM2.5 under the chart on Delhi's page */
  stubble?: boolean;
}
/** Farm-fire season in Punjab and Haryana: paddy stubble is burnt from late September to November. */
const SEASON: SeasonCfg = { from: '09-15', to: '11-30', states: ['PB', 'HR'], title: 'fiSeasonTitle', note: 'fiSeasonNote', stubble: true };
const SEASON_PAGES = new Set(['PB', 'HR', 'DL', 'CH']);
/** Spring fire season (February–June): forest fires, and wheat-stubble burning in the north. One state. */
const spring = (code: string): SeasonCfg => ({ from: '02-01', to: '06-30', states: [code], title: 'fiSpringTitle', note: 'fiSpringNote' });
/** A state gets the spring chart when its last spring had at least this many open fires (not likely industrial). */
const SPRING_MIN = 300;

// ---------- counting ----------

interface Counts {
  /** last 24 hours (to the file's time) */
  recent: number;
  /** the 24 hours before */
  before: number;
  /** of `recent`, next to a known industrial site */
  recentInd: number;
  /** all 48 hours */
  total: number;
  totalInd: number;
}

/** Counts per state (and per district) from fires.json, split at the file's own time. */
function countFires(d: FiresData) {
  const base = new Date(d.timeBase).getTime();
  const end = new Date(d.generatedAt).getTime();
  const stOf = new Map(d.districts.map((r) => [r[2], r[0]]));
  const blank = (): Counts => ({ recent: 0, before: 0, recentInd: 0, total: 0, totalInd: 0 });
  const byState = new Map<string, Counts>();
  const byDistrict = new Map<number, Counts>();
  for (const p of d.points) {
    const at = base + p[2] * 60_000;
    if (at <= end - 48 * HOUR) continue;
    const ind = isIndRow(p);
    const st = stOf.get(p[7]) ?? '';
    for (const [map, key] of [[byState, st], [byDistrict, p[7]]] as [Map<string | number, Counts>, string | number][]) {
      const c = map.get(key) ?? blank();
      c.total++;
      if (ind) c.totalInd++;
      if (at > end - 24 * HOUR) {
        c.recent++;
        if (ind) c.recentInd++;
      } else c.before++;
      map.set(key, c);
    }
  }
  return { byState, byDistrict };
}

function trendHtml(recent: number, before: number, lang: Lang): string {
  const diff = recent - before;
  if (Math.abs(diff) <= Math.max(2, 0.15 * before)) return `<span class="fi-sd__same">${esc(t('fiSdSame', lang))}</span>`;
  return diff > 0
    ? `<span class="fi-sd__up">↑ ${esc(t('fiSdMore', lang).replace('{n}', fmt(diff)))}</span>`
    : `<span class="fi-sd__down">↓ ${esc(t('fiSdFewer', lang).replace('{n}', fmt(-diff)))}</span>`;
}

// ---------- bar charts (page colours; drawn as SVG so they scale) ----------

interface Bar {
  day: string;
  open: number;
  ind: number;
  /** No (whole) day of satellite data: drawn as a gap, not as zero. */
  none?: boolean;
}

function barChart(bars: Bar[], label: string, opts: { tall?: boolean; ticks?: number; ghost?: (number | null)[] } = {}): string {
  const W = 300;
  const H = opts.tall ? 90 : 60;
  const ghost = opts.ghost;
  const max = Math.max(1, ...bars.map((b) => b.open + b.ind), ...(ghost ?? []).map((v) => v ?? 0));
  const step = W / bars.length;
  const bw = Math.max(1, step * (bars.length > 20 ? 0.8 : 0.66));
  const y = (v: number) => (v / max) * (H - 4);
  const rects = bars
    .map((b, i) => {
      const x = (i * step + (step - bw) / 2).toFixed(1);
      const hOpen = y(b.open);
      const hInd = y(b.ind);
      if (b.none)
        return `<g><title>${esc(`${shortDate(b.day)}: no full satellite data`)}</title><rect class="fi-ch__none" x="${x}" y="${H - 6}" width="${bw.toFixed(1)}" height="6"/></g>`;
      const tip = `${shortDate(b.day)}: ${fmt(b.open)}${b.ind ? ` + ${fmt(b.ind)} industrial` : ''}`;
      return `<g><title>${esc(tip)}</title>
        ${b.ind ? `<rect class="fi-ch__ind" x="${x}" y="${(H - hInd).toFixed(1)}" width="${bw.toFixed(1)}" height="${hInd.toFixed(1)}"/>` : ''}
        <rect class="fi-ch__open" x="${x}" y="${(H - hInd - hOpen).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(b.open ? 1 : 0, hOpen).toFixed(1)}"/></g>`;
    })
    .join('');
  // Last year on the same dates (all heat spots, 7-day average) as a faint dashed line.
  let ghostPath = '';
  if (ghost) {
    let pen = false;
    ghost.forEach((v, i) => {
      if (v == null) {
        pen = false;
        return;
      }
      ghostPath += `${pen ? 'L' : 'M'}${((i + 0.5) * step).toFixed(1)} ${(H - y(v)).toFixed(1)}`;
      pen = true;
    });
  }
  const tickEvery = opts.ticks ?? bars.length;
  const ticks = bars
    .map((b, i) => ((i % tickEvery === 0 && bars.length - 1 - i >= tickEvery / 2) || i === bars.length - 1 ? `<span style="left:${(((i + 0.5) * step) / W) * 100}%">${esc(shortDate(b.day))}</span>` : ''))
    .join('');
  return `<figure class="fi-ch">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${rects}${ghostPath ? `<path class="fi-ch__ghost" d="${ghostPath}"/>` : ''}<line class="fi-ch__base" x1="0" x2="${W}" y1="${H}" y2="${H}"/></svg>
      <figcaption class="fi-ch__ticks" aria-hidden="true">${ticks}</figcaption>
      ${srTable(label, bars.map((b, i) => [shortDate(b.day), `${b.none ? 'no full data' : `${fmt(b.open)}${b.ind ? ` + ${fmt(b.ind)} industrial` : ''}`}${ghost?.[i] != null ? `; last year about ${fmt(Math.round(ghost[i]!))}` : ''}`]))}
    </figure>`;
}

/** The numbers of a chart as a plain table that only screen readers read. */
function srTable(caption: string, rows: [string, string][]): string {
  return `<table class="visually-hidden"><caption>${esc(caption)}</caption><tbody>${rows.map(([a, b]) => `<tr><th scope="row">${esc(a)}</th><td>${esc(b)}</td></tr>`).join('')}</tbody></table>`;
}

/** Daily bars for these states from the history: open fires (orange) and likely industrial (grey). */
function daysFor(h: FiresHistory, states: string[] | null, from: string, to: string): { bars: Bar[]; missing: number } {
  const bars: Bar[] = [];
  let missing = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const rec = h.days[day];
    if (!rec?.done) {
      missing++;
      bars.push({ day, open: 0, ind: 0, none: true });
      continue;
    }
    let all = 0;
    let ind = 0;
    for (const [st, c] of Object.entries(rec?.st ?? {})) {
      if (states && !states.includes(st)) continue;
      all += c[0];
      ind += c[1];
    }
    bars.push({ day, open: all - ind, ind });
  }
  return { bars, missing };
}

/** The last 7 whole days (IST) before today; null if the history has fewer than 5 of them. */
function lastWeek(h: FiresHistory, states: string[] | null): Bar[] | null {
  const today = istToday();
  const { bars, missing } = daysFor(h, states, addDays(today, -7), addDays(today, -1));
  return missing > 2 ? null : bars;
}

function chartKey(lang: Lang, sample = false): string {
  return `<p class="fi-ch__key">${sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}<span class="fi-ch__sw fi-ch__sw--open"></span>${esc(t('fiChOpen', lang))}<span class="fi-ch__sw fi-ch__sw--ind"></span>${esc(t('fiChInd', lang))}</p>`;
}

/** All heat spots per day as a centred 7-day average (null where fewer than 4 of the 7 days have data). */
function smooth7(bars: Bar[]): (number | null)[] {
  return bars.map((_, i) => {
    let s = 0;
    let n = 0;
    for (let k = i - 3; k <= i + 3; k++) {
      const b = bars[k];
      if (b && !b.none) {
        s += b.open + b.ind;
        n++;
      }
    }
    return n >= 4 ? s / n : null;
  });
}

/** A season block (stubble or spring): the latest season with data, and the one before it if the history has it. */
function seasonBlock(h: FiresHistory, lang: Lang, cfg: SeasonCfg = SEASON, opts: { delhi?: boolean; min?: number } = {}): string {
  const today = istToday();
  const year = Number(today.slice(0, 4));
  const thisFrom = `${year}-${cfg.from}`;
  const seasonYear = today >= thisFrom ? year : year - 1;
  const from = `${seasonYear}-${cfg.from}`;
  const end = `${seasonYear}-${cfg.to}`;
  const to = end < today ? end : addDays(today, -1);
  if (to < from) return '';
  const cur = daysFor(h, cfg.states, from, to);
  const days = cur.bars.length;
  if (cur.missing > days / 3) return ''; // not enough history yet for a fair picture
  const sum = (b: Bar[]) => b.reduce((s, x) => s + x.open, 0);
  const total = sum(cur.bars);
  if (opts.min && total < opts.min) return '';
  const prev = daysFor(h, cfg.states, `${seasonYear - 1}-${cfg.from}`, `${seasonYear - 1}-${to.slice(5)}`); // same dates, a year before
  // Compare only days both seasons have, so a gap in one does not tilt the comparison.
  const both = (i: number) => !cur.bars[i]?.none && !prev.bars[i]?.none;
  const prevOk = prev.bars.length === cur.bars.length && prev.missing <= prev.bars.length / 10;
  // All heat spots, likely industrial included: "likely industrial" counts more since always-hot
  // spots were added (29 Dec 2026), so open-fire counts of two years are not comparable; the total is.
  const prevTotal = prev.bars.reduce((s, b, i) => s + (both(i) ? b.open + b.ind : 0), 0);
  const curSame = cur.bars.reduce((s, b, i) => s + (both(i) ? b.open + b.ind : 0), 0);
  const ghost = prevOk && prevTotal ? smooth7(prev.bars) : undefined;
  const running = to < end;
  const peak = cur.bars.reduce((a, b) => (b.open > a.open ? b : a), cur.bars[0]);
  const compare = prevOk && prevTotal
    ? `${esc(t('fiSeasonVs', lang).replace('{now}', fmt(curSame)).replace('{n}', fmt(prevTotal)).replace('{year}', String(seasonYear - 1)))} ${curSame >= prevTotal ? '↑' : '↓'} ${Math.round((Math.abs(curSame - prevTotal) / prevTotal) * 100)} %${cur.missing ? ` ${t('fiSeasonSameDays', lang)}` : ''}`
    : '';
  const title = t(cfg.title, lang).replace('{year}', String(seasonYear));
  return `<div class="fi-season">
      <h3 class="fi-season__title">${h.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(title)}</h3>
      <p class="fi-sd__trend"><span>${esc(t(running ? 'fiSeasonSoFar' : 'fiSeasonTotal', lang).replace('{from}', shortDate(from)).replace('{to}', shortDate(to)))}: <b>${fmt(total)}</b></span>${compare ? `<span>${compare}</span>` : ''}</p>
      ${barChart(cur.bars, title, { tall: true, ticks: days > 100 ? 30 : 15, ghost })}
      ${ghost ? `<p class="fi-ch__key"><span class="fi-ch__sw fi-ch__sw--ghost"></span>${esc(t('fiSeasonGhost', lang).replace('{year}', String(seasonYear - 1)))}</p>` : ''}
      <p class="sdash__note">${esc(t('fiSeasonPeak', lang).replace('{day}', shortDate(peak.day)).replace('{n}', fmt(peak.open)))}${cur.missing ? ` ${esc(t('fiSeasonGaps', lang).replace('{n}', String(cur.missing)))}` : ''}</p>
      ${opts.delhi ? delhiAirBlock(h, cur.bars, lang) : ''}
      <p class="sdash__note">${esc(t(cfg.note, lang))}${cfg.stubble ? ` <button type="button" class="fi-linkbtn" data-action="show-air">${esc(t('fiSeasonAir', lang))} →</button>` : ''}</p>
    </div>`;
}

/** Delhi's PM2.5 (CAMS model estimate) on the same days as the stubble-season bars, as a line. */
function delhiAirBlock(h: FiresHistory, bars: Bar[], lang: Lang): string {
  const pm = h.delhiPm25;
  if (!pm) return '';
  const vals = bars.map((b) => pm[b.day] ?? null);
  const known = vals.filter((v): v is number => v != null);
  if (known.length < bars.length / 2) return '';
  const W = 300;
  const H = 60;
  const max = Math.max(...known);
  const step = W / bars.length;
  let d = '';
  let pen = false;
  vals.forEach((v, i) => {
    if (v == null) {
      pen = false;
      return;
    }
    d += `${pen ? 'L' : 'M'}${((i + 0.5) * step).toFixed(1)} ${(H - (v / max) * (H - 4)).toFixed(1)}`;
    pen = true;
  });
  const peakI = vals.indexOf(max);
  const src = h.delhiPm25Source;
  return `<p class="fi-ch__title">${esc(t('fiDelhiPm', lang))}</p>
      <figure class="fi-ch">
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="fi-ch__line" d="${d}"/><line class="fi-ch__base" x1="0" x2="${W}" y1="${H}" y2="${H}"/></svg>
        ${srTable(t('fiDelhiPm', lang), bars.map((b, i) => [shortDate(b.day), vals[i] == null ? 'no data' : `${Math.round(vals[i]!)} µg/m³`]))}
      </figure>
      <p class="sdash__note">${esc(t('fiDelhiPmPeak', lang).replace('{n}', String(Math.round(max))).replace('{day}', shortDate(bars[peakI].day)))} ${esc(t('fiDelhiPmNote', lang))}${src ? ` ${link(src.url, t('fiDelhiPmCredit', lang))}` : ''}</p>`;
}

/**
 * Fire calendar: open fires (likely industrial left out) per month for one state, the last 12
 * months to this one, as shaded cells. A month with under half its days covered shows "–".
 */
function calendarBlock(h: FiresHistory, code: string, lang: Lang): string {
  const today = istToday();
  const months: { key: string; open: number; done: number; days: number; partial: boolean }[] = [];
  const [y0, m0] = today.split('-').map(Number);
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(y0, m0 - 1 - i, 1));
    const key = d.toISOString().slice(0, 7);
    const days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    let open = 0;
    let done = 0;
    let span = 0;
    for (let k = 1; k <= days; k++) {
      const day = `${key}-${String(k).padStart(2, '0')}`;
      if (day >= today) break;
      span++;
      const rec = h.days[day];
      if (!rec?.done) continue;
      done++;
      const c = rec.st[code];
      if (c) open += c[0] - c[1];
    }
    months.push({ key, open, done, days: span, partial: span < days });
  }
  const ok = months.filter((m) => m.done >= m.days / 2 && m.days > 0);
  if (ok.length < 6 || !ok.some((m) => m.open > 0)) return '';
  const max = Math.max(...ok.map((m) => m.open));
  const busiest = ok.reduce((a, b) => (b.open > a.open ? b : a));
  const name = (key: string, style: 'short' | 'long') =>
    new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: style, year: style === 'long' ? 'numeric' : undefined, timeZone: 'UTC' });
  const cells = months
    .map((m) => {
      const fine = m.done >= m.days / 2 && m.days > 0;
      const share = fine && max ? m.open / max : 0;
      const tip = fine
        ? `${name(m.key, 'long')}: ${fmt(m.open)}${m.partial ? ` (${t('fiCalSoFar', lang)})` : ''}${m.done < m.days ? ` · ${t('fiCalGaps', lang).replace('{n}', String(m.days - m.done))}` : ''}`
        : `${name(m.key, 'long')}: ${t('fiCalNoData', lang)}`;
      return `<li title="${esc(tip)}"><span class="fi-cal__c${fine ? '' : ' fi-cal__c--none'}" style="--fi-cal:${share.toFixed(2)}"><b>${fine ? esc(short(m.open)) : '–'}</b></span><span class="fi-cal__m">${esc(name(m.key, 'short').slice(0, 3))}</span></li>`;
    })
    .join('');
  return `<div class="fi-cal">
      <p class="fi-ch__title">${esc(t('fiCalTitle', lang))}</p>
      <ol class="fi-cal__row" aria-label="${esc(t('fiCalTitle', lang))}">${cells}</ol>
      <p class="sdash__note">${esc(t('fiCalBusiest', lang).replace('{month}', name(busiest.key, 'long')).replace('{n}', fmt(busiest.open)))}</p>
    </div>`;
}
/**
 * Districts of one state whose open fires rose (or fell) most in the last 7 whole days against
 * the 7 before, from fires-districts.json. Shown only with at least 12 of the 14 days covered.
 */
function risingBlock(x: FiresDistricts, code: string, lang: Lang): string {
  const rows: { name: string; now: number; before: number }[] = [];
  for (const [i, [st, name]] of Object.entries(x.names)) {
    if (st !== code) continue;
    const now = districtDays(x, Number(i), 7);
    const before = districtDays(x, Number(i), 7, 7);
    if ([...now, ...before].filter((d) => d.open == null).length > 2) return '';
    const sum = (a: typeof now) => a.reduce((s, d) => s + (d.open ?? 0), 0);
    rows.push({ name, now: sum(now), before: sum(before) });
  }
  const up = rows.filter((r) => r.now >= 10 && r.now >= r.before * 1.5 && r.now - r.before >= 5).sort((a, b) => b.now - b.before - (a.now - a.before)).slice(0, 3);
  const down = rows.filter((r) => r.before >= 10 && r.now <= r.before * 0.5).sort((a, b) => a.now - a.before - (b.now - b.before)).slice(0, 3);
  if (!up.length && !down.length) return '';
  const item = (r: (typeof rows)[number]) => `<span lang="en">${esc(r.name)}</span> ${fmt(r.now)} <span class="fi-rise__was">(${esc(t('fiRiseWas', lang).replace('{n}', fmt(r.before)))})</span>`;
  return `<div class="fi-rise">
      <p class="fi-ch__title">${esc(t('fiRiseTitle', lang))}</p>
      ${up.length ? `<p class="sdash__note"><b class="fi-sd__up">↑ ${esc(t('fiRiseUp', lang))}:</b> ${up.map(item).join(' · ')}</p>` : ''}
      ${down.length ? `<p class="sdash__note"><b class="fi-sd__down">↓ ${esc(t('fiRiseDown', lang))}:</b> ${down.map(item).join(' · ')}</p>` : ''}
    </div>`;
}

/** 1234 → "1.2k", for small calendar cells. */
const short = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

/** WhatsApp link with a short, plain summary of the state's fires and a link to its page. */
function shareLink(code: string, recent: number, before: number, lang: Lang): string {
  const page = `${location.origin}${location.pathname}#/state/${code}`;
  const text = `${t('fiShareText', lang).replace('{state}', stateName(code, lang)).replace('{n}', fmt(recent)).replace('{before}', fmt(before))}\n${page}`;
  return `<a class="fi-share" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener noreferrer">${esc(t('fiShare', lang))}</a>`;
}

function inSeason(): boolean {
  const md = istToday().slice(5);
  return md >= SEASON.from && md <= '12-15';
}

// ---------- home page: "Fires today" ----------

export function firesTodayShell(lang: Lang): string {
  return `
    <section class="panel fipanel" aria-labelledby="fit-title" data-fi-today hidden>
      <header class="panel__head">
        <h2 id="fit-title">${esc(t('fiTodayTitle', lang))}</h2>
        <span class="wpanel__count"></span>
      </header>
      <div class="fipanel__body"></div>
    </section>`;
}

/** Top states by open fires (likely industrial left out) in the last 24 hours; hidden without real data. */
export function fillFiresToday(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-fi-today]');
  if (!panel) return;
  Promise.all([loadFires(), loadHistory()])
    .then(([d, h]) => {
      if (!panel.isConnected || d.sample) return;
      if (Date.now() - new Date(d.generatedAt).getTime() > 12 * HOUR) return; // too old to call "today"
      const { byState } = countFires(d);
      let recent = 0;
      let before = 0;
      let ind = 0;
      for (const c of byState.values()) {
        recent += c.recent - c.recentInd;
        before += c.before - (c.totalInd - c.recentInd);
        ind += c.recentInd;
      }
      const top = [...byState.entries()]
        .map(([st, c]) => ({ st, open: c.recent - c.recentInd, before: c.before - (c.totalInd - c.recentInd) }))
        .filter((x) => x.open > 0)
        .sort((a, b) => b.open - a.open)
        .slice(0, 5);
      const rows = top
        .map(
          (x) => `<li><a class="aqrow fi-row" href="#/state/${esc(x.st)}">
              <span class="fi-row__n">${fmt(x.open)}</span>
              <span class="aqrow__main"><b>${esc(stateName(x.st, lang))}</b></span>
              <span class="aqrow__cat">${trendHtml(x.open, x.before, lang)}</span>
            </a></li>`,
        )
        .join('');
      const week = h ? lastWeek(h, null) : null;
      panel.querySelector('.wpanel__count')!.textContent = formatTime(d.generatedAt, lang);
      panel.querySelector('.fipanel__body')!.innerHTML = `
        <div class="fipanel__top">
          <p class="fi-sd__trend"><span>${esc(t('fiTodayOpen', lang))}: <b>${fmt(recent)}</b></span>${trendHtml(recent, before, lang)}</p>
          ${ind ? `<p class="sdash__note">${esc(t('fiTodayInd', lang).replace('{n}', fmt(ind)))}</p>` : ''}
        </div>
        ${rows ? `<ul class="wpanel__list aqpanel__list">${rows}</ul>` : `<p class="wpanel__none">${esc(t('fiNone', lang))}</p>`}
        ${week ? `<div class="fipanel__week"><p class="fi-ch__title">${esc(t('fiWeekIndia', lang))}</p>${barChart(week, t('fiWeekIndia', lang))}${chartKey(lang, !!h?.sample)}</div>` : ''}
        ${h && inSeason() ? `<div class="fipanel__week">${seasonBlock(h, lang)}</div>` : ''}
        <div class="wpanel__foot">
          <p class="wpanel__src">${esc(t('fiTodayNote', lang))} ${link(d.source.url, 'NASA FIRMS')}</p>
          <button type="button" class="wpanel__map" data-action="show-fires">${esc(t('statusSeeMap', lang))} →</button>
        </div>`;
      panel.hidden = false;
    })
    .catch((err) => console.error(err));
}

// ---------- state page panel ----------

/**
 * Fires panel on a state page: detections in this state in the file's 48 hours, the last
 * 24 hours against the 24 hours before (counted back from the file's own time, so each half
 * holds the same satellite passes), the busiest districts, the last 7 days from the history,
 * and for Punjab, Haryana, Delhi and Chandigarh the stubble-burning season.
 * Hidden when there is nothing to show. stateDash.ts gives the empty <section data-sd-fi>.
 */
export function fillFiresStateDash(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-sd-fi]');
  const code = root.querySelector<HTMLElement>('[data-state-dash]')?.dataset.stateDash;
  if (!panel || !code) return;
  Promise.all([loadFires(), loadHistory(), loadFsi(), loadDistricts()])
    .then(([d, h, fsi, dx]) => {
      if (!panel.isConnected) return;
      const mine = new Map(d.districts.filter((r) => r[0] === code).map((r) => [r[2], r]));
      const fsiHtml = fsiBlock(fsi, code, lang);
      // Fires inside parks in this state (last 48 h), busiest first.
      const inPark = new Map<number, number>();
      for (const p of d.points) if (p[10] === 1 && p[9] != null && p[9] >= 0 && mine.has(p[7])) inPark.set(p[9], (inPark.get(p[9]) ?? 0) + 1);
      const parksHtml = inPark.size && d.parks
        ? `<p class="sdash__note fi-sd__parks"><b>${esc(t('fiSdParks', lang))}:</b> ${[...inPark]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 4)
            .map(([i, n]) => `${esc(parkName(d.parks![i][0], d.parks![i][1], lang))} ${fmt(n)}`)
            .join(' · ')}</p>`
        : '';
      const week = h ? lastWeek(h, [code]) : null;
      const weekAny = week?.some((b) => b.open + b.ind > 0);
      const season = !h ? '' : SEASON_PAGES.has(code) ? seasonBlock(h, lang, SEASON, { delhi: code === 'DL' }) : seasonBlock(h, lang, spring(code), { min: SPRING_MIN });
      if (!mine.size && !weekAny && !season && !fsiHtml) return; // nothing to show: the panel stays hidden
      const { byState, byDistrict } = countFires(d);
      const c = byState.get(code);
      const top = [...mine.values()].sort((a, b) => b[3] - a[3] || b[4] - a[4]).slice(0, 6);
      const max = top[0]?.[3] ?? 1;
      const row = ([, name, i, n, frp, last]: FiresData['districts'][number]) => {
        const dc = byDistrict.get(i);
        const indNote = dc?.totalInd ? ` · ${t('fiSdIndShort', lang).replace('{n}', fmt(dc.totalInd))}` : '';
        return `<li class="fi-sd__row">
          <span class="fi-sd__name" lang="en">${esc(name)}</span>
          <b>${fmt(n)}</b>
          <span class="fi-sd__bar" aria-hidden="true"><i style="width:${Math.max(4, Math.round((n / max) * 100))}%"></i></span>
          <span class="fi-sd__meta">${esc(t('fiSdIn24', lang).replace('{n}', fmt(dc?.recent ?? 0)))} · ${esc(t('fiSdStrongest', lang))}: ${esc(t(STRENGTH_KEY[strength(frp)], lang).replace(/\s*\(.*\)$/, '').toLowerCase())} · ${esc(t('fiSdLast', lang))} ${esc(ago(new Date(last).getTime(), lang))}${esc(indNote)}</span>
        </li>`;
      };
      const total = [...mine.values()].reduce((s, r) => s + r[3], 0);
      const rest = mine.size - top.length;
      const now48 = mine.size
        ? `<p class="fi-sd__trend"><span>${esc(t('fiSdLast24', lang))}: <b>${fmt(c?.recent ?? 0)}</b></span><span>${esc(t('fiSdBefore', lang))}: <b>${fmt(c?.before ?? 0)}</b></span>${trendHtml(c?.recent ?? 0, c?.before ?? 0, lang)}</p>
          ${c?.totalInd ? `<p class="sdash__note">${esc(t('fiSdInd', lang).replace('{n}', fmt(c.totalInd)))}</p>` : ''}
          ${parksHtml}
          <ul class="fi-sd__list">${top.map(row).join('')}</ul>
          ${rest > 0 ? `<p class="sdash__note">${esc(t('fiSdRest', lang).replace('{n}', String(rest)))}</p>` : ''}`
        : `<p class="sdash__note">${esc(t('fiNone', lang))}</p>`;
      panel.innerHTML = `
        <header class="panel__head"><h2 id="sd-fi">${esc(t('fiSdTitle', lang))}</h2>
          <span class="wpanel__count">${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${fmt(total)}</span></header>
        <div class="panel__body fi-sd">
          <div class="fi-sd__a">${now48}${dx ? risingBlock(dx, code, lang) : ''}</div>
          <div class="fi-sd__b">
            ${weekAny ? `<p class="fi-ch__title">${esc(t('fiWeekState', lang))}</p>${barChart(week!, t('fiWeekState', lang))}${chartKey(lang, !!h?.sample)}` : ''}
            ${h ? calendarBlock(h, code, lang) : ''}
            ${season}
            ${fsiHtml}
          </div>
          <p class="sdash__note">${esc(t('fiSdNote', lang))}</p>
          <p class="sdash__src">${link(d.source.url, t('fiCredit', lang))} · ${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}</p>
          <div class="fi-sd__actions">
            <button type="button" class="wpanel__map" data-action="show-fires" data-state="${esc(code ?? '')}">${esc(t('fiSdMap', lang))} →</button>
            ${mine.size && !d.sample ? shareLink(code, c?.recent ?? 0, c?.before ?? 0, lang) : ''}
          </div>
        </div>`;
      panel.hidden = false;
    })
    .catch((err) => console.error(err));
}

// ---------- status bar: "big fire" ----------
//
// One line in the status bar only when many strong fires burn in one place: at least BIG_STRONG
// VIIRS detections of 20 MW or more, not likely industrial, inside one 0.1° square (about 11 km)
// in the last 24 hours, from fresh real data. Set from busy past days with
// pipeline/fires-cluster-check.mjs (29 Dec 2026): on 21 Apr 2026 this marked 3 places (Dhalai,
// Tripura; Dima Hasao, Assam, twice), on 12 Mar 2026 one (Saiha, Mizoram), on 12 Nov 2025 none.
// Crop-stubble burning stays far below it (at most 16 strong in a square), although a plain count
// of all spots would have marked 37 squares on 21 Apr.
const BIG_STRONG = 30;
const STRONG_MW = 20;
const CELL = 0.1;

interface BigFire {
  strong: number;
  n: number;
  st: string;
  district: string;
  park?: string;
}
export function bigFires(d: FiresData): BigFire[] {
  if (d.sample || Date.now() - new Date(d.generatedAt).getTime() > 12 * HOUR) return [];
  const base = new Date(d.timeBase).getTime();
  const end = new Date(d.generatedAt).getTime();
  const dist = new Map(d.districts.map((r) => [r[2], r]));
  const cells = new Map<string, { n: number; strong: number; d: number; parks: Map<number, number> }>();
  for (const p of d.points) {
    if (end - (base + p[2] * 60000) > 24 * HOUR || isIndRow(p)) continue;
    const k = `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`;
    const c = cells.get(k) ?? { n: 0, strong: 0, d: p[7], parks: new Map() };
    c.n++;
    // VIIRS only: the rule was set on VIIRS data (MODIS pixels are larger, so their FRP is not comparable)
    if ((p[5] ?? 0) >= STRONG_MW && d.satellites[p[3]]?.instrument === 'VIIRS') c.strong++;
    if (p[10] === 1 && p[9] != null && p[9] >= 0) c.parks.set(p[9], (c.parks.get(p[9]) ?? 0) + 1);
    cells.set(k, c);
  }
  return [...cells.values()]
    .filter((c) => c.strong >= BIG_STRONG)
    .sort((a, b) => b.strong - a.strong)
    .map((c) => {
      const r = dist.get(c.d);
      const top = [...c.parks].sort((a, b) => b[1] - a[1])[0];
      const park = top && top[1] * 2 >= c.n && d.parks ? d.parks[top[0]] : undefined;
      return { strong: c.strong, n: c.n, st: r?.[0] ?? '', district: r?.[1] ?? '', park: park ? park[0] : undefined };
    });
}

export function fillFiresStatus(root: HTMLElement, lang: Lang): void {
  const el = root.querySelector<HTMLElement>('[data-stat="fire"]');
  if (!el) return;
  loadFires()
    .then((d) => {
      if (!el.isConnected) return;
      const big = bigFires(d);
      if (!big.length) return;
      const b = big[0];
      const where = `${b.park ? `${b.park}, ` : ''}${b.district} (${stateName(b.st, lang)})`;
      const more = big.length > 1 ? ` ${t('fiBigMore', lang).replace('{n}', String(big.length - 1))}` : '';
      el.innerHTML = `<button type="button" class="stat__btn" data-action="show-fires" data-state="${esc(b.st)}">
          <span class="stat__eq stat__fire" aria-hidden="true">●</span>
          <b>${esc(t('fiBigLine', lang).replace('{n}', fmt(b.strong)))}</b> · <span lang="en">${esc(where)}</span> · ${esc(t('fiBigUntil', lang).replace('{time}', formatTime(d.generatedAt, lang)))}${esc(more)}
          <span class="stat__go">${esc(t('statusSeeMap', lang))} →</span>
        </button>`;
      el.hidden = false;
    })
    .catch(() => {
      /* no fires file: no fire line */
    });
}

// ---------- search page ----------

/**
 * Search page: districts, parks and states with satellite fire detections in the last 48 hours
 * whose name has every word of the query. searchPage.ts gives the empty <div data-search-fires>.
 */
export function fillFiresSearch(root: HTMLElement, query: string, lang: Lang): void {
  const box = root.querySelector<HTMLElement>('[data-search-fires]');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!box || !words.length) return;
  // Every word of the query must start a word of the name ("gir" finds Gir and Giridih, not Janjgir).
  const hit = (s: string) => {
    const parts = s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    return words.every((w) => parts.some((p) => p.startsWith(w)));
  };
  loadFires()
    .then((d) => {
      if (!box.isConnected || d.sample) return;
      const rows: { html: string; st: string }[] = [];
      // Parks: count the points inside (or within 2 km of) each park whose name matches.
      const parks = new Map<number, { inside: number; near: number; st: string }>();
      const stOf = new Map(d.districts.map((r) => [r[2], r[0]]));
      for (const p of d.points) {
        const i = p[9] ?? -1;
        if (i < 0 || !d.parks?.[i] || !hit(parkName(d.parks[i][0], d.parks[i][1], lang))) continue;
        const c = parks.get(i) ?? { inside: 0, near: 0, st: stOf.get(p[7]) ?? '' };
        if (p[10] === 1) c.inside++;
        else c.near++;
        parks.set(i, c);
      }
      for (const [i, c] of [...parks].sort((a, b) => b[1].inside - a[1].inside)) {
        const name = parkName(d.parks![i][0], d.parks![i][1], lang);
        rows.push({
          st: c.st,
          html: `<b lang="en">${esc(name)}</b> · ${esc(t('fiSearchPark', lang).replace('{in}', fmt(c.inside)).replace('{near}', fmt(c.near)))}`,
        });
      }
      for (const [st, name, , n, frp, last] of d.districts) {
        if (!hit(`${name} ${stateName(st, lang)}`) || rows.length >= 12) continue;
        rows.push({
          st,
          html: `<b lang="en">${esc(name)}</b>, ${esc(stateName(st, lang))} · ${esc(t(n === 1 ? 'fiSearchDistrictOne' : 'fiSearchDistrict', lang).replace('{n}', fmt(n)))} · ${esc(t('fiSdStrongest', lang))}: ${esc(t(STRENGTH_KEY[strength(frp)], lang).replace(/\s*\(.*\)$/, '').toLowerCase())} · ${esc(t('fiSdLast', lang))} ${esc(ago(new Date(last).getTime(), lang))}`,
        });
      }
      if (!rows.length) return;
      box.innerHTML = `
        <h2 class="section-title">${esc(t('fiSearchTitle', lang))} · ${rows.length}</h2>
        <ul class="fi-search">${rows
          .map((r) => `<li>${r.html} <button type="button" class="fi-linkbtn" data-action="show-fires" data-state="${esc(r.st)}">${esc(t('fiSeeMap', lang))} →</button></li>`)
          .join('')}</ul>
        <p class="sdash__note">${esc(t('fiSearchNote', lang))} ${link(d.source.url, t('fiCredit', lang))}</p>`;
      box.hidden = false;
    })
    .catch((err) => console.error(err));
}
