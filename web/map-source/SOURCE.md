# Map source

`india-states-districts.topo.json` — India states and districts (TopoJSON).

- From: https://github.com/udit-001/india-maps-data (file `topojson/india.json`, commit `2884453`)
- Downloaded: 27 Dec 2026
- Licence: **not stated** by the repository. Its owner says the data was collected from public sources on the internet.
- Checked: 36 states/UTs, Ladakh separate from J&K, outline includes all of J&K and Ladakh (PoK, Gilgit-Baltistan, Aksai Chin) and Arunachal Pradesh, as on India's official map.

**Before public launch:** confirm the licence, and check the boundaries against Survey of India's official map.

The website does not load this file. `npm run map` makes the small states-only file `public/data/india-states.topo.json` from it.

## Neighbouring countries

`public/data/neighbours.topo.json` comes from Natural Earth 1:50m countries (public domain), through the `world-atlas` npm package (ISC licence), version 4.1.0 data. `npm run map` makes it.

Natural Earth draws some borders differently from India's official map (for example around Kashmir and Aksai Chin). The site draws India's states on top of the neighbours, so India's official outline is always what shows where they overlap. Neighbour borders are not used to draw India.
