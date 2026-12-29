// Shapes of the JSON files in public/data/.
// The future pipeline must write files in exactly these shapes.

export type Lang = 'en' | 'hi';

/** Text in both languages. */
export interface Bilingual {
  en: string;
  hi: string;
}

/** A state or union territory code (see states.ts), or "national". */
export type StateCode = string;

export type Topic =
  | 'weather'
  | 'economy'
  /** Company and industry news: plants, investment, results, closures, big orders. */
  | 'business'
  | 'education'
  | 'transport'
  | 'technology'
  | 'sports'
  | 'energy'
  | 'agriculture'
  | 'environment'
  | 'health'
  | 'culture'
  | 'politics'
  /** Checks of claims spreading online, from fact checkers (Factly, Alt News, BOOM). */
  | 'factcheck'
  /** Real stories whose topic is not clear from the words. */
  | 'general';

export interface Story {
  id: string;
  /** 1 = most important today. */
  rank: number;
  state: StateCode;
  topic: Topic;
  headline: Bilingual;
  summary: Bilingual;
  source: { name: string; url: string };
  /** How many outlets reported this event (grouped into one card). */
  outlets: number;
  /** False until a second source confirms the story. */
  confirmed: boolean;
  updatedAt: string;
  /** Where it happened, for the dot on the map. Optional. */
  place?: { name: Bilingual; lat: number; lon: number };
  /**
   * The one language the source wrote it in. Real stories are shown exactly as the
   * source wrote them (never translated), so `headline.en` and `headline.hi` hold the
   * same text and the card says "In Hindi" / "In English" when it differs from the page.
   * Missing on SAMPLE stories, which are written in both languages.
   */
  lang?: Lang;
  /** "official" = government body; "outlet" = news organisation. */
  sourceKind?: 'official' | 'outlet';
  /** Which feed it came from (see `sources` in stories.json). */
  sourceId?: string;
  /**
   * Same key on the English and Hindi versions of one story, both written by the source
   * itself (PARI publishes its own translations). Pages show only the version in the
   * page's language when both are there (lib/storyOrder.ts `onePerTwin`).
   */
  twin?: string;
  /** Who wrote it, exactly as the source credits them (PARI's licence asks for this). */
  byline?: string;
  /** The licence the source shares it under, shown with a link (e.g. CC BY-NC-ND 4.0). */
  licence?: { name: string; url: string };
}

/** A news source listed in stories.json, with the page where its terms were checked. */
export interface NewsSource {
  id: string;
  name: string;
  url: string;
  terms: string;
  kind: 'official' | 'outlet';
  lang: Lang;
  /** Set when the source shares its stories under a licence that must be named (PARI). */
  licence?: { name: string; url: string };
}

export interface Alert {
  id: string;
  severity: 'watch' | 'warning' | 'severe';
  states: StateCode[];
  issuedBy: string;
  /** Shown exactly as issued. Never rewritten. */
  text: Bilingual;
  issuedAt: string;
  expiresAt: string;
}

export interface MarketEvent {
  date: string;
  title: Bilingual;
}

export interface MarketData {
  sample: boolean;
  generatedAt: string;
  why: Bilingual[];
  events: MarketEvent[];
}

export interface AppData {
  /** True while anything on the page is SAMPLE (news or market): shows the test strip. */
  sample: boolean;
  /** True only when the news stories themselves are SAMPLE: shows SAMPLE on story cards. */
  storiesSample: boolean;
  generatedAt: string;
  stories: Story[];
  /** News sources with their terms pages (real news only). */
  newsSources: NewsSource[];
  alerts: Alert[];
  market: MarketData;
}

/** Sky condition for a weather badge. */
export type WeatherCondition = 'clear' | 'partly' | 'cloudy' | 'haze' | 'fog' | 'rain' | 'thunder' | 'snow';

export interface CityWeather {
  name: Bilingual;
  lat: number;
  lon: number;
  /** 0 = national capital, 1 = state/UT capital, 2 = big city (shown when zoomed in), 3 = district (zoomed in further). */
  tier: 0 | 1 | 2 | 3;
  /** Line under the name in the card, e.g. "District · Uttar Pradesh". */
  place?: string;
  /** Temperature now, °C. */
  tempC: number;
  minC: number;
  maxC: number;
  condition: WeatherCondition;
  /** Rain expected in the next 6 hours, mm (MET Norway gives an amount, not a chance, for India). */
  rainMm: number;
  /** Relative humidity, 0–100. */
  humidity: number;
  /** Wind speed, km/h. */
  windKph?: number;
  /** Where the wind comes from: N, NE, E, SE, S, SW, W, NW. */
  windDir?: string;
  /** Rain expected in the next 24 hours, mm (worked out by us from MET Norway's forecast). */
  rain24Mm?: number;
  /** "Feels like" °C: heat index when hot and humid, wind chill when cold and windy (worked out by us). */
  feelsC?: number;
  /** Next 24 hours in 3-hour steps (worked out by us). */
  hourly?: HourStep[];
  /** Where the wind comes from, degrees (0 = north). */
  windDeg?: number;
  /** Highest clear-sky UV index in the next 24 hours (MET Norway; not adjusted for cloud). */
  uv?: number | null;
  /** 3-day outlook for WeatherData.outlookDays (null where the forecast has no hours for that day). */
  days?: (DayOutlook | null)[];
}

/** One day of the outlook: [low °C, high °C, total rain mm, afternoon sky]. */
export type DayOutlook = [minC: number, maxC: number, rainMm: number, condition: WeatherCondition];

/** One district's weather: [state code, district name as in india-districts.json, tempC, minC, maxC, condition, rainMm (next 6 h), humidity, windKph, windDir]. */
export type DistrictWeatherRow = [st: string, district: string, tempC: number, minC: number, maxC: number, condition: WeatherCondition, rainMm: number, humidity: number, windKph: number, windDir: string, rain24Mm?: number, days?: (DayOutlook | null)[], feelsC?: number, hourly?: HourStep[], windDeg?: number, uv?: number | null];

/** [IST hour 0–23, temperature °C, rain in the 3 hours from then, mm] */
export type HourStep = [hour: number, tempC: number, rainMm: number];

/** public/data/weather.json */
export interface WeatherData {
  sample: boolean;
  generatedAt: string;
  /** Where the numbers come from. Always shown with the data. */
  source: { name: string; url: string };
  /** Required credit line, shown in the card and under the map (e.g. "Data from MET Norway, CC BY 4.0"). */
  credit?: string;
  /** Set when high/low are worked out by us from the hourly forecast (a "derived product" in MET Norway's terms). */
  highLowNote?: string;
  cities: CityWeather[];
  /** Official district warnings. Optional: older files may not have them. */
  warnings?: WeatherWarning[];
  /** The warnings can come from a different place than the city numbers. */
  warningsSample?: boolean;
  warningsSource?: { name: string; url: string };
  warningsUpdatedAt?: string;
  /** The IST dates (YYYY-MM-DD) of the 3-day outlook in each place's `days`. */
  outlookDays?: string[];
  /** Weather for every map district (same source and time as the cities). */
  districts?: DistrictWeatherRow[];
  /** Visibility now at main airports, from METAR reports (a different source and time). */
  airports?: AirportReport[];
  airportsSource?: { name: string; url: string };
  airportsUpdatedAt?: string;
}

export type AirportWx = 'fog' | 'mist' | 'haze' | 'smoke' | 'dust' | 'rain' | 'thunder' | 'none';
export interface AirportReport {
  id: string;
  name: Bilingual;
  /** Visibility, metres (9999 = 10 km or more). */
  visM: number;
  wx: AirportWx;
  /** The METAR weather code as reported, e.g. "BCFG BR". */
  wxCode: string;
  /** Time of the report (ISO, UTC). */
  obs: string;
  /** The raw METAR. */
  raw: string;
}

/** IMD colour code: yellow = be aware, orange = be prepared, red = take action. */
export type WarningLevel = 'yellow' | 'orange' | 'red';

/** Text as issued. Either language may be missing: we never translate it ourselves. */
export interface IssuedText {
  en?: string;
  hi?: string;
}

/** An official weather warning for some districts. Shown exactly as issued, never rewritten. */
export interface WeatherWarning {
  id: string;
  /**
   * IMD colour, only when the issuer gives it (or for SAMPLE data).
   * Real SACHET alerts give a severity word instead, and the official matching
   * of words to colours is not confirmed yet, so they have no level.
   */
  level?: WarningLevel;
  /** Severity word exactly as issued (CAP: Extreme, Severe, Moderate, Minor). */
  severity?: string;
  /** Name of the hazard as issued. */
  event: IssuedText;
  /** Main warning line (CAP headline) as issued. */
  text: IssuedText;
  /** Extra details and safety advice as issued, if any. */
  description?: IssuedText;
  instruction?: IssuedText;
  /** Who issued it, for example "IMD Chandigarh, via Haryana SDMA". */
  issuedBy: string;
  /** Link to the official warning. */
  url: string;
  issuedAt: string;
  validFrom: string;
  /** After this time the warning is never shown. */
  expiresAt: string;
  /** Area as the issuer described it, for example "4 districts of Haryana". */
  areaDesc?: string;
  /** [state code, district name] as in india-districts.json. */
  districts: [state: string, district: string][];
  /** Names of named districts that our map cannot shade yet (created after 2011). */
  unmappedDistricts?: string[];
}
