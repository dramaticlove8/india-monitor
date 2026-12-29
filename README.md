# India Monitor

What is happening across India, on one screen: news by state, disaster alerts and market news, in simple English. **English only since 29 Dec 2026** (the Hindi switch was removed; texts in the code still have a Hindi side, unused, to be cleaned up later).

> **Promise:** understand India today in two minutes.

**Current stage:** public test version. **News is real** (BBC News, BBC News Hindi, RBI press releases, every 30 minutes), weather, official weather warnings, air quality (CPCB) and satellite fire detections (NASA FIRMS) are real; the market section is still **sample data** and says so.

## Folder layout

```
india monitor/
├── README.md              ← you are here
├── .gitignore
├── pipeline/              ← jobs that fetch official data into web/public/data/ (see pipeline/README.md)
│   ├── weather-warnings.mjs ← official weather warnings from SACHET (NDMA)
│   ├── air-quality.mjs    ← air quality (AQI) at CPCB stations, from data.gov.in
│   ├── port-alerts.mjs    ← sea and coast alerts (SACHET) that cover a port
│   ├── port-sea.mjs       ← sea forecast at each port, from Open-Meteo Marine
│   ├── port-visits.mjs    ← recent ship visits at each port, from Global Fishing Watch
│   ├── fires.mjs          ← satellite fire detections over India, from NASA FIRMS
│   ├── methane.mjs        ← methane plumes seen by satellites, from UNEP IMEO (Eye on Methane)
│   ├── farming.mjs        ← crop prices in the mandis (Agmarknet), from data.gov.in; MSP in farming-msp.json; test: farming-test.mjs
│   ├── health.mjs         ← disease outbreaks from IDSP's weekly reports (health layer)
│   ├── idsp-pdf.mjs       ← our own small PDF text reader for IDSP reports (used by health.mjs)
│   ├── health-local.mjs   ← weekly health update on the owner's computer (IDSP blocks servers abroad)
│   └── floods.mjs         ← cyclone tracks and flood events (GDACS), official flood/avalanche/landslide/coast alerts (SACHET), season history
├── docs/
│   ├── India Monitor project draft.docx   ← the original plan
│   ├── India Monitor project draft (text).txt
│   └── roadmap.md                         ← what is done, what is next
└── web/                   ← the website (Vite + TypeScript, no framework)
    ├── index.html
    ├── package.json
    ├── map-source/        ← full India map file + SOURCE.md (where it came from)
    │   └── lgd/           ← official LGD district list + table from LGD codes to our map (npm run lgd)
    ├── scripts/
    │   ├── prepare-map.mjs ← makes the small map file the site loads (npm run map)
    │   └── prepare-lgd.mjs ← matches official LGD district codes to our map districts (npm run lgd)
    ├── public/
    │   ├── favicon.svg
    │   └── data/          ← JSON the page reads (written by the jobs in pipeline/)
    │       ├── india-states.topo.json  ← state outlines for the map
    │       ├── india-districts.json    ← district borders + names (loaded when zoomed in)
    │       ├── neighbours.topo.json    ← neighbouring countries (Natural Earth, drawn under India)
    │       ├── places.json             ← capitals, cities, towns, famous places, neighbour cities (edit to add more)
    │       ├── areas.json              ← main areas inside each district (made by `npm run areas` from GeoNames; don't edit)
    │       ├── stories.json
    │       ├── alerts.json
    │       ├── weather.json   ← weather badges for the map (SAMPLE now; see "Weather layer" below)
    │       ├── ports.json     ← seaports for the Ports layer (made by `npm run ports` from OpenStreetMap; ODbL; don't edit)
    │       ├── outages.json   ← internet shutdowns and outages, Cloudflare traffic (see "Internet layer" below)
    │       ├── outages-history.json ← every SFLC.in shutdown entry since 2012 (state, date, connection, nature)
    │       ├── government.json ← recent state government press releases (see "Government updates layer" below)
    │       ├── power.json     ← yesterday's electricity shortage by state (see "Power cuts layer")
    │       ├── oil-gas.json   ← oil and gas fields for the map (made by `npm run oilgas` from GEM; see "Oil & gas fields layer")
    │       ├── gas-routes.json ← gas, oil and LPG pipelines and LNG terminals (made by `npm run gasroutes` from GEM; see "Oil & gas pipelines layer")
    │       ├── industry.json  ← steel, cement and chemical plants (made by `npm run industry` from GEM; see "Heavy industry layer")
    │       ├── coal.json      ← coal mines and coal terminals (made by `npm run coal` from GEM; see "Coal mines & terminals layer")
    │       ├── elections.json ← assembly terms, polls and last results (written by `pipeline/elections.mjs` from ECI; see "Elections layer")
    │       ├── earthquakes.json ← recent quakes for the Earthquakes layer (written by `pipeline/earthquakes.mjs` from USGS)
    │       ├── fires.json     ← satellite fire detections, last 48 hours (written by `pipeline/fires.mjs` from NASA FIRMS)
    │       ├── rail.json      ← railway lines, lines being built, big stations and airports (made by `npm run rail` from OpenStreetMap + OurAirports + Wikidata; see "Railways and flights layer"); rail-metro.json ← metro lines and stations
    │       ├── methane.json   ← methane sources and their plumes (written by `pipeline/methane.mjs` from UNEP IMEO; CC BY-NC-SA 4.0)
    │       ├── health.json    ← disease outbreaks for the Health layer (written by `pipeline/health.mjs` from IDSP)
    │       ├── floods.json    ← cyclones, flood events and flood alerts for the Floods and cyclones layer (written by `pipeline/floods.mjs`)
    │       ├── floods-history.json ← every cyclone, flood event and alert the floods job has seen, for the season counts
    │       └── market.json
    └── src/
        ├── main.ts        ← starts the app
        ├── app/           ← router and shared app state (language, data)
        ├── lib/           ← small helpers (translations, HTML escaping, dates)
        ├── data/          ← data types, list of states, data loader
        ├── components/    ← pieces of the page (top bar, map, story card…)
        │   ├── mapLayers.ts ← the list of map layers in the Layers panel (add new layers here)
        │   ├── weatherLayer.ts ← the Weather layer: badges, icons, detail card
        │   ├── portsLayer.ts ← the Ports layer: anchor markers, card, key
        │   ├── internetLayer.ts ← the Internet layer: shaded states, icons, card, national notice, traffic line, history, state page panel
        │   ├── governmentLayer.ts ← the Government updates layer: notice icons, card, key (CSS in styles/government.css)
        │   ├── powerCutsLayer.ts ← the Power cuts layer: dotted states, badges, card, key
        │   ├── oilGasLayer.ts ← the Oil & gas fields layer: markers, card, key
        │   ├── gasRoutesLayer.ts ← the Oil & gas pipelines layer: lines, terminals, card, key, state panel
        │   ├── industryLayer.ts ← the Heavy industry layer: plant signs, state badges, names, card, key and filters, state page panel (CSS in styles/industry.css)
        │   ├── coalLayer.ts     ← the Coal mines & terminals layer: mine and terminal signs, names, card, key (CSS in styles/coal.css)
        │   ├── electionsLayer.ts ← the Elections layer: shaded states, tags, card, table, key (CSS in styles/elections.css)
        │   ├── airLayer.ts  ← the Air quality layer: station dots, key, card (CSS in styles/air.css)
        │   ├── quakeLayer.ts ← the Earthquakes layer: circles, card, key, status-bar line
        │   ├── firesLayer.ts ← the Forest and farm fires layer: district circles, dots, card, key (CSS in styles/fires.css)
        │   ├── railLayer.ts ← the Railways and flights layer: lines, stations, airports, card, key (CSS in styles/rail.css)
        │   ├── methaneLayer.ts ← the Methane plumes layer: wisp signs, card, key (CSS in styles/methane.css)
        │   ├── farmingLayer.ts ← the Farming and crops layer: leaf markers, crop price badges, state and district shading, card, key, state page panel (CSS in styles/farming.css)
        │   ├── healthLayer.ts ← the Health layer: outbreak crosses, card, key, its own English words (CSS in styles/health.css)
        │   └── floodsLayer.ts ← the Floods and cyclones layer: tracks, cones, flood signs, alert districts, cards, key (CSS in styles/floods.css)
        ├── pages/         ← whole screens (home, state, search, info pages)
        └── styles/        ← CSS
```

The `pipeline/` folder next to `web/` holds the small programs that fetch official data and write the JSON files in `web/public/data/`. `weather-warnings.mjs` copies official weather warnings from SACHET, `weather-forecast.mjs` gets city and district weather from MET Norway, `news.mjs` gets real news from BBC News, BBC News Hindi and RBI (sources and their terms: `docs/news-sources.md`), and `outages.mjs` gets internet shutdowns and outages from SFLC.in and Cloudflare Radar (`docs/outage-sources.md`). **They run on a free schedule on GitHub** (`.github/workflows/update-data.yml`): warnings and news every 30 minutes, weather every 3 hours. The latest `weather.json` and `stories.json` are kept on the repo's `data` branch, and each run rebuilds the site and sends it to **https://india-monitor.pages.dev** (Cloudflare Pages; public test version, not listed by search engines; see `docs/hosting.md`). SAMPLE alerts are never shown (`alerts.json` with `sample: true` is ignored), so no made-up "Official warning" can appear.

`earthquakes.mjs` gets recent earthquakes in and around India from the USGS feed on every run (every 30 minutes); `earthquakes.json` is kept on the `data` branch too. Source and its terms: `docs/earthquake-sources.md`.

Code: https://github.com/dramaticlove8/india-monitor, licensed **AGPL-3.0**. The licence covers our own code only. Data from others keeps its own licence and credit: map data (udit-001/india-maps-data), Natural Earth, GeoNames (CC BY 4.0), MET Norway (CC BY 4.0), Global Energy Monitor (CC BY 4.0, oil and gas fields; gas pipelines and LNG terminals; steel, cement and chemical plants), SACHET/NDMA alerts, the LGD district list, OpenStreetMap (ports and railways; `web/public/data/ports.json` and the railway parts of `rail.json` are published under the ODbL, the same licence as their OSM source), OurAirports (public domain, airports), SFLC.in's Internet Shutdowns Tracker (CC BY-NC-SA 4.0, so `outages.json` is CC BY-NC-SA 4.0 too) and Cloudflare Radar (CC BY-NC 4.0), Open-Meteo (CC BY 4.0, sea forecast at ports; free plan for non-commercial use only), Global Fishing Watch (CC BY-NC 4.0, ship visits at ports; non-commercial use only), the Ministry of Ports, Shipping and Waterways (port names and yearly cargo), PIB (Hindi port names) and Vidyut PRAVAH, Ministry of Power (state power shortage; for information only).
Earthquake data comes from the U.S. Geological Survey (public domain; credited on the map as USGS asks).
Fire data comes from NASA FIRMS (NASA's open data policy; credited "NASA FIRMS" with the LANCE acknowledgement, as NASA asks).

## Run it on your computer

You need [Node.js](https://nodejs.org) 20 or newer.

```powershell
cd web
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173).

To make the files for hosting:

```powershell
npm run build
```

The finished site is written to `web/dist/`.

If the map source file in `web/map-source/` changes, remake the small map file with:

```powershell
npm run map
```

## Look (colours)

Dark "control room" theme, chosen by the owner on 27 Dec 2026 (palette B, charcoal). All colours live at the top of `web/src/styles/main.css` (page) and in `.livemap` (map).

| Use | Colour |
| --- | --- |
| Page background / panels / lines | `#0a0a0a` / `#141414` / `#262626` |
| Text / muted text | `#e5e5e5` / `#8b8b8b` |
| Main accent (brand, links, rank, live dot) | green `#22c55e` |
| Second accent (story dots, highlights) | amber `#f59e0b` |
| Small panel headings | system monospace, capitals |

**Layout (home page):** top bar → status bar (live official warning count with "See on map", weather update time, and the "Test version" note while anything is SAMPLE; `web/src/components/statusBar.ts`) → official alerts as one-line rows that open on tap → the map → panels: Top 10 (rows), official weather warnings (`web/src/components/warningsPanel.ts`; on phones it comes right after the map), air quality and Market (own SAMPLE badge while market data is sample). Phones and tablets (under 1100 px): the map full width on top, panels below. Wide screens (1100 px and up, World Monitor style): the map stays fixed on the left at full screen height, with its legends scrolling under it in its own column, and the panels scroll on the right (warnings, news, air, market; two columns of panels from 1700 px). CSS only, in the `.dash` rules of `main.css`.

**Clean desk view (1100 px and up):** the right column of panels scrolls on its own beside the fixed map, so the page fits one screen; the Layers button sits in the map's title row; news rows are tight (one-line summary, tap to open), with thin lines between them instead of separate cards. CSS only, in the 1100 px block of `main.css`; phones are unchanged.

**State page columns (900 px and up):** two columns, each stacking its own panels (`sdash__col` in `stateDash.ts`): left holds the districts map, farming and power plants; right holds weather, warnings, air, gas pipelines, oil & gas fields and earthquakes. The fires panel, with its tall charts, runs full width below both. A short panel never leaves a gap beside a long one. On phones the columns dissolve and CSS `order` keeps the usual sequence. New state panels go in one of the two columns.

**Crowded map (many layers on):** only one layer colours states and districts at a time: story count, air quality, elections, power cuts or internet, whichever was switched on last (`AREA_LAYERS` in `web/src/components/mapLayers.ts`; the others keep their markers, cards and keys; official warning areas always show). After every layer has placed its icons, `unstack()` in `liveMap.ts` hides any icon that still lands on another layer's icon, in `UNSTACK_ORDER` (warnings and safety first), with the `.is-crowded` class; it shows again when zooming in makes room. A layer still spaces its own icons. At the all-India view, gas terminal, rail and road signs draw at 75% size. With more than 6 layers on, the Layers panel says the map may be crowded. Panels use `.panel` / `.panel__head` in `main.css`.

**State pages** (`#/state/XX`) show, above the news: the capital's weather, a small dark map of the state's districts (districts with an official warning coloured) and only that state's warnings. Code: `web/src/components/stateDash.ts`; capitals are listed there.

**Light mode:** a sun/moon button in the top bar switches the page to a light version (white panels, darker green), for reading outdoors. Charcoal is the default; the choice is saved on the device (`im-theme` in localStorage) and applied by a tiny script in `index.html` before the page draws. The map stays dark in both. Light colours are the `:root[data-theme="light"]` block in `main.css`; every page colour is a variable, so new parts must use variables too.

Weather-warning colours (yellow, orange, red, and lavender for "colour not given") are official meanings and never change with the theme.

## Weather layer

Switch on **Weather** in the map's Layers panel. A badge with a sky icon and the temperature appears above each capital, and above big cities when you zoom in. Tap a badge for the high and low, chance of rain, humidity, source and update time. The badge edge shows cold (blue, below 10°), warm (orange, 28°+) and hot (red, 35°+).

**Official warnings:** districts under an active weather warning are shaded by IMD's colour code: yellow (be aware), orange (be prepared), red (take action). If a district has several warnings, the highest colour wins. Tap a shaded district to see every warning for it, with the text exactly as issued, the issuer, valid from and until, and a link to the official warning. Warnings past their end time are never shown, and they disappear within a minute even if the page stays open. If a warning was issued only in English, the Hindi page shows the English text with a note.

- Data: `web/public/data/weather.json` (`cities` for badges, `warnings` for district warnings). It is fetched only when someone switches the layer on. **Right now every value and every warning is SAMPLE, made up by hand for testing.** Districts are named `[state code, district name]` as spelled in `india-districts.json`.
- Later, the scheduled job will rewrite the same file about once an hour, so visitors never call a weather service. If the data is more than 3 hours old, it is marked "old data".
- Planned sources (to confirm terms first): IMD city API (official, needs IP whitelisting), MET Norway (free, commercial use allowed, CC BY 4.0, must credit). Open-Meteo is free for non-commercial use only. Official warnings will come from IMD / SACHET and be shown exactly as issued.
- What a real SACHET alert contains (checked 27 Dec 2026): CAP 1.2 XML with the sender (state SDMA) and original issuer (for example IMD Chandigarh), the exact headline, description and instructions (often in English **and** Hindi), effective and expiry times, a severity word (Extreme / Severe / Moderate / Minor), and districts as **LGD codes**. `npm run lgd` turns LGD codes into our map districts (738 of 790 match; see `web/map-source/lgd/SOURCE.md`). The official matching from severity words to IMD colours is not confirmed yet, so real warnings are shaded in one neutral (lavender) colour and the card shows the severity word as issued.
- `node pipeline/weather-warnings.mjs` fetches real warnings into `weather.json` (see `pipeline/README.md`). First live run on 27 Dec 2026, 8:49 pm IST: 100 alerts read, 14 current weather warnings kept (Punjab, Haryana, Chandigarh, Uttar Pradesh, Uttarakhand). The weather warnings in `weather.json` are now **real** (not SAMPLE), but they are a snapshot: they disappear as they expire, and new ones appear only when the job runs again. City temperatures are still SAMPLE.
- **The base map is always on, never a Layers switch:** neighbouring countries, states, capitals and big cities, sea, bay and ocean names (Arabian Sea, Bay of Bengal, Indian Ocean, Laccadive Sea, Andaman Sea; gulfs and Palk Strait at 2× zoom) and India's island groups (Lakshadweep, with a dot for each main island, plus Andaman and Nicobar) show at every zoom. Districts and towns appear at 2×, famous places at 4×. The Layers panel holds only information layers (news, alerts, density, weather and the "Soon" ones).
- **Main areas inside districts** (about 2,900 towns and big localities, up to 6 per district) appear from 4× zoom. They come from GeoNames (CC BY 4.0, credited under the map): see `web/map-source/geonames/SOURCE.md`. The file is fetched only when someone first zooms in that far.
- **Weather for every district:** with Weather on, each district gets a badge from 2.8× zoom, and tapping anywhere inside a district opens its card (temperature, high/low, chance of rain, humidity, wind speed and direction). Cities show wind too. These numbers are **real**, from MET Norway (credited, CC BY 4.0), written by `pipeline/weather-forecast.mjs --contact https://github.com/dramaticlove8/india-monitor` (the public repo is the contact MET Norway requires). First live run: 27 Dec 2026, 9:43 pm IST, 768 requests, 0 failed, about 8 minutes. Until the job is scheduled (every 3 hours), the numbers are a snapshot and show "old data" after 7 hours. Rain is shown as the amount expected in the next 6 hours, because MET Norway gives no chance-of-rain % for India.
- **3-day outlook and rain map:** every card also shows rain in the next 24 hours and the next 3 days by IST calendar day (today's remaining hours, tomorrow, the day after; today is skipped when under 3 hours are left): high / low, total rain and a sky icon (the afternoon's sky, or the wettest sky on a day with 0.5 mm of rain or more). Under the map, the "Rain map: next 24 hours" switch colours districts by that 24-hour rain in IMD's rainfall categories (very light 0.1–2.4 mm up to extremely heavy ≥ 204.5 mm); the key says it is MET Norway's forecast, not an IMD warning. All of this is worked out by us from the same MET Norway forecast (`weather.json`: `rain24Mm`, `days`, `outlookDays`), so the card's note says so. Test without any request: `node pipeline/weather-forecast.mjs --contact <repo> --cache-only` (uses `pipeline/.cache/met`).
- **Feels like, 24-hour chart, temperature map and wind arrows:** cards show "feels like" when it differs from the air temperature (US National Weather Service heat index when 27 °C+ and 40 %+ humidity; NWS / Environment Canada wind chill when 10 °C or colder with wind over 4.8 km/h) and a chart of the next 24 hours in 3-hour steps (temperature line, rain bars). Under the map, "On the map" switches show one colour view at a time — Rain (24 h), Highs or Lows (next 24 hours, 5° steps) — and Wind arrows on their own (pointing where the wind blows to, sized by speed, kept 20 px apart). All worked out by us from the same MET Norway forecast (`weather.json`: `feelsC`, `hourly`, `windDeg`).
- **Sunrise / sunset, UV and airport fog:** cards show sunrise and sunset (worked out in the browser with NOAA's solar calculator formulas, about a minute's accuracy, no request) and the peak clear-sky UV index for the next 24 hours with its WHO category (MET Norway's `complete` forecast, same terms; the job now asks for `complete` instead of `compact`, cached in `pipeline/.cache/met-complete/`). Under the map, "Airports: visibility now" lists 28 main airports worst first, from METAR reports via NOAA's Aviation Weather Center (US Government data; `pipeline/airport-weather.mjs`, one request per run, every 30 minutes with the warnings; writes `airports` into `weather.json`); under 1,000 m is marked as fog.
- The weather keys under the map show only while Weather is on.

## Ports layer

Switch on **Ports** in the map's Layers panel (group "Transport and infrastructure"). Anchor markers show India's seaports as **fixed places, not live ships**:

- **Major ports** (bigger anchor, from 1× zoom): the 12 operational Major Port Authorities, with their official names from the Ministry of Ports, Shipping and Waterways.
- **Other seaports** (smaller anchor, from 1.8×), and **harbours and fishing harbours** (small dot, from 3×).
- Names appear as you zoom in, only where they don't cover another label. Tap a port for its kind, state, who runs it (official authority for major ports; operator as tagged on OpenStreetMap for others), the UN port code if known, and links to OpenStreetMap and the Ministry page.
- Data: `web/public/data/ports.json` (58 ports), made once by `npm run ports` (`web/scripts/prepare-ports.mjs`) from two saved OpenStreetMap downloads in `web/map-source/ports/` (see `SOURCE.md` there). Which OSM features count as ports is a hand list in that script. Positions and the few Hindi names (OSM `name:hi`) come from OSM; nothing is filled in from memory. Sources and their terms: `docs/ports-sources.md`.
- Deendayal (Kandla) and Visakhapatnam have no named OSM point for the whole port, so their markers sit at a named terminal inside the port, and the card says so.
- **What is happening at a port** (on its card): official alerts for its district or sea area (weather warnings from `weather.json` plus sea and coast alerts such as high waves, swell surge and tsunami from `port-alerts.json`, both from SACHET, text exactly as issued); the sea forecast nearby (wave height with the WMO sea state word, swell and wind waves, direction, period, sea temperature, highest in the next 24 hours; Open-Meteo Marine, CC BY 4.0, non-commercial, "not for navigation"); and up to 3 stories on the site that name the port. A port with an active alert gets a small amber "!" on its marker. Jobs: `pipeline/port-alerts.mjs` (every run) and `pipeline/port-sea.mjs` (every 3 hours, one request for all ports); both keep the last file if their source fails.
- **More on the card:** 48-hour wave and tide charts (Open-Meteo; tides "not accurate near the coast"), yearly cargo for the 12 major ports (Ministry's Basic Port Statistics 2024-25, copied into `web/map-source/ports/cargo-bps-2024-25.json`), official Hindi names for the major ports (PIB), and recent ship visits (`pipeline/port-visits.mjs`, Global Fishing Watch, "Powered by Global Fishing Watch", needs the `GFW_TOKEN` secret; shown only once a full run has worked).
- **Lighthouses:** 186 lighthouses from OpenStreetMap (picked by fixed rules in `prepare-ports.mjs`), with their own marker and a simple card; 13 more fishing harbours.

## Internet layer

Switch on **Internet** in the map's Layers panel (under Transport and infrastructure). It shows where internet access in India was down or disrupted in the last 7 days, India's internet traffic for the same 7 days, and SFLC.in's shutdown counts since 2012.

- **States named by the source** are shaded pink, with a small "no signal" icon so tiny states such as Delhi can be seen: filled = ongoing, hatched with a dashed edge = ended in the last 7 days, grey = still marked "Active" by SFLC.in but listed more than 14 days ago and never updated (some date from 2021; the card says it may have ended long ago). Tap one for a card: what happened, since when (or the date it was listed), ongoing or ended, area, network, the source's own label and its own words, and links to the source and, if there is one, the official order.
- **Outages that name no state** (all of India or one network) are listed under the map as a notice, with the networks Cloudflare names (for example a mobile company and its AS number). We never shade a state we would have to guess.
- **Old entries:** SFLC.in entries still marked "Active" but listed more than a year ago are not drawn (they are counted in the history). Those listed 14 days to a year ago are grey ("Not updated").
- **Traffic line** (under the map): India's internet traffic per hour for 7 days from Cloudflare Radar, relative (top = the busiest hour of those days), with the dips Cloudflare verified shaded and listed as "Traffic lower than usual". A dip is never called a shutdown; the daily rise and fall is normal.
- **History** (under the map): SFLC.in's own count of shutdowns per year since 2012 (bar chart) and its most-listed states. The card of a shaded state says how many shutdowns SFLC.in has listed there since 2012.
- **State pages** get an "Internet shutdowns" panel (left column; last on phones) only when the state has something in the last 12 months: its events of the last 7 days (or "none reported"), the SFLC.in entries of the last 12 months, and one summary line for the older history (count since 2012, busiest year).
- **We never add a cause.** The card shows only the source's own words: SFLC.in's description and its "Preventive"/"Reactive" label, or Cloudflare Radar's own cause label (for example "Government directed"), marked as that source's label.
- Sources, both non-commercial licences with credit (details: `docs/outage-sources.md`): **SFLC.in Internet Shutdowns Tracker** (ordered shutdowns, state and district; built from news reports and orders, so new entries can be days late; an entry stays "ongoing" while SFLC.in lists it as "Active", and the card says so) and **Cloudflare Radar** (confirmed outages, mostly country and network level; needs the free read-only `CLOUDFLARE_RADAR_TOKEN` GitHub secret, otherwise it is skipped and marked "not checked this time"). IODA (Georgia Tech) would give state-level signals but needs permission.
- Data: `web/public/data/outages.json` (events and traffic) and `web/public/data/outages-history.json` (every SFLC.in entry since 2012, about 60 KB; read in full once, then only new entries), written by `pipeline/outages.mjs` on every scheduled run and fetched only when someone switches the layer on or opens a state page.
- English only (rule 12): the layer's text lives in `internetLayer.ts`, not in `i18n.ts`.

## Government updates layer

Switch on **Government updates** in the Layers panel (group "Politics and society"). It shows official press releases and notices from the last 7 days, placed on the state whose government issued them.

- Each state with a source gets a small **purple notice icon** (a page with a folded corner) with the number of releases. A **hollow, dashed icon** means the source was checked but has nothing from the last 7 days. Tap one for a card listing the releases by date: **each headline exactly as the government published it**, linking to the official release. We never write a summary of our own and never translate. Notifications and announcements carry a small label. When Tripura issues one release in several languages, the versions are grouped in one row (headline shown exactly as published; the other versions are linked by the source's own label, such as "Kokborok Press Release").
- **State pages** of states with a source get a "Government updates, last 7 days" panel, and **search** also lists matching official headlines.
- Sources now (details and every source checked: `docs/government-sources.md`): **Tripura** (Department of Information and Cultural Affairs; read by the owner's computer in India, because the site refuses servers abroad) and **Meghalaya** (Government Portal: press releases, notifications and announcements). Both allow reuse without asking, with credit. **PIB is not used**: its website refuses automated readers, and we never get around a block. MyGov bans bots, the Gazette has no list a job can read, and most other states ask for permission by email first (ready-to-send requests: `docs/government-permission-requests.md`). No Union ministry had a list a job can read with terms that allow reuse (the PMO's terms do, but its site refuses automated readers). RBI is already in the News layer, so it is not repeated.
- Data: `web/public/data/government.json`, written by `pipeline/government.mjs` every 3 hours and fetched only when someone switches the layer on.

## Power cuts layer

Switch on **Power cuts** in the Layers panel (under Transport and infrastructure). It shows **yesterday's electricity shortage in each state**, as the states reported it to the Ministry of Power, and the last 30 days.

- **States with a shortage** get a yellow dot screen: denser = a bigger shortage at peak demand, as a share of what was needed (3 % or more, 1–3 %, under 1 %); a sparse dashed one = short over the day but not at the peak. Dots, not a flat fill, so the layer still reads where it overlaps the Internet layer. A small badge (bolt + peak %) sits in the state where there is room; it never covers a name or another marker.
- **Shade by** (in the key): *Shortage at peak* (the default) or *Energy over the day* (MU not supplied, as a share of the day's need), which shows long cuts better.
- **Tap a state or badge** for the day, the peak shortage (MW and %), the energy not supplied over the day (MU and %), the **last 30 days** as small bars (a gap = no figures that day), **power cuts in the news** (stories from our news sources whose headline or summary mentions power cuts in that state, as the outlet wrote them), a link to the state's Vidyut PRAVAH page, a link to our state page and the credit. Under the map: the All India figures and their 30 days, the biggest shortages (tap to open), how many states reported none, and which have no figures (Andaman & Nicobar, Lakshadweep, Ladakh, and Dadra & Nagar Haveli and Daman & Diu: their pages at the source carry no figures).
- **State pages** have a Power cuts panel with the same figures, the 30 days, the news and a button to the map. It is hidden for states with no figures.
- **Old figures:** more than 2 days old (the owner's computer was off), the map fades them and the key and card say "Old".
- **What it is not:** it does not say where in a state, for how long, or why the power was off, and local breakdowns are not included. The card says so.
- Source (details: `docs/power-cut-sources.md`): **Vidyut PRAVAH**, Ministry of Power (no licence on the site, only a "for information only" disclaimer; the owner agreed to use it with credit). Grid-India's daily PSP reports need written consent and are not used; CEA's monthly figures on data.gov.in end in January 2024.
- Data: `web/public/data/power.json`, written by `pipeline/power.mjs` once a day **on the owner's computer** (`pipeline/power-local.mjs`, because Vidyut PRAVAH refuses servers outside India; the workflow takes it from the `power-data` branch). It stops at once when the file already has yesterday; a partial read is retried every 3 hours at most; 4 seconds between pages; the last 30 days are kept in `history`. Fetched only when someone switches the layer on or opens a state page.

## Oil & gas fields layer

Switch on **Oil & gas fields** in the Layers panel (group "Energy and industry"; until 28 Dec 2026 it was "Oil & gas" under "Economy"). India's oil and gas fields appear as small signs: **rose = offshore** (at sea), **sand = onshore** (on land), and a bigger sign for a **group of fields** (for example Mumbai High or KG-D6). Names show as you zoom in (groups from 1.8×, single fields from 2.6×), never over other labels; capitals keep their names first. Tap a sign for the name, offshore/onshore with the state (or "km off the coast of" a state), operator, status, fuel, start year, basin, whether the location is exact or approximate, a GEM.wiki link and the credit. Where GEM gives them, the card also shows **production** (oil in barrels a year, gas in m³ a year) and **reserves**, with the year of the figure; in Hindi the numbers use लाख, करोड़ and अरब. Reserves keep GEM's meaning apart: "still to be produced", "expected total output", "in the ground, not all can be produced" or "probable". When the source puts several fields at the same point, one sign lists them all.

- **Also in the card:** the nearest operating pipeline within 50 km (from the Oil & gas pipelines layer's data, marked "not necessarily connected") and, where a satellite has seen oil and gas methane plumes within 25 km, a short line with UNEP IMEO's credit (from the Methane plumes layer's data).
- **Under the map** while the layer is on: "Biggest producers (GEM figures)", the top 5 oil and top 5 gas producers, with the year where GEM gives one.
- **State pages:** an "Oil & gas fields" panel lists the state's fields, on land or off its coast, with operator, status and production.
- **These are fixed locations, not live tracking.** No free live rig tracking exists. The card, the key and the Layers panel all say so.
- Data: `web/public/data/oil-gas.json`, 27 fields (17 offshore, 10 onshore), from **Global Energy Monitor**, Global Oil and Gas Extraction Tracker, March 2026 release, **CC BY 4.0**, credited under the map and in every card. It is fetched only when someone switches the layer on.
- Made by `npm run oilgas` (`web/scripts/prepare-oil-gas.mjs`) from GEM's spreadsheet (downloaded by the owner through GEM's form; not in git). It keeps the India rows in `web/map-source/gem/goget-india.csv`. Nothing is made up; 3 fields without coordinates are left out. See `web/map-source/gem/SOURCE.md`.
- Why not single platforms: OpenStreetMap has almost none mapped around India (2 unnamed ones in Mumbai harbour, checked 28 Dec 2026). ONGC's website does not allow reuse. Full source check: `docs/oil-gas-sources.md`.

## Railways and flights layer

Switch on **Railways and flights** in the Layers panel (group "Transport and infrastructure"). It is a **fixed map, not live**: no live trains, delays or flights, because no source we checked allows showing them without permission (NTES, Flightradar24, ADS-B Exchange and others; see `docs/rail-flight-sources.md`). The one live item is visibility now at the main airports.

- **Railway lines** look like track: a light line with dark ties for main lines, thinner for branch lines, and a hollow double line for the dedicated freight corridors. At full-India view they are drawn plain and thin. Tap a line for its kind, gauge and whether it is electrified (as mapped). The **Electrified only** switch fades lines that are not electrified.
- **Lines being built** are dashed: high-speed rail (Mumbai–Ahmedabad) bright yellow, freight corridors thicker, new lines in the layer colour, metro extensions teal. Tap for the project name.
- **Stations** (squares) appear as you zoom in: filled for termini, central stations and main city stations (from about 1.8×), hollow for junctions (from 3×). Fixed rules, not picked by hand: any of its OSM names (also alternative, official, old and short names, so renamed stations such as Chennai Central count) says Junction, Central, Terminus or Terminal; or it has 8 or more platforms (OSM or Wikidata); or its Indian Railways grade in OSM is NSG-1 to 3; or it is named after a capital or big city on our map. The build stops if a station on a short check list (New Delhi, Howrah, Chennai Central, Mumbai CSMT, Sealdah, Varanasi Jn and others) goes missing. Tap for the official name, station code, zone, division, platforms, the gauge and electrification of the tracks there, state, and links to NTES (live trains, Indian Railways), Wikipedia and OpenStreetMap.
- **Airports** (plane signs) with scheduled flights: large ones first, medium from 1.6×, small from 2.6×, each with its IATA code where there is room. Tap for the full name, codes, city, state, runways (count, longest, surface), height, **visibility now** for the 26 main airports the weather job reads (METAR, NOAA Aviation Weather Center), and links to the airport's website, Wikipedia and OurAirports.
- **Metro** (its own switch, off at first): metro, light rail and monorail lines in teal with small round stations (from 5×), from a separate small file fetched only when switched on.
- **Find a station or airport** box in the key: type a name or code (MAS, DEL, Rajiv Chowk), and the map zooms there and rings it in amber.
- Markers only go where nothing else is (story dots, ports and their tap circles, other layers' markers win); weather badges keep off them too.
- Data: `web/public/data/rail.json` (about 380 KB, about 110 KB as sent): 17 groups of line, 135 groups of lines being built, 622 stations, 114 airports; `web/public/data/rail-metro.json` (about 80 KB, about 22 KB as sent): 19 networks, 851 stations. From **OpenStreetMap** (© OpenStreetMap contributors, **ODbL**; extracts of 28–29 Dec 2026, simplified and cut to India's outline), **OurAirports** (public domain) and **Wikidata** (CC0, platform counts only). Credited under the map and in every card.
- Made by `npm run rail` (`web/scripts/prepare-rail.mjs`) from the raw downloads in `web/map-source/rail/raw/` (about 110 MB, not in git). Refresh about once a quarter: `npm run rail:fetch`, then `npm run rail`. See `web/map-source/rail/SOURCE.md`.

## Oil & gas pipelines layer

Switch on **Oil & gas pipelines** in the Layers panel (group "Energy and industry"; until 28 Dec 2026 it was "Gas pipelines & LNG" under "Economy"). India's pipelines are drawn under all other markers and labels, coloured by what they carry: **violet = gas**, **orange = crude oil**, **yellow = LPG** (GEM calls these NGL lines; all of India's are LPG). Line style shows status: **solid = working**, **dashed = being built**, **dotted = planned**. LNG import terminals (Dahej, Hazira, Mundra, Chhara, Dabhol, Kochi, Ennore, Dhamra, and the ones being built or planned) are small tank signs; their names appear as you zoom in, only where there is room. Tap or hover a line for the pipeline's name, what it carries, status, owner, from/to, length, capacity, start year, countries (for cross-border plans), GEM's route accuracy, a GEM.wiki link and the credit. Tap a terminal for its owner, capacity (working, being built, planned, in million tonnes a year), start year, its parts (phases and expansions), and whether the location is exact or approximate.

- **Key switches:** "Gas", "Crude oil", "LPG", "Working", "Being built" and "Planned" in the key are buttons: tap one to hide or show those lines and names (gas off also hides the LNG terminals).
- **Pipeline names** appear along the lines as you zoom in (long pipelines from 2.4×, others from 3.6×; not for planned ones), only where nothing else is.
- **State pages** have an "Oil & gas pipelines" panel (hidden when the state has none): its LNG terminals, and the pipelines that start, end or pass through it. Which states a route passes through is worked out by us from GEM's mapped route (the panel says so).
- **Easier to read (29 Dec 2026):** capacity in plain words ("107 million cubic metres of gas a day", "25 million tonnes of crude oil a year"; gas in bcm/y also per day), with GEM's own figure under it; **thicker lines for bigger pipelines** (three widths per fuel); pipeline names turn to follow the line where there is room.
- **List of all pipelines** under the map (inside the key): find by name, owner, place or state; sort by name, what it carries, status, length or capacity; "Show on map" zooms to the pipeline and opens its card.
- **LNG terminal cards** list the gas pipelines that start or end there (GEM's start/end town, or a mapped route ending within about 15 km), and light them up on the map.
- **State panel** adds the mapped route length per fuel in that state (worked out by us from the mapped routes; unmapped branches are not counted).
- **Checks:** `npm run checkgas` (`web/scripts/check-gas-routes.mjs`) fails on a broken gas-routes.json (missing route, unknown status or fuel, missing credit). `node web/scripts/check-gem-release.mjs` reads GEM's two tracker pages and warns when a newer release is named than the one in our file (changes nothing); the update workflow runs it once a month (1st, 00:23 UTC). GEM's robots.txt and site checked: `docs/gas-pipeline-sources.md`.
- **Network by year (29 Dec 2026):** a slider in the key (1954 to now, then "now, with being built and planned") shows only the pipelines and LNG terminals working by that year, with the year's count and km; "Play" steps through the years. The year is GEM's StartYear1 ("first year operations initiated"); 4 working pipelines without one are not shown by year (the key says so). Cards of pipelines not yet working say "Expected to start" instead of "Started".
- **English only (rule 12):** the layer's texts live in `gasRoutesLayer.ts` (the 57 `gr*` keys left `i18n.ts`); the oil & gas fields layer takes its fuel names from `gasFuelName()`.
- **State panel by status:** the route length table splits each fuel into working / being built / planned km (e.g. Odisha: about 1,449 km of gas pipeline being built).
- **These are mapped routes and fixed places, not live flows.** Pipelines that carry petrol and diesel from refineries are not in GEM's data, and the key says so. Many routes are approximate (GEM marks a straight line where it only knows the two ends). The card, the key and the Layers panel say so.
- Data: `web/public/data/gas-routes.json` (about 85 KB): 79 pipelines (57 gas, 11 crude oil, 11 LPG; 54 working, 22 being built, 3 planned) and 16 LNG terminals (8 working, 2 being built, 6 planned), from **Global Energy Monitor**: Global Gas Infrastructure Tracker, October 2026 release, and Global Oil Infrastructure Tracker (Oil/NGL Pipelines), June 2026 release, both **CC BY 4.0**, credited under the map and in every card (each card names the tracker it comes from). Cancelled, shelved and retired ones are left out (owner's choice). It is fetched only when someone switches the layer on.
- Made by `npm run gasroutes` (`web/scripts/prepare-gas-routes.mjs`) from GEM's downloads (owner filled in GEM's forms; not in git). It keeps the India rows in `web/map-source/gem/ggit-india-pipelines.geojson`, `goit-india-pipelines.geojson` and `ggit-india-lng.csv`. Routes are only made lighter (about 100 m rounding). Nothing is made up; one planned pipeline without a route (Ennore-Barshi) is left out. See `web/map-source/gem/SOURCE.md`.
- PNGRB and PPAC need written permission to reuse their material, so they are not used. Full source check: `docs/gas-pipeline-sources.md`.

## Heavy industry layer

Switch on **Heavy industry** in the Layers panel (group "Energy and industry"). India's big steel, cement and chemical plants are small signs on a dark disc, each sector with its own sign and tint: **a works hall with a chimney (tan) = steel**, **two silos (pale stone-blue) = cement**, **a flask (soft olive) = chemicals** (ammonia, methanol and petrochemicals). The ring shows status: **solid = working**, **dashed = being built**, **dotted and paler = planned**. A bigger sign means a bigger plant. Tap or hover a plant for its owner, parent company, state ownership, status, start year and capacity: steel and iron capacity by status, furnaces, products and workforce (steel); cement and clinker capacity, 2024-25 output, plant type and kilns (cement); products, feedstock and each product's capacity (chemicals). The card also says whether GEM marks the location exact or approximate, links to the plant's GEM.wiki page and credits the tracker it comes from.

- **Zoomed out, one badge per state.** At full-India view each state shows a small badge with its number of plants (only the plants the key lets through). Tap it for the state's counts by sector and status, working capacity and share of India's, its five biggest plants and a link to the state page. One tap on "+" shows the single plants.
- **Plants give way.** Badges and plants are placed after every name, badge and other layer's marker, and only where they cover none of them (bigger plants first). Zoom in to see more; names appear from about 2.2× (biggest plants) to 4.2×, only in free room. Fire circles keep off the plants.
- **Approximate places** (114 plants, often put at the nearest port or town by GEM) have a faint dotted outer ring, so you can tell before tapping.
- **Key switches and filters:** hide or show each sector and each status; "Biggest only" (steel 5, cement 4, chemicals 1.5 million tonnes a year or more); "Planned only"; and a search box to find plants by owner or name (for example Tata, JSW, Adani), with the number found.
- **More in the card:** for steel plants, GEM's words on the plant's own power, where its iron ore and coking coal come from; for plants GEM places exactly, the power plants within 3 km (from the Power plants layer); and for working, exactly placed plants, whether NASA FIRMS saw satellite heat within 1.5 km in the last 48 hours (read from the Fires layer's file when the card opens; furnace or flare heat, not a wildfire). An "In the news" block lists up to three of today's business stories that name the plant's owner or parent company (whole names only, legal endings such as Ltd dropped; never with sample stories).
- **State pages** have a "Heavy industry" panel: counts by sector and status, working capacity and share of India's, the biggest plants and a "Show all" list.
- **Fixed places, not live output.** Capacity is what a plant can make in a year, not what it makes now. The steel tracker only lists plants of 0.5 million tonnes a year or more.
- Data: `web/public/data/industry.json` (about 280 KB, 51 KB compressed, fetched only when someone switches the layer on or opens a state page): 566 plants (steel 107, cement 330, chemicals 129), from **Global Energy Monitor**: Global Iron and Steel Tracker (December 2026, V1), Global Cement and Concrete Tracker (July 2026, V1) and Global Chemicals Tracker (November 2026, V1), all **CC BY 4.0**, credited under the map and in every card. Working, being-built and planned plants are shown; cancelled, retired and mothballed ones are left out (owner's choice).
- Made by `npm run industry` (`web/scripts/prepare-industry.mjs`) from the files in GEM's data bundle the owner downloaded on 28 Dec 2026 (not in git). It keeps the India rows in `web/map-source/gem/gist-india-*.csv`, `gcct-india.csv` and `gct-india-*.csv`. Nothing is made up. Full source check: `docs/industry-sources.md`; details: `web/map-source/gem/SOURCE.md`.
## Coal mines & terminals layer

Switch on **Coal mines & terminals** in the Layers panel (group "Energy and industry"). Coal mines are **stone-grey hexagons**, in three sizes by coal mined a year (under 5, 5–20, over 20 million tonnes); coal terminals at ports are **dark squares with a coal heap**. **Solid = working**, **dashed outline = being built**, **dotted, hollow = planned**. Tap or hover a mine for its other names, owner and parent company, coal mined (with the year), capacity, open-cast or underground, mining method, coal type, coalfield, district, opening year, workers, reserves, main buyer (often a power station), any methane plume a satellite saw within 5 km (from the methane plumes layer's data, UNEP IMEO, CC BY-NC-SA 4.0), whether the location is exact or approximate, a GEM.wiki link and the credit. Tap a terminal for its port, owner, coal only or all cargo, imports, capacity (working, being built, planned), its parts (phases and expansions) and where the coal comes from.

- **Coalfields when zoomed out:** the mines of each coalfield with 3 or more mines (40 coalfields, 430 mines) are one badge: two stacked hexagons with the number of mines, sized by the coal the coalfield mines a year, named with that figure where there is room (e.g. "Korba · 163 Mt"). A badge may sit a little away from the coalfield's centre when a name is in the way. Zoom in and each badge splits into its mines once they spread more than about 30 px apart (big coalfields split first). Tap a badge for its mines (working, being built, planned), coal mined and its five biggest working mines. GEM spells some coalfields in more than one way; `prepare-coal.mjs` joins them, and a mine without a coalfield joins the nearest coalfield within 25 km.
- **Main buyer on the map:** where GEM names the power plant a mine mainly supplies and the power plants layer has it (39 mines), the card gives the plant's capacity and distance, and a dashed cyan line runs from the mine to the plant while the card is open.
- **Approximate places are faded:** 144 mines have only a rough location in the source; their hexagons are drawn faded and the card says so.
- **It gives way:** coal markers are placed after every other label and marker (only fire circles come later), so they never cover a name, a story dot, a port or another layer's sign. Where mines crowd together (149 in Jharkhand alone), the biggest show first; "+12" by a mine means 12 more close by, and the key says how many are hidden in view. Zoom in to see them all. A terminal whose place is taken by a port marker moves a little to one side, with a short dotted line to its real place (the card says so).
- **Key switches:** "Mines", "Terminals", "Working", "Being built", "Planned", "Open-cast", "Underground", "Coal India group" and "Other owners" hide or show those markers (badges count only the mines still shown). The key also says how old the data is: mines August 2026, terminals December 2024; GEM updates the trackers about once a year.
- Names of big mines (10+ million tonnes a year) and terminals appear from 2.2× zoom, the rest from 4×, only where there is room.
- **Fixed places with the latest yearly figures, not live output.** Only mines and terminals of about 1 million tonnes a year or more are tracked, so small mines are missing. The terminals data is GEM's December 2024 release.
- Data: `web/public/data/coal.json` (about 250 KB, 35 KB compressed): 489 mines (366 working, 123 planned or being built; 345 exact locations) and 39 terminals (32 working, 3 being built, 4 planned), from **Global Energy Monitor**: Global Coal Mine Tracker, August 2026 release, and Global Coal Terminals Tracker, December 2024 release, both **CC BY 4.0**, credited under the map and in every card. Mothballed, shelved, cancelled and closed mines and cancelled, shelved and retired terminal parts are left out (same rule as the pipelines layer). It is fetched only when someone switches the layer on or opens a state page.
- Made by `npm run coal` (`web/scripts/prepare-coal.mjs`) from the two GEM spreadsheets (in the GEM bundle the owner downloaded through GEM's form; not in git). It keeps the India rows in `web/map-source/gem/gcmt-india.csv` and `gctt-india.csv`. Nothing is made up. See `web/map-source/gem/SOURCE.md`.
- **State page panel:** each state page with coal shows first the **official** coal mined there in 2024-25 (Coal Controller's Organisation, Coal Directory of India: share of India's, change on 2023-24, coking coal) and lignite for Tamil Nadu, Gujarat and Rajasthan; then the coal its tracked working mines mine a year (Global Energy Monitor), its mines by stage, its five biggest working mines with bars, its coalfields and its coal import terminals with capacity (`fillCoalStateDash` in `coalLayer.ts`, from the same `coal.json`).
- English only (rule 12).
- The Ministry of Coal and Coal India need permission to reuse their material, so they are not used. Full source check: `docs/coal-sources.md`.

## Elections layer

Switch on **Elections** in the Layers panel (group "Politics and society"). It shows state assembly elections only, from the **Election Commission of India (ECI)**. States are shaded in one neutral pink by status: **cross-hatched with a solid border = polling under way**, **light fill with a solid border = poll announced**, **thin fill = result declared** (shown for 30 days after counting), **pink dots with a dashed border = assembly term ends within 6 months**. Each state has a small tag with a ballot box: the next poll date, the month the term ends, or the year of the last assembly election; a small ring on the tag means a bye-election in the state. Tags give way to names and story dots and stay inside their state. Tap a state or tag for the poll phases (notification, last day for nominations, poll and counting dates, as ECI lists them), the assembly's seats and term, and, for the last general election, the seats each party won and contested, its share of the vote, turnout (also for women and men) and how many women were elected, plus Lok Sabha 2024 seats by party in the state, each with a link to ECI's report. Under the map: notices for polls now, the next terms to end, a table of all assemblies, and the credit.

- **Strictly neutral.** Only ECI's facts. Party names and short forms exactly as ECI writes them (the site is in English). One colour for all parties: ECI publishes no party colours. The card says "seats won", never "won the state" or "formed the government", because ECI does not report who forms the government or who is allied. Bye-elections after the general election are not counted in the seat numbers (the card says so).
- **`pipeline/elections.mjs`** runs every 3 hours (small requests to ECI's own data feed: about 4, plus 1 per state with an assembly election this year or last, the one its website reads): each assembly's term dates and seats, announced general election schedules and bye-elections. If ECI cannot be read, the last file is kept. The status (polling, announced…) is worked out in the browser from ECI's dates, so it changes on the day even between runs.
- **`pipeline/election-results.mjs`** is run by hand after each assembly result: it reads ECI's statistical reports ("Performance of Political Parties" and "List of Political Parties") for the latest general election of each of the 31 assemblies and writes `pipeline/election-results.json`, which the scheduled job merges in. Seats add up to ECI's totals; where ECI's report leaves out seats won unopposed (Arunachal Pradesh 2024: 10), the card says so.
- **State pages:** an "Elections" panel shows the same for the state: term, any announced poll, the last general election as a table (won, contested, vote share, every party that won a seat), turnout, bye-election winners, Lok Sabha 2024, and a "See on the map" button. Union territories without an assembly (Ladakh, Chandigarh, …) show their Lok Sabha result only.
- **Counting day:** the job also reads ECI's results site (results.eci.gov.in). While a general election's votes are counted, and until ECI's statistical report for it is read in, the card and panel show seats won and leading by party "as Returning Officers enter them" (ECI: Form-20 is final), with the time of ECI's last update.
- **Bye-election winners:** the results site keeps only the current round, so the job copies each by-election round's winning party per seat into the file (no candidate names). The list starts in October 2026. Earlier by-elections come from ECI's own per-seat reports (68 seats, 2022 – 2024, read by `pipeline/election-results.mjs`). ECI has published no reports for January 2025 – September 2026, and the card says so. The map card shows the latest 5; the state page lists all.
- Data: `web/public/data/elections.json` (about 60 KB, fetched only when someone switches the layer on). Full source check: `docs/election-sources.md`.

## Power plants layer

Switch on **Power plants** in the Layers panel (group "Energy and industry"). India's power plants of 50 MW or more are cyan markers whose **shape says the fuel** (coal square, gas & oil circle, hydro drop, nuclear hexagon with a core, solar diamond, wind triangle, bioenergy pentagon) and whose **size says the capacity**. Status: **filled = working**, **dashed = being built**, **dotted outline = planned**. Tap or hover a plant for its name, place, capacity working / being built / planned (MW), owner, operator, number of units, first start year or next planned year, technology, fuel, river (hydro), shared country (hydro on a border), how exact the location is, a GEM.wiki link and the credit.

- **Gives way to everything else:** plants are placed after every other marker and name, biggest first, and only where there is room. At all-India view only working or half-built plants of 1,000 MW or more are tried; smaller ones appear from 1.6× (500 MW), 2.4× (200 MW, and planned plants), 3.4× (100 MW) and 4.8× (all). Names appear for big plants from 2.4× and the rest from 4×. With many layers on (Air quality especially), only a few plants fit at all-India view; zoom in for more.
- **Key switches:** each fuel and each status in the key is a button to hide or show them.
- **These are fixed places with listed (nameplate) capacity, not live output.** The card, the key and the Layers panel say so.
- Data: `web/public/data/powerplants.json` (about 640 KB, about 105 KB compressed): 2,093 plants (coal 294, gas & oil 76, hydro 330, nuclear 15, solar 889, wind 481, bioenergy 8; 1,197 working, 492 being built, 404 planned), from seven **Global Energy Monitor** trackers, all **CC BY 4.0**, credited under the map and in every card. Cancelled, shelved, retired and mothballed units are left out (owner's choice). It is fetched only when someone switches the layer on.
- Made by `npm run powerplants` (`web/scripts/prepare-power-plants.mjs`) from the seven tracker files in GEM's data bundle (the owner downloaded it through GEM's form on 28 Dec 2026; not in git). It keeps the India unit rows of the plants shown in `web/map-source/gem/power-india.csv`. Units are grouped into plants by GEM's location ID; nothing is made up. See `web/map-source/gem/SOURCE.md`.
- The solar tracker's TransitionZero rows are CC BY-NC 4.0; all of India's are under 20 MW, so none reach the map today (the owner agreed to credit them if any do). CEA asks for permission before reuse (linked only) and data.gov.in blocked our tools, so neither is used. Full source check: `docs/power-plant-sources.md`.
- **Find a power plant:** a search box in the key. Pick a name from the list (or type part of one and press Find): the map zooms in to the plant and opens its card, switching its fuel and status back on if they were hidden.
- **CO₂ (Climate TRACE, CC BY 4.0):** coal, gas and biomass cards show "CO₂ in 2025 (estimate)": Climate TRACE's monthly estimates for 2025 added up (tonnes CO₂ equivalent). Its plants are matched to GEM's by `prepare-power-plants.mjs`: same fuel, capacity 0.6 to 1.5 times ours, and a similar name within 15 km or a place within 1.5 km. 297 of its 612 Indian plants match 294 of ours, 93% of the 1,404 million tonnes; big complexes that Climate TRACE counts as one plant and GEM splits (Barh, Anpara) get no figure rather than a guessed share. The kept rows are in `web/map-source/climatetrace/power-india-co2.csv`; the 154 MB India package (downloaded with the owner's OK, 29 Dec 2026) is not in git.
- **Data age:** every card says which tracker release its data is from ("Data as of July 2026"), and that it is not updated live.
- **Release check:** `npm run powerplants:check` (`web/scripts/check-power-releases.mjs`) reads each GEM tracker's page and the date of Climate TRACE's India file, and says if anything is newer than what the site uses. `.github/workflows/power-releases.yml` runs it every Monday; if there is newer data the job fails on purpose so GitHub emails the owner. It downloads nothing: a new release still needs the owner's OK.
- **State pages:** a "Power plants" panel shows the state's working capacity by fuel (one bar per fuel), how much of it is non-fossil (hydro, nuclear, solar, wind, bioenergy), its share of India, and the MW being built and planned. It counts every plant the trackers list, small ones too (`states` in `powerplants.json`, from `web/map-source/gem/power-india-states.csv`). Each tracker has a lower size limit and rooftop solar is missing, so the totals are lower than official figures; the panel says so. Where a state's solar total includes TransitionZero rows (CC BY-NC 4.0), the panel credits them too. It also shows the state's power plant CO₂ in 2025 and its share of India (Climate TRACE, every fossil and biomass plant it lists there, captive plants included; `statesCo2` in the JSON), and links to the Central Electricity Authority's monthly installed capacity report for the official totals. CEA's numbers are not copied: its copyright policy asks for permission by email first, and the owner chose a link only (29 Dec 2026).

## Roads and highways layer

Switch on **Roads and highways** in the Layers panel (group "Transport and infrastructure"). India's national highways and expressways are drawn as calm slate-grey lines under every other layer and label: **expressways** are a hollow double line, **main national highways** (one- or two-digit numbers, e.g. NH 44, NH 48) a solid line, and **NH spurs** (three-digit numbers, e.g. NH 148N) a thin dim line that appears only from 2× zoom. Expressways and highways that OpenStreetMap marks as **under construction** are a dashed sand-coloured line ("Being built"). Road number signs ("NH 44") and expressway names appear as you zoom in, only where nothing else is. Tap or hover a road for its number or name, type, start and end towns (where OSM's route has them), mapped length in India, other names used along it, the states it passes through, the date of the map data, a link to the road on openstreetmap.org, and the credit. Roads being built also show OSM's opening date where one is mapped (labelled "as mapped", not official).

- **Key switches:** "Expressways", "Main national highways", "NH spurs" and "Being built" in the key are buttons: tap one to hide or show those roads.
- **Find a road:** type a number ("NH 48", "48", "ne4") or a name ("Yamuna") in the box under the key; the map zooms to the best match, marks it and opens its card. Suggestions list every NH number and expressway name.
- **State pages:** a "Roads and highways" panel shows the state's official national highway length (Ministry of Road Transport and Highways, as on 30 June 2024, from data.gov.in, GODL; with its rank and share of India), the main NHs and expressways on our map, NH spur count and the roads being built. Tap a road to open it on the map. The official length appears once `web/public/data/nh-length.json` exists (`npm run nh-length` from the CSV in `web/map-source/roads/nh-length/`, see its SOURCE.md); without it the panel shows only the map lists.
- **Mapped roads, not live traffic.** No open source for road closures, works or traffic was found (NHAI's copyright policy needs permission; data.gov.in has only tables; see `docs/road-sources.md`). The key, the card and the Layers panel say so.
- **Small files for phones:** `web/public/data/roads.json` (about 135 KB: 40 expressways and 81 main NHs) is fetched when the layer is switched on; `roads-spurs.json` (about 180 KB: 549 NH spurs and 42 short expressway pieces) only when the visitor zooms in. Lines are snapped to a 0.01° grid (about 1 km), which also merges each road's two carriageways, then simplified; so a line can be up to about 1 km off when zoomed in close (the card says so).
- Data: **OpenStreetMap**, © OpenStreetMap contributors, **ODbL 1.0**, credited under the map and in every card. Our road files are a derived database and are offered under the **ODbL** too (each file says so in its `_note`); this public repository is where they can be downloaded.
- Made by `npm run roads` (`web/scripts/prepare-roads.mjs`) from one-off downloads from OpenStreetMap's Overpass server (user's OK, 28 Dec 2026, about 150 MB; roads being built 29 Dec 2026, 2.5 MB; kept out of git). Kept: motorways (expressways) with a name or number, trunk roads with an NH number (from the road's own `ref` or an NH route it belongs to; most OSM routes carry a bare number such as "44" with network IN:NH), and `highway=construction` pieces that will be motorways or trunk roads, with a name or number. All 78 main NH routes in OSM are on the map. Road numbers and names are OSM's own tags; nothing is made up. See `web/map-source/roads/SOURCE.md`.
- **Keeping it fresh:** the data is not updated automatically (OSM's Overpass rules do not allow an app to query it on a schedule). Every few months, with the owner's OK for the download, follow the refresh steps in `web/map-source/roads/SOURCE.md`; the "map data as of" date in the key and cards then moves on by itself.

## Air quality layer

Switch on **Air quality** in the map's Layers panel. Each CPCB monitoring station is a dot in CPCB's official AQI colours: Good (0–50), Satisfactory (51–100), Moderate (101–200), Poor (201–300), Very Poor (301–400), Severe (401–500). Where stations crowd together the worst reading shows first; zoom in to see them all. Tap a dot for the station, AQI, category, main pollutant, each pollutant's sub-index, the reading time, and the credit with links to the data and its licence. Readings older than 3 hours are drawn faded and marked "old". At full-India view each city shows one badge instead: the average AQI of its stations, worked out by India Monitor (the card says so); tap it for the city's worst stations. Districts with stations are lightly coloured by their stations' average (districts without a station stay uncoloured). The station card also shows the trend (better or worse since about 3 hours ago), a small chart of the last 24 hours, and, once a full day is saved, a 24-hour average; all three come from readings our job saved and are labelled as worked out by India Monitor. Severe dots and badges have a white ring so the worst places stand out. Districts with no monitoring station are hatched ("no live reading, not clean air"). A switch in the key, off by default, colours them palely with an **estimate** from the CAMS computer model (via Open-Meteo, every 3 hours), worked out by India Monitor with CPCB's method and labelled "not a measurement". **Air near me** (under the key) asks the browser for your location, finds the nearest station with a fresh reading, zooms the map there and opens its card; the location is used only on your device and is never sent or saved. When fresh readings show Very Poor or Severe stations, the status bar under the top bar says so ("Air: 6 stations Severe"), and each state page has an Air quality panel with its stations, worst first. The home page lists the 5 cities with the worst air now (average of their stations); tap one to open it on the map.

- Data: `web/public/data/air-quality.json`, written by `pipeline/air-quality.mjs` from CPCB's "Real time Air Quality Index from various locations" on data.gov.in, under the Government Open Data License – India. Terms and the credit we show: `docs/air-quality-sources.md`.
- The job needs a free data.gov.in API key, kept only in the GitHub Actions secret `DATA_GOV_IN_KEY` (for a local test: a `.env` file with `DATA_GOV_IN_KEY=...`, which git ignores, passed with `--key-file`). It runs on every scheduled data run.
- A station's AQI is its highest pollutant sub-index (CPCB's method), given only when at least 3 pollutants have values, one of them PM2.5 or PM10. The card says so, and says live readings may have errors.
- CPCB's colours are official, so they never change with the light/dark theme.
- Note: the news layer's amber story dots look a little like CPCB's orange ("Poor"); story dots are bigger and glow.

## Earthquakes layer

Switch on **Earthquakes** in the map's Layers panel (group "Weather and environment"). Circles show quakes from the **last 7 days** by default; buttons in the key switch to 1, 3, 15 or 30 days. Magnitude 3 and up inside India, 4.5 and up in the box around it (0–42° N, 60–100° E: neighbours and seas).

- **Bigger circle = stronger quake.** Colour shows age: bright and pulsing = last hour, half-filled = last 24 hours, faint with a dashed edge = 1 to 7 days ago, outline only = 8 to 30 days ago. The map redraws every minute, so the shading moves on while the page stays open.
- **Tap a circle** for magnitude, the state from our own map (or "Outside India"), the place exactly as USGS words it, time in IST, depth, whether USGS has reviewed it, how many people sent USGS a "Did You Feel It?" report and the shaking level (when USGS has them), and links to the official USGS event page and India's own NCS list.
- "Inside India" is decided by our own India outline (`india-states.topo.json`), never by the USGS place text, which may name another country for areas on India's official map. The card shows both, labelled.
- **State pages:** a state that had quakes in the last 30 days gets an "Earthquakes, last 30 days" panel (magnitude, USGS place, time, felt reports, USGS link, and a button that opens the map on 30 days).
- **Status bar:** a real quake of magnitude 5 or more inside India in the last 24 hours also shows as one line under the top bar ("M5.0 earthquake · Himachal Pradesh · 3 h ago · See on map →"). SAMPLE data never shows there.
- Data: `web/public/data/earthquakes.json`, written by `pipeline/earthquakes.mjs` from the USGS `2.5_month.geojson` feed (public domain; the 7-day feed until 29 Dec 2026). First live run: 28 Dec 2026, 6 quakes kept. India's National Center for Seismology is only linked: its terms disagree with each other and it has no feed (`docs/earthquake-sources.md`; a draft permission email is in `docs/ncs-permission-email.md`, not sent). **Tsunami (INCOIS):** the key shows the newest bulletin of India's tsunami warning centre, word for word, with a link; a bulletin other than plain "no threat for India" information also shows in the status bar.

## Forest and farm fires layer

Switch on **Forest and farm fires** in the map's Layers panel (group "Weather and environment"). It shows places where satellites saw fire heat in the **last 48 hours**.

- **At India zoom:** one orange circle per district. A bigger circle means more detections, and big circles show the number. **From 2.8× zoom:** one dot per detection, yellow = weak (under 5 MW), orange = medium (5–20 MW), red = strong (over 20 MW). Faded dots have low confidence.
- **Tap** a circle for the district's count, strongest fire and latest detection. Tap a dot for the time in IST (and day or night), the satellite, confidence, fire strength (FRP), the position, how many other detections are at the same spot, a link to NASA's FIRMS fire map, and the credit.
- **A note under the map and in every card says what these are:** satellite heat detections, **not confirmed forest fires**. Many are farm burning; some are factories, steel plants or gas flares (Angul, Jajpur, Bharuch and Kutch show many). Clouds hide fires. NASA advises against using them for local decisions.
- Fast on cheap phones: all dots together are 6 SVG paths, and a tap finds the nearest dot by distance.
- **Filters** in the key: last 24 h or 48 h; day and night, day only or night only; show or hide low-confidence spots and likely industrial ones. Counts and circles follow the filters.
- **Likely industrial heat** (grey dots): detections within 1.5 km of a steel, cement or chemical plant or a coal, gas or biomass power plant, or within 3 km of a coal mine or onshore oil and gas field, from the Global Energy Monitor files the site already shows. The card names the site. NASA's own "static thermal anomalies" mask is experimental and has no download (`docs/fire-sources.md`).
- **Home page "Fires seen today"**: the last 24 hours across India with likely industrial heat left out, against the 24 hours before; the five states with most fires (tap for the state page); an all-India 7-day chart; and from 15 September to 15 December the stubble-season chart. Hidden when the data is over 12 hours old.
- **Parks:** a dot's card says "Inside Kanha National Park" when the fire is well inside a park, sanctuary or tiger reserve outline (OpenStreetMap, © OpenStreetMap contributors, ODbL), or "Within 2 km of …". State pages list the parks with fires in the last 48 hours.
- **Refineries and kilns** from OpenStreetMap also count as likely industrial (3 km and 0.7 km).
- **"Big fire" in the status bar:** only when 30 or more strong detections (VIIRS, 20 MW or more, not industrial) sit within about 10 km in 24 hours; it names the place and the end time, and "See on map" zooms to the state. Rule set from busy past days (`docs/fire-sources.md`).
- **History** (`fires-history.json`, data branch): detections per state per day (IST), kept 800 days, added to on every run; `pipeline/fires-backfill.mjs` fills past days once by hand. State pages show the last 7 days; Punjab, Haryana, Delhi and Chandigarh show the **stubble-burning season** (15 Sept to 30 Nov, Punjab and Haryana together) with the busiest day and the same dates a year before.
- **State pages** show a fires panel when satellites saw fire in that state: the 48-hour count, the last 24 hours against the 24 hours before (counted back from the data's own time, so both halves hold the same satellite passes; within about 15 % reads "about the same"), the six busiest districts (count, how many in the last 24 h, strongest fire, last seen), fires inside parks, the 7-day chart, **Forest Survey of India forest fires per season** (Rajya Sabha answers; 2020-21 to 2023-24 for all states, to 2025-26 for the Himalayan and north-eastern states), the note, the credit and a "See on the map" button that zooms the map to the state. Full width below both columns on wide screens, split in two inside. A state with no detections has no panel.
- Data: `web/public/data/fires.json`, written by `pipeline/fires.mjs` from NASA FIRMS (VIIRS on NOAA-20 and NOAA-21, MODIS on Aqua) on every scheduled run. Needs the free `FIRMS_MAP_KEY` secret. Terms and credit: `docs/fire-sources.md`. First live run: 28 Dec 2026, 1,939 detections in 289 districts.

## Business news layer

Switch on **Business news** in the Layers panel (group "Economy"). A small **yellow square with a number** sits at the city the story names (from the news job's `place`), or else at the state's centre; tap it for the stories. A dashed ring means a story from the last 24 hours. Stories not tied to one state are listed under the map as **"Across India"** (5 shown, then "Show all").

- **No new source and no new job:** the layer only reads `web/public/data/stories.json` (made by the news job, `pipeline/news.mjs`) and shows topics `economy` and `business`. BBC News Business was tested on 28 Dec 2026 and had no India stories, so it is not used. Other official business sources (MoSPI, Commerce, DPIIT, Finance, CCI, IRDAI, PFRDA) were checked on 29 Dec 2026 and none can be used (see docs/news-sources.md). Expect few stories.
- **Headlines and summaries exactly as the source wrote them**, with the source's name and link right next to each one, the writer and licence when the source asks for them (PARI), an "Official" or "News outlet" label, the outlet count and the time. Newest first. Nothing is written by us.
- Shown only with real news: with SAMPLE stories the layer shows nothing. With no stories it says so.
- Tiles have a 32 px tap area for phones. The layer's own text is English only (rule 12).
- State shading from RBI's Handbook of Statistics on Indian States was planned (user OK'd the download, 29 Dec 2026), but RBI's document server answered with a bot check, so nothing was downloaded and it is not built. GST state figures need permission by email first, so they are not used.
- Code: `web/src/components/businessLayer.ts`, `web/src/styles/business.css`.

## Fuel and food prices layer

Switch on **Fuel and food prices** in the map's Layers panel (group "Economy"). Each of the four metro cities (Delhi, Mumbai, Chennai, Kolkata) gets an orange **price tag** with today's petrol (P) and diesel (D) price in ₹ a litre.

- 11 more big cities (Bengaluru, Hyderabad, Ahmedabad, Pune, Nagpur, Jaipur, Indore, Bhopal, Guwahati, Dehradun, Jammu) get a **hollow ₹ tag**: vegetable prices only, as PPAC's daily fuel table covers the four metros.
- A tag turns **red** when one of its vegetables is up 30% or more (and at least ₹3 a kg) in about a week.
- Tags go only where nothing else is (after capital names, before smaller names). Where there is no room, a **small ₹ tag** shows instead; with many layers on, a tag may wait until you zoom in.
- **Tap a tag** for petrol and diesel (with the day the price last changed), and onion, tomato and potato at the city's main **wholesale mandi** in ₹ a kg (modal price, min–max range, mandi name and date), the change against about a week before (▲/▼ %), a small chart of up to 30 days, and the **all-India typical price** (the middle of all reporting mandis' modal prices). Metro cards also chart petrol and diesel since the history began (it grows each run; PPAC's PDF holds about four months). A market that did not report on the newest day says so (mandis close on some days). The card says when and how the vegetable prices were read. When recent business or economy stories name onion, tomato, potato, petrol or diesel, the card ends with an **In the news** block (up to 3, from the Business news layer's stories, with their source links). Chennai's wholesale market is not in the data, so Chennai shows farmers' markets (Uzhavar Sandhai) inside the city, labelled as such.
- Petrol and diesel are the prices at **Indian Oil (IOCL) outlets**, from PPAC's daily metro table. Vegetables are **wholesale mandi prices, not shop prices**, from Agmarknet on data.gov.in (given per quintal, shown per kg). Both cards and the key say so, with the credits.
- Data: `web/public/data/prices.json`, written by `pipeline/prices.mjs` (PPAC's PDF is read by our own `pipeline/pdf-text.mjs`). The job skips its run when both sources were read less than 6 hours ago, downloads PPAC's PDF only when it changes, and reads the vegetables from the farming job's shared raw rows (`pipeline/.cache/mandi-records.json`); only when those are missing or over 7 hours old does it make its own 4–7 small filtered data.gov.in requests (needs the `DATA_GOV_IN_KEY` secret). Terms and credit: `docs/price-sources.md`. DoCA's retail prices are not used (they need emailed permission). First live run: 28 Dec 2026.

## Methane plumes layer

Switch on **Methane plumes** in the map's Layers panel (group "Weather and environment"). It shows the places in India where satellites saw a **big methane plume**, as found by UNEP's Methane Alert and Response System (MARS).

- **Sign:** a soft pink wisp that leans **the way the wind blew** at the latest plume, with a small core whose shape tells the sector: **circle = waste and landfills, diamond = oil and gas, square = coal mining, triangle = steel**. A bigger wisp means a bigger plume was seen there (under 1,500 / 1,500–5,000 / over 5,000 kg/h). **Pale** = no plume in the last year, or IMEO says it has possibly stopped. Sector switches in the key hide or show each sector. Signs give way to names and every other marker, so more appear as you zoom in.
- **Tap or hover** a sign for the source type (landfill, flare, well head…), district and state (offshore platforms: km from the nearest district), the latest plume's date, estimated rate (± uncertainty) and satellite, how many plumes were seen there and since when, the biggest one, how often IMEO sees it, its status, whether UNEP reported it to the government or company and got a reply, the 8 newest plumes, and the credit.
- **A note in every card:** a rate is an estimate from one moment, not the usual amount; the cause is not confirmed.
- Signs come from the sharp satellites (NASA EMIT, DLR EnMAP, ASI PRISMA, Landsat, Sentinel-2), which IMEO ties to a source. When a sign has to move off a city dot or name, a thin line and a small dot mark its true spot.
- **Card extras:** "near X" when a named steel plant, coal mine or oil and gas field from our GEM-based layers is close (2 km; fields 5 km from their centre), a **CO₂-equivalent** range (GWP 27–30 over 100 years, US EPA citing IPCC AR6), and a **timeline** with one dot per plume over the years.
- **Key extras:** "Showing N of 66 places at this zoom", a **Biggest sources** list (tap one to fly there and open its card), a warning if IMEO's file is more than 60 days old, and a **Rough areas (Sentinel-5P)** switch: 530 coarse plumes drawn as faint dashed rings about 7 km across (positions only rough; "contains modified Copernicus Sentinel data").
- **State pages:** a "Methane plumes seen by satellites" panel lists the state's sources, biggest first, and counts its rough-area plumes; hidden when the state has none.
- Data: `web/public/data/methane.json` (about 77 KB, fetched only when the layer is switched on or a state page opens): 66 sources (30 waste, 32 oil and gas, 3 steel, 1 coal) with 409 plumes from 2022 to 2026, plus 530 coarse plumes (file of 28 Dec 2026). Written by `pipeline/methane.mjs` from IMEO's public "Sources and plumes (CSV)" file, every 3 hours, downloading only when the file has changed. Licence **CC BY-NC-SA 4.0** (no commercial use), so `methane.json` is under the same licence. Credit: UNEP IMEO, Eye on Methane, with a link. Sources checked: `docs/methane-sources.md` (Global Energy Monitor's methane tracker and Carbon Mapper were also checked).
## Farming and crops layer

Switch on **Farming and crops** in the map's Layers panel (group "Economy"). Each state with recent mandi prices gets a lime **leaf** marker; tap it for the state's crops. Each crop shows the state price (₹ per quintal and ₹ per kg), how far it is from the government's **MSP** ("12% above MSP"), the change in a week, the range, how many mandis reported and the newest date; "few mandis" marks prices from only one or two mandis. Tap a crop for grades priced far apart (e.g. basmati and common paddy, each with its own MSP), the last 30 days as a small line, the MSP and the government release it comes from, the usual season, and mandis near the state price. **Pick a crop in the key** and each state shows that crop's price as a badge, states are **shaded against the all-India middle price** (blue lower, orange higher), and the key shows the all-India price against MSP; zoomed in, **districts** are shaded by their own price (tap one for its price). Markers only go where there is room after place names and other layers' markers. Prices whose newest date is more than 3 days old are marked old.

- Data: `web/public/data/farming.json`, written by `pipeline/farming.mjs` from Agmarknet's "Current Daily Price of Various Commodities from Various Markets (Mandi)" on data.gov.in, under the Government Open Data License – India. Terms and the credit we show: `docs/farming-sources.md`.
- The state price is the **median of the state's mandis' modal prices** (last 7 days, each mandi once), worked out by India Monitor. Grades are split out when the grades sold in at least a tenth of the state's mandis differ by 40% or more. Prices more than 3 times above or below the crop's all-India middle are left out as typing slips. These are wholesale prices, **not shop prices**; the key and card say so.
- **MSP** figures are typed in by hand from the Press Information Bureau's releases into `pipeline/farming-msp.json` (kharif and rabi marketing seasons, with dates and links). Add each new season when it is announced (kharif around May–June, rabi around September–October).
- **History**: the file keeps each state's daily middle price per crop for 60 days (`history`), carried from run to run on the data branch with the file itself. The week change and the 30-day line come from it, so they appear once the job has run for a week.
- Gentle on data.gov.in: at most one read every 6 hours, one small filtered request per commodity. Needs the `DATA_GOV_IN_KEY` secret (local test: `node pipeline/farming.mjs --key-file .env --force`). If data.gov.in renames the fields the job needs, it stops without writing and the last file stays.
- **Test**: `node pipeline/farming-test.mjs` runs the job offline on 28 real records (`pipeline/fixtures/mandi-sample.json`) and checks MSP, grades, typing slips, history and districts. Run it before pushing a change to the job.
- **Shared with the prices layer**: the same read also covers onion, potato and tomato, and the raw records are saved to `pipeline/.cache/mandi-records.json`. The "Fuel and food prices" job reads that file first and only makes its own small mandi requests when the file is older than 7 hours or those vegetables failed. So this job's step runs before the prices step.
- **State pages** have a "Farming and crops: mandi prices" panel with the same crop rows as the card. A state with no recent prices says so.
- **Home page**: the market panel starts with "Crop prices today": the all-India middle price of wheat, paddy, gram, mustard and tur, each with its date and MSP mark, credited to Agmarknet and PIB. It is real data (the rest of the market panel is still a sample) and stays hidden while `farming.json` is missing, a sample, or from before these improvements.
- Sowing progress is not shown yet: no reuse terms found for the Agriculture Ministry's sowing figures.

## Health layer

Switch on **Health** in the map's Layers panel (group "Politics and society"). It shows disease outbreaks that states reported to India's **Integrated Disease Surveillance Programme (IDSP)**, from IDSP's weekly outbreak reports (the newest 8 weeks; the map starts on the last 4).

- **One green cross per district** (a plus shape, so it is not mistaken for the green story-count circles). Filled = "Under Surveillance", outlined = "Under Control" (IDSP's own status words), faded = an earlier week. A small number means more than one outbreak in that district. Crosses never cover story dots, ports or other crosses: they wait for more zoom, and the source line says how many.
- **Tap** a cross for the disease, district, cases, deaths, the date the outbreak began and the date it was reported, the status, the IDSP week, IDSP's Unique ID, IDSP's own comment and action taken (opens on tap, unchanged), a link to that week's report (PDF) and the credit. Values are exactly as the report gives them; nothing is worked out by us.
- **Filters under the key:** a disease (the commonest ones in the chosen weeks, named as IDSP writes them) and the weeks shown (newest week, last 4, all 8).
- **State pages** have a "Disease outbreaks (IDSP)" panel listing that state's outbreaks, newest first, each with its report link.
- **Newer districts** (Pakyong, Soreng, Noklak, Eastern West Khasi Hills, Sri Sathya Sai, Eluru) are shown in the district they were formed from, and the card says so.
- **No medical advice:** every card says the facts are as reported by IDSP and India Monitor adds no medical advice. Disease names and IDSP's comments stay in IDSP's own words.
- **Not live:** IDSP publishes each report some weeks after the week it covers (on 28 Dec 2026 the newest was week 41: 5–11 Oct 2026, 41 outbreaks).
- Data: `web/public/data/health.json`, written by `pipeline/health.mjs` once a week on the owner's computer (`pipeline/health-local.mjs`, because IDSP refuses servers outside India; the workflow takes it from the `health-data` branch) (each PDF read once, with our own reader `pipeline/idsp-pdf.mjs`). Terms and credit: `docs/health-sources.md`. Health campaigns (MoHFW, PIB) are not shown: both sites block automated readers.

## Floods and cyclones layer

Switch on **Floods and cyclones** in the map's Layers panel (group "Weather and environment"). It shows what is happening **right now** in and around India; most of the year the key says "No active cyclone, flood, avalanche, landslide or coast alert near India right now".

- **Cyclones (GDACS):** the spinning two-armed sign marks where the storm is now. The white line is its path so far (thicker when stronger), the dashed line its forecast path, the dashed outline the forecast cone (it may go anywhere inside), and the blue areas where winds of 60, 90 and 120 km/h or more are expected. The sign keeps its room like a story dot, so names move beside it.
- **Flood events (GDACS):** a wave sign at the middle of the area (not the flooded land). GDACS adds these by hand from agency and news reports. Where a sign would cover a name or another marker, it becomes a small dot.
- **Official flood alerts (SACHET):** districts under an active flood alert (river floods from CWC, state disaster agencies) get diagonal blue stripes.
- **Official avalanche and landslide alerts (SACHET):** avalanche districts get icy white stripes the other way and a snow-capped mountain sign; landslide districts get earth-brown dots and a slope-with-rocks sign. Signs give way to names (a small dot instead). Avalanche alerts come mostly from DGRE via the J&K, Ladakh, Himachal and Uttarakhand disaster agencies (12 active on 28 Dec 2026). Tap for the alert exactly as issued, its issuer, end time and official link. The weather layer leaves flood alerts out on purpose, so nothing is shown twice. Cyclone warnings themselves stay in the Weather layer.
- **Coast alerts (INCOIS, via SACHET):** districts under a high wave or swell surge alert get teal waves and a breaking-wave sign. Alerts that name no district are listed in the key with their official link. Storm surge and tsunami stay in the Weather and Earthquakes layers.
- **Severity:** a district's outline gets thicker when the issuer called the alert Severe or Extreme (the issuer's word; no colour is made up).
- **Forecast times:** small IST times ("Wed 10:18") beside the cyclone's forecast points, where nothing else is.
- **Season so far:** a line in the key counts the cyclones and flood events since GDACS records start in our history (28 Sep 2026) and the alerts since 25 Dec 2026 (`floods-history.json`, counts made by India Monitor).
- **Alerts near me:** finds your district on your device (your location is never sent or saved), says which alerts are active there and how far any cyclone is, zooms the map there and opens the card.
- **Top strip and state pages:** a live cyclone gets a line in the status bar ("Cyclone X · Very Severe Cyclonic Storm (about) · heading for …"), otherwise the count of active alerts; each state page has a Floods and cyclones panel with what is active there and the season's counts.
- **Tap** a cyclone sign, its path or a track point for GDACS's level (Green/Orange/Red, its own scale, not an IMD colour), strongest wind, position and time, forecast times, the states its cone or winds reach, its wind read on IMD's scale ("about", because IMD measures wind differently), GDACS's own summary as given, and the report link. Every GDACS card says it is an automatic estimate, not an official warning: follow IMD and the state's warnings.
- Data: `web/public/data/floods.json`, written by `pipeline/floods.mjs` on every run (GDACS 7-day cyclone and flood lists, each active cyclone's track from the GDACS geometry service; SACHET flood alerts from the same list and file cache as the weather job). GDACS = CC BY 4.0, credit GDACS. CWC, IMD/RSMC, ReliefWeb, JTWC and NASA EONET are not used (terms not met or not readable): `docs/flood-sources.md`.

## Rules we follow (from the draft)

- Every story links to its source and shows when it was updated.
- Never copy articles or photos; write our own short summary.
- Disaster alerts are shown exactly as issued, and removed when they expire.
- Market section explains news only: no prices, no buy or sell tips.
- India Monitor uses its own code. World Monitor (AGPL) is only a source of ideas.
