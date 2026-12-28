# OpenStreetMap: seaports

- **What:** positions and names of India's seaports, harbours and fishing harbours, for the map's Ports layer.
- **From:** OpenStreetMap, two one-off queries to the public Overpass server (https://overpass-api.de/api/interpreter) on 28 Dec 2026, both OK'd by the user. OSM data as of 27 Dec 2026 19:15 UTC.
  - `osm-ports-raw.json` (37 KB, 144 features): everything in India tagged `landuse=port`, `industrial=port` or `seamark:type=harbour`.
  - `osm-ports-raw-2.json` (139 KB, 410 features): a name search for Paradip / Deendayal / Kandla / Visakhapatnam port, which the first query missed or had without a name. Only "Paradip Port" is used from it.
  - `osm-lights-fishing-raw.json` (113 KB, 287 features, OSM data as of 28 Dec 2026 12:05 UTC, OK'd by the user): lighthouses (`man_made=lighthouse`, `seamark:type=light_major`) and fishing harbours (fishing harbour tags, or "fishing harbour / fish landing centre / fishing port" in the name). `prepare-ports.mjs` filters it by fixed rules (see LIGHTS there): 186 lighthouses and 13 extra fishing harbours are kept.
- **Licence:** Open Database License (ODbL) 1.0, https://www.openstreetmap.org/copyright . Credit "© OpenStreetMap contributors" next to the map (the Ports source line does). Share-alike: `web/public/data/ports.json` is built from this data, so it is published under the ODbL too (said in the file itself).
- **Official names of the 12 major ports:** Ministry of Ports, Shipping and Waterways, Ports Wing page https://shipmin.gov.in/en/division/ports-wing (page updated 10 Jul 2026). Its copyright policy allows free reproduction with prominent credit. See `docs/ports-sources.md`.
- **Made from it:** `web/public/data/ports.json` by `npm run ports` (`web/scripts/prepare-ports.mjs`). Which features count as ports is a hand list in that script (OSM also has berths, terminals, boat clubs and inland depots).
- **Known gaps:** OSM has no named feature for Deendayal (Kandla) or Visakhapatnam port as a whole, so their positions are named terminals inside each port (Kandla International Container Terminal, Visakha Container Terminal). Hindi names: OSM has `name:hi` for only 1 of the 58.
- **Cargo:** `cargo-bps-2024-25.json` is copied by hand from the Ministry's Basic Port Statistics 2024-25 (Table 3.2.2); see the note in the file.
- **To refresh:** run the same two queries again, once, by hand, with an honest User-Agent (never from the website), then `npm run ports`:
  ```
  [out:json][timeout:120];area["ISO3166-1"="IN"][admin_level=2]->.in;(nwr["landuse"="port"](area.in);nwr["industrial"="port"](area.in);nwr["seamark:type"="harbour"](area.in););out center tags;
  [out:json][timeout:180];area["ISO3166-1"="IN"][admin_level=2]->.in;(nwr["man_made"="lighthouse"](area.in);nwr["seamark:type"="light_major"](area.in);nwr["seamark:harbour:category"="fishing"](area.in);nwr["harbour:category"="fishing"](area.in);nwr["industrial"="fishing"](area.in);nwr["name"~"fishing harbou?r|fish landing|fishing port|fisheries harbou?r",i](area.in););out center tags;
  [out:json][timeout:120];area["ISO3166-1"="IN"][admin_level=2]->.in;(nwr["name"~"Paradip|Paradeep|Deendayal|Kandla|Visakhapatnam Port|Vizag Port",i](area.in);nwr["ref:LOCODE"~"^IN(PRT|IXY|VTZ)$"](area.in););out center tags;
  ```
