/**
 * What the start page needs from the browser. The real adapter (./index.ts) and the
 * in-memory one (./memory.ts, used by preview mode and tests) both implement this.
 */
import type { BookmarkNode } from '@/core/bookmarks';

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

export interface BrowserAdapter {
  bookmarks: BookmarksApi;
  storage: StorageApi;
  search: SearchApi;
}
