"""Turns a Climate TRACE Zenodo power package (Parquet) into the CSV that prepare-power-plants.mjs reads.

  in:  web/map-source/climatetrace/raw/power_electricity-generation_v<version>.zip   (downloaded with the owner's OK; not in git)
  out: web/map-source/climatetrace/raw/DATA/power/electricity-generation_emissions_sources_v<version>.csv
       India's rows only (iso3_country IND), CO2e (100-year) only, every column kept, values unchanged.

Climate TRACE's own download server gives CSV; its Zenodo archive (newer releases) gives Parquet.
Needs pyarrow (pip install --user pyarrow; installed with the owner's OK, 31 Dec 2026). Not needed to
build the site: the kept rows go on to web/map-source/climatetrace/power-india-co2.csv.

Run from the web folder:  python -P scripts/climatetrace-parquet-to-csv.py
(-P keeps the script and current folders off the import path; -I would also hide a --user pyarrow.)
"""

import io
import re
import sys
import zipfile
from pathlib import Path

import pyarrow.compute as pc
import pyarrow.csv as pacsv
import pyarrow.parquet as pq

RAW = Path(__file__).resolve().parent.parent / "map-source" / "climatetrace" / "raw"
OUT_DIR = RAW / "DATA" / "power"

zips = sorted(RAW.glob("power_electricity-generation_v*.zip"))
if not zips:
    sys.exit(f"No power_electricity-generation_v*.zip in {RAW}")
for z in zips:
    version = re.search(r"_v([\d_]+)\.zip$", z.name).group(1)
    out = OUT_DIR / f"electricity-generation_emissions_sources_v{version}.csv"
    with zipfile.ZipFile(z) as zf:
        name = next(n for n in zf.namelist() if re.search(r"DATA/electricity-generation_emissions_sources_v[\d_]+\.parquet$", n))
        table = pq.read_table(io.BytesIO(zf.read(name)), filters=[("iso3_country", "=", "IND"), ("gas", "=", "co2e_100yr")])
    # Dates as "YYYY-MM-DD HH:MM:SS", the same text the CSV download uses.
    for col in ("start_time", "end_time"):
        i = table.schema.get_field_index(col)
        if i >= 0 and not str(table.schema.field(i).type).startswith("string"):
            text = pc.strftime(table.column(col), format="%Y-%m-%d %H:%M:%S")
            table = table.set_column(i, col, pc.utf8_slice_codeunits(text, 0, 19))  # no fractions of a second
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    pacsv.write_csv(table, out)
    print(f"{z.name}: {table.num_rows} India rows -> {out.relative_to(RAW.parent.parent.parent)}")
