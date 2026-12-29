# Coal mine and coal terminal sources

Which sources the **Coal mines & terminals** map layer may use, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms let a free website show its data without asking for permission.

There is no free live data on coal output by mine. The layer shows **fixed places** with the latest yearly figures the source gives, not live production.

Last checked: 28 December 2026.

## Can be used

| Source | What it has | Terms | Credit we must show |
|---|---|---|---|
| **Global Energy Monitor (GEM)**, Global Coal Mine Tracker (GCMT), August 2026 release | Coal mines of 1 million tonnes a year or more (smaller ones "at discretion"), operating, proposed, mothballed, shelved and cancelled, plus a separate sheet of mines closed since 2015. Per mine: name, owner and parent company, status, capacity and production (million tonnes a year) with the year, surface or underground, coal type and grade, coalfield, district, state, latitude/longitude marked "Exact" or "Approximate", workforce, reserves, main buyer, GEM.wiki page. | The file's own README sheet: "Distributed under a Creative Commons Attribution 4.0 International License". GEM's licence page (https://globalenergymonitor.org/creative-commons-license) is the full text of **CC BY 4.0**: free use, including commercial use, with credit. (The tracker web page itself only says "© 2026 Global Energy Monitor All Rights Reserved" in its footer, about the website; the licence of the data is the one in the file.) | "Global Energy Monitor, Global Coal Mine Tracker, August 2026 release" (GEM's recommended citation, in the file and on the tracker page), with a link, plus "CC BY 4.0". |
| **GEM, Global Coal Terminals Tracker (GCTT)**, December 2024 release | Coal terminals of 1 million tonnes a year or more at ports: terminal and port name, owner, status, capacity (million tonnes), coal only or "all cargo", imports or exports, start year, place, state, latitude/longitude ("Exact" or "Approximate"), where the coal comes from. | The file's own About sheet: "Distributed under a Creative Commons Attribution 4.0 International License". Same licence page as above. | "Global Energy Monitor, Global Coal Terminals Tracker, December 2024 release" (GEM's recommended citation), with a link, plus "CC BY 4.0". |
| **Coal Controller's Organisation** (Ministry of Coal), coalcontroller.gov.in | Official coal statistics (Coal Directory of India, Provisional Coal Statistics, a dashboard). No mine list with positions found on the pages read. | Copyright policy (https://coalcontroller.gov.in/website-policy): material "may be reproduced free of charge" without specific permission, if the source is prominently acknowledged; third-party material excepted. | "Source: Coal Controller's Organisation, Ministry of Coal", with a link. Used since 29 Dec 2026 for official state production on state pages (from 30 Dec also ten years by state, company output on mine cards and imports by port on terminal cards, all from the same PDF) (credit line "Official figures: Coal Controller's Organisation, Ministry of Coal, Coal Directory of India 2024-25", with a link). Policy read again on 29 Dec 2026 (page last updated 13 Oct 2026): still "may be reproduced free of charge in any format or media without requiring specific permission", source prominently acknowledged, not misleading; third-party material excepted. State-wise production is only in PDFs: newest is Coal Directory of India 2024-25 (14.3 MB, dated 13 Nov 2025); Provisional Coal Statistics stopped after 2021-22. No HTML table found. Downloaded with the owner's OK on 29 Dec 2026 (14,995,903 bytes; not in git); figures typed from Statement 3.2 (PDF page 71), Table 3.9 (page 83) and Table 3.10 (page 85) into `web/map-source/cco/state-production.json`. |

## Practical limits

- **No new download was needed.** The project owner downloaded GEM's full data bundle (`gem-data.zip`, 34 trackers) through GEM's download form on 28 Dec 2026 for the oil pipelines layer. Both coal files were already in it: `Global Coal Mine Tracker, August 2026.xlsx` (3.1 MB) and `Global-Coal-Terminals-Tracker-December-2024.xlsx` (0.2 MB). They were copied out of that zip on this computer into `web/map-source/gem/coal/`, which is **not in git**.
- **GEM locations:** each mine and terminal is marked "Exact" or "Approximate". We keep that and show it on the tap card.
- **Terminals data is older:** the coal terminals tracker is the December 2024 release (GEM's latest). Statuses and capacities may have changed since; the card says which release it is.
- **Size threshold:** only mines and terminals of about 1 million tonnes a year or more, so many small mines are missing.
- **Many mines are close together** (149 in Jharkhand alone, mostly in the Jharia, Bokaro and Karanpura coalfields). At the full-India view the map can only show the biggest; the rest appear as you zoom in.

## Not usable

| Source | Reason |
|---|---|
| **Ministry of Coal**, coal.gov.in | Website Policy (https://coal.gov.in/website-policy, updated 24.12.2026): contents "may not be reproduced partially or fully, without due permission". It even asks for prior permission before linking to the site. Not used, and not linked. |
| **Coal India Ltd**, coalindia.in | Disclaimer (https://www.coalindia.in/disclaimer): copyright stays with CIL, and content may not be shown "in any form" without CIL's prior written approval. Not used. |
| **data.gov.in** (Government Open Data License) | Blocked our tools (HTTP 403) on the licence page and the search page, so no dataset or licence could be read. Not tried again (rule: never get around a block). Could be checked by hand later. |
| GEM **Coal Mine Boundaries and Methane Sources** (in the same bundle) | Mine outlines for 250 mines worldwide (methane work). Not needed for markers; could be looked at later. |

## Used now

**GEM Global Coal Mine Tracker (August 2026) and Global Coal Terminals Tracker (December 2024).** Both files' own README/About sheets confirm CC BY 4.0.

- **Shown (same rule as the pipelines layer, the owner's choice on 28 Dec 2026): operating, under construction and proposed.** GEM's mine tracker has no separate "under construction" status: its "Proposed" includes mines being built (the status detail says which). Left out: mothballed, shelved, cancelled and closed mines; cancelled, shelved and retired terminal parts.
- How the file is made: `npm run coal` (`web/scripts/prepare-coal.mjs`) writes `web/public/data/coal.json`. Details and counts are in `web/map-source/gem/SOURCE.md`.
- Credit shown under the map and in every card: the tracker's name and release, linked, plus "CC BY 4.0". The Sources page lists both.

## Other data used by the layer (29 Dec 2026)

- **Power plants** (`public/data/powerplants.json`, GEM trackers, CC BY 4.0, made by `npm run powerplants`): `prepare-coal.mjs` matches each mine's main buyer to a coal plant by name (same name without words like "Super Thermal Power Station": any distance; one name starting with the other: within 300 km). 39 of 52 named buyers are found; steel and cement plants and a few spellings are not.
- **Methane plumes** (`public/data/methane.json`, UNEP IMEO, CC BY-NC-SA 4.0, the methane plumes layer's file): the mine card lists a coal-sector source the satellites saw within 5 km, with the UNEP IMEO credit and licence. The site is non-commercial, as that licence needs.
