# Health layer: sources

Checked on 28 Dec 2026 on each source's own pages. Rule: only official facts, in the
source's own words, every item linked to its source, no medical advice of our own, no alarm
wording.

## Used now

### IDSP weekly outbreak reports (NCDC, Ministry of Health & Family Welfare)

- **What:** "Disease Alerts-Outbreaks reported and responded to by States-UTs through
  Integrated Disease Surveillance Program (IDSP)", one PDF a week, listed on the
  **Weekly Outbreaks** page:
  https://idsp.mohfw.gov.in/index4.php?lang=1&level=0&linkid=406&lid=3689
- **Contents:** a table per outbreak with IDSP's Unique ID, state, district, disease, number
  of cases, number of deaths, date of start, date of reporting, current status ("Under
  Surveillance" / "Under Control") and IDSP's comment and action taken. A second table lists
  "Disease outbreaks of previous weeks reported late" (no reporting date). Week 41 of 2026
  (5–11 Oct 2026) has 38 + 3 late rows from 17 states.
- **How fresh:** reports are published some weeks after the week they cover. On 28 Dec 2026
  the newest was week 41 (file dated 15 Dec 2026). The 2026 list has weeks 1–41, all PDFs on
  idsp.mohfw.gov.in. Older years often link to Google Drive copies; we skip those.
- **Terms:** IDSP's Copyright Policy
  (https://idsp.mohfw.gov.in/index1.php?lang=1&level=0&linkid=50&lid=629): "The contents on
  this website may not be reproduced partially or fully, without duly & prominently
  acknowledging the source." Not to be used in a misleading or objectionable context, and
  the permission does not cover material marked as a third party's copyright. NCDC's own
  copyright page (ncdc.mohfw.gov.in) says the same. Hyperlinking policy: a link is not an
  endorsement. Terms & Conditions: "for reference purposes only". No robots.txt (404).
- **How we use it:** `pipeline/health.mjs` reads the list page and the newest 3 reports
  (each PDF downloaded once, cached), reads the tables with our own PDF reader
  (`pipeline/idsp-pdf.mjs`), and copies every field as written. Only plain numbers become
  numbers. The district is matched to our own map (a few official renamings such as
  Dharashiv → Osmanabad); if no match, the cross sits at the middle of the state and the
  card says so. Runs every 3 hours (continue-on-error; the last good file is kept).
- **Credit shown:** "Outbreak reports: Integrated Disease Surveillance Programme (IDSP),
  NCDC, Ministry of Health & Family Welfare", in the key's source line, in every card, and
  on the Sources page. Each card links to that week's PDF and to the Weekly Outbreaks page.
- **No advice:** cards say "As reported by IDSP. India Monitor adds no medical advice of its
  own." Disease names, status and IDSP's comment are shown in IDSP's English words (Hindi
  pages say so).

## Checked, not used (yet)

| Source | What we found | Decision |
|---|---|---|
| WHO Disease Outbreak News | WHO's copyright page licenses WHO **publications** under CC BY-NC-SA 3.0 IGO; it says nothing about website news/DON pages. WHO's robots.txt names our page reader ("WebFetch") among the bots it blocks; the terms-of-use page and the DON API did not answer. India items are rare. | Not used. Could be checked in the built-in browser with the user's OK (copyright-notice page), and only if it clearly allows reuse. |
| MoHFW (mohfw.gov.in) health campaigns | Returns HTTP 403 to automated readers. Not worked around. | Not used. Campaigns are the missing half of the layer. |
| PIB health releases (pib.gov.in) | PIB's copyright policy allows reproduction with credit, but the site (Akamai) returns 403 to every non-browser client, feeds included (found by the news session). Not worked around. | Not used. |
| data.gov.in health datasets (GODL) | Licence is fine (GODL: any lawful use, credit). Site returns 403 to fetch tools; datasets need checking in the built-in browser with the user's OK. No weekly outbreak dataset is known. | Not checked yet. Possible later source for campaigns/programme figures. |

## Not shown on purpose

- No numbers we work out ourselves (no totals per state, no trend lines).
- No ranking words ("worst", "alarming"); the key and cards use IDSP's own status words.
- The free-text comment is shown only when the reader opens it ("IDSP comment and action
  taken"), unchanged.
