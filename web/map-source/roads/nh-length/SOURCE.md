# National highway length by state (official)

- **What:** existing national highway length in each State/UT, in km, as on 30 June 2024, for the "Roads and highways" panel on state pages.
- **From:** data.gov.in resource "State/UT-wise Details of Length of National Highways (NHs) in the Country as on 30-06-2024" (catalogue "Answers Data of Rajya Sabha Questions for Session 265"): https://www.data.gov.in/resource/stateut-wise-details-length-national-highways-nhs-country-30-06-2024
  - Published 9 Sep 2024. Source line on the page: Rajya Sabha session 265, unstarred question 271, answered 24 July 2024 (Ministry of Road Transport and Highways).
  - The CSV (750 bytes, 37 rows) is downloaded by hand: the portal's download form has a CAPTCHA, and its public sample API key was rate-limited (429) when tried on 29 Dec 2026. The owner downloaded it on 29 Dec 2026: `RS_Session_265_AU_271_C.csv` (750 bytes, old Mac line ends). 36 rows plus a total (146,126 km); Dadra and Nagar Haveli (37 km) and Daman and Diu (22 km) are listed apart and added together for our merged UT (59 km); Lakshadweep is not listed (no national highway).
- **Licence:** Government Open Data License – India (GODL): free use, including in apps, with credit to the source. https://www.data.gov.in/Godl
- **Made into:** `web/public/data/nh-length.json` by `npm run road-tables` (`web/scripts/prepare-road-tables.mjs`). Numbers are copied as published.
