/**
 * Reading Google Calendar (ADR 0005): the user's calendars and the events of the days a
 * view shows, through the browser adapter's signed-in requests. Each result is cached
 * for CACHE_MS in localStorage (device-local, like Weather's); if a fetch fails, the
 * last cached result is shown, marked stale. Signing out clears the cache.
 */
import { adapter } from '@/browser';
import type { GoogleApi, GoogleAuthConfig } from '@/browser/api';
import {
  CACHE_MS,
  calendarListUrl,
  eventsUrl,
  parseCalendarList,
  parseEvents,
  shownCalendars,
  type CalendarEvent,
  type CalendarInfo,
  type Day,
} from './calendar';

/**
 * The OAuth client id of the add-on's Google Cloud project ("Web application" type;
 * BUILD.md has the steps). Public by nature: every installed copy carries it. Empty
 * means not set up yet: "Sign in with Google" then says so.
 */
export const GOOGLE_CLIENT_ID = '447787973952-itklbssp636ud3fgvut7jn2uqc40t3rd.apps.googleusercontent.com';

export const GOOGLE_AUTH: GoogleAuthConfig = {
  clientId: GOOGLE_CLIENT_ID,
  scopes: ['https://www.googleapis.com/auth/calendar.readonly'],
};

export interface CalendarData {
  /** All the user's calendars (for colours and the settings list). */
  calendars: CalendarInfo[];
  /** Events of the shown calendars in the range asked for. */
  events: CalendarEvent[];
}

export type CalendarResult =
  | { status: 'ok'; data: CalendarData; fetchedAt: number; stale: boolean }
  | { status: 'signed-out' }
  | { status: 'failed' };

export interface CalendarClient {
  /** The user's calendars, fresh (for the settings). */
  calendars(): Promise<{ status: 'ok'; calendars: CalendarInfo[] } | { status: 'signed-out' | 'failed' }>;
  /** Calendars and the events of `chosen` (see shownCalendars) for days `[start, end)`. */
  load(chosen: string[] | undefined, range: { start: Day; end: Day }): Promise<CalendarResult>;
  /** Forget everything cached (on signing out). */
  clearCache(): void;
}

type Cache = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export interface CalendarClientOptions {
  google?: Pick<GoogleApi, 'get'> & Partial<Pick<GoogleApi, 'rememberAccount'>>;
  cache?: Cache;
  now?: () => number;
}

const PREFIX = 'calendar:';
const cacheKey = (chosen: string[] | undefined, range: { start: Day; end: Day }) =>
  `${PREFIX}${range.start}-${range.end}:${chosen ? JSON.stringify(chosen) : '*'}`;

interface CacheEntry {
  fetchedAt: number;
  data: CalendarData;
}

export function createCalendarClient(options: CalendarClientOptions = {}): CalendarClient {
  const google = options.google ?? adapter.google;
  const cache = options.cache;
  const now = options.now ?? Date.now;

  function readCache(key: string): CacheEntry | undefined {
    try {
      const e = JSON.parse(cache?.getItem(key) ?? 'null') as CacheEntry | null;
      return e && typeof e.fetchedAt === 'number' && Array.isArray(e.data?.calendars) && Array.isArray(e.data?.events)
        ? e
        : undefined;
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

  async function fetchCalendars() {
    const r = await google.get(GOOGLE_AUTH, calendarListUrl());
    if (!r.ok) return { status: r.reason };
    const calendars = parseCalendarList(r.json);
    // The primary calendar's id is the account's email: renewals name it (ADR 0005).
    const account = calendars.find((c) => c.primary)?.id;
    if (account) void google.rememberAccount?.(account).catch(() => undefined);
    return { status: 'ok' as const, calendars };
  }

  return {
    calendars: fetchCalendars,

    async load(chosen, range) {
      const key = cacheKey(chosen, range);
      const cached = readCache(key);
      if (cached && now() - cached.fetchedAt < CACHE_MS) return { status: 'ok', ...cached, stale: false };
      const fallback = (): CalendarResult => (cached ? { status: 'ok', ...cached, stale: true } : { status: 'failed' });

      const list = await fetchCalendars();
      if (list.status === 'signed-out') return list;
      if (list.status !== 'ok') return fallback();

      const shown = shownCalendars(list.calendars, chosen);
      const results = await Promise.all(shown.map((c) => google.get(GOOGLE_AUTH, eventsUrl(c.id, range.start, range.end))));
      if (results.some((r) => !r.ok && r.reason === 'signed-out')) return { status: 'signed-out' };
      if (results.some((r) => !r.ok)) return fallback();

      const events = results.flatMap((r, i) => (r.ok ? parseEvents(r.json, shown[i]!.id) : []));
      const entry: CacheEntry = { fetchedAt: now(), data: { calendars: list.calendars, events } };
      writeCache(key, entry);
      return { status: 'ok', ...entry, stale: false };
    },

    clearCache() {
      if (!cache) return;
      const keys: string[] = [];
      for (let i = 0; i < cache.length; i++) {
        const k = cache.key(i);
        if (k?.startsWith(PREFIX)) keys.push(k);
      }
      keys.forEach((k) => cache.removeItem(k));
    },
  };
}

let shared: CalendarClient | undefined;

/** The page's client (the browser's Google sign-in, localStorage cache). */
export function calendarClient(): CalendarClient {
  shared ??= createCalendarClient({ cache: globalThis.localStorage });
  return shared;
}
