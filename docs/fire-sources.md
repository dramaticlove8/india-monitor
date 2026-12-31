# Fire sources

Which sources the "Forest and farm fires" map layer uses, and why. Every source's terms were read on its own website (rule 6). We never get around a block.

Last checked: 28 December 2026.

## Used: NASA FIRMS (Fire Information for Resource Management System)

Satellite heat detections ("hotspots") from VIIRS (375 m pixels, on NOAA-20 and NOAA-21) and MODIS (1 km pixels, on Aqua).

### Terms

| Point | What NASA says | Where |
|---|---|---|
| Use | "NASA promotes full and open sharing of data" and encourages publishing FIRMS imagery. No sign-up or permission is needed to show it. | FIRMS FAQ, "Are there any restrictions on using data or imagery from FIRMS?": https://www.earthdata.nasa.gov/data/tools/firms/faq |
| Credit | Cite it as **"NASA FIRMS"**, and consider a direct link to FIRMS. For scientific papers: "We acknowledge the use of imagery from the NASA LANCE FIRMS (https://earthdata.nasa.gov/firms), part of the NASA Earth Science Data and Information System (ESDIS)." | Same FAQ answer |
| NASA data policy | NASA commits to "full and open sharing" of Earth science data with all users, including the general public and private industry, with non-discriminatory access. | https://www.earthdata.nasa.gov/engage/open-data-services-software-policies/data-information-guidance |
| Passing data on | LANCE (the near-real-time system FIRMS belongs to) asks anyone who gives its data to others to use its acknowledgement: "We acknowledge the use of data and/or imagery from NASA's Land, Atmosphere Near real-time Capability for Earth observations (LANCE) (https://earthdata.nasa.gov/lance), part of NASA's Earth Science Data and Information System (ESDIS)." | https://www.earthdata.nasa.gov/data/projects/lance |
| Disclaimer | Data are "as is"; users carry all responsibility. Because of the pixel size, NASA advises against using them for tactical decisions or for conditions at a local scale. The data imply no opinion on any country's borders. | https://www.earthdata.nasa.gov/data/projects/lance/disclaimer |
| Logos | NASA's logo and insignia may not be used. We use none. | https://www.nasa.gov/nasa-brand-center/images-and-media/ |
| Key | The API needs a free MAP_KEY, requested with an email address and sent by email. | https://firms.modaps.eosdis.nasa.gov/api/map_key/ |
| Limit | 5000 transactions per 10 minutes. Longer date ranges count as more than one. | Same page |
| Automated use | The API exists for programs. Nothing we read forbids a scheduled job. | https://firms.modaps.eosdis.nasa.gov/api/ |

**Credit line on the site:** "Fire data: NASA FIRMS (LANCE, part of NASA ESDIS)", linked to https://firms.modaps.eosdis.nasa.gov/map/. The Sources page carries the full LANCE acknowledgement, and `fires.json` carries it in its `credit` field.

**Note under the layer:** these are satellite heat detections. They can be farm burning, industry or gas flares, not only forest fires. Times are approximate, and a dot is the centre of a 375 m–1 km square. NASA advises against using them for local decisions.

### How the data works (FIRMS FAQ)

- **What a dot means:** the centre of a satellite pixel (about 375 m for VIIRS, 1 km for MODIS) that holds at least one fire *or other heat source*. It is not the fire's exact spot or size.
- **Not all are vegetation fires:** "sometimes a hotspot/fire is a volcanic eruption or the flare from a gas well". The near-real-time data do not say which kind. FIRMS also keeps a separate mask of steady heat sources ("Static Thermal Anomalies": petrochemical and cement plants, gas flares). In India most winter dots are crop-stubble burning.
- **False alarms:** shiny factory roofs and hot smoke plumes can cause wrong detections. Clouds hide fires, so "no dot" does not mean "no fire".
- **Confidence:** VIIRS gives low / nominal / high. MODIS gives 0–100 %. NASA warns the meaning varies by region and there is no single best cut-off.
- **FRP (fire radiative power, in megawatts):** a rough measure of how strongly a fire burns. Values from different sensors are not directly comparable.
- **Times** are in UTC. We show them in IST (UTC + 5:30).
- **How fresh:** near-real-time (NRT) data arrive within about 3 hours of a satellite pass, on a best-effort basis. Each satellite passes about twice a day. NRT data are later replaced by science-quality data, about 2–5 months later.
- **Satellites now:** MODIS on Aqua, and VIIRS on NOAA-20 and NOAA-21. Terra stopped observing on 1 December 2026 (an alert on Earthdata), and the S-NPP NRT stream ends on 2 November 2026 (FIRMS download page).

### API we use

`https://firms.modaps.eosdis.nasa.gov/api/area/csv/[MAP_KEY]/[SOURCE]/[west,south,east,north]/[DAY_RANGE]` (API version 4.3.2)

- Sources: `VIIRS_NOAA20_NRT`, `VIIRS_NOAA21_NRT`, `MODIS_NRT`.
- DAY_RANGE 1 to 5 days. We ask for 2 days.
- The "by country" request is marked "currently not available", so we ask for India's bounding box and keep only the points inside India's boundary ourselves.
- One run = 3 requests, far under the limit.

## How we read these pages

earthdata.nasa.gov refuses automated readers ("403 Forbidden"). With the user's OK we read the FAQ, the LANCE page, its disclaimer and the data policy in the built-in browser, slowly. The column list (https://www.earthdata.nasa.gov/data/tools/firms/active-fire-data-attributes-modis-viirs) answered "429 Too Many Requests" every time, so we stopped. The CSV's own column names and the FAQ answers above are enough for what we show.

## "Likely industrial" heat spots (checked 29 Dec 2026)

NASA FIRMS has a **Static Thermal Anomalies** mask (places that show heat all year: plants, flares, volcanoes), described in the FIRMS blog of 28 Feb 2025. It is **experimental**, shown only inside NASA's own map viewer, and has **no download or API**, so we do not use it (we do not take data from a viewer's internal services).

Instead `pipeline/fire-common.mjs` marks a detection **likely industrial** when it sits close to a site the site already shows from **Global Energy Monitor** (CC BY 4.0, credited in those layers):

| Site (operating only) | File | Distance |
|---|---|---|
| Steel, cement and chemical plants (exact place only) | `industry.json` | 1.5 km |
| Coal, gas and biomass power plants | `powerplants.json` | 1.5 km |
| Coal mines (exact place only) | `coal.json` | 3 km |
| Onshore oil and gas fields (not approximate) | `oil-gas.json` | 3 km |

On 29 Dec 2026 this marked 581 of 3,184 detections (most at coal mines, steel and cement plants; 501 of the 827 night detections). Grey on the map, said in the card ("next to … (coal mine, Global Energy Monitor)"), and left out of the "Fires today" ranking and the history charts' orange bars. It is a hint, not a fact: a real fire can burn next to a plant, and sites missing from both lists are not marked.

**Since 30 Dec 2026 also from OpenStreetMap** (ODbL 1.0, © OpenStreetMap contributors; one-off download OK'd by the user, see `web/map-source/fires/SOURCE.md`): 42 **oil refineries** (3 km) and 2,849 **kilns**, mostly brick kilns (0.7 km; VIIRS pixels are 375 m). On 29 Dec 2026 they added 6 detections; kilns matter most from January to May. Many of India's brick kilns are not mapped, so many still show as orange. The card says which list a site comes from.

## Always-hot spots, our own mask (29 Dec 2026)

Because NASA's static thermal anomalies mask has no download, the fires job keeps its own: `pipeline/data/fires-hot.json` (about 330 KB, kept on the data branch, not served to visitors) holds, for every 0.01° square (about 1.1 km), the IST nights in the last 90 on which FIRMS saw heat there **at night**. A detection is marked **likely industrial (always hot)** when its square and the 8 around it together had heat on **at least 10 nights**, in **each of the three 30-day blocks**. Crop burning is done by day and moves from field to field, and forest fires last days, not months; furnaces, kilns and flares glow every night.

Seeded once by the user (`fires-backfill.mjs --hot`, 29 Dec 2026): 67,181 night detections from 29 Sep to 27 Dec 2026, 6,901 squares. 1,374 squares pass the rule; 776 of them sit next to a site we already know (GEM, OpenStreetMap), which suggests the rule finds the right places. The rest are mostly brick-kiln and factory belts around Delhi (Jhajjar, Sonipat, Faridabad, Ghaziabad), oil and gas fields in Dibrugarh and Tinsukia, the steel plants of Ballari and the coal and power plants of Singrauli; **none in Punjab**, so stubble fires are not hidden. On 29 Dec 2026 it marked 235 detections not next to a known site (200 of them at night). The card says "Heat was seen within about 1 km on N of the last 90 nights". The history's "likely industrial" counts include these from 29 Dec 2026 onwards; earlier days do not.

## Delhi PM2.5 beside the stubble season (29 Dec 2026)

CPCB keeps no daily history we may reuse (its daily bulletin is copyrighted; see `docs/air-quality-sources.md`). Delhi's page therefore shows, under the stubble-season bars, a line of Delhi's **daily mean PM2.5 from the CAMS global model** (0.4° square over central Delhi) via the **Open-Meteo Air Quality API**, the same source and terms as the air layer's estimates (free for non-profit sites, CC BY 4.0, credited with a link next to the chart). One request on 29 Dec 2026 (approved by the user) gave daily means since 1 Sep 2025 (`pipeline/data/fires-history-fill.json`); the fires job then asks for the last 3 days on every run (1 small request) and stores whole IST days in `fires-history.json` (`delhiPm25`). The note says it is a model estimate (measured levels are often much higher) and that fires and smog rising together do not show how much of the smoke comes from the fires.

## Comparing years

Since 29 Dec 2026, always-hot spots count as likely industrial; days before that never had this marking. So the season charts compare years on all heat spots (likely industrial included), never on open fires alone.

## District daily counts (30 Dec 2026)

`web/public/data/fires-districts.json`: the same counts as `fires-history.json`, per district of our map, for the last 90 days (kept on the data branch; seeded once by the user with `fires-backfill.mjs --districts`). Same source, terms and credit as above.

## Refilling days NASA was missing

`fires-backfill.mjs --fill` writes days to `pipeline/data/fires-history-fill.json`; the live job copies a day from there only when its own history (on the data branch) has none. On 29 Dec 2026 the user ran it for 30 Oct – 5 Nov 2026: NASA still had no MODIS Aqua data for 30 Oct – 3 Nov, so only 5 Nov was filled (2,672 detections, in line with the days around it); 31 Oct – 4 Nov stay gaps. Re-run later to try again.

## Parks: inside or near a national park, sanctuary or tiger reserve (30 Dec 2026)

Outlines of 484 named protected areas (87 national parks, 356 wildlife and bird sanctuaries, 40 tiger reserves, 1 conservation reserve) from **OpenStreetMap** (ODbL 1.0, same download), simplified to about 200 m by `web/scripts/prepare-fire-places.mjs` into `pipeline/data/fire-places.json` (806 KB, read only by the fires job; rebuilt only by hand, never by the workflow). A fire counts as **inside** only when it is inside the outline and at least 250 m from its edge; otherwise, within 2 km, it is **near**. When areas overlap, the smallest is named. The card credits OpenStreetMap on every park line. OSM outlines are drawn by volunteers: some are rough and some parks are missing (Ranthambore was not found by name).

## "Big fire" status-bar line (30 Dec 2026)

One line in the status bar only when at least **30 strong detections** (VIIRS, 20 MW or more, not likely industrial) sit inside one 0.1° square (about 11 km) within the last 24 hours of fresh real data. The rule was set from three busy past days (`pipeline/fires-cluster-check.mjs`, run by the user with their key, 29 Dec 2026): 21 Apr 2026 → 3 places (Dhalai, Tripura: 85 strong; Dima Hasao, Assam: 43 and 40), 12 Mar 2026 → 1 (Saiha, Mizoram: 36), 12 Nov 2025 → none. Crop-stubble burning stayed at 16 strong or fewer in any square; a plain count of all spots would have marked 37 squares on 21 Apr. The line says the end time of the 24 hours. On 29 Dec 2026 it would have shown Mon, Nagaland (30 strong of 49, up to 342 MW).

## Daily history (fires-history.json)

Each run also adds its counts to `fires-history.json`: detections per state per day (IST), `[all, likely industrial]`, and `done` once a run's 48-hour window covered the whole day. Kept 800 days (two stubble seasons). It lives on the `data` branch like `fires.json`. `pipeline/fires-backfill.mjs` fills past days once by hand from the same FIRMS area API (`/DAY_RANGE/DATE`, standard "SP" data where FIRMS has it, else NRT; same satellites, same district map, MODIS rows kept only for Aqua). Same terms and credit as above. First fill: 29 Dec 2026, 1 Sep 2025 to 27 Dec 2026, 477 days, 1.63 million detections; NASA had no MODIS data for 31 Oct–4 Nov 2026, so those days are left out (grey gaps in the charts, and left out of both seasons when comparing). The live job asks for 3 UTC days, because FIRMS counts days in UTC and 2 days miss the early-morning (IST) night pass.

## Forest Survey of India (FSI) fire alerts (checked 29 Dec 2026)

FSI's alerts (fsiforestfire.gov.in) are sent by email and SMS to registered forest staff and are built on the same NASA satellite detections, processed by NRSC. The site is a login portal with **no public feed or API** and no reuse terms we could find, so live FSI alerts are **not used**. FSI's **yearly state counts** of forest fires (2019-20 onwards) are published on data.gov.in under the Government Open Data License – India; data.gov.in's download needs a CAPTCHA and a name, phone and email, so the same tables were taken from the **original Rajya Sabha answers** on sansad.in (Ministry of Environment, Forest and Climate Change; public parliamentary answers, credited on the page):

- Unstarred Question 1640, answered 13 Mar 2025: all 36 states/UTs, fire seasons (Nov–June) 2020-21 to 2023-24. Our totals equal the printed totals (3,45,989; 2,23,333; 2,12,249; 2,03,544).
- Unstarred Question 559, answered 24 Dec 2026: the 13 Himalayan and north-eastern states, seasons 2021-22 to 2025-26. Every season shared with the first answer matches it.

Stored in `web/public/data/fires-fsi.json` (2 KB) and shown on state pages as bars per season (from 2024-25 only for those 13 states).
