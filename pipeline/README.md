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
