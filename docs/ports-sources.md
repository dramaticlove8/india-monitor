# Ports sources

Which sources the Ports map layer may use, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms allow a free public website to show its data with credit. We never get around a block, and we never fill in a value from memory.

The layer shows **fixed points** (where each port is, what kind it is, who runs it). It does not show live ships.

Last checked: 28 December 2026.

## Can use

| Source | What it gives | Terms (read on its own site) |
|---|---|---|
| **Ministry of Ports, Shipping and Waterways** (official) — Ports Wing page: https://shipmin.gov.in/en/division/ports-wing (updated 10 July 2026) | The official list of the **12 operational Major Port Authorities**, with their current official names. The page says there are 14 Major Ports, of which 12 are operational; it does not name the other 2 or give states or coordinates. | Copyright Policy, https://shipmin.gov.in/en/footer/copyrightpolicy : material "may be reproduced free of charge in any format or media without requiring specific permission", if reproduced accurately, not in a misleading context, and "the source must be prominently acknowledged". Third-party material is not covered. No email permission needed. |
| **OpenStreetMap** | Coordinates (and often Hindi names, `name:hi`) of ports and harbours, including minor ports. | Open Database License (ODbL), https://www.openstreetmap.org/copyright : credit "© OpenStreetMap contributors" near the map, linking to openstreetmap.org/copyright, and say the data is under ODbL. **Share-alike:** a data file built from OSM (our `ports.json`) is a database, so it must also be published under ODbL (https://osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline). Our repository is public, so this is easy: the file says so in its `licence` field and the README says so. |

Rules for reading OpenStreetMap automatically: the public Overpass server is meant for one-off queries, not for websites that call it all the time (https://wiki.openstreetmap.org/wiki/Overpass_API). So we query it **once, by hand**, save the result in `web/map-source/ports/`, and the site only reads our own static file. No calls from visitors' browsers.

## Not checked yet

| Source | Why |
|---|---|
| **US NGA World Port Index** (Pub 150) | Its website (msi.nga.mil) returned "503 Service Unavailable" on every page, three times on 28 December 2026, so its terms could not be read. nga.mil's general privacy page says information on the site may be copied unless stated otherwise, with credit requested, but that page is not about the World Port Index. Not used until its own page can be read. |
| **Indian Ports Association** (ipa.nic.in) | Site did not respond (connection timed out). |

## Hindi names

The Ministry's Hindi page (https://shipmin.gov.in/hi/content/पोर्ट्स, updated 20 December 2022) is older than the English one: it still uses the old "Port Trust" (पत्तन न्यास) names, lists only 11 ports, and uses old names for Kandla and Kolkata. So we do **not** copy those names as the current official names. A Hindi name is shown only where a source gives one (for example OpenStreetMap's `name:hi`); otherwise the card shows the English name.

## Not used

| Source | Reason |
|---|---|
| Live ship-tracking sites (MarineTraffic, VesselFinder and others) | Paid, and their terms forbid reuse. Also not what this layer is for. |
