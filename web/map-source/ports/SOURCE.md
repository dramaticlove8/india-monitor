# OpenStreetMap: seaports

- **What:** positions and names of India's seaports, harbours and fishing harbours, for the map's Ports layer.
- **From:** OpenStreetMap, two one-off queries to the public Overpass server (https://overpass-api.de/api/interpreter) on 28 Dec 2026, both OK'd by the user. OSM data as of 27 Dec 2026 19:15 UTC.
  - `osm-ports-raw.json` (37 KB, 144 features): everything in India tagged `landuse=port`, `industrial=port` or `seamark:type=harbour`.
  - `osm-ports-raw-2.json` (139 KB, 410 features): a name search for Paradip / Deendayal / Kandla / Visakhapatnam port, which the first query missed or had without a name. Only "Paradip Port" is used from it.
- **Licence:** Open Database License (ODbL) 1.0, https://www.openstreetmap.org/copyright . Credit "© OpenStreetMap contributors" next to the map (the Ports source line does). Share-alike: `web/public/data/ports.json` is built from this data, so it is published under the ODbL too (said in the file itself).
- **Official names of the 12 major ports:** Ministry of Ports, Shipping and Waterways, Ports Wing page https://shipmin.gov.in/en/division/ports-wing (page updated 10 Jul 2026). Its copyright policy allows free reproduction with prominent credit. See `docs/ports-sources.md`.
- **Made from it:** `web/public/data/ports.json` by `npm run ports` (`web/scripts/prepare-ports.mjs`). Which features count as ports is a hand list in that script (OSM also has berths, terminals, boat clubs and inland depots).
- **Known gaps:** OSM has no named feature for Deendayal (Kandla) or Visakhapatnam port as a whole, so their positions are named terminals inside each port (Kandla International Container Terminal, Visakha Container Terminal). Hindi names: OSM has `name:hi` for only 1 of the 58.
- **To refresh:** run the same two queries again, once, by hand, with an honest User-Agent (never from the website), then `npm run ports`:
  ```
  [out:json][timeout:120];area["ISO3166-1"="IN"][admin_level=2]->.in;(nwr["landuse"="port"](area.in);nwr["industrial"="port"](area.in);nwr["seamark:type"="harbour"](area.in););out center tags;
  [out:json][timeout:120];area["ISO3166-1"="IN"][admin_level=2]->.in;(nwr["name"~"Paradip|Paradeep|Deendayal|Kandla|Visakhapatnam Port|Vizag Port",i](area.in);nwr["ref:LOCODE"~"^IN(PRT|IXY|VTZ)$"](area.in););out center tags;
  ```
