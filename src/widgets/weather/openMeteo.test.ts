import { describe, expect, it, vi } from 'vitest';

import { BERLIN, forecastJson, geocodingJson } from './forecast.fixture';
import { createWeatherClient } from './openMeteo';

function memoryCache() {
  const items = new Map<string, string>();
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), items };
}
const ok = (json: unknown) => Promise.resolve(new Response(JSON.stringify(json), { status: 200 }));

describe('weather client', () => {
  it('fetches once, then uses the cache for 30 minutes', async () => {
    let now = 1_000_000;
    const fetch = vi.fn(() => ok(forecastJson()));
    const client = createWeatherClient({ fetch, cache: memoryCache(), now: () => now });
    const first = await client.forecast(BERLIN, 'celsius');
    expect(first.stale).toBe(false);
    expect(first.forecast.current.temperature).toBe(21.2);
    now += 29 * 60_000;
    await client.forecast(BERLIN, 'celsius');
    expect(fetch).toHaveBeenCalledTimes(1);
    now += 2 * 60_000;
    await client.forecast(BERLIN, 'celsius');
    expect(fetch).toHaveBeenCalledTimes(2);
    await client.forecast(BERLIN, 'fahrenheit'); // another unit is another forecast
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('shows the last forecast, marked stale, when fetching fails', async () => {
    let now = 0;
    let fail = false;
    const fetch = vi.fn(() => (fail ? Promise.reject(new Error('offline')) : ok(forecastJson())));
    const client = createWeatherClient({ fetch, cache: memoryCache(), now: () => now });
    await client.forecast(BERLIN, 'celsius');
    fail = true;
    now += 60 * 60_000;
    const r = await client.forecast(BERLIN, 'celsius');
    expect(r.stale).toBe(true);
    expect(r.fetchedAt).toBe(0);
  });

  it('fails when there is nothing cached, or the answer is not a forecast', async () => {
    const offline = createWeatherClient({ fetch: () => Promise.reject(new Error('offline')), cache: memoryCache() });
    await expect(offline.forecast(BERLIN, 'celsius')).rejects.toThrow('offline');
    const http = createWeatherClient({ fetch: () => Promise.resolve(new Response('', { status: 500 })), cache: memoryCache() });
    await expect(http.forecast(BERLIN, 'celsius')).rejects.toThrow('HTTP 500');
    const junk = createWeatherClient({ fetch: () => ok({ hello: 1 }), cache: memoryCache() });
    await expect(junk.forecast(BERLIN, 'celsius')).rejects.toThrow('Not a forecast');
  });

  it('ignores a broken cache entry', async () => {
    const cache = memoryCache();
    cache.items.set('weather:52.524,13.411,celsius', '{not json');
    const fetch = vi.fn(() => ok(forecastJson()));
    await createWeatherClient({ fetch, cache }).forecast(BERLIN, 'celsius');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('looks up cities, sending no cookies or referrer', async () => {
    const fetch = vi.fn((_url: string, _init?: RequestInit) => ok(geocodingJson()));
    const cities = await createWeatherClient({ fetch: fetch as unknown as typeof globalThis.fetch }).geocode('Berlin', 'en');
    expect(cities).toHaveLength(2);
    expect(fetch.mock.calls[0]?.[1]).toEqual({ credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(await createWeatherClient({ fetch: fetch as unknown as typeof globalThis.fetch }).geocode('  ', 'en')).toEqual([]);
  });
});
