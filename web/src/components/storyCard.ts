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

/** "25 min ago" / "3 h ago" for today's news; the date after a day. Full time is in the title. */
function shortTime(iso: string, lang: Lang, now = Date.now()): string {
  const mins = Math.round((now - new Date(iso).getTime()) / 60000);
  if (mins >= 0 && mins < 60) return lang === 'hi' ? `${Math.max(1, mins)} मिनट पहले` : `${Math.max(1, mins)} min ago`;
  if (mins >= 60 && mins < 24 * 60) {
    const h = Math.floor(mins / 60);
    return lang === 'hi' ? `${h} घंटे पहले` : `${h} h ago`;
  }
  return formatTime(iso, lang);
}

const WHATSAPP_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.3Z"/></svg>';

// Compact row: headline, summary cut to two lines (tap to read all),
// then one line of state, topic, language, source, time and a WhatsApp icon.
/** Writers and licence, when the source asks for them to be shown (PARI: CC BY-NC-ND 4.0). */
export function credit(story: Story): string {
  const by = story.byline ? `<span class="story__byline"${story.lang ? ` lang="${story.lang}"` : ''}>${esc(story.byline)}</span>` : '';
  const lic = story.licence ? `<a class="story__licence" href="${esc(safeUrl(story.licence.url))}" target="_blank" rel="noopener noreferrer license" lang="en">${esc(story.licence.name)}</a>` : '';
  return by + lic;
}

export function storyCard(story: Story, lang: Lang, opts: { showRank?: boolean; sample?: boolean } = {}): string {
  const url = safeUrl(story.source.url);
  // `lang` on the text so screen readers and fonts use the story's own language.
  const textLang = story.lang ? ` lang="${story.lang}"` : '';
  const otherLang = story.lang && story.lang !== lang ? `<span class="chip chip--lang">${esc(WRITTEN_IN[story.lang][lang])}</span>` : '';
  return `
    <article class="story" id="story-${esc(story.id)}">
      ${opts.showRank ? `<span class="story__rank" aria-hidden="true">${story.rank}</span>` : ''}
      <div class="story__body">
        <h3 class="story__headline"${textLang}>${esc(pick(story.headline, lang))}</h3>
        <p class="story__summary" data-action="toggle-summary"${textLang}>${esc(pick(story.summary, lang))}</p>
        ${story.confirmed ? '' : `<p class="story__unconfirmed">${esc(t('unconfirmed', lang))}</p>`}
        <div class="story__meta">
          ${stateLabel(story.state, lang)}
          <span class="story__topic">${esc(topicName(story.topic, lang))}</span>
          ${otherLang}
          ${opts.sample ? '<span class="chip chip--sample">SAMPLE</span>' : ''}
          <a class="story__source" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(story.source.name)} ↗</a>
          ${credit(story)}
          <time datetime="${esc(story.updatedAt)}" title="${esc(t('updated', lang))} ${esc(formatTime(story.updatedAt, lang))}">${esc(shortTime(story.updatedAt, lang))}</time>
          ${story.outlets > 1 ? `<span>${story.outlets} ${esc(t('outlets', lang))}</span>` : ''}
          <a class="share" href="${esc(whatsappLink(story, lang))}" target="_blank" rel="noopener noreferrer" aria-label="${esc(t('share', lang))}" title="${esc(t('share', lang))}">${WHATSAPP_ICON}</a>
        </div>
      </div>
    </article>`;
}

export function storyList(stories: Story[], lang: Lang, opts: { showRank?: boolean; sample?: boolean } = {}): string {
  return `<div class="story-list">${stories.map((s) => storyCard(s, lang, opts)).join('')}</div>`;
}
