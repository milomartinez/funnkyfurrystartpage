/**
 * Fetching from Open-Meteo (ADR 0003): directly from the page (it allows cross-origin
 * requests), only when the page opens, with each forecast cached for CACHE_MS. If a
 * fetch fails, the last cached forecast is shown, marked stale.
 *
 * Cached in localStorage (device-local, like the layout); only the chosen city's
 * coordinates are ever sent.
 */
import {
  CACHE_MS,
  forecastUrl,
  geocodingUrl,
  parseForecast,
  parseGeocoding,
  type City,
  type Forecast,
  type Unit,
} from './forecast';

export interface ForecastResult {
  forecast: Forecast;
  fetchedAt: number;
  /** From the cache after a failed fetch: may be out of date. */
  stale: boolean;
}

export interface WeatherClient {
  /** The forecast for a city, from the cache if fresh. Rejects if there's none at all. */
  forecast(city: City, unit: Unit): Promise<ForecastResult>;
  /** Cities matching a name, in `language`. */
  geocode(query: string, language: string): Promise<City[]>;
}

interface CacheEntry {
  fetchedAt: number;
  json: unknown;
}

export interface WeatherClientOptions {
  fetch?: typeof fetch;
  cache?: Pick<Storage, 'getItem' | 'setItem'>;
  now?: () => number;
}

const cacheKey = (c: City, unit: Unit) => `weather:${c.latitude.toFixed(3)},${c.longitude.toFixed(3)},${unit}`;

async function getJson(fetchFn: typeof fetch, url: string): Promise<unknown> {
  const res = await fetchFn(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export function createWeatherClient(options: WeatherClientOptions = {}): WeatherClient {
  const fetchFn = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const cache = options.cache;
  const now = options.now ?? Date.now;

  function readCache(key: string): (CacheEntry & { forecast: Forecast }) | undefined {
    try {
      const entry = JSON.parse(cache?.getItem(key) ?? 'null') as CacheEntry | null;
      const forecast = entry && typeof entry.fetchedAt === 'number' ? parseForecast(entry.json) : undefined;
      return entry && forecast ? { ...entry, forecast } : undefined;
    } catch {
      return undefined;
    }
  }

  function writeCache(key: string, entry: CacheEntry) {
    try {
      cache?.setItem(key, JSON.stringify(entry));
    } catch {
      // Storage full or unavailable: just don't cache.
    }
  }

  return {
    async forecast(city, unit) {
      const key = cacheKey(city, unit);
      const cached = readCache(key);
      if (cached && now() - cached.fetchedAt < CACHE_MS) {
        return { forecast: cached.forecast, fetchedAt: cached.fetchedAt, stale: false };
      }
      try {
        const json = await getJson(fetchFn, forecastUrl(city, unit));
        const forecast = parseForecast(json);
        if (!forecast) throw new Error('Not a forecast');
        const fetchedAt = now();
        writeCache(key, { fetchedAt, json });
        return { forecast, fetchedAt, stale: false };
      } catch (error) {
        if (cached) return { forecast: cached.forecast, fetchedAt: cached.fetchedAt, stale: true };
        throw error;
      }
    },

    async geocode(query, language) {
      if (!query.trim()) return [];
      return parseGeocoding(await getJson(fetchFn, geocodingUrl(query, language)));
    },
  };
}

let shared: WeatherClient | undefined;

/** The page's client (real fetch, localStorage cache). */
export function weatherClient(): WeatherClient {
  shared ??= createWeatherClient({ cache: globalThis.localStorage });
  return shared;
}
