/**
 * Browser adapter: the only place that touches browser-specific APIs.
 * Everything else imports from here, so other browsers can be supported later
 * by changing this module only (see spec §3.2).
 * Preview mode swaps this module for ./preview.ts, which must export the same names.
 */
import browser, { type Bookmarks } from 'webextension-polyfill';

import type { BookmarkNode } from '@/core/bookmarks';
import type messages from '../_locales/en/messages.json';
import type { BrowserAdapter } from './api';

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

function toNode(n: Bookmarks.BookmarkTreeNode): BookmarkNode {
  const node: BookmarkNode = { id: n.id, title: n.title };
  if (n.url !== undefined) node.url = n.url;
  if (n.type !== undefined) node.type = n.type;
  if (n.children) node.children = n.children.map(toNode);
  return node;
}

const DISPOSITION = { current: 'CURRENT_TAB', tab: 'NEW_TAB', window: 'NEW_WINDOW' } as const;

export const adapter: BrowserAdapter = {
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
