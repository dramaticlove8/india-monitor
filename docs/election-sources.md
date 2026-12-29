# Election sources

Which sources the Elections layer may use, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms let a free, non-commercial website show its facts with credit, and only if it allows an automated job to read it. We never get around a block.

**Strict neutrality.** The layer shows only official facts: dates, seats, and party names exactly as the Election Commission of India (ECI) writes them. No commentary, no "who governs", no alliances (ECI reports parties, not alliances), no forecasts. ECI does not publish party colours, so no party colours are used: all shading uses neutral shades of the layer colour.

Last checked: 29 December 2026 (pages read in the built-in browser; plain page fetches only get an empty script shell from eci.gov.in). The owner approved downloading the party results on 28 Dec 2026 (see "What was downloaded" below).

## Can be used

| Source | What it gives | Terms |
|---|---|---|
| **ECI, "Terms of the Houses"** (https://www.eci.gov.in/term-of-the-houses; the page reads `https://www.eci.gov.in/eci-backend/public/api/get-election-data?page_seo_name=term-of-houses`, JSON with the table as HTML, about 8 KB) | For each of the 31 state/UT assemblies: start and end of the assembly's term (DD.MM.YYYY), number of assembly seats, Lok Sabha and Rajya Sabha seats | See "ECI terms" below. |
| **ECI, bye-elections and current elections** (https://www.eci.gov.in/election-management, https://www.eci.gov.in/bye-elections; API `get-bye-election-details?iyear=YYYY`, `election-time-line?type=5`) | Announced schedules: gazette notification, last date of nominations, scrutiny, withdrawal, **date of poll**, **date of counting**, per phase; link to ECI's press note | Same as above. |
| **ECI results site** (https://results.eci.gov.in/) | Live counting and results of the current round (now: bye-elections of October 2026). It says it shows what Returning Officers enter, and that Form-20 is final | Same as above. `robots.txt` on results.eci.gov.in: none (404). |
| **ECI Statistical Reports** (https://www.eci.gov.in/statistical-reports, tab "General Election To State Legislative Assembly") | For each assembly's latest general election: report "5 – Performance of Political Parties" (seats contested, won, votes, by party, party names as ECI writes them), "2 – List of Successful Candidates", "4 – Highlights". New site: PDF + XLSX per report (about 11 KB each, e.g. https://www.eci.gov.in/statistical-report/ae/2024/2). Older ones (2022–2023 on old.eci.gov.in) come as one ZIP per state (Goa 2022: 946 KB) | Same as above. Reports carry ECI's note that the Returning Officers' statutory forms prevail in case of dispute. |
| **ECI Statistical Reports, Lok Sabha 2024** (https://www.eci.gov.in/statistical-report/ge/2024/1) | Report "18. Party Wise Seat Won And Valid Votes Polled In Each State" (22 KB) and "12. State Wise Voters Turn Out" (13 KB). The reports leave out PC-24 Surat (won unopposed), as ECI's note says | Same as above. |
| **ECI bye-election reports** (old.eci.gov.in, "Bye-Election Results", Jan 2022 – Dec 2024) | One "Index Card" file per seat: seat, poll and declaration dates, every candidate's party and votes. None published yet for January 2025 – September 2026 | Same as above. 68 files downloaded on 29 Dec 2026 with the owner's OK (below); only the seat, date and winning party are used, never candidate names. |
| **PIB** (Press Information Bureau, https://pib.gov.in/) | ECI schedule announcements are also issued as PIB releases | Copyright Policy (https://www.pib.gov.in/content/137_1_CopyrightPolicy.aspx): material may be reproduced free of charge without prior approval, accurately, with the source prominently acknowledged. Use only as a second check of dates, linked. |

### ECI terms

- eci.gov.in has no separate copyright or reuse policy page (the site map's only legal page is "Terms and Conditions", https://www.eci.gov.in/terms-and-conditions). That page is the ECINET app's privacy policy and terms of use. It says logos, UI design and database structures are ECI's property under Indian copyright law, and asks users not to impair the service.
- It does not forbid showing facts. Election dates, seat numbers and who won are public facts announced by ECI under the Representation of the People Acts.
- **So we:** state the facts in our own short form, never copy ECI's logo, design, documents or tables wholesale, link every fact to its ECI page, and credit "Source: Election Commission of India (eci.gov.in)" next to the map. If India Monitor ever becomes a business, ask ECI first.
- `robots.txt` on www.eci.gov.in: `User-agent: *` with an empty `Disallow:` (all allowed). The job reads at most a few small JSON answers per run, with a gap between requests and an honest User-Agent.

## Checked, not used

| Source | Why not |
|---|---|
| **data.gov.in** (GODL) | Terms of use (https://www.data.gov.in/terms-of-use): reproduce accurately, not misleading, source prominently acknowledged; each dataset's own licence field applies. But its ECI datasets are only Lok Sabha 2024 tables ("Party-wise Seat Won And Valid Votes Polled In Each State during 2024", etc.), not state assembly results. The GODL page itself returned "Page not found". Could be used later for a Lok Sabha view. |
| **Lok Dhaba / TCPD** (Ashoka University) | lokdhaba.ashoka.edu.in refused the connection and tcpd.ashoka.edu.in timed out (28 Dec 2026, twice), so its licence could not be read. Not used until it can be. |
| **News sites, Wikipedia** | Not official; ECI is the primary source. |

## What this means for the layer

- **Scheduled part (live):** assembly terms and announced schedules from ECI's JSON, checked once a day. The status of each state is worked out from ECI's own dates only: "poll announced / under way" (schedule published, counting not yet done), "term ends within 6 months" (from Terms of the Houses), otherwise "next due" with the term end date.
- **Results part (fixed until the next election):** seats won by each party in each assembly's latest general election, from ECI's "Performance of Political Parties" report, read once by hand and stored in the repo. Shown as "Most seats: <party as ECI writes it> (n of N)" plus the next parties, never as "won the state" or "formed the government", because ECI does not publish that.
- **Status on 28 Dec 2026:** no general assembly election announced or under way. Last bye-elections: poll 6 Oct 2026, counting 9 Oct 2026 (5 assembly seats in Tamil Nadu, Puducherry, West Bengal and 1 Lok Sabha seat in Assam). Terms ending soonest: Manipur 13.03.2027, Goa 14.03.2027, Punjab 16.03.2027, Uttarakhand 28.03.2027, Uttar Pradesh 22.05.2027.
- **Credit line:** "Source: Election Commission of India (eci.gov.in). Party names as ECI writes them."

## What was downloaded (28 Dec 2026, with the owner's OK)

- For each of the 31 assemblies' latest general election: ECI report "5 – Performance of Political Parties" and report "3 – List of Political Parties" (full party names), as XLSX only, about 0.6 MB in all. 20 from the new site's report pages; 11 (the 2022–23 elections) as single XLSX files picked from old.eci.gov.in's normal download page, not the whole ZIPs.
- Read by `pipeline/election-results.mjs` into `pipeline/election-results.json` (seats won and contested, and vote share, by party). The report files themselves are not in git and are not published.
- ECI's reports say they are prepared for academic and research purposes from secondary data, and that the statutory forms of the Returning Officers are final. The card links each state's report, and the layer shows only seat counts, never a "winner".
- `pipeline/elections.mjs` reads ECI's data feed (term table, poll schedules, bye-elections) and ECI's results site (front page and the current round's party pages) every 3 hours; nothing else is downloaded.

## What was downloaded (29 Dec 2026, with the owner's OK)

- Turnout: ECI report "4 – Highlight" for each of the 31 assemblies' latest general election (XLSX, about 8 KB each, 0.27 MB in all): 20 from the new site, 11 picked singly from old.eci.gov.in's download page. We keep the row "Polling Percentage (Excluding Postal Ballots)" (total, men, women), electors, and women elected.
- Lok Sabha 2024: reports 18 and 12 (above). ECI serves them as old .xls files; they were saved as .xlsx in Excel (read-only, macros off) before reading.
- Two saved copies of past counting-day pages from web.archive.org (Haryana Oct 2024 party table, Bihar Nov 2025 front page), only to test the results-site reader; not used as data. The reader's counts matched ECI's final reports for both.
- Bye-elections: the 68 assembly "Index Card" files from old.eci.gov.in's six half-year pages (Jan 2022 – Dec 2024) for seats whose bye-election came after that assembly's latest general election (XLSX, 0.84 MB in all). Lok Sabha seats and seats of houses re-elected since are left out. Read by `pipeline/election-results.mjs` (`byeElections`): seat, declaration date, winning party, and whether it was won unopposed (2 seats in Sikkim, Oct 2024).
- None of these files is in git or published.
