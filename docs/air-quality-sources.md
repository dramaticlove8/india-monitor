# Air quality sources

Which air quality (AQI) sources India Monitor uses, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms allow a free website to show its readings with credit, and only if it allows an automated job to read it. We never get around a block.

Last checked: 28 December 2026.

## Main source: CPCB real-time AQI on data.gov.in (allowed)

| | |
|---|---|
| **Dataset** | "Real time Air Quality Index from various locations", Central Pollution Control Board (CPCB): https://www.data.gov.in/resource/real-time-air-quality-index-various-locations |
| **Publisher** | Central Pollution Control Board, on the Open Government Data (OGD) Platform India (run by NIC, MeitY) |
| **Licence** | Government Open Data License – India (GODL), shown on the dataset's API tab: https://www.data.gov.in/Godl |
| **Updates** | Hourly ("Granularity: Hourly"). Page last updated 27/12/2026. |
| **API** | `GET https://api.data.gov.in/resource/3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69?api-key=…&format=json&offset=…&limit=…` |
| **Key** | A free personal key from "My Account" after signing in to data.gov.in. The public sample key on the page returns only 10 records at a time, so it is not enough for the job. Our key lives only in a GitHub Actions secret (`DATA_GOV_IN_KEY`), never in code. |

What the licence (GODL) says:
- Users get "a worldwide, royalty-free, non-exclusive license" to use, adapt, publish and display the data, "for all lawful commercial and non-commercial purposes". So a free public website may show it, and so may a paid one later.
- **Credit is required**: "acknowledge the provider, source, and license of data", with the data's URL. GODL gives this template: *[Name of Data Provider], [Year of Publication], [Name of Data], [Name of Data Repository/Website], [Version Number and/or Date of Publication (dd/mm)], [DOI / URL / URI]. Published under [Name of License]: [URL of License].*
- Several datasets may be credited on one separate page (we use the Sources page) instead of next to each.
- **No endorsement**: we must not suggest that CPCB or data.gov.in supports India Monitor.
- No warranty: the providers are not responsible for errors, and they don't promise the data will keep coming.
- Not covered: CPCB's name, logo and other official symbols. We use the name as plain text in the credit only, and never the logo.

Our credit line (map and Sources page):

> Central Pollution Control Board (CPCB), Real time Air Quality Index from various locations, Open Government Data Platform India, updated *dd/mm*, https://www.data.gov.in/resource/real-time-air-quality-index-various-locations. Published under the Government Open Data License – India: https://www.data.gov.in/Godl

What the data.gov.in Terms of Use say (https://www.data.gov.in/terms-of-use):
- Reproduced material "have to be accurate", and must not be used in a derogatory manner or in a misleading context. So we show readings as given and never "fix" them.
- "the source must be prominently acknowledged".
- The portal accepts no responsibility for accuracy; users should check with the department.
- Each dataset's own "license" field decides its terms (here: GODL).

The dataset page also says: "The real-time data as collected from the field instruments is displayed live without human intervention", and "may display some errors or abnormal values". The tap card says so in a short note.

How data.gov.in can be reached: its website refuses simple automated page readers (403), so we read the pages above in a normal browser. The API (api.data.gov.in) is the documented way for programs to get the data, with a key.

Not found on the site: a stated rate limit for the API.

## Backup: OpenAQ (allowed with conditions, not used)

Read on 28 December 2026: https://docs.openaq.org/about/terms , https://docs.openaq.org/resources/licenses , https://docs.openaq.org/using-the-api/rate-limits , https://docs.openaq.org/using-the-api/api-key

- Needs a free API key (an account at explore.openaq.org).
- Free tier: 60 requests a minute, 2,000 an hour.
- Credit to OpenAQ is required, and to the original source too.
- Each data provider's own terms still apply, so Indian stations still come under CPCB's terms (GODL above).
- Scraping the website is forbidden; use the API only.
- Why not used: it adds a middle step and a second credit, and CPCB's own feed is allowed.

## Estimates for districts without a station: Open-Meteo Air Quality API, CAMS global (allowed, used)

| Page read (29 Dec 2026) | What it says |
| --- | --- |
| https://open-meteo.com/en/terms | Free for non-commercial use: "Private or non-profit websites or apps that do not have subscriptions or advertising". Fewer than 10,000 calls a day, 5,000 an hour, 600 a minute; no key. Data under CC BY 4.0. |
| https://open-meteo.com/en/licence | CC BY 4.0: give credit, link the licence, say if changes were made, and put a link to Open-Meteo next to where the data is shown. |
| https://open-meteo.com/en/docs/air-quality-api | For India the source is the CAMS global atmospheric composition forecasts, 0.4° (about 45 km), updated every 12 hours. Hourly PM2.5, PM10, NO₂, SO₂, O₃, CO in µg/m³. Several points per request. |
| https://ads.atmosphere.copernicus.eu/datasets/cams-global-atmospheric-composition-forecasts | "This dataset is released for use under the CC-BY licence." Users must cite the catalogue entry (DOI 10.24381/04a0b097) and show the attribution "Generated using Copernicus Atmosphere Monitoring Service information [year]. Neither the European Commission nor ECMWF is responsible for any use that may be made of the Copernicus information or data it contains." |

Credit shown under the switch in the map key: "Estimates by Open-Meteo.com" (link) with the CC BY 4.0 link, the CAMS attribution sentence above with the year, and a link to the CAMS dataset with its DOI.

How we use it (`pipeline/air-estimate.mjs`, every 3 hours): one point inside each of our map's districts, the last 24 hours of model values, and an **estimated AQI worked out by India Monitor** with CPCB's breakpoints (PM2.5, PM10, NO₂, SO₂ as 24-hour averages; O₃ and CO as 8-hour averages; the AQI is the highest sub-index; at least 3 pollutants including PM2.5 or PM10). Values are not adjusted. The map shows it only when the reader switches it on, only for districts **without** a station, paler than measured districts and always under the "no station" hatch, labelled "computer model, not a measurement".

How good it is (first check, 29 Dec 2026, 224 districts that have both): same CPCB category as the stations' average 47% of the time, within one category 92%; the estimate ran a little higher on average (140 vs 123; the stations were hourly readings, the estimate a 24-hour average). The key says "Often off by one category; trust stations first."

## CPCB's own websites (not used)

| Site | Status |
|---|---|
| https://cpcb.nic.in/ | Now moves to https://cpcb.gov.in/ (CPCB's new domain). |
| https://cpcb.gov.in/copyright-policy (last updated 01-09-2019, read 28 Dec 2026) | Content is under copyright unless stated otherwise. It may be downloaded or printed without permission; **any other use needs prior approval from CPCB** (apply by email to the address on that page). So we do **not** copy text, tables or bulletins from CPCB's websites. |
| https://cpcb.gov.in/terms-conditions (08-08-2018) | Information is not a legal statement; CPCB is not liable for any loss from using the site. |
| https://cpcb.gov.in/aqi-bulletin | CPCB's daily AQI bulletin (city AQI, PDF). Covered by the copyright policy above, and we found no copy of it on data.gov.in under the open licence, so it is **not used** unless CPCB gives permission. |
| CPCB health statements per AQI category | Only on CPCB's own pages (copyright policy above). Not copied; we also do not write health advice of our own. Can be added if CPCB allows it. |
| https://airquality.cpcb.gov.in/AQI_India/ | Opens, but the page is built by JavaScript. We found no terms text, and there is no documented feed. |

## What India Monitor works out itself (not CPCB figures)

- **City badge** (full-India view): the plain average of the AQI of a city's stations in the file, with the CPCB category of that average. It is labelled as worked out by India Monitor and "not an official CPCB city AQI" in the card.
- **District colour** (map): each district with at least one station is lightly filled in the CPCB colour of its stations' average AQI. Stations are matched to districts by the job, with our own map's district shapes. Districts without a station stay uncoloured; nothing is guessed for them.
- **Trend** (station card, state page): the change from the newest earlier reading of the same station at least 2.5 hours older, from readings our own job saved in the last 24 hours. Nothing is invented: a station's history starts with the first run that saw it, and no arrow shows until there are two readings far enough apart.
- **24-hour chart** (station card): the station's readings our job saved (up to 24 hours), each point in the CPCB colour of that reading. Only real saved readings; gaps are not filled in.
- **No-station hatch** (map): districts of our map with no CPCB station get a light hatch and the key says "no live reading (not clean air)". Nothing is filled in for them unless the reader switches on the estimates (see above).
- **24-hour average** (station card): the plain average of the station's saved readings over the last 24 hours, shown only when they cover at least 20 hours with at least 16 readings. Labelled "worked out by India Monitor (not CPCB's official figure)": CPCB's own 24-hour AQI is computed differently, pollutant by pollutant.
