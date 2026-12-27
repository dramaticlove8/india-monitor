import type { AppData, Lang } from '../data/types';
import { activeAlerts } from '../data/load';
import { alertStrip } from '../components/alertStrip';
import { liveMapShell } from '../components/liveMap';
import { marketPanel } from '../components/marketPanel';
import { storyList } from '../components/storyCard';
import { esc } from '../lib/html';
import { t } from '../lib/i18n';

export function homePage(data: AppData, lang: Lang): string {
  const top10 = data.stories.slice(0, 10);
  return `
    ${alertStrip(activeAlerts(data.alerts), lang)}
    <p class="tagline">${esc(t('tagline', lang))}</p>
    <div class="layout">
      <div class="layout__main">
        ${liveMapShell(data, lang)}
        <section aria-labelledby="top-title">
          <h2 id="top-title" class="section-title">${esc(t('topTitle', lang))}</h2>
          ${storyList(top10, lang, { showRank: true, sample: data.sample })}
        </section>
      </div>
      <aside class="layout__side">
        ${marketPanel(data.market, lang)}
      </aside>
    </div>`;
}
