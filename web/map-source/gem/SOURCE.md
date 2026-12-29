# Oil and gas fields (Global Energy Monitor)

Used by the **Oil & gas** map layer. Full source check: `docs/oil-gas-sources.md`.

- `Global-Oil-and-Gas-Extraction-Tracker-March-2026.xlsx`: the original download. **Not in git** (5.4 MB); kept only on the project owner's computer.
  - From: Global Energy Monitor (GEM), Global Oil and Gas Extraction Tracker (GOGET), March 2026 release: https://globalenergymonitor.org/projects/global-oil-gas-extraction-tracker/
  - Downloaded by the project owner on 28 Dec 2026 through GEM's download form (the form asks for name, email, organisation and intended use).
  - Licence: Creative Commons Attribution 4.0 (CC BY 4.0). The file's own "About" sheet says "Distributed under a Creative Commons Attribution 4.0 International License", and so does GEM's licence page: https://globalenergymonitor.org/creative-commons-license
  - Credit (GEM's recommended citation): "Global Oil and Gas Extraction Tracker, Global Energy Monitor, March 2026 Release".
- `goget-india.csv`: the India rows of the "Field-level main data" and "Project-level main data" sheets, with values unchanged (30 rows; some columns left out). Made by `npm run oilgas`.
- `goget-india-volumes.csv`: the India rows of the four production and reserves sheets (field and project level), with values unchanged (57 rows). Made by `npm run oilgas`.
- `npm run oilgas` (`scripts/prepare-oil-gas.mjs`) writes `public/data/oil-gas.json`. It reads the xlsx if it is here, otherwise the two CSVs.

Production and reserves: the script uses GEM's "converted" amounts (million barrels for oil, million m³ for gas; production per year) and GEM's data year where given (project-level rows have none). Reserves are put in four groups by GEM's own wording: remaining ("remaining reserves", "remaining recoverable reserves"), recoverable ("EUR", "recoverable reserves"), in place ("GIIP", "OIIP", "estimated in place", "initial oil in place", "discovered resources") and probable ("probable reserves", "2P reserves"). GEM's wording stays in the JSON as `gemClass` and shows when you hover over a figure.

What is in it (28 Dec 2026): 27 sites with coordinates, 17 offshore (7 of them "projects", GEM's word for a group of fields such as Mumbai High or KG-D6) and 10 onshore. 12 positions are "exact" and 15 "approximate", as GEM marks them. Each position is about the middle of the field. 3 rows have no coordinates and are left out: Nagayalanka, Santhal, Satellite Cluster (KG-D6).

Limits: GEM lists only fields producing over about 1 million barrels of oil equivalent a year, or with over 25 million in reserves, and only where public data exists. So many smaller Indian fields are missing. There are no single platforms and no terminals.

The state is GEM's own when given. Otherwise it is the state an "exact" point falls in. For offshore sites, it is the nearest coastal state and the distance to its coast. An approximate onshore point with no state from GEM gets no state (Hazarigaon).

To refresh: download the new release from the same page, put the xlsx here, and run `npm run oilgas`. Update the release name in the script's SOURCE and here.

# Gas pipelines and LNG terminals (Global Energy Monitor)

Used by the **Oil & gas pipelines** map layer (with the oil pipelines below). Full source check: `docs/gas-pipeline-sources.md`.

- `ggit/`: the original download (7 files, about 250 MB). **Not in git**; kept only on the project owner's computer. Only two are used: `GEM-GGIT-Gas-Pipelines-2026-10.zip` (its GeoJSON has the routes) and `GEM-GGIT-LNG-Terminals-2026-10 v2.xlsx`. The LNG carrier and ownership files that came with it are not used.
  - From: Global Energy Monitor (GEM), Global Gas Infrastructure Tracker (GGIT), October 2026 release: https://globalenergymonitor.org/projects/global-gas-infrastructure-tracker/
  - Downloaded by the project owner on 28 Dec 2026 through GEM's download form.
  - Licence: CC BY 4.0. Both files' own "Copyright"/"About" sheets say "Distributed under a Creative Commons Attribution 4.0 International License".
  - Credit (GEM's recommended citation): "Global Energy Monitor, Global Gas Infrastructure Tracker, October 2026 release."
- `ggit-india-pipelines.geojson`: the 75 India pipelines from GEM's GeoJSON, some columns left out, values and routes unchanged. Made by `npm run gasroutes`.
- `ggit-india-lng.csv`: the 40 India unit rows (29 terminals) of the "LNG Terminals" sheet, some columns left out, values unchanged.
- `npm run gasroutes` (`scripts/prepare-gas-routes.mjs`) writes `public/data/gas-routes.json` (about 60 KB). It reads the download if it is in `ggit/`, otherwise the two India files.

What is shown (owner's choice, 28 Dec 2026): operating, under construction and proposed. That is 57 pipelines (35 operating, 19 under construction, 3 proposed) and 16 terminals (8 operating, 2 under construction, 6 proposed). Left out: 17 cancelled, shelved or retired pipelines, 13 cancelled terminals, and Ennore-Barshi (proposed, no route in GEM's file).

Limits: GEM marks each route's accuracy (high, medium, low, very low = straight line). Routes are made lighter for the web (rounded to about 100 m; bends under about 300 m dropped). GGIT tracks transmission pipelines, so local city gas distribution pipes are not in it. Terminal positions are "exact" for the 8 operating ones and "approximate" for the rest.

The script also works out which states each mapped route passes through (route points and midpoints tested against our state outlines) and each terminal's state code, for the state pages.

To refresh: download the new release from the same page into `ggit/` and run `npm run gasroutes`. Update the release name in the script's SOURCE and here.

# Power plants (Global Energy Monitor)

Used by the **Power plants** map layer. Full source check: `docs/power-plant-sources.md`.

- `power/`: seven tracker files copied out of GEM's data bundle (`goit/gem-data.zip` on the owner's computer, downloaded through GEM's form on 28 Dec 2026). **Not in git** (about 31 MB). Each file's own "About" sheet says "Distributed under a Creative Commons Attribution 4.0 International License":
  - `Global-Coal-Plant-Tracker-July-2026.xlsx` (sheet "Units"): "Global Energy Monitor, Global Coal Plant Tracker, July 2026 release."
  - `Global Oil and Gas Plant Tracker (GOGPT) - August 2026.xlsx` (sheet "Gas & Oil Units"): "Global Energy Monitor, Global Oil and Gas Plant Tracker, August 2026 release."
  - `Global-Hydropower-Tracker-March-2026.xlsx` (sheet "Data"): "Global Energy Monitor, Global Hydropower Tracker, March 2026 release."
  - `Global-Nuclear-Power-Tracker-August-2026.xlsx` (sheet "Data"): "Global Energy Monitor, Global Nuclear Power Tracker, August 2026 release."
  - `Global-Solar-Power-Tracker-February-2026.xlsx` (sheet "Utility-Scale (1 MW+)"): "Global Solar Power Tracker, Global Energy Monitor, February 2026 release." Rows with a "TZ" ID are from TransitionZero's Solar Asset Mapper (CC BY-NC 4.0); India's are all under 20 MW, so none are kept.
  - `Global-Wind-Power-Tracker-February-2026.xlsx` (sheet "Data"): "Global Energy Monitor, Global Wind Power Tracker, February 2026 release."
  - `Global Bioenergy Power Tracker (GBPT) - v4.xlsx` (sheet "Data"): "Global Energy Monitor, Global Bioenergy Power Tracker, September 2026 release."
  - (`Geothermal-Power-Tracker-March-2026-Final.xlsx` was also copied; it has no plant in India and is not used.)
- `power-india-states.csv`: per state (and `IN` for all India) and fuel: MW working, being built and planned, working plants, and working solar MW from TransitionZero rows. Counts every plant of any size the trackers list, for the state page panel. Made by `npm run powerplants` from the xlsx files; without them the script reads this file back.
- `power-india.csv`: the India unit rows of the plants shown (3,158 rows), with values unchanged and the columns of all seven trackers put under one set of names. Made by `npm run powerplants`.
- `npm run powerplants` (`scripts/prepare-power-plants.mjs`) writes `public/data/powerplants.json`. It reads the seven xlsx files if they are all in `power/`, otherwise the CSV.

What is kept (owner's choice, 28 Dec 2026): units that are operating, under construction or proposed (GEM: announced, pre-permit, permitted, pre-construction), grouped into plants by GEM's location ID; plants of 50 MW or more (all nuclear sites). That is 2,093 plants: coal 294, gas & oil 76, hydro 330, nuclear 15, solar 889, wind 481, bioenergy 8.

How a plant is built from its units: capacity is added up by status (working, being built, planned); its status is "working" if any unit works, else "being built" if any is, else "planned"; owners and operators of all units are listed once each (at most 3, then "+n"); the location is "approximate" if GEM marks any unit so. The state is the one the point falls in, or the nearest within 60 km (coastal and offshore sites).

Limits: each tracker has its own lower limit (coal 30 MW, gas 50 MW, hydro 30 MW, wind 10 MW, solar 1 MW, bioenergy 10 MW). Most wind farm positions (833 of 895 sites) are approximate. Capacity is nameplate, not output.

To refresh: copy the new releases into `power/` and run `npm run powerplants`. Update the release names in the script's TRACKERS and here.

# Oil and LPG pipelines (Global Energy Monitor)

Used by the **Oil & gas pipelines** map layer, next to the gas pipelines above.

- `goit/`: the original download. **Not in git**; kept only on the project owner's computer. The owner downloaded GEM's full data bundle (`gem-data.zip`, 34 trackers, about 295 MB) on 28 Dec 2026 through GEM's download form; only two files were copied out of it: `GEM-GOIT-Oil-NGL-Pipelines-2026-06.xlsx` (its Copyright sheet) and `GEM-GOIT-Oil-NGL-Pipelines-2026-06-corrected.zip` (its GeoJSON has the routes). Nothing else in the bundle is used.
  - From: Global Energy Monitor (GEM), Global Oil Infrastructure Tracker (GOIT), Oil/NGL Pipelines, June 2026 release: https://globalenergymonitor.org/projects/global-oil-infrastructure-tracker/
  - Licence: CC BY 4.0. The spreadsheet's own "Copyright" sheet says "Distributed under a Creative Commons Attribution 4.0 International License".
  - Credit (GEM's recommended citation): "Global Oil Infrastructure Tracker - Oil/NGL Pipelines - June 2026 release."
- `goit-india-pipelines.geojson`: the 24 India pipelines from GEM's GeoJSON, some columns left out, values and routes unchanged. Made by `npm run gasroutes`.

What is shown (same rule as gas): operating, under construction and proposed. That is 22 pipelines: 11 crude oil and 11 NGL (all of India's NGL lines are LPG lines). Left out: 1 cancelled, 1 retired.

Limits: route accuracy is "medium" for most and "low" for some. GOIT tracks crude oil and NGL pipelines; pipelines for refined products (petrol, diesel) are not in it.

# Steel, cement and chemical plants (Global Energy Monitor)

Used by the **Heavy industry** map layer. Full source check: `docs/industry-sources.md`.

- `industry/`: three files copied out of GEM's full data bundle (`gem-data.zip`, which the project owner downloaded through GEM's download form on 28 Dec 2026; see the oil pipelines section above). **Not in git**; kept only on the project owner's computer:
  - `Plant-level data - Global Iron and Steel Tracker - December 2026 (V1).xlsx`: https://globalenergymonitor.org/projects/global-iron-steel-tracker
  - `Plant-level data - Global Cement and Concrete Tracker - July 2026 - Standard Copy V1.xlsx`: https://globalenergymonitor.org/projects/global-cement-concrete-tracker
  - `Plant-level-data-Global-Chemicals-Tracker-November-2026-V1.xlsx`: https://globalenergymonitor.org/projects/global-chemicals-tracker
  - `Global Iron Ore Mines Tracker - September 2026 - Standard Copy (V1).xlsx`: https://globalenergymonitor.org/projects/global-iron-ore-mines-tracker (Iron ore mines layer, from 29 Dec 2026)
  - Licence: CC BY 4.0. Each file's own "About" sheet says "Distributed under a Creative Commons Attribution 4.0 International License".
  - Credits (GEM's recommended citations): "Global Energy Monitor, Global Iron and Steel Tracker, December 2026 (V1) release."; "Global Energy Monitor, Global Cement and Concrete Tracker, July 2026 (V1) release"; "Global Energy Monitor, Global Chemicals Tracker, November 2026 (V1) release."
- `gist-india-plants.csv` (113 rows) and `gist-india-capacities.csv` (196 rows): India rows of the steel file's "Plant data" and "Plant capacities and status" sheets.
- `gcct-india.csv` (343 rows): India rows of the cement file's "Final data" sheet.
- `giomt-india.csv` (252 rows): India rows of the iron ore file's "Main Data" sheet.
- `gct-india-plants.csv` (130 rows) and `gct-india-capacities.csv` (207 rows): India rows of the chemicals file's "Plant Data" sheet, and the "Chemical Capacities" rows of those plants.
- All CSVs keep some columns only, values unchanged. Made by `npm run industry`.
- `npm run industry` (`scripts/prepare-industry.mjs`) writes `public/data/industry.json` (about 280 KB, fetched when the layer is switched on or a state page opens; it also adds power plants within 3 km from `public/data/powerplants.json`, so run `npm run powerplants` first after a power refresh). It reads the xlsx files if they are in `industry/`, otherwise the five CSVs.

What is shown (owner's choice, 28 Dec 2026): operating, under construction and announced plants. That is 566: steel 107, cement 330, chemicals 129. Left out: 6 cancelled steel plants; 10 mothballed, 2 retired and 1 cancelled cement plants; 1 retired chemical plant.

How the script reads GEM's data:
- Steel status is kept per capacity row (one row per furnace group and status). A plant shows its most advanced status (working, else being built, else planned); GEM's "operating pre-retirement" counts as working. A plant with only cancelled or mothballed rows is left out. Capacities are added up per status and turned from thousand to million tonnes a year.
- Chemicals capacity marked "developing" by GEM counts as planned (GEM's word is kept in the JSON as `gemStatus`).
- GEM's "unknown", "N/A" and blank values are dropped. Start years are read from years, "YYYY-MM" dates and Excel day numbers.
- The state is the one the point falls in on our state outlines; for coastal plants just outside the outline, GEM's own state name is used.
- The marker size comes from capacity: steel (working, else being built, else planned), cement capacity, or the chemical plant's total product capacity.

Limits: the steel tracker includes only plants of 0.5 million tonnes a year or more. Locations are "exact" or "approximate" as GEM marks them (chemicals: 75 of 129 approximate, mostly announced plans). Capacity is what a plant can make, not what it makes.

Iron ore mines (same script, 29 Dec 2026): it also writes `public/data/iron-ore.json` (about 76 KB) for the **Iron ore mines** layer. Shown (owner's choice): working and proposed mines, 243 (229 working, 14 proposed); 9 mothballed left out. Output is the latest yearly production GEM lists (years differ between mines), design capacity, reserves and resources are turned from thousand to million tonnes. The state is GEM's own state name; when GEM's point lies more than about 10 km outside that state (2 mines: Rungta Chandiposhi, Bagoli), the mine is listed on its state page but not drawn on the map. Steel plants name their mines with GEM asset IDs, which link plants and mines exactly (43 links).

To refresh: copy the new release's plant-level files into `industry/` and run `npm run industry`. Update the release names in the script's SOURCES and here.
# Coal mines and coal terminals (Global Energy Monitor)

Used by the **Coal mines & terminals** map layer. Full source check: `docs/coal-sources.md`.

- `coal/`: the two original files. **Not in git**; kept only on the project owner's computer. They were copied on 28 Dec 2026 out of GEM's full data bundle (`goit/gem-data.zip`), which the owner downloaded through GEM's download form for the oil pipelines layer. No new download was made.
  - `Global Coal Mine Tracker, August 2026.xlsx`: Global Energy Monitor (GEM), Global Coal Mine Tracker (GCMT), August 2026 release: https://globalenergymonitor.org/projects/global-coal-mine-tracker/ . Licence: CC BY 4.0; the file's own README sheet says "Distributed under a Creative Commons Attribution 4.0 International License". Credit (GEM's recommended citation): "Global Energy Monitor, Global Coal Mine Tracker, August 2026 release."
  - `Global-Coal-Terminals-Tracker-December-2024.xlsx`: GEM, Global Coal Terminals Tracker (GCTT), December 2024 release: https://globalenergymonitor.org/projects/global-coal-terminals-tracker/ . Licence: CC BY 4.0 (the file's About sheet, same words). Credit: "Global Energy Monitor, Global Coal Terminals Tracker, December 2024 release."
- `gcmt-india.csv`: the 552 India rows of the "Non-closed mines" sheet, some columns left out, values unchanged. Made by `npm run coal`.
- `gctt-india.csv`: the 61 India rows (terminal parts) of the "Terminals" sheet, some columns left out, values unchanged.
- `npm run coal` (`scripts/prepare-coal.mjs`) writes `public/data/coal.json`. It reads the xlsx files if they are in `coal/`, otherwise the two CSVs.

What is shown (same rule as the pipelines layer, owner's choice 28 Dec 2026): operating, under construction and proposed. That is 489 mines (366 operating, 123 proposed; GEM's "proposed" includes 18 mines whose status detail is "Construction", shown as "being built") and 39 terminals (32 operating, 3 under construction, 4 proposed; parts grouped by GEM's terminal ID). Left out: 50 mothballed, 10 shelved and 3 cancelled mines (closed mines are on a separate sheet and not read), and cancelled, shelved and retired terminal parts.

Limits: only mines and terminals of about 1 million tonnes a year or more. 345 of the 489 mine positions are "exact", the rest "approximate". Production is GEM's figure for the year it gives (mostly 2024). The terminals release is from December 2024. GEM's values are kept even where they look odd (for example "Kakinada Coal Terminal" is placed at Paradip Port, as in GEM's file).

To refresh: download the new releases from the same pages into `coal/` and run `npm run coal`. Update the release names in the script's SOURCE and here.

Since 29 Dec 2026 `prepare-coal.mjs` also writes `fields` (coalfields of 3 or more mines, for the badges when zoomed out; each mine's `f` points to its coalfield) and `plant` on mines whose main buyer matches a coal plant in `public/data/powerplants.json` (run `npm run powerplants` first).
