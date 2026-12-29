# OpenStreetMap: parks, refineries and kilns (fires layer)

- **What:** outlines of national parks, wildlife and bird sanctuaries, tiger reserves and conservation reserves; points for oil refineries and kilns (mostly brick kilns). Used only by the fires job, to say a fire is inside or near a park and to mark heat at refineries and kilns as likely industrial.
- **From:** OpenStreetMap, two one-off queries to the public Overpass server (https://overpass-api.de/api/interpreter) on 29 Dec 2026, OK'd by the user. OSM data as of 29 Dec 2026 16:37 UTC. Kept out of git in `raw/`:
  - `osm-parks-raw.json` (17 MB, 861 areas) with outlines (`out geom`).
  - `osm-industry-raw.json` (643 KB, 2,921 features) as centre points.
- **Licence:** Open Database License (ODbL) 1.0, https://www.openstreetmap.org/copyright . Credit "© OpenStreetMap contributors": in the fire card next to each park line, and in `fires.json` (`parksCredit`). Share-alike: `pipeline/data/fire-places.json` and the park and site names in `fires.json` come from this data, so they are offered under the ODbL too.
- **Made from it:** `pipeline/data/fire-places.json` by `node web/scripts/prepare-fire-places.mjs` (fixed rules there: 484 named parks over about 5 km², outlines simplified to about 200 m; 42 refineries, 2,849 kilns). Left out: eco-sensitive zones, corridors, reserved forests (patchily mapped), unnamed areas.
- **Known gaps:** OSM outlines are drawn by volunteers and can be rough or missing (for example Ranthambore was not found under that name). Many of India's brick kilns are not mapped.
- **To refresh:** run the same two queries again, once, by hand, with an honest User-Agent (never from the website or the scheduled job), then run the script:
  ```
  [out:json][timeout:180];area["ISO3166-1"="IN"][admin_level=2]->.in;(nwr["industrial"="refinery"](area.in);nwr["industrial"="oil"]["name"~"refiner",i](area.in);nwr["man_made"="works"]["product"~"oil|petrol|diesel|fuel",i](area.in);nwr["name"~"refinery",i]["landuse"="industrial"](area.in);nwr["industrial"="brickworks"](area.in);nwr["man_made"="kiln"](area.in);nwr["industrial"="brick_kiln"](area.in);nwr["craft"="brick_maker"](area.in););out center tags;
  [out:json][timeout:600][maxsize:536870912];area["ISO3166-1"="IN"][admin_level=2]->.in;(wr["boundary"="national_park"](area.in);wr["boundary"="protected_area"]["protect_class"~"^(1a|1b|2|4|5|6)$"](area.in);wr["leisure"="nature_reserve"](area.in);wr["protection_title"~"tiger reserve|wildlife sanctuary|national park|bird sanctuary|reserve forest|reserved forest|conservation reserve",i](area.in););out geom;
  ```
