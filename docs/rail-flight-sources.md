# Railway and flight sources

Which sources the "Railways and flights" map layer may use, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms let a free website show its data without asking for permission.

**No source we could read allows live train or flight positions on a free public website without permission.** So the layer shows **fixed things only**: main railway lines, big stations and airports. It shows no live trains, no delays and no live flights.

Last checked: 28 December 2026.

## Can be used

| Source | What it has | Terms | Credit we must show |
|---|---|---|---|
| **OpenStreetMap** (OSM), read once through the public Overpass API | Railway lines (`railway=rail`, with `usage=main/branch`, gauge, electrified, name) and stations (`railway=station`, name, Hindi name where mapped, station code). | **ODbL 1.0** (openstreetmap.org/copyright): "Provide credit to OpenStreetMap" and make clear the data is under the ODbL. A database made from it is shared under the same licence (our extract is public in the repo). Overpass usage policy: about 10,000 requests and 1 GB a day per user at most, and public servers must **not** be used as an app's live backend. So we read it **once**, save a small extract, and never query it from the site. | "© OpenStreetMap contributors", linked to openstreetmap.org/copyright, in a corner of the map / under the map while the layer is on (OSMF Attribution Guidelines). |
| **OurAirports**, airports.csv | Every airport worldwide (~12.8 MB file): name, type (large / medium / small / heliport / closed), position, IATA and ICAO codes, municipality, scheduled service yes/no, Wikipedia link. | **Public domain**: "All data is released to the Public Domain", "no permission required". No guarantee of accuracy. Credit is not required but welcome. | "OurAirports (public domain)", linked, anyway. |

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

The owner OK'd three one-time downloads on 28 December 2026: OpenStreetMap railway lines and stations (two Overpass queries, data as of 28 Dec 2026) and OurAirports `airports.csv` (27 Dec 2026). Details: `web/map-source/rail/SOURCE.md`.

- **Lines:** OSM ways with `railway=rail` and `usage=main` or `branch`, without sidings, yards, crossovers or spurs. Grouped by kind (main, branch, dedicated freight corridor = operator DFCCIL), gauge and electrified; joined, simplified to about 300 m, cut to India's outline. Double-track lines are separate ways in OSM, so track length is not shown (it would count them twice).
- **Stations:** 585, by a fixed rule: mainline stations (not metro) whose OSM name says Junction, Central, Terminus or Terminal, plus the main station of a capital or big city on our map (name exactly the city's name, with an Indian Railways station code). Hindi names only where OSM has them in Devanagari.
- **Airports:** 114 OurAirports rows for India marked large, medium or small airport **with scheduled service**.
- File: `web/public/data/rail.json`, about 300 KB (about 100 KB as sent), loaded only when the layer is switched on.
- Credit under the map and in every card: "© OpenStreetMap contributors" (linked to openstreetmap.org/copyright) + "ODbL 1.0", and "OurAirports (public domain)". The Sources page lists both.
