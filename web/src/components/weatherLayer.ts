import type { CityWeather, DayOutlook, IssuedText, Lang, WarningLevel, WeatherCondition, WeatherData, WeatherWarning } from '../data/types';
import { esc, formatTime, safeUrl } from '../lib/html';
import { pick, t, type StringKey } from '../lib/i18n';

// The Weather map layer: a small badge (sky icon + temperature) above each
// capital and big city, from public/data/weather.json.
// The file is fetched only when the visitor first switches the layer on,
// so phones that never use it never download it.
// liveMap.ts places the badges (so they never overlap labels or story dots)
// and opens the detail card; this file only builds the pieces.

/** After this long without an update, the data is marked as old. */
// MET Norway updates India forecasts every 6 hours and asks for no repeat request within 3 hours,
// so the job runs every 3 hours; older than 7 hours means a run was missed.
const STALE_MS = 7 * 60 * 60 * 1000;

let weatherFile: Promise<WeatherData> | null = null;
export function loadWeather(): Promise<WeatherData> {
  weatherFile ??= fetch('./data/weather.json', { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`weather.json: ${r.status}`);
    return r.json() as Promise<WeatherData>;
  });
  weatherFile.catch(() => (weatherFile = null)); // allow a retry next time
  return weatherFile;
}

export function isStale(data: WeatherData, now = Date.now()): boolean {
  return !data.sample && now - new Date(data.generatedAt).getTime() > STALE_MS;
}

const CONDITION_KEY: Record<WeatherCondition, StringKey> = {
  clear: 'wxClear',
  partly: 'wxPartly',
  cloudy: 'wxCloudy',
  haze: 'wxHaze',
  fog: 'wxFog',
  rain: 'wxRain',
  thunder: 'wxThunder',
  snow: 'wxSnow',
};
export function conditionName(c: WeatherCondition, lang: Lang): string {
  return t(CONDITION_KEY[c] ?? 'wxCloudy', lang);
}

/** Colour band for the badge edge: cold below 10°, warm from 28°, hot from 35°. */
export function tempBand(tempC: number): 'cold' | 'mild' | 'warm' | 'hot' {
  if (tempC < 10) return 'cold';
  if (tempC >= 35) return 'hot';
  if (tempC >= 28) return 'warm';
  return 'mild';
}

const deg = (n: number) => `${Math.round(n)}°`;

// ---- sky icons, drawn in a 12×12 box around (0,0)

function cloud(dx: number, dy: number, s = 1): string {
  return `<g class="wxi-cloud" transform="translate(${dx},${dy}) scale(${s})"><circle cx="-2" cy="0.8" r="2.4"/><circle cx="1.2" cy="-0.6" r="3"/><rect x="-4.4" y="0.8" width="8.6" height="2.4" rx="1.2"/></g>`;
}

export function wxIcon(c: WeatherCondition): string {
  switch (c) {
    case 'clear': return '<circle class="wxi-sun" r="3.8"/>';
    case 'partly': return `<circle class="wxi-sun" cx="-1.6" cy="-1.8" r="3"/>${cloud(1, 1.4, 0.85)}`;
    case 'cloudy': return cloud(0, 0);
    case 'rain': return `${cloud(0, -1.8)}<path class="wxi-rain" d="M-2.6 3.2l-.8 2.4M0 3.2l-.8 2.4M2.6 3.2l-.8 2.4"/>`;
    case 'thunder': return `${cloud(0, -1.8)}<path class="wxi-bolt" d="M.6 2.2-1.6 4.6H0L-.8 6.6 1.8 3.8H.2Z"/>`;
    case 'snow': return `${cloud(0, -1.8)}<g class="wxi-snow"><circle cx="-2.6" cy="4.4" r=".8"/><circle cx="0" cy="5.4" r=".8"/><circle cx="2.6" cy="4.4" r=".8"/></g>`;
    case 'fog': return '<path class="wxi-fog" d="M-5-3h10M-5 0h10M-5 3h10"/>';
    case 'haze': return '<path class="wxi-haze" d="M-5-3h7M-3 0h8M-5 3h7"/>';
    default: return cloud(0, 0);
  }
}

// ---- badge size (screen pixels; liveMap keeps it a fixed size on screen)

export const BADGE = { h: 20, top: -28, bottom: -8 };
const BADGE_FONT = "700 11px system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif";

let ctx: CanvasRenderingContext2D | null = null;
export function badgeWidth(c: CityWeather): number {
  ctx ??= document.createElement('canvas').getContext('2d');
  const text = deg(c.tempC);
  let w = text.length * 7;
  if (ctx) {
    ctx.font = BADGE_FONT;
    w = ctx.measureText(text).width;
  }
  return Math.ceil(22 + w + 7); // padding + icon + gap + text + padding
}

/** One badge, hidden until liveMap decides there is room for it. */
export function badgeSvg(c: CityWeather, i: number, w: number, stale: boolean, lang: Lang): string {
  const x0 = -w / 2;
  const label = `${pick(c.name, lang)}: ${deg(c.tempC)}, ${conditionName(c.condition, lang)}`;
  return `<g class="wx wx--${tempBand(c.tempC)}${stale ? ' wx--old' : ''}" data-wx="${i}" display="none"
             tabindex="0" role="button" aria-label="${esc(label)}">
      <path class="wx__stem" d="M0 ${BADGE.bottom}V-3"/><circle class="wx__pin" r="2"/>
      <rect class="wx__box" x="${x0}" y="${BADGE.top}" width="${w}" height="${BADGE.h}" rx="10"/>
      <g transform="translate(${x0 + 12},${BADGE.top + BADGE.h / 2})">${wxIcon(c.condition)}</g>
      <text class="wx__t" x="${x0 + 21}" y="${BADGE.top + BADGE.h / 2}" dy="0.36em">${deg(c.tempC)}</text>
    </g>`;
}

/** Short hover text (mouse only). */
export function wxTip(c: CityWeather, lang: Lang): string {
  return `<strong>${esc(pick(c.name, lang))} · ${deg(c.tempC)}</strong><span>${esc(conditionName(c.condition, lang))} · ${esc(t('wxHighLow', lang))} ${deg(c.maxC)} / ${deg(c.minC)}</span>`;
}

const WIND_DIR: Record<string, { en: string; hi: string }> = {
  N: { en: 'north', hi: 'उत्तर' }, NE: { en: 'north-east', hi: 'उत्तर-पूर्व' }, E: { en: 'east', hi: 'पूर्व' }, SE: { en: 'south-east', hi: 'दक्षिण-पूर्व' },
  S: { en: 'south', hi: 'दक्षिण' }, SW: { en: 'south-west', hi: 'दक्षिण-पश्चिम' }, W: { en: 'west', hi: 'पश्चिम' }, NW: { en: 'north-west', hi: 'उत्तर-पश्चिम' },
};
function windDirName(dir: string, lang: Lang): string {
  const n = WIND_DIR[dir];
  return n ? n[lang] : dir;
}

const rainText = (mm: number, lang: Lang) =>
  mm > 0 ? `${mm < 1 ? mm.toFixed(1) : Math.round(mm)} mm` : t('wxNoRain', lang);

const istDay = (ms: number) => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 10);

/** "Today", "Tomorrow", else a short weekday and date, for an IST date. */
function dayName(day: string, lang: Lang): string {
  const today = istDay(Date.now());
  if (day === today) return t('wxToday', lang);
  if (day === istDay(Date.parse(`${today}T12:00:00+05:30`) + 86400e3)) return t('wxTomorrow', lang);
  return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })
    .format(new Date(`${day}T12:00:00+05:30`));
}

/** The 3-day outlook in a card: one row per day with sky, high / low and total rain. */
function outlookHtml(days: (DayOutlook | null)[], dates: string[], lang: Lang): string {
  const rows = days
    .map((d, i) => (d && dates[i] ? `<li>
        <span class="wx3__day">${esc(dayName(dates[i], lang))}</span>
        <svg viewBox="-7 -7 14 14" role="img" aria-label="${esc(conditionName(d[3], lang))}"><title>${esc(conditionName(d[3], lang))}</title>${wxIcon(d[3])}</svg>
        <b>${deg(d[1])} / ${deg(d[0])}</b>
        <span class="wx3__rain">${esc(d[2] > 0 ? rainText(d[2], lang) : t('wxNoRainShort', lang))}</span>
      </li>` : ''))
    .join('');
  return rows ? `<h4 class="wx3__head">${esc(t('wxOutlook', lang))}</h4><ul class="wx3">${rows}</ul>` : '';
}

/** The card that opens when a badge is tapped. Always shows the source and time. */
export function wxPop(c: CityWeather, data: WeatherData, lang: Lang): string {
  return `
    <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
    <div class="pop__chips">
      <span>${esc(conditionName(c.condition, lang))}</span>
      ${data.sample ? '<span class="badge-sample">SAMPLE</span>' : ''}
    </div>
    <h3 class="pop__wxhead">
      <svg viewBox="-7 -7 14 14" aria-hidden="true">${wxIcon(c.condition)}</svg>
      ${esc(pick(c.name, lang))} <span class="pop__temp">${deg(c.tempC)}</span>
    </h3>
    ${c.place ? `<p class="pop__place">${esc(c.place)}</p>` : ''}
    <ul class="pop__wx">
      <li><span>${esc(t('wxHighLow', lang))}</span><b>${deg(c.maxC)} / ${deg(c.minC)}</b></li>
      <li><span>${esc(t('wxRain6h', lang))}</span><b>${esc(rainText(c.rainMm, lang))}</b></li>
      ${c.rain24Mm != null ? `<li><span>${esc(t('wxRain24h', lang))}</span><b>${esc(rainText(c.rain24Mm, lang))}</b></li>` : ''}
      <li><span>${esc(t('wxHumidity', lang))}</span><b>${Math.round(c.humidity)}%</b></li>
      ${c.windKph != null ? `<li><span>${esc(t('wxWind', lang))}</span><b>${Math.round(c.windKph)} ${esc(t('wxKmh', lang))}${c.windDir ? ` · ${esc(t('wxFrom', lang))} ${esc(windDirName(c.windDir, lang))}` : ''}</b></li>` : ''}
    </ul>
    ${c.days?.length && data.outlookDays ? outlookHtml(c.days, data.outlookDays, lang) : ''}
    ${isStale(data) ? `<p class="pop__warn">${esc(t('wxOld', lang))}</p>` : ''}
    ${data.highLowNote ? `<p class="pop__note">${esc(data.highLowNote)}</p>` : ''}
    <div class="pop__meta">
      <a href="${esc(safeUrl(data.source.url))}" target="_blank" rel="noopener noreferrer">${esc(data.credit ?? data.source.name)} ↗</a>
      <span>${esc(t('updated', lang))} ${esc(formatTime(data.generatedAt, lang))}</span>
    </div>`;
}

/** Legend and source line under the map, shown while the layer is on. */
export function wxLegend(lang: Lang): string {
  const sw = (band: string, key: StringKey) =>
    `<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="lg-wx lg-wx--${band}" x="-7" y="-5" width="14" height="10" rx="5"/></svg>${esc(t(key, lang))}</li>`;
  return `<span class="livemap__wxhead">${esc(t('wxLegend', lang))}</span><ul>${sw('cold', 'wxCold')}${sw('mild', 'wxMild')}${sw('warm', 'wxWarm')}${sw('hot', 'wxHot')}</ul><p class="livemap__wxhint">${esc(t('wxZoomHint', lang))}</p>`;
}

// ---- rain map: districts coloured by rain expected in the next 24 hours

/** Bands follow IMD's categories for 24-hour rain (amounts here are MET Norway's forecast, not IMD's). */
export type RainBand = 'none' | 'vlight' | 'light' | 'moderate' | 'heavy' | 'vheavy' | 'extreme';
const RAIN_BANDS: [RainBand, number, StringKey][] = [
  ['vlight', 0.1, 'wxRainVLight'], ['light', 2.5, 'wxRainLight'], ['moderate', 15.6, 'wxRainModerate'],
  ['heavy', 64.5, 'wxRainHeavy'], ['vheavy', 115.6, 'wxRainVHeavy'], ['extreme', 204.5, 'wxRainExtreme'],
];
export function rainBand(mm: number): RainBand {
  let band: RainBand = 'none';
  for (const [b, from] of RAIN_BANDS) if (mm >= from) band = b;
  return band;
}

/** The rain map switch and its colour key (key shown only while the rain map is on). */
export function rainControl(on: boolean, lang: Lang): string {
  const sw = (b: RainBand, key: StringKey, range: string) =>
    `<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="wxr-d wxr-d--${b}" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(t(key, lang))} <span class="livemap__wxrange">${range}</span></li>`;
  const ranges = ['0.1–2.4', '2.5–15.5', '15.6–64.4', '64.5–115.5', '115.6–204.4', '≥ 204.5'];
  return `<button type="button" class="livemap__wxrainbtn" data-wxrain aria-pressed="${on}">${esc(t('wxRainMap', lang))}</button>
    ${on ? `<ul>${RAIN_BANDS.map(([b, , key], i) => sw(b, key, `${ranges[i]} mm`)).join('')}</ul>
    <p class="livemap__wxhint">${esc(t('wxRainMapNote', lang))}</p>` : ''}`;
}

export function wxSourceLine(data: WeatherData, lang: Lang): string {
  return `${data.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(t('layerWeatherName', lang))}: <a href="${esc(safeUrl(data.source.url))}" target="_blank" rel="noopener noreferrer">${esc(data.credit ?? data.source.name)} ↗</a> · ${esc(t('updated', lang))} ${esc(formatTime(data.generatedAt, lang))}`;
}

// ---- official district warnings

/** Colour used to shade a district. 'none' = official warning without a colour (severity word only). */
export type ShadeLevel = WarningLevel | 'none';

const LEVEL_RANK: Record<ShadeLevel, number> = { none: 0, yellow: 1, orange: 2, red: 3 };
export const LEVEL_KEY: Record<WarningLevel, StringKey> = { yellow: 'wxWarnYellow', orange: 'wxWarnOrange', red: 'wxWarnRed' };

/** Warnings whose official time has not ended. Expired warnings are never shown. */
export function activeWarnings(data: WeatherData, now = Date.now()): WeatherWarning[] {
  return (data.warnings ?? []).filter((w) => new Date(w.expiresAt).getTime() > now);
}

/** The highest colour among some warnings (it decides the district shade). */
export function topLevel(ws: WeatherWarning[]): ShadeLevel {
  return ws.reduce<ShadeLevel>((top, w) => {
    const l: ShadeLevel = w.level && LEVEL_RANK[w.level] ? w.level : 'none';
    return LEVEL_RANK[l] > LEVEL_RANK[top] ? l : top;
  }, 'none');
}
export function levelRank(l: ShadeLevel): number {
  return LEVEL_RANK[l];
}

/** Issued text in the page language if the issuer gave it, otherwise in the language it was issued. */
export function issued(x: IssuedText | undefined, lang: Lang): { text: string; other: boolean } {
  const mine = lang === 'hi' ? x?.hi : x?.en;
  if (mine) return { text: mine, other: false };
  const other = lang === 'hi' ? x?.en : x?.hi;
  return { text: other ?? '', other: !!other };
}

export function eventName(w: WeatherWarning, lang: Lang): string {
  return issued(w.event, lang).text || issued(w.text, lang).text;
}

export function warnTip(district: string, ws: WeatherWarning[], lang: Lang): string {
  return `<strong>⚠ ${esc(district)}</strong><span>${ws.map((w) => esc(eventName(w, lang))).join(' · ')}</span>`;
}

/** The SAMPLE chip for warnings: they may be real even while city numbers are sample. */
export function warningsAreSample(data: WeatherData): boolean {
  return data.warningsSample ?? data.sample;
}

/** Card for a tapped district: every active warning for it, text exactly as issued. */
export function warnPop(district: string, stateName: string, ws: WeatherWarning[], data: WeatherData, lang: Lang): string {
  const items = [...ws]
    .sort((a, b) => LEVEL_RANK[b.level ?? 'none'] - LEVEL_RANK[a.level ?? 'none'] || b.issuedAt.localeCompare(a.issuedAt))
    .map((w) => {
      const head = issued(w.text, lang);
      const desc = issued(w.description, lang);
      const instr = issued(w.instruction, lang);
      const otherLang = head.other ? t(lang === 'hi' ? 'wxEnglishOnly' : 'wxHindiOnly', lang) : '';
      const level = w.level && LEVEL_KEY[w.level] ? t(LEVEL_KEY[w.level], lang) : '';
      const severity = w.severity ? `${t('wxSeverity', lang)}: ${w.severity}` : '';
      return `
      <div class="wxw-item wxw-item--${w.level ?? 'none'}">
        <strong>${esc(eventName(w, lang))}</strong>
        <span class="wxw-level">${esc([level, severity].filter(Boolean).join(' · '))}</span>
        <p>${esc(head.text)}</p>
        ${desc.text ? `<p>${esc(desc.text)}</p>` : ''}
        ${instr.text ? `<p class="wxw-instr">${esc(instr.text)}</p>` : ''}
        ${otherLang ? `<p class="wxw-note">${esc(otherLang)}</p>` : ''}
        ${w.areaDesc ? `<p class="wxw-meta">${esc(t('wxArea', lang))}: ${esc(w.areaDesc)}</p>` : ''}
        <p class="wxw-meta">
          ${esc(t('alertIssuedBy', lang))}: ${esc(w.issuedBy)} ·
          ${esc(t('wxValidFrom', lang))}: ${esc(formatTime(w.validFrom, lang))} ·
          ${esc(t('alertUntil', lang))}: ${esc(formatTime(w.expiresAt, lang))}
        </p>
        <a href="${esc(safeUrl(w.url))}" target="_blank" rel="noopener noreferrer">${esc(t('wxOfficialLink', lang))} ↗</a>
      </div>`;
    })
    .join('');
  return `
    <button type="button" class="pop__close" aria-label="${esc(t('close', lang))}">×</button>
    <div class="pop__chips">
      <span>⚠ ${esc(t('wxWarnTitle', lang))}</span>
      ${warningsAreSample(data) ? '<span class="badge-sample">SAMPLE</span>' : ''}
    </div>
    <h3>${esc(district)}${stateName ? `, ${esc(stateName)}` : ''}</h3>
    <div class="wxw-list">${items}</div>
    <p class="wxw-note">${esc(t('alertAsIssued', lang))}</p>`;
}

/** Colour key for warnings, shown under the map while warnings are active. */
export function warnLegend(active: WeatherWarning[], lang: Lang): string {
  const levels = new Set(active.map((w) => w.level ?? 'none'));
  const sw = (level: ShadeLevel, label: string) =>
    `<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="wxw-d wxw-d--${level}" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(label)}</li>`;
  const keys = (['yellow', 'orange', 'red'] as WarningLevel[]).filter((l) => levels.has(l)).map((l) => sw(l, t(LEVEL_KEY[l], lang)));
  if (levels.has('none')) keys.push(sw('none', t('wxWarnNoColour', lang)));
  return `<span class="livemap__wxhead">${esc(t('wxWarnLegend', lang))}</span><ul>${keys.join('')}</ul><span>${active.length} ${esc(t('wxWarnCount', lang))}</span>`;
}

/** Where the warnings come from, with time. */
export function warnSourceLine(data: WeatherData, lang: Lang): string {
  const src = data.warningsSource ?? data.source;
  const time = data.warningsUpdatedAt ?? data.generatedAt;
  return `${warningsAreSample(data) ? '<span class="badge-sample">SAMPLE</span> ' : ''}${esc(t('wxWarnTitle', lang))}: <a href="${esc(safeUrl(src.url))}" target="_blank" rel="noopener noreferrer">${esc(src.name)} ↗</a> · ${esc(t('updated', lang))} ${esc(formatTime(time, lang))}`;
}
