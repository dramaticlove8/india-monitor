import type { Bilingual, Lang } from '../data/types';
import { esc } from '../lib/html';
import { pick, t } from '../lib/i18n';

// The list of map layers shown in the Layers panel.
//
// HOW TO ADD A NEW LAYER LATER (for example, weather):
//   1. Find its entry below and set `ready: true`.
//   2. In liveMap.ts, draw it inside the `<g class="layer-weather">` group that
//      the map creates for every layer, and hide/show it in applyLayers().
//      The group already exists and turns on and off with the panel switch.
//   3. Put its data in public/data/ (for example weather.json).
// Layers that are not ready show a "Soon" badge and cannot be switched on.
//
// The base map is NOT a layer and is always shown: neighbouring countries,
// states, capitals and big cities, sea names and islands at every zoom;
// districts, towns and famous places as you zoom in. (Project rule.)

export type LayerGroup = 'core' | 'environment' | 'society' | 'economy' | 'energy' | 'infrastructure';

export interface MapLayer {
  id: string;
  group: LayerGroup;
  name: Bilingual;
  /** One short line under the name. */
  about: Bilingual;
  /** Colour of the small swatch next to the name. */
  colour: string;
  /** false = shown as "Soon" and cannot be switched on yet. */
  ready: boolean;
  /** Switched on when the page first loads. */
  defaultOn?: boolean;
}

export const LAYER_GROUPS: Record<LayerGroup, Bilingual> = {
  core: { en: 'News and alerts', hi: 'ख़बरें और चेतावनियां' },
  environment: { en: 'Weather and environment', hi: 'मौसम और पर्यावरण' },
  society: { en: 'Politics and society', hi: 'राजनीति और समाज' },
  economy: { en: 'Economy', hi: 'अर्थव्यवस्था' },
  energy: { en: 'Energy and industry', hi: 'ऊर्जा और उद्योग' },
  infrastructure: { en: 'Transport and infrastructure', hi: 'परिवहन और बुनियादी ढांचा' },
};

export const MAP_LAYERS: MapLayer[] = [
  // ---- ready now
  { id: 'news', group: 'core', ready: true, defaultOn: true, colour: '#f59e0b',
    name: { en: 'News', hi: 'ख़बरें' },
    about: { en: 'Where today’s stories happened', hi: 'आज की ख़बरें कहां की हैं' } },
  { id: 'alerts', group: 'core', ready: true, defaultOn: true, colour: '#ff4d4d',
    name: { en: 'Official alerts', hi: 'आधिकारिक चेतावनियां' },
    about: { en: 'States under an active warning', hi: 'जिन राज्यों में चेतावनी जारी है' } },
  { id: 'density', group: 'core', ready: true, defaultOn: true, colour: '#22c55e',
    name: { en: 'Story count', hi: 'ख़बरों की संख्या' },
    about: { en: 'States shaded by number of stories', hi: 'ख़बरों की संख्या के हिसाब से रंग' } },

  // ---- weather and later layers (weather is ready; the rest are "Soon")
  { id: 'weather', group: 'environment', ready: true, colour: '#60a5fa',
    name: { en: 'Weather', hi: 'मौसम' },
    about: { en: 'Temperature and sky in big cities', hi: 'बड़े शहरों में तापमान और आसमान' } },
  { id: 'air', group: 'environment', ready: true, colour: '#ff9900',
    name: { en: 'Air quality', hi: 'हवा की गुणवत्ता' },
    about: { en: 'AQI at CPCB monitoring stations', hi: 'CPCB निगरानी स्टेशनों पर AQI' } },
  // floods layer (floodsLayer.ts)
  { id: 'floods', group: 'environment', ready: true, colour: '#38bdf8',
    name: { en: 'Floods and cyclones', hi: 'Floods and cyclones' },
    about: { en: 'Cyclone paths, floods, and official flood, avalanche, landslide and coast alerts', hi: 'Cyclone paths, floods, and official flood, avalanche, landslide and coast alerts' } },
  { id: 'earthquakes', group: 'environment', ready: true, colour: '#f43f5e',
    name: { en: 'Earthquakes', hi: 'Earthquakes' },
    about: { en: 'Up to 30 days in and around India (USGS)', hi: 'Up to 30 days in and around India (USGS)' } },
  // fires layer (firesLayer.ts)
  { id: 'fires', group: 'environment', ready: true, colour: '#f97316',
    name: { en: 'Forest and farm fires', hi: 'जंगल और खेतों की आग' },
    about: { en: 'Satellite heat detections, last 48 hours (NASA)', hi: 'सैटेलाइट से दिखी आग, पिछले 48 घंटे (NASA)' } },
  // methane plumes layer (methaneLayer.ts; UNEP IMEO MARS, CC BY-NC-SA 4.0)
  { id: 'methane', group: 'environment', ready: true, colour: '#f9a8d4',
    name: { en: 'Methane plumes', hi: 'Methane plumes' },
    about: { en: 'Big methane leaks seen by satellites (UNEP)', hi: 'Big methane leaks seen by satellites (UNEP)' } },

  // elections layer (electionsLayer.ts)
  { id: 'elections', group: 'society', ready: true, colour: '#f472b6',
    name: { en: 'Elections', hi: 'चुनाव' },
    about: { en: 'Assembly polls and latest results by state (ECI)', hi: 'राज्यवार विधानसभा चुनाव और पिछले नतीजे (ECI)' } },
  // government updates layer (governmentLayer.ts)
  { id: 'government', group: 'society', ready: true, colour: '#c084fc',
    name: { en: 'Government updates', hi: 'सरकारी सूचनाएं' },
    about: { en: 'Official press releases by state, last 7 days', hi: 'राज्यवार आधिकारिक प्रेस विज्ञप्तियां, पिछले 7 दिन' } },
  // health layer (healthLayer.ts): IDSP weekly outbreak reports
  { id: 'health', group: 'society', ready: true, colour: '#4ade80',
    name: { en: 'Health', hi: 'Health' },
    about: { en: 'Disease outbreaks reported officially (IDSP)', hi: 'Disease outbreaks reported officially (IDSP)' } },

  // ---- energy and industry (GEM trackers, CC BY 4.0; each new layer gets its own session)
  { id: 'oilgas', group: 'energy', ready: true, colour: '#fb7185',
    name: { en: 'Oil & gas fields', hi: 'तेल और गैस क्षेत्र' },
    about: { en: 'Oil and gas fields: fixed places, not live', hi: 'तेल और गैस क्षेत्र: तय जगहें, लाइव नहीं' } },
  // oil & gas pipelines layer (gasRoutesLayer.ts)
  { id: 'gasroutes', group: 'energy', ready: true, colour: '#a78bfa',
    name: { en: 'Oil & gas pipelines', hi: 'तेल और गैस पाइपलाइन' },
    about: { en: 'Gas, crude oil and LPG pipeline routes and LNG terminals, not live flow', hi: 'गैस, कच्चे तेल और LPG पाइपलाइन के रास्ते और LNG टर्मिनल, लाइव बहाव नहीं' } },
  // power plants layer (powerPlantsLayer.ts)
  { id: 'powerplants', group: 'energy', ready: true, colour: '#22d3ee',
    name: { en: 'Power plants', hi: 'बिजली घर' },
    about: { en: 'Coal, gas, hydro, nuclear, solar, wind and bioenergy plants by capacity, not live output', hi: 'कोयला, गैस, जल, परमाणु, सौर, पवन और जैव ऊर्जा बिजली घर, क्षमता के साथ, लाइव उत्पादन नहीं' } },
  // coal mines & terminals layer (coalLayer.ts)
  { id: 'coal', group: 'energy', ready: true, colour: '#a8a29e',
    name: { en: 'Coal mines & terminals', hi: 'कोयला खदानें और टर्मिनल' },
    about: { en: 'Coal mines and coal terminals at ports: fixed places, not live', hi: 'कोयला खदानें और बंदरगाहों के कोयला टर्मिनल: तय जगहें, लाइव नहीं' } },
  // heavy industry layer (industryLayer.ts)
  { id: 'industry', group: 'energy', ready: true, colour: '#d4a373',
    name: { en: 'Heavy industry', hi: 'भारी उद्योग' },
    about: { en: 'Big steel, cement and chemical plants: fixed places, not live', hi: 'बड़े इस्पात, सीमेंट और रसायन संयंत्र: तय जगहें, लाइव नहीं' } },
  // iron ore mines layer (ironOreLayer.ts); English in the hi slot (rule 12, English only)
  { id: 'ironore', group: 'energy', ready: true, colour: '#c9785d',
    name: { en: 'Iron ore mines', hi: 'Iron ore mines' },
    about: { en: 'Working and proposed iron ore mines: fixed places, not live', hi: 'Working and proposed iron ore mines: fixed places, not live' } },

  // business news layer (businessLayer.ts): reads stories.json
  { id: 'business', group: 'economy', ready: true, colour: '#facc15',
    name: { en: 'Business news', hi: 'कारोबार की ख़बरें' },
    about: { en: 'Company and industry news by place', hi: 'जगह के हिसाब से कंपनी और उद्योग की ख़बरें' } },
  // fuel and food prices layer (pricesLayer.ts)
  { id: 'prices', group: 'economy', ready: true, colour: '#fb923c',
    name: { en: 'Fuel and food prices', hi: 'Fuel and food prices' },
    about: { en: 'Petrol and diesel in the 4 metros; onion, tomato, potato in 15 cities', hi: 'Petrol and diesel in the 4 metros; onion, tomato, potato in 15 cities' } },
  { id: 'farming', group: 'economy', ready: true, colour: '#84cc16',
    name: { en: 'Farming and crops', hi: 'खेती और फ़सलें' },
    about: { en: 'Crop prices in the mandis, by state', hi: 'राज्यवार मंडियों में फ़सलों के भाव' } },

  // roads and highways layer (roadsLayer.ts)
  { id: 'roads', group: 'infrastructure', ready: true, colour: '#94a3b8',
    name: { en: 'Roads and highways', hi: 'सड़कें और राजमार्ग' },
    about: { en: 'National highways, expressways and roads being built (mapped roads, not live traffic)', hi: 'National highways, expressways and roads being built (mapped roads, not live traffic)' } },
  // railways and flights layer (railLayer.ts)
  { id: 'rail', group: 'infrastructure', ready: true, colour: '#e2e8f0',
    name: { en: 'Railways and flights', hi: 'रेल और उड़ानें' },
    about: { en: 'Railway lines, big stations and airports (fixed map, not live)', hi: 'रेल लाइनें, बड़े स्टेशन और हवाई अड्डे (तय नक़्शा, लाइव नहीं)' } },
  { id: 'ports', group: 'infrastructure', ready: true, colour: '#2dd4bf',
    name: { en: 'Ports', hi: 'बंदरगाह' },
    about: { en: 'Major and other seaports (fixed places, not ships)', hi: 'बड़े और अन्य बंदरगाह (स्थायी जगहें, जहाज़ नहीं)' } },
  { id: 'power', group: 'infrastructure', ready: true, colour: '#fde047',
    name: { en: 'Power cuts', hi: 'बिजली कटौती' },
    about: { en: 'Electricity shortage by state, yesterday and the last 30 days', hi: 'Electricity shortage by state, yesterday and the last 30 days' } },
  { id: 'internet', group: 'infrastructure', ready: true, colour: '#e879f9',
    name: { en: 'Internet', hi: 'Internet' },
    about: { en: 'Internet shutdowns, outages and traffic, last 7 days; history since 2012', hi: 'Internet shutdowns, outages and traffic, last 7 days; history since 2012' } },
];

/** Which layers are switched on. Kept while the visitor moves between pages. */
export const layerOn: Record<string, boolean> = Object.fromEntries(
  MAP_LAYERS.map((l) => [l.id, l.ready && !!l.defaultOn]),
);

export function activeLayerCount(): number {
  return MAP_LAYERS.filter((l) => l.ready && layerOn[l.id]).length;
}

/**
 * Layers that colour whole states or districts. Only one shows its colours at a time (the one
 * switched on last), so the fills never stack into a muddy patchwork; the others keep their
 * markers, cards and keys. Official warning areas (weather, floods, alerts) always show.
 */
export const AREA_LAYERS = ['density', 'air', 'elections', 'power', 'internet', 'business', 'farming']; // business news layer: its RBI state shading joins the one-area-colour rule; farming: crop price shading
const areaOrder: string[] = AREA_LAYERS.filter((id) => layerOn[id]);

/** The area-colour layer that shows its colours now, or null. */
export function areaOwner(): string | null {
  for (let i = areaOrder.length - 1; i >= 0; i--) if (layerOn[areaOrder[i]]) return areaOrder[i];
  return null;
}

/** Switches a layer on from outside the Layers panel (e.g. a state page button); an area layer
 *  then colours the areas, as if switched on last in the panel. (power cuts layer) */
export function switchLayerOn(id: string): void {
  layerOn[id] = true;
  if (!AREA_LAYERS.includes(id)) return;
  const at = areaOrder.indexOf(id);
  if (at >= 0) areaOrder.splice(at, 1);
  areaOrder.push(id);
}

/** More layers than this on: the panel says the map may be crowded. */
const CROWDED_AT = 6;

/** The Layers button and its panel (hidden until opened). */
export function layersControl(lang: Lang): string {
  const groups = (Object.keys(LAYER_GROUPS) as LayerGroup[])
    .map((g) => {
      const items = MAP_LAYERS.filter((l) => l.group === g)
        .map(
          (l) => `
          <li>
            <button type="button" class="lyr" data-layer="${esc(l.id)}" role="switch"
                    aria-checked="${l.ready && layerOn[l.id]}" ${l.ready ? '' : 'aria-disabled="true"'}>
              <i class="lyr__sw" style="--c:${esc(l.colour)}" aria-hidden="true"></i>
              <span class="lyr__text">
                <span class="lyr__name">${esc(pick(l.name, lang))}</span>
                <span class="lyr__about">${esc(pick(l.about, lang))}</span>
              </span>
              ${l.ready ? '<span class="lyr__toggle" aria-hidden="true"></span>' : `<span class="lyr__soon">${esc(t('layerSoon', lang))}</span>`}
            </button>
          </li>`,
        )
        .join('');
      return `<li class="lyr-group"><h3>${esc(pick(LAYER_GROUPS[g], lang))}</h3><ul>${items}</ul></li>`;
    })
    .join('');

  return `
    <div class="layers">
      <button type="button" class="layers__btn" aria-expanded="false" aria-controls="layers-panel">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2 1 8l11 6 11-6-11-6Zm0 14.2L3.3 11.5 1 12.8l11 6 11-6-2.3-1.3L12 16.2Zm0 4.6-8.7-4.7L1 17.4l11 6 11-6-2.3-1.3L12 20.8Z"/></svg>
        ${esc(t('layersButton', lang))}
        <span class="layers__count">${activeLayerCount()}</span>
      </button>
      <div class="layers__panel" id="layers-panel" hidden>
        <div class="layers__head">
          <strong>${esc(t('layersTitle', lang))}</strong>
          <button type="button" class="layers__close" aria-label="${esc(t('close', lang))}">×</button>
        </div>
        <div class="layers__hints">${layersHints(lang)}</div>
        <ul class="lyr-groups">${groups}</ul>
        <p class="layers__note">${esc(t('layersNote', lang))}</p>
      </div>
    </div>`;
}

/** The crowded-map hint and which layer colours the areas, when either applies. */
function layersHints(lang: Lang): string {
  const out: string[] = [];
  if (activeLayerCount() > CROWDED_AT) out.push(`<p class="layers__hint">${esc(t('layersCrowded', lang))}</p>`);
  const areasOn = AREA_LAYERS.filter((id) => layerOn[id]);
  const owner = areaOwner();
  if (areasOn.length > 1 && owner) {
    const name = pick(MAP_LAYERS.find((l) => l.id === owner)!.name, lang);
    out.push(`<p class="layers__hint">${esc(t('layersAreaOwner', lang).replace('{name}', name))}</p>`);
  }
  return out.join('');
}

/** Opens/closes the panel and flips switches. onChange runs after a switch flips. */
export function bindLayersControl(root: HTMLElement, lang: Lang, onChange: () => void): void {
  const btn = root.querySelector<HTMLButtonElement>('.layers__btn')!;
  const panel = root.querySelector<HTMLElement>('.layers__panel')!;
  const count = root.querySelector<HTMLElement>('.layers__count')!;

  const open = (yes: boolean) => {
    panel.hidden = !yes;
    btn.setAttribute('aria-expanded', String(yes));
  };

  btn.addEventListener('click', () => open(panel.hidden));
  root.querySelector('.layers__close')!.addEventListener('click', () => {
    open(false);
    btn.focus();
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) {
      e.stopPropagation();
      open(false);
      btn.focus();
    }
  });
  // Close when clicking anywhere else. Removed once this map leaves the page.
  const onDocClick = (e: MouseEvent) => {
    if (!root.isConnected) return document.removeEventListener('click', onDocClick);
    if (!panel.hidden && !root.querySelector('.layers')!.contains(e.target as Node)) open(false);
  };
  document.addEventListener('click', onDocClick);

  panel.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.lyr');
    if (!b || b.getAttribute('aria-disabled') === 'true') return;
    const id = b.dataset.layer!;
    layerOn[id] = !layerOn[id];
    b.setAttribute('aria-checked', String(layerOn[id]));
    if (layerOn[id] && AREA_LAYERS.includes(id)) {
      // the layer switched on last colours the areas
      const at = areaOrder.indexOf(id);
      if (at >= 0) areaOrder.splice(at, 1);
      areaOrder.push(id);
    }
    count.textContent = String(activeLayerCount());
    root.querySelector<HTMLElement>('.layers__hints')!.innerHTML = layersHints(lang);
    onChange();
  });
}
