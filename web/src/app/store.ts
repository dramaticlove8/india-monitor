import type { AppData, Lang } from '../data/types';

export type Theme = 'dark' | 'light';
const THEME_KEY = 'im-theme';

// Shared app state: language and loaded data.
// The site is English only (user's decision, 29 Dec 2026). Code still passes `lang` around and texts
// keep their Hindi side for now, but the site always uses 'en'; a Hindi choice saved earlier is forgotten.
try {
  localStorage.removeItem('im-lang');
} catch {
  /* storage may be blocked */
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
  lang: 'en' as Lang,
  theme: readTheme(),
  data: null as AppData | null,
};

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
