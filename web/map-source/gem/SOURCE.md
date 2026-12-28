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
