import type { Lang, Story } from '../data/types';
import { getState } from '../data/states';
import { esc, formatTime, safeUrl } from '../lib/html';
import { pick, t, topicName } from '../lib/i18n';

function stateLabel(code: string, lang: Lang): string {
  if (code === 'national') return `<span class="chip chip--national">${esc(t('national', lang))}</span>`;
  const s = getState(code);
  if (!s) return '';
  return `<a class="chip chip--state" href="#/state/${esc(code)}">${esc(pick(s.name, lang))}</a>`;
}

function whatsappLink(story: Story, lang: Lang): string {
  const text = `${pick(story.headline, lang)}\n${pick(story.summary, lang)}\n${safeUrl(story.source.url)}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** Real stories are shown in the one language the source wrote them in, never translated. */
const WRITTEN_IN: Record<Lang, { en: string; hi: string }> = {
  hi: { en: 'In Hindi', hi: 'हिंदी में' },
  en: { en: 'In English', hi: 'अंग्रेज़ी में' },
};

export function storyCard(story: Story, lang: Lang, opts: { showRank?: boolean; sample?: boolean } = {}): string {
  const url = safeUrl(story.source.url);
  // `lang` on the text so screen readers and fonts use the story's own language.
  const textLang = story.lang ? ` lang="${story.lang}"` : '';
  const otherLang = story.lang && story.lang !== lang ? `<span class="chip chip--lang">${esc(WRITTEN_IN[story.lang][lang])}</span>` : '';
  return `
    <article class="story" id="story-${esc(story.id)}">
      ${opts.showRank ? `<span class="story__rank" aria-hidden="true">${story.rank}</span>` : ''}
      <div class="story__body">
        <div class="story__chips">
          ${stateLabel(story.state, lang)}
          <span class="chip">${esc(topicName(story.topic, lang))}</span>
          ${otherLang}
          ${opts.sample ? '<span class="chip chip--sample">SAMPLE</span>' : ''}
        </div>
        <h3 class="story__headline"${textLang}>${esc(pick(story.headline, lang))}</h3>
        <p class="story__summary"${textLang}>${esc(pick(story.summary, lang))}</p>
        ${story.confirmed ? '' : `<p class="story__unconfirmed">${esc(t('unconfirmed', lang))}</p>`}
        <div class="story__meta">
          <a class="story__source" href="${esc(url)}" target="_blank" rel="noopener noreferrer">
            ${esc(story.source.name)} ↗
          </a>
          <span>${esc(t('updated', lang))} ${esc(formatTime(story.updatedAt, lang))}</span>
          ${story.outlets > 1 ? `<span>${story.outlets} ${esc(t('outlets', lang))}</span>` : ''}
        </div>
        <a class="share" href="${esc(whatsappLink(story, lang))}" target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.3Z"/></svg>
          ${esc(t('share', lang))}
        </a>
      </div>
    </article>`;
}

export function storyList(stories: Story[], lang: Lang, opts: { showRank?: boolean; sample?: boolean } = {}): string {
  return `<div class="story-list">${stories.map((s) => storyCard(s, lang, opts)).join('')}</div>`;
}
