import type { Alert, Lang } from '../data/types';
import { getState } from '../data/states';
import { esc, formatTime } from '../lib/html';
import { pick, t } from '../lib/i18n';

/** Red strip, one line per warning. Rendered only when at least one official warning is active. */
export function alertStrip(alerts: Alert[], lang: Lang): string {
  if (alerts.length === 0) return '';
  return `
    <section class="alerts" aria-label="${esc(t('alertTitle', lang))}">
      ${alerts.map((a) => alertItem(a, lang)).join('')}
    </section>`;
}

function alertItem(a: Alert, lang: Lang): string {
  const states = a.states
    .map((code) => {
      const s = getState(code);
      return s ? `<a href="#/state/${esc(code)}">${esc(pick(s.name, lang))}</a>` : esc(code);
    })
    .join(', ');
  // One line (issuer label, states, start of the text); tap to open the full text.
  // The text itself is never changed, only cut short on screen until opened.
  return `
    <details class="alert alert--${esc(a.severity)}" role="alert">
      <summary class="alert__head">
        <span class="alert__icon" aria-hidden="true">⚠</span>
        <strong>${esc(t('alertTitle', lang))}</strong>
        <span class="alert__states">${states}</span>
        <span class="alert__line">${esc(pick(a.text, lang))}</span>
        <span class="alert__more">${esc(t('alertMore', lang))}</span>
      </summary>
      <p class="alert__text">${esc(pick(a.text, lang))}</p>
      <p class="alert__meta">
        ${esc(t('alertIssuedBy', lang))}: ${esc(a.issuedBy)} ·
        ${esc(t('alertUntil', lang))}: ${esc(formatTime(a.expiresAt, lang))} ·
        ${esc(t('alertAsIssued', lang))}
      </p>
    </details>`;
}
