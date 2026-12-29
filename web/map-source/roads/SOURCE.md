# OpenStreetMap: national highways and expressways

- **What:** lines of India's national highways and expressways, for the map's "Roads and highways" layer.
- **From:** OpenStreetMap, one-off queries to the public Overpass server (https://overpass-api.de/api/interpreter) on 28 Dec 2026, OK'd by the user. OSM data as of 28 Dec 2026 15:41 UTC.
  - A count query first (168,073 ways, 1,407 road routes).
  - `raw/ways-1.json` … `raw/ways-8.json` (about 131 MB): `way[highway~"^(motorway|trunk)$"]` inside India's OSM boundary, in 8 boxes (6–16, 16–23, 23–28, 28–38 °N × 68–81, 81–98 °E), each answer trimmed by the server to `ref`, `name`, `name:hi`, `highway` and the line (`convert … out geom`).
  - `raw/nh-relations.json` (19 MB): `relation[route=road][network~"^IN:NH"]` with members.
  - `raw/construction.json` (2.5 MB, 29 Dec 2026, OK'd by the user; OSM data as of 29 Dec 2026 16:42 UTC): roads being built, `way[highway=construction][construction~"^(motorway|trunk)$"]` and `way[highway~"^(motorway|trunk)$"][construction~"."]` inside India's OSM boundary, trimmed by the server to `ref`, `name`, `highway`, `construction`, `opening_date` and the line. A count query first (3,139 ways).
  - `raw/` is not in git (`.gitignore`); ask the user before downloading again.
- **Licence:** © OpenStreetMap contributors, Open Database License 1.0 (https://opendatacommons.org/licenses/odbl/1-0/). `roads.json` and `roads-spurs.json` are derived databases and are offered under the ODbL too.
- **Made into:** `web/public/data/roads.json` and `roads-spurs.json` by `npm run roads` (`web/scripts/prepare-roads.mjs`). Ways are grouped by NH number (or expressway name), snapped to a 0.01° grid (joins carriageways and pieces), simplified (about 500–750 m), and short stubs under 2 km dropped. Lengths are from the simplified lines, rounded. States are worked out from our own state outlines.
- Terms check: `docs/road-sources.md`.

- `raw/tolls.json` (434 KB, 29 Dec 2026, OK'd by the user; OSM data as of 29 Dec 2026 17:50 UTC): toll booths, `node[barrier=toll_booth]` and `way[barrier=toll_booth]` inside India's OSM boundary, `out tags center`. A count query first (2,786 nodes + 132 ways). Booths within about 600 m are merged into one plaza and linked to the nearest road on our map within about 3 km (`web/public/data/road-tolls.json`).

## Refresh (every few months, only with the owner's OK for the download)

Overpass's rules do not allow a website or a scheduled job to query it, so this is done by hand on the owner's computer, a few times a year at most.

1. Ask the owner, saying the size (about 135 MB for roads, 2–3 MB for roads being built, 19 MB for NH routes).
2. Run the queries above again with `curl` (one at a time, a pause between them, a `User-Agent` naming India Monitor), saving over `raw/ways-1.json` … `raw/ways-8.json` (8 boxes: 6–16, 16–23, 23–28, 28–38 °N × 68–81, 81–98 °E), `raw/nh-relations.json`, `raw/construction.json` and `raw/tolls.json`. Each answer must start with `"elements"` and have no `"remark"` about a timeout; if one does, run that box again later.
3. `npm run roads` (from `web/`). Check its printout: about 160,000 ways, about 1,000 NH routes, roughly 40 expressways and 80 main NHs, and a sensible count of roads being built.
4. Build and look at the layer (a few cards, "Find a road", one state page), then commit `web/public/data/roads.json` and `roads-spurs.json`. The "map data as of" date shown on the site comes from the files, so it moves on by itself.
5. Update the dates and counts in this file and in `docs/road-sources.md`.

The official NH length table (`nh-length/`) changes only when the ministry publishes a new one: check data.gov.in for a newer "Length of National Highways" table once a year.
