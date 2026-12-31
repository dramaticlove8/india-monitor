# Methane plume sources

Which sources the "Methane plumes" map layer can use, and why. Every source's terms were read on its own website or in its own file (rule 6). We never get around a block.

Last checked: 28 December 2026.

India Monitor is free, non-commercial, has no ads and its code and data files are public. All three sources below allow **non-commercial** use only, so that status must stay true for as long as the layer is on the site.

## 1. Global Energy Monitor: Global Methane Emitters Tracker (GMET), December 2026

Already on the owner's PC (no download): `web/map-source/gem/goit/gem-data.zip` → `GMET_v4_12-9-2026.xlsx` (2.6 MB).

| Point | What the file says | Where |
|---|---|---|
| Licence, "Plumes" tab | © Global Energy Monitor & Carbon Mapper, **CC BY-NC-SA 4.0**. Columns E–J (Carbon Mapper data) are also under **Carbon Mapper's Terms of Use**. | xlsx "About" sheet |
| Licence, other tabs (coal mines, pipelines, LNG terminals) | © Global Energy Monitor, CC BY 4.0. These are yearly *estimates* per asset, not satellite plumes. | Same |
| Citation | "Global Energy Monitor, Global Methane Emitters Tracker, December 2026 release." | Same |
| What a plume row has | GEM plume ID, satellite data provider (Carbon Mapper or IMEO), instrument, observation time (UTC), emission rate and uncertainty (kg/hr), type of infrastructure (landfill, coal mine, oil and gas…), nearby GEM asset name, state, origin lat/lon, GEM wiki link. | "Data Dictionary" sheet |
| India coverage | **23 plumes** (2023–2025): landfills in Delhi, Mumbai, Surat and Punjab; oil and gas in Assam; Bokaro coal plant; Moonidih and North Searsole coal mines. 5 rows have no emission rate. GEM says the tab is only "a subset" of public plume observations. | "Plumes" sheet |

Verdict: **usable** (non-commercial, credit GEM + Carbon Mapper, our extract stays CC BY-NC-SA 4.0), but small. Its value is GEM's checked attribution (named asset, notes).

## 2. UNEP International Methane Emissions Observatory (IMEO): MARS plumes on "Eye on Methane"

| Point | What UNEP says | Where |
|---|---|---|
| Licence | "The data may not be used for any commercial purposes", **CC BY-NC-SA 4.0**. (The general terms page says "CC BY-NC 4.0"; we follow the stricter one, BY-NC-SA.) | https://methanedata.unep.org/download-dataset , https://methanedata.unep.org/dict-mars-plumes , https://methanedata.unep.org/terms-of-use |
| Credit | Credit UNEP's IMEO **with a link to the Eye on Methane data platform**, and say whether changes were made. | Terms of use |
| Maps | UN disclaimer: boundaries and names on their maps imply no opinion on any border. | Terms of use |
| Removal | UNEP may ask at any time for its data or links to be removed; we must then remove them. | Terms of use |
| Download | Free, no sign-up: "Sources and plumes (CSV)" `https://unepazeconomyadlsstorage.blob.core.windows.net/public/unep_methanedata_detected_plumes_csv.zip` (11.8 MB, last changed 28 Dec 2026 02:58 UTC); GeoJSON version 61 MB. Page says data are updated monthly. | Download page; size from a HEAD request |
| What a plume row has | plume id, source id, satellite (e.g. "Sentinel-2 - ESA", EMIT, PRISMA, EnMAP, Landsat, Sentinel-5P), date (UTC), lat/lon (5 dp; approximate for Sentinel-5P), country, **sector** (Oil and Gas, Waste, Met Coal, Thermal Coal, Other), detecting and quantifying institution, **ch4_fluxrate** kg/h and its std, wind, notified (to government/companies). Sources file adds source type, persistency, emission status. | https://methanedata.unep.org/dict-mars-plumes |
| Note | All Sentinel-2, Landsat, EMIT, PRISMA, EnMAP plumes were re-quantified after 20 Feb 2026. Typical satellite-detectable rates: 500–10,000 kg/h. | Same |

Verdict: **best fit**: official UN source, global, sector field, emission rate, satellite name, refreshed often, a stable public file that a scheduled job may read. India coverage not measured yet (needs the 11.8 MB download, owner's OK).

## 3. Carbon Mapper (data.carbonmapper.org)

| Point | What Carbon Mapper says | Where |
|---|---|---|
| Licence | No Creative Commons licence. Own Terms of Use (updated 13 Jan 2026): a limited, revocable, non-transferable licence; display, sharing and derived works allowed, **no commercial use**, use must serve greenhouse-gas reduction. People we pass data to must be bound by "same (or substantially similar) terms". | https://carbonmapper.org/terms/ §3.1–3.5 |
| Credit | e.g. "Source: Carbon Mapper (data.carbonmapper.org)". No use of their name or logo beyond that. | §3.3, §6.2 |
| Disclaimer | Point-in-time observations, may not reflect average emissions; "as is". | §5.1, §7 |
| Access | Dashboard is a JavaScript app; Data API / STAC API; some features need an account. Automated tools that impair the service are banned. | §2.1, §2.4, https://carbonmapper.org/data |

Verdict: usable in principle, but a revocable custom licence plus an account/API, and the terms "travel" with our JSON. Not needed directly: its India plumes in GMET (source 1) already come with GEM's attribution, under GEM's CC BY-NC-SA + Carbon Mapper terms.

## Used now (owner's choice, 28 Dec 2026)

- **UNEP IMEO MARS, sharp satellites only:** the owner OK'd one download of the CSV zip (11.8 MB, 28 Dec 2026). India: 939 plumes = 409 from sharp satellites (EMIT 244, EnMAP 104, PRISMA 58, Landsat 2, Sentinel-2 1; 2022–2026), all tied to **66 sources** (30 waste, 32 oil and gas, 3 steel, 1 coal), plus 530 coarse Sentinel-5P/TROPOMI plumes (approximate positions, no source, detected by CAMS/ECMWF/SRON and Kayrros; a Copernicus credit would be needed). The owner chose the **66 sources only**.
- The zip also holds `LICENSE-CC-BY-NC-SA.txt`, confirming CC BY-NC-SA 4.0.
- `pipeline/methane.mjs` (schedule: every 3 hours, only downloads a changed file) → `web/public/data/methane.json`.
- Credit on the site (under the map and in every card): "Data: UNEP IMEO, Eye on Methane (MARS)" linked to https://methanedata.unep.org/ , the licence linked, and "Filtered to India and shortened by India Monitor". The Sources page carries the UN map disclaimer.
- Not used now: GEM's 23 plumes (most are Carbon Mapper's, with GEM's facility names), Carbon Mapper directly.

## Added 29 Dec 2026 (owner: "do all 11")

- **Coarse Sentinel-5P/TROPOMI plumes, as "rough areas":** the 530 India rows already in the same IMEO zip (no new download), on their own switch in the key, off by default. Drawn as faint dashed rings grouped in 0.2° cells, true size about 7 km (one TROPOMI pixel), never under 5 px on screen; each card says the position is only rough. Detected by the institutions IMEO names (CAMS/ECMWF, SRON, Kayrros). Credit: the Copernicus Sentinel data licence asks for "Contains modified Copernicus Sentinel data [year]", shown with the years in the card, the key and the state panel.
- **Nearest named site:** IMEO has no site names. A source gets "near X" only when a named site of the same kind from our own GEM-based files lies close: steel plants (`industry.json`, within 2 km), coal mines (`coal.json`, within 5 km, with the owner and a "Show the mine" button that opens it on the Coal mines layer; asked for by the coal layer, 30 Dec 2026), oil and gas fields (`oil-gas.json`, within 5 km of the field's centre point). GEM trackers are CC BY 4.0, credited in the card. On 28 Dec 2026 data: 7 of 66 sources get a name. GEM's methane tracker (GMET) was not used: only 4 of its 22 India rows carry names.
- **CO₂-equivalent:** the card shows "≈ a–b t CO₂e per hour" from the rate, using the US EPA page "Understanding Global Warming Potentials" (checked 29 Dec 2026, citing IPCC AR6): methane has a GWP of 27 to 30 over 100 years. Shown as a range, with a note that it is a one-moment estimate.
- **Pipeline test:** `pipeline/test/methane.test.mjs` (Node's own test runner) runs before the job in the workflow; if IMEO's columns change, the job stops and the last `methane.json` stays.
