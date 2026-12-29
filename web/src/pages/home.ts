import type { AppData, Lang } from '../data/types';
import { activeAlerts } from '../data/load';
import { alertStrip } from '../components/alertStrip';
import { liveMapShell } from '../components/liveMap';
import { marketPanel } from '../components/marketPanel';
import { storyList } from '../components/storyCard';
import { inPageLanguageFirst } from '../lib/storyOrder';
import { warningsPanelShell } from '../components/warningsPanel';
import { airWorstShell } from '../components/airLayer';
import { busiestPortsShell } from '../components/portsLayer';
import { firesTodayShell } from '../components/firesPanels'; // fires: fires today
import { esc } from '../lib/html';
import { t } from '../lib/i18n';

export function homePage(data: AppData, lang: Lang): string {
  const top10 = inPageLanguageFirst(data.stories, lang).slice(0, 10);
  return `
    ${alertStrip(activeAlerts(data.alerts), lang)}
    <!-- internet layer: ongoing shutdown line (filled by internetLayer.ts fillNetAlert; hidden most days) -->
    <div class="netalert" data-net-alert hidden></div>
    <div class="dash">
      ${liveMapShell(data, lang)}
      <div class="dash__grid">
        <section class="panel panel--news" aria-labelledby="top-title">
          <header class="panel__head">
            <h2 id="top-title">${esc(t('topTitle', lang))}</h2>
            ${data.storiesSample ? '<span class="badge-sample">SAMPLE</span>' : ''}
          </header>
          ${storyList(top10, lang, { showRank: true, sample: data.storiesSample })}
        </section>
        ${warningsPanelShell(lang)}
        ${airWorstShell(lang) /* air quality: worst cities (airLayer.ts) */}
        ${firesTodayShell(lang) /* fires: fires seen today (firesPanels.ts) */}
        ${busiestPortsShell(lang) /* ports: busiest ports this week (portsLayer.ts) */}
        ${marketPanel(data.market, lang)}
      </div>
    </div>`;
}
