import './styles/main.css';
import { go, parseRoute } from './app/router';
import { setLang, store } from './app/store';
import { footer } from './components/footer';
import { indiaMap } from './components/indiaMap';
import { mountLiveMap } from './components/liveMap';
import { topBar } from './components/topBar';
import { loadData } from './data/load';
import { esc } from './lib/html';
import { t } from './lib/i18n';
import { homePage } from './pages/home';
import { infoPage } from './pages/infoPage';
import { searchPage } from './pages/searchPage';
import { statePage } from './pages/statePage';

const root = document.getElementById('app')!;

function render(): void {
  const { lang, data } = store;
  document.documentElement.lang = lang;
  if (!data) return;

  const route = parseRoute();
  let body: string;
  switch (route.name) {
    case 'state':
      body = statePage(data, route.code, lang);
      break;
    case 'search':
      body = searchPage(data, route.query, lang);
      break;
    case 'page':
      body = infoPage(route.page, lang);
      break;
    default:
      body = homePage(data, lang);
  }

  root.innerHTML = `
    ${topBar(lang, data.sample, route.name === 'search' ? route.query : '')}
    <main class="container" id="main">${body}</main>
    ${footer(lang, data.generatedAt)}`;

  // The live map is drawn after the page, once its outline file has loaded.
  // If that fails, the simple tile map takes its place.
  const mapEl = root.querySelector<HTMLElement>('#india-map');
  if (mapEl) {
    mountLiveMap(mapEl, data, lang, (code) => go(`/state/${code}`), () => {
      mapEl.outerHTML = indiaMap(data.stories, lang);
    });
  }
}

// One set of listeners for the whole page (the HTML is re-rendered often).
root.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('[data-action="toggle-lang"]');
  if (btn) {
    setLang(store.lang === 'en' ? 'hi' : 'en');
    render();
  }
});

root.addEventListener('submit', (e) => {
  const form = e.target as HTMLFormElement;
  if (form.dataset.action !== 'search') return;
  e.preventDefault();
  const q = String(new FormData(form).get('q') ?? '').trim();
  go(q ? `/search/${encodeURIComponent(q)}` : '/');
});

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
});

async function start(): Promise<void> {
  try {
    store.data = await loadData();
    render();
  } catch (err) {
    console.error(err);
    root.innerHTML = `<p class="boot">${esc(t('loadError', store.lang))}</p>`;
  }
}

start();
