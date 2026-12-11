/**
 * Preview stand-in for the browser adapter (./index.ts), used only by
 * `npm run preview` (Vite dev server on a normal http://localhost page, where
 * extension APIs don't exist). Must export the same names as ./index.ts.
 * Never included in release builds: vite.config.ts aliases it in preview mode only.
 *
 * Bookmarks and the saved layout live in localStorage; run
 * `localStorage.clear()` in the console and reload to start over.
 */
import type Browser from 'webextension-polyfill';

import messages from '../_locales/en/messages.json';
import type { BrowserAdapter } from './api';
import type { MessageKey } from './index';
import { createMemoryAdapter } from './memory';
import { OTHER_BOOKMARKS_ID, sampleGoogleApi, sampleTopSites, sampleTree } from './preview-data';

export type { BrowserAdapter, MessageKey };

/** Any `browser.*` API that isn't faked yet fails loudly instead of silently. */
export const browser = new Proxy({} as typeof Browser, {
  get(_target, api) {
    throw new Error(`browser.${String(api)} isn't faked in preview mode yet (src/browser/preview.ts)`);
  },
});

/** Same substitution rules as browser.i18n: named $PLACEHOLDER$s map to $1…$9. */
export function t(key: MessageKey, substitutions?: string | string[]): string {
  const subs = substitutions === undefined ? [] : Array.isArray(substitutions) ? substitutions : [substitutions];
  const entry = messages[key] as { message: string; placeholders?: Record<string, { content: string }> };
  return entry.message
    .replace(/\$(\w+)\$/g, (whole, name: string) => entry.placeholders?.[name.toLowerCase()]?.content ?? whole)
    .replace(/\$(\d)/g, (_m, n: string) => subs[Number(n) - 1] ?? '');
}

export function uiLocale(): { lang: string; dir: 'ltr' | 'rtl' } {
  return { lang: navigator.language, dir: 'ltr' };
}

const TREE_KEY = 'preview:bookmarks';
const STORED_KEY = 'preview:startPage';
const GOOGLE_KEY = 'preview:google';

function read(key: string): unknown {
  const raw = localStorage.getItem(key);
  return raw === null ? undefined : JSON.parse(raw);
}

const memory = createMemoryAdapter({
  tree: (read(TREE_KEY) as typeof sampleTree | undefined) ?? sampleTree,
  stored: read(STORED_KEY),
  defaultFolderId: OTHER_BOOKMARKS_ID,
  searchEngineName: 'DuckDuckGo',
  // "Sign in with Google" signs in at once, into a sample account.
  google: { signedIn: localStorage.getItem(GOOGLE_KEY) === 'signed-in', get: sampleGoogleApi(Date.now()) },
  topSites: sampleTopSites,
  onSearch: (query, where) => {
    const url = `https://duckduckgo.com/?q=${encodeURIComponent(query)}`;
    if (where === 'current') location.assign(url);
    else window.open(url, '_blank', where === 'window' ? 'noopener,popup' : 'noopener');
  },
  onPersist: ({ tree, stored }) => {
    localStorage.setItem(TREE_KEY, JSON.stringify(tree));
    if (stored === undefined) localStorage.removeItem(STORED_KEY);
    else localStorage.setItem(STORED_KEY, JSON.stringify(stored));
  },
});

// Another preview tab changed the layout: pass it on, like storage.onChanged would.
window.addEventListener('storage', (e) => {
  if (e.key === STORED_KEY) memory.external.setStored(e.newValue === null ? undefined : JSON.parse(e.newValue));
});

memory.google.onChange((signedIn) => {
  if (signedIn) localStorage.setItem(GOOGLE_KEY, 'signed-in');
  else localStorage.removeItem(GOOGLE_KEY);
});

export const adapter: BrowserAdapter = memory;

// Console helpers for trying out-of-step behavior, e.g. `preview.external.removeBookmark('s1')`.
(window as unknown as { preview: typeof memory }).preview = memory;
