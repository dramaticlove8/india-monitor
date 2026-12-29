# Railway and flight sources

Which sources the "Railways and flights" map layer may use, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms let a free website show its data without asking for permission.

**No source we could read allows live train or flight positions on a free public website without permission.** So the layer shows **fixed things only**: main railway lines, lines being built, big stations, metro, and airports. It shows no live trains, no delays and no live flights. The one live item is **visibility now at the main airports** (METAR reports, US Government data), which the weather job already fetches.

Last checked: 28 December 2026 (Wikidata, OurAirports runways and NOAA: 29 December 2026).

## Can be used

| Source | What it has | Terms | Credit we must show |
|---|---|---|---|
| **OpenStreetMap** (OSM), read once through the public Overpass API | Railway lines (`railway=rail`, with `usage=main/branch`, gauge, electrified, name) and stations (`railway=station`, name, Hindi name where mapped, station code). | **ODbL 1.0** (openstreetmap.org/copyright): "Provide credit to OpenStreetMap" and make clear the data is under the ODbL. A database made from it is shared under the same licence (our extract is public in the repo). Overpass usage policy: about 10,000 requests and 1 GB a day per user at most, and public servers must **not** be used as an app's live backend. So we read it **once**, save a small extract, and never query it from the site. | "© OpenStreetMap contributors", linked to openstreetmap.org/copyright, in a corner of the map / under the map while the layer is on (OSMF Attribution Guidelines). |
| **OurAirports**, airports.csv | Every airport worldwide (~12.8 MB file): name, type (large / medium / small / heliport / closed), position, IATA and ICAO codes, municipality, scheduled service yes/no, Wikipedia link. | **Public domain**: "All data is released to the Public Domain", "no permission required". No guarantee of accuracy. Credit is not required but welcome. | "OurAirports (public domain)", linked, anyway. |
| **OurAirports**, runways.csv | Runways of every airport: length, width, surface, lit, closed. | **Public domain**, same terms as airports.csv (ourairports.com/data). | None needed; we credit "OurAirports (public domain)". |
| **Wikidata**, one SPARQL query | Number of platforms (P1103) of stations with an Indian Railways station code (P5696). Few stations have it (85 of 9,586), so it only helps pick big stations. Wikidata has no station grade for India (P5606 is empty for them). | **CC0**: "All structured data ... is released into the public domain under Creative Commons Zero" (wikidata.org/wiki/Wikidata:Licensing). | None needed; we credit "Wikidata (CC0)". |
| **NOAA / NWS Aviation Weather Center** (METAR) | Visibility and weather now at airports. Fetched by the weather job (`pipeline/airport-weather.mjs`, one request per run for 28 main airports) into `weather.json`; the rail layer only reads that file. | US Government data: weather.gov/disclaimer says NWS data "are in the public domain, unless specifically noted otherwise". API rules: at most 100 requests a minute, custom User-Agent, no browser calls (aviationweather.gov/data/api). | "NOAA / NWS Aviation Weather Center (METAR)", with the report time; do not imply NOAA endorsement. |

## Not usable (or not readable)

| Source | Reason |
|---|---|
| **NTES / Indian Railways enquiry (CRIS)** | Live train running. NTES did not load for an automated reader; the enquiry site shows only "Copyright © 2017, Centre For Railway Information Systems" and no reuse terms. Nothing allows reuse. |
| **Indian Railways portal** (indianrailways.gov.in) | Its Copyright Policy allows free reproduction with prominent credit, but its Terms and Conditions and Disclaimer say material may be reproduced only "after taking proper permission by sending a mail", and linking needs written consent. Conflicting, so we treat it as **permission needed**. It has no map data anyway (reports and PDFs only). |
| **datameet/railways** (GitHub) | CC0 (stations with codes and positions, trains, schedules), but it is a community compilation from about 2016 that is not official, and its accuracy is not stated. Kept as a possible cross-check only; not shown. |
| **data.gov.in** (GODL-India) | Returned "403 Forbidden" to our reader on every page, so the licence page and its datasets (for example AAI airport traffic) could not be read. Not used until they can be read normally (we never get around a block). |
| **Airports Authority of India** (aai.aero.in) | The site is drawn by JavaScript, so we could not read its copyright page or traffic statistics. Not used. |
| **OpenSky Network** (live aircraft positions) | Its API docs say the data is "for research and non-commercial purposes" and ask for a citation, but its Terms of Use page refused our reader (403), so the actual terms are unread. A website for the public is not clearly "research". Not used. |
| **ADS-B Exchange** | Terms (now JETNET's) forbid publishing or redistributing the data "except as explicitly authorized" in writing. Not used. |
| **adsb.lol** | Its history dump is ODbL, but no terms for live use could be found. Not used. |
| **airplanes.live**, **Flightradar24** | Terms pages refused our reader (403). Flightradar24 is commonly known to forbid reuse. Not used. |
| **Natural Earth railroads** | Public domain, but the 10m railroads cover only North America properly; not India. |

## Used now

The owner OK'd three one-time downloads on 28 December 2026 (OpenStreetMap railway lines and stations, OurAirports `airports.csv`) and five more on 29 December 2026 (OpenStreetMap stations drawn as areas, lines under construction, metro; Wikidata platform counts; OurAirports `runways.csv`). Details: `web/map-source/rail/SOURCE.md`. Refresh about once a quarter with `npm run rail:fetch`, then `npm run rail`.

- **Lines:** OSM ways with `railway=rail` and `usage=main` or `branch`, without sidings, yards, crossovers or spurs. Grouped by kind (main, branch, dedicated freight corridor = operator DFCCIL), gauge and electrified; joined, simplified to about 300 m, cut to India's outline. The key's "Electrified only" switch fades the others.
- **Lines being built:** OSM `railway=construction`, grouped as high-speed rail, freight corridor, other new line and metro, drawn dashed. Ways whose name says proposed, abandoned or dismantled are left out.
- **Stations:** fixed rules, not picked by hand: mainline stations (points or areas, not metro) where any OSM name (name, English, alternative, international, short, official, old or local) says Junction, Central, Terminus or Terminal; or with 8 or more platforms (OSM or Wikidata); or with Indian Railways grade NSG-1 to NSG-3 in OSM; or named exactly after a capital or big city on our map, with a station code. A long official name is shown by a shorter OSM name (Chennai Central). The build stops if a station on a short check list (New Delhi, Howrah, Chennai Central, Mumbai CSMT, Mumbai Central, KSR Bengaluru, Secunderabad, Sealdah, Varanasi Jn, Patna Jn, Ahmedabad Jn, Pune Jn, Jaipur Jn, Thiruvananthapuram Central) is missing. Known gaps: Lucknow Charbagh and Kacheguda pass none of the rules (their grade is not in OSM or Wikidata); an official grade list from Indian Railways would fix this, but its terms conflict (see above).
- **Metro:** OSM `railway=subway|light_rail|monorail` lines and their stations (only stations on a drawn line). In its own file, `rail-metro.json`, fetched only when the visitor switches Metro on.
- **Airports:** OurAirports rows for India marked large, medium or small airport **with scheduled service**, with runway count, longest runway and surface (runways.csv), the airport's own website when OurAirports has it, and visibility now for the 28 airports the weather job reads.
- **Links out only (no data copied):** each station card links to NTES (Indian Railways' live train enquiry) and each airport card to the airport's website, so visitors can check live running there.
- Credit under the map and in every card: "© OpenStreetMap contributors" (linked to openstreetmap.org/copyright) + "ODbL 1.0", "OurAirports (public domain)", "Wikidata (CC0)" and, for visibility, "NOAA / NWS Aviation Weather Center (METAR)". The Sources page lists them.
