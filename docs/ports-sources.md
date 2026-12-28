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

## Not checked yet

| Source | Why |
|---|---|
| **US NGA World Port Index** (Pub 150) | Its website (msi.nga.mil) returned "503 Service Unavailable" on every page, three times on 28 December 2026, so its terms could not be read. nga.mil's general privacy page says information on the site may be copied unless stated otherwise, with credit requested, but that page is not about the World Port Index. Not used until its own page can be read. |
| **Indian Ports Association** (ipa.nic.in) | Site did not respond (connection timed out). |
| **INCOIS directly** (incois.gov.in: high wave, swell surge and tsunami bulletins) | Its copyright, terms and disclaimer pages gave "404 Not Found", the home page and SARAT page came back empty to our reader, and tsunami.incois.gov.in has a broken security certificate. So its own terms could not be read. INCOIS alerts that reach **SACHET** are used from there (see above). |
| **IMD directly** (mausam.imd.gov.in, rsmcnewdelhi.imd.gov.in: cyclone bulletins and port warning signals) | The IMD site has only a Disclaimer page (no copyright or reuse terms), the cyclone bulletins load by script, and the RSMC New Delhi site refuses automated readers (403). Port warning signals ("Signal III at Paradip") are only inside bulletins. Not used. IMD alerts that reach **SACHET** are used from there. IMD also links a CAP feed on a cloud server (cap-sources.s3.amazonaws.com/in-imd-en/rss.xml); its terms were not checked. |

## Hindi names

The Ministry's Hindi page (https://shipmin.gov.in/hi/content/पोर्ट्स, updated 20 December 2022) is older than the English one: it still uses the old "Port Trust" (पत्तन न्यास) names, lists only 11 ports, and uses old names for Kandla and Kolkata. So we do **not** copy those names as the current official names. A Hindi name is shown only where a source gives one (for example OpenStreetMap's `name:hi`); otherwise the card shows the English name.

## Not used

| Source | Reason |
|---|---|
| Live ship-tracking sites (MarineTraffic, VesselFinder and others) | Paid, and their terms forbid reuse. Also not what this layer is for. |
| MET Norway Oceanforecast | Covers only north-western Europe (https://api.met.no/weatherapi/oceanforecast/2.0/documentation). |

## How the port parts are worked out (our own work, said so on the site)

- **Alerts for a port:** an alert counts for a port when the port's district (from our district map) is one of the alert's districts, or the port lies inside the alert's polygon or circle. The text is never changed.
- **Sea state word:** from the wave height, by the WMO sea state table (code 3700: calm, smooth, slight, moderate, rough, very rough, high, very high, phenomenal).
- **Highest wave in the next 24 hours:** picked by us from Open-Meteo's hourly forecast.
- **News:** a story on the site is shown on a port's card when its headline or summary names the port (whole words; our own list of names per port in `web/scripts/prepare-ports.mjs`, for example "JNPA", "Nhava Sheva", "Kandla Port"). Plain town names are not used ("Paradip" alone is also a refinery).
