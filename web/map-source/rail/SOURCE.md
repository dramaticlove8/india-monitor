# Railways and flights: where the data comes from

Used by `web/scripts/prepare-rail.mjs` (`npm run rail`) to make `web/public/data/rail.json` and `web/public/data/rail-metro.json`. Terms: `docs/rail-flight-sources.md`.

The raw downloads live in `raw/` and are **not in git** (about 110 MB). The owner OK'd the first three one-time downloads on 28 Dec 2026 and the next five on 29 Dec 2026.

| File | Source | How it was fetched | Licence |
|---|---|---|---|
| `raw/osm-rail-lines.json` (62 MB) | OpenStreetMap, data as of 2026-12-28 15:35 UTC | One Overpass API query: `way["railway"="rail"]["usage"~"^(main\|branch)$"](6.0,68.0,37.5,97.6); out tags geom qt;` | ODbL 1.0, © OpenStreetMap contributors |
| `raw/osm-rail-stations.json` (4.5 MB) | OpenStreetMap | One Overpass API query: `node["railway"="station"](bbox); node["railway"="halt"]["name"](bbox); out body qt;` (same box) | ODbL 1.0 |
| `raw/airports.csv` (12.8 MB) | OurAirports, file of 27 Dec 2026, from its official GitHub mirror (davidmegginson.github.io/ourairports-data, linked from ourairports.com/data) | Plain download | Public domain |
| `raw/osm-rail-station-areas.json` | OpenStreetMap, data as of 2026-12-29 | One Overpass query: stations drawn as areas (`way`/`relation` with `railway=station`, or `public_transport=station` + `train=yes`), `out tags center qt;` (same box) | ODbL 1.0 |
| `raw/osm-rail-construction.json` | OpenStreetMap, 2026-12-29 | One Overpass query: `way["railway"="construction"](bbox); out tags geom qt;` | ODbL 1.0 |
| `raw/osm-rail-metro.json` | OpenStreetMap, 2026-12-29 | One Overpass query: `way["railway"~"^(subway\|light_rail\|monorail)$"]` plus metro station nodes, `out tags geom qt;` | ODbL 1.0 |
| `raw/wikidata-ir-stations.csv` (0.5 MB) | Wikidata, 29 Dec 2026 | One SPARQL query: items with an Indian Railways station code (P5696) and their number of platforms (P1103) | CC0 |
| `raw/runways.csv` (3.5 MB) | OurAirports, 29 Dec 2026, same mirror | Plain download | Public domain |

The box covers India and its neighbours; the script keeps only what is inside India's outline from our own map (`india-states.topo.json`). To refresh (about once a quarter), run `npm run rail:fetch` (`web/scripts/fetch-rail.mjs` makes the same queries one at a time, with pauses; never from the site: Overpass's usage policy says public servers must not be an app's live backend), then `npm run rail`.

`rail.json` is a database made from OpenStreetMap, so its railway parts are shared under the ODbL too.
