# Road and highway sources

Which sources the "Roads and highways" map layer may use, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms let a free website show its data without asking for permission.

Last checked: 28 December 2026.

**Short answer:** the highway lines can come from **OpenStreetMap** (free, with credit and a share-alike note). **No usable source for live road closures or works was found**, so the layer shows mapped roads only, not traffic or closures.

## Can be used

| Source | What it has | Terms | Credit we must show |
|---|---|---|---|
| **OpenStreetMap** (OSM), roads tagged `highway=motorway` (expressways) and `highway=trunk` with an NH number in `ref` | Mapped lines of India's national highways and expressways, drawn by volunteers from GPS traces and imagery. Usually has the road number (`ref`, e.g. "NH 44"), often a name (`name`, sometimes `name:hi`). Not an official list: some numbers are missing or old. | Open Database License (ODbL 1.0), https://www.openstreetmap.org/copyright : credit OpenStreetMap and make clear the data is under ODbL. **Share-alike:** a data file built from OSM (our `roads.json`) is a database, not a "Produced Work", so it must also be offered under ODbL (https://osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline). Our repository and site are public, so the file is offered as it is, with a `licence` field and a README note. | "© OpenStreetMap contributors" linked to https://www.openstreetmap.org/copyright , in a corner of the map or right next to it (OSMF attribution guidelines, https://osmfoundation.org/wiki/Licence/Attribution_Guidelines), plus "ODbL" linked to https://opendatacommons.org/licenses/odbl/1-0/ . |
| **Natural Earth** 10m Roads (version 5.0.0) | Coarse world roads. Outside North America it has only a few fields, and no Indian NH numbers were found on its page. | Public domain; credit not needed (https://www.naturalearthdata.com/about/terms-of-use/). | None needed ("Made with Natural Earth" is optional). |

Natural Earth is allowed but **not used**: it has no road numbers for India, so the tap card could not say which highway a line is.

How OSM may be read: the public Overpass server is for small one-off queries, not for websites that call it all the time ("strongly discouraged" for sites that only use OSM data; about 10,000 requests and 1 GB a day at most, https://wiki.openstreetmap.org/wiki/Overpass_API). So, like the ports layer, we query it **a few times, by hand, with the user's OK**, keep the raw answer out of git, and the site only reads our own small static file. No calls from visitors' browsers. Geofabrik's India extract (https://download.geofabrik.de/asia/india.html, ODbL) is 1.6 GB, so it is not needed for a few road types.

## Not usable

| Source | Reason |
|---|---|
| **NHAI** (National Highways Authority of India), nhai.gov.in | Copyright policy (https://nhai.gov.in/#/copyright-policy, read in Hindi): its content may not be reproduced in part or in full without NHAI's permission. Its "NH projects in GIS view" (datalakeg.nhai.gov.in) and the "NH disaster portal" (on Bhuvan) are covered by that, or by Bhuvan's terms (not readable by our tools). We may **link** to NHAI pages. |
| **MoRTH** (Ministry of Road Transport and Highways), morth.nic.in | Its copyright page loads as an empty shell for our tools, so the terms could not be read. Its NH lists are tables and PDF maps, not route lines. Not used. |
| **Bhuvan** (ISRO/NRSC), bhuvan.nrsc.gov.in | Has road layers, but the site is built in the browser and no reuse terms could be read. Not used without clear terms. |
| **data.gov.in** (Government Open Data License – India) | Searched for "national highways" in a normal browser on 28 Dec 2026: only tables (NH length by state, highways built per year, accidents, toll fees, old NHAI project lists). **No route lines and no closure feed.** **Used since 29 Dec 2026 for the state panel:** "State/UT-wise Details of Length of National Highways (NHs) in the Country as on 30-06-2024" (Ministry of Road Transport and Highways, Rajya Sabha unstarred question 271, 24 July 2024; 37 rows). GODL read on data.gov.in/Godl on 29 Dec 2026: worldwide, royalty-free use, including adapted and commercial use, with an attribution statement in its own template (provider, year, data name, repository, date of publication, URL, licence and its URL); no suggestion of endorsement. We show that statement under the panel. **Also used (29 Dec 2026):** "Year-wise Details of Constructed National Highways Length from 2014-15 to 2023-24" (Rajya Sabha unstarred question 2982, 26 March 2025; all 10 rows copied from the portal's preview, no download) for the chart in the key, and NCRB's "State/UTs/City-wise Number of Cases Reported and Persons Injured & Died due to Traffic Accidents during 2022" (ADSI 2022) for the state panel's accidents row. The CSV is downloaded by hand (the portal's download form has a CAPTCHA; the public sample API key was rate-limited). |
| Live closures, diversions, road works | No open feed found from NHAI, MoRTH, data.gov.in or state governments. Traffic police and NHAI posts on social media are not open data. The layer says "mapped roads, not live traffic". |

## Used now

**OpenStreetMap**, read on 28 December 2026 with the user's OK (OSM data as of 28 Dec 2026, 15:41 UTC):

- One count query (500 bytes), then 8 area queries over India for `highway=motorway` and `highway=trunk` (only number, name, Hindi name, road type and line kept by the server), plus one query for national highway routes (`route=road`, `network=IN:NH*`). About 150 MB in all, under Overpass's daily limit. Kept on the owner's computer in `web/map-source/roads/raw/`, not in git.
- 163,437 road pieces read. Kept: expressway (motorway) pieces with a name or number, and trunk roads with an NH number. Left out: 12,598 unnumbered pieces and 289 outside our India outline.
- Result: `web/public/data/roads.json` (about 135 KB: 40 expressways of 30 km or more, 81 main NHs) and `web/public/data/roads-spurs.json` (about 180 KB: 549 NH spurs, 42 short expressway pieces such as city flyovers).
- How: `npm run roads` (`web/scripts/prepare-roads.mjs`). Lines snapped to a 0.01° grid (about 1 km) and simplified. Details in `web/map-source/roads/SOURCE.md`.
- 29 Dec 2026 (user's OK): one count query (3,139 ways), then one query for roads being built: `highway=construction` with `construction=motorway|trunk`, plus `highway=motorway|trunk` with a `construction` tag (2.5 MB, `raw/construction.json`; OSM data as of 29 Dec 2026, 16:42 UTC). Only true `highway=construction` pieces are shown as being built; open roads with works on them stay normal roads. Result: 104 roads being built (33 of 30 km or more at India zoom), about 6,600 km.
- 29 Dec 2026: the build now reads NH routes whose `ref` is a bare number ("44", "148N") with `network=IN:NH`: 1,048 routes instead of 70. Every one of the 78 main NH routes in OSM is on the map; total mapped NH length about 1.57 lakh km (the government's figure is about 1.46 lakh km; ours is higher because a stretch shared by two numbers counts for both).
- Credit shown under the map and in every card: "© OpenStreetMap contributors" (linked to openstreetmap.org/copyright) and "ODbL 1.0" (linked), plus a line saying our road files are offered under the same licence. The Sources page lists it too.
