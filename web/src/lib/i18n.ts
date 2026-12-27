import type { Bilingual, Lang, Topic } from '../data/types';

// All fixed text on the page, in both languages.
// Keep sentences short and simple.
const STRINGS = {
  appName: { en: 'India Monitor', hi: 'इंडिया मॉनिटर' },
  tagline: { en: 'Understand India today in two minutes', hi: 'दो मिनट में जानिए आज का भारत' },
  sampleBanner: {
    en: 'Test version: news is real (BBC News, BBC Hindi, RBI). The market section is sample data. Weather and official warnings are real.',
    hi: 'टेस्ट वर्ज़न: ख़बरें असली हैं (BBC News, BBC हिंदी, RBI)। बाज़ार वाला हिस्सा नमूना डेटा है। मौसम और आधिकारिक चेतावनियां असली हैं।',
  },
  // Status bar under the top bar
  testBadge: { en: 'Test version', hi: 'टेस्ट वर्ज़न' },
  testNote: {
    en: 'News is real (BBC News, BBC Hindi, RBI). Market section is sample. Weather and official warnings are real.',
    hi: 'ख़बरें असली हैं (BBC News, BBC हिंदी, RBI)। बाज़ार वाला हिस्सा नमूना है। मौसम और आधिकारिक चेतावनियां असली हैं।',
  },
  statusWarnings: { en: 'official weather warnings', hi: 'आधिकारिक मौसम चेतावनियां' },
  statusWarning1: { en: 'official weather warning', hi: 'आधिकारिक मौसम चेतावनी' },
  statusNoWarnings: { en: 'No official weather warnings now', hi: 'अभी कोई आधिकारिक मौसम चेतावनी नहीं' },
  statusSeeMap: { en: 'See on map', hi: 'नक्शे पर देखें' },
  statusWeather: { en: 'Weather updated', hi: 'मौसम अपडेट' },
  alertMore: { en: 'Details', hi: 'पूरी जानकारी' },
  // Warnings panel
  wpTitle: { en: 'Official weather warnings', hi: 'आधिकारिक मौसम चेतावनियां' },
  wpShowAll: { en: 'Show all', hi: 'सभी देखें' },
  wpUntilBefore: { en: 'until', hi: '' },
  wpUntilAfter: { en: '', hi: 'तक' },
  wpMore: { en: 'more', hi: 'और' },

  themeToLight: { en: 'Switch to light mode', hi: 'हल्के रंग (लाइट मोड) में देखें' },
  themeToDark: { en: 'Switch to dark mode', hi: 'गहरे रंग (डार्क मोड) में देखें' },
  infoTerms: { en: 'Terms / licence', hi: 'शर्तें / लाइसेंस' },
  sdCapitalWx: { en: 'Weather in the capital', hi: 'राजधानी का मौसम' },
  sdMapTitle: { en: 'Districts', hi: 'ज़िले' },
  sdNoWarnings: { en: 'No official weather warnings for this state right now.', hi: 'इस राज्य के लिए अभी कोई आधिकारिक मौसम चेतावनी नहीं है।' },
  sdMapNote: { en: 'No district has an official warning right now. The dot is the capital.', hi: 'अभी किसी ज़िले में आधिकारिक चेतावनी नहीं है। बिंदु राजधानी है।' },
  sdMapNoteWarn: { en: 'Coloured districts have an official warning. The dot is the capital.', hi: 'रंगीन ज़िलों में आधिकारिक चेतावनी है। बिंदु राजधानी है।' },
  sdFullMap: { en: 'Open the full map', hi: 'पूरा नक्शा खोलें' },
  searchPlaceholder: { en: 'Search news', hi: 'ख़बरें खोजें' },
  searchLabel: { en: 'Search', hi: 'खोजें' },
  langSwitch: { en: 'हिंदी', hi: 'English' },
  langSwitchLabel: { en: 'Switch to Hindi', hi: 'अंग्रेज़ी में देखें' },

  alertTitle: { en: 'Official warning', hi: 'आधिकारिक चेतावनी' },
  alertIssuedBy: { en: 'Issued by', hi: 'जारीकर्ता' },
  alertUntil: { en: 'Valid until', hi: 'मान्य' },
  alertAsIssued: { en: 'Shown exactly as issued.', hi: 'जैसी जारी हुई, वैसी ही दिखाई गई।' },

  mapTitle: { en: 'News across India', hi: 'पूरे भारत की ख़बरें' },
  mapHint: { en: 'Tap a state to see its news.', hi: 'किसी राज्य की ख़बरें देखने के लिए उस पर टैप करें।' },
  mapNote: {
    en: 'Simple tile map. Each box is one state or union territory, placed roughly where it is.',
    hi: 'सरल टाइल नक्शा। हर डिब्बा एक राज्य या केंद्र शासित प्रदेश है, लगभग अपनी जगह पर।',
  },
  legendFew: { en: 'Fewer stories', hi: 'कम ख़बरें' },
  legendMany: { en: 'More stories', hi: 'ज़्यादा ख़बरें' },
  storiesCount: { en: 'stories', hi: 'ख़बरें' },
  storyCountOne: { en: 'story', hi: 'ख़बर' },

  layerNews: { en: 'News', hi: 'ख़बरें' },
  layerAlerts: { en: 'Alerts', hi: 'चेतावनियां' },
  layerDensity: { en: 'Story count', hi: 'ख़बरों की संख्या' },
  layerPlaces: { en: 'Places', hi: 'जगहें' },
  layersButton: { en: 'Layers', hi: 'परतें' },
  layersTitle: { en: 'Map layers', hi: 'नक्शे की परतें' },
  layerSoon: { en: 'Soon', hi: 'जल्द' },
  layersNote: {
    en: 'Layers marked "Soon" are being prepared and will be added to the map.',
    hi: '"जल्द" वाली परतें तैयार की जा रही हैं और नक्शे में जोड़ी जाएंगी।',
  },
  legendNeighbour: { en: 'Neighbouring country', hi: 'पड़ोसी देश' },
  mapSourceNeighbours: {
    en: 'Neighbouring countries: Natural Earth. Areas inside districts: GeoNames (CC BY 4.0).',
    hi: 'पड़ोसी देश: Natural Earth। ज़िलों के अंदर के इलाके: GeoNames (CC BY 4.0)।',
  },
  legendNational: { en: 'National capital', hi: 'राष्ट्रीय राजधानी' },
  legendCapital: { en: 'State capital', hi: 'राज्य की राजधानी' },
  legendCity: { en: 'City / town', hi: 'शहर / क़स्बा' },
  legendHistoric: { en: 'Historic place', hi: 'ऐतिहासिक स्थल' },
  legendReligious: { en: 'Religious place', hi: 'धार्मिक स्थल' },
  legendNature: { en: 'Nature', hi: 'प्रकृति' },
  legendStateBorder: { en: 'State border', hi: 'राज्य सीमा' },
  legendDistrictBorder: { en: 'District border', hi: 'ज़िला सीमा' },
  levelCities: { en: 'Capitals and big cities · zoom in for more', hi: 'राजधानियां और बड़े शहर · ज़्यादा के लिए ज़ूम करें' },
  levelTowns: { en: 'Districts and towns · zoom in for famous places', hi: 'ज़िले और क़स्बे · प्रसिद्ध स्थलों के लिए ज़ूम करें' },
  levelLandmarks: { en: 'Famous and historic places', hi: 'प्रसिद्ध और ऐतिहासिक स्थल' },
  zoomIn: { en: 'Zoom in', hi: 'बड़ा करें' },
  zoomOut: { en: 'Zoom out', hi: 'छोटा करें' },
  zoomReset: { en: 'Show all of India', hi: 'पूरा भारत दिखाएं' },
  openState: { en: 'Open state page', hi: 'राज्य का पेज खोलें' },
  close: { en: 'Close', hi: 'बंद करें' },
  mapLoading: { en: 'Loading map…', hi: 'नक्शा लोड हो रहा है…' },
  mapSource: {
    en: 'Map data: udit-001/india-maps-data. Boundaries to be checked against Survey of India before launch.',
    hi: 'नक्शे का डेटा: udit-001/india-maps-data। लॉन्च से पहले सीमाओं की जांच भारतीय सर्वेक्षण विभाग के नक्शे से की जाएगी।',
  },
  mapHintFull: {
    en: 'Zoom with + and −, pinch, or Ctrl + scroll, then drag to move. Zoom in to see districts and towns, and further for famous places. Tap a dot for the story, or a state for its page.',
    hi: '+ और − बटन, पिंच या Ctrl + स्क्रॉल से ज़ूम करें, फिर खींचकर खिसकाएं। ज़िले और क़स्बे देखने के लिए ज़ूम करें, प्रसिद्ध स्थलों के लिए और ज़ूम करें। ख़बर के लिए बिंदु पर, राज्य के पेज के लिए राज्य पर टैप करें।',
  },
  topTitle: { en: 'Top 10 today', hi: 'आज की 10 बड़ी ख़बरें' },
  national: { en: 'National', hi: 'राष्ट्रीय' },
  updated: { en: 'Updated', hi: 'अपडेट' },
  readSource: { en: 'Read at source', hi: 'स्रोत पर पढ़ें' },
  share: { en: 'Share on WhatsApp', hi: 'व्हाट्सऐप पर भेजें' },
  outlets: { en: 'outlets reported this', hi: 'स्रोतों ने यह ख़बर दी' },
  unconfirmed: { en: 'Unconfirmed: only one source so far', hi: 'पुष्टि नहीं: अभी केवल एक स्रोत' },

  marketTitle: { en: 'Market today', hi: 'आज का बाज़ार' },
  marketWhy: { en: 'Why the market moved', hi: 'बाज़ार क्यों बदला' },
  marketEvents: { en: 'Coming up', hi: 'आगे क्या है' },
  marketDisclaimer: {
    en: 'We explain the news only. This is not investment advice. We do not show share prices.',
    hi: 'हम केवल ख़बर समझाते हैं। यह निवेश की सलाह नहीं है। हम शेयरों के भाव नहीं दिखाते।',
  },

  back: { en: '← All India', hi: '← पूरा भारत' },
  stateNoStories: { en: 'No stories for this state today.', hi: 'आज इस राज्य की कोई ख़बर नहीं।' },
  stateAlerts: { en: 'Warnings for this state', hi: 'इस राज्य के लिए चेतावनियां' },
  stateNews: { en: 'News', hi: 'ख़बरें' },
  stateKindState: { en: 'State', hi: 'राज्य' },
  stateKindUt: { en: 'Union territory', hi: 'केंद्र शासित प्रदेश' },
  notFound: { en: 'Page not found.', hi: 'पेज नहीं मिला।' },

  searchTitle: { en: 'Search results for', hi: 'इसके लिए नतीजे:' },
  searchNone: { en: 'No stories match your search.', hi: 'आपकी खोज से कोई ख़बर नहीं मिली।' },

  footerSources: { en: 'Sources', hi: 'स्रोत' },
  footerCorrections: { en: 'Corrections', hi: 'सुधार' },
  footerPrivacy: { en: 'Privacy policy', hi: 'निजता नीति' },
  footerContact: { en: 'Contact', hi: 'संपर्क' },
  footerNote: {
    en: 'Every story links to its source. We never copy articles or photos.',
    hi: 'हर ख़बर के साथ उसका स्रोत है। हम लेख या तस्वीरें कॉपी नहीं करते।',
  },
  dataAsOf: { en: 'Data as of', hi: 'डेटा का समय' },

  // Weather layer
  layerWeatherName: { en: 'Weather', hi: 'मौसम' },
  wxClear: { en: 'Clear sky', hi: 'साफ़ आसमान' },
  wxPartly: { en: 'Partly cloudy', hi: 'आंशिक बादल' },
  wxCloudy: { en: 'Cloudy', hi: 'बादल' },
  wxHaze: { en: 'Haze', hi: 'धुंध' },
  wxFog: { en: 'Fog', hi: 'कोहरा' },
  wxRain: { en: 'Rain', hi: 'बारिश' },
  wxThunder: { en: 'Thunderstorm', hi: 'आंधी-तूफ़ान' },
  wxSnow: { en: 'Snow', hi: 'बर्फ़बारी' },
  wxHighLow: { en: 'High / low', hi: 'अधिकतम / न्यूनतम' },
  wxRain6h: { en: 'Rain, next 6 hours', hi: 'बारिश, अगले 6 घंटे' },
  wxNoRain: { en: 'None expected', hi: 'उम्मीद नहीं' },
  wxHumidity: { en: 'Humidity', hi: 'नमी' },
  wxWind: { en: 'Wind', hi: 'हवा' },
  wxZoomHint: { en: 'Zoom in to see the weather of every district; tap a district for details.', hi: 'हर ज़िले का मौसम देखने के लिए ज़ूम करें; पूरी जानकारी के लिए ज़िले पर टैप करें।' },
  wxKmh: { en: 'km/h', hi: 'किमी/घंटा' },
  wxFrom: { en: 'from', hi: 'दिशा' },
  wxDistrictOf: { en: 'District', hi: 'ज़िला' },
  wxOld: { en: 'Old data: not updated for over 3 hours', hi: 'पुराना डेटा: 3 घंटे से ज़्यादा से अपडेट नहीं' },
  wxLoadError: { en: 'Weather could not be loaded.', hi: 'मौसम लोड नहीं हो सका।' },
  wxLegend: { en: 'Weather badge edge:', hi: 'मौसम बैज का किनारा:' },
  wxCold: { en: 'cold (below 10°)', hi: 'ठंडा (10° से कम)' },
  wxMild: { en: 'pleasant', hi: 'सुहावना' },
  wxWarm: { en: 'warm (28°+)', hi: 'गर्म (28°+)' },
  wxHot: { en: 'hot (35°+)', hi: 'बहुत गर्म (35°+)' },
  wxWarnYellow: { en: 'Yellow: be aware', hi: 'पीला: सतर्क रहें' },
  wxWarnOrange: { en: 'Orange: be prepared', hi: 'नारंगी: तैयार रहें' },
  wxWarnRed: { en: 'Red: take action', hi: 'लाल: कदम उठाएं' },
  wxWarnLegend: { en: 'Official weather warnings by district:', hi: 'ज़िलेवार आधिकारिक मौसम चेतावनियां:' },
  wxWarnTitle: { en: 'Weather warning', hi: 'मौसम चेतावनी' },
  wxValidFrom: { en: 'From', hi: 'कब से' },
  wxEnglishOnly: { en: 'Issued in English only.', hi: 'केवल अंग्रेज़ी में जारी।' },
  wxOfficialLink: { en: 'Official warning', hi: 'आधिकारिक चेतावनी' },
  wxWarnCount: { en: 'active warnings', hi: 'चेतावनियां जारी' },
  wxHindiOnly: { en: 'Issued in Hindi only.', hi: 'केवल हिंदी में जारी।' },
  wxSeverity: { en: 'Severity (as issued)', hi: 'गंभीरता (जैसी जारी हुई)' },
  wxArea: { en: 'Area', hi: 'क्षेत्र' },
  wxWarnNoColour: { en: 'Official warning (see severity in card)', hi: 'आधिकारिक चेतावनी (गंभीरता कार्ड में)' },

  // ---- Ports layer (portsLayer.ts)
  portsName: { en: 'Ports', hi: 'बंदरगाह' },
  portsLegend: { en: 'Ports:', hi: 'बंदरगाह:' },
  portMajor: { en: 'Major port', hi: 'महापत्तन (मेजर पोर्ट)' },
  portMinor: { en: 'Other seaport', hi: 'अन्य बंदरगाह' },
  portOther: { en: 'Harbour or fishing harbour', hi: 'हार्बर या मछली पकड़ने का बंदरगाह' },
  portsZoomHint: { en: 'Zoom in to see more ports and their names; tap a port for details.', hi: 'और बंदरगाह व उनके नाम देखने के लिए ज़ूम करें; पूरी जानकारी के लिए बंदरगाह पर टैप करें।' },
  portAuthority: { en: 'Run by', hi: 'संचालन' },
  portOperator: { en: 'Operator (OpenStreetMap)', hi: 'संचालक (OpenStreetMap)' },
  portState: { en: 'State', hi: 'राज्य' },
  portLocode: { en: 'UN port code', hi: 'UN पोर्ट कोड' },
  portOsmName: { en: 'Name on OpenStreetMap', hi: 'OpenStreetMap पर नाम' },
  portVia: { en: 'Marker placed at a named terminal inside this port (the map data has no point for the port as a whole).', hi: 'निशान इस बंदरगाह के अंदर के एक टर्मिनल पर है (नक्शे के डेटा में पूरे बंदरगाह का अलग बिंदु नहीं है)।' },
  portMajorNote: { en: 'One of India’s 12 operational major ports (Ministry of Ports, Shipping and Waterways).', hi: 'भारत के 12 चालू महापत्तनों में से एक (पत्तन, पोत परिवहन और जलमार्ग मंत्रालय)।' },
  portEnglishName: { en: '', hi: 'नाम केवल अंग्रेज़ी में उपलब्ध।' },
  portOnOsm: { en: 'See on OpenStreetMap', hi: 'OpenStreetMap पर देखें' },
  portMinistry: { en: 'Ministry: major ports', hi: 'मंत्रालय: महापत्तन' },
  portsFixed: { en: 'Fixed locations, not live ship traffic.', hi: 'स्थायी जगहें, जहाज़ों की लाइव आवाजाही नहीं।' },
  portsLoadError: { en: 'Could not load the ports. Please try again.', hi: 'बंदरगाह लोड नहीं हो सके। कृपया फिर कोशिश करें।' },

  loadError: { en: 'Could not load the news. Please try again.', hi: 'ख़बरें लोड नहीं हो सकीं। कृपया फिर कोशिश करें।' },
} satisfies Record<string, Bilingual>;

export type StringKey = keyof typeof STRINGS;

const TOPICS: Record<Topic, Bilingual> = {
  weather: { en: 'Weather', hi: 'मौसम' },
  economy: { en: 'Economy', hi: 'अर्थव्यवस्था' },
  education: { en: 'Education', hi: 'शिक्षा' },
  transport: { en: 'Transport', hi: 'परिवहन' },
  technology: { en: 'Technology', hi: 'टेक्नोलॉजी' },
  sports: { en: 'Sports', hi: 'खेल' },
  energy: { en: 'Energy', hi: 'ऊर्जा' },
  agriculture: { en: 'Farming', hi: 'खेती' },
  environment: { en: 'Environment', hi: 'पर्यावरण' },
  health: { en: 'Health', hi: 'स्वास्थ्य' },
  culture: { en: 'Culture', hi: 'संस्कृति' },
  politics: { en: 'Politics', hi: 'राजनीति' },
  general: { en: 'News', hi: 'ख़बर' },
};

export function t(key: StringKey, lang: Lang): string {
  return STRINGS[key][lang];
}

export function topicName(topic: Topic, lang: Lang): string {
  return TOPICS[topic]?.[lang] ?? topic;
}

/** Pick the right language from a bilingual value. */
export function pick(value: Bilingual, lang: Lang): string {
  return value[lang] || value.en;
}
