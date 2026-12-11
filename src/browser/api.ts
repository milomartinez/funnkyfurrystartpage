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

/** A site from Firefox's most visited list (ADR 0006). */
export interface TopSite {
  url: string;
  title: string;
  /** Data URL of the icon Firefox saved for it, if any. */
  favicon?: string;
}

/** Firefox's most visited sites (ADR 0006), by frecency, one per site. */
export interface TopSitesApi {
  /** Up to `limit` web sites (http/https), most visited first; [] with no history. */
  get(limit: number): Promise<TopSite[]>;
}

/** Which Google OAuth client to sign in with, and for what (ADR 0005). */
export interface GoogleAuthConfig {
  /** Empty until a client id is set up (BUILD.md): sign-in then says "not configured". */
  clientId: string;
  scopes: readonly string[];
}

export type GoogleSignInResult = 'ok' | 'cancelled' | 'not-configured' | 'failed';

export type GoogleGetResult =
  | { ok: true; json: unknown }
  /** No token, or it ran out and couldn't be renewed without the user. */
  | { ok: false; reason: 'signed-out' }
  /** Network or API error; the sign-in is still fine. */
  | { ok: false; reason: 'failed' };

/**
 * Google sign-in for the Calendar Widget (ADR 0005). The access token is kept on this
 * device only (never in the layout or its export) and shared by every start page.
 */
export interface GoogleApi {
  signedIn(): Promise<boolean>;
  /** Opens Google's sign-in window. Call from a click. */
  signIn(config: GoogleAuthConfig): Promise<GoogleSignInResult>;
  /** Forgets the token and asks Google to revoke it. */
  signOut(): Promise<void>;
  /** The signed-in account's email, so renewals ask Google for that account. */
  rememberAccount(account: string): Promise<void>;
  /**
   * GET a Google API URL with the user's token. If the token ran out, it's renewed once
   * without showing anything (works while the user is signed in to Google in Firefox).
   * Only a renewal that needs the user gives 'signed-out'; one that fails otherwise (no
   * network) gives 'failed' and keeps the sign-in.
   */
  get(config: GoogleAuthConfig, url: string): Promise<GoogleGetResult>;
  /** Called when the user signs in or out, also from another start page. Returns unsubscribe. */
  onChange(listener: (signedIn: boolean) => void): () => void;
}

export interface BrowserAdapter {
  bookmarks: BookmarksApi;
  storage: StorageApi;
  search: SearchApi;
  siteIcons: SiteIconsApi;
  iconCache: IconCacheApi;
  tabs: TabsApi;
  google: GoogleApi;
  topSites: TopSitesApi;
}
