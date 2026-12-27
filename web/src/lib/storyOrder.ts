import type { Lang, Story } from '../data/types';

/**
 * Stories written in the page's language first (English mode: English stories first;
 * Hindi mode: Hindi first), each group keeping its own order (newest / most important
 * first). Ranks are renumbered so the list reads 1, 2, 3… SAMPLE stories, written in
 * both languages, keep their order.
 */
export function inPageLanguageFirst(stories: Story[], lang: Lang): Story[] {
  const same = stories.filter((s) => !s.lang || s.lang === lang);
  const other = stories.filter((s) => s.lang && s.lang !== lang);
  return [...same, ...other].map((s, i) => ({ ...s, rank: i + 1 }));
}
