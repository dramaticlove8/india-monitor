# Internet outage sources

Which sources the Internet layer may use, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms let a free, non-commercial website show its data with credit, and only if it allows an automated job to read it. We never get around a block.

We never say *why* the internet is down unless the source itself says so. Words such as "government shutdown" appear only when they are the source's own words or its own cause label.

Last checked: 28 December 2026. Nothing has been downloaded yet for the site.

## Can be used (non-commercial, with credit)

| Source | What it gives | Detail level | Terms |
|---|---|---|---|
| **Cloudflare Radar** outage annotations (API `GET /radar/annotations/outages?location=IN`) | Outages that Cloudflare's team has confirmed and written up: start and end time (or still ongoing), a short description, a link to their report, an outage type (nationwide, regional, network, platform) and a cause label (for example `GOVERNMENT_DIRECTED`, `POWER_OUTAGE`, `CABLE_CUT`, `UNKNOWN`) | Country (`IN`) and the networks (ASNs) affected. The state is not a separate field; it appears only in a free-text `scope` field (example in the docs: "Colima, Michoacán, México") when Cloudflare writes one | Cloudflare's Radar docs say the API data "is made available under the CC BY-NC 4.0" licence: https://developers.cloudflare.com/radar/ . The API is free but needs an **API token** (custom token, permission *Account → Radar → Read*): https://developers.cloudflare.com/radar/get-started/first-request/ . No rate limit stated. |
| **SFLC.in Internet Shutdowns Tracker** (internetshutdowns.in) | Shutdowns ordered in India: state, district(s), network affected (mobile, broadband, both), nature (preventive or reactive), shutdown window, duration, status (active or ended), a short description and, when public, the order PDF | State and district | Footer: content licensed under **CC BY-NC-SA 4.0** "unless otherwise indicated"; SFLC.in's terms name internetshutdowns.in as covered and add that commercial use needs SFLC.in's written consent: https://sflc.in/terms-and-conditions/ . `robots.txt` allows all pages (`Allow: /`). |

Notes:
- **Cloudflare Radar:** the radar.cloudflare.com pages themselves (About, Outage Center) refused our reader (HTTP 403), so the licence above comes from Cloudflare's own developer docs. The user can open https://radar.cloudflare.com/about in a normal browser to double-check the credit wording. Suggested credit: "Data: Cloudflare Radar, CC BY-NC 4.0" with a link to the outage's Radar report.
- **Cloudflare token:** the user must create the token in their own Cloudflare account and add it as a GitHub Actions secret (for example `CLOUDFLARE_RADAR_TOKEN`). It never goes in code or chat. The existing deploy token is for Pages only; a separate read-only Radar token is safer.
- **Cloudflare states:** we only shade a state when Cloudflare's `scope` text names it clearly. Otherwise the outage is shown as a national or network notice.
- **SFLC.in:** there is no API or feed. The job would have to read the public list page (`/india-shutdowns/`, 94 pages, filters by state and status) and the newest entries' pages, slowly and with an honest User-Agent. A GitLab repo is linked in the footer (https://gitlab.com/sflcin/internetshutdowns.in); it may hold the data in a cleaner form; not checked yet.
- **SFLC.in share-alike:** the JSON file we make from it must also be CC BY-NC-SA 4.0, and the site must say so next to the credit. Suggested credit: "Source: SFLC.in Internet Shutdowns Tracker, CC BY-NC-SA 4.0".
- **SFLC.in freshness:** the tracker is built from newspaper reports, so entries can come days later. On 28 December 2026 the newest entry was published 13 December 2026 (Udaipur, Rajasthan, ended). It has 936 events in all. Some entries say no official order was published; we show that wording as it is.
- **SFLC.in old "Active" entries:** the first live run (28 December 2026) found 10 entries still marked "Active", 8 of them from 2021–2022 (exam and unrest shutdowns that clearly ended long ago). The status is evidently not always updated. So an entry still "Active" more than 14 days after it was listed is shown greyed as "Not updated", never as "down now" (the owner's choice).
- **SFLC.in cause:** its entries are about *ordered* shutdowns, so the tracker itself states that an order was made. We still show its own words ("Preventive", "Reactive", the description) and never add our own.
- **If India Monitor ever becomes a business**, both sources need permission first (both are non-commercial licences).

- **SFLC.in history (29 Dec 2026):** the list page embeds SFLC.in's own chart data (totals per year since 2012 and the top 10 states) as JSON; we copy those numbers as they are. The owner OK'd reading all 94 list pages once (about 3.7 MB, 1.5 s apart): 936 entries, matching SFLC.in's count, and our per-year counts match its chart exactly. SFLC.in's state chart lists "Jammu and Kashmir" (449) and "Jammu & Kashmir" (5) apart; we count both as one state (454).
- **Cloudflare traffic (29 Dec 2026):** `GET /radar/netflows/timeseries?location=IN&dateRange=7d&aggInterval=1h&normalization=MIN0_MAX` and `GET /radar/traffic_anomalies?location=IN&dateRange=7d&status=VERIFIED`, same "Radar Read" token and the same CC BY-NC 4.0 data licence. The values are relative, not user counts, and a dip is not proof of a shutdown; the site says so.

- **SFLC.in lengths (29 Dec 2026):** SFLC.in's GitLab repository (gitlab.com/sflcin/internetshutdowns.in, GPL-3.0 website code) holds no data, and the site has no public export, so the length of each shutdown comes from its own entry page ("Duration (hours)", else the "Shutdown Window"). The owner OK'd reading all 936 entry pages once (about 14 MB, 1.5 s apart).
- **Cloudflare per company and per state (29 Dec 2026):** netflows takes `asn` (one or more AS numbers, combined into one line) and `geoId` (GeoNames ids; `/radar/geolocations?location=IN` lists India's regions as `ADM1`). Same token and licence. The lines are relative to themselves, not user counts.

- **Cloudflare outages of the last 12 months and speed tests (31 Dec 2026):** the same outage annotations with `dateStart` a year back, and `/radar/quality/speed/summary` (medians from people who ran Cloudflare's speed test, not a survey). Same token and licence.
- **SFLC.in orders and districts (31 Dec 2026):** taken from the entry pages already read for lengths (no new download). The order link points to the PDF SFLC.in hosts; we link it, we do not copy it.

## Not usable without permission

- **TRAI** (internet subscribers by service area): its Copyright Policy (https://www.trai.gov.in/website-policy, read 31 Dec 2026) allows free reproduction only after asking permission by email, accurately and with the source acknowledged. Draft request: `docs/trai-permission-email.md`. data.gov.in refused our reader (HTTP 403), so its licence for TRAI data is unchecked.

| Source | Reason |
|---|---|
| **IODA** (Georgia Tech, ioda.inetintel.cc.gatech.edu) | Has the best detail (signals for 39 Indian regions, plus networks), and its API answers without a key. A permission email is drafted in `docs/ioda-permission-email.md` for the owner to send. But every API answer says "Copyright (c) 2021-2026 Georgia Tech Research Corporation. All Rights Reserved.", and no data licence or terms page was found (the site is a script-only app; the API software licence on GitHub allows only academic research and education). So it needs written permission from IODA first. Its events have no cause field. |

## What this means for the layer

- Cloudflare Radar gives confirmed outages with a cause label, mostly at country and network level.
- SFLC.in gives officially ordered shutdowns with state and district, but late and by reading web pages.
- Together they would allow: states shaded for SFLC.in shutdowns (active or in the last 7 days), and a national or network notice for Cloudflare outages that name no state.
