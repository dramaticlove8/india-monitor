import type { AppData, Lang, Story } from '../data/types';
import { getState } from '../data/states';
import { storyList } from '../components/storyCard';
import { inPageLanguageFirst } from '../lib/storyOrder';
import { esc } from '../lib/html';
import { topicName, t } from '../lib/i18n';

/** Matches in either language, plus state and topic names. */
function matches(story: Story, q: string): boolean {
  const state = getState(story.state);
  const haystack = [
    story.headline.en, story.headline.hi,
    story.summary.en, story.summary.hi,
    story.source.name,
    state?.name.en, state?.name.hi,
    topicName(story.topic, 'en'), topicName(story.topic, 'hi'),
  ].join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((word) => haystack.includes(word));
}

export function searchPage(data: AppData, query: string, lang: Lang): string {
  const results = query.trim() ? inPageLanguageFirst(data.stories.filter((s) => matches(s, query)), lang) : [];
  return `
    <a class="back" href="#/">${esc(t('back', lang))}</a>
    <h1 class="page-head">${esc(t('searchTitle', lang))} “${esc(query)}”</h1>
    ${results.length ? storyList(results, lang, { sample: data.storiesSample }) : `<p class="empty">${esc(t('searchNone', lang))}</p>`}
    <div data-search-gas="${esc(query)}"></div>
    <!-- government updates: matching official releases (filled by governmentLayer.ts fillGovSearch) -->
    <div class="gov-search-box" data-search-gov hidden></div>
    <!-- fires layer: districts and parks with satellite fire detections (filled by firesPanels.ts fillFiresSearch) -->
    <div class="fi-search-box" data-search-fires hidden></div>`; // oil & gas pipelines layer (filled by fillGasSearch) above
}
