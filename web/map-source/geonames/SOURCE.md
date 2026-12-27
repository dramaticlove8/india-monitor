# GeoNames: main areas inside districts

- **What:** towns and big localities with map positions, used for the "main areas" labels that appear when the map is zoomed in further (4× and more).
- **From:** GeoNames gazetteer, India file `IN.zip` from https://download.geonames.org/export/dump/ (downloaded 27 Dec 2026, 15.8 MB zipped; the file was last updated by GeoNames on 27 Dec 2026).
- **Licence:** Creative Commons Attribution 4.0 (stated in GeoNames' own readme.txt). We must credit GeoNames: the map's source line does.
- **Kept here:** `in-places-5000.tsv`, only populated places (feature class P) with 5,000 or more people (6,593 rows): GeoNames id, plain ASCII name, any Devanagari alternate names, lat, lon, feature code, population. The full 15.8 MB file is not kept.
- **Made from it:** `web/public/data/areas.json` by `npm run areas` (`web/scripts/prepare-areas.mjs`). Up to 6 biggest places per district (14 for Delhi, 10 for Mumbai, which our map draws as one district), leaving out places already on the map.
- **Hindi names:** GeoNames has a Devanagari name for only about 1 in 8 of these places, so most show in English on the Hindi page. A Devanagari name in GeoNames may sometimes be Marathi or Nepali spelling.
- **To refresh:** download `IN.zip` again, rerun the extract (keep class P, population ≥ 5,000, drop PPLQ/PPLH/PPLW), then `npm run areas`.
