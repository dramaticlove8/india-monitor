# Roadmap

Follows the build plan in the project draft. Tick items as they are done.

## Week 3: sample page ← we are here

- [x] Project folder and docs
- [x] Home screen with example data marked "not live"
  - [x] Top bar: logo, search, Hindi / English switch
  - [x] Red alert strip (only when an alert is active)
  - [x] India map: states shaded by number of stories, tap opens state page
  - [x] Interactive dark map (World Monitor style): zoom and pan, story dots with a story card, pulsing outlines on states under a warning, layer switches. The simple tile map is kept as a fallback if the map file fails to load.
  - [x] Neighbouring countries drawn under India (India's official outline always on top), with country names; their capitals and big cities appear when zoomed in.
  - [x] Layers button and panel (World Monitor style), grouped list of layers. Weather, air quality, floods, earthquakes, elections, government, health, business, prices, farming, roads, rail and power are listed as "Soon". To add one, see `web/src/components/mapLayers.ts`.
  - [x] Main areas inside districts from 4× zoom (GeoNames, CC BY 4.0, `npm run areas`)
  - [x] Base map always on (not in Layers): sea, bay and ocean names, island group names, Lakshadweep island dots
  - [x] Map details: clear state borders and national outline; capitals and big cities at normal size; district borders, district names and towns when zoomed in (2×+); famous and historic places at 4×+. Labels never overlap.
  - [x] Top 10 today: one card per story
  - [x] Market today: three lines plus upcoming events
  - [x] Footer: sources, corrections, privacy, contact
- [x] State pages
- [x] News card: headline, two-line summary, state, topic, source, time, WhatsApp share
- [ ] Cleaner look, World Monitor style (ideas only, own code)
  - [x] Step 1: colours. Charcoal "control room" theme (palette B): charcoal page, green accent, amber story dots; map recoloured to match; official warning colours unchanged
  - [x] Step 2: layout. Map full width on top (tall on desktop), slim panels below with small capital headings (Top 10 as rows split by lines, Market at the side), live status bar under the top bar (official warning count with "See on map", weather update time, Test version note), tagline beside the logo on wide screens, one-line alert row that opens on tap
  - [x] Step 2b (29 Dec 2026): wide screens put the map fixed on the left at full height and the news and panels on the right (World Monitor style); phones unchanged
  - [x] Step 2c (29 Dec 2026): crowded map fixes: one area-colour layer at a time, icons of different layers never stack (they show as you zoom in), smaller station signs at the all-India view, a crowded-map hint above 6 layers
  - [x] Step 2d (29 Dec 2026): clean desk view: right column scrolls on its own, Layers button in the map's title row, tight news rows (ideas from World Monitor, our own CSS)
  - [x] Warnings panel: every active official weather warning as a row (colour, hazard as issued, districts, until when; tap for full text, issuer, official link; first 6 then "Show all"; drops out when it expires). Right of the news on desktop, straight after the map on phones. Market panel has its own SAMPLE badge.
  - [x] Step 3: compact news rows. Headline, summary cut to two lines (tap to read all), one meta line (state, topic, language, source, "3 h ago" with the full time on hover, outlets) and a small round WhatsApp button
  - [x] Light/dark switch: sun/moon button in the top bar; charcoal stays the default, light is remembered on the device and applied before the page draws; the map stays dark in both
  - [x] Info pages rewritten to match the real site: Sources (every real source with credit and terms link), Corrections (stories are word for word, so the source corrects them), Privacy (language + light/dark saved on device, no tracking, Cloudflare host), Contact (GitHub issues until an email exists)
  - [x] State pages: capital weather, a small districts map (warned districts coloured, capital dot, link to the full map) and the state's own official warnings, above the news
  - [x] Test version note now says only the market section is sample; phone status bar slimmed to about two lines (weather time hidden on phones, it is under the map)
  - [ ] Later: bottom tab bar on phones, Hindi spacing check
- [ ] Show the page to 10 people and write down what they say

## Weeks 4–5: real data

- [x] Real news, live (27 Dec 2026): `pipeline/news.mjs` reads BBC News (India), BBC News Hindi and RBI press releases every 30 minutes; headlines and summaries exactly as the source wrote them, credited with a link; each story in its own language with an "In Hindi"/"In English" label. Every source checked: `docs/news-sources.md`
- [x] PARI added (29 Dec 2026): rural stories from every state under CC BY-NC-ND 4.0, with state and district (map dot at the district), writers and licence on the card, and PARI's own Hindi version shown in Hindi mode (one story, not two)
- [x] Map dots at the city or district a story names, not only the state centre (29 Dec 2026)
- [x] RBI speeches (Governor, Deputy Governors, policy press conference) added to the news (29 Dec 2026)
- [x] Fact checks (29 Dec 2026): Factly (CC BY 4.0), Alt News + Hindi (CC BY 3.0), BOOM + Hindi (CC BY-ND); topic "Fact check", no state or map dot, at most 12
- [ ] PIB: terms allow reuse but its website blocks automated reading (parked by the owner; still blocked 29 Dec 2026)
- [ ] More sources: most private outlets allow personal use only. State offices that need a permission email first: MP (has Hindi + English feeds), Rajasthan, UP, Uttarakhand, Gujarat, Odisha, Assam, Karnataka, J&K, NDMA, MEA
- [ ] Remove duplicates and group reports of the same event (needs more than one source per event). BBC News and BBC Hindi write their own different stories, so they cannot be matched without translating (not allowed); PARI's two versions are already shown as one
- [x] Tag each story with a state (place names) and a topic (word lists)
- [ ] Hindi and English for every story: not allowed for BBC (must show the feed unchanged); possible later for sources that allow it
- [ ] Human check for sensitive stories
- [ ] Remove alerts when their official time ends

## Later map layers (from the draft)

- [ ] Fill in the "Soon" layers one by one, each with its own data file
- [x] Weather layer: done for now (29 Dec 2026). Open items below are for later.
  - [x] Step 1: city badges (sky icon + temperature) at capitals, big cities when zoomed in; tap for details with source and time; cold/warm/hot badge edge. SAMPLE data in `weather.json`.
  - [ ] Real city data from a credited source (IMD city API after IP whitelisting, or MET Norway), written by the scheduled job
  - [x] Step 2: official district warnings on the map (yellow/orange/red shading, tap for exact text, issuer, validity, official link; expired ones never shown). SAMPLE warnings in `weather.json`.
  - [x] Checked the real SACHET feed and 3 CAP alert files; official LGD district list matched to our map (738 of 790, `npm run lgd`)
  - [x] Warnings job `pipeline/weather-warnings.mjs`: reads SACHET, fetches each CAP file (cached), keeps weather ones, drops old/cancelled/expired, turns LGD codes into our districts, writes `weather.json`. Tested offline on 3 real alerts.
  - [x] Card shows severity word as issued, area, details, safety advice, issuer ("IMD Chandigarh, via Haryana SDMA"); real warnings without a colour are shaded lavender
  - [x] Map keys show only while their own layer is on
  - [x] First live run (27 Dec 2026, 8:49 pm IST): 14 real weather warnings in `weather.json`. The filter now needs a weather word (SACHET files stampede alerts under "Met"), and same-warning copies from IMD and a state agency are merged.
  - [x] Weather for every district (badges from 2.8× zoom, tap a district for temp, wind, rain chance, humidity): SAMPLE numbers
  - [x] Weather job for MET Norway built (`pipeline/weather-forecast.mjs`): cities + 726 districts, cached, credited
  - [x] Public GitHub repo created (github.com/dramaticlove8/india-monitor, AGPL-3.0) and first live MET Norway run (27 Dec 2026, 9:43 pm IST): city and district weather is real, SAMPLE removed
  - [x] 3-day outlook in every city and district card (today, tomorrow, day after: high/low, total rain, sky) and a rain map switch (districts coloured by rain expected in the next 24 hours, in IMD's rainfall categories); both worked out by us from the same MET Norway forecast, no new source
  - [x] "Feels like" (NWS heat index / wind chill), 24-hour chart in cards, temperature map (highs / lows) and wind arrows; same MET Norway forecast, no new source
  - [x] Sunrise / sunset (NOAA formulas), peak UV index (MET Norway complete forecast) and airport visibility (METAR, NOAA Aviation Weather Center)
  - [ ] Blocked: IMD district rainfall vs normal, monsoon line and lightning nowcasts need IMD API approval (registration + IP whitelisting; GitHub runners have no fixed IP); satellite cloud pictures need MOSDAC (SAC/ISRO) to confirm reuse
  - [x] Free schedule on GitHub Actions: warnings every 30 min, weather every 3 h, data kept on the `data` branch
  - [x] Live test site, public by the owner's choice: https://india-monitor.pages.dev (redeployed after every scheduled run). Safety for the test phase: SAMPLE alerts never shown, a "Test version" strip, and search engines asked not to list it (noindex meta + `_headers`)
  - [ ] Before launch or sharing: check map boundaries against Survey of India, more news sources, then remove noindex
  - [ ] Confirm from an official IMD/NDMA source how CAP severity words match IMD colours (until then show the word as issued)
  - [ ] Parent districts for the 52 districts created after 2011 (from an official source), or a newer district map
  - [ ] Later: Hindi names in district weather cards (from the LGD list), rain that already fell in the last 24 hours (NASA IMERG, free), forecast slider. (Fog done via airports; cyclone tracks are in the floods layer.)
- [ ] Ports layer
  - [x] Sources checked (`docs/ports-sources.md`): Ministry of Ports (official major port names, free reuse with credit), OpenStreetMap (positions, ODbL). NGA World Port Index site was down, not used.
  - [x] `ports.json`: 12 major ports, 25 other seaports, 21 harbours, from two saved OSM downloads (`npm run ports`)
  - [x] Map layer: anchor markers (bigger for major ports), names as you zoom in without overlaps, tap card, key and source line, English and Hindi
  - [x] What is happening at a port: official alerts for its area (SACHET weather warnings + new `pipeline/port-alerts.mjs` for sea and coast alerts), sea forecast (`pipeline/port-sea.mjs`, Open-Meteo Marine), news on the site that names the port; amber "!" on ports with an alert
  - [ ] Not possible for now: IMD port warning signals and INCOIS bulletins read directly (no readable terms, blocked or broken site); they come only through SACHET
  - [x] More: 48-hour wave and tide charts (Open-Meteo), yearly cargo per major port (Ministry's Basic Port Statistics 2024-25), official Hindi names for the major ports (PIB), 186 lighthouses and 13 more fishing harbours (OpenStreetMap), recent ship visits (`pipeline/port-visits.mjs`, Global Fishing Watch)
  - [x] Ship visits on the site: a full hidden run (28 Dec, 9 pm IST) read all 9,756 records (visits up to 24 Dec) and matched visits to 36 ports; checked, then `--test` was removed. The card says the data is a few days behind and that counts include tugs, ferries and other small boats
  - [x] Round 3 (29 Dec 2026): ships arriving each day (7-day bar chart in the card, `perDay` in `port-visits.json`), card sections fold on phones, show/hide switches for each port group in the map key (remembered in the browser), "Busiest ports this week" panel on the home page, containers (TEU) per major port and cargo at 7 non-major ports (both from the Ministry's Basic Port Statistics already used)
  - [ ] Later: Hindi names for more ports (official source), the 2 major ports not yet operational, NGA World Port Index when its site can be read, an official lighthouse list when dgll.nic.in can be read (still down 29 Dec 2026), an official fishing harbour list if the Department of Fisheries gives permission by email
- [ ] Internet layer
  - [x] Sources checked (`docs/outage-sources.md`): SFLC.in tracker (CC BY-NC-SA 4.0) and Cloudflare Radar (CC BY-NC 4.0) usable with credit; IODA needs permission
  - [x] Job `pipeline/outages.mjs` (SFLC.in list + "Active" list + recent entry pages, cached; Cloudflare Radar API with a read-only token) → `outages.json`, every scheduled run
  - [x] Map layer: states shaded (ongoing / ended in the last 7 days) with an icon, tap card with the source's own words and link, national/network notice under the map, legend and source line, English and Hindi
  - [ ] Cloudflare Radar token added as a GitHub secret by the owner (until then only SFLC.in is read)
  - [ ] Later: ask IODA (Georgia Tech) for permission to show its state-level signals
- [ ] Government updates layer
  - [x] Sources checked (`docs/government-sources.md`): PIB allows reuse but blocks automated readers; Gazette, MyGov not usable; Tripura and Meghalaya allow reuse without asking; most states need emailed permission
  - [x] Job `pipeline/government.mjs` (Tripura + Meghalaya press release lists, page 1, every 3 hours) → `government.json`
  - [x] Map layer: purple notice icon with count per state (hollow when nothing in 7 days), tap card with exact headlines and links by date, key and source line, English and Hindi
  - [ ] Later: more states if the owner emails for permission (Madhya Pradesh has Hindi and English RSS; Punjab has a clean list); PIB only if PIB allows automated reading
- [ ] Power cuts layer
  - [x] Sources checked (`docs/power-cut-sources.md`): Grid-India needs written consent (even for links); CEA monthly data on data.gov.in (GODL) ends Jan 2024; Vidyut PRAVAH (Ministry of Power) chosen with the owner's OK (28 Dec 2026)
  - [x] Job `pipeline/power.mjs` → `power.json`, once a day (skips when fresh, 4 s between pages), workflow step with continue-on-error
  - [x] Map layer: yellow dot screens by peak shortage %, badges in free room, tap card, key with All India figures and biggest shortages, credit, English and Hindi
  - [ ] First live run checked on the site
  - [ ] Later: ask Grid-India for written consent to use its daily PSP report (more detail, its own figures)
- [ ] Oil & gas fields layer (was "Oil & gas")
  - [x] Sources checked (`docs/oil-gas-sources.md`): OpenStreetMap too thin for platforms; ONGC does not allow reuse; GEM's tracker (CC BY 4.0) chosen for named fields
  - [x] `npm run oilgas` makes `oil-gas.json` from GEM's March 2026 release: 27 fields (17 offshore, 10 onshore)
  - [x] Map layer: offshore/onshore signs, bigger sign for groups of fields, names on zoom without overlaps, tap card with operator, status, accuracy and credit, key and source line, "fixed locations, not live" note, English and Hindi
  - [x] Production and reserves in the cards (GEM's own figures, with the year where GEM gives one): 19 sites with production, 18 with reserves
  - [ ] Later: refresh when GEM publishes a new release; field outlines if GEM adds them for India
- [x] Layers panel: new group "Energy and industry" after Economy (28 Dec 2026): Oil & gas fields and Oil & gas pipelines moved there; Power plants, Coal mines & terminals and Heavy industry added as "Soon" (GEM trackers, CC BY 4.0; one session per layer later). Economy keeps Business, Prices, Farming. "Methane plumes" added as "Soon" under Weather and environment (GEM, CC BY-NC; not decided)
- [x] Oil & gas pipelines layer (was "Gas pipelines & LNG"; own layer, owner's decisions 28 Dec 2026)
  - [x] Sources checked (`docs/gas-pipeline-sources.md`): GEM's Global Gas Infrastructure Tracker (CC BY 4.0) chosen; PNGRB and PPAC need permission
  - [x] `npm run gasroutes` makes `gas-routes.json` from GEM's October 2026 release: 57 pipelines and 16 LNG terminals (working, being built, planned)
  - [x] Map layer: violet lines under everything (solid/dashed/dotted by status), LNG terminal signs with names on zoom, tap cards with owner, length, capacity, route accuracy and credit, key and source line, "not live gas flow" note, English and Hindi
  - [x] Key switches to hide or show each status; pipeline names along the lines on zoom
  - [x] State page panel: the state's LNG terminals and pipelines (starts / ends / passes through, from the mapped route)
  - [x] Live check on india-monitor.pages.dev (28 Dec 2026)
  - [x] Oil and LPG pipelines from GEM's Global Oil Infrastructure Tracker (June 2026, CC BY 4.0): 11 crude oil and 11 LPG lines in the same layer, renamed "Oil & gas pipelines"; colours gas violet, oil orange, LPG yellow; fuel switches in the key
  - [ ] Later: refresh when GEM publishes a new release
- [x] Heavy industry layer (owner's choices 28 Dec 2026: steel, cement and chemicals; working, being built and planned)
  - [x] Sources checked (`docs/industry-sources.md`): GEM's steel, cement and chemicals trackers, CC BY 4.0 (from the GEM bundle already downloaded; no new download)
  - [x] `npm run industry` makes `industry.json`: 566 plants (steel 107, cement 330, chemicals 129)
  - [x] Map layer: factory signs per sector (tan steel, stone-blue cement, olive chemicals), ring style by status, size by capacity, plants give way to names and all other markers, names on zoom, tap card with owner, capacity, status, accuracy and credit, key with sector and status switches, English and Hindi
  - [ ] Later: state page panel; iron ore mines (GEM, CC BY 4.0) in a mining layer if wanted; refresh when GEM publishes new releases
- [ ] Power plants layer (own session; owner's decisions 28 Dec 2026)
  - [x] Sources checked (`docs/power-plant-sources.md`): seven GEM trackers (CC BY 4.0) from the bundle already downloaded; solar's TransitionZero rows are CC BY-NC (kept by owner's choice, but all under 20 MW so none shown); CEA terms unreadable, data.gov.in blocked
  - [x] `npm run powerplants` makes `powerplants.json`: 2,093 plants of 50 MW or more (working, being built, planned)
  - [x] Map layer: cyan markers, shape per fuel, size by capacity, filled/dashed/dotted by status; gives way to all names and markers; only 1,000 MW+ at all-India view; names on zoom; tap card with capacity, owner, status, accuracy, credit; key with fuel and status switches; English and Hindi
  - [x] Live check on india-monitor.pages.dev (28 Dec 2026: desktop with all layers, phone 375 px, Hindi)
  - [x] State page panel "Power plants" (29 Dec 2026): working capacity by fuel (one bar per fuel), share that is non-fossil, share of India, MW being built and planned; every plant the trackers list, of any size; English and Hindi
  - [ ] Later: refresh when GEM publishes new releases
- [x] Coal mines & terminals layer (28 Dec 2026)
  - [x] Sources checked (`docs/coal-sources.md`): GEM's Global Coal Mine Tracker and Global Coal Terminals Tracker (CC BY 4.0) chosen; Ministry of Coal and Coal India need permission; data.gov.in blocked our tools
  - [x] `npm run coal` makes `coal.json`: 489 mines and 39 terminals (working, being built, planned)
  - [x] Map layer: stone hexagons sized by output, terminal squares, "+N" for hidden mines nearby, gives way to every other label and marker, tap cards with owner, output, capacity, accuracy and credit, key switches, English and Hindi
  - [ ] Later: state page panel (the state's mines and output); refresh when GEM publishes new releases
- [x] Railways and flights layer (28 Dec 2026): sources checked (`docs/rail-flight-sources.md`; no source allows live trains or flights), main/branch lines and freight corridors + big stations from OpenStreetMap (ODbL), airports with scheduled flights from OurAirports (public domain); track-style lines, station squares, plane signs, tap cards, key switches, credit; English and Hindi
  - [ ] Later: live train running or flights only if a source allows it in writing; airport passenger numbers if data.gov.in / AAI can be read normally
- [x] Roads and highways layer (28 Dec 2026)
  - [x] Sources checked (`docs/road-sources.md`): OpenStreetMap (ODbL, credit + share-alike) chosen; Natural Earth has no Indian NH numbers; NHAI needs permission; data.gov.in has only tables; no open source for closures or works found
  - [x] `npm run roads` makes `roads.json` (expressways + main NHs, ~135 KB) and `roads-spurs.json` (NH spurs, ~180 KB, loaded on zoom) from a one-off OSM download, snapped to ~1 km and simplified
  - [x] Map layer: slate lines under everything (expressways hollow double line, main NHs solid, spurs thin from 2×), number signs on zoom, key switches, tap card (number, name, length, states, credit), English and Hindi
  - [ ] Later: road closures or works, if an open official source appears; a state page panel (NH length by state from data.gov.in, GODL)
- [x] Fuel and food prices layer (PPAC; Agmarknet on data.gov.in, GODL; terms in `docs/price-sources.md`)
  - [x] Sources checked: PPAC metro table (free reproduction with credit; prices at IOCL outlets), Agmarknet daily mandi prices (GODL); DoCA Price Monitoring Cell not used (needs emailed permission)
  - [x] Job `pipeline/prices.mjs` with our own PDF reader `pipeline/pdf-text.mjs`: 4-metro petrol/diesel + onion, tomato, potato at the main mandis; skips when read under 6 h ago; first live run 28 Dec 2026
  - [x] Map: orange price tags (P / D in ₹ a litre) at the 4 metros, small ₹ tag where crowded, tap card with vegetables in ₹ a kg, key, credits, English and Hindi
  - [x] Chennai: Koyambedu is not in the Agmarknet data; Chennai uses farmers' markets (Uzhavar Sandhai) inside the city (Ambattur, then Pallavaram, Nanganallur, Medavakkam, Jameenrayapettai), clearly labelled (owner's choice, 28 Dec 2026)
  - [x] Vegetables read from the farming job's shared raw rows (`pipeline/.cache/mandi-records.json`), own requests only as a fallback, so data.gov.in is not asked twice (owner's choice, 28 Dec 2026)
  - [ ] Later: more cities; DoCA retail prices only with emailed permission
- [x] Elections layer (28 Dec 2026)
  - [x] Sources checked (`docs/election-sources.md`): ECI (facts with credit and link; no reuse policy beyond its app terms), PIB (free with credit, for checking dates only); data.gov.in has no assembly results; TCPD/Lok Dhaba unreachable, not used
  - [x] `pipeline/elections.mjs` (every 3 hours): assembly terms, announced poll schedules and bye-elections from ECI's own data feed
  - [x] `pipeline/election-results.mjs` (by hand, after each election): seats won by party from ECI's statistical reports, all 31 assemblies
  - [x] Map layer: states shaded by status in one neutral pink (polling, announced, result declared, term ends within 6 months), tags with next poll date or last election year, card with schedule and seats won, table of all assemblies, English and Hindi; no party colours, no "won the state"
  - [ ] Later: re-run `election-results.mjs` after each new assembly result; state page panel
- [x] Air quality layer: done for now (29 Dec 2026). CPCB on data.gov.in, GODL; estimates from CAMS via Open-Meteo; terms in `docs/air-quality-sources.md`. The one open item below (CPCB health statements and bulletin) waits on CPCB's permission.
  - [x] Licence and terms read (GODL: any lawful use, credit required, no endorsement)
  - [x] Job `pipeline/air-quality.mjs`: all stations, AQI = highest pollutant sub-index (needs 3 pollutants incl. PM2.5 or PM10), readings over 6 h dropped; key only from the `DATA_GOV_IN_KEY` secret. First live run 28 Dec 2026 (00:00 IST readings): 547 stations, 525 shown
  - [x] Map: one dot per station in CPCB's official colours and categories, worst reading wins where crowded, key, tap card (AQI, category, main pollutant, each sub-index, time, credit, licence), old readings (over 3 h) marked; English and Hindi
  - [x] Runs on every scheduled data job; file kept on the `data` branch
  - [x] City badges at full-India view (average of a city's stations, worked out by us and labelled so); station dots from zoom 2.2
  - [x] Trend: the job keeps each station's readings of the last 24 hours; card shows the change since about 3 hours ago
  - [x] Station card: 24-hour chart of saved readings, and our own 24-hour average once a full day is saved (labelled not official)
  - [x] Severe dots and badges get a white ring (colours stay CPCB's); one-line map key text
  - [x] Districts without a station hatched ("no live reading, not clean air")
  - [x] Estimates switch (off by default): CAMS model via Open-Meteo for districts without a station, CPCB method, paler and labelled not a measurement (`pipeline/air-estimate.mjs`, every 3 hours)
  - [x] "Air near me": nearest fresh station to the browser's location (used on the device only, never sent or saved), map zooms there and opens its card
  - [x] Status bar line "Air: 6 stations Severe · See on map →", only for fresh real Very Poor / Severe stations (never SAMPLE)
  - [x] District colours: districts with stations filled in the CPCB colour of their average (job finds each station's district; display only, taps still open the state)
  - [x] Home page: "Worst air now" panel (5 cities by average AQI, fresh real data only; tap a row to open the city on the map)
  - [x] State pages: Air quality panel (worst 5, "Show all", reading time, credit), hidden when the state has no stations
  - [ ] CPCB health statements per category and CPCB's daily bulletin: CPCB's copyright policy needs its prior permission; only with that permission
- [ ] Earthquakes layer
  - [x] Sources checked (`docs/earthquake-sources.md`): USGS feeds (public domain, credit asked). NCS terms disagree with each other and it has no feed, so it is linked only.
  - [x] `pipeline/earthquakes.mjs` → `earthquakes.json` every 30 minutes: last 7 days, M3+ inside India, M4.5+ around it, inside-India test with our own map
  - [x] Map layer: circles by magnitude, shaded by age, tap card (IST time, depth, USGS link), key and source line, English and Hindi
  - [x] Status-bar line for M5+ quakes inside India in the last 24 hours
  - [ ] Later: ask NCS for permission to use India's own list (the user decides); tsunami information from INCOIS (check its terms first)
- [x] Forest and farm fires layer (NASA FIRMS; terms in `docs/fire-sources.md`)
  - [x] Terms read: NASA full and open sharing, credit "NASA FIRMS" + LANCE acknowledgement, "as is", not for local decisions
  - [x] `pipeline/fires.mjs` → `fires.json` on every run: VIIRS NOAA-20/21 + MODIS Aqua, last 48 h, inside India by our own district map, key only from the `FIRMS_MAP_KEY` secret. First live run 28 Dec 2026: 1,939 detections, 289 districts, 91 KB
  - [x] Map: district circles at India zoom, dots by strength from 2.8× (6 SVG paths, tap = nearest dot), tap card, key, note "not confirmed forest fires", source line; English and Hindi
  - [ ] Later: grey out known steady industrial heat spots (FIRMS "static thermal anomalies"), 7-day view, Forest Survey of India alerts (check its terms first)
- [x] Business news layer (reads `stories.json`; topic economy/business; done 28 Dec 2026)
  - [x] Tiles with counts on states, "Across India" list under the map, tap card with each headline and its source link, English and Hindi
  - [x] BBC News Business feed tested by the news session (28 Dec 2026): no India stories, not added
  - [x] `business` topic split out of BBC India/Hindi stories (companies, plants, investment, results, closures; user said yes 28 Dec 2026). Few stories: about 1 a day today
- [x] Methane plumes layer (UNEP IMEO MARS, CC BY-NC-SA 4.0; sources in `docs/methane-sources.md`)
  - [x] Sources checked: UNEP IMEO Eye on Methane (used), GEM Global Methane Emitters Tracker (23 India plumes, CC BY-NC-SA + Carbon Mapper terms), Carbon Mapper (own revocable terms)
  - [x] `pipeline/methane.mjs` → `methane.json` every 3 hours, only when IMEO's file changed: 66 India sources, 409 plumes (sharp satellites only)
  - [x] Map: pink wisps leaning with the wind, core shape by sector, size by biggest plume, pale when old; sector switches, tap card, credit and licence; English and Hindi
  - [ ] Later: GEM's Carbon Mapper plumes (named facilities) if the owner wants them; coarse Sentinel-5P plumes as a separate switch
- [ ] Farming and crops layer (Agmarknet mandi prices on data.gov.in, GODL; terms in `docs/farming-sources.md`)
  - [x] Licence read (GODL on the dataset's API tab); sowing data: no reuse terms found, not used
  - [x] `pipeline/farming.mjs` → `farming.json`: 12 crops by state (median of mandis' modal prices, range, mandis, date), at most every 6 h, one filtered request per commodity; raw records shared with the prices layer via `pipeline/.cache/mandi-records.json`
  - [x] Map: lime leaf per state (only in free room), crop switches in the key turn markers into price badges, tap card with crops and latest mandis, credit, English and Hindi
  - [x] First real read 28 Dec 2026 (user OK): 15 requests, 6,044 records, 20 states, 114 state-crop prices. The filter is a loose word match, so the job keeps only exact commodity names (e.g. "Paddy(Common)", "Red gram/Arhar/Tur(whole)") and drops duplicates
  - [x] State page panel (29 Dec 2026): the state's crops with price, range, mandis and date (tap a crop for mandis near the state price), note and credit; under the districts map on desktop. Same file as the map, fetched once
  - [ ] Later: sowing progress once its terms allow reuse
- [x] Health layer (IDSP weekly outbreak reports; terms in `docs/health-sources.md`)
  - [x] Sources checked: IDSP (copyright policy: reproduce with prominent credit) used; WHO DON (licence covers publications only), MoHFW and PIB (block automated readers), data.gov.in (not checked yet) not used
  - [x] `pipeline/health.mjs` + own PDF reader `pipeline/idsp-pdf.mjs` → `health.json` every 3 hours: newest 3 weekly reports, every field as written, district matched to our map
  - [x] Map: green crosses by district (filled = under surveillance, outlined = under control, faded = earlier week), tap card with IDSP's words and PDF link, key, source line, credit, English and Hindi
  - [ ] Later: health campaigns (needs a source whose terms and access allow it: data.gov.in in the browser with the user's OK, or MoHFW/PIB permission)
- [x] Floods and cyclones layer (GDACS + SACHET; terms in `docs/flood-sources.md`)
  - [x] Sources checked: GDACS (CC BY 4.0, credit GDACS) and SACHET flood alerts used; CWC needs permission; IMD/RSMC, ReliefWeb, JTWC terms not readable; NASA EONET has no licence statement
  - [x] `pipeline/floods.mjs` → `floods.json` on every run: cyclones and floods near India from GDACS, each cyclone's track, cone and wind areas, SACHET flood alerts (reusing the CAP cache)
  - [x] Map: cyclone sign, path (past solid, forecast dashed), cone, wind areas, flood wave signs, striped flood-alert districts, tap cards, key with "none right now" line, source line; English and Hindi
  - [x] Avalanche and landslide alerts from SACHET with their own stripes and signs (user's choice, 28 Dec 2026)
  - [ ] Later: CWC river levels (needs CWC's permission), status-bar line for a cyclone near India
- [ ] Hindi names for districts (district names show in English for now)
- [ ] More towns and famous places in `web/public/data/places.json`
- [ ] More detailed borders for close zoom (the current source file is coarse)

## Week 6: market section

- [ ] Market news feeds and company announcements
- [ ] Event calendar

## Week 7: checks

- [ ] Test on cheap phones and slow networks
- [ ] Review every source's terms of use
- [ ] Write privacy and corrections pages

## Week 8: launch

- [ ] Share with channel readers first

## Open decisions

- [ ] Final name and domain
- [ ] First language (sample page does both, with a switch)
- [ ] First audience
- [ ] Who checks sensitive stories each day
- [ ] All of India or three states first (sample page shows all)
- [ ] Map boundaries: the map file (see `web/map-source/SOURCE.md`) follows India's official outline, but its licence is not stated. Before launch, confirm the licence and check it against Survey of India's official map, or switch to an officially sourced file.
