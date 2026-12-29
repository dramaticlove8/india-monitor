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

### Union ministries (checked 29 December 2026)

Looked for ministries that publish their own press list and allow reuse without asking (PIB being blocked):

| Source | Terms | Can a job read it? | Verdict |
|---|---|---|---|
| **Prime Minister's Office** (pmindia.gov.in, "News Updates", dated, English) | https://www.pmindia.gov.in/en/website-policies/: "may be reproduced free of charge", accurately, source prominently acknowledged | **No.** An honest request (our User-Agent) gets HTTP 403 even from the owner's connection in India: a block on automated readers (same network guard as PIB) | Terms YES; not used |
| **Ministry of Power** (powermin.gov.in/en/press-release) | Copyright policy (seen through a search snippet): free "without requiring specific permission" | **No.** HTTP 403 to an honest request from India | Not used |
| **Department of Science & Technology** (dst.gov.in, press releases) | Website policies (search snippet): free without specific permission | The list is drawn by JavaScript in the browser; no list a job can read | Not used |
| Home Affairs, Consumer Affairs | "may not be reproduced … without due permission" / permission needed | — | NO |
| Health, Commerce, Finance, Agriculture, Environment, Jal Shakti, Road Transport | Permission needed or likely needed (sister sites use the "permission by mail" wording) | Most answer 403 to automated readers | Not used |
| Education, Labour, Civil Aviation, MNRE, MeitY, Railways, Rural Development, Housing, Food, WCD, Tribal Affairs, DoNER, CBIC, ECI, IMD | Policy text not found or contradictory | Many answer 403 or draw pages with JavaScript | Unknown |

No ministry site had an RSS or Atom feed, and no release names a state in a structured field. **For now there is no usable central source.** If one is added later, its releases would have to go in an "All India" list, not on a state.

## States and union territories (information / public relations departments)

**No state site we read links to an RSS or Atom feed**, apart from Madhya Pradesh. Every other source is a plain HTML list at best.

### Free reuse, no permission needed

| State | Press list | Dated | Language | Terms |
|---|---|---|---|---|
| **Tripura** | https://ica.tripura.gov.in/press-release | Partly | English, Kokborok | https://ica.tripura.gov.in/copyright-policy: reproduce "without requiring specific permission", with credit |
| **Meghalaya** | https://meghalaya.gov.in/whats-new/press-releases | Yes | English | https://meghalaya.gov.in/termsofuse: "may be reproduced free of charge", source "prominently acknowledged". A later line asks for permission for material that belongs to other departments or copyright holders. Probably YES, but the wording is unclear. Also read (same site, same terms, from 29 Dec 2026): Circulars/Notifications https://meghalaya.gov.in/whats-new and Announcements https://meghalaya.gov.in/whats-new/announcements. Its Government Orders list is not read (newest item from 2022). |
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

## Tripura from the owner's computer

**Why:** Tripura's site (ica.tripura.gov.in, on a state government server) does not answer GitHub's runners abroad: since the first live run on 29 Dec 2026 every read from GitHub ended in "fetch failed". The same request, with the same User-Agent naming this project, works from the owner's connection in India. Its security certificate is complete and valid (checked 29 Dec 2026), so this is a location block, not a certificate problem, and not a block on automated readers. Reading from India is ordinary access, not a workaround. (The health layer's source, IDSP, behaves the same way.)

**How:** `pipeline/government-local.mjs` runs in its own clone of the repository on the owner's computer. It runs `government.mjs --local-out`, which reads only the sources marked `indiaOnly` (now Tripura: page 1 of its list, once per run), and saves the rows as one new commit on the **`government-data`** branch (a normal push, never forced; only this job writes that branch). The "Update data" workflow still tries every source directly. Only if Tripura's direct read fails does it use the rows from `government-data`, and only if they are less than 36 hours old. Older rows are never used, and the layer then says the source could not be read.

Setup (once, in PowerShell):

```powershell
git clone --depth 1 https://github.com/dramaticlove8/india-monitor.git "$env:USERPROFILE\india-monitor-government"
New-Item -ItemType File "$env:USERPROFILE\india-monitor-government\.government-local"
node "$env:USERPROFILE\india-monitor-government\pipeline\government-local.mjs" --dry-run
```

The task (every 3 hours while the computer is on; a missed run happens as soon as it is on again):

```powershell
$a = New-ScheduledTaskAction -Execute (Get-Command node).Source -Argument "`"$env:USERPROFILE\india-monitor-government\pipeline\government-local.mjs`""
$t = New-ScheduledTaskTrigger -Once -At (Get-Date).Date.AddHours(8) -RepetitionInterval (New-TimeSpan -Hours 3)
$s = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
Register-ScheduledTask -TaskName "India Monitor government update" -Action $a -Trigger $t -Settings $s
```

To stop it: `Unregister-ScheduledTask -TaskName "India Monitor government update"`. To run it now: `Start-ScheduledTask -TaskName "India Monitor government update"`. A log is kept in `pipeline/.cache/government-local.log` in that clone. The push uses the computer's own GitHub sign-in (Git Credential Manager); no key is written anywhere.
