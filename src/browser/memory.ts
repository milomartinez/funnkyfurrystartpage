/**
 * In-memory browser adapter for preview mode and tests. Behaves like Firefox for the
 * parts the start page uses: ids are strings, removing a folder removes its contents,
 * every change notifies `onChange` listeners.
 */
import type { BookmarkNode } from '@/core/bookmarks';
import type { SiteIconCache } from '@/core/site-icon-cache';
import { siteAccessPatterns } from '@/core/site-icon';
import type { BrowserAdapter, SearchWhere, TopSite } from './api';

export interface MemoryAdapterOptions {
  tree: BookmarkNode[];
  stored?: unknown;
  /** Id of the folder new folders go into (Firefox: "Other Bookmarks"). */
  defaultFolderId: string;
  /** Id of the Bookmarks Toolbar folder; Firefox's by default. */
  toolbarId?: string;
  /** Name of the fake default search engine. */
  searchEngineName?: string;
  /** Called for every search (preview mode opens a real search page). */
  onSearch?: (query: string, where: SearchWhere) => void;
  /** "Find site icon": whether access is granted (default true), and the pages and images "on the web". */
  siteIcons?: { grant?: boolean; pages?: Record<string, string>; images?: Record<string, Blob> };
  /**
   * Google: whether signed in to start with, and the API "on the web": the JSON for a
   * URL, or undefined for a failed request.
   */
  google?: { signedIn?: boolean; get?: (url: string) => unknown };
  /** Firefox's most visited sites, most visited first (default none: no history). */
  topSites?: TopSite[];
  /** Called after every change, e.g. to persist to localStorage. */
  onPersist?: (state: { tree: BookmarkNode[]; stored: unknown }) => void;
}

export interface MemoryAdapter extends BrowserAdapter {
  /** Test/preview hooks to simulate changes made outside the start page. */
  external: {
    removeBookmark(id: string): void;
    renameBookmark(id: string, title: string): void;
    setStored(value: unknown): void;
    /** A tab on `tabUrl` showed `iconUrl` (calls `tabs.onIconChange` listeners). */
    tabIcon(tabUrl: string, iconUrl: string): void;
    /** The Google token ran out and couldn't be renewed (as from another start page). */
    googleSignedOut(): void;
    /** Replace the most visited sites (as after browsing). */
    setTopSites(sites: TopSite[]): void;
  };
  snapshot(): { tree: BookmarkNode[]; stored: unknown };
  /** The account passed to `google.rememberAccount` while signed in. */
  googleAccount(): string | undefined;
  /** Searches made so far, oldest first. */
  searches: { query: string; where: SearchWhere }[];
  /** Site access currently granted by `siteIcons.requestAccess`, as host patterns. */
  siteAccess: Set<string>;
}

export function createMemoryAdapter(options: MemoryAdapterOptions): MemoryAdapter {
  const tree: BookmarkNode[] = structuredClone(options.tree);
  let stored: unknown = structuredClone(options.stored);
  let nextId = 1;
  const bookmarkListeners = new Set<() => void>();
  const storageListeners = new Set<(v: unknown) => void>();
  const searches: { query: string; where: SearchWhere }[] = [];
  const siteAccess = new Set<string>();
  let iconCache: SiteIconCache = {};
  const iconCacheListeners = new Set<(c: SiteIconCache) => void>();
  const tabIconListeners = new Set<(tabUrl: string, iconUrl: string) => void>();
  let googleSignedIn = options.google?.signedIn ?? false;
  let googleAccount: string | undefined;
  let topSites: TopSite[] = structuredClone(options.topSites ?? []);
  const googleListeners = new Set<(signedIn: boolean) => void>();
  const setGoogle = (signedIn: boolean) => {
    if (signedIn === googleSignedIn) return;
    googleSignedIn = signedIn;
    queueMicrotask(() => googleListeners.forEach((l) => l(signedIn)));
  };

  const all = function* (nodes: BookmarkNode[]): Generator<BookmarkNode> {
    for (const n of nodes) {
      yield n;
      if (n.children) yield* all(n.children);
    }
  };
  const find = (id: string) => [...all(tree)].find((n) => n.id === id);
  const parentOf = (id: string) => [...all(tree)].find((n) => n.children?.some((c) => c.id === id));
  const persist = () => options.onPersist?.({ tree: structuredClone(tree), stored: structuredClone(stored) });
  const bookmarksChanged = () => {
    persist();
    // Async like the real API.
    queueMicrotask(() => bookmarkListeners.forEach((l) => l()));
  };
  const newId = () => {
    while (find(`mem${nextId}`)) nextId++;
    return `mem${nextId++}`;
  };
  const removeNode = (id: string) => {
    const parent = parentOf(id);
    if (!parent?.children) throw new Error(`Bookmark not found: ${id}`);
    parent.children = parent.children.filter((c) => c.id !== id);
    bookmarksChanged();
  };
  const renameNode = (id: string, title: string) => {
    const n = find(id);
    if (!n) throw new Error(`Bookmark not found: ${id}`);
    n.title = title;
    bookmarksChanged();
  };
  const setStored = (value: unknown) => {
    stored = structuredClone(value);
    persist();
    queueMicrotask(() => storageListeners.forEach((l) => l(structuredClone(stored))));
  };

  return {
    topSites: {
      async get(limit) {
        return structuredClone(topSites.slice(0, limit));
      },
    },
    google: {
      async signedIn() {
        return googleSignedIn;
      },
      async signIn() {
        setGoogle(true);
        return 'ok';
      },
      async signOut() {
        setGoogle(false);
        googleAccount = undefined;
      },
      async rememberAccount(account) {
        if (googleSignedIn) googleAccount = account;
      },
      async get(_config, url) {
        if (!googleSignedIn) return { ok: false, reason: 'signed-out' };
        const json = options.google?.get?.(url);
        return json === undefined ? { ok: false, reason: 'failed' } : { ok: true, json: structuredClone(json) };
      },
      onChange(listener) {
        googleListeners.add(listener);
        return () => googleListeners.delete(listener);
      },
    },
    bookmarks: {
      toolbarId: options.toolbarId ?? 'toolbar_____',
      async getTree() {
        return structuredClone(tree);
      },
      async getFolder(id) {
        const n = find(id);
        return n?.type === 'folder' ? structuredClone(n) : undefined;
      },
      async findFolders(title) {
        return [...all(tree)].filter((n) => n.type === 'folder' && n.title === title).map((n) => structuredClone(n));
      },
      async createFolder(title) {
        const parent = find(options.defaultFolderId);
        if (!parent) throw new Error('Default folder missing');
        const node: BookmarkNode = { id: newId(), title, type: 'folder', children: [] };
        (parent.children ??= []).push(node);
        bookmarksChanged();
        return structuredClone(node);
      },
      async createBookmark({ title, url, parentId }) {
        const parent = find(parentId);
        if (parent?.type !== 'folder') throw new Error(`Not a folder: ${parentId}`);
        const node: BookmarkNode = { id: newId(), title, url, type: 'bookmark' };
        (parent.children ??= []).push(node);
        bookmarksChanged();
        return structuredClone(node);
      },
      async remove(id) {
        removeNode(id);
      },
      async rename(id, title) {
        renameNode(id, title);
      },
      onChange(listener) {
        bookmarkListeners.add(listener);
        return () => bookmarkListeners.delete(listener);
      },
    },
    search: {
      async defaultEngine() {
        return { name: options.searchEngineName ?? 'Example Search' };
      },
      async search(query, where) {
        searches.push({ query, where });
        options.onSearch?.(query, where);
      },
    },
    searches,
    siteAccess,
    iconCache: {
      async load() {
        return structuredClone(iconCache);
      },
      async save(cache) {
        iconCache = structuredClone(cache);
        queueMicrotask(() => iconCacheListeners.forEach((l) => l(structuredClone(iconCache))));
      },
      onChange(listener) {
        iconCacheListeners.add(listener);
        return () => iconCacheListeners.delete(listener);
      },
    },
    tabs: {
      onIconChange(listener) {
        tabIconListeners.add(listener);
      },
    },
    siteIcons: {
      async requestAccess(url) {
        const origins = siteAccessPatterns(url);
        if (!origins || options.siteIcons?.grant === false) return undefined;
        const fresh = origins.filter((o) => !siteAccess.has(o));
        fresh.forEach((o) => siteAccess.add(o));
        return async () => fresh.forEach((o) => siteAccess.delete(o));
      },
      async fetchPage(url) {
        const html = options.siteIcons?.pages?.[url];
        return html === undefined ? undefined : { html, url };
      },
      async fetchImage(url) {
        return options.siteIcons?.images?.[url];
      },
    },
    storage: {
      async load() {
        return structuredClone(stored);
      },
      async save(value) {
        setStored(value);
      },
      onChange(listener) {
        storageListeners.add(listener);
        return () => storageListeners.delete(listener);
      },
    },
    external: {
      removeBookmark: removeNode,
      renameBookmark: renameNode,
      setStored,
      tabIcon: (tabUrl, iconUrl) => tabIconListeners.forEach((l) => l(tabUrl, iconUrl)),
      googleSignedOut: () => setGoogle(false),
      setTopSites: (sites) => (topSites = structuredClone(sites)),
    },
    snapshot: () => ({ tree: structuredClone(tree), stored: structuredClone(stored) }),
    googleAccount: () => googleAccount,
  };
}
