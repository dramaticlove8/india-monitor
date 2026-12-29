import type { Lang, Story } from '../data/types';

/**
 * One story, not two, when the source wrote it in both languages (`twin`): keep the
 * version in the page's language and drop the other. Stories without a twin stay.
 */
export function onePerTwin(stories: Story[], lang: Lang): Story[] {
  const hasPageLang = new Set(stories.filter((s) => s.twin && s.lang === lang).map((s) => s.twin));
  return stories.filter((s) => !s.twin || s.lang === lang || !hasPageLang.has(s.twin));
}

/**
 * Stories written in the page's language first (English mode: English stories first;
 * Hindi mode: Hindi first), each group keeping its own order (newest / most important
 * first). Ranks are renumbered so the list reads 1, 2, 3… SAMPLE stories, written in
 * both languages, keep their order. A story the source wrote in both languages shows once.
 */
export function inPageLanguageFirst(stories: Story[], lang: Lang): Story[] {
  const list = onePerTwin(stories, lang);
  const same = list.filter((s) => !s.lang || s.lang === lang);
  const other = list.filter((s) => s.lang && s.lang !== lang);
  return [...same, ...other].map((s, i) => ({ ...s, rank: i + 1 }));
}
