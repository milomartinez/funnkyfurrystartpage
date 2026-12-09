/**
 * In-memory browser adapter for preview mode and tests. Behaves like Firefox for the
 * parts the start page uses: ids are strings, removing a folder removes its contents,
 * every change notifies `onChange` listeners.
 */
import type { BookmarkNode } from '@/core/bookmarks';
import type { BrowserAdapter, SearchWhere } from './api';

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
  /** Called after every change, e.g. to persist to localStorage. */
  onPersist?: (state: { tree: BookmarkNode[]; stored: unknown }) => void;
}

export interface MemoryAdapter extends BrowserAdapter {
  /** Test/preview hooks to simulate changes made outside the start page. */
  external: {
    removeBookmark(id: string): void;
    renameBookmark(id: string, title: string): void;
    setStored(value: unknown): void;
  };
  snapshot(): { tree: BookmarkNode[]; stored: unknown };
  /** Searches made so far, oldest first. */
  searches: { query: string; where: SearchWhere }[];
}

export function createMemoryAdapter(options: MemoryAdapterOptions): MemoryAdapter {
  const tree: BookmarkNode[] = structuredClone(options.tree);
  let stored: unknown = structuredClone(options.stored);
  let nextId = 1;
  const bookmarkListeners = new Set<() => void>();
  const storageListeners = new Set<(v: unknown) => void>();
  const searches: { query: string; where: SearchWhere }[] = [];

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
  const setStored = (value: unknown) => {
    stored = structuredClone(value);
    persist();
    queueMicrotask(() => storageListeners.forEach((l) => l(structuredClone(stored))));
  };

  return {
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
      renameBookmark(id, title) {
        const n = find(id);
        if (!n) throw new Error(`Bookmark not found: ${id}`);
        n.title = title;
        bookmarksChanged();
      },
      setStored,
    },
    snapshot: () => ({ tree: structuredClone(tree), stored: structuredClone(stored) }),
  };
}
