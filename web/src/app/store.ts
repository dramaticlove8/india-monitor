import type { AppData, Lang } from '../data/types';

export type Theme = 'dark' | 'light';
const THEME_KEY = 'im-theme';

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

/** Charcoal (dark) is the default; light only when the visitor chose it. index.html applies it before the page draws. */
function readTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export const store = {
  lang: readLang(),
  theme: readTheme(),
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

export function setTheme(theme: Theme): void {
  store.theme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* ignore */
  }
  applyTheme(theme);
}

export function applyTheme(theme: Theme): void {
  if (theme === 'light') document.documentElement.dataset.theme = 'light';
  else delete document.documentElement.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#ffffff' : '#0a0a0a');
}
