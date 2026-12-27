# LGD district list

Official alerts from SACHET (NDMA's CAP feed) name districts only by their **LGD code**, the Government of India's Local Government Directory code. Our map uses 2011 Census districts. These files connect the two.

- `All_Districtof_India_2026-12-27_20-35-47.xlsx`: the original download.
  - From: https://lgdirectory.gov.in/downloadDirectory.do, option "All Districts of India" (Ministry of Panchayati Raj, Government of India)
  - Downloaded by the project owner on 27 Dec 2026 (the page needs a CAPTCHA).
  - 790 districts, with columns: state code, state name, LGD district code, district name, Census 2001 code, Census 2011 code.
- `lgd-districts.csv`: the same rows as plain CSV, made from the xlsx (no changes to the values).
- `lgd-to-map.json`: made by `npm run lgd` (`scripts/prepare-lgd.mjs`). It maps each LGD code to `[state code, district name]` as spelled in `public/data/india-districts.json`.

Matching result (27 Dec 2026): **738 of 790** districts.
- 612 match by Census 2011 code, 93 by exact name, and 33 by hand fixes in the script. The hand fixes are spelling differences, Delhi's 13 districts drawn as one "Delhi", Mumbai Suburban drawn inside "Mumbai", and Ladakh's 2024 districts drawn as Leh or Kargil.
- 52 districts were created after 2011 and are not on our map. Their parent district has not been confirmed from an official source yet, so they are left out on purpose. Alerts for them still show in full; they are just not shaded on the map.

Checked against real alerts: codes 74, 63, 59, 61 in a Haryana SDMA fog alert map to Sirsa, Hisar, Bhiwani and Fatehabad, the same 4 districts its text names. The J&K avalanche and Uttarakhand cold-day alerts map fully too.

To refresh: download the list again from the same page, replace the xlsx, remake the CSV, then run `npm run lgd`.
