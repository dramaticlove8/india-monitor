import type { Lang } from '../data/types';
import { esc } from '../lib/html';
import { t } from '../lib/i18n';
import { statusBar } from './statusBar';

export function topBar(lang: Lang, sample: boolean, query = ''): string {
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
      <button class="lang-btn" type="button" data-action="toggle-lang" aria-label="${esc(t('langSwitchLabel', lang))}" lang="${lang === 'en' ? 'hi' : 'en'}">
        ${esc(t('langSwitch', lang))}
      </button>
    </header>
    ${statusBar(lang, sample)}`;
}
