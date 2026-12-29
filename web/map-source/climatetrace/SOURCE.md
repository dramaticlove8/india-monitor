# Climate TRACE: power plant emissions (India)

`power-india-co2.csv`: India's power plants in Climate TRACE, with their total emissions in 2025.

- From: Climate TRACE Emissions Inventory, India country package `IND.zip` (co2e_100yr), https://downloads.climatetrace.org/latest/country_packages/co2e_100yr/IND.zip
- File: 154 MB, dated 26 Aug 2026 on Climate TRACE's server, inventory version **v5.10.0**. Downloaded 29 Dec 2026 with the owner's OK into `raw/` (not in git; see `.gitignore`).
- Used: `DATA/power/electricity-generation_emissions_sources_v5_10_0.csv` only (612 plants, monthly rows from 2021).
- Licence: **CC BY 4.0** (climatetrace.org/terms and `ABOUT_THE_DATA/about_the_data_v5_10_0.pdf` in the package; power plants are not among the exceptions).
- Citation: "Climate TRACE (2026), Climate TRACE Emissions Inventory v5.10.0, https://climatetrace.org". The power sector data is by WattTime, Pixel Scientia Labs and Global Energy Monitor.

Columns: `source_id`, `source_name`, `source_type` (fuels), `lat`, `lon`, `capacity_mw` (largest monthly value), `co2e_t_2025` (the 12 months of 2025 added up, tonnes CO₂ equivalent, 100-year warming potential). Values are otherwise as Climate TRACE gives them.

`npm run powerplants` writes this file when `raw/` is there and reads it back when it is not, so the site can be rebuilt without the big download. `npm run powerplants:check` says when Climate TRACE's file is newer.
