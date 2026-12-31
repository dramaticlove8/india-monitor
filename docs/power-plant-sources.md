# Power plant sources

Which sources the **Power plants** map layer may use for India's power stations (coal, gas and oil, hydro, nuclear, solar, wind and bioenergy), and why. Every source's terms were read on its own website or in the downloaded file itself (rule 6). A source is used only if its terms let a free website show its data without asking for permission.

The layer shows **fixed places with their listed capacity**, not live output. There is no free, open, live feed of what each Indian plant is generating.

Last checked: 29 December 2026.

## Can be used

| Source | What it has | Terms | Credit we must show |
|---|---|---|---|
| **Global Energy Monitor (GEM)**, Global Coal Plant Tracker (GCPT), July 2026 release | Coal units of 30 MW or more: plant and unit name, capacity, status, start year, owner and parent, combustion technology, latitude/longitude marked "exact" or "approximate". India: 1,996 unit rows at 662 sites. | The file's own "About" sheet: "Distributed under a Creative Commons Attribution 4.0 International License." GEM's licence page (https://globalenergymonitor.org/creative-commons-license) is the full CC BY 4.0 text. | "Global Energy Monitor, Global Coal Plant Tracker, July 2026 release." |
| **GEM**, Global Oil and Gas Plant Tracker (GOGPT), August 2026 release | Gas- and oil-fired units of 50 MW or more (outside the EU and UK), with fuel, turbine technology, owner, status, location. India: 115 unit rows at 81 sites. | "About" sheet: CC BY 4.0. | "Global Energy Monitor, Global Oil and Gas Plant Tracker, August 2026 release." |
| **GEM**, Global Hydropower Tracker, March 2026 release | Hydro plants of 30 MW or more (pumped storage too), river, owner, operator, status. India: 527 rows (some shared with Nepal or Bhutan). | "About" sheet: CC BY 4.0. | "Global Energy Monitor, Global Hydropower Tracker, March 2026 release." |
| **GEM**, Global Nuclear Power Tracker, August 2026 release | Reactor units with capacity, reactor type, owner, operator, status. India: 77 unit rows at 18 sites. | "About" sheet: CC BY 4.0. | "Global Energy Monitor, Global Nuclear Power Tracker, August 2026 release." |
| **GEM**, Global Solar Power Tracker, February 2026 release | Solar farm phases of 1 MW or more, technology, owner, operator, status. India: 4,467 phase rows. | "About" sheet: CC BY 4.0, **except** rows marked with a "TZ" ID, which came partly or fully from TransitionZero's Solar Asset Mapper (August 2025) and are **CC BY-NC 4.0** (non-commercial only). India has 2,575 such rows. 926 rows have a "WKSL" ID (partly from wiki-solar.org's April 2023 dataset); GEM distributes them in this file under its own CC BY 4.0 notice. | "Global Energy Monitor, Global Solar Power Tracker, February 2026 release", and for TZ rows also "TransitionZero, Solar Asset Mapper, August 2025" with CC BY-NC 4.0. |
| **GEM**, Global Wind Power Tracker, February 2026 release | Wind farm phases of 10 MW or more, onshore/offshore, owner, status. India: 967 rows. | "About" sheet: CC BY 4.0. | "Global Energy Monitor, Global Wind Power Tracker, February 2026 release." |
| **GEM**, Global Bioenergy Power Tracker, September 2026 release (v4) | Bioenergy units (mostly bagasse at sugar mills), 10 MW or more. India: 233 rows. | "About" sheet: CC BY 4.0. | "Global Energy Monitor, Global Bioenergy Power Tracker, September 2026 release." |

| **Climate TRACE**, Emissions Inventory v5.14.0 (December 2026, Zenodo record 25504601), power sector: electricity generation | Monthly estimates of emissions (tonnes CO₂ equivalent, 100-year) and electricity made (MWh) for 611 Indian fossil and biomass power plants, with name, position and capacity. Full months for 2021 to 2025. | Its terms (climatetrace.org/terms) and the "Data Licensing, Schema, and Citation Guide" in the package: all data CC BY 4.0 "unless otherwise noted"; the exceptions are other sectors' country totals (EDGAR, FAOSTAT, CEDS and others), not power plants. Attribute to Climate TRACE and say what was changed. "Climate TRACE" is a registered trademark of WattTime: we use the name only to credit it. | "Climate TRACE (2026), Climate TRACE Emissions Inventory v5.14.0, https://doi.org/10.5281/zenodo.25504601", CC BY 4.0, and our change: monthly figures added up to years, output shown as a share of capacity, matched to GEM plants. |

GEM's Geothermal Power Tracker (March 2026, CC BY 4.0) has no plant in India.

CC BY 4.0 asks us to credit the source, link to the licence, and say if we changed the data. We pick India rows, group units into plants, add up capacity, and round positions; the Sources page and the script say so.

## Practical limits

- **No new download was needed.** All seven files come from GEM's full data bundle (`gem-data.zip`, 34 trackers) that the owner downloaded through GEM's form on 28 Dec 2026 for the oil pipelines layer. They were copied out of that local zip into `web/map-source/gem/power/` (not in git).
- **Thresholds:** each tracker has its own lower limit (coal 30 MW, gas 50 MW, hydro 30 MW, wind 10 MW, solar 1 MW, bioenergy 10 MW), so small plants are missing. The map adds its own limit: only plants of **50 MW or more** (every nuclear site is kept).
- **Locations:** GEM marks each "exact" or "approximate". Most wind farms (833 of 895 sites) are approximate. The tap card says so.
- **Capacity:** GEM's nameplate capacity in MW, not what the plant is producing now.
- **Solar BY-NC rows:** owner's choice on 28 Dec 2026: keep them (India Monitor is free and non-commercial) and credit TransitionZero wherever they are used. In practice **none reach the map**: all 2,575 India TransitionZero rows are small single sites (the largest is 19.9 MW), below our 50 MW limit. So today's `powerplants.json` and `power-india.csv` hold only CC BY 4.0 data. The script still flags such rows (`tz`) and the card and source line add the TransitionZero credit (CC BY-NC 4.0) if a later release or a lower limit brings any in.

## Not usable (for now)

| Source | Reason |
|---|---|
| **Central Electricity Authority (CEA)**, cea.nic.in | Copyright Policy (read 29 Dec 2026, cea.nic.in/api/websitepolicy/pdf/view/en/2): content may be reproduced free of charge, but users "must obtain prior permission by sending an email request" to CEA, must not change its meaning, and must credit CEA. Its Hyperlinking Policy lets other sites link without approval, opening in a new window. Owner's choice (29 Dec 2026): **link only, no email**. The state panel links to CEA's monthly "Installed Capacity" report for official totals (rooftop solar and small plants included). Its numbers are not copied. Live plant-wise generation (CEA's National Power Portal) is under the same policy, so there is no live output either. |
| **data.gov.in** (Government Open Data License - India) | The licence page returned HTTP 403 to our tools, so its terms could not be read. Not used; could be checked by hand later. |
| Live generation data (grid operators' plant-wise output) | Not published openly as reusable data for India. |

## Used now

GEM's seven trackers above (owner's choice, 28 Dec 2026: include the TransitionZero solar rows; show operating, under construction and proposed).

- Statuses shown: operating; under construction; proposed (GEM's "announced", "pre-permit", "permitted" and "pre-construction"). Left out: cancelled, shelved, retired and mothballed.
- Units are grouped into one marker per plant (GEM's location ID). The card shows the capacity working, being built and proposed, the owner, start year, technology and how exact the location is.
- How the file is made: `npm run powerplants` (`web/scripts/prepare-power-plants.mjs`) writes `web/public/data/powerplants.json`. Details are in `web/map-source/gem/SOURCE.md`.
- What is in it (28 Dec 2026): 2,093 plants: coal 294, gas & oil 76, hydro 330, nuclear 15, solar 889, wind 481, bioenergy 8. Of these, 1,197 are working, 492 being built and 404 planned.
- State page panel (29 Dec 2026): per-state totals of every plant the trackers list, of any size (`states` in the JSON, from `web/map-source/gem/power-india-states.csv`). Solar totals here do include TransitionZero rows (all India: 15,558 MW working), so the panel adds the TransitionZero credit and CC BY-NC 4.0 wherever a state has any, as the owner agreed.
- CO₂ (29 Dec 2026): Climate TRACE's India package (`IND.zip`, 154 MB, file of 26 Aug 2026, v5.10.0), downloaded with the owner's OK into `web/map-source/climatetrace/raw/` (not in git). The script keeps the 612 power plants with their 2025 total in `web/map-source/climatetrace/power-india-co2.csv` and matches them to GEM plants (same fuel; capacity 0.6 to 1.5 times; similar name within 15 km or place within 1.5 km). Cards show the figure only where a match is sure (294 plants, 93% of India's power plant CO₂); state panels add up every Climate TRACE plant in the state. Credited on each card that shows a figure, under the map, in the state panel and on the Sources page.
- Climate TRACE update (31 Dec 2026): v5.14.0 from Climate TRACE's Zenodo archive (`power_electricity-generation.zip`, 92.8 MB Parquet, CC BY 4.0 on the record; md5 checked), downloaded with the owner's OK. Climate TRACE's own download server still had v5.10.0. India rows turned into CSV with pyarrow (installed with the owner's OK). Cards now also show output as a share of capacity and a 2021 to 2025 trend. 295 of 611 plants matched to 292 of ours (93% of 1,391 Mt).
- Water stress (WRI Aqueduct 4.0) checked 31 Dec 2026: WRI's FAQ and open data commitment say CC BY 4.0, but one FAQ line asks users to register first, and the download page has a name-and-email form (zip of 261.5 MB, 2023). Owner's choice: skip it for now.
- Release check: `npm run powerplants:check` and a weekly GitHub job (`.github/workflows/power-releases.yml`) compare each GEM tracker page's "most recent release" and Zenodo's newest Climate TRACE version with what we use. GEM's robots.txt allows its /projects/ pages; Zenodo gets one API request for the version details.
- Credit shown under the map and in every card: the GEM tracker for that fuel, linked, plus "CC BY 4.0" (and TransitionZero, CC BY-NC 4.0, on any solar card that uses its rows; none today). The Sources page lists all of them.
