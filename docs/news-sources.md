# News sources

Which news sources India Monitor uses, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms allow a free website to show its headlines and links, and only if it allows an automated job to read it. We never get around a block.

Last checked: 29 December 2026.

## Used now (`pipeline/news.mjs`)

| Source | Feed | What we show | Terms |
|---|---|---|---|
| **BBC News** (India page, English) | https://feeds.bbci.co.uk/news/world/asia/india/rss.xml | Headline and summary exactly as in the feed, credited "BBC News" with a link | A person's non-business website may show the BBC News RSS feed if it is not changed and BBC is credited with a link nearby: https://www.bbc.co.uk/usingthebbc/terms/can-i-use-bbc-content/ . Business use needs BBC's permission. |
| **Reserve Bank of India** press releases (official) | https://rbi.org.in/pressreleases_rss.xml | Title and the first sentences of the release, word for word, credited to RBI | "may be reproduced accurately and without modification, subject to appropriate acknowledgement of the RBI as the source": https://www.rbi.org.in/Scripts/Disclaimer.aspx |
| **Reserve Bank of India** speeches (official; added 29 Dec 2026) | https://rbi.org.in/speeches_rss.xml | Title and first sentences, word for word, credited to RBI (podcasts skipped; kept 14 days) | Same RBI terms as the press releases |
| **PARI**, People's Archive of Rural India (added 29 Dec 2026) | No RSS. The job reads the same public list PARI's own pages load: `https://ruralindiaonline.org/api-proxy/api/articles?…&locale=en` (40 newest, one request). PARI's robots.txt allows all reading. | Title and the strapline exactly as PARI wrote them, in English; the writers' names as PARI lists them; "PARI" with a link to the story; "CC BY-NC-ND 4.0" with a link to the licence. The state and district come from PARI. | PARI's own stories are under Creative Commons Attribution-NonCommercial-NoDerivatives 4.0: anyone may share them unchanged, not for business, crediting the writers and PARI: https://ruralindiaonline.org/copyrights |
| **Factly** (fact checks, data stories; added 29 Dec 2026) | https://factly.in/feed/ | Headline and summary from the feed (WordPress's "The post … appeared first on Factly" footer removed), writer, "Factly" with a link, "CC BY 4.0" with a link. Telugu items are skipped. | Site footer: "Except for videos, content on this site is licensed under a Creative Commons Attribution 4.0 International License": https://factly.in/ |
| **Alt News** (fact checks) | https://www.altnews.in/feed/ | Same, "CC BY 3.0" | Site footer: "Content licensed under CC BY 3.0": https://www.altnews.in/terms-and-conditions/ |
| **BOOM** (fact checks) | https://www.boomlive.in/feed | Headline and summary exactly as in the feed, writer, "BOOM" with a link, "CC BY-ND" with a link to BOOM's guidelines | "BOOM is making available this content under a Creative Commons — Attribution/No derivatives license": no edits, writer credited, BOOM credited with a link: https://www.boomlive.in/republishing-guidelines . (Its logo and separate-image rules are for republishing whole articles; we show only the headline and summary.) |

Notes:
- **Fact checks** get the topic "Fact check", no state and no map dot (the places in a fact check are often the false claim's), and at most 12 are kept so they do not crowd out the news. Factly's data stories keep their normal topic.
- The site is English only (user's decision, 29 Dec 2026). BBC News हिंदी, Alt News हिंदी, BOOM हिंदी and PARI's Hindi versions all allowed reuse but are no longer read. We never translate or rewrite stories.
- BBC's India feed also carries stories about other countries. The job keeps only India stories.
- **BBC News Business** (https://feeds.bbci.co.uk/news/business/rss.xml) was tested on 28 Dec 2026: 50 stories over six months, none about India. Not used. Business news comes from the India feed, as topic "business".
- Most RBI releases are routine (auctions, weekly figures, penalties). The job keeps the notable ones.
- PARI posts a few stories a week, and nearly every story names its state and district, so the job reads its 40 newest and keeps them for 30 days (the others: 7). This gives the map most of its news dots. Year-end round-ups and pieces PARI files under its Mumbai office get no state or map dot.
- **If India Monitor ever becomes a business** (for example the paid daily brief in the project draft), BBC's permission is needed first, and PARI's too (its licence is non-commercial).

## Allowed, but not used yet

| Source | Why not yet |
|---|---|
| ISRO press releases | No feed and no dates; the newest item was from 2025. |
| Kerala PRD | Free reuse, but the releases are Malayalam PDFs. |
| Bihar, Delhi portals | Free reuse, but no news page with releases (rechecked 29 Dec 2026). |
| West Bengal portal | Free reuse, but its press release list stops at October 2025. |
| Jharkhand portal (jharkhand.gov.in) | Free reuse, but its "News Updates" are few and undated. The press office's own site (prdjharkhand.in/iprd) has daily dated releases but says "All Rights Reserved", and the portal's policy does not cover it: needs permission. |
| PRS Legislative Research | CC BY 4.0 (site footer), but no RSS feed found. |
| Global Voices (India feed) | CC BY 3.0, free to republish with the writer named. Not added: about 2 India items a month, several about other countries, and some partner pieces are under other terms. |

## Need permission by email first

Their copyright pages say content may be reproduced free of charge "after taking proper permission by sending a mail":
NDMA, MEA, Competition Commission of India (mergers, penalties), Assam, Uttar Pradesh, Karnataka, Rajasthan, Gujarat, Uttarakhand, Odisha, Jammu and Kashmir.

No copyright policy found (so permission is needed): Madhya Pradesh (has Hindi and English RSS feeds at mpinfo.org), Election Commission, Maharashtra, Telangana, Punjab, Andhra Pradesh, Chhattisgarh.

## Not usable

| Source | Reason |
|---|---|
| PIB | Its website blocks automated reading (Akamai "Access Denied", rechecked 29 Dec 2026). Its feed has only titles and links. |
| The Hindu, Indian Express, Hindustan Times (and Live Hindustan, Mint), NDTV, Scroll, The Telegraph, Dainik Bhaskar, Amar Ujala, Dainik Jagran, Onmanorama, OdishaTV | Terms allow personal, non-commercial use only, and most ban automated reading. |
| Deccan Herald, The Sentinel, ThePrint, Free Press Journal | Block automated visitors (Cloudflare check). |
| The Tribune, New Indian Express, Assam Tribune, Arunachal Times, Shillong Times, Navhind Times, Greater Kashmir, Deccan Chronicle, The Statesman | No terms of use found, so all rights reserved. Would need permission. |
| X (Twitter) | No free plan: about $0.005 per post read; its terms forbid other ways of reading. |
| MyGov | Terms ban bots. |
| Tamil Nadu DIPR | Press releases are images of paper. |
| Down To Earth, Gaon Connection, Mongabay India (and Hindi), Citizen Matters | Personal, non-commercial use only, or permission needed first (checked 29 Dec 2026). |
| IndiaSpend (now ISignal) | Paid subscription; no reuse terms. |
| UN News | Allowed only if the UN is told each time ("the United Nations is advised"). |
| SEBI | Permission by email first (website-policy.html). |
| Carbon Brief | Allowed (CC BY-NC-ND) but almost no India stories (0 of 12 on 29 Dec 2026). |
| The Conversation | CC BY-ND, but asks for a tracking pixel and its logo; little India news. |
| IPS (Inter Press Service) | Paid reprint rights. |
| Rest of World, India Together, The Wire, IMD | No licence found on their sites. |
| DD News (ddnews.gov.in) | "May NOT be copied, reproduced partially or fully, without due permission" (copyright-policy, checked 29 Dec 2026). |
| EastMojo (Northeast) | Written permission needed to reproduce anything (terms-of-use). |
| Akashvani News / AIR (newsonair.gov.in) | No copyright or reuse policy on the site, so all rights reserved. |
| State press offices of Mizoram, Arunachal Pradesh, Nagaland, Sikkim, Uttarakhand | No copyright or reuse policy found on their sites (29 Dec 2026), so all rights reserved. Haryana, Himachal, Manipur, Meghalaya, Goa press sites did not load. |
| Village Square, India Water Portal, Land Conflict Watch | No reuse licence on their sites. |
| Google News | An aggregator, not a publisher: its links go to other outlets (most ruled out above), and its terms do not allow showing its feeds on another site. |
| The Better India | Personal use only; blocks automated visitors. |
| Newschecker | "All Rights Reserved". |
| Fact Crescendo, Behanbox, Article 14, NewsMeter, Newsclick | No licence on their sites, so all rights reserved. |
| Dialogue Earth, Khabar Lahariya | Blocks automated visitors (Cloudflare) / all rights reserved. |
| Supreme Court | Blocks automated reading. |
| Times of India, Navbharat Times, Imphal Free Press, Nagaland Post | Not checked (site not reachable from our tools). |
| MoSPI / NSO (GDP, IIP, CPI, PLFS) | Licence is open (free reuse, even commercial, with credit), but the release list loads only from `/api/`, which its robots.txt forbids. Checked 29 Dec 2026. |
| Ministry of Commerce, DPIIT | Refuse our requests (403). |
| Dept of Economic Affairs (Finance) | No copyright or reuse policy; "All rights reserved". finmin.gov.in did not answer. |
| IRDAI, PFRDA | robots.txt forbids all automated reading; PFRDA also "All rights reserved". |
