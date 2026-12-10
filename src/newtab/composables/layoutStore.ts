/**
 * The one place that owns the start page state (spec §3.2 "State Management").
 * Loads the saved layout and the bookmark tree, keeps them in step (out-of-step
 * rules), saves after every change, and follows changes from Firefox and from other
 * open start pages. Takes the browser adapter as a parameter so tests can use the
 * in-memory one.
 */
import { computed, ref, shallowRef } from 'vue';

import type { BrowserAdapter } from '@/browser/api';
import { flattenBookmarks, toolbarBookmarks, type BookmarkEntry, type BookmarkNode } from '@/core/bookmarks';
import { widgetLimits } from '@/widgets/catalog';
import { drop, growWidget, resizeGridItem, type DragSource, type DropResult, type DropTarget } from '@/core/drag';
import { firstEmptyCell } from '@/core/grid';
import * as rules from '@/core/layout';
import { reconcile } from '@/core/reconcile';
import { defaultSettings, readStoredState, toStoredState } from '@/core/settings';
import * as transfer from '@/core/transfer';
import type { Cell, FolderMode, LayoutExport, PaletteColor, Span, ThemeSetting, UserSettings, WidgetConfig } from '@/shared/types';

export interface LayoutStoreOptions {
  /** Title of the Start Page bookmark folder, localized. */
  startPageFolderTitle: string;
  /** Name of a Folder made by dropping a Shortcut onto another, localized. */
  newFolderName: string;
  /** Widgets placed on a new start page, in order (first run). */
  defaultWidgets?: readonly { type: string; span: Span }[];
  /** Columns the grid shows now (first run places Widgets for it). */
  columns?: () => number;
  now?: () => number;
  newId?: () => string;
  /** Wait this long after bookmark changes before re-reading (bulk imports fire many). */
  debounceMs?: number;
}

export type LayoutStore = ReturnType<typeof createLayoutStore>;

export function createLayoutStore(adapter: BrowserAdapter, options: LayoutStoreOptions) {
  const now = options.now ?? Date.now;
  const newId = options.newId ?? (() => crypto.randomUUID());
  const debounceMs = options.debounceMs ?? 150;

  const settings = shallowRef<UserSettings>(defaultSettings());
  const tree = shallowRef<BookmarkNode[]>([]);
  const ready = ref(false);

  const bookmarks = computed<BookmarkEntry[]>(() => flattenBookmarks(tree.value));
  const bookmarksById = computed(() => new Map(bookmarks.value.map((b) => [b.id, b])));
  /** The Bookmarks Toolbar's own Bookmarks, for "Start with my Bookmarks Toolbar". */
  const toolbar = computed(() => toolbarBookmarks(tree.value, adapter.bookmarks.toolbarId));
  const layout = computed<rules.Layout>(() => ({
    shortcuts: settings.value.shortcuts,
    folders: settings.value.folders,
    widgets: settings.value.widgets,
  }));
  const gridItems = computed(() => rules.gridItems(layout.value));

  let lastSavedJson = '';
  let saving: Promise<void> = Promise.resolve();

  function persist(): Promise<void> {
    const state = toStoredState(settings.value);
    const json = JSON.stringify(state);
    if (json === lastSavedJson) return saving;
    lastSavedJson = json;
    saving = saving.then(() => adapter.storage.save(state));
    return saving;
  }

  function commit(change: Partial<UserSettings>): Promise<void> {
    settings.value = { ...settings.value, ...change };
    return persist();
  }

  /** Out-of-step rules. Skipped while the tree has no pickable Bookmarks at all, which
   * is far more likely a transient state (import, sync) than the user deleting everything. */
  function applyReconcile(): Promise<void> {
    if (bookmarks.value.length === 0 && settings.value.shortcuts.length > 0) return saving;
    const ids = bookmarksById.value;
    const result = reconcile(layout.value, (id) => ids.has(id));
    return result.changed ? commit(result.layout) : saving;
  }

  async function refreshTree(): Promise<void> {
    tree.value = await adapter.bookmarks.getTree();
    await applyReconcile();
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  function scheduleRefresh() {
    clearTimeout(timer);
    timer = setTimeout(() => void refreshTree(), debounceMs);
  }

  const unsubscribers: (() => void)[] = [];

  async function init(): Promise<void> {
    const [raw, t] = await Promise.all([adapter.storage.load(), adapter.bookmarks.getTree()]);
    settings.value = readStoredState(raw);
    lastSavedJson = raw === undefined ? '' : JSON.stringify(raw);
    tree.value = t;
    await applyReconcile();
    if (!settings.value.firstRunDone) {
      // First run: a new start page gets every Widget; one already in use gets nothing.
      const columns = options.columns?.() ?? 4;
      await commit({
        ...rules.placeDefaultWidgets(layout.value, options.defaultWidgets ?? [], columns, newId),
        firstRunDone: true,
      });
    }
    unsubscribers.push(
      adapter.bookmarks.onChange(scheduleRefresh),
      adapter.storage.onChange((value) => {
        // Our own save echoes back; another open start page's save doesn't.
        const json = JSON.stringify(value);
        if (json === lastSavedJson) return;
        lastSavedJson = json;
        settings.value = readStoredState(value);
      }),
    );
    ready.value = true;
  }

  function dispose() {
    clearTimeout(timer);
    unsubscribers.splice(0).forEach((u) => u());
  }

  /** Bookmark id → BookmarkEntry, for Shortcut titles and URLs. */
  function bookmark(id: string): BookmarkEntry | undefined {
    return bookmarksById.value.get(id);
  }

  /** First empty cell on the displayed grid (reading order), for `columns` columns. */
  function nextFreeCell(columns: number, span?: Span): Cell {
    return firstEmptyCell(gridItems.value, columns, span);
  }

  async function ensureStartPageFolder(): Promise<string> {
    const known = settings.value.startPageBookmarkFolderId;
    if (known && (await adapter.bookmarks.getFolder(known))) return known;
    const [existing] = await adapter.bookmarks.findFolders(options.startPageFolderTitle);
    const folder = existing ?? (await adapter.bookmarks.createFolder(options.startPageFolderTitle));
    await commit({ startPageBookmarkFolderId: folder.id });
    return folder.id;
  }

  return {
    // State (read-only for components; change it through the actions below).
    ready,
    settings,
    layout,
    gridItems,
    bookmarks,
    toolbar,
    bookmark,
    nextFreeCell,
    init,
    dispose,

    placeBookmark(bookmarkId: string, placement: rules.Placement, index?: number) {
      return commit(rules.placeBookmark(layout.value, bookmarkId, placement, now(), index));
    },

    /** Take a Shortcut off the start page; delete its Bookmark only if asked to. */
    async removeShortcut(bookmarkId: string, { deleteBookmark = false } = {}) {
      await commit(rules.removeShortcut(layout.value, bookmarkId, now()));
      if (deleteBookmark) await adapter.bookmarks.remove(bookmarkId);
    },

    /**
     * "Start with my Bookmarks Toolbar": the Toolbar's Bookmarks that aren't Shortcuts
     * yet go directly on the start page, in the next empty cells. Returns their ids.
     */
    async seedFromToolbar(columns: number): Promise<string[]> {
      const ids = toolbar.value.map((b) => b.id).filter((id) => !rules.findShortcut(layout.value, id));
      if (ids.length) await commit(rules.placeOnPage(layout.value, ids, columns, now()));
      return ids;
    },

    /**
     * Apply a drag-and-drop (rules in core/drag.ts) against the layout as it is now,
     * for `columns` displayed columns. Refused drops change and save nothing.
     */
    async applyDrop(source: DragSource, target: DropTarget, columns: number): Promise<DropResult> {
      const result = drop(layout.value, source, target, { columns, now: now(), newId, newFolderName: options.newFolderName });
      if (result.ok) await commit(result.layout);
      return result;
    },

    /** Resize an Inline Folder (rules in core/drag.ts); refused sizes change nothing. */
    /** Resize an Inline Folder or a Widget (`folder:<id>`, `widget:<id>`). */
    async applyResize(key: string, span: Span, columns: number): Promise<DropResult> {
      const result = resizeGridItem(layout.value, key, span, { columns, now: now(), widgetLimits });
      if (result.ok) await commit(result.layout);
      return result;
    },

    /** Add a Widget of `type` with `span` in the first empty cell; returns its id. */
    async addWidget(type: string, span: Span, columns: number): Promise<string> {
      const id = newId();
      await commit(rules.addWidget(layout.value, { id, type, span, cell: firstEmptyCell(gridItems.value, columns, span) }));
      return id;
    },

    removeWidget(id: string) {
      return commit(rules.removeWidget(layout.value, id));
    },

    /** Put a removed Widget back (Undo): its old cell if still free, else the first empty one. */
    restoreWidget(widget: WidgetConfig, columns: number) {
      return commit(rules.restoreWidget(layout.value, widget, columns));
    },

    setWidgetSettings(id: string, widgetSettings: Record<string, unknown>) {
      return commit(rules.setWidgetSettings(layout.value, id, widgetSettings));
    },

    /**
     * Make a Widget `rows` tall, and at least `minCols` wide, if the space is free (no
     * type limits; see core growWidget); false if something is in the way.
     */
    async growWidget(id: string, size: { rows: number; minCols?: number }, columns: number): Promise<boolean> {
      const result = growWidget(layout.value, id, size, { columns });
      if (result.ok && result.layout !== layout.value) await commit(result.layout);
      return result.ok;
    },

    setTheme(theme: ThemeSetting) {
      return commit({ theme });
    },

    /** The layout as an export file (spec §4.6). */
    exportLayout(): LayoutExport {
      return transfer.exportLayout(settings.value, bookmark, new Date(now()));
    },

    /** How an export file's Shortcuts match this device's Bookmarks (by URL). */
    planImport(data: LayoutExport): transfer.ImportPlan {
      return transfer.planImport(data, bookmarks.value);
    },

    /**
     * Replace the layout and theme with an export file's. Shortcuts with no Bookmark
     * here are created in the Start Page bookmark folder (`missing: 'create'`) or left
     * out ('skip'). Returns how many Bookmarks were created.
     */
    async importLayout(data: LayoutExport, missing: 'create' | 'skip'): Promise<number> {
      const plan = transfer.planImport(data, bookmarks.value);
      const ids = new Map(plan.matches);
      if (missing === 'create' && plan.missing.length) {
        const parentId = await ensureStartPageFolder();
        for (const s of plan.missing) {
          const node = await adapter.bookmarks.createBookmark({ title: s.title || s.url, url: s.url, parentId });
          ids.set(s.bookmarkId, node.id);
        }
        // Know the new Bookmarks before saving, or the out-of-step rules would drop them.
        tree.value = await adapter.bookmarks.getTree();
      }
      await commit(transfer.importedSettings(data, ids));
      await applyReconcile();
      return missing === 'create' ? plan.missing.length : 0;
    },

    setShortcutColor(bookmarkId: string, color: PaletteColor | undefined) {
      return commit(rules.setShortcutColor(layout.value, bookmarkId, color));
    },

    setShortcutIcon(bookmarkId: string, icon: string | undefined) {
      return commit(rules.setShortcutIcon(layout.value, bookmarkId, icon));
    },

    async createFolder(name: string, cell: Cell, mode?: FolderMode): Promise<string> {
      const id = newId();
      await commit(rules.createFolder(layout.value, { id, name, cell, ...(mode ? { mode } : {}), now: now() }));
      return id;
    },

    /** Rename a Shortcut's Bookmark in Firefox; the card shows it at once. */
    async renameBookmark(id: string, title: string) {
      await adapter.bookmarks.rename(id, title.trim());
      tree.value = await adapter.bookmarks.getTree();
    },

    renameFolder(id: string, name: string) {
      return commit(rules.renameFolder(layout.value, id, name, now()));
    },

    setFolderMode(id: string, mode: FolderMode) {
      return commit(rules.setFolderMode(layout.value, id, mode, now()));
    },

    setFolderColor(id: string, color: PaletteColor | undefined) {
      return commit(rules.setFolderColor(layout.value, id, color, now()));
    },

    /** Delete a Folder; delete its Shortcuts' Bookmarks only if asked to. */
    async deleteFolder(id: string, { deleteBookmarks = false } = {}) {
      const { layout: next, removedBookmarkIds } = rules.deleteFolder(layout.value, id);
      await commit(next);
      if (deleteBookmarks) {
        for (const bookmarkId of removedBookmarkIds) await adapter.bookmarks.remove(bookmarkId);
      }
    },

    /** "New page": bookmark it in the Start Page bookmark folder, then place it. */
    async addNewPage(page: { title: string; url: string }, placement: rules.Placement): Promise<string> {
      const parentId = await ensureStartPageFolder();
      const node = await adapter.bookmarks.createBookmark({ title: page.title.trim(), url: page.url, parentId });
      // Read the tree now so the new Bookmark is known before it's placed
      // (otherwise the out-of-step rules would drop it).
      tree.value = await adapter.bookmarks.getTree();
      await commit(rules.placeBookmark(layout.value, node.id, placement, now()));
      return node.id;
    },
  };
}
