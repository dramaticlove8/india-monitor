// News job: real stories from free, credited sources → web/public/data/stories.json
//
//   node pipeline/news.mjs                      fetch the feeds live and write the file
//   node pipeline/news.mjs --offline <dir> [--out <file>] [--now <ISO time>]
//                                               test on feed files already on disk
//                                               (<dir> holds bbc-india.xml, bbc-hindi.xml, rbi-press.xml, pari.json)
//
// Sources (terms checked on each source's own pages, 27 Dec 2026):
//   - BBC News, India page (English) and BBC News Hindi. BBC lets a non-business website
//     show its RSS feed if it is not changed and BBC News is credited with a link nearby
//     (bbc.co.uk/usingthebbc/terms/can-i-use-bbc-content/). So BBC headlines and summaries
//     are copied exactly; nothing is rewritten, translated or summarised by us.
//   - Reserve Bank of India press releases and speeches (official). RBI allows its material to be
//     "reproduced accurately and without modification" with RBI credited
//     (rbi.org.in/Scripts/Disclaimer.aspx). We show the title and the first sentences
//     of the release, word for word.
//   - PARI, People's Archive of Rural India (checked 29 Dec 2026). PARI's own stories are
//     under Creative Commons BY-NC-ND 4.0 (ruralindiaonline.org/copyrights): a non-business
//     site may share them unchanged, crediting the writers and PARI and naming the licence
//     with a link. Its robots.txt allows all reading. PARI has no RSS feed, so we read the
//     same public list its own pages load (/api-proxy/api/articles), one request per run.
//     Each story comes with its village/district/state, and often PARI's own Hindi version.
//   - Fact checkers Factly (CC BY 4.0), Alt News and Alt News Hindi (CC BY 3.0), BOOM and
//     BOOM Hindi (CC BY-ND; no edits, writer and BOOM credited with a link), checked 29 Dec 2026
//     on each one's own site. Shown under the topic "factcheck", with writer and licence.
// Most other Indian outlets allow personal use only, or block automated reading, so they
// are not used. See docs/news-sources.md for the full list and what each one says.
//
// What it does, step by step:
//   1. Reads each feed (one request each, with a User-Agent that names this project).
//   2. Keeps India stories only (BBC's India page also carries Bangladesh, Pakistan…;
//      BBC Hindi carries world news too) and drops routine RBI notices (auctions, weekly
//      statistics, penalties…).
//   3. Finds the state from place names in the headline and summary (state names, big
//      cities, district names). One state → that state; none or several → "national".
//      When a city or district is named, the map dot goes there instead of the state centre.
//      PARI gives the state and district itself.
//   4. Picks a topic from simple word lists.
//   5. Keeps the last 7 days (PARI, which posts a few stories a week: 14), newest first,
//      at most 40 stories, and writes stories.json.
//      If a feed fails, that source's stories from the last run are kept.
// Uses only Node 20+ built-ins: no packages.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const ROOT = new URL('../', import.meta.url);
const USER_AGENT = 'IndiaMonitor-news/0.1 (+https://github.com/dramaticlove8/india-monitor)';
const KEEP_DAYS = 7;
const MAX_STORIES = 60;

const SOURCES = [
  {
    id: 'bbc-india',
    file: 'bbc-india.xml',
    url: 'https://feeds.bbci.co.uk/news/world/asia/india/rss.xml',
    lang: 'en',
    kind: 'outlet',
    name: 'BBC News',
    home: 'https://www.bbc.co.uk/news',
    terms: 'https://www.bbc.co.uk/usingthebbc/terms/can-i-use-bbc-content/',
  },
  {
    id: 'bbc-hindi',
    file: 'bbc-hindi.xml',
    url: 'https://feeds.bbci.co.uk/hindi/rss.xml',
    lang: 'hi',
    kind: 'outlet',
    name: 'BBC News हिंदी',
    home: 'https://www.bbc.com/hindi',
    terms: 'https://www.bbc.co.uk/usingthebbc/terms/can-i-use-bbc-content/',
  },
  {
    id: 'rbi',
    file: 'rbi-press.xml',
    url: 'https://rbi.org.in/pressreleases_rss.xml',
    lang: 'en',
    kind: 'official',
    name: 'Reserve Bank of India',
    home: 'https://www.rbi.org.in/',
    terms: 'https://www.rbi.org.in/Scripts/Disclaimer.aspx',
    rbi: true,
  },
  {
    // Speeches by the Governor and Deputy Governors, and the press conference after each
    // policy decision: about two a week, so kept for 14 days. Same RBI terms as above.
    id: 'rbi-speeches',
    file: 'rbi-speeches.xml',
    url: 'https://rbi.org.in/speeches_rss.xml',
    lang: 'en',
    kind: 'official',
    keepDays: 14,
    name: 'Reserve Bank of India',
    home: 'https://www.rbi.org.in/',
    terms: 'https://www.rbi.org.in/Scripts/Disclaimer.aspx',
    rbi: true,
  },
  {
    id: 'pari',
    type: 'pari', // JSON, not RSS; gives the English story and PARI's Hindi version (lang per story)
    file: 'pari.json',
    url:
      'https://ruralindiaonline.org/api-proxy/api/articles?populate[Authors][populate][author_name][fields][0]=Name' +
      '&populate[location][fields][0]=name&populate[location][fields][1]=district&populate[location][fields][2]=state' +
      '&populate[localizations][fields][0]=locale&populate[localizations][fields][1]=Title&populate[localizations][fields][2]=Strap' +
      '&populate[localizations][fields][3]=slug&populate[categories][fields][0]=Title' +
      '&pagination[page]=1&pagination[pageSize]=20&sort[0]=Original_published_date%3Adesc&locale=en',
    lang: 'en',
    kind: 'outlet',
    keepDays: 14,
    name: 'PARI',
    home: 'https://ruralindiaonline.org/',
    terms: 'https://ruralindiaonline.org/copyrights',
    licence: { name: 'CC BY-NC-ND 4.0', url: 'https://creativecommons.org/licenses/by-nc-nd/4.0/' },
  },
  // Fact checkers (checked 29 Dec 2026). Each one's own site puts its stories under a Creative
  // Commons licence, so no permission is needed: headline and summary as in the feed, the
  // writer, the outlet with a link, and the licence with a link. Topic: "factcheck".
  {
    id: 'factly',
    file: 'factly.xml',
    url: 'https://factly.in/feed/',
    lang: 'en',
    kind: 'outlet',
    factCheck: true,
    name: 'Factly',
    home: 'https://factly.in/',
    terms: 'https://factly.in/', // site footer: "Except for videos, content on this site is licensed under CC BY 4.0"
    licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
  },
  {
    id: 'altnews',
    file: 'altnews.xml',
    url: 'https://www.altnews.in/feed/',
    lang: 'en',
    kind: 'outlet',
    factCheck: true,
    name: 'Alt News',
    home: 'https://www.altnews.in/',
    terms: 'https://www.altnews.in/terms-and-conditions/', // footer: "Content licensed under CC BY 3.0"
    licence: { name: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' },
  },
  {
    id: 'altnews-hi',
    file: 'altnews-hi.xml',
    url: 'https://hindi.altnews.in/feed/',
    lang: 'hi',
    kind: 'outlet',
    factCheck: true,
    name: 'Alt News हिंदी',
    home: 'https://hindi.altnews.in/',
    terms: 'https://www.altnews.in/terms-and-conditions/',
    licence: { name: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' },
  },
  {
    id: 'boom',
    file: 'boom.xml',
    url: 'https://www.boomlive.in/feed',
    lang: 'en',
    kind: 'outlet',
    factCheck: true,
    name: 'BOOM',
    home: 'https://www.boomlive.in/',
    terms: 'https://www.boomlive.in/republishing-guidelines',
    licence: { name: 'CC BY-ND', url: 'https://www.boomlive.in/republishing-guidelines' },
  },
  {
    id: 'boom-hi',
    file: 'boom-hi.xml',
    url: 'https://hindi.boomlive.in/feed',
    lang: 'hi',
    kind: 'outlet',
    factCheck: true,
    name: 'BOOM हिंदी',
    home: 'https://hindi.boomlive.in/',
    terms: 'https://www.boomlive.in/republishing-guidelines',
    licence: { name: 'CC BY-ND', url: 'https://www.boomlive.in/republishing-guidelines' },
  },
];

// ---------- command line

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const offlineDir = opt('--offline');
const toUrl = (p) => new URL(`file:///${p.replace(/\\/g, '/').replace(/^\/+/, '')}`);
const outFile = opt('--out') ? toUrl(opt('--out')) : new URL('web/public/data/stories.json', ROOT);
const now = opt('--now') ? new Date(opt('--now')) : new Date();

// ---------- RSS reading

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…' };
function decode(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}
/** Text of an XML tag: CDATA unwrapped, HTML tags removed, entities decoded, spaces tidied. */
function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  if (!m) return '';
  let s = m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  s = decode(s); // feeds often escape their HTML once
  s = s.replace(/<(br|p|div|li|tr|td|th)\b[^>]*>/gi, ' ').replace(/<[^>]+>/g, '');
  return decode(s).replace(/\s+/g, ' ').trim();
}
function readItems(xml) {
  return xml
    .split(/<item[\s>]/)
    .slice(1)
    .map((raw) => ({
      title: tag(raw, 'title'),
      description: tag(raw, 'description'),
      link: tag(raw, 'link').replace(/\?at_medium=RSS.*$/, ''),
      pubDate: tag(raw, 'pubDate'),
      byline: tag(raw, 'dc:creator'),
    }))
    .filter((i) => i.title && i.link);
}
/** RBI dates have no time zone: they are India time. */
function parseDate(s, sourceId) {
  if (!s) return null;
  const hasZone = /GMT|UTC|[+-]\d{4}\s*$|Z$/.test(s);
  const d = new Date(hasZone || !sourceId.startsWith('rbi') ? s : `${s} +0530`); // RBI's times are IST without a zone
  return Number.isNaN(d.getTime()) ? null : d;
}

// ---------- India filter and state matching

/** Read state names (English + Hindi) from the site's own list, so both stay the same. */
function loadStates() {
  const src = readFileSync(new URL('web/src/data/states.ts', ROOT), 'utf8');
  return [...src.matchAll(/code: '([A-Z]{2})', name: \{ en: '([^']+)', hi: '([^']+)' \}/g)].map((m) => ({ code: m[1], en: m[2], hi: m[3] }));
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Place name → state code. Built from state names, big cities (places.json) and district names. */
function buildPlaces(states) {
  const places = JSON.parse(readFileSync(new URL('web/public/data/places.json', ROOT), 'utf8'));
  const districts = JSON.parse(readFileSync(new URL('web/public/data/india-districts.json', ROOT), 'utf8')).labels; // [name, state, lon, lat]
  const byName = new Map(); // lower-case name → Set of state codes
  const where = new Map(); // lower-case name → { lat, lon, en, hi } for cities and districts (the map dot goes there)
  // Place names that are also everyday words ("Surat" = face, "Sagar" = sea, "Kota" = quota…).
  const COMMON_WORDS = new Set(['सूरत', 'सागर', 'कोटा', 'मंडी', 'बस्ती', 'धार', 'गया', 'मऊ', 'देश', 'बीड']);
  const add = (name, code, spot) => {
    if (!name || name.length < 4 || COMMON_WORDS.has(name.toLowerCase())) return;
    const k = name.toLowerCase();
    if (!byName.has(k)) byName.set(k, new Set());
    byName.get(k).add(code);
    if (spot && !where.has(k)) where.set(k, { ...spot, code });
  };
  for (const s of states) {
    add(s.en, s.code);
    add(s.hi, s.code);
  }
  // Cities: state = state of the nearest district centre (checked by hand for all capitals and big cities).
  const nearestState = (lat, lon) => {
    let best = null;
    let bd = Infinity;
    for (const [, st, x, y] of districts) {
      const d = (x - lon) ** 2 + (y - lat) ** 2;
      if (d < bd) [bd, best] = [d, st];
    }
    return best;
  };
  for (const [en, hi, lat, lon] of places.cities) {
    const st = nearestState(lat, lon);
    add(en, st, { lat, lon, en, hi });
    add(hi, st, { lat, lon, en, hi });
  }
  // District names: English only, and only names that are not also common words.
  const SKIP = new Set(['mumbai suburban', 'north', 'south', 'east', 'west', 'central', 'city', 'rural', 'urban', 'nicobar']);
  // District names have no Hindi spelling in the file, so the map label stays in English.
  for (const [name, st, lon, lat] of districts) if (!SKIP.has(name.toLowerCase())) add(name, st, { lat, lon, en: name, hi: name });
  // Common other names.
  const ALIASES = { Bombay: 'MH', Bangalore: 'KA', Calcutta: 'WB', Madras: 'TN', Gurugram: 'HR', Gurgaon: 'HR', Noida: 'UP', 'Greater Noida': 'UP', Ghaziabad: 'UP', Kashmir: 'JK', Manipur: 'MN', Ladakh: 'LA', 'J&K': 'JK', 'बेंगलुरु': 'KA', 'बेंगलुरू': 'KA', 'कश्मीर': 'JK', 'नोएडा': 'UP', 'गुरुग्राम': 'HR', 'यूपी': 'UP', 'एमपी': 'MP', 'बिहार': 'BR' };
  for (const [n, c] of Object.entries(ALIASES)) add(n, c);
  // Names in more than one state (Aurangabad, Bilaspur, Hamirpur…) are only used when the state is named too.
  const list = [...byName.entries()].map(([name, set]) => ({
    name,
    codes: [...set],
    where: set.size === 1 ? where.get(name) : undefined,
    re: new RegExp(`(^|[^\\p{L}\\p{M}])${escapeRe(name)}(?=$|[^\\p{L}\\p{M}])`, 'iu'),
  }));
  return list.sort((a, b) => b.name.length - a.name.length);
}

/** Words that mark a story as about India. */
const INDIA = /\b(india|indian|indians|delhi|modi|lok sabha|rajya sabha|supreme court of india|rupee|rbi)\b|भारत|भारतीय|हिंदुस्तान|दिल्ली|मोदी|लोकसभा|राज्यसभा|सुप्रीम कोर्ट|रुपय/i;
/** Neighbours and other countries that BBC's India and Hindi feeds also cover. */
const ABROAD = /\b(bangladesh|pakistan|nepal|sri lanka|bhutan|myanmar|afghanistan|maldives|china|usa|america|trump|russia|ukraine|israel|gaza|iran|britain)\b|बांग्लादेश|पाकिस्तान|नेपाल|श्रीलंका|भूटान|म्यांमार|अफ़ग़ानिस्तान|अफगानिस्तान|मालदीव|चीन|अमेरिका|ट्रंप|रूस|यूक्रेन|इसराइल|इज़राइल|ग़ज़ा|गाजा|ईरान|ब्रिटेन/i;

function findStates(text, places) {
  const hits = new Set();
  findStates.matched = [];
  findStates.where = null; // the longest city or district name found, if any
  let rest = text;
  for (const p of places) {
    if (!p.re.test(rest)) continue;
    rest = rest.replace(p.re, '$1 '); // "New Delhi" should not also count as "Delhi" elsewhere
    findStates.matched.push(`${p.name}→${p.codes.join('/')}`);
    // A name found in more than one state (Aurangabad, Bilaspur, Hamirpur…) is not used.
    if (p.codes.length === 1) hits.add(p.codes[0]);
    if (p.where && !findStates.where) findStates.where = p.where;
  }
  return [...hits];
}

// ---------- topics (Topic type in web/src/data/types.ts)

// English words are matched whole (\b…\b) so "strains" is not "rain" and "party" is not "art";
// Hindi has no \b in JS regexes, so Hindi stems follow outside the group.
const TOPICS = [
  ['weather', /\b(weather|rain(s|fall)?|monsoon|cyclones?|floods?|flooding|fog|cold wave|heat ?waves?|snow(fall)?|storm)\b|मौसम|बारिश|मानसून|चक्रवात|बाढ़|कोहरा|ठंड|शीतलहर|बर्फ़|बर्फ/i],
  // Farming before economy, so a story about farmers' debt is farming.
  ['agriculture', /\b(farmers?|farms?|farming|crops?|agricultur\w*|agrarian)\b|किसान|खेती|फ़सल|फसल|कृषि/i],
  // Business before economy: company and industry news (plants, investment, results, closures, big orders).
  ['business', /\b(compan(y|ies)|firms?|factor(y|ies)|plants?|manufactur\w*|invest(s|ed|ment|ments|or|ors)?|startups?|ipo|profits?|quarterly results|earnings|revenue|merger|acquisition|layoffs?|job cuts|shuts? down|closure|industr(y|ies|ial)|conglomerate|billionaire|pharmaceutical|adani|tata|reliance|infosys|wipro|mahindra|maruti|vedanta|airtel)\b|कंपनी|कंपनियों|कंपनियां|फ़ैक्ट्री|फैक्ट्री|कारखान|संयंत्र|प्लांट|निवेश|स्टार्टअप|मुनाफ़|मुनाफा|कारोबार|उद्योग|छंटनी|अदानी|अडानी|टाटा|रिलायंस|इंफ़ोसिस|इंफोसिस/i],
  ['economy', /\b(rbi|reserve bank|banks?|banking|economy|economic|inflation|gdp|budget|tax(es)?|rupee|markets?|trade|exports?|imports?|repo|loans?|debt)\b|अर्थव्यवस्था|आर्थिक|महंगाई|बजट|टैक्स|रुपय|बाज़ार|बैंक|व्यापार|निर्यात|कर्ज़/i],
  ['education', /\b(schools?|colleges?|universit(y|ies)|exams?|students?|education|teachers?|neet|jee|clat|cbse)\b|स्कूल|कॉलेज|यूनिवर्सिटी|विश्वविद्यालय|परीक्षा|छात्र|शिक्षा|शिक्षक|भर्ती/i],
  ['transport', /\b(trains?|railways?|flights?|airports?|airlines?|roads?|highways?|metro|bus(es)?|traffic)\b|ट्रेन|रेल|उड़ान|हवाई|सड़क|हाईवे|मेट्रो/i],
  ['technology', /\b(tech|technology|internet|phones?|apps?|cyber|ai|artificial intelligence|space|isro|satellites?)\b|तकनीक|इंटरनेट|फ़ोन|साइबर|अंतरिक्ष|इसरो|उपग्रह/i],
  ['sports', /\b(cricket(ers?)?|football|hockey|olympics?|matches|match|tournament|ipl|kohli|chess)\b|क्रिकेट|फ़ुटबॉल|हॉकी|ओलंपिक|मैच|टूर्नामेंट|कोहली|कपिल देव|शमी/i],
  ['health', /\b(health|hospitals?|doctors?|disease|virus|medicines?|patients?|paediatrician)\b|स्वास्थ्य|अस्पताल|डॉक्टर|बीमारी|वायरस|दवा|मरीज़/i],
  ['environment', /\b(pollution|air quality|climate|forests?|wildlife|tigers?|biodiversity|rivers?)\b|प्रदूषण|जलवायु|जंगल|वन्यजीव|बाघ/i],
  ['energy', /\b(power (cut|plant|supply|station|grid)s?|electricity|energy|coal|solar|hydropower|petrol|diesel|fuels?)\b|बिजली|ऊर्जा|कोयला|सौर|पेट्रोल|डीज़ल/i],
  // Politics includes India's ties with neighbours and the border.
  ['politics', /\b(elections?|minister|government|parliament|party|bjp|congress|votes?|courts?|police|border|bangladesh|pakistan|china|diplomatic|foreign policy|hasina|alliance)\b|चुनाव|मंत्री|सरकार|संसद|पार्टी|भाजपा|कांग्रेस|वोट|अदालत|कोर्ट|पुलिस|सीमा|बांग्लादेश|पाकिस्तान|चीन|गठबंधन|हसीना/i],
  ['culture', /\b(films?|movies?|music|songs?|sing(s|ing)?|festivals?|temples?|art|artists?|books?|culture|memes?|photography|language|tribe|adivasi)\b|फ़िल्म|फिल्म|संगीत|गीत|त्योहार|मंदिर|कला|किताब|संस्कृति|फ़ोटोग्राफ़ी|भाषा|आदिवासी/i],
];
/** Factly also writes data stories ("Gold loans increased…"): only real checks of a claim are "factcheck". */
const CHECK = /\b(fact.?check|false(ly)?|fake|misleading|morphed|edited|doctored|ai[- ]generated|not (show|shows|related|true)|does not|did not|has not|isn'?t|unrelated|old (video|photo|image|clip)|viral|claim(s|ed)?)\b/i;
const topicOf = (text, source) =>
  source.rbi ? 'economy'
  : source.factCheck && (source.id !== 'factly' || CHECK.test(text)) ? 'factcheck'
  : TOPICS.find(([, re]) => re.test(text))?.[0] ?? 'general';
/** At most this many fact checks in the file (newest first), so they do not crowd out the news. */
const MAX_FACT_CHECKS = 12;
/** WordPress adds "The post … appeared first on Factly." to each summary: that is the feed's footer, not the story. */
const WP_FOOTER = /\s*The post .{1,400}? appeared first on [^.]{1,60}\.\s*$/;

// ---------- RBI: keep notable releases, show the first sentences word for word

const RBI_ROUTINE = /auction|statistical supplement|money market operations|treasury bill|cut-off|underwriting|reserve money|sale of|conversion|buyback|switch|ways and means|issuance calendar|lending rate|liquidity adjustment|variable rate|repo auction|reverse repo auction|result of|penalty|imposes|cancels|cancellation|certificate of registration|directions under section|35a|amalgamation|voluntary|extends.*directions|withdraws|lapse|reconstitut|appoint|digital lending apps|forex|reference rate|overnight|call money|weekly|monthly data|data on|sectoral deployment/i;
function firstSentences(text, max = 240) {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '));
  return end > 60 ? `${cut.slice(0, end + 1)} …` : `${cut.slice(0, cut.lastIndexOf(' '))} …`;
}

// ---------- fetching

async function getFeed(source) {
  if (offlineDir) {
    const f = new URL(source.file, toUrl(offlineDir.endsWith('/') || offlineDir.endsWith('\\') ? offlineDir : `${offlineDir}/`));
    return readFileSync(f, 'utf8');
  }
  const accept = source.type === 'pari' ? 'application/json' : 'application/rss+xml, application/xml, text/xml';
  const res = await fetch(source.url, { headers: { 'User-Agent': USER_AGENT, Accept: accept }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

// ---------- PARI (JSON list of articles, Strapi format)

const norm = (s) => String(s ?? '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z]/g, '');
/** PARI's state name → our code ("Jharkand", "National Capital Territory of Delhi"… included). */
function pariStateCode(name, states) {
  const ALIAS = { jharkand: 'JH', nationalcapitalterritoryofdelhi: 'DL', nctofdelhi: 'DL', newdelhi: 'DL', orissa: 'OD', pondicherry: 'PY', jammukashmir: 'JK', andamanandnicobar: 'AN', dadraandnagarhaveli: 'DH', damananddiu: 'DH' };
  const n = norm(name);
  return states.find((s) => norm(s.en) === n)?.code ?? ALIAS[n] ?? null;
}
/** District (or village name, if it is a known city) → spot for the map dot, inside that state only. */
function pariSpot(loc, code, places) {
  for (const name of [loc?.district, loc?.name]) {
    const p = name && places.find((x) => x.where && x.codes.length === 1 && x.codes[0] === code && norm(x.name) === norm(name));
    if (p) return p.where;
  }
  return null;
}
/** Year-end round-ups ("In 2026: …") are tagged with PARI's Mumbai office, not where the stories are. */
const ROUNDUP = /^(in \d{4}\b|साल \d{4})/i;

function pariItems(json, states, places) {
  const out = [];
  for (const row of json?.data ?? []) {
    const a = row.attributes ?? row;
    if (!a?.Title || !a.slug) continue;
    const loc = a.location?.data?.attributes ?? null;
    // PARI files pieces written at its Mumbai office (round-ups, notes) under Mumbai: no pin for those.
    const roundup = ROUNDUP.test(a.Title) || (norm(loc?.name) === 'mumbai' && norm(loc?.district) === 'mumbai');
    const code = roundup ? null : pariStateCode(loc?.state, states);
    const spot = code ? pariSpot(loc, code, places) : null;
    // Each person once, in PARI's order (the same name can be listed for several roles).
    const names = [...new Set((a.Authors ?? []).map((x) => x.author_name?.data?.attributes?.Name?.trim()).filter(Boolean))];
    const istDay = a.publishedAt ? new Date(new Date(a.publishedAt).getTime() + 5.5 * 36e5).toISOString().slice(0, 10) : '';
    const date = a.publishedAt && istDay === a.Original_published_date ? a.publishedAt : `${a.Original_published_date}T00:00:00+05:30`;
    const cats = (a.categories?.data ?? []).map((c) => c.attributes?.Title ?? '').join(' ');
    const base = { pubDate: date, state: code, spot, byline: names.join(', '), twin: `pari-${row.id}`, cats };
    out.push({ ...base, lang: 'en', title: a.Title.trim(), description: (a.Strap ?? '').trim(), link: `https://ruralindiaonline.org/article/${a.slug}` });
    const hi = (a.localizations?.data ?? []).map((l) => l.attributes ?? l).find((l) => l.locale === 'hi');
    if (hi?.Title && hi.slug) out.push({ ...base, lang: 'hi', title: hi.Title.trim(), description: (hi.Strap ?? '').trim(), link: `https://ruralindiaonline.org/article/${hi.slug}` });
  }
  return out;
}

// ---------- main

const states = loadStates();
const places = buildPlaces(states);
const cutoffFor = (source) => now.getTime() - (source.keepDays ?? KEEP_DAYS) * 864e5;
const old = existsSync(outFile) ? JSON.parse(readFileSync(outFile, 'utf8')) : null;
const oldReal = old && !old.sample ? old.stories ?? [] : [];

const stories = [];
const report = [];
for (const source of SOURCES) {
  const cutoff = cutoffFor(source);
  let items;
  try {
    const body = await getFeed(source);
    items = source.type === 'pari' ? pariItems(JSON.parse(body), states, places) : readItems(body);
  } catch (e) {
    const kept = oldReal.filter((s) => s.sourceId === source.id && new Date(s.updatedAt).getTime() >= cutoff);
    stories.push(...kept);
    report.push(`${source.id}: FAILED (${e.message}); kept ${kept.length} from last run`);
    continue;
  }
  let kept = 0;
  const dropped = { old: 0, abroad: 0, routine: 0 };
  for (const it of items) {
    const date = parseDate(it.pubDate, source.id);
    if (!date || date.getTime() < cutoff || date.getTime() > now.getTime() + 36e5) {
      dropped.old++;
      continue;
    }
    if (source.id === 'rbi' && RBI_ROUTINE.test(it.title)) {
      dropped.routine++;
      continue;
    }
    // Factly's feed also carries its Telugu fact checks; the site is English and Hindi.
    if (source.id === 'factly' && /[\u0C00-\u0C7F]/.test(it.title)) {
      dropped.abroad++;
      continue;
    }
    // RBI podcasts are audio, not a speech or release.
    if (source.id === 'rbi-speeches' && /\bpodcast\b/i.test(it.title)) {
      dropped.routine++;
      continue;
    }
    const summary = source.rbi ? firstSentences(it.description) : it.description.replace(WP_FOOTER, '');
    const text = `${it.title} ${summary}`;
    const pari = source.type === 'pari'; // PARI is about rural India only, and names the state itself
    // Fact checks: no state and no map dot. The places in them are often the false claim's
    // ("video from Tamil Nadu falsely shared as Bangladesh"), so a pin could mislead.
    const st = source.rbi || source.factCheck ? [] : pari ? (it.state ? [it.state] : []) : findStates(text, places);
    let spot = pari ? it.spot : source.rbi || source.factCheck ? null : findStates.where;
    // "Jammu" inside "Jammu and Kashmir" / "जम्मू-कश्मीर", or "Delhi": that names the state, not a place in it.
    const stateOf = spot && states.find((x) => x.code === spot.code);
    if (stateOf && [stateOf.en, stateOf.hi].some((n) => n.toLowerCase().includes(spot.en.toLowerCase()) || n.includes(spot.hi))) spot = null;
    // Indian fact checkers check claims spread in India, even when the claim is about Bangladesh: no India filter.
    if (!pari && !source.factCheck && !source.rbi && !INDIA.test(text) && st.length === 0) {
      dropped.abroad++;
      continue;
    }
    if (!pari && !source.factCheck && !source.rbi && ABROAD.test(it.title) && !INDIA.test(it.title) && st.length === 0) {
      dropped.abroad++;
      continue;
    }
    const lang = it.lang ?? source.lang;
    const one = (s) => ({ en: s, hi: s }); // one language only: the same text in both slots, `lang` says which
    stories.push({
      id: `${source.id}-${createHash('sha1').update(it.link).digest('hex').slice(0, 10)}`,
      rank: 0,
      state: st.length === 1 ? st[0] : 'national',
      topic: topicOf(pari ? `${text} ${it.cats}` : text, source),
      headline: one(it.title),
      summary: one(summary),
      lang,
      source: { name: source.name, url: it.link },
      // Map dot at the city or district, if the story names one in its (single) state.
      ...(st.length === 1 && spot && spot.code === st[0] ? { place: { name: { en: spot.en, hi: spot.hi }, lat: spot.lat, lon: spot.lon } } : {}),
      ...(it.twin ? { twin: it.twin } : {}),
      ...(it.byline ? { byline: it.byline } : {}),
      ...(source.licence ? { licence: source.licence } : {}),
      sourceId: source.id,
      sourceKind: source.kind,
      ...(args.includes("--debug") && !source.rbi && !pari ? { _matched: findStates.matched } : {}),
      outlets: 1,
      confirmed: true,
      updatedAt: date.toISOString(),
    });
    kept++;
  }
  report.push(`${source.id}: ${items.length} in feed, kept ${kept} (dropped: ${dropped.old} older than ${source.keepDays ?? KEEP_DAYS} days, ${dropped.abroad} not India, ${dropped.routine} routine)`);
}

// Both versions of one PARI story get the English version's topic, so they always match.
const enTopic = new Map(stories.filter((s) => s.twin && s.lang === 'en').map((s) => [s.twin, s.topic]));
for (const s of stories) if (s.twin && enTopic.has(s.twin)) s.topic = enTopic.get(s.twin);

stories.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
const seen = new Set();
let checks = 0;
const final = stories
  .filter((s) => !seen.has(s.source.url) && seen.add(s.source.url))
  .filter((s) => s.topic !== 'factcheck' || ++checks <= MAX_FACT_CHECKS)
  .slice(0, MAX_STORIES);
final.forEach((s, i) => (s.rank = i + 1));

const out = {
  sample: false,
  generatedAt: now.toISOString(),
  sources: SOURCES.map(({ id, name, home, terms, kind, lang, licence }) => ({ id, name, url: home, terms, kind, lang, ...(licence ? { licence } : {}) })),
  stories: final,
};
writeFileSync(outFile, `${JSON.stringify(out, null, 1)}\n`);
console.log(report.join('\n'));
console.log(`Wrote ${final.length} stories (${final.filter((s) => s.state !== 'national').length} with a state) → ${outFile.pathname}`);
