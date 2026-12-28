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

# Oil and LPG pipelines (Global Energy Monitor)

Used by the **Oil & gas pipelines** map layer, next to the gas pipelines above.

- `goit/`: the original download. **Not in git**; kept only on the project owner's computer. The owner downloaded GEM's full data bundle (`gem-data.zip`, 34 trackers, about 295 MB) on 28 Dec 2026 through GEM's download form; only two files were copied out of it: `GEM-GOIT-Oil-NGL-Pipelines-2026-06.xlsx` (its Copyright sheet) and `GEM-GOIT-Oil-NGL-Pipelines-2026-06-corrected.zip` (its GeoJSON has the routes). Nothing else in the bundle is used.
  - From: Global Energy Monitor (GEM), Global Oil Infrastructure Tracker (GOIT), Oil/NGL Pipelines, June 2026 release: https://globalenergymonitor.org/projects/global-oil-infrastructure-tracker/
  - Licence: CC BY 4.0. The spreadsheet's own "Copyright" sheet says "Distributed under a Creative Commons Attribution 4.0 International License".
  - Credit (GEM's recommended citation): "Global Oil Infrastructure Tracker - Oil/NGL Pipelines - June 2026 release."
- `goit-india-pipelines.geojson`: the 24 India pipelines from GEM's GeoJSON, some columns left out, values and routes unchanged. Made by `npm run gasroutes`.

What is shown (same rule as gas): operating, under construction and proposed. That is 22 pipelines: 11 crude oil and 11 NGL (all of India's NGL lines are LPG lines). Left out: 1 cancelled, 1 retired.

Limits: route accuracy is "medium" for most and "low" for some. GOIT tracks crude oil and NGL pipelines; pipelines for refined products (petrol, diesel) are not in it.
