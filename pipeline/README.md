# pipeline

Small jobs that fetch official data and write the JSON files the website reads (`web/public/data/`). Visitors never call these sources; only the job does. That keeps the cost at ₹0, however many people visit.

Needs Node.js 20 or newer. No packages.

## weather-warnings.mjs

Official weather warnings from **SACHET** (National Disaster Management Authority) → `web/public/data/weather.json` (the `warnings` part; city numbers are left as they are).

```powershell
node pipeline/weather-warnings.mjs
```

1. Reads SACHET's all-India list of recent alerts: https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml
2. Fetches each alert's full CAP file, one at a time with a short pause. Each file is saved in `pipeline/.cache/cap/` (not in git), so it is fetched only once.
3. Keeps only weather warnings: CAP category "Met" AND a weather word (fog, rain, thunder, hail, snow, cold, heat, wind, cyclone…), and no avalanche, flood, landslide or stampede (SACHET files some of those under "Met" too) that are real ("Actual"), for the public, and not yet expired.
4. When an alert was updated, keeps only the newest copy; drops cancelled alerts; when IMD and a state agency sent the same warning (same issuer, hazard and districts), keeps one.
5. Turns the official LGD district codes into our map's districts with `web/map-source/lgd/lgd-to-map.json` (run `npm run lgd` in `web/` to remake it).
6. Writes the warnings with `warningsSample: false`, the source and the time.

What it never does: rewrite or translate warning text, or guess a colour. Real alerts give a severity word ("Extreme", "Severe", "Moderate", "Minor"), which the card shows as issued. The official matching of these words to IMD's yellow, orange and red colours is not confirmed yet.

Test without the internet on CAP files already on disk:

```powershell
node pipeline/weather-warnings.mjs --offline C:\path\to\cap-files --out C:\path\to\copy-of-weather.json --now 2026-12-27T15:30:00Z
```

**Not scheduled yet.** Later it will run every 15–60 minutes, for example from a free scheduled job, and redeploy the site.

## weather-forecast.mjs

Real weather for every city badge and every district (726) from **MET Norway**, Norway's national weather service → the `cities` and `districts` parts of `web/public/data/weather.json` (warnings are left as they are).

```powershell
node pipeline/weather-forecast.mjs --contact https://github.com/OWNER/REPO
```

- **Contact is required.** MET Norway's terms say every request must name the app and a way to contact it. We use a public GitHub repo with issues turned on. Without `--contact` the job refuses to run.
- **Gentle on their servers:** at most 4 requests a second (their limit is 20). Each answer is cached in `pipeline/.cache/met/` (not in git) and not asked again before its `Expires` time, then only with `If-Modified-Since`. Coordinates are rounded to 2 decimals (they allow at most 4).
- **When to run:** India forecasts update every 6 hours, and the same request may not be repeated within 3 hours, so schedule it **every 3 hours at a random minute**. The site marks weather older than 7 hours as "old data".
- **What it takes:** temperature, humidity, wind speed and direction, and sky right now; rain expected in the next 6 hours (MET Norway gives no "chance of rain %" for India, so we show the amount); and the next-24-hour high and low, **worked out by us** from the hourly values. The card says so, as MET Norway's terms ask for derived numbers.
- **Credit:** "Data from MET Norway (CC BY 4.0)", shown in every card and under the map. Commercial use is allowed.
- **Test first:** `--limit 3` fetches 3 places and prints them without changing the file.

## air-quality.mjs

Air quality (AQI) at every CPCB monitoring station → `web/public/data/air-quality.json`. Source and terms: [docs/air-quality-sources.md](../docs/air-quality-sources.md).

```powershell
node pipeline/air-quality.mjs --key-file C:\path\to\.env
```

- **Key:** a free data.gov.in API key, read ONLY from the `DATA_GOV_IN_KEY` environment variable (the GitHub Actions secret) or from the file given with `--key-file` (a line `DATA_GOV_IN_KEY=...`; keep that file out of git, `.env` is ignored). The key is never written anywhere.
- **What it reads:** CPCB's "Real time Air Quality Index from various locations" (resource `3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69`), 1,000 records a request, one request a second (about 4 requests). Each record is one pollutant's sub-index at one station.
- **What it works out:** a station's AQI = its highest pollutant sub-index, and that pollutant is the main one (CPCB's method). As CPCB requires, only stations with at least 3 pollutants including PM2.5 or PM10. Stations with readings older than 6 hours are left out.
- **District:** each station's district index on our own map (`web/public/data/india-districts.json`), with the same point-in-polygon as `fires.mjs`; `null` if outside every shape.
- **History:** reads the previous `air-quality.json` (real data only) and keeps each station's readings of the last 24 hours as `hist: [[unix seconds, AQI], …]`, oldest first, the last one being now. Used for the trend arrow; nothing is filled in for missing hours.
- **Writes:** station, city, state code, lat/lon (4 decimals), AQI, CPCB category, main pollutant, every sub-index, reading time, history; plus `sample: false`, the source, the licence and the time. If the API cannot be read, the old file stays and the job fails (the workflow carries on).
- **Credit (GODL):** CPCB, the dataset, the year and date, data.gov.in, the dataset's URL, and the licence with its URL. Shown under the map, in every card and on the Sources page.
- **Test without the internet:** `--save raw.json` keeps the raw records of a live run; `--offline raw.json --out copy.json --now 2026-12-28T01:00:00+05:30` reruns on them.


## air-estimate.mjs

Estimated AQI for every district of our map, for districts without a CPCB station (model, not measurement). Writes `web/public/data/air-estimate.json`. Runs every 3 hours with the forecast jobs; no key.

```
node pipeline/air-estimate.mjs
node pipeline/air-estimate.mjs --save C:\path\raw.json          # also keep the raw answers
node pipeline/air-estimate.mjs --offline C:\path\raw.json --now 2026-12-29T06:30:00Z
```

- **Source:** Open-Meteo Air Quality API (CC BY 4.0, free non-commercial use), CAMS global forecasts behind it (CC-BY; attribution sentence and DOI in the credit). Terms: `docs/air-quality-sources.md`.
- **Points:** one point inside each district (the centre of its biggest part, moved inside if the shape is odd). About 726 points in batches of 100, 12 seconds apart (under 600 calls a minute; about 5,800 a day).
- **Method:** last 24 hours up to now; CPCB breakpoints: PM2.5, PM10, NO₂, SO₂ 24-hour averages, O₃ and CO 8-hour averages (CO in mg/m³). Needs 3 pollutants including PM2.5 or PM10 and at least 75% of the hours. AQI = highest sub-index. Nothing is adjusted.
- **Failure:** the job fails and the workflow keeps the last saved file.

## news.mjs

Real news stories → `web/public/data/stories.json`. Sources and why: [docs/news-sources.md](../docs/news-sources.md).

```powershell
node pipeline/news.mjs
```

1. Reads seven free English sources, one request each, with a User-Agent that names this project: **BBC News** India page, **Reserve Bank of India** press releases and speeches, **PARI** (People's Archive of Rural India; JSON list of its 40 newest stories), and the fact checkers **Factly**, **Alt News** and **BOOM**. The site is English only since 29 Dec 2026, so Hindi feeds (BBC Hindi, Alt News Hindi, BOOM Hindi) and PARI's Hindi versions are not used, and any non-English story is dropped.
2. Keeps India stories only (BBC's feeds also cover other countries) and drops routine RBI notices (auctions, weekly figures, penalties…).
3. Finds the state from place names in the headline and summary: state names (English and Hindi, from `web/src/data/states.ts`), big cities (`places.json`) and district names. Exactly one state found → that state; none or several → "national" (no dot on the map). A place name found in two states (Aurangabad, Bilaspur…) is not used. When a city or district is named, the dot goes there (`place`) instead of the state centre (not when the name is part of the state's own name, like Jammu in Jammu and Kashmir). PARI gives its own state and district.
4. Picks a topic from simple word lists (RBI is always "economy"; company and industry news such as plants, investment, results and closures is "business"; otherwise "general" if nothing fits).
5. Keeps the last 7 days (PARI: 30), newest first, at most 60 (of which at most 12 fact checks), and writes `sample: false`, the list of sources with their terms pages, and the stories.
6. If a feed cannot be read, that source's stories from the last run are kept.

What it never does: rewrite, shorten (BBC), translate or summarise a story. BBC's terms require the feed unchanged; RBI's allow reproduction "without modification". Each story is shown in the one language its source wrote it in; `lang` says which. PARI stories also carry `byline` (the writers) and `licence` (CC BY-NC-ND 4.0), shown on the card.

Test without the internet on feed files already on disk (`bbc-india.xml`, `rbi-press.xml`, `pari.json`, … in one folder):

```powershell
node pipeline/news.mjs --offline C:\path\to\feeds --out C:\path\to\copy-of-stories.json --now 2026-12-27T17:00:00Z
```

Add `--debug` to see which place names each story matched.

## outages.mjs

Internet shutdowns and outages affecting India → `web/public/data/outages.json`. Sources and why: [docs/outage-sources.md](../docs/outage-sources.md).

```powershell
node pipeline/outages.mjs
```

1. **SFLC.in Internet Shutdowns Tracker** (CC BY-NC-SA 4.0): reads page 1 of the public list (newest first) and the list filtered to "Active", then the pages of entries listed in the last 60 days or still active, one at a time with a 1.5 s pause and a User-Agent that names this project. Ended entries are saved in `pipeline/.cache/sflc/` (not in git) and never read twice. SFLC.in's times have no time zone; they are read as India time.
2. **Cloudflare Radar** (CC BY-NC 4.0): one API request for India outages in the last 7 days. Needs a free read-only token (Account → Radar → Read) in the environment variable `CLOUDFLARE_RADAR_TOKEN`; on GitHub it is the secret of the same name. Without it, this source is skipped and marked as not checked.
3. Keeps what is ongoing or ended in the last 7 days. SFLC.in entries still "Active" more than 14 days after they were listed get `stale: true` (shown greyed as "not updated"; their pages are cached too, so they are not read every run). A state is given only when the source names it (SFLC.in's state column; for Cloudflare, a state name in its `scope` text). Others are national or network notices.
4. Writes `sample: false`, the sources (with licence and whether they worked) and the events. If a source fails, its events from the last real run are kept. SFLC.in entries still "Active" but listed more than a year ago are left out (they are in the history).
5. **Traffic** (same token): Cloudflare Radar netflows for India, 7 days, one value per hour, normalised 0–1 (`MIN0_MAX`), plus the traffic anomalies Cloudflare verified (`status=VERIFIED`) → `traffic` in `outages.json`. If it fails, the last good line is kept with its own time.
5c. **Cloudflare extras** (same token, same licence), written into `outages-traffic.json` next to the state lines, each part kept from the last file when a run cannot read it: confirmed outages for India over the last 12 months (`/radar/annotations/outages?location=IN&dateStart=…`) and the speed-test summary (`/radar/quality/speed/summary?location=IN`).
5b. **Traffic per company and per state:** the same netflows request filtered by AS numbers (Jio 55836; Airtel 9498, 45609, 24560; Vi 38266, 55410; BSNL 9829; several numbers of one company are asked together) → `traffic.networks`; and per state with Cloudflare's GeoNames region ids from `/radar/geolocations?location=IN` → `web/public/data/outages-traffic.json` (values only, hourly from `start`). A company or state that fails is left out; if the whole state part fails, the last file is kept.
6. **History** → `web/public/data/outages-history.json`: one row per SFLC.in entry since 2012 (`[id, state code, state as written, date listed, connection, nature, hours]`; hours = SFLC.in's "Duration (hours)", else worked out from its shutdown window; null = none given; missing = page not read yet), plus SFLC.in's own yearly totals and top states from the list page. Each run reads page 1 and further pages only while they hold entries not yet in the file (usually none). The workflow restores the file from the data branch. `--full-history` reads all pages again (94 in Dec 2026, about 3.7 MB, 1.5 s apart); the first full read was on 29 Dec 2026 with the owner's OK and found all 936 entries. Lengths come from each entry's own page (`/india-shutdowns/<id>/x/`, which SFLC.in redirects to the right address), cached in `pipeline/.cache/sflc/hist-<id>.html`: each run reads at most 15 (new entries, and recent ones without a length yet); rows also keep the order PDF path SFLC.in hosts (`/media/….pdf`, 8th value) and its "District(s)" (9th); `--cache-only` fills them from pages already saved, without fetching (done once on 31 Dec 2026). `--full-durations` reads every one not read before (936 pages, about 14 MB, read once on 29 Dec 2026 with the owner's OK).

What it never does: state a cause, or change the source's words. Only SFLC.in's own description and "Preventive"/"Reactive" label, and Cloudflare's own cause label, are copied.

Test without the internet on files already on disk (`sflc-list.html`, optional `sflc-active.html`, `sflc-<id>.html` entry pages, `sflc-list-<n>.html` further list pages, `cloudflare.json`, `cloudflare-traffic.json`, `cloudflare-anomalies.json`; add `--history <copy.json>` so the real history file is not touched):

```powershell
node pipeline/outages.mjs --offline C:\path\to\files --out C:\path\to\copy-of-outages.json --now 2026-12-28T06:00:00Z
```

## government.mjs

Recent state government press releases → `web/public/data/government.json` (Government updates layer). Sources and why: [docs/government-sources.md](../docs/government-sources.md).

```powershell
node pipeline/government.mjs
```

1. Reads page 1 of each press release list once per run (every 3 hours on GitHub), with a User-Agent that names this project: **Tripura** (ica.tripura.gov.in/press-release) and **Meghalaya** (press releases, circulars/notifications and announcements on meghalaya.gov.in, 1.5 s apart). Both allow reuse without asking, with credit. Each item has `kind`: press / notice / announcement.
   Tripura refuses servers outside India: `government-local.mjs` reads it on the owner's computer every 3 hours (`--local-out`) and pushes the rows to the `government-data` branch; the GitHub run uses them (`--local-in`) when they are under 36 hours old. Setup: `docs/government-sources.md`, "Tripura from the owner's computer".
2. Keeps each release's headline exactly as published (only HTML entities and spacing are cleaned), its date and its own link. The state is the state that issued it, never a guess from the text.
3. Keeps releases dated in the last 7 days (India dates), at most 40 per source, including last run's releases that have moved off page 1. If a source fails, its releases from the last real run are kept and the failure is noted in `sources`.

Test without the internet on saved pages (`tripura.html`, `meghalaya.html`, `meghalaya-notices.html`, `meghalaya-announcements.html` in one folder):

```powershell
node pipeline/government.mjs --offline C:\path\to\files --out C:\path\to\copy-of-government.json --now 2026-12-28T16:00:00Z
```

## health.mjs

Disease outbreaks from IDSP's weekly outbreak reports → `web/public/data/health.json`. Source and why: [docs/health-sources.md](../docs/health-sources.md).

```powershell
node pipeline/health.mjs
node pipeline/health.mjs --offline C:\path\to\report.pdf --report-url <the report's address> --out C:\path\to\copy-of-health.json --debug
```

1. Reads IDSP's Weekly Outbreaks page and takes the newest 3 reports that are PDFs on idsp.mohfw.gov.in.
2. Downloads each PDF once (`pipeline/.cache/idsp/`, older ones are deleted when they drop out).
3. Reads the outbreak tables with `idsp-pdf.mjs` (our own reader for simple Word-made PDFs; no packages). Word tags each table cell as its own marked-content piece, which keeps stretched text in narrow cells together. Columns come from the table's header line.
4. Copies every field as written; only plain numbers become numbers; dates (day first) become YYYY-MM-DD. The district is matched to `india-districts.json` (exact, a few official renamings, or a spelling within 2 letters); otherwise the state middle, marked `atState`.
5. If the page or a report can't be read, the job fails and the last file is kept.

Not run on GitHub: IDSP refuses servers outside India (HTTP 403). It runs once a week on the owner's computer through `health-local.mjs`.

## health-local.mjs

```powershell
node pipeline/health-local.mjs --dry-run
```

The weekly health update on the owner's computer, in its own clone (marked by a `.health-local` file; without it the job does nothing). It resets that clone to `origin/main`, starts from the last `health.json` on the `health-data` branch, runs `health.mjs`, and pushes the new file as one commit on `health-data` (never forced). The workflow reads `health.json` from there. Setup and the scheduled task: [docs/health-sources.md](../docs/health-sources.md#weekly-update-on-the-owners-computer).

## fires.mjs

Satellite fire detections over India → `web/public/data/fires.json`. Source and why: [docs/fire-sources.md](../docs/fire-sources.md).

```powershell
node pipeline/fires.mjs
```

1. Needs the free NASA FIRMS key in the environment variable `FIRMS_MAP_KEY` (on GitHub: the Actions secret of the same name). The key is never written to a file or printed.
2. Asks the FIRMS area API for the last 3 days (UTC calendar days, so yesterday in IST is whole for the history) inside our map's bounding box, once each for `VIIRS_NOAA20_NRT`, `VIIRS_NOAA21_NRT` and `MODIS_NRT` (3 requests; FIRMS allows 5000 per 10 minutes). FIRMS's "by country" request is not available.
3. Keeps only points inside one of our map's districts (`india-districts.json`), detected in the last 48 hours, and notes the state and district.
4. Writes one short row per point (position rounded to 3 decimals, minutes after `timeBase`, satellite, confidence as given, FRP, day/night, district), a count per district, the source, NASA's credit and the time. At most 8000 points, newest first (`truncated` says if more were found); the district counts always cover every point.
5. If one satellite fails, the others are still used and `satellites[].ok` says which failed. If all fail, the old file is kept.

6. Marks detections next to a known industrial site (`fire-common.mjs`: GEM plants, power plants, coal mines, oil & gas fields from the site's own files) and writes those sites in `sites`.
   Also marks points inside or within 2 km of a national park, sanctuary or tiger reserve (`parks`, columns `park` and `inPark`), and treats OpenStreetMap refineries and kilns as industrial sites; both from `pipeline/data/fire-places.json` (rebuilt only by hand with `node web/scripts/prepare-fire-places.mjs`, see `web/map-source/fires/SOURCE.md`).
7. Adds the run's counts to `fires-history.json` (per state per day, IST; skipped when a satellite failed, so days are not counted short).

Runs on every workflow run (every 30 minutes).

**Always-hot spots:** each run adds its night detections to `pipeline/data/fires-hot.json` (restored from and saved to the data branch) and marks detections at spots hot on 10+ of the last 90 nights in all three 30-day blocks (column `hot`). Seed it again with `node pipeline/fires-backfill.mjs --hot` (90 days, about 54 requests). Each run also asks Open-Meteo for Delhi's PM2.5 (last 3 days) and copies any missing day from `pipeline/data/fires-history-fill.json` (written by `fires-backfill.mjs --fill --from … --to …`).

**District counts:** each run also adds per-district daily counts to `web/public/data/fires-districts.json` (90 days; restored from and saved to the data branch). Seed it again with `node pipeline/fires-backfill.mjs --districts`.

**Self-check:** `node pipeline/fires-check.mjs` runs after the fires step (workflow step "Fires self-check") and prints `::warning::` lines for anything odd; it reads files only and always exits 0.

**Big-fire rule check (once, by hand):** `node pipeline/fires-cluster-check.mjs` (needs `FIRMS_MAP_KEY`; 6 requests) prints the densest squares of strong detections on three busy past days; it set the status-bar rule in `web/src/components/firesPanels.ts`.

**History backfill (once, by hand):** `node pipeline/fires-backfill.mjs --from 2025-09-01` (needs `FIRMS_MAP_KEY` in your terminal) fills `fires-history.json` for past days, 5 days per request per satellite, about 3 requests a chunk with a pause between.

Test without the internet on CSV files already on disk (`VIIRS_NOAA20_NRT.csv`, `VIIRS_NOAA21_NRT.csv`, `MODIS_NRT.csv` in one folder). Made-up test files must use `--sample`, which marks the output SAMPLE:

```powershell
node pipeline/fires.mjs --offline C:\path\to\csv-folder --out C:\path\to\copy.json --now 2026-12-28T10:00:00Z
```

## prices.mjs

Petrol and diesel in the four metros, and onion, tomato and potato at the main mandis of the four metros and 11 more big cities → `web/public/data/prices.json`, with price history and an all-India typical price. Sources and terms: [docs/price-sources.md](../docs/price-sources.md).

```powershell
node pipeline/prices.mjs --key-file C:\path\to\.env
```

1. Skips the run when both sources were read less than 6 hours ago (`--force` reads anyway).
2. **PPAC:** reads the metro price page, finds the "Current" daily PDF, and downloads it only when the link has changed. `pdf-text.mjs` (our own small PDF text reader, no libraries) rebuilds page 1's table; the job checks the headings and that each price is between ₹30 and ₹300, takes the newest day and the day each city's price last changed. The PDF's note "RSP of Petrol/Diesel is for IOC" is kept as `forIoc`.
3. **Agmarknet (data.gov.in):** first the farming job's shared raw rows, `pipeline/.cache/mandi-records.json` (written by `farming.mjs`, which runs just before; used when under 7 hours old and onion, tomato and potato were all read; `--shared <file>` for tests). Otherwise one filtered request per city (`filters[state.keyword]` + `filters[district]`, `limit=200`; a city's next district is read only while a vegetable is missing: Mumbai → Thane, Chennai → Thiruvallur → Chengalpet). Chennai is `strict`: only the listed farmers' markets inside the city (Koyambedu is not in the data), marked `farmersMarket: true`. Needs `DATA_GOV_IN_KEY` (environment, or a `--key-file` line). For each vegetable: the newest day at the main mandi, else another mandi in the district (`mainMandi: false`). Prices stay in ₹ a quintal in the file; the site divides by 100. A missing item keeps last run's value for up to 7 days.
4. **History and comparison, no extra requests:** `fuel.history` keeps each metro's prices on the first day, each change day and the newest day, joined with last run's file so it grows past the PDF's four months. `food.history` keeps each city's (and India's) modal price per day for 60 days, built up run by run (the dataset only holds the latest days). `food.india` is the middle of the modal prices of every reporting mandi in the shared rows (a mandi with several varieties counts once), only on a day with at least 20 mandis. A market reporting several varieties gets one price: the middle of their modal prices, lowest min, highest max (`varieties`). The 11 non-metro cities are `strict` to their main markets and come only from the shared rows (the fallback requests cover the metros).
5. If one source fails, its last values stay and the other is still updated; if both fail and there is no old file, nothing is written.

Test on files already on disk (a saved PPAC PDF, and saved API answers named `<city>-<District>.json`):

```powershell
node pipeline/prices.mjs --offline-pdf C:\path\to\metro.pdf --offline-mandi C:\path\to\answers --out C:\path\to\copy.json
node pipeline/prices.mjs --offline-pdf C:\path\to\metro.pdf --shared C:\path\to\mandi-records.json --any-age --out C:\path\to\copy.json
```

`--any-age` accepts a shared file older than 7 hours (tests only); its real read time is still written.

## earthquakes.mjs

Recent earthquakes in and around India → `web/public/data/earthquakes.json`. Source and why: [docs/earthquake-sources.md](../docs/earthquake-sources.md).

```powershell
node pipeline/earthquakes.mjs
```

1. Reads one feed, one request, with a User-Agent that names this project: the **USGS** GeoJSON feed of quakes of magnitude 2.5 and up in the last 30 days (`2.5_month.geojson`, about 1.7 MB, updated every minute by USGS). USGS data is public domain; USGS asks for credit, which the site shows.
2. Keeps quakes inside the box 0–42° N, 60–100° E (India, its neighbours and the seas around it).
3. Decides "inside India" with the site's own India outline (`web/public/data/india-states.topo.json`), not with the feed's place text, and notes the state code.
4. Keeps **magnitude 3 and up inside India, 4.5 and up around it** (agreed with the user, 28 Dec 2026).
5. Copies magnitude, depth, place text exactly as USGS gives it, time (UTC), position, review status and the link to the official USGS event page. When USGS has them, it also copies the number of "Did You Feel It?" reports (`felt`), the shaking those people reported (`cdi`) and the shaking estimated by USGS ShakeMap (`mmi`), both on the Modified Mercalli scale. Nothing is changed or invented. Newest first.
6. Keeps the last 30 days; the map lets visitors pick 1, 3, 7, 15 or 30 days.
7. Reads INCOIS's tsunami list (`past90days.json`) and the newest bulletin, plus any from the last 3 days (at most 5), into a `tsunami` part, word for word. If INCOIS cannot be read, last run's `tsunami` part is kept and the quakes still update. tsunami.incois.gov.in leaves out GlobalSign's intermediate certificate, so the job supplies it from `pipeline/certs/globalsign-rsa-ov-ssl-ca-2018.pem` (from GlobalSign, valid until Nov 2028) for INCOIS requests only; the chain is still checked against the GlobalSign root. Offline test: `--incois-offline C:\path\to\past90days.json` (bulletins read from the same folder by file name).
8. If the USGS feed cannot be read, the job stops with an error and the last `earthquakes.json` is kept.

Runs on every workflow run (every 30 minutes). India's National Center for Seismology is not used: its terms disagree with each other and it has no feed.

Test without the internet on a feed file already on disk:

```powershell
node pipeline/earthquakes.mjs --offline C:\path\to\2.5_month.geojson --out C:\path\to\copy.json --now 2026-12-28T06:00:00Z
```

## port-alerts.mjs

Official sea and coast alerts (high wave, swell surge, tsunami, storm surge, fishermen warnings, cyclone) that cover a port → `web/public/data/port-alerts.json`. Source and why: [docs/ports-sources.md](../docs/ports-sources.md).

```
node pipeline/port-alerts.mjs
```

1. Reads SACHET's all-India list (the same list as `weather-warnings.mjs`); CAP files already in `pipeline/.cache/cap/` are not fetched again.
2. Keeps "Actual", public, not expired alerts whose event or headline is about the sea or coast.
3. A port is covered when its district (`dt` in `ports.json`) is one of the alert's LGD districts, or it lies inside the alert's polygon or circle. Alerts that cover no port are left out.
4. Text is copied exactly as issued, with issuer, official link and end time. If SACHET cannot be read, the job stops with an error and the last file is kept.

Test on CAP files on disk: `node pipeline/port-alerts.mjs --offline C:\path\to\cap-folder --out C:\path\to\copy.json --now 2026-12-28T06:00:00Z`

## port-sea.mjs

Sea forecast near each port → `web/public/data/port-sea.json`. Source and why: [docs/ports-sources.md](../docs/ports-sources.md).

```
node pipeline/port-sea.mjs
```

1. One request to the Open-Meteo Marine API with every port's position (hourly, next 3 calendar days; no key; free for non-commercial use).
2. For each port: the hour nearest now (wave, swell and wind-wave height, direction, period, sea temperature), the highest wave in the next 24 hours (worked out by us), and the hourly wave height and sea level with tides for the next 48 hours (the card's charts; Open-Meteo says sea level is not accurate near the coast).
3. If Open-Meteo cannot be reached, or gives a different number of answers than ports, the job stops with an error and the last file is kept.

Test on a saved answer: `node pipeline/port-sea.mjs --offline C:\path\to\answer.json --out C:\path\to\copy.json --now 2026-12-28T06:00:00Z`

## port-visits.mjs

Recent ship visits at each port → `web/public/data/port-visits.json`. Source and why: [docs/ports-sources.md](../docs/ports-sources.md).

```
GFW_TOKEN=… node pipeline/port-visits.mjs [--pages N] [--limit N]
```

1. Asks Global Fishing Watch (Events API, port visits, confidence 4) for the last 14 days inside a box around India's coasts, page by page. Needs the `GFW_TOKEN` secret (the site owner's personal token; never printed, never in the site).
2. Keeps visits at anchorages GFW lists under India and gives each to our nearest port within 10 km.
3. For each port: ships that left on each of the 7 whole days (India time) before the day of the newest departure in the data (`perDay`, from `daysFrom` to `daysTo`; `visits7d` is their sum), and the 5 latest (ship name, arrival, hours in port). Departures, not arrivals, because GFW lists a visit only once the ship has left: arrivals on the last days would look too low.
4. Only visits that started within the 14 days are kept (GFW also returns boats moored for months that overlap the window).
5. `complete: false` when not all pages were read, or with `--test` (for trying a change without showing it); the site never shows such a file. The workflow runs it without `--test`.
6. If the token is missing or GFW cannot be reached, the job stops with an error and the last file is kept.

Test on a saved answer (no token needed): `node pipeline/port-visits.mjs --offline C:\path\to\answer.json --out C:\path\to\copy.json`


## power.mjs

Yesterday's electricity shortage in each state → `web/public/data/power.json`. Source and why: [docs/power-cut-sources.md](../docs/power-cut-sources.md).

Not run by the workflow: Vidyut PRAVAH refuses requests from outside India (GitHub's servers get `fetch failed`). It runs daily on the owner's computer through `power-local.mjs` (below). It keeps the last 30 days in `history`.

```powershell
node pipeline/power.mjs
```

1. Stops at once if `power.json` already has every state for yesterday (India date). A partial or failed read is tried again at most every 3 hours. `--force` reads anyway.
2. Reads the **Vidyut PRAVAH** (Ministry of Power) home page for the All India figures and the page's date, then the 32 state pages, 4 seconds apart, with a User-Agent that names this project. About 33 small HTML pages a day.
3. Copies each state's "Shortage for yesterday" exactly as given: during peak (MW, % of requirement) and energy (MU, %). The only thing worked out is the day: the page's own date minus one.
4. A state page that fails keeps last run's figures only if they are for the same day; otherwise the state is left out and listed in `failed`. If the home page fails, the job stops with an error and the last file is kept.

Runs on every workflow run but does real work once a day. Grid-India's daily PSP report is not used: its website policy needs written consent first.

Test on saved pages (`home.html` and `<slug>.html`, for example `uttar-pradesh.html`): `node pipeline/power.mjs --offline C:\path\to\pages --out C:\path\to\copy.json`

## power-local.mjs

The daily power cuts update on the owner's computer, in its own clone (marked by a `.power-local` file; without it the job does nothing). It resets that clone to `origin/main`, starts from the last `power.json` on the `power-data` branch, runs `power.mjs`, and pushes the new file as one commit on `power-data` (never forced; nothing is pushed when the file did not change). The workflow reads `power.json` from there. Setup and the scheduled task: [docs/power-cut-sources.md](../docs/power-cut-sources.md#daily-update-on-the-owners-computer).

## methane.mjs

Methane plumes over India seen by satellites, from **UNEP's International Methane Emissions Observatory (IMEO)**, Methane Alert and Response System (MARS), on the Eye on Methane data platform → `web/public/data/methane.json`. Source and terms: [docs/methane-sources.md](../docs/methane-sources.md).

```powershell
node pipeline/methane.mjs
```

- **What it reads:** IMEO's public "Sources and plumes (CSV)" zip (about 12 MB; no key, no sign-up), from the link on https://methanedata.unep.org/download-dataset. The zip is unpacked with Node's own zlib.
- **Only when changed:** the request carries the time of the copy we used last (`sourceFileTime` in `methane.json`); an unchanged file gets a 304 answer and the job stops without touching anything. Scheduled every 3 hours. The file also records `formatVersion` (`METHANE_FORMAT` in `methane-lib.mjs`) and `sitesKey` (a fingerprint of the named coal, steel and oil and gas sites used): if either differs from the current job, the zip is read in full once so `methane.json` catches up. **Raise `METHANE_FORMAT` whenever the job's output changes.**
- **What it keeps:** sources in India and the plumes tied to them (sharp satellites: EMIT, EnMAP, PRISMA, Landsat, Sentinel-2), plus India's coarse Sentinel-5P/TROPOMI plumes as a short list `coarse` (time, position to 3 decimals, kg/h, sector, state, institution), newest first. Each source gets its state and district from our own map (point-in-polygon); offshore ones get the nearest district and the distance in km. A source gets `site` (name, km, layer) when a named steel plant (2 km), coal mine (5 km; also its id and owner) or oil and gas field (5 km) from `industry.json`, `coal.json` or `oil-gas.json` is close.
- **Code:** the pure parts (unzip, CSV, column check, building the file) are in `pipeline/methane-lib.mjs`; `pipeline/test/methane.test.mjs` tests them with a small zip made in memory: `node --test pipeline/test/methane.test.mjs`. The workflow runs the test first; if IMEO's columns change, the job stops and the last `methane.json` stays.
- **Writes:** per source: id, position, state, district, sector, source type, how often seen, status, notified/feedback, number of plumes, the biggest rate, and every plume (time UTC, satellite, kg/h, uncertainty, wind, notified), newest first; plus the source, the licence and what we changed.
- **Licence:** CC BY-NC-SA 4.0: no commercial use; credit UNEP IMEO with a link to the platform and say what was changed; `methane.json` is under the same licence.
- **Test offline** with a saved zip: `node pipeline/methane.mjs --zip C:\path\to\plumes_csv.zip --file-time 2026-12-28T02:58:26Z --out C:\path\to\test.json`
## farming.mjs

Crop prices in the mandis, from **Agmarknet** on data.gov.in (GODL) → `web/public/data/farming.json`. Terms: `docs/farming-sources.md`.

```powershell
node pipeline/farming.mjs --key-file .env --force
```

1. Reads data.gov.in at most once every 6 hours (unless `--force`), with one small filtered request per commodity, 1.5 s apart. The key comes only from `DATA_GOV_IN_KEY` (or a `--key-file` with that line).
2. Saves every raw record it read (no key) to `pipeline/.cache/mandi-records.json`, so the prices layer reads the same data without asking data.gov.in again (onion, potato and tomato are read for it).
3. Per state and crop: median of the mandis' modal prices (last 7 days), range, number of mandis, newest date, latest mandis. A crop whose request failed keeps its last prices.

Test without the internet: `node pipeline/farming.mjs --offline <saved records.json> --out <copy.json>` (save records with `--save <file>` on a real run).

## floods.mjs

Cyclones and floods near India, and official flood alerts → `web/public/data/floods.json`. Sources and their terms: [docs/flood-sources.md](../docs/flood-sources.md).

```
node pipeline/floods.mjs
```

1. Reads GDACS's 7-day cyclone and flood lists (EU Joint Research Centre, CC BY 4.0). Keeps events whose point is in the box around India (55–100° E, 0–38° N; floods only in India and its neighbours) that are still going or ended in the last 2 days.
2. For each cyclone kept, one request to the GDACS geometry service: track (past and forecast, by strength), track points with times, forecast cone, and 60/90/120 km/h wind areas. Shapes are rounded to 0.01° and simplified.
3. Reads SACHET's all-India alert list and the CAP files in `pipeline/.cache/cap/` (the weather job has normally fetched them already). Keeps flood alerts (flood, flash flood, inundation, dam water release, cloudburst, glacial lake outburst), avalanche and landslide alerts, and INCOIS high wave / swell surge alerts (field `kind`: flood, avalanche, landslide, coast; coast alerts are kept even without districts), that are Actual, for the public, not cancelled and not expired; the newest copy when IMD/CWC and a state agency sent the same alert. Text is kept exactly as issued.
4. Adds `states` to each cyclone (states with a district label point inside the cone or a wind area, or within 100 km of a forecast point) and to each flood in India (districts within 150 km), from `web/public/data/india-districts.json`.
5. Updates `web/public/data/floods-history.json`: every cyclone, flood event and alert seen, once each (alerts: once per warning per IST day), kept 400 days. `since` = GDACS events complete from that day, `alertsSince` = alerts complete from that day.
6. If GDACS fails, the last run's cyclones and floods are kept (and `sources.gdacs.ok` is false); the same for SACHET's alerts. If both fail, the job stops with an error and the old file stays.

Test on saved files: `node pipeline/floods.mjs --offline C:\path\to\dir --out C:\path\to\copy.json --now 2026-11-02T12:00:00Z` (the folder holds `rss_tc.xml`, `rss_fl.xml`, `geom-<eventid>.json` and CAP files in `cap/`). Add `--history C:\path\to\history.json` so a test does not change the real history file.

## elections.mjs

State assembly elections from the **Election Commission of India** → `web/public/data/elections.json` (elections layer). Terms: [docs/election-sources.md](../docs/election-sources.md).

```powershell
node pipeline/elections.mjs
```

- Reads ECI's own data feed (`www.eci.gov.in/eci-backend/public/api/...`, the one its website reads): the "Term of the Houses" table (every assembly's term and seats), the general assembly election schedules of this year and last year, and bye-elections. About 4 requests plus 1 per state with an assembly election this year or last, 1.5 seconds apart, every 3 hours.
- Also reads ECI's results site (`results.eci.gov.in`): its front page (which points to the current round) and that round's party pages. General election: seats won and leading by party per state (`live`). By-elections: winning party per seat, kept from run to run in `byeResults` because the site removes a round when the next starts. No candidate names.
- Keeps polls until 30 days after counting. Merges in the seats won, turnout and Lok Sabha 2024 results from `pipeline/election-results.json` (below).
- If a part cannot be read, that part of the last file is kept and `sources` says which failed.
- Test: `node pipeline/elections.mjs --now 2026-04-20T06:00:00Z --out C:\path\to\copy.json` (pretends it is that day), or `--offline C:\path\to\saved-answers`; `--results-offline C:\path\to\saved-pages` tests the results-site part (`root.htm`, `index.htm`, `partywiseresult-*.htm`).

## election-results.mjs

Seats won by each party at the latest general election of each assembly → `pipeline/election-results.json`. **Run by hand** after a new assembly result (not scheduled; results do not change until the next election).

```powershell
node pipeline/election-results.mjs C:\path\to\eci-reports
```

- The folder holds ECI's statistical reports, downloaded by hand from the report pages listed in the script: `perf/<STATE>.xlsx` ("Performance of Political Parties") and `parties/<STATE>.xlsx` ("List of Political Parties", for full party names), optionally `highlight/<STATE>.xlsx` ("Highlight": turnout) and `ls2024/party-state.xlsx` + `ls2024/turnout.xlsx` (Lok Sabha 2024 reports 18 and 12; ECI serves these as old .xls files, so save them as .xlsx first, e.g. in Excel with macros off), and `bye/<page id>-<nn>-<STATE>.xlsx` (bye-election "Index Card" reports from the old.eci.gov.in half-year pages listed in the script; only the seat, declaration date and winning party are kept, and a bye-election on or before the assembly's last general election is skipped). Not in git.
- Party names and short forms exactly as ECI writes them; NOTA left out; the seats must add up to ECI's grand total, or the script stops. Seats ECI's report leaves out (won unopposed) are recorded as `notCounted`.
