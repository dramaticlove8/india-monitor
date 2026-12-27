import type { AppData, Lang } from '../data/types';

// Shared app state: chosen language and loaded data.

const LANG_KEY = 'im-lang';

function readLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'en' || saved === 'hi') return saved;
  } catch {
    /* storage may be blocked */
  }
  return navigator.language?.toLowerCase().startsWith('hi') ? 'hi' : 'en';
}

export const store = {
  lang: readLang(),
  data: null as AppData | null,
};

export function setLang(lang: Lang): void {
  store.lang = lang;
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* ignore */
  }
  document.documentElement.lang = lang;
}
