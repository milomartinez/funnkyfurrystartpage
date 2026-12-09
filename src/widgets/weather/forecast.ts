/**
 * Weather Widget rules (spec §2.2, ADR 0003): Open-Meteo requests and answers, read
 * defensively; settings; what to show now. Pure: no fetching, no DOM.
 *
 * Open-Meteo is asked for times in the city's own time zone (`timezone=auto`), as
 * "YYYY-MM-DDTHH:MM" strings without an offset, plus that zone's UTC offset. "Now in
 * the city" is worked out the same way, so all comparisons are between such strings.
 */

export interface City {
  name: string;
  /** Region, e.g. "Bavaria". */
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
}

export type Units = 'auto' | 'celsius' | 'fahrenheit';
export type Unit = Exclude<Units, 'auto'>;

export interface WeatherSettings {
  /** No city yet: the Widget shows "Set your city". */
  city?: City;
  units: Units;
}

export interface Hour {
  time: string;
  temperature: number;
  code: number;
  isDay: boolean;
}

export interface Day {
  date: string;
  code: number;
  max: number;
  min: number;
  sunrise: string;
  sunset: string;
}

export interface Forecast {
  utcOffsetSeconds: number;
  current: Hour;
  hours: Hour[];
  days: Day[];
}

/** Forecasts are fetched when the page opens, and reused for this long. */
export const CACHE_MS = 30 * 60 * 1000;

const FORECAST_API = 'https://api.open-meteo.com/v1/forecast';
const GEOCODING_API = 'https://geocoding-api.open-meteo.com/v1/search';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const numbers = (v: unknown) => (Array.isArray(v) ? v : []);

function city(v: unknown): City | undefined {
  if (!isObj(v) || !isStr(v.name) || !v.name.trim() || !isNum(v.latitude) || !isNum(v.longitude)) return undefined;
  const c: City = { name: v.name, latitude: v.latitude, longitude: v.longitude };
  if (isStr(v.admin1) && v.admin1) c.admin1 = v.admin1;
  if (isStr(v.country) && v.country) c.country = v.country;
  return c;
}

/** A Weather Widget's settings from whatever was saved, with defaults for anything missing. */
export function weatherSettings(raw: Record<string, unknown>): WeatherSettings {
  const units = raw.units === 'celsius' || raw.units === 'fahrenheit' ? raw.units : 'auto';
  const c = city(raw.city);
  return c ? { city: c, units } : { units };
}

/** Countries that use °F day to day. */
const FAHRENHEIT_REGIONS = new Set(['US', 'PR', 'GU', 'VI', 'AS', 'MP', 'UM', 'LR', 'MM', 'BS', 'BZ', 'KY', 'PW', 'FM', 'MH']);

/** °C or °F for a language tag like "en-US", from its region (likely region if none). */
export function localeUnit(locale: string): Unit {
  try {
    const region = new Intl.Locale(locale).maximize().region;
    return region && FAHRENHEIT_REGIONS.has(region) ? 'fahrenheit' : 'celsius';
  } catch {
    return 'celsius';
  }
}

export function resolveUnit(units: Units, locale: string): Unit {
  return units === 'auto' ? localeUnit(locale) : units;
}

/** "Berlin, Germany" / "Springfield, Illinois, United States" */
export function cityLabel(c: City, withRegion = false): string {
  return [c.name, withRegion ? c.admin1 : undefined, c.country].filter(Boolean).join(', ');
}

export function forecastUrl(c: City, unit: Unit): string {
  const p = new URLSearchParams({
    latitude: c.latitude.toFixed(4),
    longitude: c.longitude.toFixed(4),
    current: 'temperature_2m,weather_code,is_day',
    hourly: 'temperature_2m,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset',
    timezone: 'auto',
    forecast_days: '2',
    temperature_unit: unit,
  });
  return `${FORECAST_API}?${p}`;
}

export function geocodingUrl(query: string, language: string): string {
  const p = new URLSearchParams({ name: query.trim(), count: '8', language, format: 'json' });
  return `${GEOCODING_API}?${p}`;
}

/** Cities from a geocoding answer; anything malformed is skipped. */
export function parseGeocoding(json: unknown): City[] {
  if (!isObj(json) || !Array.isArray(json.results)) return [];
  return json.results.map(city).filter((c): c is City => c !== undefined);
}

/** A forecast answer, or undefined if it isn't one. Malformed entries are skipped. */
export function parseForecast(json: unknown): Forecast | undefined {
  if (!isObj(json) || !isObj(json.current) || !isObj(json.hourly) || !isObj(json.daily)) return undefined;
  const c = json.current;
  if (!isStr(c.time) || !isNum(c.temperature_2m) || !isNum(c.weather_code)) return undefined;
  const current: Hour = { time: c.time, temperature: c.temperature_2m, code: c.weather_code, isDay: c.is_day !== 0 };

  const h = json.hourly;
  const hTemps = numbers(h.temperature_2m);
  const hCodes = numbers(h.weather_code);
  const hDay = numbers(h.is_day);
  const hours: Hour[] = [];
  numbers(h.time).forEach((time, i) => {
    const temperature = hTemps[i];
    const code = hCodes[i];
    if (isStr(time) && isNum(temperature) && isNum(code)) hours.push({ time, temperature, code, isDay: hDay[i] !== 0 });
  });

  const d = json.daily;
  const days: Day[] = [];
  numbers(d.time).forEach((date, i) => {
    const code = numbers(d.weather_code)[i];
    const max = numbers(d.temperature_2m_max)[i];
    const min = numbers(d.temperature_2m_min)[i];
    const sunrise = numbers(d.sunrise)[i];
    const sunset = numbers(d.sunset)[i];
    if (isStr(date) && isNum(code) && isNum(max) && isNum(min) && isStr(sunrise) && isStr(sunset)) {
      days.push({ date, code, max, min, sunrise, sunset });
    }
  });

  return { utcOffsetSeconds: isNum(json.utc_offset_seconds) ? json.utc_offset_seconds : 0, current, hours, days };
}

/** Now in the city, as "YYYY-MM-DDTHH:MM". */
export function cityNow(f: Forecast, nowMs: number): string {
  return new Date(nowMs + f.utcOffsetSeconds * 1000).toISOString().slice(0, 16);
}

/** The rest of today in the city, hour by hour, starting with the current hour. */
export function hoursLeftToday(f: Forecast, nowMs: number): Hour[] {
  const now = cityNow(f, nowMs);
  const today = now.slice(0, 10);
  const thisHour = now.slice(0, 13);
  return f.hours.filter((h) => h.time.slice(0, 10) === today && h.time.slice(0, 13) >= thisHour);
}

export function today(f: Forecast, nowMs: number): Day | undefined {
  const date = cityNow(f, nowMs).slice(0, 10);
  return f.days.find((d) => d.date === date);
}

export function tomorrow(f: Forecast, nowMs: number): Day | undefined {
  const date = cityNow(f, nowMs).slice(0, 10);
  return f.days.find((d) => d.date > date);
}

const minutes = (localTime: string) => Date.parse(`${localTime}Z`) / 60_000;

/**
 * Where the sun is between sunrise (0) and sunset (1), clamped; `up` is false before
 * sunrise and after sunset.
 */
export function sunPosition(day: Day, localNow: string): { progress: number; up: boolean } {
  const rise = minutes(day.sunrise);
  const set = minutes(day.sunset);
  const now = minutes(localNow);
  if (!(set > rise) || !Number.isFinite(now)) return { progress: 0, up: false };
  const p = (now - rise) / (set - rise);
  return { progress: Math.min(1, Math.max(0, p)), up: p >= 0 && p <= 1 };
}

/** Weather conditions, grouped from WMO weather codes. Each has a message `wx_<kind>`. */
export type WeatherKind =
  | 'clear'
  | 'mostlyClear'
  | 'partlyCloudy'
  | 'overcast'
  | 'fog'
  | 'drizzle'
  | 'freezingRain'
  | 'rain'
  | 'snow'
  | 'showers'
  | 'snowShowers'
  | 'thunderstorm'
  | 'unknown';

export function weatherKind(code: number): WeatherKind {
  if (code === 0) return 'clear';
  if (code === 1) return 'mostlyClear';
  if (code === 2) return 'partlyCloudy';
  if (code === 3) return 'overcast';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 55) return 'drizzle';
  if (code === 56 || code === 57 || code === 66 || code === 67) return 'freezingRain';
  if (code >= 61 && code <= 65) return 'rain';
  if (code >= 71 && code <= 77) return 'snow';
  if (code >= 80 && code <= 82) return 'showers';
  if (code === 85 || code === 86) return 'snowShowers';
  if (code >= 95 && code <= 99) return 'thunderstorm';
  return 'unknown';
}

const ICONS: Record<WeatherKind, [day: string, night: string]> = {
  clear: ['☀️', '🌙'],
  mostlyClear: ['🌤️', '🌙'],
  partlyCloudy: ['⛅', '☁️'],
  overcast: ['☁️', '☁️'],
  fog: ['🌫️', '🌫️'],
  drizzle: ['🌦️', '🌧️'],
  freezingRain: ['🌧️', '🌧️'],
  rain: ['🌧️', '🌧️'],
  snow: ['🌨️', '🌨️'],
  showers: ['🌦️', '🌧️'],
  snowShowers: ['🌨️', '🌨️'],
  thunderstorm: ['⛈️', '⛈️'],
  unknown: ['🌡️', '🌡️'],
};

/** An emoji for the conditions (no image assets, no third-party icons). */
export function weatherIcon(kind: WeatherKind, isDay = true): string {
  return ICONS[kind][isDay ? 0 : 1];
}
