// Makes the list of seaports shown by the map's Ports layer.
//   in:  map-source/ports/osm-ports-raw.json, osm-ports-raw-2.json  (OpenStreetMap, two one-off Overpass downloads;
//                                                                     see map-source/ports/SOURCE.md)
//        public/data/india-districts.json                           (our district shapes: gives each port's state and district)
//        map-source/ports/osm-lights-fishing-raw.json               (OpenStreetMap: lighthouses and fishing harbours)
//        map-source/ports/cargo-bps-2024-25.json                    (yearly cargo per major port, Ministry of Ports)
//        map-source/ports/containers-bps-2024-25.json               (yearly containers per major port, same source)
//        map-source/ports/cargo-nonmajor-bps-2024-25.json           (yearly cargo at some non-major ports, same source)
//   out: public/data/ports.json
// Run with:  npm run ports
//
// Which OSM features become ports is decided by hand in PICK below (OSM has many
// berths, terminals, boat clubs and inland depots that are not ports in their own right).
// Positions, names, Hindi names and operators come from OSM only. The 12 major ports'
// official names come from the Ministry of Ports, Shipping and Waterways' Ports Wing page,
// and official Hindi names from PIB Hindi releases (see HINDI). Lighthouses and extra fishing
// harbours are picked by fixed rules (see LIGHTS below), not by hand.
// Nothing is filled in from memory: a value missing in the source stays missing.

import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import { geoBounds, geoContains } from 'd3-geo';

const RAW = ['osm-ports-raw.json', 'osm-ports-raw-2.json'].map((f) => new URL(`../map-source/ports/${f}`, import.meta.url));
const CARGO = JSON.parse(readFileSync(new URL('../map-source/ports/cargo-bps-2024-25.json', import.meta.url), 'utf8'));
const CARGO_NM = JSON.parse(readFileSync(new URL('../map-source/ports/cargo-nonmajor-bps-2024-25.json', import.meta.url), 'utf8'));
if (CARGO_NM.years.join() !== CARGO.years.join()) throw new Error('non-major cargo years differ from major-port years');
const TEU = JSON.parse(readFileSync(new URL('../map-source/ports/containers-bps-2024-25.json', import.meta.url), 'utf8'));
const RAW_LIGHTS = new URL('../map-source/ports/osm-lights-fishing-raw.json', import.meta.url);
const DISTRICTS = new URL('../public/data/india-districts.json', import.meta.url);
const OUT = new URL('../public/data/ports.json', import.meta.url);

const MINISTRY_URL = 'https://shipmin.gov.in/en/division/ports-wing';

// The 12 operational Major Port Authorities, names exactly as on MINISTRY_URL (10 July 2026),
// each with the OSM feature that marks it. `via` = the OSM feature is a named terminal inside
// the port (OSM has no named feature for the port as a whole), said so on the card.
const MAJOR = [
  ['relation/2882852', 'Chennai Port Authority'],
  ['way/97246721', 'Cochin Port Authority'],
  ['way/770728728', 'Deendayal Port Authority', 'via'],
  ['way/49499133', 'Jawaharlal Nehru Port Authority'],
  ['way/84730819', 'Paradip Port Authority'],
  ['way/128551164', 'Syama Prasad Mookerjee Port Authority'], // OSM: no name, UN port code INCCU (Kolkata)
  ['way/124351625', 'Mormugao Port Authority'],
  ['way/206817484', 'Mumbai Port Authority'],
  ['relation/18821078', 'New Mangalore Port Authority'],
  ['relation/14724956', 'Visakhapatnam Port Authority', 'via'],
  ['node/5315518550', 'V.O.Chidambarnar Port Authority'],
  ['way/369454724', 'Kamarajar Port Limited'],
];

// Other seaports (OSM name contains "Port", on the coast). Inland river ports and depots are left out.
const MINOR = [
  'way/136146085', 'relation/14279766', 'node/3362882366', 'way/169799364', 'way/173008361',
  'way/452433118', 'way/658557382', 'way/668058868', 'way/684512907', 'way/902549545',
  'way/369458013', 'way/369458014', 'way/1126744103', 'way/1164626902', 'way/1174705135',
  'way/1175380692', 'way/1264420665', 'way/1392107255', 'way/1419118286', 'relation/5908934',
  'relation/9087557', 'relation/12361369', 'relation/13654908', 'relation/14718755', 'relation/15661798',
];

// Named harbours, docks and fishing harbours: shown smaller, only when zoomed in.
const OTHER = [
  'way/340326508', 'relation/2889839', 'relation/11278578', 'way/156026274', 'way/401389956',
  'way/475691319', 'way/722702820', 'way/884625905', 'way/668058867', 'way/1081579630',
  'way/1201702920', 'node/10994982184', 'relation/18250434', 'way/1304815070', 'node/293675089',
  'way/1263687519', 'node/3732746903', 'way/1305023045', 'way/1304899637', 'way/1303771352',
  'way/1304891879',
];

// Other names news reports use for a port (our own list), so the card can show news that
// names it. Matched as whole words, case ignored. Plain town names are left out on purpose
// ("Paradip" alone is also a town and a refinery): each phrase must mean the port itself.
const NEWS_NAMES = {
  'relation/2882852': ['Chennai Port', 'चेन्नई बंदरगाह'],
  'way/97246721': ['Cochin Port', 'Kochi Port', 'कोच्चि बंदरगाह'],
  'way/770728728': ['Deendayal Port', 'Kandla Port', 'Kandla', 'कांडला'],
  'way/49499133': ['JNPA', 'JNPT', 'Nhava Sheva', 'Jawaharlal Nehru Port', 'जेएनपीए', 'न्हावा शेवा'],
  'way/84730819': ['Paradip Port', 'Paradeep Port', 'पारादीप बंदरगाह', 'पारादीप पोर्ट'],
  'way/128551164': ['Syama Prasad Mookerjee Port', 'Kolkata Port', 'Kolkata Dock', 'कोलकाता बंदरगाह'],
  'way/124351625': ['Mormugao Port', 'Mormugao', 'मुरगांव'],
  'way/206817484': ['Mumbai Port', 'मुंबई बंदरगाह'],
  'relation/18821078': ['New Mangalore Port', 'NMPA', 'Panambur port'],
  'relation/14724956': ['Visakhapatnam Port', 'Vizag Port', 'विशाखापत्तनम बंदरगाह'],
  'node/5315518550': ['V.O. Chidambaranar Port', 'VOC Port', 'Tuticorin Port', 'Thoothukudi Port', 'तूतीकोरिन बंदरगाह'],
  'way/369454724': ['Kamarajar Port', 'Ennore Port', 'कामराजर बंदरगाह'],
  'way/136146085': ['Krishnapatnam Port'],
  'relation/9087557': ['Mundra Port', 'Mundra', 'मुंद्रा'],
  'way/1126744103': ['Vizhinjam', 'विझिंजम'],
  'relation/14718755': ['Gangavaram Port'],
  'way/340326508': ['Haldia Dock', 'Haldia Port', 'हल्दिया बंदरगाह'],
};

// Official Hindi names, copied exactly as written by the Government of India (never our own
// transliteration). PIB Hindi release "देश में बंदरगाहों का स्वामित्व", 21 Jul 2026, names all 12 major
// ports in one style ("… बंदरगाह"): https://pib.gov.in/PressReleasePage.aspx?PRID=2287144
// Haldia: PIB Hindi release of 5 Apr 2024 (PRID=2017224). Vizhinjam: PIB (PMO) Hindi release of
// 2 May 2025 (PRID=2126094). Ports with no official Hindi name found keep OSM's name:hi, if any.
const PIB = 'https://pib.gov.in/PressReleasePage.aspx?PRID=';
const HINDI = {
  'relation/2882852': ['चेन्नई बंदरगाह', '2287144'],
  'way/97246721': ['कोचीन बंदरगाह', '2287144'],
  'way/770728728': ['दीनदयाल बंदरगाह', '2287144'],
  'way/49499133': ['जवाहरलाल नेहरू बंदरगाह', '2287144'],
  'way/84730819': ['पारादीप बंदरगाह', '2287144'],
  'way/128551164': ['श्यामा प्रसाद मुखर्जी बंदरगाह', '2287144'],
  'way/124351625': ['मोरमुगाव बंदरगाह', '2287144'],
  'way/206817484': ['मुंबई बंदरगाह', '2287144'],
  'relation/18821078': ['न्यू मंगलूरु बंदरगाह', '2287144'],
  'relation/14724956': ['विशाखापत्तनम बंदरगाह', '2287144'],
  'node/5315518550': ['वी.ओ. चिदंबरनार बंदरगाह', '2287144'],
  'way/369454724': ['कामराजार बंदरगाह', '2287144'],
  'way/340326508': ['हल्दिया गोदी परिसर', '2017224'],
  'way/1126744103': ['विझिंजम अंतर्राष्ट्रीय बंदरगाह', '2126094'],
};

// Operators OSM gives on a second feature for the same port (same port, other OSM object).
const OPERATOR_FROM = { 'way/136146085': 'node/3732668135' };

const elements = new Map();
let osmTime = '';
for (const url of RAW) {
  const raw = JSON.parse(readFileSync(url, 'utf8'));
  osmTime = raw.osm3s?.timestamp_osm_base || osmTime;
  for (const e of raw.elements) elements.set(`${e.type}/${e.id}`, e);
}

const d = JSON.parse(readFileSync(DISTRICTS, 'utf8'));
const shapes = feature(d.topo, d.topo.objects.districts).features.map((f, i) => ({ f, i, b: geoBounds(f) }));
function districtAt(lon, lat) {
  for (const s of shapes) {
    const [[w, so], [e, n]] = s.b;
    if (lon < w || lon > e || lat < so || lat > n) continue;
    if (geoContains(s.f, [lon, lat])) return s.i;
  }
  return -1;
}
/** Ports sit on the shore, often just outside our simplified coastline: look around in growing circles (up to ~15 km). */
function districtOf(lon, lat, maxKm = 15) {
  const hit = districtAt(lon, lat);
  if (hit >= 0) return hit;
  for (let km = 1; km <= maxKm; km++) {
    const r = km / 111;
    for (let a = 0; a < 360; a += 15) {
      const rad = (a * Math.PI) / 180;
      const i = districtAt(lon + (r * Math.cos(rad)) / Math.cos((lat * Math.PI) / 180), lat + r * Math.sin(rad));
      if (i >= 0) return i;
    }
  }
  return -1;
}

const r4 = (x) => Math.round(x * 1e4) / 1e4;
const ports = [];
const problems = [];

// The site is in English: OSM's name when it is written in Latin letters, else its name:en.
// A name in another script with no name:en gives no English name (the card then says just "Lighthouse").
const LATIN = /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}]*$/u;
const enName = (t) => (t.name && LATIN.test(t.name) ? t.name : t['name:en'] || '');

function add(ref, kind, authority, via) {
  const e = elements.get(ref);
  if (!e) return problems.push(`${ref}: not in the downloaded files`);
  const t = e.tags || {};
  const c = e.center || e;
  const di = districtOf(c.lon, c.lat);
  if (di < 0) problems.push(`${ref}: no district found`);
  const [dt, st] = di >= 0 ? d.labels[di] : ['', ''];
  const osmName = enName(t);
  const p = {
    id: ref.replace('/', '-'),
    // Major ports: the Ministry's official name without the word "Authority"/"Limited" for the map label.
    en: authority ? authority.replace(/ (Authority|Limited)$/, '') : osmName,
    kind,
    st,
    // District on our map (india-districts.json): official warnings are matched to ports by it.
    dt,
    lat: r4(+c.lat),
    lon: r4(+c.lon),
    osm: ref,
  };
  if (HINDI[ref]) (p.hi = HINDI[ref][0]), (p.hiSrc = PIB + HINDI[ref][1]);
  else if (t['name:hi']) p.hi = t['name:hi'];
  if (authority) p.authority = authority;
  const op = t.operator || (OPERATOR_FROM[ref] && elements.get(OPERATOR_FROM[ref])?.tags?.operator);
  if (op && !authority) p.operator = op.replace(/\.$/, '');
  if (osmName && authority && osmName !== p.en) p.osmName = osmName;
  if (t['ref:LOCODE']) p.locode = t['ref:LOCODE'];
  if (via) p.via = true;
  if (NEWS_NAMES[ref]) p.news = NEWS_NAMES[ref];
  if (CARGO.ports[ref]) p.cargoMt = CARGO.ports[ref];
  else if (CARGO_NM.ports[ref]) {
    const nm = CARGO_NM.ports[ref];
    p.cargoMt = nm.mt;
    p.cargoNm = { listedAs: nm.listedAs, table: nm.table, board: nm.board };
  }
  if (TEU.ports[ref]?.some((x) => x > 0)) p.teu = TEU.ports[ref];
  if (!p.en) problems.push(`${ref}: no name`);
  ports.push(p);
}

for (const [ref, authority, via] of MAJOR) add(ref, 'major', authority, via);
for (const ref of MINOR) add(ref, 'minor');
for (const ref of OTHER) add(ref, 'other');

// ---------- LIGHTS: lighthouses, and fishing harbours not already on the list
// Rules (fixed, so a refresh gives the same kind of list):
//   - a lighthouse is tagged man_made=lighthouse or seamark:type=light_major;
//   - it must carry sea-light tags (seamark:type / seamark:light:range) or have "light" in its
//     name (OSM has wrongly tagged points), and lie in a coastal state or UT (OSM also has a few
//     inland "lighthouses", e.g. a power house in Punjab); island lights may be up to 80 km from
//     our simplified island shapes;
//   - two lights within 300 m are one light (the named one is kept);
//   - a fishing harbour must have a real harbour name (not a road, lane, office, entrance
//     or just "Fishing Harbour") and lie more than 1.5 km from every port already listed.
const COASTAL = new Set(['GJ', 'DH', 'MH', 'GA', 'KA', 'KL', 'TN', 'PY', 'AP', 'OD', 'WB', 'AN', 'LD']);
const km = (a, b) => {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return 6371 * Math.hypot(x, y);
};
const lightsRaw = JSON.parse(readFileSync(RAW_LIGHTS, 'utf8'));
const lightsTime = lightsRaw.osm3s?.timestamp_osm_base || '';
const lights = [];
const fishing = [];
const dropped = { notLight: 0, inland: 0, unnamed: 0, dup: 0, notHarbour: 0, near: 0 };
const isLight = (t) => t.man_made === 'lighthouse' || t['seamark:type'] === 'light_major';
const sorted = [...lightsRaw.elements].sort((a, b) => Number(!!b.tags?.name) - Number(!!a.tags?.name));
for (const e of sorted) {
  const t = e.tags || {};
  const c = e.center || e;
  const pos = { lat: +c.lat, lon: +c.lon };
  const ref = `${e.type}/${e.id}`;
  if (isLight(t)) {
    const seamark = !!(t['seamark:type'] || t['seamark:light:range']);
    if (!t.name && !seamark) { dropped.unnamed++; continue; }
    // Named but without sea-light tags: the name must say it is a light (OSM has wrongly tagged points).
    if (!seamark && !/light|दीप/i.test(t.name)) { dropped.notLight++; continue; }
    // Island lights (Lakshadweep, Andaman and Nicobar) can be far from our simplified island shapes.
    let di = districtOf(pos.lon, pos.lat, 80);
    // Tiny islands slip between the search points. A point still unmatched is far out at sea, so it is
    // on an island: west of 74.5°E that is Lakshadweep, east of 91°E the Andaman and Nicobar Islands
    // (nearest of their districts). Anything else unmatched is dropped.
    if (di < 0) {
      const st = pos.lon < 74.5 ? 'LD' : pos.lon > 91 ? 'AN' : '';
      let best = Infinity;
      d.labels.forEach(([, s, lon, lat], i) => {
        const k = km(pos, { lon, lat });
        if (s === st && k < best) (best = k), (di = i);
      });
    }
    const [dt, st] = di >= 0 ? d.labels[di] : ['', ''];
    if (!COASTAL.has(st)) { dropped.inland++; continue; }
    if (lights.some((l) => km(l, pos) < 0.3)) { dropped.dup++; continue; }
    const l = { id: ref.replace('/', '-'), en: enName(t), kind: 'light', st, dt, lat: r4(pos.lat), lon: r4(pos.lon), osm: ref };
    if (t['name:hi']) l.hi = t['name:hi'];
    if (t.operator) l.operator = t.operator.replace(/\.$/, '');
    if (t['seamark:light:range']) l.rangeNm = +t['seamark:light:range'] || undefined;
    if (t.height) l.heightM = +String(t.height).replace(/[^\d.]/g, '') || undefined;
    if (t.start_date) l.since = t.start_date;
    lights.push(l);
  } else {
    const name = enName(t);
    if (!/fish(ing|eries)? (harbou?r|port|landing cent(re|er))/i.test(name) || /\b(road|lane|office|entrance|access|administrative)\b/i.test(name) || /^(old )?fish(ing)? (harbou?r|port|landing cent(re|er))$/i.test(name)) { dropped.notHarbour++; continue; }
    const same = (a) => a.toLowerCase().replace(/harbor/, 'harbour');
    if ([...ports, ...fishing].some((p) => km(p, pos) < 1.5 || same(p.en) === same(name))) { dropped.near++; continue; }
    const di = districtOf(pos.lon, pos.lat);
    if (di < 0) { dropped.inland++; continue; }
    const [dt, st] = d.labels[di];
    const p = { id: ref.replace('/', '-'), en: name.replace(/Harbor\b/, 'Harbour'), kind: 'other', st, dt, lat: r4(pos.lat), lon: r4(pos.lon), osm: ref };
    if (t['name:hi']) p.hi = t['name:hi'];
    fishing.push(p);
  }
}
ports.push(...fishing);
// Unnamed lights get no label; the card says "Lighthouse".
console.log(`lights: ${lights.length} kept (${lights.filter((l) => l.en).length} named); fishing harbours added: ${fishing.length}; dropped ${JSON.stringify(dropped)}`);

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}

const out = {
  _note:
    'Seaports for the map\'s Ports layer. Made by web/scripts/prepare-ports.mjs; do not edit by hand. ' +
    'kind: major = one of the 12 operational Major Port Authorities (Ministry of Ports, Shipping and Waterways); ' +
    'minor = other seaport; other = harbour, dock or fishing harbour. via = the position is a named terminal inside the port.',
  licence: {
    name: 'Open Database License (ODbL) 1.0',
    url: 'https://opendatacommons.org/licenses/odbl/1-0/',
    note: 'Contains information from OpenStreetMap (© OpenStreetMap contributors), made available under the ODbL. This file is published under the same licence.',
  },
  sources: [
    { id: 'osm', name: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', credit: '© OpenStreetMap contributors', dataAsOf: osmTime, lightsAsOf: lightsTime },
    { id: 'mopsw', name: 'Ministry of Ports, Shipping and Waterways', url: MINISTRY_URL, credit: 'Major port names: Ministry of Ports, Shipping and Waterways, Government of India', pageUpdated: '2026-07-10' },
    { id: 'bps', name: CARGO.source.name, url: CARGO.source.url, credit: `Cargo: ${CARGO.source.publisher}, ${CARGO.source.name}`, years: CARGO.years },
    { id: 'teu', name: TEU.source.name, url: TEU.source.url, credit: `Containers: ${TEU.source.publisher}, ${TEU.source.name}`, years: TEU.years },
    { id: 'pib', name: 'Press Information Bureau (PIB)', url: PIB + '2287144', credit: 'Hindi port names: Press Information Bureau, Government of India' },
  ],
  ports,
  lights,
};
writeFileSync(OUT, JSON.stringify(out, null, 0).replace(/\{"id"/g, '\n{"id"') + '\n');
const count = (k) => ports.filter((p) => p.kind === k).length;
console.log(`ports.json: ${ports.length} ports (major ${count('major')}, minor ${count('minor')}, other ${count('other')}), ${ports.filter((p) => p.hi).length} with Hindi names`);
