/**
 * What the start page needs from the browser. The real adapter (./index.ts) and the
 * in-memory one (./memory.ts, used by preview mode and tests) both implement this.
 */
import type { BookmarkNode } from '@/core/bookmarks';
import type { SiteIconCache } from '@/core/site-icon-cache';

export interface BookmarksApi {
  /** Id of the Bookmarks Toolbar folder (Firefox: `toolbar_____`). */
  readonly toolbarId: string;
  /** The whole bookmark tree. */
  getTree(): Promise<BookmarkNode[]>;
  /** A folder by id, or undefined if it no longer exists. */
  getFolder(id: string): Promise<BookmarkNode | undefined>;
  /** Folders with exactly this title, anywhere in the tree. */
  findFolders(title: string): Promise<BookmarkNode[]>;
  /** New folder in the browser's default location (Firefox: "Other Bookmarks"). */
  createFolder(title: string): Promise<BookmarkNode>;
  createBookmark(details: { title: string; url: string; parentId: string }): Promise<BookmarkNode>;
  remove(id: string): Promise<void>;
  /** Change a Bookmark's title (it shows everywhere in Firefox, not only here). */
  rename(id: string, title: string): Promise<void>;
  /** Called after any bookmark is created, removed, changed or moved. Returns unsubscribe. */
  onChange(listener: () => void): () => void;
}

export interface StorageApi {
  /** The saved start page state, or undefined if nothing was saved yet. */
  load(): Promise<unknown>;
  save(value: unknown): Promise<void>;
  /** Called when the saved state changes, including from another open start page. */
  onChange(listener: (value: unknown) => void): () => void;
}

/** Where search results open. */
export type SearchWhere = 'current' | 'tab' | 'window';

/** The Search Widget's engine: always the user's own default; nothing is stored. */
export interface SearchApi {
  /** The default search engine's name and icon, if the browser says. */
  defaultEngine(): Promise<{ name: string; iconUrl?: string } | undefined>;
  /** Search with the default engine. Call from a user action (submit, click). */
  search(query: string, where: SearchWhere): Promise<void>;
}

/** Gives back site access granted by `SiteIconsApi.requestAccess`. */
export type ReleaseAccess = () => Promise<void>;

/** "Find site icon" (ADR 0002): one-time, per-site access to read a page's declared icons. */
export interface SiteIconsApi {
  /**
   * Ask for access to the Shortcut's site. Call first thing in a click handler, before
   * any await: Firefox only shows the prompt during a user action. Resolves to a
   * function that gives the access back (a no-op if it was held before), or undefined if refused.
   */
  requestAccess(url: string): Promise<ReleaseAccess | undefined>;
  /** A page's HTML and its address after redirects, without cookies; undefined on any failure. */
  fetchPage(url: string): Promise<{ html: string; url: string } | undefined>;
  /** An image's bytes, without cookies; undefined on any failure (including sites without access). */
  fetchImage(url: string): Promise<Blob | undefined>;
}

/** Tab icon cache (ADR 0004), stored apart from the layout; written only by the background script. */
export interface IconCacheApi {
  load(): Promise<SiteIconCache>;
  save(cache: SiteIconCache): Promise<void>;
  /** Called when the cache changes. Returns unsubscribe. */
  onChange(listener: (cache: SiteIconCache) => void): () => void;
}

/** What the background script needs from tabs (ADR 0004). */
export interface TabsApi {
  /**
   * Called when a tab shows a new icon, with the tab's address; never for private
   * windows. Register at the top level of the background script, so Firefox wakes it.
   */
  onIconChange(listener: (tabUrl: string, iconUrl: string) => void): void;
}

export interface BrowserAdapter {
  bookmarks: BookmarksApi;
  storage: StorageApi;
  search: SearchApi;
  siteIcons: SiteIconsApi;
  iconCache: IconCacheApi;
  tabs: TabsApi;
}
