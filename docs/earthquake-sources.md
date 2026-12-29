# Earthquake sources

Which earthquake sources India Monitor may use for the Earthquakes map layer, and why. Every source's terms were read on its own website (rule 6). A source is used only if its terms allow a free website to show its data, and only if it allows an automated job to read it. We never get around a block.

Last checked: 28 December 2026.

## Can be used

| Source | Feed | What we would show | Terms |
|---|---|---|---|
| **USGS** (U.S. Geological Survey) earthquake feeds | GeoJSON summary feeds, `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/` (for example `4.5_week.geojson`, `2.5_week.geojson`). Updated every minute. | Magnitude, depth, place text exactly as given, time, position, and a link to the USGS event page. Credited "Earthquake data: U.S. Geological Survey". | "USGS-authored or produced data and information are considered to be in the U.S. Public Domain." USGS asks for credit, for example "Credit: U.S. Geological Survey": https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits . The USGS logo is a trademark: we do not use it. |

Notes on USGS:
- The feed page says GeoJSON "is intended to be used as a programatic interface for applications": https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php
- USGS also has a search API (FDSN event service, https://earthquake.usgs.gov/fdsnws/event/1/) that can ask for a box around India. Its own page says automated applications should use the real-time GeoJSON feeds whenever possible. So the job reads a ready-made feed and cuts the box out itself. Since 29 Dec 2026 it reads the 30-day feed (`2.5_month.geojson`, about 1.7 MB; test read with the user's OK: 2,440 quakes worldwide, 41 in the box, 21 kept).
- Each quake has fields `mag`, `place`, `time`, `url` (the official event page), `net` (the network that reported it) and the position as [longitude, latitude, depth in km].
- The feed page links to a "Feed Life Cycle Policy" (`/earthquakes/feed/policy.php`), but that page returns "404 Not Found" today. No rule on how often to read was found. Reading once every 30 minutes is far slower than the feeds change (every minute).
- No user sign-up, no key.
- Times in the feed are UTC; the site shows them in IST.
- Small quakes inside India: the `2.5_week` and `2.5_month` feeds list quakes of magnitude 2.5 and up, but USGS records fewer small quakes in India than India's own network does. So some small Indian quakes may be missing. The legend will say "Source: USGS".

## Not usable without permission

| Source | Reason |
|---|---|
| **National Center for Seismology (NCS)**, Ministry of Earth Sciences, seismo.gov.in and riseq.seismo.gov.in | Its pages disagree with each other. The Copyright Policy page says material "may be reproduced free of charge" with the source prominently acknowledged (https://seismo.gov.in/copyright-policy). But the Terms of Use page (https://seismo.gov.in/terms-use) says all copyrights are reserved, allows reproduction only "for the purposes of non-commercial research, private study, review, and news reporting", and its Legal Notice says content may be downloaded "only for your personal use" with "no modification or further reproduction". The home page says NCS provides earthquake data to user agencies "on payment basis". There is no feed, API or download for the earthquake list: the list at https://riseq.seismo.gov.in/riseq/earthquake/recent_earthquake is drawn by the page's own scripts. Because of the conflicting terms, we do not copy NCS data. |

What we can do with NCS:
- **Link to it.** Its linking policy allows links without prior permission, but asks us to tell NCS about the link, and its pages must open in a new window, never inside a frame on our site. (Its Hyperlink Policy page also says "prior permission is required" for hyperlinks, so it disagrees with itself here too.)
- **Ask by email.** The website's contact is the web information manager named at the bottom of seismo.gov.in. A draft is in `docs/ncs-permission-email.md` (not sent). If NCS agrees in writing, NCS becomes the first source for quakes inside India (rule 6: official first). This is the user's decision; nothing has been sent.

## Tsunami information: INCOIS (checked 29 December 2026)

| Source | What it offers | Terms found |
|---|---|---|
| **INCOIS** (Indian National Centre for Ocean Information Services, Ministry of Earth Sciences), Indian Tsunami Early Warning System, https://tsunami.incois.gov.in/TEWS/ | India's official tsunami warning centre. The page shows "Tsunami Updates" (on 29 Dec 2026: "No Tsunami.") and links to an "API/RSS Feeds" file: `https://tsunami.incois.gov.in/itews/DSSProducts/OPR/past90days.json` (quakes INCOIS assessed in the last 90 days, with its tsunami bulletins). | INCOIS's Disclaimer page (https://incois.gov.in/site/disclaimer.jsp): "Reproducing the material published in this website for commercial purpose is not permitted, unless and otherwise permission is obtained from the competent authority." It also says INCOIS is not responsible for losses from using the information. The TEWS page footer says "Copyright Reserved INCOIS@2018". No other terms page was found; tsunami.incois.gov.in has no robots.txt (404). |

Verdict: **usable for a non-commercial site with credit**, like our other non-commercial sources (BBC, Cloudflare Radar). INCOIS offers the file itself as an "API/RSS Feeds" link. If India Monitor ever becomes commercial, INCOIS's written permission is needed. Bulletins must be shown exactly as issued, never re-worded, because they are official warnings. Test reads (29 Dec 2026, each with the user's OK): `past90days.json` (4.5 KB): 14 quakes of M6.5+ worldwide that INCOIS assessed, none near India's coasts; fields `EVID`, `BULNO`, `ORIGINTIME` (in IST), `MAGNITUDE`, `LATITUDE`, `LONGITUDE`, `DEPTH`, `REGIONNAME`, `detail`. The list changes only when INCOIS issues a bulletin (generated 18 Dec). One bulletin (`incois2026yzhn_B1_NTWC_Pub.json`, 1.2 KB, Kuril Islands M7.1): `bulletinType` "I", title "... EARTHQUAKE BULLETIN ...", issue time "1836 IST Friday 18 December 2026", and the evaluation "Based on historical earthquake and tsunami data, Tsunami Threat does not exist for India. ...".

Used since 29 Dec 2026: `pipeline/earthquakes.mjs` reads the list and the newest bulletin (plus any from the last 3 days, at most 5) at every run. The map key shows the newest bulletin's evaluation word for word. A bulletin that is not a plain "Tsunami Threat does not exist for India" information bulletin is treated as an alert and shown in INCOIS's own words; we never judge the threat ourselves. Only information bulletins have been seen so far, so real warning bulletins may use other fields or wording.

Certificate note (29 Dec 2026): tsunami.incois.gov.in sends only its own certificate, not the "GlobalSign RSA OV SSL CA 2018" intermediate, so GitHub's runner could not connect ("fetch failed", `UNABLE_TO_VERIFY_LEAF_SIGNATURE`); browsers fetch the missing piece themselves. The job now ships GlobalSign's public intermediate (downloaded from the address in INCOIS's certificate, `http://secure.globalsign.com/cacert/gsrsaovsslca2018.crt`, SHA-256 B6:76:FF:A3:…:76:4A, valid until 21 Nov 2028) and uses it for INCOIS requests only. Verification stays on. If INCOIS changes certificates, this may need updating.

## Not checked

| Source | Why |
|---|---|
| Ministry of Earth Sciences copyright page (moes.gov.in) | Returned "403 Forbidden" to our reader. Not worked around. |
| EMSC (European-Mediterranean Seismological Centre) | Not needed while USGS covers the region. Check its terms first if we ever want a second source. |

## Test read (28 December 2026)

One read of `2.5_week.geojson` (263 KB, user's OK): 372 quakes worldwide, 11 inside the box 0–42° N, 60–100° E, all reported by USGS's own network (`net: us`). With the agreed limits (M3+ inside India, M4.5+ around it) 6 remain: 3 in Himachal Pradesh (M5.0 near Dharamsala, M4.9 and M4.6 near Chamba), and 3 around India (Bangladesh, Tibet, Kyrgyzstan). Whether a quake is "inside India" is decided by our own map's India outline, not by the place text.
