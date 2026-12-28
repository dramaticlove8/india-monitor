# News sources

Which news sources India Monitor uses, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms allow a free website to show its headlines and links, and only if it allows an automated job to read it. We never get around a block.

Last checked: 27 December 2026.

## Used now (`pipeline/news.mjs`)

| Source | Feed | What we show | Terms |
|---|---|---|---|
| **BBC News** (India page, English) | https://feeds.bbci.co.uk/news/world/asia/india/rss.xml | Headline and summary exactly as in the feed, credited "BBC News" with a link | A person's non-business website may show the BBC News RSS feed if it is not changed and BBC is credited with a link nearby: https://www.bbc.co.uk/usingthebbc/terms/can-i-use-bbc-content/ . Business use needs BBC's permission. |
| **BBC News हिंदी** | https://feeds.bbci.co.uk/hindi/rss.xml | Same | Same |
| **Reserve Bank of India** press releases (official) | https://rbi.org.in/pressreleases_rss.xml | Title and the first sentences of the release, word for word, credited to RBI | "may be reproduced accurately and without modification, subject to appropriate acknowledgement of the RBI as the source": https://www.rbi.org.in/Scripts/Disclaimer.aspx |

Notes:
- Stories are shown in the language the source wrote them in. We never translate or rewrite them. In English mode a Hindi story carries an "In Hindi" label, and the other way round.
- BBC's India and Hindi feeds also carry stories about other countries. The job keeps only India stories.
- **BBC News Business** (https://feeds.bbci.co.uk/news/business/rss.xml) was tested on 28 Dec 2026: 50 stories over six months, none about India. Not used. Business news comes from the India and Hindi feeds, as topic "business".
- Most RBI releases are routine (auctions, weekly figures, penalties). The job keeps the notable ones.
- **If India Monitor ever becomes a business** (for example the paid daily brief in the project draft), BBC's permission is needed first.

## Allowed, but not used yet

| Source | Why not yet |
|---|---|
| ISRO press releases | No feed and no dates; the newest item was from 2025. |
| Kerala PRD | Free reuse, but the releases are Malayalam PDFs. |
| Bihar, Delhi, Jharkhand, West Bengal portals | Free reuse, but no news page found yet. |

## Need permission by email first

Their copyright pages say content may be reproduced free of charge "after taking proper permission by sending a mail":
NDMA, MEA, Assam, Uttar Pradesh, Karnataka, Rajasthan, Gujarat, Uttarakhand, Odisha, Jammu and Kashmir.

No copyright policy found (so permission is needed): Madhya Pradesh (has Hindi and English RSS feeds at mpinfo.org), Election Commission, Maharashtra, Telangana, Punjab, Andhra Pradesh, Chhattisgarh.

## Not usable

| Source | Reason |
|---|---|
| PIB | Its website blocks automated reading (Akamai "Access Denied"). Its feed has only titles and links. |
| The Hindu, Indian Express, Hindustan Times (and Live Hindustan, Mint), NDTV, Scroll, The Telegraph, Dainik Bhaskar, Amar Ujala, Dainik Jagran, Onmanorama, OdishaTV | Terms allow personal, non-commercial use only, and most ban automated reading. |
| Deccan Herald, The Sentinel, ThePrint, Free Press Journal | Block automated visitors (Cloudflare check). |
| The Tribune, New Indian Express, Assam Tribune, Arunachal Times, Shillong Times, Navhind Times, Greater Kashmir, Deccan Chronicle, The Statesman | No terms of use found, so all rights reserved. Would need permission. |
| X (Twitter) | No free plan: about $0.005 per post read; its terms forbid other ways of reading. |
| MyGov | Terms ban bots. |
| Tamil Nadu DIPR | Press releases are images of paper. |
| Supreme Court | Blocks automated reading. |
| Times of India, Navbharat Times, Imphal Free Press, Nagaland Post | Not checked (site not reachable from our tools). |
