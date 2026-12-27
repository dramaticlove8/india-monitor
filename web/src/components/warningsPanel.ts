import type { Lang, WeatherData, WeatherWarning } from '../data/types';
import { getState } from '../data/states';
import { esc, formatTime, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import {
  LEVEL_KEY, activeWarnings, eventName, issued, levelRank, loadWeather, warnSourceLine, warningsAreSample,
} from './weatherLayer';

// Panel beside Market: every active official weather warning, one row each
// (colour, hazard as issued, districts, until when). Tap a row for the full
// text exactly as issued, the issuer and the official link.
// Filled in after weather.json loads; expired warnings drop out on their own.

const SHOW_FIRST = 6;

export function warningsPanelShell(lang: Lang): string {
  return `
    <section class="panel wpanel" aria-labelledby="warn-title" data-warn-panel hidden>
      <header class="panel__head">
        <h2 id="warn-title">${esc(t('wpTitle', lang))}</h2>
        <span class="wpanel__count"></span>
      </header>
      <div class="wpanel__body"></div>
    </section>`;
}

function untilText(iso: string, lang: Lang): string {
  return [t('wpUntilBefore', lang), formatTime(iso, lang), t('wpUntilAfter', lang)].filter(Boolean).join(' ');
}

/** "Panchkula, Ambala +2 · Haryana" from the warning's districts. */
function whereText(w: WeatherWarning, lang: Lang): string {
  const names = w.districts.map(([, d]) => d);
  const states = [...new Set(w.districts.map(([s]) => s))]
    .map((code) => getState(code))
    .filter((s) => !!s)
    .map((s) => pick(s!.name, lang));
  if (!names.length) return w.areaDesc ?? (w.unmappedDistricts ?? []).join(', ');
  const shown = names.slice(0, 3).join(', ');
  const more = names.length > 3 ? ` +${names.length - 3}` : '';
  return `${shown}${more}${states.length ? ` · ${states.join(', ')}` : ''}`;
}

/** One warning row (also used on state pages). */
export function warningRow(w: WeatherWarning, lang: Lang, hidden: boolean): string {
  const level = w.level ?? 'none';
  const head = issued(w.text, lang);
  const instr = issued(w.instruction, lang);
  const levelName = w.level && LEVEL_KEY[w.level] ? t(LEVEL_KEY[w.level], lang) : '';
  const severity = w.severity ? `${t('wxSeverity', lang)}: ${w.severity}` : '';
  const otherLang = head.other ? t(lang === 'hi' ? 'wxEnglishOnly' : 'wxHindiOnly', lang) : '';
  return `
    <li class="wrow wrow--${esc(level)}"${hidden ? ' hidden' : ''}>
      <details>
        <summary>
          <span class="wrow__sw" aria-hidden="true"></span>
          <span class="wrow__main">
            <strong>${esc(eventName(w, lang))}</strong>
            <span class="wrow__where">${esc(whereText(w, lang))}</span>
          </span>
          <span class="wrow__until">${esc(untilText(w.expiresAt, lang))}</span>
        </summary>
        <div class="wrow__more">
          ${levelName || severity ? `<p class="wrow__meta">${esc([levelName, severity].filter(Boolean).join(' · '))}</p>` : ''}
          <p>${esc(head.text)}</p>
          ${instr.text ? `<p class="wrow__instr">${esc(instr.text)}</p>` : ''}
          ${otherLang ? `<p class="wrow__meta">${esc(otherLang)}</p>` : ''}
          <p class="wrow__meta">${esc(t('alertIssuedBy', lang))}: ${esc(w.issuedBy)}</p>
          <a href="${esc(safeUrl(w.url))}" target="_blank" rel="noopener noreferrer">${esc(t('wxOfficialLink', lang))} ↗</a>
        </div>
      </details>
    </li>`;
}

function body(data: WeatherData, active: WeatherWarning[], lang: Lang): string {
  const sorted = [...active].sort(
    (a, b) => levelRank(b.level ?? 'none') - levelRank(a.level ?? 'none') || a.expiresAt.localeCompare(b.expiresAt),
  );
  const list = sorted.length
    ? `<ul class="wpanel__list">${sorted.map((w, i) => warningRow(w, lang, i >= SHOW_FIRST)).join('')}</ul>
       ${sorted.length > SHOW_FIRST ? `<button type="button" class="wpanel__all" data-action="warn-all">${esc(t('wpShowAll', lang))} (${sorted.length})</button>` : ''}`
    : `<p class="wpanel__none">${esc(t('statusNoWarnings', lang))}</p>`;
  return `
    ${list}
    <div class="wpanel__foot">
      <p class="wpanel__src">${warnSourceLine(data, lang)} · ${esc(t('alertAsIssued', lang))}</p>
      ${sorted.length ? `<button type="button" class="wpanel__map" data-action="show-warnings">${esc(t('statusSeeMap', lang))} →</button>` : ''}
    </div>`;
}

let refreshTimer = 0;

/** Fills the panel. Safe to call after every render. */
export function fillWarningsPanel(root: HTMLElement, lang: Lang): void {
  const panel = root.querySelector<HTMLElement>('[data-warn-panel]');
  if (!panel) return;
  loadWeather()
    .then((d) => {
      if (!panel.isConnected || !d.warnings) return;
      const active = activeWarnings(d);
      panel.querySelector('.wpanel__count')!.innerHTML =
        `${warningsAreSample(d) ? '<span class="badge-sample">SAMPLE</span> ' : ''}${active.length}`;
      panel.querySelector('.wpanel__body')!.innerHTML = body(d, active, lang);
      panel.hidden = false;
      panel.querySelector('[data-action="warn-all"]')?.addEventListener('click', (e) => {
        panel.querySelectorAll<HTMLElement>('.wrow[hidden]').forEach((li) => (li.hidden = false));
        (e.currentTarget as HTMLElement).remove();
      });
      // Re-draw when the next warning ends, so expired ones never stay on screen.
      clearTimeout(refreshTimer);
      const next = Math.min(...active.map((w) => new Date(w.expiresAt).getTime()));
      if (Number.isFinite(next)) {
        refreshTimer = window.setTimeout(() => fillWarningsPanel(root, lang), Math.max(1000, next - Date.now() + 1000));
      }
    })
    .catch(() => {
      /* panel stays hidden */
    });
}
