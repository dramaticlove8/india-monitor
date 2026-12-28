# Ports sources

Which sources the Ports map layer may use, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms allow a free public website to show its data with credit. We never get around a block, and we never fill in a value from memory.

The layer shows **fixed points** (where each port is, what kind it is, who runs it), and for each port **what is happening around it**: official alerts for its area, the sea forecast nearby, and news on the site that names it. It does not show live ships.

Last checked: 28 December 2026.

## Can use

| Source | What it gives | Terms (read on its own site) |
|---|---|---|
| **Ministry of Ports, Shipping and Waterways** (official) — Ports Wing page: https://shipmin.gov.in/en/division/ports-wing (updated 10 July 2026) | The official list of the **12 operational Major Port Authorities**, with their current official names. The page says there are 14 Major Ports, of which 12 are operational; it does not name the other 2 or give states or coordinates. | Copyright Policy, https://shipmin.gov.in/en/footer/copyrightpolicy : material "may be reproduced free of charge in any format or media without requiring specific permission", if reproduced accurately, not in a misleading context, and "the source must be prominently acknowledged". Third-party material is not covered. No email permission needed. |
| **OpenStreetMap** | Coordinates (and often Hindi names, `name:hi`) of ports and harbours, including minor ports. | Open Database License (ODbL), https://www.openstreetmap.org/copyright : credit "© OpenStreetMap contributors" near the map, linking to openstreetmap.org/copyright, and say the data is under ODbL. **Share-alike:** a data file built from OSM (our `ports.json`) is a database, so it must also be published under ODbL (https://osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline). Our repository is public, so this is easy: the file says so in its `licence` field and the README says so. |

| **Open-Meteo Marine Weather API** (https://open-meteo.com/en/docs/marine-weather-api) | Sea forecast near each port: wave height, swell and wind-wave height, direction, period, sea surface temperature, hourly. One request covers all ports (a list of positions). Open-Meteo picks the nearest sea grid cell (about 8–25 km models). | Terms, https://open-meteo.com/en/terms : the free API is for **non-commercial use** (private or non-profit sites "that do not have subscriptions or advertising"; donations are fine), fewer than 10,000 calls a day, 5,000 an hour, 600 a minute, no key. Licence, https://open-meteo.com/en/licence : data under **CC BY 4.0**, credit "Open-Meteo.com" with a link next to the data. The wave models are credited too (Météo-France MFWAM via the E.U. Copernicus Marine Service, ECMWF, NOAA NCEP, DWD). The docs say accuracy near coasts is limited and it is "not suitable for coastal navigation", so every card says "not for navigation". **If India Monitor ever shows ads or charges, this needs Open-Meteo's paid plan.** |
| **SACHET** (NDMA's official CAP alert platform, https://sachet.ndma.gov.in/) | Official alerts for a port's district or sea area: weather warnings (already in `weather.json`) and, through the new `pipeline/port-alerts.mjs`, sea and coast alerts (high wave, swell surge, tsunami, storm surge, fishermen warnings, cyclone). INCOIS and IMD are among SACHET's listed alert senders. | Already used by the Weather layer. The SACHET home page says agencies "subscribed for the RSS feed will get alerts and they can further disseminate/broadcast the warning to the public". Its Website Policy (https://sachet.ndma.gov.in/WebsitePolicy) allows linking without permission but not framing its pages; its copyright section had no readable text. We copy alerts word for word with the issuer, the official link and the end time, and never frame SACHET. |

Rules for reading OpenStreetMap automatically: the public Overpass server is meant for one-off queries, not for websites that call it all the time (https://wiki.openstreetmap.org/wiki/Overpass_API). So we query it **once, by hand**, save the result in `web/map-source/ports/`, and the site only reads our own static file. No calls from visitors' browsers.

| **Global Fishing Watch** Events API, port visits (https://globalfishingwatch.org/our-apis/documentation/docs/v3/events) | Recent ship visits at each port (ship name as broadcast, arrival, hours in port), worked out by GFW from AIS ship signals for all vessel types, about 3 days behind. Only high-confidence visits (confidence 4). | Licence and rate limits page (https://globalfishingwatch.org/our-apis/documentation/docs/license-rate-limits), read 28 Dec 2026: "available for noncommercial use only in accordance with the CC BY-NC 4.0 license"; pages that use it must show "Powered by Global Fishing Watch" linked to globalfishingwatch.org; tokens must not be shared or put in a public web interface; 50,000 requests a day. The token is the GitHub secret GFW_TOKEN (made by the site owner). |
| **Basic Port Statistics of India 2024-25** (Ministry of Ports, Shipping and Waterways), Table 3.2.2 | Cargo handled at each major port, million tonnes, 2020-21 to 2024-25. Copied by hand into `web/map-source/ports/cargo-bps-2024-25.json`; the 12 ports add up to the table's total every year. | Ministry copyright policy (https://shipmin.gov.in/en/footer/copyrightpolicy): may be reproduced free of charge without specific permission, accurately, not misleadingly, with the source prominently acknowledged. Checked against **data.gov.in** "Traffic Handled at Major Ports in India" (Government Open Data Licence – India) for 4 ports: all years match. data.gov.in has Chennai, Visakhapatnam and JNPA only up to 2020-21 or earlier, so the Ministry table is the one used. Container numbers are left out (the PDF's container tables did not come out readable). |
| **Press Information Bureau (PIB)** Hindi releases | Official Hindi names of the 12 major ports ("… बंदरगाह", release of 21 Jul 2026, PRID=2287144), Haldia (PRID=2017224) and Vizhinjam (PRID=2126094). | Names are facts; each is credited with a link on the card (Hindi view). |

## Not checked yet

| Source | Why |
|---|---|
| **US NGA World Port Index** (Pub 150) | Its website (msi.nga.mil) returned "503 Service Unavailable" on every page, three times on 28 December 2026, so its terms could not be read. nga.mil's general privacy page says information on the site may be copied unless stated otherwise, with credit requested, but that page is not about the World Port Index. Not used until its own page can be read. |
| **Indian Ports Association** (ipa.nic.in) | Site did not respond (connection timed out, again on 28 Dec 2026). |
| **Directorate General of Lighthouses and Lightships** (dgll.nic.in) | Every page returned 503 or timed out on 28 Dec 2026, so no official lighthouse list or terms could be read. Lighthouses come from OpenStreetMap instead (India has 205 lighthouses per the Ministry; our filtered OSM list has 186). |
| **Department of Fisheries** (dof.gov.in) | Its policy page asks for permission by email before reuse, and no harbour list with positions was found. Extra fishing harbours come from OpenStreetMap. |
| **INCOIS directly** (incois.gov.in: high wave, swell surge and tsunami bulletins) | Its copyright, terms and disclaimer pages gave "404 Not Found", the home page and SARAT page came back empty to our reader, and tsunami.incois.gov.in has a broken security certificate. So its own terms could not be read. INCOIS alerts that reach **SACHET** are used from there (see above). |
| **IMD directly** (mausam.imd.gov.in, rsmcnewdelhi.imd.gov.in: cyclone bulletins and port warning signals) | The IMD site has only a Disclaimer page (no copyright or reuse terms), the cyclone bulletins load by script, and the RSMC New Delhi site refuses automated readers (403). Port warning signals ("Signal III at Paradip") are only inside bulletins. Not used. IMD alerts that reach **SACHET** are used from there. IMD also links a CAP feed on a cloud server (cap-sources.s3.amazonaws.com/in-imd-en/rss.xml); its terms were not checked. |

## Hindi names

The Ministry's Hindi page (https://shipmin.gov.in/hi/content/पोर्ट्स, updated 20 December 2022) is older than the English one: it still uses the old "Port Trust" (पत्तन न्यास) names, lists only 11 ports, and uses old names for Kandla and Kolkata. So we do **not** copy those names as the current official names. Instead, the 12 major ports, Haldia and Vizhinjam use the names in PIB Hindi releases (see "Can use"), exactly as written; other ports keep OpenStreetMap's `name:hi` where there is one, otherwise the card shows the English name. Port authorities' own sites often say "पत्तन प्राधिकरण"; we follow PIB's one style ("बंदरगाह") for all major ports.

## Not used

| Source | Reason |
|---|---|
| Live ship-tracking sites (MarineTraffic, VesselFinder and others) | Paid, and their terms forbid reuse. Also not what this layer is for. |
| Live AIS ship positions | Not offered under open terms for India; the layer shows past port visits (Global Fishing Watch) instead. |
| MET Norway Oceanforecast | Covers only north-western Europe (https://api.met.no/weatherapi/oceanforecast/2.0/documentation). |

## How the port parts are worked out (our own work, said so on the site)

- **Alerts for a port:** an alert counts for a port when the port's district (from our district map) is one of the alert's districts, or the port lies inside the alert's polygon or circle. The text is never changed.
- **Sea state word:** from the wave height, by the WMO sea state table (code 3700: calm, smooth, slight, moderate, rough, very rough, high, very high, phenomenal).
- **Highest wave in the next 24 hours:** picked by us from Open-Meteo's hourly forecast.
- **48-hour charts:** Open-Meteo's hourly wave height and sea level (with tides) drawn as two small charts. Open-Meteo says its sea level is not accurate near the coast (MeteoFrance SMOC model, about 8 km cells, measured from mean sea level); the card says so and points to official tide tables.
- **Ship visits:** GFW visits inside a box around India, kept only when GFW lists the anchorage under India, and given to our nearest port within 10 km. "Visits in 7 days" counts visits that started in the 7 days up to the newest visit in the data.
- **Cargo change:** the percentage change from the year before, worked out by us from the Ministry's figures.
- **Lighthouses:** OSM features tagged as lighthouses or major lights, kept only with sea-light tags or "light" in the name, in a coastal state or on the islands; two within 300 m count as one.
- **News:** a story on the site is shown on a port's card when its headline or summary names the port (whole words; our own list of names per port in `web/scripts/prepare-ports.mjs`, for example "JNPA", "Nhava Sheva", "Kandla Port"). Plain town names are not used ("Paradip" alone is also a refinery).
