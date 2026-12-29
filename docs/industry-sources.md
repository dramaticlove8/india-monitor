# Heavy industry sources

Which sources the **Heavy industry** map layer may use for India's big steel, cement and chemical plants, and why. Every source's terms were read on its own pages and in the downloaded files (rule 6). A source is used only if its terms let a free website show its data without asking for permission.

There is no free live data on plant output. The layer shows **fixed plant locations** with GEM's capacity, owner and status, not live production.

Last checked: 28 December 2026.

## Can be used

| Source | What it has | Terms | Credit we must show |
|---|---|---|---|
| **Global Energy Monitor (GEM)**, Global Iron and Steel Tracker (GIST), December 2026 (V1) release. Page: https://globalenergymonitor.org/projects/global-iron-steel-tracker | Iron and steel plants of **0.5 million tonnes a year or more**: name, owner, parent, state ownership, place, coordinates ("exact" or "approximate"), start year, main furnaces (BF, BOF, EAF, DRI, IF), products, workforce, and capacity by status (operating, under construction, announced…) in thousand tonnes a year. Worldwide 1,293 plants; **India 113**. | The file's own "About" sheet: "Distributed under a Creative Commons Attribution 4.0 International License." GEM's licence page (https://globalenergymonitor.org/creative-commons-license) is the full CC BY 4.0 text. | "Global Energy Monitor, Global Iron and Steel Tracker, December 2026 (V1) release." (GEM's recommended citation), with a link, plus "CC BY 4.0". |
| **GEM, Global Cement and Concrete Tracker (GCCT)**, July 2026 (V1) release. Page: https://globalenergymonitor.org/projects/global-cement-concrete-tracker | Cement plants that operate, or were planned or being built since 2018: name, owner, parent, place, coordinates (exact/approximate), cement and clinker capacity (million tonnes a year), 2024-25 production where known, plant type (integrated, grinding, clinker only), kilns, start year, status. Worldwide 3,884 plants; **India 343**. GCCT is GEM's own tracker (it lists Oxford's Spatial Finance Initiative plant IDs as a cross-reference column only; we do not use that column). | Same: the "About" sheet says "Distributed under a Creative Commons Attribution 4.0 International License." | "Global Energy Monitor, Global Cement and Concrete Tracker, July 2026 (V1) release", with a link, plus "CC BY 4.0". |
| **GEM, Global Chemicals Tracker (GCT)**, November 2026 (V1) release. Page: https://globalenergymonitor.org/projects/global-chemicals-tracker | Primary chemical plants (ammonia, methanol, ethylene, propylene, butadiene, benzene, toluene, xylene): name, owner, parent, place, coordinates (exact/approximate), status, start year, plant type, products, feedstock, and capacity per product and status (thousand tonnes a year). **India 130**, many of them announced green ammonia plans. | Same: the "About" sheet says "Distributed under a Creative Commons Attribution 4.0 International License." | "Global Energy Monitor, Global Chemicals Tracker, November 2026 (V1) release.", with a link, plus "CC BY 4.0". |
| GEM, Global Iron Ore Mines Tracker, September 2026 (V1) release | Iron ore mines (India 252). | CC BY 4.0 (file's "About" sheet). | Not used now (owner's choice, 28 Dec 2026: mines are not plants; could go into a later mining layer). |

GEM's web pages for these trackers do not name the licence; it is stated in each downloaded file's "About" sheet (checked for all four files above). Not every GEM tracker is CC BY (the solar tracker is CC BY-NC), so each file was checked on its own.

## Practical limits

- **No new download was needed.** The project owner had already downloaded GEM's full data bundle (`gem-data.zip`, 34 trackers) through GEM's download form on 28 December 2026 (for the oil pipelines). The steel, cement and chemicals files were copied out of that zip. They stay out of git (`web/map-source/gem/industry/`, about 3 MB); only India rows are kept in the repo as CSVs.
- **Locations:** GEM marks each one "exact" or "approximate". The card says which. Steel: 22 of 107 shown are approximate; cement 17 of 330; chemicals 75 of 129 (mostly announced plans, placed at the town or port).
- **Status:** steel status is kept per furnace group, so a plant can have working and planned capacity at once. The map shows the plant's most advanced status; the card lists capacity by status.
- **Size threshold:** the steel tracker leaves out plants under 0.5 million tonnes a year, so many small induction-furnace mills are missing. Cement and chemicals have no size threshold but cover only plants GEM could document.
- **Capacity is not output.** The card says so.

## Other sources (not checked)

GEM's trackers already give positions, capacity, owner and status under CC BY 4.0, so other sources were not needed for this first version. Government plant lists (Ministry of Steel, cement and fertiliser departments), company websites and OpenStreetMap were **not** checked; each would need its terms read on its own pages before any use.

## Used now

Owner's choices on 28 December 2026: **steel, cement and chemicals** (iron ore mines left out); **operating, under construction and announced** plants (cancelled, retired and mothballed left out).

- Shown: 566 plants. Steel 107 (77 working, 6 being built, 24 planned; 6 cancelled left out). Cement 330 (313 working, 8 being built, 9 planned; 10 mothballed, 2 retired, 1 cancelled left out). Chemicals 129 (52 working, 11 being built, 66 planned; 1 retired left out).
- Added by India Monitor (29 Dec 2026), from our own files, not from GEM: power plants within 3 km (from `powerplants.json`, GEM's power trackers) and, in the card, satellite heat within 1.5 km in the last 48 hours (from `fires.json`, NASA FIRMS). Both are labelled with their source.
- How the file is made: `npm run industry` (`web/scripts/prepare-industry.mjs`) writes `web/public/data/industry.json`. Details are in `web/map-source/gem/SOURCE.md`.
- Credit shown under the map (all three trackers) and in every card (the plant's own tracker): GEM, tracker name and release, linked, plus "CC BY 4.0". The Sources page lists all three.

## Iron ore mines (added 29 Dec 2026)

- Source: Global Energy Monitor, **Global Iron Ore Mines Tracker**, September 2026 (V1) release, from the same GEM bundle (already on the owner's computer; no new download). Its "About" sheet says "Distributed under a Creative Commons Attribution 4.0 International License" and gives the citation "Global Energy Monitor, Global Iron Ore Mines Tracker, September 2026 (V1) release."
- Owner's choices: its own layer "Iron ore mines"; working and proposed mines shown (243), mothballed left out (9).
- Credit under the map and in every card: GEM, tracker name and release, linked, plus "CC BY 4.0". Listed on the Sources page.
