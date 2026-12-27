import type { Lang, MarketData } from '../data/types';
import { esc, formatDate } from '../lib/html';
import { pick, t } from '../lib/i18n';

export function marketPanel(market: MarketData, lang: Lang): string {
  return `
    <section class="card market" aria-labelledby="market-title">
      <h2 id="market-title">${esc(t('marketTitle', lang))}</h2>
      <h3 class="subhead">${esc(t('marketWhy', lang))}</h3>
      <ol class="market__why">
        ${market.why.map((line) => `<li>${esc(pick(line, lang))}</li>`).join('')}
      </ol>
      <h3 class="subhead">${esc(t('marketEvents', lang))}</h3>
      <ul class="market__events">
        ${market.events
          .map(
            (e) => `
          <li>
            <time datetime="${esc(e.date)}">${esc(formatDate(e.date, lang))}</time>
            <span>${esc(pick(e.title, lang))}</span>
          </li>`,
          )
          .join('')}
      </ul>
      <p class="fine">${esc(t('marketDisclaimer', lang))}</p>
    </section>`;
}
