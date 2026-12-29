# Floods and cyclones layer: sources, terms and credit

Checked 28 Dec 2026. Rule: only sources whose own pages let us show their data on a free public
site with credit, and that we read honestly (no getting around blocks).

## Usable

### SACHET (NDMA), official CAP alerts: flood and cyclone alerts
- Already used by the weather layer (`pipeline/weather-warnings.mjs`) and the ports layer
  (`pipeline/port-alerts.mjs`). SACHET says agencies reading its feed may pass the alerts on to the public.
- The weather job keeps cyclone warnings, but on purpose leaves out flood, avalanche and landslide
  alerts ("NOT_WEATHER"). The floods layer picks up the **flood** alerts (CWC river-flood alerts and
  state SDMA flood alerts come through SACHET), and shows cyclone alerts that the weather layer shows too.
- Reuse, not duplication: same list, same CAP cache (`pipeline/.cache/cap/`), so normally only the
  list is downloaded again.
- In the cached list of 28 Dec 2026 (100 alerts): 1 flood (J&K SDMA), 0 cyclone, 24 avalanche.
- Credit: "SACHET, National Disaster Management Authority". Text shown exactly as issued, with issuer,
  link and expiry.

### GDACS (EU Joint Research Centre and UN OCHA): cyclone and flood events
- Terms page https://www.gdacs.org/About/termofuse.aspx: data "as is", cyclone alerts are automatic
  (not reviewed by experts), not for decisions without official confirmation. It says nothing against reuse.
- The site's "Copyright" link goes to the European Commission legal notice
  (https://commission.europa.eu/legal-notice_en#copyright-notice): EU content under **CC BY 4.0** (Decision
  2011/833/EU) unless marked otherwise; logos and names are not licensed.
- Every item in GDACS's RSS feeds says: "European Union (CC BY 4.0), reuse is allowed, provided
  appropriate credit to GDACS is given." (The channel line says "public domain"; the item line is more
  specific, so we follow CC BY 4.0.)
- Feeds (updated every 6 minutes): `https://www.gdacs.org/xml/rss_tc_7d.xml` (cyclones, 7 days),
  `https://www.gdacs.org/xml/rss_fl_7d.xml` (floods, 7 days). Items have type, id, alert level
  (Green/Orange/Red), point, bbox, countries, severity text, report link, CAP link. Track lines /
  forecast cones are not in the RSS item. They are in the GDACS geometry API
  `https://www.gdacs.org/gdacsapi/api/polygons/getgeometry?eventtype=TC&eventid=<id>&episodeid=<ep>`
  (GeoJSON; test download 28 Dec 2026 for ZITA-26, 116 KB): track lines by strength (TD/TS/HU),
  track points with UTC times, one "Uncertainty Cones" polygon, wind-area polygons (60/90/120 km/h),
  centre point; same CC BY 4.0 credit text.
- Test download 28 Dec 2026 (user OK'd, scratchpad only): rss_tc_7d 4.6 KB (1 cyclone, ZITA-26,
  French Polynesia), rss_fl_7d 26 KB (8 floods: Indonesia, South America, US, DR Congo). **Nothing in or
  near India right now**, so the layer must show a clear "none right now" line.
- Floods in GDACS are entered by hand (GDACS overview page), cyclones are automatic.
- Credit: "GDACS (European Union, CC BY 4.0)", with a link to the event report. Show the
  "automatic, check official IMD warnings" note in the card. No GDACS logo.

## Used now (28 Dec 2026)

- `pipeline/floods.mjs` → `web/public/data/floods.json`, on every workflow run: GDACS cyclones and floods near
  India (with track, cone and wind areas per cyclone) + SACHET flood alerts.
- Tested offline on real GDACS data for Cyclone MURASU-26 (Red, Andhra Pradesh, 1–4 Nov 2026) and on the J&K
  SDMA Chenab flood alert of 27 Dec 2026 (Reasi district).
- Avalanche and landslide alerts from SACHET are shown too, with their own stripes and signs (user's choice,
  28 Dec 2026). On 28 Dec: 12 avalanche alerts (DGRE via J&K, Ladakh, Himachal and Uttarakhand SDMAs).

### Round 2 (29 Dec 2026)

- **INCOIS coast alerts via SACHET** (kind `coast`): high wave and swell surge alerts that INCOIS files on SACHET.
  INCOIS's disclaimer (https://incois.gov.in/site/disclaimer.jsp, read for the earthquakes layer on 29 Dec 2026)
  forbids only commercial reproduction without permission; India Monitor is non-commercial. Storm surge stays in
  the Weather layer (its job already shows it), tsunami in the Earthquakes layer. None were active in our saved
  alerts (winter); the code was tested on a SAMPLE alert in the preview only.
- **Season history** (`floods-history.json`): backfilled once from the GDACS 3-month lists downloaded with the
  user's OK on 28 Dec 2026 (events complete from 28 Sep 2026) and the 152 saved SACHET files (alerts complete from
  25 Dec 2026). MURASU-26's states (Andhra Pradesh, Telangana) come from its saved GDACS geometry; older
  cyclones in the backfill have no states.
- **Checked, not used yet:**
  - **GloFAS** (Copernicus Emergency Management Service, river flood forecasts): data comes from the Early
    Warning Data Store (https://ewds.climate.copernicus.eu/). Its terms (disclaimer-privacy page) say downloads
    need a registered account, each dataset has its own licence that must be accepted, and no one may imply
    ECMWF or EU endorsement. The API needs a personal access token. No public no-login feed was found.
    Needs the user to make a free account; the token would be a GitHub secret.
    Licence read 29 Dec 2026 (CEMS-FLOODS datasets licence, linked from the public catalogue entry
    `/api/catalogue/v1/collections/cems-glofas-forecast`): free reproduction, distribution, communication
    to the public and adaptation. Credit must say "Generated using Copernicus Emergency Management Service
    information 2026" ("Contains modified ..." when adapted). The data is "for information purposes only" and
    "does not constitute in any way a flood warning" (only national/regional bodies may warn), so the map must
    say so. Some data is restricted to registered users; the licence must be accepted on the dataset page by
    the account holder. Plan: daily run (the forecast is daily; requests queue), control forecast only, India
    box only, compared with GloFAS return-period thresholds, drawn as river points "above 2 / 5 / 20-year flow".
  - **Copernicus EMS mapping** (flood extent maps, https://mapping.emergency.copernicus.eu/terms-and-conditions/):
    free access, with rights to reproduce, distribute and adapt, and recipients must be told the source per
    its citation guidelines (that page returned 404 on 29 Dec 2026). Some products need registration. The
    activations list loads by script; an RSS feed exists at /latest/feed/.
    Test read (29 Dec 2026, with the user's OK): `https://mapping.emergency.copernicus.eu/latest/feed/`
    (10.7 KB, RSS 2.0): the 10 newest news items worldwide (19 Oct to 26 Dec 2026), each with title,
    activation code (EMSR/EMSN), a summary paragraph and a picture. No India activation; one neighbour
    (EMSR940, flood in the Maldives, 12 Dec 2026). No map shapes in the feed: flood extents would need the
    per-activation product files (the rapid mapping API wants an activation code). India seldom asks Copernicus
    for maps (its own agencies, NRSC/ISRO, map Indian floods), so this would rarely show anything for India.
    Verdict: not added for now; worth a "Copernicus mapped this" link on a matching GDACS flood in a
    neighbouring country at most.

## Not usable now

| Source | Why |
|---|---|
| CWC flood forecasts (ffs.india-water.gov.in) | cwc.gov.in copyright policy: no reproduction "without due permission"; terms of use contradict themselves (non-commercial news use allowed vs "no further reproduction"); hyperlink policy asks for prior permission. No documented API (JS app). CWC flood alerts still reach us through SACHET. Asking CWC by email = user's decision. |
| IMD / RSMC New Delhi bulletins | mausam.imd.gov.in disclaimer has no reuse terms; copyright page 403; rsmcnewdelhi.imd.gov.in did not answer (444). IMD cyclone warnings reach us through SACHET. |
| ReliefWeb | terms page 404, site 444, API docs host did not resolve: terms could not be read. Retry later. |
| JTWC (US Navy) | site 403 to our reader: terms not read. |
| NASA EONET | open API, but no licence statement on its pages; only "visualization and general information purposes only"; its storms come from JTWC/GDACS anyway. Not needed if GDACS is used. |
