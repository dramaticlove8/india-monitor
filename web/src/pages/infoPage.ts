import type { Bilingual, Lang } from '../data/types';
import { esc, safeUrl } from '../lib/html';
import { pick, t } from '../lib/i18n';

// Footer pages: sources, corrections, privacy, contact.
// Keep these true to what the site really does. Update them whenever a source,
// a stored setting or a contact changes. Simple words, both languages.

interface SourceItem {
  name: string;
  url: string;
  what: Bilingual;
  /** Terms or licence page, shown as a second link. */
  terms?: string;
}

interface Section {
  heading?: Bilingual;
  /** Short line under a folded heading when it has no source names. */
  hint?: Bilingual;
  paragraphs?: Bilingual[];
  items?: SourceItem[];
}

interface Info {
  title: Bilingual;
  sections: Section[];
}

const REPO = 'https://github.com/dramaticlove8/india-monitor';

const PAGES: Record<string, Info> = {
  sources: {
    title: { en: 'Our sources', hi: 'हमारे स्रोत' },
    sections: [
      {
        paragraphs: [
          {
            en: 'Everything on India Monitor comes from the sources below. Every story, forecast and warning shows where it came from, with a link to the original. We only use a source after reading its terms on its own website.',
            hi: 'इंडिया मॉनिटर पर सब कुछ नीचे दिए स्रोतों से आता है। हर ख़बर, मौसम और चेतावनी के साथ उसका स्रोत और मूल लिंक दिखता है। किसी स्रोत को हम उसकी वेबसाइट पर उसकी शर्तें पढ़ने के बाद ही इस्तेमाल करते हैं।',
          },
        ],
      },
      {
        heading: { en: 'News', hi: 'ख़बरें' },
        items: [
          {
            name: 'BBC News',
            url: 'https://www.bbc.co.uk/news',
            terms: 'https://www.bbc.co.uk/usingthebbc/terms/can-i-use-bbc-content/',
            what: { en: 'India news in English. Headline and summary exactly as in the BBC feed, with credit and a link.', hi: 'अंग्रेज़ी में भारत की ख़बरें। शीर्षक और सार ठीक वैसे ही जैसे BBC की फ़ीड में, श्रेय और लिंक के साथ।' },
          },
          {
            name: 'Reserve Bank of India',
            url: 'https://www.rbi.org.in/',
            terms: 'https://www.rbi.org.in/Scripts/Disclaimer.aspx',
            what: { en: 'Official press releases. Title and opening lines word for word, credited to RBI.', hi: 'आधिकारिक प्रेस विज्ञप्तियां। शीर्षक और शुरुआती पंक्तियां शब्दशः, RBI के श्रेय के साथ।' },
          },
        ],
        paragraphs: [
          {
            en: 'We do not translate or rewrite stories. Each story is shown in the language it was written in. Stories stay on the site for 7 days. News is checked up to every 30 minutes.',
            hi: 'हम ख़बरों का अनुवाद नहीं करते और उन्हें दोबारा नहीं लिखते। हर ख़बर उसी भाषा में दिखती है जिसमें वह लिखी गई। ख़बरें साइट पर 7 दिन तक रहती हैं। ख़बरें ज़्यादा से ज़्यादा हर 30 मिनट में जांची जाती हैं।',
          },
          {
            en: 'We pick which stories to show: India stories only, and RBI’s main announcements, not routine notices.',
            hi: 'कौन-सी ख़बरें दिखें, यह हम चुनते हैं: केवल भारत की ख़बरें, और RBI की मुख्य घोषणाएं, रोज़मर्रा की सूचनाएं नहीं।',
          },
          {
            // business news layer
            en: 'The map’s “Business news” layer uses these same sources for its stories: it shows the economy and business stories from this list. Its state shading uses RBI’s state statistics (listed under the map layers below).',
            hi: 'नक़्शे की “कारोबार की ख़बरें” परत यही स्रोत इस्तेमाल करती है, कोई और नहीं: यह इस सूची की अर्थव्यवस्था वाली ख़बरें दिखाती है।',
          },
          {
            en: 'More national and state sources will be added as their terms allow. India Monitor is free and non-commercial.',
            hi: 'जैसे-जैसे शर्तें अनुमति देंगी, और राष्ट्रीय और राज्य स्रोत जोड़े जाएंगे। इंडिया मॉनिटर मुफ़्त है और व्यावसायिक नहीं है।',
          },
        ],
      },
      {
        heading: { en: 'Weather and official warnings', hi: 'मौसम और आधिकारिक चेतावनियां' },
        items: [
          {
            name: 'MET Norway',
            url: 'https://api.met.no/',
            terms: 'https://creativecommons.org/licenses/by/4.0/',
            what: {
              en: 'Weather for cities and districts, updated every 3 hours. Data from MET Norway (CC BY 4.0). The day’s high and low are worked out by India Monitor, not by MET Norway.',
              hi: 'शहरों और ज़िलों का मौसम, हर 3 घंटे में अपडेट। डेटा MET Norway से (CC BY 4.0)। दिन का अधिकतम और न्यूनतम तापमान इंडिया मॉनिटर निकालता है, MET Norway नहीं।',
            },
          },
          {
            name: 'SACHET (NDMA)',
            url: 'https://sachet.ndma.gov.in/',
            what: {
              en: 'Official weather warnings from IMD and state disaster agencies, checked every 30 minutes. Shown exactly as issued and removed when they end.',
              hi: 'IMD और राज्य आपदा एजेंसियों की आधिकारिक मौसम चेतावनियां, हर 30 मिनट में जांची जाती हैं। जैसी जारी हुईं वैसी ही दिखाई जाती हैं और समय ख़त्म होने पर हटा दी जाती हैं।',
            },
          },
        ],
      },
      // ---- Air quality layer (CPCB). GODL asks for this credit; it allows one page for all credits.
      {
        heading: { en: 'Air quality', hi: 'हवा की गुणवत्ता' },
        items: [
          {
            name: 'Central Pollution Control Board (CPCB)',
            url: 'https://www.data.gov.in/resource/real-time-air-quality-index-various-locations',
            terms: 'https://www.data.gov.in/Godl',
            what: {
              en: 'AQI at CPCB monitoring stations, hourly readings, checked every 30 minutes. Credit: Central Pollution Control Board (CPCB), Real time Air Quality Index from various locations, Open Government Data Platform India, https://www.data.gov.in/resource/real-time-air-quality-index-various-locations. Published under the Government Open Data License – India: https://www.data.gov.in/Godl. A station’s AQI is its highest pollutant sub-index (CPCB method), worked out by India Monitor from the dataset. The city badges and district colours (average of a city’s or district’s stations) the trend (change since about 3 hours ago), the 24-hour chart and the 24-hour average (from readings our job saved) are also worked out by India Monitor; they are not official CPCB figures. “Air near me” uses your location only on your device to find the nearest station; it is never sent or saved. Readings come live from the instruments and may have errors. CPCB does not endorse India Monitor.',
              hi: 'CPCB निगरानी स्टेशनों पर AQI, हर घंटे की रीडिंग, हर 30 मिनट में जांची जाती है। श्रेय: केंद्रीय प्रदूषण नियंत्रण बोर्ड (CPCB), Real time Air Quality Index from various locations, Open Government Data Platform India, https://www.data.gov.in/resource/real-time-air-quality-index-various-locations। Government Open Data License – India के तहत प्रकाशित: https://www.data.gov.in/Godl। किसी स्टेशन का AQI उसका सबसे ऊंचा प्रदूषक उप-सूचकांक है (CPCB का तरीक़ा), जो इंडिया मॉनिटर डेटासेट से निकालता है। शहर के बैज और ज़िलों के रंग (शहर या ज़िले के स्टेशनों का औसत) रुझान (लगभग 3 घंटे पहले से बदलाव), 24 घंटे का चार्ट और 24 घंटे का औसत (हमारे जॉब की सहेजी रीडिंग से) भी इंडिया मॉनिटर निकालता है; ये CPCB के आधिकारिक आंकड़े नहीं हैं। “मेरे पास की हवा” सबसे पास का स्टेशन ढूंढने के लिए आपकी लोकेशन सिर्फ़ आपके डिवाइस पर इस्तेमाल करता है; वह न भेजी जाती है, न सहेजी जाती है। रीडिंग सीधे उपकरणों से आती हैं और उनमें गलती हो सकती है। CPCB इंडिया मॉनिटर का समर्थन नहीं करता।',
            },
          },
          {
            name: 'Open-Meteo Air Quality API · CAMS (Copernicus)',
            url: 'https://open-meteo.com/en/docs/air-quality-api',
            terms: 'https://open-meteo.com/en/terms',
            what: {
              en: 'Estimated AQI for districts without a CPCB station, shown only when the reader switches it on, every 3 hours. Worked out by India Monitor with CPCB’s method from model values of the CAMS global atmospheric composition forecasts (about 45 km grid), fetched from Open-Meteo.com (CC BY 4.0). Generated using Copernicus Atmosphere Monitoring Service information; dataset DOI 10.24381/04a0b097 (CC-BY). Neither the European Commission nor ECMWF is responsible for any use that may be made of the Copernicus information or data it contains. A computer model, not a measurement: in our first check it matched the stations’ category about half the time and was within one category 9 times in 10.',
              hi: 'जिन ज़िलों में CPCB स्टेशन नहीं, उनके लिए अनुमानित AQI, सिर्फ़ तब दिखता है जब पाठक इसे चालू करे, हर 3 घंटे में। इंडिया मॉनिटर ने CPCB के तरीक़े से CAMS ग्लोबल वायुमंडलीय संरचना पूर्वानुमान (लगभग 45 किमी ग्रिड) के मॉडल मानों से निकाला, जो Open-Meteo.com (CC BY 4.0) से लिए गए। Generated using Copernicus Atmosphere Monitoring Service information; डेटासेट DOI 10.24381/04a0b097 (CC-BY)। यूरोपीय आयोग या ECMWF Copernicus जानकारी के किसी भी इस्तेमाल के लिए ज़िम्मेदार नहीं। यह कंप्यूटर मॉडल है, माप नहीं: हमारी पहली जांच में यह लगभग आधे समय स्टेशनों की श्रेणी से मिला और 10 में से 9 बार एक श्रेणी के अंदर रहा।',
            },
          },
        ],
      },
      // ---- Fuel and food prices layer (PPAC; Agmarknet on data.gov.in, GODL credit)
      {
        heading: { en: 'Fuel and food prices', hi: 'Fuel and food prices' },
        items: [
          {
            name: 'Petroleum Planning & Analysis Cell (PPAC), Ministry of Petroleum and Natural Gas',
            url: 'https://ppac.gov.in/retail-selling-price-rsp-of-petrol-diesel-and-domestic-lpg/rsp-of-petrol-and-diesel-in-metro-cities-since-16-6-2017',
            terms: 'https://ppac.gov.in/terms-conditions',
            what: {
              en: 'Petrol and diesel prices in Delhi, Mumbai, Chennai and Kolkata from PPAC’s daily table “Retail Selling Price (RSP) of Petrol and Diesel in Metro Cities”, read at most every 6 hours. The prices are those at Indian Oil (IOCL) outlets, as PPAC’s table says; other companies’ pumps may differ a little. Reproduced free of charge with credit, as PPAC’s terms allow.',
              hi: 'Petrol and diesel prices in Delhi, Mumbai, Chennai and Kolkata from PPAC’s daily table “Retail Selling Price (RSP) of Petrol and Diesel in Metro Cities”, read at most every 6 hours. The prices are those at Indian Oil (IOCL) outlets, as PPAC’s table says; other companies’ pumps may differ a little. Reproduced free of charge with credit, as PPAC’s terms allow.',
            },
          },
          {
            name: 'Agmarknet (Directorate of Marketing & Inspection), on data.gov.in',
            url: 'https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi',
            terms: 'https://www.data.gov.in/Godl',
            what: {
              en: 'Onion, tomato and potato prices at the main wholesale mandi of the four metros and 11 more big cities (Bengaluru, Hyderabad, Ahmedabad, Pune, Nagpur, Jaipur, Indore, Bhopal, Guwahati, Dehradun, Jammu), with the change over about a week and an all-India typical price (the middle of all reporting mandis’ modal prices, worked out by India Monitor); for Chennai, whose wholesale market is not in the data, at farmers’ markets (Uzhavar Sandhai) inside the city, labelled as such. Credit: Agmarknet, Directorate of Marketing & Inspection, Ministry of Agriculture and Farmers Welfare, Current Daily Price of Various Commodities from Various Markets (Mandi), Open Government Data Platform India, https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi. Published under the Government Open Data License – India: https://www.data.gov.in/Godl. Wholesale prices, not shop prices; given per quintal and shown per kg by India Monitor. Agmarknet and data.gov.in do not endorse India Monitor. DoCA’s retail price data (Price Monitoring Cell) is not used: it needs permission asked by email.',
              hi: 'Onion, tomato and potato prices at the main wholesale mandi of the four metros and 11 more big cities (Bengaluru, Hyderabad, Ahmedabad, Pune, Nagpur, Jaipur, Indore, Bhopal, Guwahati, Dehradun, Jammu), with the change over about a week and an all-India typical price (the middle of all reporting mandis’ modal prices, worked out by India Monitor); for Chennai, whose wholesale market is not in the data, at farmers’ markets (Uzhavar Sandhai) inside the city, labelled as such. Credit: Agmarknet, Directorate of Marketing & Inspection, Ministry of Agriculture and Farmers Welfare, Current Daily Price of Various Commodities from Various Markets (Mandi), Open Government Data Platform India, https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi. Published under the Government Open Data License – India: https://www.data.gov.in/Godl. Wholesale prices, not shop prices; given per quintal and shown per kg by India Monitor. Agmarknet and data.gov.in do not endorse India Monitor. DoCA’s retail price data (Price Monitoring Cell) is not used: it needs permission asked by email.',
            },
          },
        ],
      },
      // farming layer: Agmarknet mandi prices (GODL credit)
      {
        heading: { en: 'Farming and crops', hi: 'खेती और फ़सलें' },
        items: [
          {
            name: 'Agmarknet (Directorate of Marketing and Inspection)',
            url: 'https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi',
            terms: 'https://www.data.gov.in/Godl',
            what: {
              en: 'Daily wholesale crop prices in the mandis, read at most every 6 hours. Credit: Directorate of Marketing and Inspection (Agmarknet), Ministry of Agriculture and Farmers Welfare, Current Daily Price of Various Commodities from Various Markets (Mandi), Open Government Data Platform India, https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi. Published under the Government Open Data License – India: https://www.data.gov.in/Godl. The state price (middle value of its mandis’ modal prices) and range are worked out by India Monitor; they are not MSP or shop prices. The Ministry does not endorse India Monitor.',
              hi: 'मंडियों में फ़सलों के रोज़ के थोक भाव, अधिकतम हर 6 घंटे में पढ़े जाते हैं। श्रेय: Directorate of Marketing and Inspection (Agmarknet), कृषि एवं किसान कल्याण मंत्रालय, Current Daily Price of Various Commodities from Various Markets (Mandi), Open Government Data Platform India, https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi। Government Open Data License – India के तहत प्रकाशित: https://www.data.gov.in/Godl। राज्य का भाव (उसकी मंडियों के मॉडल भावों का बीच का मान) और दायरा इंडिया मॉनिटर निकालता है; ये MSP या दुकान के भाव नहीं हैं। मंत्रालय इंडिया मॉनिटर का समर्थन नहीं करता।',
            },
          },
        ],
      },
      // ---- Internet layer (SFLC.in, Cloudflare Radar)
      {
        heading: { en: 'Internet outages', hi: 'Internet outages' },
        items: [
          {
            name: 'SFLC.in Internet Shutdowns Tracker',
            url: 'https://internetshutdowns.in/india-shutdowns/',
            terms: 'https://sflc.in/terms-and-conditions/',
            what: {
              en: 'Internet shutdowns ordered in India, by state and district; listed from news reports and orders, so new ones can appear days late. We also keep its full list since 2012 for the yearly counts and the state pages.',
              hi: 'Internet shutdowns ordered in India, by state and district; listed from news reports and orders, so new ones can appear days late. We also keep its full list since 2012 for the yearly counts and the state pages.',
            },
          },
          {
            name: 'Cloudflare Radar',
            url: 'https://radar.cloudflare.com/outage-center',
            terms: 'https://developers.cloudflare.com/radar/',
            what: {
              en: 'Internet outages confirmed by Cloudflare, mostly for all of India or one network, and India’s internet traffic for the last 7 days (relative, per hour) with the drops Cloudflare verified.',
              hi: 'Internet outages confirmed by Cloudflare, mostly for all of India or one network, and India’s internet traffic for the last 7 days (relative, per hour) with the drops Cloudflare verified.',
            },
          },
        ],
        paragraphs: [
          {
            en: 'Both are free for non-commercial use with credit (SFLC.in: CC BY-NC-SA 4.0; Cloudflare Radar: CC BY-NC 4.0). Our outages and history files are shared under CC BY-NC-SA 4.0, like SFLC.in’s data. We show only the sources’ own words and never add a cause; a drop in traffic is never called a shutdown.',
            hi: 'Both are free for non-commercial use with credit (SFLC.in: CC BY-NC-SA 4.0; Cloudflare Radar: CC BY-NC 4.0). Our outages and history files are shared under CC BY-NC-SA 4.0, like SFLC.in’s data. We show only the sources’ own words and never add a cause; a drop in traffic is never called a shutdown.',
          },
        ],
      },
      // ---- Government updates layer (state press releases)
      {
        heading: { en: 'Government updates', hi: 'Government updates' }, // rule 12: English in the hi slot
        items: [
          {
            name: 'Department of Information and Cultural Affairs, Government of Tripura',
            url: 'https://ica.tripura.gov.in/press-release',
            terms: 'https://ica.tripura.gov.in/copyright-policy',
            what: {
              en: 'Press releases of the Government of Tripura: headline, date and a link to the release, shown exactly as published. Read by the owner\'s computer in India, because the site refuses servers abroad.',
              hi: 'Press releases of the Government of Tripura: headline, date and a link to the release, shown exactly as published. Read by the owner\'s computer in India, because the site refuses servers abroad.',
            },
          },
          {
            name: 'Meghalaya Government Portal',
            url: 'https://meghalaya.gov.in/whats-new/press-releases',
            terms: 'https://meghalaya.gov.in/termsofuse',
            what: {
              en: 'Press releases, notifications and announcements of the Government of Meghalaya: headline, release date and a link, shown exactly as published.',
              hi: 'Press releases, notifications and announcements of the Government of Meghalaya: headline, release date and a link, shown exactly as published.',
            },
          },
        ],
        paragraphs: [
          {
            en: 'Both sites let others reproduce their material free of charge, without asking first, if it is accurate and the source is credited. We show the headlines unchanged, never a summary of our own, and every item links to the official release. When Tripura issues one release in several languages, the versions are grouped in one row, each still linked. PIB and the Prime Minister\'s Office are not used because their websites refuse automated readers, and we never get around a block; no Union ministry had a list we could read with terms that allow reuse. Most other states ask for permission by email first, so they are not shown yet. RBI press releases appear in the News layer, so they are not repeated here.',
            hi: 'Both sites let others reproduce their material free of charge, without asking first, if it is accurate and the source is credited. We show the headlines unchanged, never a summary of our own, and every item links to the official release. When Tripura issues one release in several languages, the versions are grouped in one row, each still linked. PIB and the Prime Minister\'s Office are not used because their websites refuse automated readers, and we never get around a block; no Union ministry had a list we could read with terms that allow reuse. Most other states ask for permission by email first, so they are not shown yet. RBI press releases appear in the News layer, so they are not repeated here.',
          },
        ],
      },
      // ---- Power cuts layer (Vidyut PRAVAH)
      {
        heading: { en: 'Power cuts', hi: 'बिजली कटौती' },
        items: [
          {
            name: 'Vidyut PRAVAH, Ministry of Power, Government of India',
            url: 'https://vidyutpravah.in/',
            terms: 'https://vidyutpravah.in/',
            what: {
              en: 'Yesterday’s electricity shortage in each state, at peak demand (MW) and over the day (MU), as the states report it; the last 30 days are kept. Read once a day from the owner’s computer in India, because the site refuses requests from outside India (an ordinary visit from India, not a way around a block). The site’s own terms are a disclaimer: for information only, no guarantee.',
              hi: 'Yesterday’s electricity shortage in each state, at peak demand (MW) and over the day (MU), as the states report it; the last 30 days are kept. Read once a day from the owner’s computer in India, because the site refuses requests from outside India (an ordinary visit from India, not a way around a block). The site’s own terms are a disclaimer: for information only, no guarantee.',
            },
          },
        ],
        paragraphs: [
          {
            en: 'Grid-India’s daily power supply reports are not used or linked, because its website policy needs written consent first. The Central Electricity Authority’s monthly figures on data.gov.in end in January 2024, so they are too old for this map.',
            hi: 'Grid-India’s daily power supply reports are not used or linked, because its website policy needs written consent first. The Central Electricity Authority’s monthly figures on data.gov.in end in January 2024, so they are too old for this map.',
          },
        ],
      },
      // ---- Earthquakes layer (USGS)
      {
        heading: { en: 'Earthquakes', hi: 'भूकंप' },
        items: [
          {
            name: 'U.S. Geological Survey (USGS)',
            url: 'https://earthquake.usgs.gov/earthquakes/',
            terms: 'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',
            what: {
              en: 'Earthquakes in and around India from the last 30 days (visitors pick 1, 3, 7, 15 or 30): M3+ inside India, M4.5+ around it. Public domain.',
              hi: 'Earthquakes in and around India from the last 30 days (visitors pick 1, 3, 7, 15 or 30): M3+ inside India, M4.5+ around it. Public domain.',
            },
          },
          {
            name: 'Indian National Centre for Ocean Information Services (INCOIS)',
            url: 'https://tsunami.incois.gov.in/TEWS/',
            terms: 'https://incois.gov.in/site/disclaimer.jsp',
            what: {
              en: 'Tsunami bulletins from India’s tsunami warning centre, shown word for word. Its disclaimer says reproducing its material for commercial purposes needs its permission; India Monitor is non-commercial.',
              hi: 'Tsunami bulletins from India’s tsunami warning centre, shown word for word. Its disclaimer says reproducing its material for commercial purposes needs its permission; India Monitor is non-commercial.',
            },
          },
        ],
        paragraphs: [
          {
            en: 'India’s National Center for Seismology is only linked, because its terms don’t allow copying its data.',
            hi: 'भारत के राष्ट्रीय भूकंप विज्ञान केंद्र (NCS) का सिर्फ़ लिंक दिया गया है, क्योंकि उसकी शर्तें उसका डेटा कॉपी करने की अनुमति नहीं देतीं।',
          },
        ],
      },
      // ---- Forest and farm fires layer (NASA FIRMS)
      {
        heading: { en: 'Forest and farm fires', hi: 'जंगल और खेतों की आग' },
        items: [
          {
            name: 'NASA FIRMS (Fire Information for Resource Management System)',
            url: 'https://firms.modaps.eosdis.nasa.gov/map/',
            terms: 'https://www.earthdata.nasa.gov/data/tools/firms/faq',
            what: {
              en: 'Satellite fire detections over India from the last 48 hours (VIIRS on NOAA-20/21, MODIS on Aqua). NASA’s open data policy.',
              hi: 'पिछले 48 घंटों में भारत में सैटेलाइट से दिखी आग (NOAA-20/21 पर VIIRS, Aqua पर MODIS)। NASA की खुली डेटा नीति।',
            },
          },
          // fires layer: parks, refineries and kilns (English only, rule 12)
          {
            name: 'OpenStreetMap: parks, refineries and kilns',
            url: 'https://www.openstreetmap.org/',
            terms: 'https://www.openstreetmap.org/copyright',
            what: {
              en: 'Outlines of national parks, wildlife sanctuaries and tiger reserves (to say a fire is inside or near one), and oil refineries and kilns (heat there counts as likely industrial). © OpenStreetMap contributors, ODbL 1.0. Plants, power stations, mines and oil fields come from Global Energy Monitor (CC BY 4.0), credited in their own layers.',
              hi: 'Outlines of national parks, wildlife sanctuaries and tiger reserves (to say a fire is inside or near one), and oil refineries and kilns (heat there counts as likely industrial). © OpenStreetMap contributors, ODbL 1.0. Plants, power stations, mines and oil fields come from Global Energy Monitor (CC BY 4.0), credited in their own layers.',
            },
          },
          // fires layer: Forest Survey of India yearly counts (English only, rule 12)
          {
            name: 'Forest Survey of India, via Rajya Sabha answers',
            url: 'https://sansad.in/rs/questions/questions-and-answers',
            what: {
              en: 'Forest fires per fire season and state on state pages, from the Ministry of Environment’s answers to Rajya Sabha Unstarred Question 1640 (13 Mar 2025) and 559 (24 Dec 2026).',
              hi: 'Forest fires per fire season and state on state pages, from the Ministry of Environment’s answers to Rajya Sabha Unstarred Question 1640 (13 Mar 2025) and 559 (24 Dec 2026).',
            },
          },
        ],
        paragraphs: [
          {
            en: 'These are heat detections, not confirmed forest fires. We acknowledge the use of data and/or imagery from NASA’s Land, Atmosphere Near real-time Capability for Earth observations (LANCE) (https://earthdata.nasa.gov/lance), part of NASA’s Earth Science Data and Information System (ESDIS).',
            hi: 'ये गर्मी के निशान हैं, पक्की जंगल की आग नहीं। NASA के अनुरोध पर आभार (अंग्रेज़ी में): We acknowledge the use of data and/or imagery from NASA’s Land, Atmosphere Near real-time Capability for Earth observations (LANCE) (https://earthdata.nasa.gov/lance), part of NASA’s Earth Science Data and Information System (ESDIS).',
          },
        ],
      },
      // ---- Methane plumes layer (UNEP IMEO)
      {
        heading: { en: 'Methane plumes', hi: 'Methane plumes' },
        items: [
          {
            name: 'UNEP International Methane Emissions Observatory (IMEO): Eye on Methane',
            url: 'https://methanedata.unep.org/',
            terms: 'https://methanedata.unep.org/terms-of-use',
            what: {
              en: 'Places in India where satellites saw big methane plumes, from the Methane Alert and Response System (MARS) “Sources and plumes” data (CC BY-NC-SA 4.0, no commercial use). Sharp-satellite plumes are tied to a source; coarse Sentinel-5P plumes are shown only as rough areas (contains modified Copernicus Sentinel data). Changed by us: only India, our state and district added, the nearest named site from Global Energy Monitor’s trackers (CC BY 4.0) where one is close, and a CO₂-equivalent using the US EPA’s figure of 27–30 for methane over 100 years (IPCC AR6).',
              hi: 'Places in India where satellites saw big methane plumes, from the Methane Alert and Response System (MARS) “Sources and plumes” data (CC BY-NC-SA 4.0, no commercial use). Sharp-satellite plumes are tied to a source; coarse Sentinel-5P plumes are shown only as rough areas (contains modified Copernicus Sentinel data). Changed by us: only India, our state and district added, the nearest named site from Global Energy Monitor’s trackers (CC BY 4.0) where one is close, and a CO₂-equivalent using the US EPA’s figure of 27–30 for methane over 100 years (IPCC AR6).',
            },
          },
        ],
        paragraphs: [
          {
            en: 'Each rate is a satellite estimate from one moment, not an average. The boundaries and names on UNEP’s maps do not imply any opinion of the United Nations on the legal status of any area or its borders.',
            hi: 'Each rate is a satellite estimate from one moment, not an average. The boundaries and names on UNEP’s maps do not imply any opinion of the United Nations on the legal status of any area or its borders.',
          },
        ],
      },
      // ---- Health layer (IDSP weekly outbreak reports)
      {
        heading: { en: 'Health', hi: 'Health' },
        items: [
          {
            name: 'Integrated Disease Surveillance Programme (IDSP), NCDC, Ministry of Health & Family Welfare',
            url: 'https://idsp.mohfw.gov.in/index4.php?lang=1&level=0&linkid=406&lid=3689',
            terms: 'https://idsp.mohfw.gov.in/index1.php?lang=1&level=0&linkid=50&lid=629',
            what: {
              en: 'Disease outbreaks that states reported in IDSP’s weekly outbreak reports: disease, district, dates, cases and deaths as the report gives them. Reproduced with IDSP’s credit, as its copyright policy asks.',
              hi: 'Disease outbreaks that states reported in IDSP’s weekly outbreak reports: disease, district, dates, cases and deaths as the report gives them. Reproduced with IDSP’s credit, as its copyright policy asks.',
            },
          },
        ],
        paragraphs: [
          {
            en: 'IDSP publishes each weekly report some weeks after the week it covers. We copy the facts in IDSP’s own words and add no medical advice of our own.',
            hi: 'IDSP publishes each weekly report some weeks after the week it covers. We copy the facts in IDSP’s own words and add no medical advice of our own.',
          },
        ],
      },
      // ---- Floods and cyclones layer (GDACS, SACHET); English in both slots (rule 12)
      {
        heading: { en: 'Floods and cyclones', hi: 'Floods and cyclones' },
        items: [
          {
            name: 'GDACS, Global Disaster Alert and Coordination System (European Union)',
            url: 'https://www.gdacs.org/',
            terms: 'https://commission.europa.eu/legal-notice_en#copyright-notice',
            what: {
              en: 'Cyclone paths, forecast cones, wind areas and flood events near India. Automatic estimates, not official warnings. CC BY 4.0. India Monitor works out which states a cyclone’s cone or winds reach, reads its wind on IMD’s scale (approximately), and keeps a season history of events seen.',
              hi: 'Cyclone paths, forecast cones, wind areas and flood events near India. Automatic estimates, not official warnings. CC BY 4.0. India Monitor works out which states a cyclone’s cone or winds reach, reads its wind on IMD’s scale (approximately), and keeps a season history of events seen.',
            },
          },
          {
            name: 'SACHET, National Disaster Management Authority',
            url: 'https://sachet.ndma.gov.in/',
            what: {
              en: 'Official flood, avalanche and landslide alerts by district, and INCOIS’s high wave and swell surge alerts for the coast, shown exactly as issued until they end. INCOIS’s disclaimer allows non-commercial reproduction; India Monitor is non-commercial.',
              hi: 'Official flood, avalanche and landslide alerts by district, and INCOIS’s high wave and swell surge alerts for the coast, shown exactly as issued until they end. INCOIS’s disclaimer allows non-commercial reproduction; India Monitor is non-commercial.',
            },
          },
        ],
        paragraphs: [
          {
            en: 'Central Water Commission flood forecasts are not shown: its terms need permission. Its flood alerts still reach us through SACHET. “Alerts near me” uses your location only on your device to find your district; it is never sent or saved.',
            hi: 'Central Water Commission flood forecasts are not shown: its terms need permission. Its flood alerts still reach us through SACHET. “Alerts near me” uses your location only on your device to find your district; it is never sent or saved.',
          },
        ],
      },
      {
        heading: { en: 'Map', hi: 'नक्शा' },
        items: [
          {
            name: 'udit-001/india-maps-data',
            url: 'https://github.com/udit-001/india-maps-data',
            what: {
              en: 'State and district outlines, following India’s official boundaries. Before launch we will check them against the Survey of India map.',
              hi: 'राज्यों और ज़िलों की सीमाएं, भारत की आधिकारिक सीमाओं के अनुसार। लॉन्च से पहले हम इन्हें भारतीय सर्वेक्षण विभाग के नक्शे से मिलाएंगे।',
            },
          },
          {
            name: 'Natural Earth',
            url: 'https://www.naturalearthdata.com/',
            what: { en: 'Neighbouring countries (public domain), drawn under India.', hi: 'पड़ोसी देश (सार्वजनिक डेटा), भारत के नीचे दिखाए गए।' },
          },
          {
            name: 'GeoNames',
            url: 'https://www.geonames.org/',
            terms: 'https://creativecommons.org/licenses/by/4.0/',
            what: { en: 'Towns and areas inside districts (CC BY 4.0).', hi: 'ज़िलों के अंदर के कस्बे और इलाके (CC BY 4.0)।' },
          },
          {
            name: 'OpenStreetMap',
            url: 'https://www.openstreetmap.org/copyright',
            terms: 'https://opendatacommons.org/licenses/odbl/1-0/',
            what: {
              en: 'Positions of seaports, harbours and lighthouses for the Ports layer (© OpenStreetMap contributors, ODbL). Our ports file is shared under the same licence.',
              hi: 'बंदरगाह परत के लिए बंदरगाहों, हार्बरों और प्रकाश स्तंभों की जगहें (© OpenStreetMap contributors, ODbL)। हमारी बंदरगाह फ़ाइल भी इसी लाइसेंस के तहत है।',
            },
          },
          // roads and highways layer
          {
            name: 'OpenStreetMap (roads)',
            url: 'https://www.openstreetmap.org/copyright',
            terms: 'https://opendatacommons.org/licenses/odbl/1-0/',
            what: {
              en: 'Roads and highways layer: national highways, expressways and roads being built, as mapped by OpenStreetMap volunteers, simplified to about 1 km (© OpenStreetMap contributors, ODbL). Our road files are shared under the same licence. Mapped roads only, not live traffic or closures.',
              hi: 'Roads and highways layer: national highways, expressways and roads being built, as mapped by OpenStreetMap volunteers, simplified to about 1 km (© OpenStreetMap contributors, ODbL). Our road files are shared under the same licence. Mapped roads only, not live traffic or closures.',
            },
          },
          {
            name: 'Ministry of Road Transport and Highways, via data.gov.in (national highway length, highways built per year)',
            url: 'https://www.data.gov.in/resource/stateut-wise-details-length-national-highways-nhs-country-30-06-2024',
            terms: 'https://www.data.gov.in/Godl',
            what: {
              en: 'State pages, Roads and highways panel: official national highway length by state as on 30 June 2024 (Rajya Sabha unstarred question 271, 24 July 2024; published 09/09/2024). Roads and highways key: national highways built each year, 2014-15 to 2023-24 (Rajya Sabha unstarred question 2982, 26 March 2025; published 17/07/2025). Ministry of Road Transport and Highways, Open Government Data Platform India. Published under the Government Open Data License – India.',
              hi: 'State pages, Roads and highways panel: official national highway length by state as on 30 June 2024 (Rajya Sabha unstarred question 271, 24 July 2024; published 09/09/2024). Roads and highways key: national highways built each year, 2014-15 to 2023-24 (Rajya Sabha unstarred question 2982, 26 March 2025; published 17/07/2025). Ministry of Road Transport and Highways, Open Government Data Platform India. Published under the Government Open Data License – India.',
            },
          },
          {
            name: 'National Crime Records Bureau, via data.gov.in (road accidents by state)',
            url: 'https://www.data.gov.in/resource/stateutscity-wise-number-cases-reported-and-persons-injured-died-due-traffic-accidents',
            terms: 'https://www.data.gov.in/Godl',
            what: {
              en: 'State pages, Roads and highways panel: road accidents, persons injured and persons died in each state in 2022, all roads, as reported by the states (Accidental Deaths & Suicides in India 2022). National Crime Records Bureau, 2024, Open Government Data Platform India, published 23/04/2024. Published under the Government Open Data License – India.',
              hi: 'State pages, Roads and highways panel: road accidents, persons injured and persons died in each state in 2022, all roads, as reported by the states (Accidental Deaths & Suicides in India 2022). National Crime Records Bureau, 2024, Open Government Data Platform India, published 23/04/2024. Published under the Government Open Data License – India.',
            },
          },
          {
            name: 'Open-Meteo',
            url: 'https://open-meteo.com/',
            terms: 'https://open-meteo.com/en/terms',
            what: {
              en: 'Sea forecast near each port for the Ports layer: waves, swell, sea temperature, 48-hour wave and tide charts (CC BY 4.0, free plan for non-commercial use; wave models by Météo-France via the E.U. Copernicus Marine Service, ECMWF, NOAA, DWD). Not for navigation.',
              hi: 'बंदरगाह परत के लिए हर बंदरगाह के पास समुद्र का पूर्वानुमान: लहरें, स्वेल, समुद्र का तापमान (CC BY 4.0, ग़ैर-व्यावसायिक उपयोग के लिए मुफ़्त; लहरों के मॉडल Météo-France (E.U. Copernicus Marine Service), ECMWF, NOAA, DWD के)। नौवहन के लिए नहीं।',
            },
          },
          {
            name: 'Global Fishing Watch',
            url: 'https://globalfishingwatch.org',
            terms: 'https://globalfishingwatch.org/our-apis/documentation/docs/license-rate-limits',
            what: {
              en: 'Recent ship visits at each port for the Ports layer, worked out from ships’ AIS signals (Powered by Global Fishing Watch, CC BY-NC 4.0, non-commercial use).',
              hi: 'बंदरगाह परत के लिए हर बंदरगाह पर हाल में आए जहाज़, जहाज़ों के AIS संकेतों से निकाले गए (Powered by Global Fishing Watch, CC BY-NC 4.0, ग़ैर-व्यावसायिक उपयोग)।',
            },
          },
          {
            name: 'Ministry of Ports, Shipping and Waterways',
            url: 'https://shipmin.gov.in/en/division/ports-wing',
            terms: 'https://shipmin.gov.in/en/footer/copyrightpolicy',
            what: {
              en: 'Official names of India’s 12 operational major ports, and their yearly cargo (Basic Port Statistics of India 2024-25).',
              hi: 'भारत के 12 चालू महापत्तनों के आधिकारिक नाम, और उनका सालाना माल (Basic Port Statistics of India 2024-25)।',
            },
          },
          {
            name: 'Press Information Bureau (PIB)',
            url: 'https://pib.gov.in/PressReleasePage.aspx?PRID=2287144',
            terms: 'https://pib.gov.in/',
            what: {
              en: 'Official Hindi names of the major ports, as written in PIB’s Hindi releases.',
              hi: 'महापत्तनों के आधिकारिक हिंदी नाम, जैसे PIB की हिंदी विज्ञप्तियों में लिखे हैं।',
            },
          },
          {
            name: 'Local Government Directory (LGD)',
            url: 'https://lgdirectory.gov.in/',
            what: { en: 'Official list of districts, used to place warnings on the right districts.', hi: 'ज़िलों की आधिकारिक सूची, चेतावनियों को सही ज़िलों पर दिखाने के लिए।' },
          },
          {
            name: 'Global Energy Monitor',
            url: 'https://globalenergymonitor.org/projects/global-oil-gas-extraction-tracker/',
            terms: 'https://creativecommons.org/licenses/by/4.0/',
            what: {
              en: 'Oil & gas fields layer: India’s oil and gas fields from the Global Oil and Gas Extraction Tracker, March 2026 release (CC BY 4.0). Fixed locations, not live tracking.',
              hi: 'तेल और गैस क्षेत्र परत: भारत के तेल और गैस क्षेत्र, Global Oil and Gas Extraction Tracker (मार्च 2026) से (CC BY 4.0)। तय जगहें, लाइव ट्रैकिंग नहीं।',
            },
          },
          // gas pipelines & LNG layer
          {
            name: 'Global Energy Monitor (gas)',
            url: 'https://globalenergymonitor.org/projects/global-gas-infrastructure-tracker/',
            terms: 'https://creativecommons.org/licenses/by/4.0/',
            what: {
              en: 'Oil & gas pipelines layer: India’s gas pipelines (working, being built and planned) and LNG terminals from the Global Gas Infrastructure Tracker, October 2026 release (CC BY 4.0). Mapped routes, not live gas flows.',
              hi: 'तेल और गैस पाइपलाइन परत: भारत की गैस पाइपलाइन (चालू, निर्माणाधीन और प्रस्तावित) और LNG टर्मिनल, Global Gas Infrastructure Tracker (अक्टूबर 2026) से (CC BY 4.0)। नक़्शे पर रास्ते, लाइव गैस बहाव नहीं।',
            },
          },
          {
            name: 'Global Energy Monitor (oil pipelines)',
            url: 'https://globalenergymonitor.org/projects/global-oil-infrastructure-tracker/',
            terms: 'https://creativecommons.org/licenses/by/4.0/',
            what: {
              en: 'Oil & gas pipelines layer: India’s crude oil and LPG pipelines (working and being built) from the Global Oil Infrastructure Tracker, Oil/NGL Pipelines, June 2026 release (CC BY 4.0). Mapped routes, not live flows.',
              hi: 'तेल और गैस पाइपलाइन परत: भारत की कच्चे तेल और LPG पाइपलाइन (चालू और निर्माणाधीन), Global Oil Infrastructure Tracker (जून 2026) से (CC BY 4.0)। नक़्शे पर रास्ते, लाइव बहाव नहीं।',
            },
          },
          // oil & gas pipelines layer: refineries (MoPNG tables on data.gov.in, GODL credit)
          {
            name: 'Ministry of Petroleum and Natural Gas (refining capacity, data.gov.in)',
            url: 'https://www.data.gov.in/',
            terms: 'https://www.data.gov.in/Godl',
            what: {
              en: 'Oil & gas pipelines layer: India’s oil refineries, with company, year commissioned and capacity as on 1 April from 2009 to 2021. Credit: Ministry of Petroleum and Natural Gas, Petroleum Refining Capacity in India (PNG Statistics 2020-21, Table 3.1, and the earlier tables for 2009-2015, 2011-2017 and 2014-2020), Open Government Data Platform India, https://www.data.gov.in. Published under the Government Open Data License – India: https://www.data.gov.in/Godl. Positions from Global Energy Monitor’s Global Chemicals Tracker (CC BY 4.0), Wikidata (CC0) or the refinery’s town (GeoNames, CC BY 4.0), marked exact or approximate. Which crude oil pipelines end at a refinery is worked out by India Monitor from Global Energy Monitor’s place names. The ministry and data.gov.in do not endorse India Monitor.',
              hi: 'Oil & gas pipelines layer: India’s oil refineries, with company, year commissioned and capacity as on 1 April from 2009 to 2021. Credit: Ministry of Petroleum and Natural Gas, Petroleum Refining Capacity in India (PNG Statistics 2020-21, Table 3.1, and the earlier tables for 2009-2015, 2011-2017 and 2014-2020), Open Government Data Platform India, https://www.data.gov.in. Published under the Government Open Data License – India: https://www.data.gov.in/Godl. Positions from Global Energy Monitor’s Global Chemicals Tracker (CC BY 4.0), Wikidata (CC0) or the refinery’s town (GeoNames, CC BY 4.0), marked exact or approximate. Which crude oil pipelines end at a refinery is worked out by India Monitor from Global Energy Monitor’s place names. The ministry and data.gov.in do not endorse India Monitor.',
            },
          },
          // iron ore mines layer (English in the hi slot: rule 12)
          {
            name: 'Global Energy Monitor (iron ore mines)',
            url: 'https://globalenergymonitor.org/projects/global-iron-ore-mines-tracker/',
            terms: 'https://creativecommons.org/licenses/by/4.0/',
            what: {
              en: 'Iron ore mines layer: India’s working and proposed iron ore mines, with output, capacity and reserves, from the Global Iron Ore Mines Tracker, September 2026 (V1) release (CC BY 4.0). Fixed places, not live output.',
              hi: 'Iron ore mines layer: India’s working and proposed iron ore mines, with output, capacity and reserves, from the Global Iron Ore Mines Tracker, September 2026 (V1) release (CC BY 4.0). Fixed places, not live output.',
            },
          },
          // business news layer: state shading
          {
            name: 'Reserve Bank of India (state statistics)',
            url: 'https://www.rbi.org.in/Scripts/AnnualPublications.aspx?head=Handbook+of+Statistics+on+Indian+States',
            terms: 'https://www.rbi.org.in/Scripts/Disclaimer.aspx',
            what: {
              en: 'Business news layer: states shaded by per person income (Table 19, per capita NSDP) with state GDP (Table 21, GSDP), both at current prices, from the Handbook of Statistics on Indian States 2025-26 (30 Nov 2026). Figures exactly as RBI prints them; RBI gives the National Statistics Office (MoSPI) as the original source.',
              hi: '',
            },
          },
          // heavy industry layer
          {
            name: 'Global Energy Monitor (steel)',
            url: 'https://globalenergymonitor.org/projects/global-iron-steel-tracker/',
            terms: 'https://creativecommons.org/licenses/by/4.0/',
            what: {
              en: 'Heavy industry layer: India’s big steel plants (working, being built and planned) from the Global Iron and Steel Tracker, December 2026 (V1) release (CC BY 4.0). Fixed places and capacity, not live output.',
              hi: 'भारी उद्योग परत: भारत के बड़े इस्पात संयंत्र (चालू, बन रहे और योजना में), Global Iron and Steel Tracker (दिसंबर 2026) से (CC BY 4.0)। तय जगहें और क्षमता, लाइव उत्पादन नहीं।',
            },
          },
          {
            name: 'Global Energy Monitor (cement)',
            url: 'https://globalenergymonitor.org/projects/global-cement-concrete-tracker/',
            terms: 'https://creativecommons.org/licenses/by/4.0/',
            what: {
              en: 'Heavy industry layer: India’s cement plants from the Global Cement and Concrete Tracker, July 2026 (V1) release (CC BY 4.0).',
              hi: 'भारी उद्योग परत: भारत के सीमेंट संयंत्र, Global Cement and Concrete Tracker (जुलाई 2026) से (CC BY 4.0)।',
            },
          },
          {
            name: 'Global Energy Monitor (chemicals)',
            url: 'https://globalenergymonitor.org/projects/global-chemicals-tracker/',
            terms: 'https://creativecommons.org/licenses/by/4.0/',
            what: {
              en: 'Heavy industry layer: India’s ammonia, methanol and petrochemical plants from the Global Chemicals Tracker, November 2026 (V1) release (CC BY 4.0).',
              hi: 'भारी उद्योग परत: भारत के अमोनिया, मेथनॉल और पेट्रोकेमिकल संयंत्र, Global Chemicals Tracker (नवंबर 2026) से (CC BY 4.0)।',
            },
          },
          // power plants layer
          {
            name: 'Global Energy Monitor (power plants)',
            url: 'https://globalenergymonitor.org/projects/global-coal-plant-tracker/',
            terms: 'https://creativecommons.org/licenses/by/4.0/',
            what: {
              en: 'Power plants layer: India’s power plants of 50 MW or more (working, being built and planned) from seven GEM trackers: Global Coal Plant Tracker (July 2026), Global Oil and Gas Plant Tracker (August 2026), Global Hydropower Tracker (March 2026), Global Nuclear Power Tracker (August 2026), Global Solar Power Tracker (February 2026), Global Wind Power Tracker (February 2026) and Global Bioenergy Power Tracker (September 2026), all CC BY 4.0. Units are grouped into plants by India Monitor. Listed capacity, not live output. The solar tracker’s TransitionZero rows (CC BY-NC 4.0) are all under 20 MW, so none are shown.',
              hi: 'बिजली घर परत: भारत के 50 मेगावाट या उससे बड़े बिजली घर (चालू, निर्माणाधीन और प्रस्तावित), GEM के सात ट्रैकरों से: Global Coal Plant Tracker (जुलाई 2026), Global Oil and Gas Plant Tracker (अगस्त 2026), Global Hydropower Tracker (मार्च 2026), Global Nuclear Power Tracker (अगस्त 2026), Global Solar Power Tracker (फ़रवरी 2026), Global Wind Power Tracker (फ़रवरी 2026) और Global Bioenergy Power Tracker (सितंबर 2026), सभी CC BY 4.0। इकाइयों को बिजली घरों में India Monitor ने जोड़ा है। दर्ज क्षमता, लाइव उत्पादन नहीं। सौर ट्रैकर की TransitionZero वाली पंक्तियां (CC BY-NC 4.0) सभी 20 मेगावाट से छोटी हैं, इसलिए कोई नहीं दिखाई गई।',
            },
          },
          // power plants layer: CO2 estimates
          {
            name: 'Climate TRACE (power plant CO₂)',
            url: 'https://climatetrace.org/',
            terms: 'https://climatetrace.org/terms',
            what: {
              en: 'Power plants layer and state pages: estimated CO₂ equivalent emitted and electricity made by India’s coal, gas and biomass power plants, 2021 to 2025, from the Climate TRACE Emissions Inventory v5.14.0 (December 2026, from its Zenodo archive), CC BY 4.0. India Monitor adds up the monthly estimates to years, shows output as a share of what each plant could make, and matches plants to GEM’s by name, place and capacity; a plant with no sure match shows no figure. Model estimates, not measurements.',
              hi: 'Power plants layer and state pages: estimated CO₂ equivalent emitted and electricity made by India’s coal, gas and biomass power plants, 2021 to 2025, from the Climate TRACE Emissions Inventory v5.14.0 (December 2026, from its Zenodo archive), CC BY 4.0. India Monitor adds up the monthly estimates to years, shows output as a share of what each plant could make, and matches plants to GEM’s by name, place and capacity; a plant with no sure match shows no figure. Model estimates, not measurements.',
            },
          },
          // coal mines & terminals layer
          {
            name: 'Global Energy Monitor (coal mines)',
            url: 'https://globalenergymonitor.org/projects/global-coal-mine-tracker/',
            terms: 'https://creativecommons.org/licenses/by/4.0/',
            what: {
              en: 'Coal mines & terminals layer: India’s coal mines (working, being built and planned), with owner, output and capacity, from the Global Coal Mine Tracker, August 2026 release (CC BY 4.0). Fixed places and yearly figures, not live output.',
              hi: 'कोयला खदानें और टर्मिनल परत: भारत की कोयला खदानें (चालू, निर्माणाधीन और प्रस्तावित), मालिक, उत्पादन और क्षमता के साथ, Global Coal Mine Tracker (अगस्त 2026) से (CC BY 4.0)। तय जगहें और सालाना आंकड़े, लाइव उत्पादन नहीं।',
            },
          },
          {
            name: 'Global Energy Monitor (coal terminals)',
            url: 'https://globalenergymonitor.org/projects/global-coal-terminals-tracker/',
            terms: 'https://creativecommons.org/licenses/by/4.0/',
            what: {
              en: 'Coal mines & terminals layer: coal terminals at India’s ports (working, being built and planned), with owner and capacity, from the Global Coal Terminals Tracker, December 2024 release (CC BY 4.0).',
              hi: 'कोयला खदानें और टर्मिनल परत: भारत के बंदरगाहों पर कोयला टर्मिनल (चालू, निर्माणाधीन और प्रस्तावित), मालिक और क्षमता के साथ, Global Coal Terminals Tracker (दिसंबर 2024) से (CC BY 4.0)।',
            },
          },
          // railways and flights layer
          {
            name: 'OpenStreetMap (railways)',
            url: 'https://www.openstreetmap.org/',
            terms: 'https://www.openstreetmap.org/copyright',
            what: {
              en: 'Railways and flights layer: main and branch railway lines, lines being built, big stations (junctions, termini, main city stations) and metro lines and stations in India (© OpenStreetMap contributors, ODbL). Read about once a quarter and simplified; our rail files are shared under the same licence. Fixed map: no live trains or delays.',
              hi: 'रेल और उड़ानें परत: भारत की मुख्य और शाखा रेल लाइनें और बड़े स्टेशन (जंक्शन, टर्मिनस, शहरों के मुख्य स्टेशन) (© OpenStreetMap contributors, ODbL)। एक बार पढ़कर सरल किया गया; हमारी रेल फ़ाइल भी इसी लाइसेंस के तहत है। तय नक़्शा: लाइव ट्रेनें या देरी नहीं।',
            },
          },
          {
            name: 'OurAirports',
            url: 'https://ourairports.com/data/',
            terms: 'https://ourairports.com/about.html',
            what: {
              en: 'Railways and flights layer: India’s airports with scheduled flights (name, IATA/ICAO codes, city, height, runways, website). Public domain. Fixed places: no live flights or delays.',
              hi: 'रेल और उड़ानें परत: नियमित उड़ानों वाले भारत के हवाई अड्डे (नाम, IATA/ICAO कोड, शहर, ऊंचाई)। सार्वजनिक डोमेन। तय जगहें: लाइव उड़ानें या देरी नहीं।',
            },
          },
          {
            name: 'Wikidata',
            url: 'https://www.wikidata.org/',
            terms: 'https://www.wikidata.org/wiki/Wikidata:Licensing',
            what: {
              en: 'Railways and flights layer: number of platforms of Indian Railways stations, used only to pick big stations (CC0).',
              hi: 'Railways and flights layer: number of platforms of Indian Railways stations, used only to pick big stations (CC0).',
            },
          },
          // elections layer
          {
            name: 'Election Commission of India (ECI)',
            url: 'https://www.eci.gov.in/term-of-houses',
            terms: 'https://www.eci.gov.in/terms-and-conditions',
            what: {
              en: 'Elections layer: each state assembly’s term and seats, announced poll schedules and bye-elections (checked every 3 hours); seats won, seats contested, vote share and turnout at each assembly’s last general election, Lok Sabha 2024 seats by state and bye-election winners 2022–2024, from ECI’s statistical reports; on counting day, seats won and leading from ECI’s results site (results.eci.gov.in), marked as not final. Party names as ECI writes them. Facts are reused with credit and a link; ECI’s logo and design are not used. ECI does not say who forms the government, so neither do we.',
              hi: 'Elections layer: each state assembly’s term and seats, announced poll schedules and bye-elections (checked every 3 hours); seats won, seats contested, vote share and turnout at each assembly’s last general election, Lok Sabha 2024 seats by state and bye-election winners 2022–2024, from ECI’s statistical reports; on counting day, seats won and leading from ECI’s results site (results.eci.gov.in), marked as not final. Party names as ECI writes them. Facts are reused with credit and a link; ECI’s logo and design are not used. ECI does not say who forms the government, so neither do we.',
            },
          },
        ],
      },
      {
        heading: { en: 'Market', hi: 'बाज़ार' },
        paragraphs: [
          {
            en: 'The market section is sample text for now and is marked SAMPLE. We never show share prices or buy/sell tips.',
            hi: 'बाज़ार वाला हिस्सा अभी नमूना है और उस पर SAMPLE लिखा है। हम कभी शेयरों के दाम या ख़रीदने-बेचने की सलाह नहीं दिखाते।',
          },
        ],
      },
      {
        heading: { en: 'Our code', hi: 'हमारा कोड' },
        items: [
          {
            name: 'GitHub: india-monitor',
            url: REPO,
            what: { en: 'The website and data jobs are open source (AGPL-3.0).', hi: 'वेबसाइट और डेटा जॉब का कोड खुला है (AGPL-3.0)।' },
          },
          {
            name: 'News sources: full list and reasons',
            url: `${REPO}/blob/main/docs/news-sources.md`,
            what: { en: 'Which news sources we checked, which we use, and why others are not used.', hi: 'हमने कौन-से समाचार स्रोत जांचे, कौन-से इस्तेमाल करते हैं, और बाक़ी क्यों नहीं (अंग्रेज़ी में)।' },
          },
          {
            name: 'Air quality sources: terms and credit',
            url: `${REPO}/blob/main/docs/air-quality-sources.md`,
            what: { en: 'What the CPCB data licence allows, and the credit it asks for.', hi: 'CPCB डेटा का लाइसेंस क्या अनुमति देता है, और कौन-सा श्रेय मांगता है (अंग्रेज़ी में)।' },
          },
          // farming layer
          {
            name: 'Farming sources: terms and credit',
            url: `${REPO}/blob/main/docs/farming-sources.md`,
            what: { en: 'What the Agmarknet data licence allows, the credit it asks for, and why sowing data is not used yet.', hi: 'एगमार्कनेट डेटा का लाइसेंस क्या अनुमति देता है, कौन-सा श्रेय मांगता है, और बुआई के आंकड़े अभी क्यों नहीं (अंग्रेज़ी में)।' },
          },
          {
            name: 'Earthquake sources: terms and credit',
            url: `${REPO}/blob/main/docs/earthquake-sources.md`,
            what: { en: 'Why USGS is used and India’s NCS is only linked.', hi: 'USGS क्यों इस्तेमाल होता है और भारत के NCS का सिर्फ़ लिंक क्यों है (अंग्रेज़ी में)।' },
          },
          // prices layer
          {
            name: 'Price sources: terms and credit',
            url: `${REPO}/blob/main/docs/price-sources.md`,
            what: { en: 'PPAC and Agmarknet terms, the credit they ask for, and why DoCA’s retail prices are not used.', hi: 'PPAC and Agmarknet terms, the credit they ask for, and why DoCA’s retail prices are not used.' },
          },
          // methane plumes layer
          {
            name: 'Methane sources: terms and credit',
            url: `${REPO}/blob/main/docs/methane-sources.md`,
            what: { en: 'UNEP IMEO, Global Energy Monitor and Carbon Mapper terms compared, and why IMEO is used.', hi: 'UNEP IMEO, Global Energy Monitor and Carbon Mapper terms compared, and why IMEO is used.' },
          },
          // health layer
          {
            name: 'Health sources: terms and credit',
            url: `${REPO}/blob/main/docs/health-sources.md`,
            what: { en: 'Which health sources we checked, IDSP’s copyright policy, and why others are not used yet.', hi: 'Which health sources we checked, IDSP’s copyright policy, and why others are not used yet.' },
          },
          // fires layer
          {
            name: 'Fire sources: terms and credit',
            url: `${REPO}/blob/main/docs/fire-sources.md`,
            what: { en: 'NASA FIRMS terms, the credit NASA asks for, and what a fire dot means.', hi: 'NASA FIRMS की शर्तें, NASA जो श्रेय मांगता है, और आग के बिंदु का मतलब (अंग्रेज़ी में)।' },
          },
          // floods layer
          {
            name: 'Flood and cyclone sources: terms and credit',
            url: `${REPO}/blob/main/docs/flood-sources.md`,
            what: { en: 'Why GDACS and SACHET are used, and why CWC, IMD, ReliefWeb and JTWC are not.', hi: 'Why GDACS and SACHET are used, and why CWC, IMD, ReliefWeb and JTWC are not.' },
          },
          // railways and flights layer
          {
            name: 'Railway and flight sources: terms and credit',
            url: `${REPO}/blob/main/docs/rail-flight-sources.md`,
            what: { en: 'Which railway and flight sources we checked, and why there are no live trains or flights.', hi: 'हमने रेल और उड़ानों के कौन-से स्रोत जांचे, और लाइव ट्रेनें या उड़ानें क्यों नहीं हैं (अंग्रेज़ी में)।' },
          },
          // government updates layer
          {
            name: 'Government sources: terms and reasons',
            url: `${REPO}/blob/main/docs/government-sources.md`,
            what: { en: 'Every official source checked for the Government updates layer (PIB, Gazette, MyGov, each state), its terms and why it is or is not used.', hi: 'सरकारी सूचनाओं की परत के लिए जांचा गया हर आधिकारिक स्रोत (PIB, गज़ट, MyGov, हर राज्य), उसकी शर्तें और वह क्यों इस्तेमाल होता है या नहीं (अंग्रेज़ी में)।' },
          },
          // elections layer
          {
            name: 'Election sources: terms and checks',
            url: `${REPO}/blob/main/docs/election-sources.md`,
            what: { en: 'What ECI allows, which other sources we checked, and how the map stays neutral.', hi: 'ECI क्या अनुमति देता है, हमने और कौन-से स्रोत जांचे, और नक्शा निष्पक्ष कैसे रहता है (अंग्रेज़ी में)।' },
          },
        ],
      },
    ],
  },
  corrections: {
    title: { en: 'Corrections', hi: 'सुधार' },
    sections: [
      {
        paragraphs: [
          { en: 'How mistakes get fixed on India Monitor.', hi: 'इंडिया मॉनिटर पर ग़लतियां कैसे ठीक होती हैं।' },
        ],
      },
      {
        heading: { en: 'News stories', hi: 'ख़बरें' },
        hint: { en: 'The source corrects them', hi: 'स्रोत ही इन्हें ठीक करता है' },
        paragraphs: [
          {
            en: 'News stories are shown word for word from their source. If a story is wrong, the source has to correct it. Our copy updates on the next check (scheduled every 30 minutes).',
            hi: 'ख़बरें अपने स्रोत से शब्दशः दिखाई जाती हैं। अगर कोई ख़बर ग़लत है, तो उसे स्रोत ही ठीक करेगा। हमारी कॉपी अगली जांच पर (हर 30 मिनट पर तय) अपडेट हो जाती है।',
          },
        ],
      },
      {
        heading: { en: 'Official warnings', hi: 'आधिकारिक चेतावनियां' },
        hint: { en: 'Never changed by us', hi: 'हम कभी नहीं बदलते' },
        paragraphs: [
          {
            en: 'Official warnings are never changed by us. They are removed as soon as their official time ends.',
            hi: 'आधिकारिक चेतावनियां हम कभी नहीं बदलते। उनका आधिकारिक समय ख़त्म होते ही वे हटा दी जाती हैं।',
          },
        ],
      },
      {
        heading: { en: 'Our own work', hi: 'हमारा अपना काम' },
        hint: { en: 'State, topic, map, labels: tell us', hi: 'राज्य, विषय, नक्शा, लेबल: हमें बताएं' },
        paragraphs: [
          {
            en: 'Some things are our own work: which state and topic a story belongs to, which stories are shown, the map, labels and weather badges. State and topic come from simple word lists, so they can be wrong. If a story is on the wrong state or topic, that mistake is ours: please tell us (see Contact). We fix reported mistakes as fast as we can.',
            hi: 'कुछ चीज़ें हमारा अपना काम हैं: ख़बर किस राज्य और विषय की है, कौन-सी ख़बरें दिखें, नक्शा, लेबल और मौसम बैज। राज्य और विषय आसान शब्द-सूचियों से तय होते हैं, इसलिए ग़लत हो सकते हैं। अगर कोई ख़बर ग़लत राज्य या विषय में है, तो वह ग़लती हमारी है: हमें बताएं (संपर्क देखें)। बताई गई ग़लती हम जितनी जल्दी हो सके ठीक करते हैं।',
          },
        ],
      },
    ],
  },
  privacy: {
    title: { en: 'Privacy policy', hi: 'निजता नीति' },
    sections: [
      {
        paragraphs: [
          {
            en: 'India Monitor has no accounts and never asks for your name, phone number or other personal details.',
            hi: 'इंडिया मॉनिटर में कोई अकाउंट नहीं है और यह आपका नाम, फ़ोन नंबर या कोई निजी जानकारी कभी नहीं मांगता।',
          },
        ],
      },
      {
        heading: { en: 'What is saved', hi: 'क्या सहेजा जाता है' },
        hint: { en: 'Only on your device', hi: 'केवल आपके डिवाइस पर' },
        paragraphs: [
          {
            en: 'Two choices are saved only on your own device: your language and light or dark mode. They are not sent to us.',
            hi: 'दो पसंद केवल आपके अपने डिवाइस पर सहेजी जाती हैं: आपकी भाषा और हल्का या गहरा रंग। ये हमें नहीं भेजी जातीं।',
          },
        ],
      },
      {
        heading: { en: 'Ads and tracking', hi: 'विज्ञापन और ट्रैकिंग' },
        hint: { en: 'None', hi: 'कोई नहीं' },
        paragraphs: [
          {
            en: 'There are no ads, no tracking and no visitor counting on this site.',
            hi: 'इस साइट पर कोई विज्ञापन, ट्रैकिंग या विज़िटर गिनती नहीं है।',
          },
        ],
      },
      {
        heading: { en: 'Hosting', hi: 'होस्टिंग' },
        hint: { en: 'Cloudflare Pages', hi: 'Cloudflare Pages' },
        paragraphs: [
          {
            en: 'The site is hosted on Cloudflare Pages. Like any web host, Cloudflare may keep basic technical records (such as IP addresses) to run and protect the service.',
            hi: 'यह साइट Cloudflare Pages पर चलती है। किसी भी वेब होस्ट की तरह, Cloudflare सेवा चलाने और सुरक्षित रखने के लिए कुछ बुनियादी तकनीकी रिकॉर्ड (जैसे IP पता) रख सकता है।',
          },
        ],
      },
      {
        heading: { en: 'Links and sharing', hi: 'लिंक और शेयर' },
        hint: { en: 'Other sites have their own rules', hi: 'दूसरी साइटों के अपने नियम हैं' },
        paragraphs: [
          {
            en: 'When you open a source link or share on WhatsApp, you go to that site or app, and its own privacy policy applies.',
            hi: 'जब आप किसी स्रोत का लिंक खोलते हैं या WhatsApp पर शेयर करते हैं, तो आप उस साइट या ऐप पर जाते हैं और वहां उसकी अपनी निजता नीति लागू होती है।',
          },
        ],
      },
    ],
  },
  contact: {
    title: { en: 'Contact', hi: 'संपर्क' },
    sections: [
      {
        paragraphs: [
          { en: 'Report a mistake or suggest a source.', hi: 'ग़लती बताएं या कोई स्रोत सुझाएं।' },
        ],
      },
      {
        heading: { en: 'GitHub', hi: 'GitHub' },
        hint: { en: 'Public notes, for now', hi: 'अभी के लिए सार्वजनिक नोट' },
        items: [
          {
            name: 'GitHub issues: india-monitor',
            url: `${REPO}/issues`,
            what: { en: 'Open a public note ("issue") about the site.', hi: 'साइट के बारे में एक सार्वजनिक नोट ("issue") खोलें।' },
          },
        ],
        paragraphs: [
          {
            en: 'Everyone can read these notes, so please do not share personal details there.',
            hi: 'इन नोट्स को सब पढ़ सकते हैं, इसलिए वहां कोई निजी जानकारी न लिखें।',
          },
        ],
      },
      {
        heading: { en: 'Email', hi: 'ईमेल' },
        hint: { en: 'Coming before launch', hi: 'लॉन्च से पहले' },
        paragraphs: [
          {
            en: 'An email address will be added before launch.',
            hi: 'लॉन्च से पहले एक ईमेल पता जोड़ा जाएगा।',
          },
        ],
      },
    ],
  },
};

function itemHtml(it: SourceItem, lang: Lang): string {
  return `
    <li>
      <a href="${esc(safeUrl(it.url))}" target="_blank" rel="noopener noreferrer"><strong>${esc(it.name)}</strong> ↗</a>
      <span>${esc(pick(it.what, lang))}</span>
      ${it.terms ? `<a class="src-list__terms" href="${esc(safeUrl(it.terms))}" target="_blank" rel="noopener noreferrer">${esc(t('infoTerms', lang))} ↗</a>` : ''}
    </li>`;
}

export function infoPage(page: string, lang: Lang): string {
  const info = PAGES[page];
  if (!info) return `<a class="back" href="#/">${esc(t('back', lang))}</a><p class="empty">${esc(t('notFound', lang))}</p>`;
  // Sections with a heading fold: the heading and the source names show, tap to read the rest.
  const sections = info.sections
    .map((s) => {
      const body = `
        ${s.items ? `<ul class="src-list">${s.items.map((it) => itemHtml(it, lang)).join('')}</ul>` : ''}
        ${(s.paragraphs ?? []).map((p) => `<p>${esc(pick(p, lang))}</p>`).join('')}`;
      if (!s.heading) return `<section>${body}</section>`;
      const names = s.hint ? pick(s.hint, lang) : (s.items ?? []).map((it) => it.name).join(' · ');
      return `
      <details class="fold">
        <summary>
          <span class="fold__title">${esc(pick(s.heading, lang))}</span>
          ${names ? `<span class="fold__names">${esc(names)}</span>` : ''}
        </summary>
        <div class="fold__body">${body}</div>
      </details>`;
    })
    .join('');
  return `
    <a class="back" href="#/">${esc(t('back', lang))}</a>
    <article class="card prose">
      <h1>${esc(pick(info.title, lang))}</h1>
      ${sections}
    </article>`;
}
