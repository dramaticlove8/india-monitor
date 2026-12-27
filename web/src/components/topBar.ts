import type { Lang } from '../data/types';
import type { Theme } from '../app/store';
import { esc } from '../lib/html';
import { t } from '../lib/i18n';
import { statusBar } from './statusBar';

const SUN =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></g></svg>';
const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z"/></svg>';

export function topBar(lang: Lang, sample: boolean, query = '', theme: Theme = 'dark'): string {
  const toLight = theme === 'dark';
  const themeLabel = t(toLight ? 'themeToLight' : 'themeToDark', lang);
  return `
    <header class="topbar">
      <a class="logo" href="#/" aria-label="${esc(t('appName', lang))}">
        <svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#141414"/><circle cx="32" cy="32" r="16" fill="none" stroke="#f59e0b" stroke-width="5"/><circle cx="32" cy="32" r="5" fill="#22c55e"/></svg>
        <span>${esc(t('appName', lang))}</span>
      </a>
      <span class="topbar__tag">${esc(t('tagline', lang))}</span>
      <form class="search" role="search" data-action="search">
        <label class="visually-hidden" for="q">${esc(t('searchLabel', lang))}</label>
        <input id="q" name="q" type="search" value="${esc(query)}" placeholder="${esc(t('searchPlaceholder', lang))}" autocomplete="off" />
      </form>
      <button class="theme-btn" type="button" data-action="toggle-theme" aria-label="${esc(themeLabel)}" title="${esc(themeLabel)}">${toLight ? SUN : MOON}</button>
      <button class="lang-btn" type="button" data-action="toggle-lang" aria-label="${esc(t('langSwitchLabel', lang))}" lang="${lang === 'en' ? 'hi' : 'en'}">
        ${esc(t('langSwitch', lang))}
      </button>
    </header>
    ${statusBar(lang, sample)}`;
}
