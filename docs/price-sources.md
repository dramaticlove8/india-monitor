# Fuel and food price sources

Which price sources the **Fuel and food prices** map layer uses, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms allow a free website to show its figures with credit, and only if an automated job may read it. We never get around a block.

Last checked: 28 December 2026.

## Petrol and diesel: PPAC (allowed, with prominent credit)

| | |
|---|---|
| **Table** | "Retail Selling Price (RSP) of Petrol and Diesel in Metro Cities Since 16.6.2017": https://ppac.gov.in/retail-selling-price-rsp-of-petrol-diesel-and-domestic-lpg/rsp-of-petrol-and-diesel-in-metro-cities-since-16-6-2017 |
| **Publisher** | Petroleum Planning & Analysis Cell (PPAC), Ministry of Petroleum and Natural Gas, Government of India |
| **Terms** | https://ppac.gov.in/terms-conditions |
| **File** | A daily PDF linked as "Current" on that page, for example `…/uploads/page-images/1798435532_PP_9_a_DailyPriceMSHSD_Metro_28.12.2026.pdf`. About 3.3 MB, 35 pages (the full history since 2017, newest day first). |
| **What it gives** | Petrol and diesel price in ₹ a litre in Delhi, Mumbai, Chennai and Kolkata, one row per day. |

What the terms say:
- Material on the site "may be reproduced free of charge", with the source **prominently acknowledged**.
- Material that belongs to a third party is not covered. The metro price table is PPAC's own.

The PDF's own note (page 35) says: "RSP of Petrol/Diesel is for IOC" and "Daily Price change is applicable from 6.00 AM". So the prices are those at **Indian Oil (IOC/IOCL) outlets**; other companies' pumps can differ a little. The tap card says so.

How we read it:
- `pipeline/prices.mjs` reads the page, finds the "Current" PDF link, and downloads the PDF **only when that link has changed** since the last run.
- The PDF has no table data in any other format, so it is read with our own small PDF text reader (`pipeline/pdf-text.mjs`, no outside libraries). The job checks the heading ("Retail Selling Price of Petrol / Diesel", the four cities in order) and that each price is a sensible number, and fails loudly if the table changes.
- From page 1 it takes the newest day, and for each city the day the price last changed (or "unchanged since at least" the oldest day on page 1).

Our credit (tap card and key): *Source: Petroleum Planning & Analysis Cell (PPAC), Ministry of Petroleum and Natural Gas, Government of India, Retail Selling Price (RSP) of Petrol and Diesel in Metro Cities*, linked to the PDF.

## Onion, tomato and potato: Agmarknet on data.gov.in (allowed, GODL)

| | |
|---|---|
| **Dataset** | "Current Daily Price of Various Commodities from Various Markets (Mandi)": https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi |
| **Publisher** | Agmarknet (Directorate of Marketing & Inspection, Ministry of Agriculture and Farmers Welfare), on the Open Government Data Platform India |
| **Licence** | Government Open Data License – India (GODL): https://www.data.gov.in/Godl |
| **Updates** | Daily. Each row is one commodity and variety at one mandi on one day: state, district, market, commodity, variety, grade, arrival date, and min / max / modal price in **₹ a quintal** (100 kg). |
| **API** | `GET https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070?api-key=…&format=json&limit=200&filters[state.keyword]=…&filters[district]=…` |
| **Key** | Our own key, only in the GitHub Actions secret `DATA_GOV_IN_KEY` (the same one the air quality job uses), never in code. |

What GODL says (same licence as the air quality data, see `docs/air-quality-sources.md`):
- Free use, adaptation and display for any lawful purpose.
- **Credit required** with provider, year, data name, repository, date (dd/mm), URL and licence.
- **No endorsement**: we never suggest that Agmarknet, the Ministry or data.gov.in supports India Monitor. Their logos are not covered and are not used.

Our credit line (tap card and key):

> Agmarknet, Directorate of Marketing & Inspection, Ministry of Agriculture and Farmers Welfare, *year*, Current Daily Price of Various Commodities from Various Markets (Mandi), Open Government Data Platform India (data.gov.in), *dd/mm*, https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi. Government Open Data License – India (GODL): https://www.data.gov.in/Godl

How we read it (kept small: the site has blocked heavy use before):
- **First, the farming layer's shared rows** (owner's choice, 28 Dec 2026). `pipeline/farming.mjs` runs just before this job in the same workflow, reads the same dataset (onion, tomato and potato included, one filtered request per commodity) and saves every raw row, without the key, to `pipeline/.cache/mandi-records.json` (kept between runs by the workflow's cache). `pipeline/prices.mjs` uses that file when it is under 7 hours old and the farming job read all three vegetables, so the two layers do not ask data.gov.in twice. The card's date is the time the farming job read the data.
- **Only when that file is missing, too old, or lacks a vegetable**, the job asks data.gov.in itself: one filtered request per city district (state + district, at most 200 rows): Delhi; Mumbai (then Thane, for Vashi APMC); Chennai (then Thiruvallur, then Chengalpet); Kolkata. A city's next district is read only while a vegetable is still missing, so 4–7 small requests a run.
- For each vegetable the job takes the newest day at the city's **main mandi** (Delhi: Azadpur; Mumbai: Mumbai / Vashi APMC; Kolkata: Bara Bazar (Posta), Sealdah Koley Market), else another mandi in the same district, marked "not the main mandi".
- **Chennai is different.** Its wholesale market, Koyambedu, is not in the Agmarknet data: none of the 6,044 rows read on 28 Dec 2026 (all states, including every onion, tomato and potato row) named it, and no row had the district "Chennai". All Tamil Nadu rows near Chennai are **Uzhavar Sandhai**, the state's farmers' markets, where farmers sell straight to shoppers. With the owner's OK (28 Dec 2026) Chennai uses only the farmers' markets inside the city, in this order: Ambattur (Thiruvallur district), then Pallavaram, Nanganallur, Medavakkam, Jameenrayapettai (Chengalpet district). Farther markets in those districts (for example Tiruthani) are never used. The card's heading and note say these are farmers' markets, not wholesale mandi prices, and should not be compared with the other cities.
- A mandi that did not report today keeps its last price, with its own date, for up to 7 days; older prices are dropped.
- The site shows ₹ a kg (the quintal price ÷ 100) and says so. The big number is the **modal price** ("most trades"), with the min–max range. These are **wholesale mandi prices, not shop prices**, and the card says so.
- First live run (28 Dec 2026): Delhi, Mumbai and Kolkata had all three; the Chennai district returned no rows that day. Chennai's farmers' markets were found the same day in rows already saved by the farming job (no new download).

- **11 more cities, vegetables only** (owner's choice, 29 Dec 2026), from the shared rows only (no extra requests): Bengaluru (Bengaluru APMC, Binny Mill), Hyderabad (Bowenpally, Gudimalkapur, Mahboob Manison), Ahmedabad (Chimanbhai Patel Market, Vasana), Pune (Manjri, then the other Pune yards), Nagpur (APMC Nagpur), Jaipur (Jaipur F&V), Indore, Bhopal, Guwahati (Pamohi/Garchuk), Dehradun and Jammu (Narwal). Each city is limited to these main markets, never another market of its district. Chosen from the rows of 28 Dec 2026. Left out: Lucknow, Patna, Thiruvananthapuram, Bhubaneswar and Chandigarh (no main-market rows that day) and Kochi (its Ernakulam markets reported several times the wholesale level, e.g. potato ₹66 a kg against an all-India ₹14, so they look like retail markets). PPAC's daily table covers only the four metros, so these cities have no fuel prices; their cards say so.
- **Worked out by India Monitor (not by Agmarknet):** a market's one price when it reports several varieties (the middle of their modal prices); the **all-India typical price** (the middle of the modal prices of all mandis reporting that day, each mandi once, only with at least 20 mandis); the **change over about a week** (against the latest day 7–10 days earlier) and the red tag (up 30% or more, and at least ₹3 a kg). The card says these are India Monitor's figures.
- **History:** Agmarknet's dataset only holds the latest days, so the vegetable history is built up run by run from 28 Dec 2026 and kept 60 days. Fuel history comes from the same PPAC PDF (about the last four months, every day) and is joined with the last file, so it keeps growing.

## How often

The data job runs every 30 minutes, but `pipeline/prices.mjs` skips its run when **both** sources were read less than 6 hours ago. A failed source is tried again next run; the other source's prices stay with their own dates. PPAC changes prices at 6 AM, so four reads a day is plenty.

## Not used

- **DoCA Price Monitoring Cell** (Department of Consumer Affairs, fcainfoweb.nic.in): daily **retail** prices of 22 essential foods in many cities, which would be the best source for shop prices. Its reuse needs permission asked by email, so it is **not used**. We may ask later.
- Oil companies' own price pages (IOCL, BPCL, HPCL), news sites and price aggregators: their terms were **not checked**, because PPAC already publishes the official metro figures with clear reuse terms. Not used.
