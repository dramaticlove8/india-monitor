# OpenStreetMap: national highways and expressways

- **What:** lines of India's national highways and expressways, for the map's "Roads and highways" layer.
- **From:** OpenStreetMap, one-off queries to the public Overpass server (https://overpass-api.de/api/interpreter) on 28 Dec 2026, OK'd by the user. OSM data as of 28 Dec 2026 15:41 UTC.
  - A count query first (168,073 ways, 1,407 road routes).
  - `raw/ways-1.json` … `raw/ways-8.json` (about 131 MB): `way[highway~"^(motorway|trunk)$"]` inside India's OSM boundary, in 8 boxes (6–16, 16–23, 23–28, 28–38 °N × 68–81, 81–98 °E), each answer trimmed by the server to `ref`, `name`, `name:hi`, `highway` and the line (`convert … out geom`).
  - `raw/nh-relations.json` (19 MB): `relation[route=road][network~"^IN:NH"]` with members.
  - `raw/` is not in git (`.gitignore`); ask the user before downloading again.
- **Licence:** © OpenStreetMap contributors, Open Database License 1.0 (https://opendatacommons.org/licenses/odbl/1-0/). `roads.json` and `roads-spurs.json` are derived databases and are offered under the ODbL too.
- **Made into:** `web/public/data/roads.json` and `roads-spurs.json` by `npm run roads` (`web/scripts/prepare-roads.mjs`). Ways are grouped by NH number (or expressway name), snapped to a 0.01° grid (joins carriageways and pieces), simplified (about 500–750 m), and short stubs under 2 km dropped. Lengths are from the simplified lines, rounded. States are worked out from our own state outlines.
- Terms check: `docs/road-sources.md`.
