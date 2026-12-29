# Oil and gas sources

Which sources the **Oil & gas** map layer may use for India's offshore oil and gas platforms and fields, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms let a free website show its data without asking for permission.

There is no free live tracking of rigs. The layer shows **fixed locations**, not live positions.

Last checked: 28 December 2026.

## Can be used

| Source | What it has | Terms | Credit we must show |
|---|---|---|---|
| **OpenStreetMap** (OSM), objects tagged `man_made=offshore_platform` | Single platforms as points. Name, operator and ref only where volunteers added them. | Open Database License (ODbL): https://www.openstreetmap.org/copyright . Free use, with credit. If we change or add to the data and share it, the result must also be shared under ODbL. A map image is a "Produced Work". The extracted list behind it (our `oil-gas.json`) must also be available under ODbL. It is public on our site and in our public GitHub repo, so that is met. | "© OpenStreetMap contributors", linked to https://www.openstreetmap.org/copyright , near the map (OSMF attribution guidelines: in a corner of the map or right next to it). |
| **Global Energy Monitor (GEM)**, Global Oil and Gas Extraction Tracker (GOGET), March 2026 release | Oil and gas **fields** with name, operator/owners, status, onshore/offshore, latitude/longitude. Each location is marked "exact" or "approximate". Only fields above about 1 million barrels of oil equivalent a year, or 25 million in reserves. | Creative Commons Attribution 4.0 (CC BY 4.0), shown on GEM's own licence page: https://globalenergymonitor.org/creative-commons-license . Free use, including commercial use, with credit. | "Global Oil and Gas Extraction Tracker, Global Energy Monitor, March 2026 Release" (GEM's recommended citation), with a link. |
| **Directorate General of Hydrocarbons (DGH)**, Government of India | Official names of basins and fields, and news. Its home page links to a "National Data Repository" web map (ndr.dghindia.gov.in), not checked yet. | Copyright policy (https://www.dghindia.gov.in/website-policies?type=page&parentId=2): material "may be reproduced free of charge" if accurate, not misleading, and the source is prominently acknowledged. Linking is allowed without permission, but its pages may not be shown inside a frame. | "Source: Directorate General of Hydrocarbons", with a link. |

## Practical limits

- **OSM download:** we read OSM through the public Overpass API (overpass-api.de). Its rules allow one-off manual queries but discourage websites that query it all the time. So we run **one query by hand** to build a fixed file, and the website never calls Overpass. The Overpass guidance says to stay under about 10,000 requests and 1 GB a day. One query of a few kilobytes is far below that.
- **GEM download:** GEM's form asks for a full name, email address, organisation, sector, how you will use the data (at least 100 characters), and a tick to accept GEM's CC BY 4.0 licence. **The user has to fill it in themselves** (it is personal data). GEM then sends a ZIP file with an `.xls` file in it.
- **GEM locations:** some are "approximate". We keep that flag and show it on the tap card ("approximate location").
- **OSM completeness:** volunteers map platforms from satellite images and sea charts. Names and operators are often missing. How complete the data is will be measured after the one test query (see below).

## Not usable

| Source | Reason |
|---|---|
| **ONGC** website | Terms of Use: all content is ONGC's copyright, personal use only, no copying, and links need ONGC's written consent. Its footer says "All Rights Reserved". We do not copy anything from it. |
| **data.gov.in** (Government Open Data License) | Blocked our tools (HTTP 403), so its datasets and licence page could not be read. Could be checked by hand later. |
| Live rig or ship trackers (AIS feeds, MarineTraffic and similar) | Paid, or their terms ban reuse. The layer shows fixed locations only. |

## How complete the data is

**OpenStreetMap, test query on 28 December 2026** (user's OK; one query to overpass-api.de, 672 bytes; OSM data as of 27 Dec 2026 19:15 UTC). The query asked for `man_made=offshore_platform` or `seamark:type=platform` in the box from 5°N to 25°N and 65°E to 95°E (Arabian Sea and Bay of Bengal).
- It found **only 2 platforms**, both in Mumbai harbour (about 18.865°N, 72.855°E). Neither has a name or operator, and they are probably not oil or gas platforms.
- There were **none** at Mumbai High, in the KG basin, at Cauvery, or anywhere else in India's offshore oil areas.
- Verdict: **far too thin for a layer of single platforms.** (The server identified itself as a new Overpass engine, so a second check on another Overpass server could confirm this result.)

## Used now

**Global Energy Monitor, GOGET, March 2026 release** (the owner's choice on 28 Dec 2026, after the OpenStreetMap check). The owner downloaded it through GEM's form. The file's own "About" sheet confirms CC BY 4.0.
- India has 30 rows. 27 have coordinates: 17 offshore (7 groups of fields, such as Mumbai High, Panna-Mukta, Heera & Neelam, Bassein & Satellite, KG-D6, KG-DWN-98/2 and GK-28/42, plus 10 single fields) and 10 onshore (Gujarat, Assam, Rajasthan, Tamil Nadu, and one approximate point in the Assam/Nagaland area).
- 12 locations are exact and 15 approximate.
- Left out, because they have no coordinates: Nagayalanka, Santhal, Satellite Cluster (KG-D6).
- Production and reserves (added 28 Dec 2026): from the same file's four production and reserves sheets. 19 sites have production figures and 18 have reserves. The year is shown where GEM gives one (field level only; some are old, e.g. 2011). Figures for Nagayalanka and Satellite Cluster (KG-D6) are not shown, because those fields have no coordinates. Reserves are grouped by GEM's own wording, so in-place amounts are never shown as recoverable.
- Only fields above GEM's size threshold are included, so smaller fields are missing. There are no single platforms and no terminals.
- How the file is made: `npm run oilgas` (`web/scripts/prepare-oil-gas.mjs`) writes `web/public/data/oil-gas.json`. Details are in `web/map-source/gem/SOURCE.md`.
- Credit shown under the map and in every card: "Global Energy Monitor, Global Oil and Gas Extraction Tracker (March 2026)", linked, plus "CC BY 4.0". The Sources page lists it too.

Not used: OpenStreetMap (too few platforms) and DGH (see below).

## Checked again on 29 December 2026

- **GEM GOGET:** the project page still names **March 2026** as the latest release, so our data is current. Refresh when GEM publishes a newer one (same form, then `npm run oilgas`).
- **DGH website policy** (https://www.dghindia.gov.in/website-policies?type=page&parentId=2, read in a browser): material "may be reproduced free of charge", accurately, not in a misleading context, with the source "prominently acknowledged"; third-party material excluded; no framing. So DGH text and tables could be used with credit.
- **DGH National Data Repository:** the web map (https://ndr.dghindia.gov.in/webmap/index.html) needs an NDR account. NDR is for investors and operators; registration is not for a news website, and we do not sign up for one. No public list of fields with positions was found on DGH's own pages. Verdict: no extra fields from DGH for now.
- **PPAC** (Petroleum Planning & Analysis Cell, ppac.gov.in): its website policy allows free reproduction only "after taking proper permission by sending a mail" (found by the pipelines session, `docs/gas-pipeline-sources.md`). India's monthly crude oil and gas production figures would need that permission. A draft request for the owner to send is in `docs/ppac-permission-request.md`. Nothing from PPAC is used until a written yes arrives.

## Other data shown in the cards (not from GOGET)

- **Nearest pipeline:** from the pipelines layer's file (`gas-routes.json`, GEM's gas and oil infrastructure trackers, CC BY 4.0). Only an operating pipeline within 50 km is named, with "not necessarily connected to this field".
- **Methane seen from space:** from the Methane plumes layer's file (`methane.json`, UNEP IMEO Eye on Methane, CC BY-NC-SA 4.0). Only oil and gas plume sources within 25 km are counted. The card shows UNEP's credit and licence, and says a plume does not prove which field it came from.
