# Farming and crops sources

Which farming sources India Monitor uses, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms allow a free website to show its data with credit, and only if it allows an automated job to read it. We never get around a block.

Last checked: 29 December 2026.

## Main source: Agmarknet daily mandi prices on data.gov.in (allowed)

| | |
|---|---|
| **Dataset** | "Current Daily Price of Various Commodities from Various Markets (Mandi)": https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi |
| **Publisher** | Directorate of Marketing and Inspection (DMI, Agmarknet), Department of Agriculture and Farmers Welfare, Ministry of Agriculture and Farmers Welfare, on the Open Government Data (OGD) Platform India |
| **Licence** | Government Open Data License – India (GODL), shown on the dataset's API tab (read 28 Dec 2026): https://www.data.gov.in/Godl |
| **Updates** | Daily ("Granularity: Daily"). Page last updated 28/12/2026. Source web service: "Variety-wise Daily Market Price". |
| **Fields** | State, District, Market, Commodity, Variety, Grade, Arrival date, Min / Max / Modal price (₹ per quintal) |
| **API** | `GET https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070?api-key=…&format=json&limit=…&offset=…&filters[commodity]=…` |
| **Key** | The same free personal data.gov.in key as the air quality job, only in the GitHub Actions secret `DATA_GOV_IN_KEY`, never in code. |

What the licence (GODL) says (same as for the CPCB air quality data, see `docs/air-quality-sources.md`):
- Any lawful use, commercial or not, including showing the data on a website, worldwide and free.
- **Credit is required**: provider, year, name of the data, repository, date (dd/mm), link, and the licence with its link. Several datasets may be credited on one page (we use the Sources page) as well as on the map.
- **No endorsement**: we must not suggest that the Ministry, DMI, Agmarknet or data.gov.in supports India Monitor.
- No warranty, and the data may stop.
- Not covered: official names, logos and symbols. We use the names as plain text in the credit only, and never a logo.

Our credit line (map key, every card, Sources page):

> Directorate of Marketing and Inspection (Agmarknet), Ministry of Agriculture and Farmers Welfare, *year*, Current Daily Price of Various Commodities from Various Markets (Mandi), Open Government Data Platform India, *dd/mm*, https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi. Published under the Government Open Data License – India: https://www.data.gov.in/Godl

data.gov.in Terms of Use (https://www.data.gov.in/terms-of-use): reproduced data must be accurate, not used in a misleading context, and the source prominently acknowledged. So prices are shown as reported and never "fixed"; only rows with no price, a minimum above the maximum, or a likely typing slip (see below) are left out.

### How we read it (gently)

data.gov.in has blocked heavy use before, so `pipeline/farming.mjs`:
- reads at most once every **6 hours** (the last read time is kept in `farming.json`); on the other runs it does nothing;
- makes **one small filtered request per crop** (`filters[commodity]=…`, up to 1,000 records, at most 4 pages), one at a time, 1.5 seconds apart: 15 requests per read. The filter is a loose word match (a query for "Onion" also brings "Onion Green"), so the job keeps only the exact commodity names it wants and drops duplicate records. First real read, 28 Dec 2026: 6,044 records, 20 states;
- **early reads**: the dataset holds the current day's arrivals, so a morning read has only the mandis that have reported so far. A state or crop missing from a read keeps its last price, up to 7 days old and shown with its own date. An all-India price from fewer than half the last file's mandis does not replace one at most 2 days older.
- **shared with the prices layer**: the same read also covers onion, potato and tomato. The raw records (no key) are saved to `pipeline/.cache/mandi-records.json`, and the "Fuel and food prices" job reads them first, so data.gov.in is not asked twice. It makes its own small requests (one per metro) only when the file is older than 7 hours or those vegetables failed.

Not found on the site: a stated rate limit for the API.

### What India Monitor works out itself (not official figures)

- **State price** for a crop: the median (middle value) of the modal prices of the state's mandis that reported in the last 7 days (each mandi and variety counted once, newest day). Varieties are taken together (the card says how many).
- **Range**: the lowest minimum and highest maximum among those mandis.
- These are labelled as worked out from Agmarknet data. They are wholesale mandi prices, not shop prices; the key and card say so.

## MSP: Press Information Bureau releases (allowed)

| | |
|---|---|
| **What** | Minimum Support Prices (MSP) of kharif and rabi crops, ₹ per quintal, as approved by the Cabinet Committee on Economic Affairs |
| **Releases used** | Kharif, Marketing Season 2026-27 (posted 13 May 2026, also gives the 2025-26 figures): https://www.pib.gov.in/PressReleasePage.aspx?PRID=2260618 · Rabi, Marketing Season 2026-27 (posted 1 Oct 2025, also gives 2025-26): https://www.pib.gov.in/PressReleasePage.aspx?PRID=2173566 · Rabi, Marketing Season 2027-28 (posted 30 Sep 2026): https://www.pib.gov.in/PressReleasePage.aspx?PRID=2316941 |
| **Terms** | PIB's copyright policy (https://www.pib.gov.in/content/102_2_Copyright-Policy.aspx, read 29 Dec 2026): material "may be reproduced free of charge" without prior approval, reproduced accurately, not in a misleading context, and "the source must be prominently acknowledged". MSP figures are PIB's own (not third-party material). |
| **How read** | Once, by hand, in a browser with the owner's OK (29 Dec 2026). PIB refuses automated readers, so there is no job: the figures are typed into `pipeline/farming-msp.json` with each release's title, date and link. Only a few dozen numbers a year. |
| **Credit** | "MSP: Press Information Bureau, Government of India" on the map key and cards; each MSP figure links to its release. |

Seasons: a kharif marketing season (KMS) runs October to September and a rabi marketing season (RMS) April to March, as the government labels them. A price is compared with the MSP of the season its date falls in. Where the government sets more than one MSP for a crop, the main grade is used: common paddy (Grade A paddy for "Paddy(Fine/Superfine/Grade A)" rows), hybrid jowar (Maldandi for rows of that variety), yellow soybean and medium staple cotton; the card names the grade. Basmati and rice have no MSP and show none.

**To do each year**: add the new kharif season (release around May–June) and rabi season (around September–October) to `pipeline/farming-msp.json`.

## What else India Monitor works out (not official figures)

- **Daily history**: each state's daily middle price per crop, kept 60 days in `farming.json`; the week change (newest day against 7 days before) and the 30-day line come from it.
- **Grades**: when the grades (or varieties) sold in at least a tenth of a state's mandis differ in price by 40% or more, they are shown apart, most mandis first.
- **Typing slips**: a price more than 3 times above or below the crop's all-India middle is left out (e.g. ₹ per kg typed as ₹ per quintal). The card says so. No price is ever changed.
- **All-India middle**: the median over all states' mandis, used for the shading and the key.
- **District prices**: the median of a district's mandis; districts are matched to our map's names by spelling, a small list of renamed districts, and very close spellings within the same state. Districts newer than our map are left out of the district shading (their mandis still count for the state).
- **Season notes** ("Rabi crop: harvested Mar–May") are a rough general guide written by India Monitor, not an official calendar.

## Sowing progress and crop area (not used yet)

- Department of Agriculture and Farmers Welfare (https://agriwelfare.gov.in/): weekly crop sowing figures are published as PDFs and press notes. We found no reuse terms: the copyright page address we tried (`/en/Copyright`) does not exist (28 Dec 2026). **Not used** until its terms are found and allow reuse.
- PIB press releases on sowing progress: not checked yet for this layer.
- data.gov.in datasets of crop area and production are yearly, not current; a later step could add them (GODL) if wanted.
