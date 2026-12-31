# Climate TRACE: power plant emissions and output (India)

`power-india-co2.csv`: India's power plants in Climate TRACE, with their yearly emissions, output and possible output for 2021 to 2025.

- From: Climate TRACE Emissions Inventory **V5.14.0** (published 22 Dec 2026) on Zenodo, Climate TRACE's own archive: https://zenodo.org/records/25504601 (DOI 10.5281/zenodo.25504601), file `power_electricity-generation.zip` (92.8 MB, every country's power plants, Apache Parquet; md5 065399e7c250df71b44fa31b223e46a1).
- Downloaded 31 Dec 2026 with the owner's OK into `raw/` (not in git; see `.gitignore`). `python -P web/scripts/climatetrace-parquet-to-csv.py` keeps India's CO₂e (100-year) rows as CSV in `raw/DATA/power/` (needs pyarrow, installed on the owner's computer with their OK; the site build does not need it).
- Earlier: v5.10.0 (August 2026), from the India package `IND.zip` on Climate TRACE's download server (29 Dec 2026). The build uses the newest version present in `raw/`.
- Licence: **CC BY 4.0** (the Zenodo record, climatetrace.org/terms and the data guide in the package; power plants are not among the exceptions).
- Citation: "Climate TRACE (2026), Climate TRACE Emissions Inventory v5.14.0, https://doi.org/10.5281/zenodo.25504601". The power sector data is by WattTime, Pixel Scientia Labs and Global Energy Monitor.

Columns: `source_id`, `source_name`, `source_type` (fuels), `lat`, `lon`, `capacity_mw` (largest monthly value in 2025), then for each year 2021 to 2025: `co2e_t_<year>` (the 12 months added up, tonnes CO₂ equivalent, 100-year warming potential), `mwh_<year>` (estimated electricity made, Climate TRACE's activity column) and `capacity_mwh_<year>` (capacity × hours in each month: what the plant could have made running all year). Output as a share of capacity = `mwh` ÷ `capacity_mwh`. Values are otherwise as Climate TRACE gives them.

`npm run powerplants` writes this file when `raw/` is there and reads it back when it is not, so the site can be rebuilt without the big download. `npm run powerplants:check` says when Zenodo has a newer version.
