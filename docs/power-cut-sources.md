# Power cut sources

Which sources the Power cuts layer may use, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms let a free, non-commercial website show its data with credit, and only if it allows an automated job to read it. We never get around a block.

The layer shows **electricity shortage by state**, as the states themselves report it: how much demand could not be met at peak demand (MW) and over the whole day (MU, million units). It does not show individual local power cuts, because no official source publishes those for all of India. We never say *why* there was a shortage.

> **Since 29 December 2026 the job runs on the owner's computer in India**, every day, because Vidyut PRAVAH refuses requests from outside India (details and setup at the end). It was on hold for a few hours the same day.

Last checked: 28 December 2026. Pages were read in a normal browser (the Grid-India and data.gov.in sites are script-only apps, and data.gov.in refuses simple page readers with HTTP 403). Nothing has been downloaded yet for the site.

## Proposed main source: Vidyut PRAVAH (Ministry of Power)

| | |
|---|---|
| **What it is** | The Ministry of Power's public web and mobile app "Vidyut PRAVAH" (Electricity Price & Availability Highlights), https://vidyutpravah.in/ , launched in March 2016 so that consumers can see each state's power position. |
| **What it gives** | For each state, on its own page (`/state-data/<state>`, for example https://vidyutpravah.in/state-data/uttar-pradesh ): **"Shortage for yesterday"**: shortage *during peak* in MW with its % of requirement, and *energy* shortage in MU with its %. Also the state's demand met (yesterday and now). The home page has the same two figures for All India. |
| **Example** (28 Dec 2026) | All India: peak shortage 943 MW (0.50 %), energy shortage 45 MU (1.00 %). Uttar Pradesh: peak 850 MW (3.70 %), energy 9.80 MU (2.00 %). |
| **Where the numbers come from** | The page footnote says peak and energy shortage data are "provided by individual states". The FAQ says the same ("as intimated by the States"). Demand met comes from NLDC/RLDCs (Grid-India). |
| **How often** | Shortage figures are for the previous day, so one read a day is enough. |
| **Detail level** | 32 states and UTs have a page. Andaman & Nicobar, Lakshadweep, Daman & Diu and Dadra & Nagar Haveli have none (the site's own script skips them). |
| **Automated reading** | `robots.txt` returns 404 (no file, so no rule against it). The pages are plain HTML (ASP.NET), no key, no login. One read a day of about 33 small pages, slowly (a few seconds apart), with an honest User-Agent that links to this project. |
| **Terms** | The only terms on the site are its **Disclaimer**: the information is "for information purposes only", may change without notice, and comes with no guarantee. There is **no copyright notice, no licence and no rule against reuse** on the site. The FAQ says the app exists to give consumers this information and to make states "more accountable". |

**The owner's decision (28 December 2026): use it.** The site states its purpose (public information) but gives no explicit reuse licence. It is not Grid-India's website, and none of the Grid-India rules below appear on it. The owner agreed that the daily job reads its state pages once a day, slowly, with an honest User-Agent, and that the site shows the figures with this credit next to the layer and on the Sources page:

> Source: Vidyut PRAVAH, Ministry of Power, Government of India (shortage figures as reported by the states). For information only.

We show the numbers exactly as the site gives them, with the date they are for, and never add our own cause or reading.

## Can be used (open licence), but old: CEA monthly Power Supply Position on data.gov.in

| | |
|---|---|
| **Dataset** | Catalog "Power Supply Position", Central Electricity Authority (Grid Operation & Distribution wing): https://www.data.gov.in/catalog/power-supply-position . 180 monthly resources, one per month. |
| **Fields** | State, Month, Energy Requirement MU, Energy Availability MU (so energy shortage = requirement − availability). |
| **Licence** | Released under NDSAP on the Open Government Data Platform, so the Government Open Data License – India (GODL) applies; our reading of GODL and its credit template is in `docs/air-quality-sources.md`. Same API and same `DATA_GOV_IN_KEY` secret as the air quality layer. |
| **Problem** | The newest month on the platform is **January 2024** (checked 28 Dec 2026). It is almost three years old, so it cannot show where power is short *now*. |

Not used for the map. It could later give a "year-ago" context line if the owner wants it.

## Not usable without permission

| Source | Reason |
|---|---|
| **Grid-India** (formerly POSOCO), daily PSP reports, https://grid-india.in/en/reports/daily-psp-report | The best official source: a daily NLDC report (PDF and XLS, for example `webcdn.grid-india.in/files/grdw/2026/12/27.12.26_NLDC_PSP_748.xls`) with state-wise demand met and shortage. But its Website Policies (https://grid-india.in/en/pages/website-policies) say the material is copyrighted and must not be distributed, modified or reproduced, in whole or in part, without Grid-India's prior written consent. Even **hyperlinks** to the site need prior permission. So we neither use nor link it unless Grid-India agrees in writing. |
| **Central Electricity Authority** website, https://cea.nic.in | Monthly Power Supply Position reports exist as PDFs only (Reports › Monthly Reports › Power Supply Position, newest 2026-11). The footer says "All Rights Reserved" and the copyright policy itself is a PDF, not read. The open copy of this data is the data.gov.in catalog above. `robots.txt` allows all. |
| **National Power Portal**, https://npp.gov.in | Has "Peak Demand vs Peak Met" and "Energy Requirement vs Supplied" charts, but they are drawn by script from CEA data and there is no documented API. Its policy page says the content is owned by CEA and reproducing third-party material needs the holder's permission. |

## What this means for the layer

- With the owner's OK on Vidyut PRAVAH: each state is shaded by **yesterday's peak shortage as % of its requirement**, with the MW and MU figures in the tap card, the date they are for, and the credit.
- States with 0 shortage are shown as "No shortage reported"; states without a page are left unshaded with "No data".
- If India Monitor ever becomes a business, ask the Ministry of Power before going on.

## 29 December 2026: Vidyut PRAVAH refuses requests from outside India

- The daily job runs on GitHub's servers, which are outside India. From there, every run since the layer went live failed on its first request (the home page) after about one second with `fetch failed`. No figures were written, so the site kept the starter file from the test read (3 states, 27 Dec 2026).
- One test request with the same code from a computer in India worked (HTTP 200, full page), so the page and its certificate are fine: the site turns away requests from outside India.
- We never get around a block (no proxies, no servers placed in India just to get past it), so the owner chose to put the layer back to "Soon" and keep the code. The workflow step that ran `pipeline/power.mjs` was removed; the script, the layer code and the starter `power.json` stay.
- Grid-India still needs written consent, and CEA's open monthly data still ends in January 2024, so there is no other source to switch to.
- The layer was on hold for a few hours. The owner then chose the same answer as for the health layer (IDSP also refuses servers abroad): run the job on the owner's own computer in India. Its requests are ordinary visits from India, the same as a person opening the page, so nothing is got around: no proxy, no rented server, no disguise. The User-Agent still names the project.
- A request to Grid-India for written consent is drafted in `docs/grid-india-consent-request.md`, for the owner to send.

### The 4 places with no figures (checked 29 December 2026)

Vidyut PRAVAH's home page map names Andaman & Nicobar, Lakshadweep, Dadra & Nagar Haveli and Daman & Diu but does not link them. Their pages (`/state-data/andaman-nicobar`, `lakshadweep`, `dadra-nagar-haveli`, and `ladakh`) open, but carry only the line that the figures are "provided by" the place, with no figures; `daman-diu` did not answer. One request each, once. So they stay "no data" on the map.

## 31 December 2026: the figures may not be updating

The reads for 27, 28 and 30 December 2026 (29 December was missed: the computer was asleep) gave
exactly the same figures: All India 943 MW (0.5 %) short at peak and 45 MU (1.0 %) over the day,
and every state read on those days unchanged. Real shortages do not repeat like that, so Vidyut
PRAVAH's state figures look frozen. The job now compares each day with the last day read, even
across a missed day, and the layer says how many days read in a row had the same figures and since
when. If this goes on, the layer should go back to "Soon" until the source updates again.

## Daily update on the owner's computer

`pipeline/power-local.mjs` runs `power.mjs` in its own clone of the repository and saves `power.json` as a new commit on the **`power-data`** branch (a normal push, never forced; only this job writes that branch). The "Update data" workflow takes `power.json` from `power-data` on every run, so the site has it within 30 minutes. Each read is the home page and 32 state pages, 4 seconds apart (about 2–3 minutes). The task starts it several times a day; `power.mjs` stops at once when the file already has every state for yesterday, and nothing is pushed when the file did not change. If the computer is off, the run happens the next time it is on; the site fades figures more than 2 days old and says so. The file keeps the last 30 days (`history`), which the map card and the state page draw as bars; a day the computer was off is a gap. A log is kept in `pipeline/.cache/power-local.log` in that clone.

Setup (once, in PowerShell):

```powershell
git clone --depth 1 https://github.com/dramaticlove8/india-monitor.git "$env:USERPROFILE\india-monitor-power"
New-Item -ItemType File "$env:USERPROFILE\india-monitor-power\.power-local"
node "$env:USERPROFILE\india-monitor-power\pipeline\power-local.mjs" --dry-run
```

The daily task (from 09:00, every 3 hours until 21:00, or as soon as the computer is on after that):

```powershell
$a = New-ScheduledTaskAction -Execute (Get-Command node).Source -Argument "`"$env:USERPROFILE\india-monitor-power\pipeline\power-local.mjs`""
$t = New-ScheduledTaskTrigger -Daily -At 09:00
$t.Repetition = (New-ScheduledTaskTrigger -Once -At 09:00 -RepetitionInterval (New-TimeSpan -Hours 3) -RepetitionDuration (New-TimeSpan -Hours 12)).Repetition
$s = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
Register-ScheduledTask -TaskName "India Monitor power cuts update" -Action $a -Trigger $t -Settings $s
```

To stop it: `Unregister-ScheduledTask -TaskName "India Monitor power cuts update"`. To run it now: `Start-ScheduledTask -TaskName "India Monitor power cuts update"`. The push uses the computer's own GitHub sign-in (Git Credential Manager); no key is written anywhere.
