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

## news.mjs

Real news stories → `web/public/data/stories.json`. Sources and why: [docs/news-sources.md](../docs/news-sources.md).

```powershell
node pipeline/news.mjs
```

1. Reads three free feeds, one request each, with a User-Agent that names this project: **BBC News** India page (English), **BBC News हिंदी**, and **Reserve Bank of India** press releases.
2. Keeps India stories only (BBC's feeds also cover other countries) and drops routine RBI notices (auctions, weekly figures, penalties…).
3. Finds the state from place names in the headline and summary: state names (English and Hindi, from `web/src/data/states.ts`), big cities (`places.json`) and district names. Exactly one state found → that state; none or several → "national" (no dot on the map). A place name found in two states (Aurangabad, Bilaspur…) is not used.
4. Picks a topic from simple word lists (RBI is always "economy"; otherwise "general" if nothing fits).
5. Keeps the last 7 days, newest first, at most 40, and writes `sample: false`, the list of sources with their terms pages, and the stories.
6. If a feed cannot be read, that source's stories from the last run are kept.

What it never does: rewrite, shorten (BBC), translate or summarise a story. BBC's terms require the feed unchanged; RBI's allow reproduction "without modification". Each story is shown in the one language its source wrote it in; `lang` says which.

Test without the internet on feed files already on disk (`bbc-india.xml`, `bbc-hindi.xml`, `rbi-press.xml` in one folder):

```powershell
node pipeline/news.mjs --offline C:\path\to\feeds --out C:\path\to\copy-of-stories.json --now 2026-12-27T17:00:00Z
```

Add `--debug` to see which place names each story matched.

