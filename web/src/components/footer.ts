import type { Lang } from '../data/types';
import { esc, formatTime } from '../lib/html';
import { t } from '../lib/i18n';

export function footer(lang: Lang, generatedAt?: string): string {
  return `
    <footer class="footer">
      <nav aria-label="Footer">
        <a href="#/page/sources">${esc(t('footerSources', lang))}</a>
        <a href="#/page/corrections">${esc(t('footerCorrections', lang))}</a>
        <a href="#/page/privacy">${esc(t('footerPrivacy', lang))}</a>
        <a href="#/page/contact">${esc(t('footerContact', lang))}</a>
      </nav>
      <p>${esc(t('footerNote', lang))}</p>
      ${generatedAt ? `<p class="fine">${esc(t('dataAsOf', lang))}: ${esc(formatTime(generatedAt, lang))}</p>` : ''}
      <p class="fine">© ${new Date().getFullYear()} ${esc(t('appName', lang))}</p>
    </footer>`;
}
