# Draft: permission request to IODA (not sent)

IODA (Internet Outage Detection and Analysis, Georgia Tech) publishes outage signals per
country, region and network. Its API answers say "All Rights Reserved" and we found no data
licence, so the Internet layer does not use it without written permission
(see `docs/outage-sources.md`).

**Before sending:** take the address from IODA's own site (the contact or "About" page at
ioda.inetintel.cc.gatech.edu). Don't use an address from anywhere else. Fill in your name.
Send it from your own email account; nothing here sends it automatically.

---

**Subject:** Permission to show IODA outage signals for India on a free, non-commercial site

Hello IODA team,

I run India Monitor (https://india-monitor.pages.dev), a free, non-commercial website that
shows what is happening across India on one map: official weather warnings, earthquakes,
air quality, and an "Internet" layer with internet shutdowns and outages. The site has no ads,
no paid features and no user accounts.

The Internet layer currently uses the SFLC.in Internet Shutdowns Tracker (CC BY-NC-SA 4.0) and
Cloudflare Radar (CC BY-NC 4.0). We would like to add IODA's signals for India, because they
also catch outages the other two sources miss.

What we would like to do, with your permission:

- Read IODA's public API about once an hour for India only: the country, its states
  (regions) and the largest networks. That's a few small requests per run.
- Show outage events and a small 7-day signal line on the map, credited to IODA with a link
  to the matching IODA page.
- Never add a cause that IODA does not state, and never sell or re-license the data.

Could you tell us whether this is allowed, and under which terms or licence? If you have a
preferred credit line, request rate or other conditions, we will follow them. If you'd rather
we didn't, we will not use the data.

Thank you for the work you do on IODA.

Best regards,
[your name]
India Monitor, https://india-monitor.pages.dev
