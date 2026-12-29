# Business news layer: sources

## Stories
The layer only reads `web/public/data/stories.json` (topics `economy` and `business`), made by the news job.
News sources and their terms: `docs/news-sources.md`.

## State shading: RBI, Handbook of Statistics on Indian States 2025-26

| | |
|---|---|
| **Publication** | Reserve Bank of India, *Handbook of Statistics on Indian States 2025-26*, published 30 Nov 2026: https://www.rbi.org.in/Scripts/AnnualPublications.aspx?head=Handbook+of+Statistics+on+Indian+States |
| **Tables used** | Table 19, Per Capita Net State Domestic Product (Current Prices), ₹; Table 21, Gross State Domestic Product (Current Prices), ₹ lakh. Years 2019-20 to 2025-26 (some states only to 2023-24 or 2024-25). |
| **Original source** | Each table says: "Source: National Statistics Office, Ministry of Statistics and Programme Implementation, Government of India." The credit names both. |
| **Terms** | RBI's copyright policy (https://www.rbi.org.in/Scripts/Disclaimer.aspx, read 29 Dec 2026): material "may be reproduced accurately and without modification, subject to appropriate acknowledgement". Not for implying RBI endorsement. The PDFs carry no terms of their own. |
| **How we show it** | Every figure exactly as printed (stored as text, e.g. "3,17,801"), with year, unit and credit. The map compares one year, 2023-24, the latest year every state and UT has a per capita figure; shades are equal-count groups (about a fifth of the states each), and the key shows the lowest and highest printed figure in each shade. |
| **How it is fetched** | Not on the schedule. RBI's document server (rbidocs.rbi.org.in) answers automated requests with a bot check (29 Dec 2026), so it is not fetched by our tools. The owner downloaded the two PDFs in a browser; `pdftotext -layout` + `node pipeline/rbi-state-economy.mjs t19.txt t21.txt` writes `web/public/data/state-economy.json`. Redo once a year when a new handbook comes out. |
| **Not in the tables** | Lakshadweep; Dadra and Nagar Haveli and Daman and Diu. Jammu & Kashmir figures from 2019-20 are for the Union Territory. |

## Ruled out
- **State-wise GST collections** (gst.gov.in, Excel): the GST Council's copyright policy (https://gstcouncil.gov.in/en/copyright-policy) allows reproduction only "after taking proper permission by sending a mail". Not used.
- Official business news sources (MoSPI, Commerce, DPIIT, Finance, CCI, IRDAI, PFRDA): checked by the news session on 29 Dec 2026, none usable; see `docs/news-sources.md`.
