# Road accidents by state (official)

- **What:** road accidents in each State/UT in 2022: cases, persons injured, persons died. Shown as one row in the "Roads and highways" panel on state pages. Covers all roads, as reported by the states.
- **From:** data.gov.in resource "State/UTs/City-wise Number of Cases Reported and Persons Injured & Died due to Traffic Accidents during 2022" (National Crime Records Bureau, Ministry of Home Affairs; catalogue ADSI 2022, published 23 Apr 2024): https://www.data.gov.in/resource/stateutscity-wise-number-cases-reported-and-persons-injured-died-due-traffic-accidents
  - Fields: Sl. No., State/UT/City, Road Accidents - Cases, Road Accidents - Injured, Road Accidents - Died (the table also has railway and crossing columns; only the road ones are used). Reference: https://ncrb.gov.in/en/ADSI-2022
  - The CSV is downloaded by hand by the owner (the portal's download form has a CAPTCHA) and saved in this folder; any file name ending in `.csv` works.
- **Made into** `web/public/data/road-accidents.json` by `npm run road-tables` (`web/scripts/prepare-road-tables.mjs`). The script stops at the all-India total row, so the city rows below it are not used.
- **Licence:** Government Open Data License – India (GODL); the attribution statement in the licence's own format is shown under the panel. https://www.data.gov.in/Godl
