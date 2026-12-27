import type { AppData, Lang } from '../data/types';
import { activeAlerts } from '../data/load';
import { getState } from '../data/states';
import { alertStrip } from '../components/alertStrip';
import { storyList } from '../components/storyCard';
import { stateDashShell } from '../components/stateDash';
import { inPageLanguageFirst } from '../lib/storyOrder';
import { esc } from '../lib/html';
import { pick, t } from '../lib/i18n';

export function statePage(data: AppData, code: string, lang: Lang): string {
  const state = getState(code);
  if (!state) {
    return `<a class="back" href="#/">${esc(t('back', lang))}</a><p class="empty">${esc(t('notFound', lang))}</p>`;
  }

  const stories = inPageLanguageFirst(data.stories.filter((s) => s.state === code), lang);
  const alerts = activeAlerts(data.alerts).filter((a) => a.states.includes(code));
  const kind = t(state.kind === 'ut' ? 'stateKindUt' : 'stateKindState', lang);

  return `
    <a class="back" href="#/">${esc(t('back', lang))}</a>
    <header class="page-head">
      <p class="muted">${esc(kind)}</p>
      <h1>${esc(pick(state.name, lang))}</h1>
    </header>
    ${stateDashShell(code, lang)}
    ${alerts.length ? `<h2 class="section-title">${esc(t('stateAlerts', lang))}</h2>${alertStrip(alerts, lang)}` : ''}
    <h2 class="section-title">${esc(t('stateNews', lang))} · ${stories.length}</h2>
    ${stories.length ? storyList(stories, lang, { sample: data.storiesSample }) : `<p class="empty">${esc(t('stateNoStories', lang))}</p>`}`;
}
