# Gas pipeline and LNG terminal sources

Which sources the gas pipelines and LNG terminals map layer may use, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms let a free website show its data without asking for permission.

There is no free live data on gas flows. The layer shows **mapped routes and fixed terminal locations**, not live flows.

Last checked: 28 December 2026.

## Can be used

| Source | What it has | Terms | Credit we must show |
|---|---|---|---|
| **Global Energy Monitor (GEM)**, Global Gas Infrastructure Tracker (GGIT), October 2026 release (pipelines and LNG terminals) | Gas transmission pipelines (name, operator/owners, status, length, capacity where known) and LNG import and export terminals (name, owner, status, capacity, latitude/longitude with "exact" or "approximate" accuracy). Worldwide: 4,608 pipelines, 1,273 LNG terminal projects. Pipeline routes come as **GeoJSON, GeoPackage and shapefile** files, as well as Excel, "via the download form" (GGIT FAQ). | GEM's download form asks you to review and accept "Global Energy Monitor's Creative Commons Public License". GEM's licence page (https://globalenergymonitor.org/creative-commons-license) is the full text of **CC BY 4.0**. The tracker page itself does not name the licence, so the licence must be **confirmed in the downloaded file's "About" sheet** before use (not every GEM tracker is CC BY; the solar tracker is CC BY-NC). | "Global Gas Infrastructure Tracker, Global Energy Monitor, October 2026" (GEM's recommended citation), with a link, plus "CC BY 4.0". |
| **GEM, Global Oil Infrastructure Tracker (GOIT)** (optional, for oil pipelines) | Oil and natural gas liquids (NGL) transmission pipelines. Worldwide: 1,634 oil pipelines, 292 NGL pipelines. Routes come only as **GeoJSON and GeoPackage** ("we no longer include routes in the downloadable Excel files"). | Same GEM form and CC licence tick; **Confirmed 28 Dec 2026** in the downloaded file's Copyright sheet: CC BY 4.0, June 2026 release. Now used: 11 crude oil and 11 LPG pipelines in the "Oil & gas pipelines" layer. | "Global Oil Infrastructure Tracker, Global Energy Monitor, June 2026 release" (or the date in the file), with a link, plus "CC BY 4.0". |

## How accurate the routes are (GEM's own words, summarised)

- Accuracy varies. GEM has mapped routes of 100 km or longer first and is adding shorter ones.
- A **straight or low-detail line** is probably drawn only from the start and end points (sometimes midpoints).
- A **curvy line** came from official sources or was traced from an image.
- Some pipelines in GEM's database have **no route at all**; they cannot be drawn.
- Terminal locations are marked "exact" or "approximate".

So the tap card will say: "Mapped route, not exact. Not live gas flow."

## Practical limits

- **GEM download:** the form asks for full name, email, organisation, sector, country, how you will use the data (at least 100 characters), and a tick to confirm you reviewed GEM's Creative Commons licence. **The user fills it in themselves** (it is personal data). GEM then emails a ZIP file. The gas and oil trackers each have their own form on their own page.
- The ZIP may be large (worldwide routes). Only an India extract is kept in the repo; the big files stay out of git (like the GOGET xlsx).

## Not usable

| Source | Reason |
|---|---|
| **PNGRB** (Petroleum and Natural Gas Regulatory Board), pngrb.gov.in | Website Policies (https://www.pngrb.gov.in/eng-web/website-policy.html): contents "may not be reproduced, in whole or in part, without prior permission". Linking is allowed without permission, but not inside frames. Its "Gas Infra Map" PDF (GAS_INFRASTRUCTURE_MOI_2024.pdf, over 10 MB) is a picture map, not map data, and needs permission anyway. We may **link** to PNGRB pages. |
| **PPAC** (Petroleum Planning & Analysis Cell), ppac.gov.in | Website Policies (https://ppac.gov.in/website-policies): material may be reproduced free of charge "after taking proper permission by sending a mail". (Its Terms & Conditions page is looser, but the copyright policy asks for permission.) It has a small "Existing Pipeline Structure" Excel list, a table without routes. Not used without permission. |
| Live pipeline flow data | Not published openly for India. |

## Used now

**Global Energy Monitor, GGIT, October 2026 release** (owner's choice on 28 December 2026: gas and LNG only, no oil pipelines; operating, under construction and proposed shown). The owner downloaded it through GEM's form. Both files' own "Copyright"/"About" sheets confirm CC BY 4.0.

- India has 75 pipelines in the file (35 operating, 19 under construction, 4 proposed, 14 cancelled, 2 shelved, 1 retired). 74 have a route. Shown: 57 (Ennore-Barshi, proposed, has no route).
- Route accuracy as GEM marks it: high, medium, low, or very low (straight line).
- 29 LNG terminals (40 units: phases and expansions). Shown: 16 (8 operating: Dahej, Hazira, Mundra, Chhara, Dabhol, Kochi, Ennore, Dhamra; 2 under construction: Jafrabad FSRU, Jaigarh; 6 proposed). The 8 operating ones have exact locations; the rest are approximate.
- GGIT tracks gas transmission pipelines, so local city gas distribution pipes are not in it.
- How the file is made: `npm run gasroutes` (`web/scripts/prepare-gas-routes.mjs`) writes `web/public/data/gas-routes.json`. Details are in `web/map-source/gem/SOURCE.md`.
- Credit shown under the map and in every card: "Global Energy Monitor, Global Gas Infrastructure Tracker (October 2026)", linked, plus "CC BY 4.0". The Sources page lists it too.

## Monthly release check (checked 29 Dec 2026)

`web/scripts/check-gem-release.mjs` reads GEM's two tracker pages (`/projects/global-gas-infrastructure-tracker/` and `/projects/global-oil-infrastructure-tracker/`) once a month, with one plain GET each and the User-Agent `IndiaMonitor-gem-check/0.1 (+https://github.com/dramaticlove8/india-monitor)`. It only prints a warning when a newer release is named, and changes no files. It runs in the 30-minute workflow on the 1st of the month (00:23 UTC run) only, with continue-on-error.

Allowed? Checked on globalenergymonitor.org:
- `robots.txt` (`User-agent: *`) disallows only admin, search, user, core/profiles folders and README files. `/projects/` is not disallowed.
- GEM has no terms-of-use page (`/terms-of-use/`, `/terms/` and `/about/terms-of-use/` answer 404). The privacy policy covers data GEM collects from visitors and says nothing against automated reading. The site's content licence page is the CC BY 4.0 public licence.
- So one request per page per month is fine. If GEM later publishes terms that forbid it, remove the workflow step.

## Refineries (source check, 29 Dec 2026; nothing built yet)

Refineries are not in GEM's GGIT or GOIT files. Checked:
- **data.gov.in** (Government Open Data License – India, already used by this project for CPCB and Agmarknet): Ministry of Petroleum and Natural Gas tables "Refining Capacity of the Refineries in the Country" (Rajya Sabha answer, 24 March 2021), "Refinery-wise Crude Oil Processed from 2014-15 to 2020-21" and "Refinery-wise Production of Petroleum Products from 2014-15 to 2020-21". Official and usable with attribution, but the newest refinery-wise figures are from 2020-21, and the tables have no locations. Reading them through the data.gov.in API needs the project's API key.
- **Wikidata** (CC0): 19 Indian refineries, 15 with coordinates, no capacities; some are missing (e.g. Koyali/Gujarat, Mangalore MRPL, Chennai CPCL). Usable for locations only, checked by hand.
- **PPAC** (current refinery capacity list): needs written permission (see above). Not used.
- **Newer capacity check (29 Dec 2026):** data.gov.in has no refinery-wise capacity newer than "Petroleum Refining Capacity in India from 2017-21" (the table used). MoPNG's own site (mopng.gov.in copyright policy) says its contents "may not be reproduced … without due permission". Found but not used: PPAC's "Monthly Crude Oil Processed by Refineries" on data.gov.in (GODL, updated monthly) is by oil company, not by refinery; a Rajya Sabha table "Company-wise Capacity Expansion Plan of Existing Refineries under PSUs till 2029-30" has plans, not current capacity.
- Permission email drafts for PNGRB and PPAC, for the owner to send: docs/permission-email-drafts.md.
- So a refineries layer could use data.gov.in for names and capacity (as of 2021, stated on the card) and Wikidata or the refinery town for the position (marked approximate).

**Built (29 Dec 2026).** The owner downloaded four Ministry of Petroleum and Natural Gas CSVs from data.gov.in (Government Open Data License - India: free use with attribution) into `web/map-source/refineries/`: "Petroleum Refining Capacity in India" PNG Statistics 2020-21 Table 3.1 (2017-2021, main table), Table-2020_11 (2014-2020), III.1 chapter iii 2017 (2011-2017) and "Petroleum Refining Capacity in India" (2009-2015). Positions: GEM Global Chemicals Tracker (CC BY 4.0, already in `industry.json`) for 12 refineries; Wikidata (CC0) for Digboi, Barauni, Haldia, Bongaigaon, Vadinar, HPCL Mumbai (approximate) and Tatipaka village; GeoNames town points (CC BY 4.0) for Koyali (Vadodara), Narimanam (Nagapattinam) and Numaligarh, marked approximate. Narimanam shows 0 in the 2021 table, as published.
