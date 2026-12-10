/**
 * Browser adapter: the only place that touches browser-specific APIs.
 * Everything else imports from here, so other browsers can be supported later
 * by changing this module only (see spec §3.2).
 * Preview mode swaps this module for ./preview.ts, which must export the same names.
 */
import browser, { type Bookmarks } from 'webextension-polyfill';

import type { BookmarkNode } from '@/core/bookmarks';
import { readIconCache } from '@/core/site-icon-cache';
import { siteAccessPatterns } from '@/core/site-icon';
import type messages from '../_locales/en/messages.json';
import type { BrowserAdapter, GoogleAuthConfig, GoogleGetResult, ReleaseAccess } from './api';

export { browser };
export type { BrowserAdapter };

/** A key of `_locales/en/messages.json`; English is the source of truth for keys. */
export type MessageKey = keyof typeof messages;

/** Localized string for `key`, with optional placeholder substitutions. */
export function t(key: MessageKey, substitutions?: string | string[]): string {
  return browser.i18n.getMessage(key, substitutions);
}

/** UI language and text direction, for `<html lang dir>`. */
export function uiLocale(): { lang: string; dir: 'ltr' | 'rtl' } {
  const lang = browser.i18n.getUILanguage();
  const dir = browser.i18n.getMessage('@@bidi_dir') === 'rtl' ? 'rtl' : 'ltr';
  return { lang, dir };
}

const STORAGE_KEY = 'startPage';
const ICON_CACHE_KEY = 'startPage:siteIcons';

function toNode(n: Bookmarks.BookmarkTreeNode): BookmarkNode {
  const node: BookmarkNode = { id: n.id, title: n.title };
  if (n.url !== undefined) node.url = n.url;
  if (n.type !== undefined) node.type = n.type;
  if (n.children) node.children = n.children.map(toNode);
  return node;
}

/** Site requests carry no cookies or referrer, and give up after a while. */
const QUIET: RequestInit = { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow' };
const TIMEOUT_MS = 10_000;

async function quietFetch(url: string): Promise<Response | undefined> {
  try {
    const res = await fetch(url, { ...QUIET, signal: AbortSignal.timeout(TIMEOUT_MS) });
    return res.ok ? res : undefined;
  } catch {
    return undefined;
  }
}

// Google sign-in (ADR 0005): OAuth's token flow through browser.identity, because an
// extension can't keep a client secret. Tokens last about an hour and come with no
// refresh token. Renewal runs the same flow without a window (prompt=none).
const GOOGLE_KEY = 'startPage:google';

interface GoogleToken {
  accessToken: string;
  /** Epoch ms, a minute early so a request never starts with a token about to run out. */
  expiresAt: number;
}

function readGoogleToken(value: unknown): GoogleToken | undefined {
  const v = value as Partial<GoogleToken> | undefined;
  return v && typeof v.accessToken === 'string' && typeof v.expiresAt === 'number'
    ? { accessToken: v.accessToken, expiresAt: v.expiresAt }
    : undefined;
}

async function loadGoogleToken(): Promise<GoogleToken | undefined> {
  return readGoogleToken((await browser.storage.local.get(GOOGLE_KEY))[GOOGLE_KEY]);
}

/** Runs Google's sign-in; without `interactive` it fails instead of showing anything. */
async function authorizeGoogle(
  config: GoogleAuthConfig,
  interactive: boolean,
): Promise<GoogleToken | 'cancelled' | 'failed'> {
  const state = crypto.randomUUID();
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: config.clientId,
    response_type: 'token',
    redirect_uri: browser.identity.getRedirectURL(),
    scope: config.scopes.join(' '),
    state,
    include_granted_scopes: 'true',
    ...(interactive ? {} : { prompt: 'none' }),
  }).toString();
  let redirect: string;
  try {
    redirect = await browser.identity.launchWebAuthFlow({ url: url.href, interactive });
  } catch {
    return interactive ? 'cancelled' : 'failed'; // window closed, or it needed the user
  }
  const p = new URLSearchParams(new URL(redirect).hash.slice(1));
  if (p.get('error') === 'access_denied') return 'cancelled';
  const accessToken = p.get('access_token');
  if (p.get('state') !== state || !accessToken) return 'failed';
  const seconds = Number(p.get('expires_in')) || 3600;
  return { accessToken, expiresAt: Date.now() + (seconds - 60) * 1000 };
}

/** One renewal at a time, shared by every Widget on the page. */
let renewing: Promise<GoogleToken | undefined> | undefined;
function renewGoogleToken(config: GoogleAuthConfig): Promise<GoogleToken | undefined> {
  renewing ??= (async () => {
    const token = await authorizeGoogle(config, false);
    if (typeof token === 'object') {
      await browser.storage.local.set({ [GOOGLE_KEY]: token });
      return token;
    }
    await browser.storage.local.remove(GOOGLE_KEY); // signed out: show "Sign in" everywhere
    return undefined;
  })().finally(() => (renewing = undefined));
  return renewing;
}

async function googleFetch(url: string, token: GoogleToken): Promise<Response | undefined> {
  try {
    return await fetch(url, {
      headers: { Authorization: `Bearer ${token.accessToken}` },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return undefined;
  }
}

const DISPOSITION = { current: 'CURRENT_TAB', tab: 'NEW_TAB', window: 'NEW_WINDOW' } as const;

export const adapter: BrowserAdapter = {
  google: {
    async signedIn() {
      return (await loadGoogleToken()) !== undefined;
    },
    async signIn(config) {
      if (!config.clientId) return 'not-configured';
      const token = await authorizeGoogle(config, true);
      if (typeof token !== 'object') return token;
      await browser.storage.local.set({ [GOOGLE_KEY]: token });
      return 'ok';
    },
    async signOut() {
      const token = await loadGoogleToken();
      await browser.storage.local.remove(GOOGLE_KEY);
      if (!token) return;
      const revoke = `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token.accessToken)}`;
      await fetch(revoke, { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => undefined);
    },
    async get(config, url): Promise<GoogleGetResult> {
      let token = await loadGoogleToken();
      if (!token) return { ok: false, reason: 'signed-out' };
      if (token.expiresAt <= Date.now()) {
        token = await renewGoogleToken(config);
        if (!token) return { ok: false, reason: 'signed-out' };
      }
      let res = await googleFetch(url, token);
      if (res?.status === 401) {
        token = await renewGoogleToken(config);
        if (!token) return { ok: false, reason: 'signed-out' };
        res = await googleFetch(url, token);
      }
      if (!res?.ok) return { ok: false, reason: res?.status === 401 ? 'signed-out' : 'failed' };
      try {
        return { ok: true, json: await res.json() };
      } catch {
        return { ok: false, reason: 'failed' };
      }
    },
    onChange(listener) {
      const handler = (changes: Record<string, { newValue?: unknown }>, area: string) => {
        const change = changes[GOOGLE_KEY];
        if (area === 'local' && change) listener(readGoogleToken(change.newValue) !== undefined);
      };
      browser.storage.onChanged.addListener(handler);
      return () => browser.storage.onChanged.removeListener(handler);
    },
  },
  iconCache: {
    async load() {
      return readIconCache((await browser.storage.local.get(ICON_CACHE_KEY))[ICON_CACHE_KEY]);
    },
    async save(cache) {
      await browser.storage.local.set({ [ICON_CACHE_KEY]: cache });
    },
    onChange(listener) {
      const handler = (changes: Record<string, { newValue?: unknown }>, area: string) => {
        const change = changes[ICON_CACHE_KEY];
        if (area === 'local' && change) listener(readIconCache(change.newValue));
      };
      browser.storage.onChanged.addListener(handler);
      return () => browser.storage.onChanged.removeListener(handler);
    },
  },
  tabs: {
    onIconChange(listener) {
      browser.tabs.onUpdated.addListener(
        (_tabId, change, tab) => {
          if (change.favIconUrl && tab.url && !tab.incognito) listener(tab.url, change.favIconUrl);
        },
        { properties: ['favIconUrl'] },
      );
    },
  },
  siteIcons: {
    requestAccess(url) {
      const origins = siteAccessPatterns(url);
      if (!origins) return Promise.resolve(undefined);
      // Both calls start synchronously, so the request still counts as a user action.
      const held = browser.permissions.contains({ origins });
      const granted = browser.permissions.request({ origins });
      return Promise.all([held, granted]).then(
        ([wasHeld, ok]): ReleaseAccess | undefined => {
          if (!ok) return undefined;
          return async () => {
            if (!wasHeld) await browser.permissions.remove({ origins }).catch(() => undefined);
          };
        },
        () => undefined,
      );
    },
    async fetchPage(url) {
      const res = await quietFetch(url);
      if (!res || !/html/i.test(res.headers.get('content-type') ?? '')) return undefined;
      try {
        return { html: await res.text(), url: res.url || url };
      } catch {
        return undefined;
      }
    },
    async fetchImage(url) {
      const res = await quietFetch(url);
      try {
        return res ? await res.blob() : undefined;
      } catch {
        return undefined;
      }
    },
  },
  search: {
    async defaultEngine() {
      const engine = (await browser.search.get()).find((e) => e.isDefault);
      if (!engine) return undefined;
      return engine.favIconUrl ? { name: engine.name, iconUrl: engine.favIconUrl } : { name: engine.name };
    },
    async search(query, where) {
      await browser.search.search({ query, disposition: DISPOSITION[where] });
    },
  },
  bookmarks: {
    toolbarId: 'toolbar_____', // Firefox's fixed id for the Bookmarks Toolbar
    async getTree() {
      return (await browser.bookmarks.getTree()).map(toNode);
    },
    async getFolder(id) {
      try {
        const [node] = await browser.bookmarks.get(id);
        return node && node.type === 'folder' ? toNode(node) : undefined;
      } catch {
        return undefined; // Firefox rejects unknown ids
      }
    },
    async findFolders(title) {
      const found = await browser.bookmarks.search({ title });
      return found.filter((n) => n.type === 'folder').map(toNode);
    },
    async createFolder(title) {
      // No parentId: Firefox puts it in "Other Bookmarks".
      return toNode(await browser.bookmarks.create({ title, type: 'folder' }));
    },
    async createBookmark({ title, url, parentId }) {
      return toNode(await browser.bookmarks.create({ title, url, parentId }));
    },
    async remove(id) {
      await browser.bookmarks.remove(id);
    },
    async rename(id, title) {
      await browser.bookmarks.update(id, { title });
    },
    onChange(listener) {
      const events = [
        browser.bookmarks.onCreated,
        browser.bookmarks.onRemoved,
        browser.bookmarks.onChanged,
        browser.bookmarks.onMoved,
      ] as const;
      const handler = () => listener();
      for (const e of events) e.addListener(handler);
      return () => {
        for (const e of events) e.removeListener(handler);
      };
    },
  },
  storage: {
    async load() {
      const got = await browser.storage.local.get(STORAGE_KEY);
      return got[STORAGE_KEY];
    },
    async save(value) {
      await browser.storage.local.set({ [STORAGE_KEY]: value });
    },
    onChange(listener) {
      const handler = (changes: Record<string, { newValue?: unknown }>, area: string) => {
        const change = changes[STORAGE_KEY];
        if (area === 'local' && change) listener(change.newValue);
      };
      browser.storage.onChanged.addListener(handler);
      return () => browser.storage.onChanged.removeListener(handler);
    },
  },
};
