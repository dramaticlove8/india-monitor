import './styles/main.css';
import { go, parseRoute } from './app/router';
import { setTheme, store } from './app/store';
import { footer } from './components/footer';
import { indiaMap } from './components/indiaMap';
import { focusStateOnNextMap, mountLiveMap } from './components/liveMap';
import { layerOn, switchLayerOn } from './components/mapLayers'; // switchLayerOn: power cuts layer
import { fillStatusBar } from './components/statusBar';
import { fillWarningsPanel } from './components/warningsPanel';
import { fillStateDash } from './components/stateDash';
import { fillAirStateDash, fillAirWorst } from './components/airLayer';
import { fillBusiestPorts } from './components/portsLayer';
import { fillGasStateDash, fillGasSearch } from './components/gasRoutesLayer'; // oil & gas pipelines: state panel, search results
import { fillOilGasStateDash } from './components/oilGasLayer'; // oil & gas fields panel on state pages
import { fillIndustryStateDash } from './components/industryLayer'; // heavy industry panel on state pages
import { fillIronOreStateDash } from './components/ironOreLayer'; // iron ore mines panel on state pages
import { fillPowerStateDash } from './components/powerPlantsLayer'; // power plants: power mix panel on state pages
import { fillCoalStateDash } from './components/coalLayer'; // coal mines & terminals: panel on state pages
import { fillFarmingStateDash } from './components/farmingLayer'; // farming panel on state pages
import { fillQuakeStateDash } from './components/quakeLayer'; // earthquakes panel on state pages
import { fillNetAlert, fillNetStateDash, sharedNetView } from './components/internetLayer'; // internet panel on state pages; internet layer: ongoing shutdown line
import { fillHealthStateDash } from './components/healthLayer'; // health layer: panel on state pages
import { fillMethaneStateDash } from './components/methaneLayer'; // methane plumes panel on state pages
import { fillRoadsStateDash, findRoadOnMap } from './components/roadsLayer'; // roads panel on state pages
import { fillElectionsStateDash } from './components/electionsLayer'; // elections panel on state pages
import { fillFiresSearch, fillFiresStateDash, fillFiresToday } from './components/firesPanels'; // fires panels: state pages, home "Fires today", search
import { fillGovSearch, fillGovStateDash } from './components/governmentLayer'; // government updates: state page panel, search results
import { fillFloodsStateDash } from './components/floodsLayer'; // floods panel on state pages
import { fillPowerCutsStateDash } from './components/powerCutsLayer'; // power cuts panel on state pages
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
    ${topBar(lang, data.sample, route.name === 'search' ? route.query : '', store.theme)}
    <main class="container" id="main">${body}</main>
    ${footer(lang, data.generatedAt)}`;

  // The live map is drawn after the page, once its outline file has loaded.
  // If that fails, the simple tile map takes its place.
  fillStatusBar(root, lang);
  fillWarningsPanel(root, lang);
  fillAirWorst(root, lang); // air quality: worst cities panel
  fillBusiestPorts(root, lang); // ports: busiest ports this week panel
  fillStateDash(root, lang);
  fillAirStateDash(root, lang); // air quality panel on state pages
  fillGasStateDash(root, lang); // gas pipelines & LNG panel on state pages
  fillGasSearch(root); // oil & gas pipelines: matching pipelines and terminals on the search page
  fillOilGasStateDash(root, lang); // oil & gas fields panel on state pages
  fillIndustryStateDash(root, lang); // heavy industry panel on state pages
  fillIronOreStateDash(root, lang); // iron ore mines panel on state pages
  fillPowerStateDash(root, lang); // power plants: power mix panel on state pages
  fillCoalStateDash(root, lang); // coal mines & terminals panel on state pages
  fillFarmingStateDash(root, lang); // farming panel (mandi crop prices) on state pages
  fillQuakeStateDash(root, lang); // earthquakes panel on state pages
  fillHealthStateDash(root, lang); // health layer: panel on state pages
  fillMethaneStateDash(root, lang); // methane plumes panel on state pages
  fillRoadsStateDash(root, lang); // roads and highways panel on state pages
  fillFiresStateDash(root, lang); // fires panel on state pages
  fillNetStateDash(root, lang); // internet panel on state pages
  fillNetAlert(root, lang); // internet layer: ongoing shutdown line on the home page
  fillPowerCutsStateDash(root, lang, data.stories, !!data.storiesSample); // power cuts panel on state pages
  fillFiresToday(root, lang); // fires: home "Fires today" panel
  fillGovStateDash(root); // government updates panel on state pages
  if (route.name === 'search') fillGovSearch(root, route.query); // government updates in search results
  if (route.name === 'search') fillFiresSearch(root, route.query, lang); // fires layer: districts and parks with fires
  fillFloodsStateDash(root, lang); // floods panel on state pages
  fillElectionsStateDash(root, lang); // elections panel on state pages

  const mapEl = root.querySelector<HTMLElement>('#india-map');
  if (mapEl) {
    mountLiveMap(mapEl, data, lang, (code) => go(`/state/${code}`), () => {
      mapEl.outerHTML = indiaMap(data.stories, lang);
    });
  }
}

// One set of listeners for the whole page (the HTML is re-rendered often).
root.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  // Light/dark switch: colours change by CSS; only the button is redrawn, so the map keeps its zoom.
  const themeBtn = target.closest<HTMLElement>('[data-action="toggle-theme"]');
  if (themeBtn) {
    setTheme(store.theme === 'dark' ? 'light' : 'dark');
    const tmp = document.createElement('div');
    tmp.innerHTML = topBar(store.lang, false, '', store.theme);
    const fresh = tmp.querySelector('[data-action="toggle-theme"]');
    if (fresh) themeBtn.replaceWith(fresh);
    (fresh as HTMLElement | null)?.focus();
    return;
  }
  // News summary: cut to two lines; tap to read all.
  const summary = target.closest<HTMLElement>('[data-action="toggle-summary"]');
  if (summary) {
    summary.classList.toggle('is-open');
    return;
  }
  // Status bar "See on map": switch the Weather layer on and bring the map into view.
  if (target.closest('[data-action="show-warnings"]')) {
    layerOn.weather = true;
    if (parseRoute().name === 'home') render();
    else go('/');
    // After the re-render (and after hashchange's scroll-to-top when coming from another page).
    setTimeout(() => root.querySelector('#india-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }
  // Fires panel on a state page (firesLayer.ts): "See on the map" → the fires layer.
  const fiBtn = target.closest<HTMLElement>('[data-action="show-fires"]');
  if (fiBtn) {
    layerOn.fires = true;
    if (fiBtn.dataset.state) focusStateOnNextMap(fiBtn.dataset.state); // zoom onto that state
    if (parseRoute().name === 'home') render();
    else go('/');
    setTimeout(() => root.querySelector('#india-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }
  // Government updates panel on a state page (governmentLayer.ts): "Show on the map" → the layer.
  if (target.closest('[data-action="show-government"]')) {
    layerOn.government = true;
    if (parseRoute().name === 'home') render();
    else go('/');
    setTimeout(() => root.querySelector('#india-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }
  // health layer: "Show on the map" in the state page panel
  if (target.closest('[data-action="show-health"]')) {
    layerOn.health = true;
    if (parseRoute().name === 'home') render();
    else go('/');
    setTimeout(() => root.querySelector('#india-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }
  // Floods panel on a state page and the status-bar line (floodsLayer.ts): → the floods layer.
  if (target.closest('[data-action="show-floods"]')) {
    layerOn.floods = true;
    if (parseRoute().name === 'home') render();
    else go('/');
    setTimeout(() => root.querySelector('#india-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }
  // Methane plumes panel on a state page (methaneLayer.ts): "See on the map" → the methane layer.
  if (target.closest('[data-action="show-methane"]')) {
    layerOn.methane = true;
    if (parseRoute().name === 'home') render();
    else go('/');
    setTimeout(() => root.querySelector('#india-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }
  // Roads and highways: the state panel's "show on the map" button, or one road ("NH 44") to find on the map.
  const showRoads = target.closest<HTMLElement>('[data-action="show-roads"]');
  if (showRoads) {
    layerOn.roads = true;
    if (showRoads.dataset.roadQ) findRoadOnMap(showRoads.dataset.roadQ);
    if (parseRoute().name === 'home') render();
    else go('/');
    setTimeout(() => root.querySelector('#india-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }
  // power cuts layer: the state page panel's button opens the map with the layer on
  if (target.closest('[data-action="show-power"]')) {
    switchLayerOn('power');
    if (parseRoute().name === 'home') render();
    else go('/');
    setTimeout(() => root.querySelector('#india-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }
  // Elections panel on a state page (electionsLayer.ts): "See on the map" → the elections layer.
  if (target.closest('[data-action="show-elections"]')) {
    switchLayerOn('elections'); // area layer: it takes over the state shading
    if (parseRoute().name === 'home') render();
    else go('/');
    setTimeout(() => root.querySelector('#india-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }
  // internet layer: ongoing shutdown line on the home page → the Internet layer.
  if (target.closest('[data-action="show-internet"]')) {
    switchLayerOn('internet'); // area layer: it takes over the state shading
    if (parseRoute().name === 'home') render();
    else go('/');
    setTimeout(() => root.querySelector('#india-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }
  if (target.closest('[data-action="show-quakes"]')) {
    layerOn.earthquakes = true;
    if (parseRoute().name === 'home') render();
    else go('/');
    setTimeout(() => root.querySelector('#india-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  }
  // Air quality (airLayer.ts): a city in the "Worst air today" panel → its badge on the map.
  const aqCity = target.closest<HTMLElement>('[data-action="show-air-city"]')?.dataset.city;
  if (aqCity) {
    layerOn.air = true;
    render();
    setTimeout(() => {
      root.querySelector('#india-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const badge = [...root.querySelectorAll<SVGGElement>('.aqp')].find((g) => g.dataset.city === aqCity && !g.hasAttribute('display'));
      badge?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }, 900);
  }
  // Ports (portsLayer.ts): a port in the "Busiest ports" panel → its card on the map; "See on map" → the layer.
  const portId = target.closest<HTMLElement>('[data-action="show-port"]')?.dataset.port;
  if (portId || target.closest('[data-action="show-ports"]')) {
    layerOn.ports = true;
    render();
    setTimeout(() => {
      root.querySelector('#india-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (!portId) return;
      const mark = [...root.querySelectorAll<SVGGElement>('.pt')].find((g) => g.dataset.id === portId);
      mark?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }, 900);
  }
  // Air quality (airLayer.ts): status bar line and state page panel.
  if (target.closest('[data-action="show-air"]')) {
    layerOn.air = true;
    if (parseRoute().name === 'home') render();
    else go('/');
    setTimeout(() => root.querySelector('#india-map')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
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
  // internet layer: shared link. /?net=all or /?net=2019 opens the Internet history view, so the layer is
  // switched on before the first render; a value the layer does not accept does nothing, other layers stay as they are.
  if (sharedNetView()) switchLayerOn('internet');
  try {
    store.data = await loadData();
    render();
  } catch (err) {
    console.error(err);
    root.innerHTML = `<p class="boot">${esc(t('loadError', store.lang))}</p>`;
  }
}

start();
