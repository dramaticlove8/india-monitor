# Government updates: sources

Which official sources the **Government updates** map layer (`government`) can use, and why. Every source's terms were read on its own website (rule 6). A source is used only if:

1. its terms let a free website show its headlines with a link, without asking first, and
2. it lets an automated job read it. We never get around a block, a captcha or a bot check.

We show headlines exactly as the source wrote them, with a link to the source on every item. We never write our own summary.

Last checked: 28 December 2026. We read only HTML pages: no feed files or PDFs were downloaded for this check.

## Central government

| Source | What it offers | Terms | Can a job read it? | Verdict |
|---|---|---|---|---|
| **PIB** (Press Information Bureau) | RSS: press releases in English (`https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3`) and Hindi (`…&Lang=2&Regid=3`). Also photos, features and media advisories. Regional offices (Lucknow, Patna, Guwahati and others) have **no feed of their own**: their RSS page falls back to the national feed. The feed items have only a title and a link, with no date and no state. | Copyright policy (https://www.pib.gov.in/content/102_2_Copyright-Policy.aspx): material may be reproduced free of charge without asking. It must be accurate and not misleading, and PIB must be credited prominently. | **No.** PIB's network (Akamai) answers 403 "Access Denied" to any non-browser client, feeds included. The news session tested this on 27 Dec 2026 and again on 28 Dec 2026, with an honest User-Agent. | Terms YES; reading blocked. **Not used.** Asking PIB by email is parked by the user. |
| **Gazette of India** (egazette.gov.in) | Lists of recent gazettes, but only inside a session: direct links to the lists and to the Disclaimer page land on an error page. Items are PDFs; search uses form postbacks. No feed. | No terms page that opens. (The Copyright Act, s. 52(1)(q), allows reproducing matter published in the Official Gazette.) | No stable list page a job can read. | Not usable now. |
| **MyGov** (mygov.in) | No RSS. | `/simple-page/terms-conditions` bans "any robot, spider, other automatic software or device" without prior written permission. Content is for personal use only. | Banned. | NO |
| **National Portal** (india.gov.in) | Links out to PIB, AIR and DD News. No news feed of its own. | Policy pages say only that the content is owned by the ministries. | — | Nothing to use |
| **RBI** | Press release RSS | Free reuse, unmodified, with credit | Yes | **Already used by the News layer** (`pipeline/news.mjs`). Not repeated here, so no item shows twice. |
| DD News, News On AIR, MEA, NDMA, ECI | — | DD News needs permission even to link. MEA and NDMA need permission by email. ECI has no policy page (and the Elections layer owns it). | — | Not used |

## States and union territories (information / public relations departments)

**No state site we read links to an RSS or Atom feed**, apart from Madhya Pradesh. Every other source is a plain HTML list at best.

### Free reuse, no permission needed

| State | Press list | Dated | Language | Terms |
|---|---|---|---|---|
| **Tripura** | https://ica.tripura.gov.in/press-release | Partly | English, Kokborok | https://ica.tripura.gov.in/copyright-policy: reproduce "without requiring specific permission", with credit |
| **Meghalaya** | https://meghalaya.gov.in/whats-new/press-releases | Yes | English | https://meghalaya.gov.in/termsofuse: "may be reproduced free of charge", source "prominently acknowledged". A later line asks for permission for material that belongs to other departments or copyright holders. Probably YES, but the wording is unclear. |
| **Kerala** | https://pressrelease.kerala.gov.in | Yes | **Malayalam only** | https://pressrelease.kerala.gov.in/copyright: free "without requiring specific permission", accurate, credit "Information & Public Relations Department, Government of Kerala" |
| Bihar, Delhi, Jharkhand, West Bengal | No press-release list found | — | — | Portal policies allow free reuse |

### Permission by email needed first

Their policy pages say content may be reproduced free of charge "after taking proper permission by sending a mail", or ask for permission in other words:

Punjab (ipr.punjab.gov.in has a clean dated list, 30 releases per page), Haryana, Assam, Uttar Pradesh, Uttarakhand, Karnataka, Odisha, Rajasthan, Gujarat, Lakshadweep, Dadra and Nagar Haveli and Daman and Diu.

Need permission (stated more firmly): Puducherry ("without due permission"), Jammu and Kashmir (permission from NIC).

### No policy found (so permission is needed)

- **Madhya Pradesh**: the best feed of all. It has RSS in Hindi (`https://mpinfo.org/RSSFeed/RSSFeed_News.xml`) and English (`…/RSSFeed_EngNews.xml`), listed on https://mpinfo.org/RSSFeed/Frm_RSSFeed.aspx, and robots.txt allows reading. But the footer says only "All Rights Reserved" and there is no reuse policy. Worth an email.
- Maharashtra (mahasamvad.in, Marathi; DGIPR copyright page is 404), Telangana, Mizoram, Manipur, Nagaland, Sikkim, Arunachal Pradesh, Chandigarh.
- Could not read: Goa (503, and search results show a spam title: treat with care), Chhattisgarh (timed out), Himachal Pradesh (certificate error), Andhra Pradesh (page builds in the browser only), Ladakh (certificate error), Andaman and Nicobar (no site found).
- Tamil Nadu: releases are images of paper.

## What this means

- With the rules as they are, a job could read **Tripura and Meghalaya** (English) now, and **Kerala** only in Malayalam.
- **PIB** is the big one, and its terms allow reuse, but its network blocks automated reading (rechecked 28 Dec 2026). The layer is planned without PIB. The email route is parked by the user.
- Madhya Pradesh and Punjab are the best states to ask by email.
