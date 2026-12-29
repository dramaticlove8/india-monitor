import type { AirportReport, AirportWx, CityWeather, DayOutlook, HourStep, IssuedText, Lang, WarningLevel, WeatherCondition, WeatherData, WeatherWarning } from '../data/types';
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
      <g class="wx__body"><rect class="wx__box" x="${x0}" y="${BADGE.top}" width="${w}" height="${BADGE.h}" rx="10"/>
      <g transform="translate(${x0 + 12},${BADGE.top + BADGE.h / 2})">${wxIcon(c.condition)}</g>
      <text class="wx__t" x="${x0 + 21}" y="${BADGE.top + BADGE.h / 2}" dy="0.36em">${deg(c.tempC)}</text></g>
    </g>`;
}

/**
 * Moves a badge's label off its usual spot above the place (dx, dy in screen pixels), keeping
 * the pin on the place and pointing the stem at the moved label. 0, 0 puts it back.
 */
export function placeBadge(el: SVGGElement, dx: number, dy: number, w: number): void {
  const body = el.querySelector('.wx__body');
  const stem = el.querySelector('.wx__stem');
  if (!body || !stem) return;
  if (dx || dy) body.setAttribute('transform', `translate(${dx},${dy})`);
  else body.removeAttribute('transform');
  const d = !dx && !dy ? `M0 ${BADGE.bottom}V-3`
    : !dx ? `M0 3V${BADGE.top + dy}` // below: from the pin down to the label's top
      : dx < 0 ? `M${dx + w / 2} 0H-3` : `M${dx - w / 2} 0H3`; // beside: across to the label's edge
  stem.setAttribute('d', d);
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

/**
 * Sunrise and sunset (ms, UTC) for a date and place, with NOAA's solar calculator formulas
 * (sun's centre 0.833° below the horizon, for refraction and the sun's radius). null near the poles.
 */
export function sunTimes(lat: number, lon: number, dayIst: string): { rise: number; set: number } | null {
  const rad = Math.PI / 180;
  const noonUtc = Date.parse(`${dayIst}T12:00:00Z`);
  const jc = (noonUtc / 86400e3 + 2440587.5 - 2451545) / 36525;
  const L0 = (280.46646 + jc * (36000.76983 + jc * 0.0003032)) % 360;
  const M = 357.52911 + jc * (35999.05029 - 0.0001537 * jc);
  const e = 0.016708634 - jc * (0.000042037 + 0.0000001267 * jc);
  const C = Math.sin(M * rad) * (1.914602 - jc * (0.004817 + 0.000014 * jc)) + Math.sin(2 * M * rad) * (0.019993 - 0.000101 * jc) + Math.sin(3 * M * rad) * 0.000289;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * jc) * rad);
  const eps0 = 23 + (26 + (21.448 - jc * (46.815 + jc * (0.00059 - jc * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos((125.04 - 1934.136 * jc) * rad);
  const decl = Math.asin(Math.sin(eps * rad) * Math.sin(lambda * rad));
  const y = Math.tan((eps / 2) * rad) ** 2;
  const eqTime = 4 / rad * (y * Math.sin(2 * L0 * rad) - 2 * e * Math.sin(M * rad) + 4 * e * y * Math.sin(M * rad) * Math.cos(2 * L0 * rad)
    - 0.5 * y * y * Math.sin(4 * L0 * rad) - 1.25 * e * e * Math.sin(2 * M * rad));
  const cosH = (Math.cos(90.833 * rad) - Math.sin(lat * rad) * Math.sin(decl)) / (Math.cos(lat * rad) * Math.cos(decl));
  if (cosH < -1 || cosH > 1) return null;
  const ha = Math.acos(cosH) / rad;
  const noonMin = 720 - 4 * lon - eqTime; // solar noon, minutes after 00:00 UTC
  const day0 = Date.parse(`${dayIst}T00:00:00Z`);
  return { rise: day0 + (noonMin - 4 * ha) * 60e3, set: day0 + (noonMin + 4 * ha) * 60e3 };
}

const clock = (ms: number, lang: Lang) =>
  new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(new Date(ms));

/** WHO UV index categories. */
function uvWord(uv: number): StringKey {
  if (uv < 3) return 'wxUvLow';
  if (uv < 6) return 'wxUvModerate';
  if (uv < 8) return 'wxUvHigh';
  if (uv < 11) return 'wxUvVHigh';
  return 'wxUvExtreme';
}

/** An IST hour as "9 pm" / "रात 9 बजे" style text. */
function hourName(h: number, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { hour: 'numeric', hour12: true, timeZone: 'UTC' })
    .format(new Date(Date.UTC(2000, 0, 1, h)));
}

/** Next 24 hours: temperature line with values, rain bars under it, hours along the bottom. */
function hourlyHtml(steps: HourStep[], lang: Lang): string {
  if (steps.length < 2) return '';
  const colW = 280 / steps.length;
  const temps = steps.map((s) => s[1]);
  const lo = Math.min(...temps);
  const span = Math.max(Math.max(...temps) - lo, 4);
  const y = (tC: number) => 40 - ((tC - lo) / span) * 24;
  const x = (i: number) => colW * i + colW / 2;
  const pts = steps.map((s, i) => `${x(i).toFixed(1)},${y(s[1]).toFixed(1)}`).join(' ');
  const maxRain = Math.max(5, ...steps.map((s) => s[2]));
  const cols = steps.map((s, i) => {
    const bh = s[2] > 0 ? Math.max(2, (s[2] / maxRain) * 16) : 0;
    return `<text class="wxh__t" x="${x(i)}" y="${y(s[1]) - 5}">${deg(s[1])}</text>
      <circle class="wxh__dot" cx="${x(i)}" cy="${y(s[1])}" r="2.2"/>
      ${bh ? `<rect class="wxh__bar" x="${x(i) - 7}" y="${66 - bh}" width="14" height="${bh}" rx="1.5"/><text class="wxh__mm" x="${x(i)}" y="${64 - bh}">${s[2] < 1 ? s[2].toFixed(1) : Math.round(s[2])}</text>` : ''}
      <text class="wxh__h" x="${x(i)}" y="80">${esc(hourName(s[0], lang))}</text>`;
  }).join('');
  const label = steps.map((s) => `${hourName(s[0], lang)} ${deg(s[1])}${s[2] > 0 ? `, ${s[2]} mm` : ''}`).join('; ');
  return `<h4 class="wx3__head">${esc(t('wxNext24', lang))}</h4>
    <svg class="wxh" viewBox="0 0 280 84" role="img" aria-label="${esc(label)}">
      <line class="wxh__base" x1="0" y1="66.5" x2="280" y2="66.5"/>
      <polyline class="wxh__line" points="${pts}"/>${cols}
    </svg>
    <p class="wxh__note">${esc(t('wxChartNote', lang))}</p>`;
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
      ${c.feelsC != null && c.feelsC !== c.tempC ? `<li><span>${esc(t('wxFeels', lang))}</span><b>${deg(c.feelsC)}</b></li>` : ''}
      <li><span>${esc(t('wxHighLow', lang))}</span><b>${deg(c.maxC)} / ${deg(c.minC)}</b></li>
      ${(() => { const s = sunTimes(c.lat, c.lon, istDay(Date.now())); return s ? `<li><span>${esc(t('wxSun', lang))}</span><b>${esc(clock(s.rise, lang))} / ${esc(clock(s.set, lang))}</b></li>` : ''; })()}
      ${c.uv != null ? `<li><span>${esc(t('wxUv', lang))}</span><b>${c.uv < 1 ? c.uv : Math.round(c.uv)} · ${esc(t(uvWord(c.uv), lang))}</b></li>` : ''}
      <li><span>${esc(t('wxRain6h', lang))}</span><b>${esc(rainText(c.rainMm, lang))}</b></li>
      ${c.rain24Mm != null ? `<li><span>${esc(t('wxRain24h', lang))}</span><b>${esc(rainText(c.rain24Mm, lang))}</b></li>` : ''}
      <li><span>${esc(t('wxHumidity', lang))}</span><b>${Math.round(c.humidity)}%</b></li>
      ${c.windKph != null ? `<li><span>${esc(t('wxWind', lang))}</span><b>${Math.round(c.windKph)} ${esc(t('wxKmh', lang))}${c.windDir ? ` · ${esc(t('wxFrom', lang))} ${esc(windDirName(c.windDir, lang))}` : ''}</b></li>` : ''}
    </ul>
    ${c.hourly?.length ? hourlyHtml(c.hourly, lang) : ''}
    ${c.days?.length && data.outlookDays ? outlookHtml(c.days, data.outlookDays, lang) : ''}
    ${isStale(data) ? `<p class="pop__warn">${esc(t('wxOld', lang))}</p>` : ''}
    ${data.highLowNote ? `<p class="pop__note">${esc(lang === 'en' ? data.highLowNote : t('wxDerivedNote', lang))}</p>` : ''}
    <p class="pop__note">${esc(t('wxSunNote', lang))}</p>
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

// ---- temperature map: districts coloured by the next 24 hours' high or low, in 5° steps
export const TEMP_STEPS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45];
/** 0 = below 0°, 1 = 0–4°, … 10 = 45° and above. */
export function tempStep(tC: number): number {
  let n = 0;
  for (const from of TEMP_STEPS) if (tC >= from) n++;
  return n;
}

// ---- wind arrows: size and colour by speed
export function windBand(kph: number): 0 | 1 | 2 | 3 | 4 {
  if (kph < 5) return 0;
  if (kph < 15) return 1;
  if (kph < 30) return 2;
  if (kph < 50) return 3;
  return 4;
}
/** One arrow pointing up (north), centred on (0,0); rotate it to where the wind blows to. */
export function windArrow(band: number): string {
  const L = [0, 7, 9, 11, 13][band];
  return band === 0
    ? '<circle r="1.6"/>'
    : `<path d="M0,${L} L0,${-L + 3}"/><path class="wxa__head" d="M0,${-L} L-3.2,${-L + 4.5} L3.2,${-L + 4.5} Z"/>`;
}

export type WxView = 'off' | 'rain' | 'high' | 'low';

/** The map view switches (rain / highs / lows, one at a time; wind on its own) and the active key. */
export function mapControl(view: WxView, wind: boolean, lang: Lang): string {
  const btn = (v: WxView, key: StringKey) =>
    `<button type="button" class="livemap__wxrainbtn" data-wxview="${v}" aria-pressed="${view === v}">${esc(t(key, lang))}</button>`;
  let key = '';
  if (view === 'rain') {
    const ranges = ['0.1–2.4', '2.5–15.5', '15.6–64.4', '64.5–115.5', '115.6–204.4', '≥ 204.5'];
    key = `<ul>${RAIN_BANDS.map(([b, , k], i) => `<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="wxr-d wxr-d--${b}" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${esc(t(k, lang))} <span class="livemap__wxrange">${ranges[i]} mm</span></li>`).join('')}</ul>
      <p class="livemap__wxhint">${esc(t('wxRainMapNote', lang))}</p>`;
  } else if (view === 'high' || view === 'low') {
    const label = (n: number) => (n === 0 ? `< 0°` : n === TEMP_STEPS.length ? `≥ ${TEMP_STEPS[n - 1]}°` : `${TEMP_STEPS[n - 1]}–${TEMP_STEPS[n] - 1}°`);
    key = `<ul class="livemap__wxtemps">${TEMP_STEPS.concat(99).map((_, n) => `<li><svg viewBox="-8 -8 16 16" aria-hidden="true"><rect class="wxt-d wxt-d--${n}" x="-7" y="-5" width="14" height="10" rx="2"/></svg>${label(n)}</li>`).join('')}</ul>
      <p class="livemap__wxhint">${esc(t(view === 'high' ? 'wxHighMapNote' : 'wxLowMapNote', lang))}</p>`;
  }
  if (wind) {
    const keys: [number, StringKey, string][] = [[1, 'wxWindLight', '5–14'], [2, 'wxWindModerate', '15–29'], [3, 'wxWindStrong', '30–49'], [4, 'wxWindVStrong', '≥ 50']];
    key += `<ul>${keys.map(([b, k, r]) => `<li><svg viewBox="-9 -14 18 28" aria-hidden="true"><g class="wxa__a wxa__a--${b}">${windArrow(b)}</g></svg>${esc(t(k, lang))} <span class="livemap__wxrange">${r} ${esc(t('wxKmh', lang))}</span></li>`).join('')}</ul>
      <p class="livemap__wxhint">${esc(t('wxWindNote', lang))}</p>`;
  }
  return `<span class="livemap__wxhead">${esc(t('wxMapShows', lang))}</span>
    ${btn('rain', 'wxViewRain')}${btn('high', 'wxViewHigh')}${btn('low', 'wxViewLow')}
    <button type="button" class="livemap__wxrainbtn" data-wxwind aria-pressed="${wind}">${esc(t('wxViewWind', lang))}</button>
    ${key}`;
}

// ---- airports: visibility now, worst first
const AIR_WX: Record<AirportWx, StringKey> = {
  fog: 'wxAirFog', mist: 'wxAirMist', haze: 'wxAirHaze', smoke: 'wxAirSmoke', dust: 'wxAirDust', rain: 'wxAirRain', thunder: 'wxAirThunder', none: 'wxAirClear',
};
const visText = (m: number) => (m >= 9999 ? '10+ km' : m >= 1000 ? `${(m / 1000).toFixed(m % 1000 ? 1 : 0)} km` : `${m} m`);

/** A closed list under the map; its summary names the fogged airports (under 1,000 m). */
export function airportsHtml(data: WeatherData, lang: Lang): string {
  const list = [...(data.airports ?? [])].sort((a, b) => a.visM - b.visM);
  if (!list.length || !data.airportsSource) return '';
  const fog = list.filter((a) => a.visM < 1000);
  const row = (a: AirportReport) => `<li class="${a.visM < 1000 ? 'is-fog' : ''}" title="${esc(a.raw)}">
      <span title="${esc(pick(a.name, lang))}">${esc(pick(a.name, lang))}</span><b>${esc(visText(a.visM))}</b><span class="livemap__airwx">${esc(t(AIR_WX[a.wx], lang))}</span>
      <span class="livemap__airtime">${esc(clock(Date.parse(a.obs), lang))}</span></li>`;
  return `<details class="livemap__wxair">
    <summary>${esc(t('wxAirports', lang))}${fog.length ? ` · <span class="livemap__airfog">${esc(t('wxAirportsFog', lang))} ${fog.map((a) => esc(pick(a.name, lang))).join(', ')}</span>` : ''}</summary>
    <ul>${list.map(row).join('')}</ul>
    <p class="livemap__wxhint">${esc(t('wxAirportsNote', lang))}</p>
    <p class="livemap__wxhint"><a href="${esc(safeUrl(data.airportsSource.url))}" target="_blank" rel="noopener noreferrer">${esc(data.airportsSource.name)} ↗</a>${data.airportsUpdatedAt ? ` · ${esc(t('updated', lang))} ${esc(formatTime(data.airportsUpdatedAt, lang))}` : ''}</p>
  </details>`;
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
