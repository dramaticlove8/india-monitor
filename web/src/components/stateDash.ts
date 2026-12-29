import { feature } from 'topojson-client';
import { geoBounds, geoCentroid, geoMercator, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { Topology } from 'topojson-specification';
import type { CityWeather, Lang, WeatherData, WeatherWarning } from '../data/types';
import { getState } from '../data/states';
import { esc, formatTime, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';
import { activeWarnings, conditionName, isStale, levelRank, loadWeather, topLevel, warningsAreSample, warnSourceLine, wxIcon, type ShadeLevel } from './weatherLayer';
import { warningRow } from './warningsPanel';

// State page block: the state's official weather warnings, its capital's
// weather and a small map of its districts (warned districts coloured).
// Everything comes from weather.json (MET Norway + SACHET) and the district map.

/** Capital shown for each state or UT (names as in weather.json). */
const CAPITAL: Record<string, string> = {
  JK: 'Srinagar', LA: 'Leh', CH: 'Chandigarh', PB: 'Chandigarh', HP: 'Shimla', UK: 'Dehradun', AR: 'Itanagar',
  RJ: 'Jaipur', HR: 'Chandigarh', DL: 'New Delhi', UP: 'Lucknow', BR: 'Patna', SK: 'Gangtok', AS: 'Dispur',
  NL: 'Kohima', GJ: 'Gandhinagar', MP: 'Bhopal', CG: 'Raipur', JH: 'Ranchi', WB: 'Kolkata', ML: 'Shillong',
  MN: 'Imphal', DH: 'Daman', MH: 'Mumbai', TS: 'Hyderabad', OD: 'Bhubaneswar', TR: 'Agartala', MZ: 'Aizawl',
  GA: 'Panaji', KA: 'Bengaluru', AP: 'Amaravati', LD: 'Kavaratti', KL: 'Thiruvananthapuram', TN: 'Chennai',
  PY: 'Puducherry', AN: 'Sri Vijaya Puram',
};

interface DistrictsFile {
  labels: [name: string, state: string, lon: number, lat: number][];
  topo: Topology;
}

let districtsPromise: Promise<DistrictsFile> | null = null;
function loadDistricts(): Promise<DistrictsFile> {
  if (!districtsPromise) {
    districtsPromise = fetch('./data/india-districts.json').then((r) => {
      if (!r.ok) throw new Error(`india-districts.json: ${r.status}`);
      return r.json() as Promise<DistrictsFile>;
    });
    districtsPromise.catch(() => (districtsPromise = null));
  }
  return districtsPromise;
}

const deg = (n: number) => `${Math.round(n)}°`;

export function stateDashShell(code: string, lang: Lang): string {
  return `
    <div class="sdash" data-state-dash="${esc(code)}" hidden>
      <!-- Two columns on wide screens, each stacking its own panels, so a short panel never leaves a gap
           beside a long one. On phones the columns dissolve (display: contents) and CSS "order" sets the sequence.
           Which column each panel ends up in is set by balanceStateCols (below), not by where it sits here:
           map top left; weather, warnings, floods top right; the rest fill the shorter column. Fires: full width below both. -->
      <div class="sdash__col sdash__col--l">
      <section class="panel sdash__map" aria-labelledby="sd-map">
        <header class="panel__head"><h2 id="sd-map">${esc(t('sdMapTitle', lang))}</h2></header>
        <div class="panel__body" data-sd="map"></div>
      </section>
      <!-- farming panel: mandi crop prices (filled by farmingLayer.ts fillFarmingStateDash) -->
      <section class="panel sdash__farm" data-sd-farm hidden aria-labelledby="sd-farm"></section>
      <!-- power plants panel: the state's power mix (filled by powerPlantsLayer.ts fillPowerStateDash) -->
      <section class="panel sdash__pp" data-sd-pp hidden aria-labelledby="sd-pp"></section>
      <!-- coal mines & terminals panel (filled by coalLayer.ts fillCoalStateDash) -->
      <section class="panel sdash__coal" data-sd-coal hidden aria-labelledby="sd-coal"></section>
      <!-- heavy industry panel: steel, cement and chemical plants (filled by industryLayer.ts fillIndustryStateDash) -->
      <section class="panel sdash__ind" data-sd-ind hidden aria-labelledby="sd-ind"></section>
      <!-- methane plumes panel: satellite-seen methane sources in this state (filled by methaneLayer.ts fillMethaneStateDash) -->
      <section class="panel sdash__mth" data-sd-mth hidden aria-labelledby="sd-mth"></section>
      <!-- internet panel: shutdowns and outages, last 12 months, with a one-line SFLC.in history (filled by internetLayer.ts fillNetStateDash) -->
      <section class="panel sdash__net" data-sd-net hidden aria-labelledby="sd-net"></section>
      <!-- health panel: disease outbreaks reported to IDSP (filled by healthLayer.ts fillHealthStateDash) -->
      <section class="panel sdash__hl" data-sd-hl hidden aria-labelledby="sd-hl"></section>
      <!-- roads and highways panel: official NH length, NHs and expressways on the map (filled by roadsLayer.ts fillRoadsStateDash) -->
      <section class="panel sdash__rd" data-sd-rd hidden aria-labelledby="sd-rd"></section>
      </div>
      <div class="sdash__col sdash__col--r">
      <section class="panel sdash__wx" aria-labelledby="sd-wx">
        <header class="panel__head"><h2 id="sd-wx">${esc(t('sdCapitalWx', lang))}</h2></header>
        <div class="panel__body" data-sd="wx"></div>
      </section>
      <section class="panel wpanel sdash__warn" aria-labelledby="sd-warn">
        <header class="panel__head"><h2 id="sd-warn">${esc(t('wpTitle', lang))}</h2><span class="wpanel__count" data-sd="count"></span></header>
        <div class="wpanel__body" data-sd="warn"></div>
      </section>
      <!-- floods panel: cyclones, floods and alerts for this state, plus the season (filled by floodsLayer.ts fillFloodsStateDash) -->
      <section class="panel sdash__fl" data-sd-fl hidden aria-labelledby="sd-fl"></section>
      <section class="panel sdash__air" data-sd-air hidden aria-labelledby="sd-aq"></section>
      <!-- elections panel: assembly term, polls and last result (filled by electionsLayer.ts fillElectionsStateDash) -->
      <section class="panel sdash__el" data-sd-el hidden aria-labelledby="sd-el"></section>
      <!-- gas pipelines & LNG panel (filled by gasRoutesLayer.ts fillGasStateDash) -->
      <section class="panel sdash__gas" data-sd-gas hidden aria-labelledby="sd-gas"></section>
      <!-- oil & gas fields panel (filled by oilGasLayer.ts fillOilGasStateDash) -->
      <section class="panel sdash__og" data-sd-og hidden aria-labelledby="sd-og"></section>
      <!-- iron ore mines layer: iron ore mines panel (filled by ironOreLayer.ts fillIronOreStateDash) -->
      <section class="panel sdash__io" data-sd-io hidden aria-labelledby="sd-io"></section>
      <!-- earthquakes panel: quakes in this state, last 30 days (filled by quakeLayer.ts fillQuakeStateDash) -->
      <section class="panel sdash__eq" data-sd-eq hidden aria-labelledby="sd-eq"></section>
      <!-- power cuts panel: the state's electricity shortage and last 30 days (filled by powerCutsLayer.ts fillPowerCutsStateDash) -->
      <section class="panel sdash__pw" data-sd-pw hidden aria-labelledby="sd-pw"></section>
      <!-- government updates panel: official releases, last 7 days (filled by governmentLayer.ts fillGovStateDash) -->
      <section class="panel sdash__gov" data-sd-gov hidden aria-labelledby="sd-gov"></section>
      </div>
      <!-- fires panel: full width below both columns on wide screens (its charts are tall) -->
      <section class="panel sdash__fi" data-sd-fi hidden aria-labelledby="sd-fi"></section>
    </div>`;
}

function weatherCard(c: CityWeather, d: WeatherData, lang: Lang): string {
  const rain = c.rainMm > 0 ? `${c.rainMm < 1 ? c.rainMm.toFixed(1) : Math.round(c.rainMm)} mm` : t('wxNoRain', lang);
  return `
    <div class="sdwx">
      <svg class="sdwx__icon" viewBox="-7 -7 14 14" aria-hidden="true">${wxIcon(c.condition)}</svg>
      <div>
        <p class="sdwx__city">${esc(pick(c.name, lang))}</p>
        <p class="sdwx__now"><b>${deg(c.tempC)}</b> ${esc(conditionName(c.condition, lang))}</p>
      </div>
    </div>
    <ul class="sdwx__list">
      <li><span>${esc(t('wxHighLow', lang))}</span><b>${deg(c.maxC)} / ${deg(c.minC)}</b></li>
      <li><span>${esc(t('wxRain6h', lang))}</span><b>${esc(rain)}</b></li>
      <li><span>${esc(t('wxHumidity', lang))}</span><b>${Math.round(c.humidity)}%</b></li>
      ${c.windKph != null ? `<li><span>${esc(t('wxWind', lang))}</span><b>${Math.round(c.windKph)} ${esc(t('wxKmh', lang))}</b></li>` : ''}
    </ul>
    ${isStale(d) ? `<p class="sdwx__old">${esc(t('wxOld', lang))}</p>` : ''}
    <p class="sdash__src">${d.sample ? '<span class="badge-sample">SAMPLE</span> ' : ''}<a href="${esc(safeUrl(d.source.url))}" target="_blank" rel="noopener noreferrer">${esc(d.credit ?? d.source.name)} ↗</a> · ${esc(t('updated', lang))} ${esc(formatTime(d.generatedAt, lang))}</p>`;
}

function mapSvg(code: string, dist: DistrictsFile, warned: Map<string, ShadeLevel>, capital: CityWeather | undefined, lang: Lang): string {
  const all = (feature(dist.topo, dist.topo.objects.districts as never) as unknown as FeatureCollection<Geometry, { st: string }>).features;
  const mine: { f: Feature<Geometry>; name: string }[] = [];
  all.forEach((f, i) => {
    const [name, st] = dist.labels[i] ?? [];
    if (st === code) mine.push({ f, name });
  });
  if (!mine.length) return '';
  const W = 400;
  const H = 300;
  const fc = { type: 'FeatureCollection', features: mine.map((m) => m.f) } as FeatureCollection<Geometry>;
  // Tiny island territories (Lakshadweep) can be simplified down to a single point in the
  // districts file. Fitting a zero-size shape divides by zero, so fit a padded box instead
  // (around the shapes and the capital) and draw such districts as dots.
  const span = (b: [[number, number], [number, number]]) => Math.min(b[1][0] - b[0][0], b[1][1] - b[0][1]);
  const [[x0, y0], [x1, y1]] = geoBounds(fc as GeoPermissibleObjects);
  let fitTo: GeoPermissibleObjects = fc as GeoPermissibleObjects;
  if (!(span([[x0, y0], [x1, y1]]) > 0.05)) {
    const lons = [x0, x1, ...(capital ? [capital.lon] : [])];
    const lats = [y0, y1, ...(capital ? [capital.lat] : [])];
    const pad = 0.6;
    fitTo = {
      type: 'MultiPoint',
      coordinates: [
        [Math.min(...lons) - pad, Math.min(...lats) - pad],
        [Math.max(...lons) + pad, Math.max(...lats) + pad],
      ],
    };
  }
  const projection = geoMercator().fitExtent([[10, 10], [W - 10, H - 10]], fitTo);
  const path = geoPath(projection);
  const shapes = mine
    .map(({ f, name }) => {
      const level = warned.get(name);
      const cls = level ? `smap__d smap__d--${level}` : 'smap__d';
      if (!(span(geoBounds(f as GeoPermissibleObjects)) > 0.01)) {
        const xy = projection(geoCentroid(f as GeoPermissibleObjects));
        if (!xy || !Number.isFinite(xy[0]) || !Number.isFinite(xy[1])) return '';
        return `<circle class="${cls}" cx="${xy[0].toFixed(1)}" cy="${xy[1].toFixed(1)}" r="7"><title>${esc(name)}</title></circle>`;
      }
      return `<path class="${cls}" d="${path(f) ?? ''}"><title>${esc(name)}</title></path>`;
    })
    .join('');
  let dot = '';
  if (capital) {
    const xy = projection([capital.lon, capital.lat]);
    if (xy && xy[0] >= 0 && xy[0] <= W && xy[1] >= 0 && xy[1] <= H) {
      dot = `<circle class="smap__cap" cx="${xy[0].toFixed(1)}" cy="${xy[1].toFixed(1)}" r="4"><title>${esc(pick(capital.name, lang))}</title></circle>`;
    }
  }
  return `<svg class="smap" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('sdMapTitle', lang))}">${shapes}${dot}</svg>`;
}

function warnBody(d: WeatherData, mine: WeatherWarning[], lang: Lang): string {
  const sorted = [...mine].sort(
    (a, b) => levelRank(b.level ?? 'none') - levelRank(a.level ?? 'none') || a.expiresAt.localeCompare(b.expiresAt),
  );
  const list = sorted.length
    ? `<ul class="wpanel__list">${sorted.map((w) => warningRow(w, lang, false)).join('')}</ul>`
    : `<p class="wpanel__none">${esc(t('sdNoWarnings', lang))}</p>`;
  return `${list}<div class="wpanel__foot"><p class="wpanel__src">${warnSourceLine(d, lang)} · ${esc(t('alertAsIssued', lang))}</p></div>`;
}

/** Fills the block on a state page. Safe to call after every render. */
/* Column balance (wide screens): the districts map stays at the top left, and weather, warnings and floods at
   the top right. Every other panel goes, in the order below, into whichever column is shorter once the panels
   have filled. A panel not in this list (a new layer) follows in its page order, so a new layer needs no change
   here. Phones are untouched: there the columns dissolve and CSS "order" sets the sequence. */
const SD_PIN_L = ['sdash__map'];
const SD_PIN_R = ['sdash__wx', 'sdash__warn', 'sdash__fl'];
const SD_ORDER = ['sdash__air', 'sdash__el', 'sdash__farm', 'sdash__pp', 'sdash__coal', 'sdash__ind', 'sdash__mth',
  'sdash__io', 'sdash__gas', 'sdash__og', 'sdash__eq', 'sdash__pw', 'sdash__net', 'sdash__gov', 'sdash__hl', 'sdash__rd'];

function balanceStateCols(box: HTMLElement): void {
  if (!box.isConnected || !matchMedia('(min-width: 900px)').matches) return;
  const colL = box.querySelector<HTMLElement>(':scope > .sdash__col--l');
  const colR = box.querySelector<HTMLElement>(':scope > .sdash__col--r');
  if (!colL || !colR) return;
  const panels = [...colL.children, ...colR.children].filter((e): e is HTMLElement => e instanceof HTMLElement);
  const key = (p: HTMLElement) => [...p.classList].find((c) => c.startsWith('sdash__')) ?? '';
  const rank = (p: HTMLElement) => { const i = SD_ORDER.indexOf(key(p)); return i < 0 ? SD_ORDER.length : i; };
  const pinL = panels.filter((p) => SD_PIN_L.includes(key(p)));
  const pinR = panels.filter((p) => SD_PIN_R.includes(key(p)));
  const rest = panels.filter((p) => !pinL.includes(p) && !pinR.includes(p))
    .map((p, i) => ({ p, i })).sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i).map((x) => x.p);
  const gap = parseFloat(getComputedStyle(colL).rowGap) || 16;
  const h = (p: HTMLElement) => (p.hidden ? 0 : p.offsetHeight + gap);
  const wantL = [...pinL];
  const wantR = [...pinR];
  let hL = pinL.reduce((s, p) => s + h(p), 0);
  let hR = pinR.reduce((s, p) => s + h(p), 0);
  for (const p of rest) {
    if (p.hidden) { wantL.push(p); continue; } // hidden panels take no room; parked at the end of the left
    if (hL <= hR) { wantL.push(p); hL += h(p); } else { wantR.push(p); hR += h(p); }
  }
  // Move nodes only when the arrangement changes (moving a panel would drop keyboard focus inside it).
  const same = (col: HTMLElement, want: HTMLElement[]) =>
    col.children.length === want.length && want.every((p, i) => col.children[i] === p);
  if (same(colL, wantL) && same(colR, wantR)) return;
  colL.append(...wantL);
  colR.append(...wantR);
}

/** Rebalance whenever a panel fills, empties or changes size; stops when the page is left. */
function watchStateCols(box: HTMLElement): void {
  let timer = 0;
  const ro = new ResizeObserver(() => {
    if (!box.isConnected) { ro.disconnect(); return; }
    clearTimeout(timer);
    timer = window.setTimeout(() => balanceStateCols(box), 120);
  });
  box.querySelectorAll<HTMLElement>(':scope > .sdash__col > .panel').forEach((p) => ro.observe(p));
  ro.observe(box);
}

export function fillStateDash(root: HTMLElement, lang: Lang): void {
  const box = root.querySelector<HTMLElement>('[data-state-dash]');
  if (!box) return;
  const code = box.dataset.stateDash!;
  if (!getState(code)) return;
  watchStateCols(box); // column balance on wide screens
  loadWeather()
    .then(async (d) => {
      if (!box.isConnected) return;
      const capital = d.cities.find((c) => c.name.en === CAPITAL[code]);
      const active = d.warnings ? activeWarnings(d) : [];
      const mine = active.filter((w) => w.districts.some(([st]) => st === code));
      // Strongest warning per district of this state.
      const byDistrict = new Map<string, WeatherWarning[]>();
      for (const w of mine) {
        for (const [st, name] of w.districts) {
          if (st === code) byDistrict.set(name, [...(byDistrict.get(name) ?? []), w]);
        }
      }
      const warned = new Map<string, ShadeLevel>([...byDistrict].map(([name, ws]) => [name, topLevel(ws)]));
      const wxEl = box.querySelector<HTMLElement>('[data-sd="wx"]')!;
      wxEl.closest<HTMLElement>('.panel')!.hidden = !capital;
      if (capital) wxEl.innerHTML = weatherCard(capital, d, lang);

      if (d.warnings) {
        box.querySelector('[data-sd="count"]')!.innerHTML = `${warningsAreSample(d) ? '<span class="badge-sample">SAMPLE</span> ' : ''}${mine.length}`;
        box.querySelector('[data-sd="warn"]')!.innerHTML = warnBody(d, mine, lang);
      } else {
        box.querySelector<HTMLElement>('.sdash__warn')!.hidden = true;
      }
      // No warnings: weather and map come first on phones.
      box.classList.toggle('sdash--calm', mine.length === 0);
      box.hidden = false;

      const dist = await loadDistricts();
      if (!box.isConnected) return;
      const svg = mapSvg(code, dist, warned, capital, lang);
      const mapEl = box.querySelector<HTMLElement>('[data-sd="map"]')!;
      if (!svg) {
        mapEl.closest<HTMLElement>('.panel')!.hidden = true;
        return;
      }
      mapEl.innerHTML = `
        ${svg}
        <p class="sdash__note">${esc(t(warned.size ? 'sdMapNoteWarn' : 'sdMapNote', lang))}</p>
        <button type="button" class="wpanel__map" data-action="show-warnings">${esc(t('sdFullMap', lang))} →</button>`;
    })
    .catch(() => {
      /* block stays hidden */
    });
}
