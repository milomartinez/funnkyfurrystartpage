import { describe, expect, it, vi } from 'vitest';

import type { GoogleGetResult } from '@/browser/api';
import { sampleGoogleApi } from '@/browser/preview-data';
import { addDays, CACHE_MS, startOfDay } from './calendar';
import { createCalendarClient } from './googleCalendar';

vi.mock('@/browser', () => import('@/browser/preview'));

const NOW = new Date(2026, 11, 10, 12).getTime();
const today = startOfDay(NOW);
const range = { start: addDays(today, -3), end: addDays(today, 4) };

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
  };
}

function setup(answer?: (url: string) => GoogleGetResult) {
  const sample = sampleGoogleApi(NOW);
  const get = vi.fn(async (_config: unknown, url: string): Promise<GoogleGetResult> =>
    answer ? answer(url) : { ok: true, json: sample(url) },
  );
  let now = NOW;
  const cache = memoryStorage();
  const client = createCalendarClient({ google: { get }, cache, now: () => now });
  return { client, get, cache, later: (ms: number) => (now += ms) };
}

describe('Google Calendar client', () => {
  it('fetches the calendars and the events of those selected in Google', async () => {
    const { client, get } = setup();
    const r = await client.load(undefined, range);
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.data.calendars.map((c) => c.id)).toEqual(['me@example.com', 'work@example.com', 'holidays@example.com']);
    expect(new Set(r.data.events.map((e) => e.calendarId))).toEqual(new Set(['me@example.com', 'work@example.com']));
    expect(get).toHaveBeenCalledTimes(3); // the list, then one per shown calendar
    expect(get.mock.calls[0]![0]).toEqual({
      clientId: expect.any(String),
      scopes: ['https://www.googleapis.com/auth/calendar.readonly'],
    });
  });

  it('only the chosen calendars', async () => {
    const { client } = setup();
    const r = await client.load(['holidays@example.com'], range);
    expect(r.status === 'ok' && r.data.events.map((e) => e.id)).toEqual(['h1']);
  });

  it('reuses a result for a while, then fetches again', async () => {
    const { client, get, later } = setup();
    await client.load(undefined, range);
    await client.load(undefined, range);
    expect(get).toHaveBeenCalledTimes(3);
    later(CACHE_MS);
    await client.load(undefined, range);
    expect(get).toHaveBeenCalledTimes(6);
  });

  it('after a failure shows the last result, marked stale; with none, fails', async () => {
    let up = true;
    const sample = sampleGoogleApi(NOW);
    const { client, later } = setup((url) => (up ? { ok: true, json: sample(url) } : { ok: false, reason: 'failed' }));
    expect(await client.load(undefined, { start: today, end: addDays(today, 1) })).toMatchObject({ status: 'ok' });
    up = false;
    later(CACHE_MS);
    expect(await client.load(undefined, { start: today, end: addDays(today, 1) })).toMatchObject({ status: 'ok', stale: true });
    expect(await client.load(undefined, range)).toEqual({ status: 'failed' });
  });

  it('says when the sign-in is gone, even with a cached result', async () => {
    let signedIn = true;
    const sample = sampleGoogleApi(NOW);
    const { client, later } = setup((url) => (signedIn ? { ok: true, json: sample(url) } : { ok: false, reason: 'signed-out' }));
    await client.load(undefined, range);
    signedIn = false;
    later(CACHE_MS);
    expect(await client.load(undefined, range)).toEqual({ status: 'signed-out' });
    expect(await client.calendars()).toEqual({ status: 'signed-out' });
  });

  it("remembers the account (the primary calendar's id) for renewals", async () => {
    const sample = sampleGoogleApi(NOW);
    const get = vi.fn(async (_c: unknown, url: string): Promise<GoogleGetResult> => ({ ok: true, json: sample(url) }));
    const rememberAccount = vi.fn(async () => undefined);
    const client = createCalendarClient({ google: { get, rememberAccount }, now: () => NOW });
    await client.calendars();
    expect(rememberAccount).toHaveBeenCalledWith('me@example.com');
  });

  it('clearCache forgets only its own entries', async () => {
    const { client, cache, get } = setup();
    cache.setItem('weather:x', '1');
    await client.load(undefined, range);
    client.clearCache();
    expect(cache.length).toBe(1);
    expect(cache.getItem('weather:x')).toBe('1');
    await client.load(undefined, range);
    expect(get).toHaveBeenCalledTimes(6);
  });
});
