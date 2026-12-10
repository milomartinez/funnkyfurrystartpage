/**
 * Layout rules (spec §2.1). Pure functions: each returns a new Layout and never
 * mutates its input. Invariants kept by every function:
 * - A Bookmark is at most one Shortcut.
 * - A Shortcut is either directly on the start page (has `cell`) or in exactly one Folder.
 * - No Folder inside a Folder (Folders only hold Shortcuts).
 */
import type { Cell, Folder, FolderMode, PaletteColor, Shortcut, Span, UserSettings, WidgetConfig } from '@/shared/types';
import { arrange, firstEmptyCell, type GridItem } from './grid';

export type Layout = Pick<UserSettings, 'shortcuts' | 'folders' | 'widgets'>;

export type Placement = { kind: 'page'; cell: Cell } | { kind: 'folder'; folderId: string };

export const DEFAULT_INLINE_SPAN: Span = { cols: 4, rows: 2 };
const ONE: Span = { cols: 1, rows: 1 };

export function emptyLayout(): Layout {
  return { shortcuts: [], folders: [], widgets: [] };
}

export function findShortcut(layout: Layout, bookmarkId: string): Shortcut | undefined {
  return layout.shortcuts.find((s) => s.bookmarkId === bookmarkId);
}

export function folderOf(layout: Layout, bookmarkId: string): Folder | undefined {
  return layout.folders.find((f) => f.shortcutIds.includes(bookmarkId));
}

export function folderSpan(folder: Folder): Span {
  return folder.mode === 'inline' ? (folder.span ?? DEFAULT_INLINE_SPAN) : ONE;
}

/** Everything that occupies cells on the start page. */
export function gridItems(layout: Layout): GridItem[] {
  const items: GridItem[] = [];
  for (const s of layout.shortcuts) {
    if (s.cell) items.push({ key: `shortcut:${s.bookmarkId}`, cell: s.cell, span: ONE });
  }
  for (const f of layout.folders) items.push({ key: `folder:${f.id}`, cell: f.cell, span: folderSpan(f) });
  for (const w of layout.widgets) items.push({ key: `widget:${w.id}`, cell: w.cell, span: w.span });
  return items;
}

function withoutShortcutPlacement(layout: Layout, bookmarkId: string, now: number): Layout {
  return {
    ...layout,
    folders: layout.folders.map((f) =>
      f.shortcutIds.includes(bookmarkId)
        ? { ...f, shortcutIds: f.shortcutIds.filter((id) => id !== bookmarkId), updatedAt: now }
        : f,
    ),
  };
}

/**
 * Put a Bookmark on the start page or into a Folder. If it's already a Shortcut it
 * moves (keeping its color and icon) — a Bookmark is never on the page twice.
 */
export function placeBookmark(
  layout: Layout,
  bookmarkId: string,
  placement: Placement,
  now: number,
  index?: number,
): Layout {
  if (placement.kind === 'folder' && !layout.folders.some((f) => f.id === placement.folderId)) {
    throw new Error(`No Folder ${placement.folderId}`);
  }
  const existing = findShortcut(layout, bookmarkId);
  const base = withoutShortcutPlacement(layout, bookmarkId, now);
  const shortcut: Shortcut = { ...(existing ?? { bookmarkId }) };
  delete shortcut.cell;
  if (placement.kind === 'page') shortcut.cell = { ...placement.cell };

  const shortcuts = existing
    ? base.shortcuts.map((s) => (s.bookmarkId === bookmarkId ? shortcut : s))
    : [...base.shortcuts, shortcut];

  const folders =
    placement.kind === 'folder'
      ? base.folders.map((f) => {
          if (f.id !== placement.folderId) return f;
          const ids = [...f.shortcutIds];
          ids.splice(index ?? ids.length, 0, bookmarkId);
          return { ...f, shortcutIds: ids, updatedAt: now };
        })
      : base.folders;

  return { ...base, shortcuts, folders };
}

/**
 * Put several Bookmarks directly on the start page, each in the first empty cell in
 * reading order for `columns` columns. Bookmarks that are already Shortcuts stay where
 * they are.
 */
export function placeOnPage(layout: Layout, bookmarkIds: readonly string[], columns: number, now: number): Layout {
  let next = layout;
  for (const id of bookmarkIds) {
    if (findShortcut(next, id)) continue;
    next = placeBookmark(next, id, { kind: 'page', cell: firstEmptyCell(gridItems(next), columns) }, now);
  }
  return next;
}

export interface NewWidget {
  id: string;
  type: string;
  cell: Cell;
  span: Span;
  settings?: Record<string, unknown>;
}

/** Add a Widget at `cell` (the caller picks a free one). */
export function addWidget(layout: Layout, { id, type, cell, span, settings = {} }: NewWidget): Layout {
  if (layout.widgets.some((w) => w.id === id)) throw new Error(`Widget ${id} exists`);
  const widget: WidgetConfig = { id, type, cell: { ...cell }, span: { ...span }, settings: { ...settings }, enabled: true };
  return { ...layout, widgets: [...layout.widgets, widget] };
}

/**
 * Put a removed Widget back (Undo), with its settings: at its old cell if that space is
 * still free for `columns` columns, otherwise in the first empty cell.
 */
export function restoreWidget(layout: Layout, widget: WidgetConfig, columns: number): Layout {
  const items = gridItems(layout);
  const { cells, spans } = arrange(items, columns);
  const { cell, span } = widget;
  const fits = cell.col + span.cols <= Math.max(1, columns);
  const free =
    fits &&
    [...cells].every(([key, c]) => {
      const s = spans.get(key) ?? { cols: 1, rows: 1 };
      return c.col >= cell.col + span.cols || cell.col >= c.col + s.cols || c.row >= cell.row + span.rows || cell.row >= c.row + s.rows;
    });
  const next = addWidget(layout, { ...widget, cell: free ? cell : firstEmptyCell(items, columns, span) });
  return widget.enabled ? next : { ...next, widgets: next.widgets.map((w) => (w.id === widget.id ? { ...w, enabled: false } : w)) };
}

export function removeWidget(layout: Layout, id: string): Layout {
  return { ...layout, widgets: layout.widgets.filter((w) => w.id !== id) };
}

/** Replace a Widget's settings (each Widget type reads its own, defensively). */
export function setWidgetSettings(layout: Layout, id: string, settings: Record<string, unknown>): Layout {
  if (!layout.widgets.some((w) => w.id === id)) throw new Error(`No Widget ${id}`);
  return { ...layout, widgets: layout.widgets.map((w) => (w.id === id ? { ...w, settings: { ...settings } } : w)) };
}

/**
 * First run (spec §2.1): on an empty start page (no Shortcuts, Folders or Widgets),
 * place each Widget type in order, each in the first empty cell for `columns` columns.
 * Anything already there means the user has started: nothing is added.
 */
export function placeDefaultWidgets(
  layout: Layout,
  types: readonly { type: string; span: Span }[],
  columns: number,
  newId: () => string,
): Layout {
  if (layout.shortcuts.length || layout.folders.length || layout.widgets.length) return layout;
  let next = layout;
  for (const { type, span } of types) {
    next = addWidget(next, { id: newId(), type, span, cell: firstEmptyCell(gridItems(next), columns, span) });
  }
  return next;
}

/** Take a Shortcut off the start page. Never touches the Bookmark itself. */
export function removeShortcut(layout: Layout, bookmarkId: string, now: number): Layout {
  const base = withoutShortcutPlacement(layout, bookmarkId, now);
  return { ...base, shortcuts: base.shortcuts.filter((s) => s.bookmarkId !== bookmarkId) };
}

export function setShortcutColor(layout: Layout, bookmarkId: string, color: PaletteColor | undefined): Layout {
  return {
    ...layout,
    shortcuts: layout.shortcuts.map((s) => {
      if (s.bookmarkId !== bookmarkId) return s;
      const next = { ...s };
      if (color === undefined) delete next.color;
      else next.color = color;
      return next;
    }),
  };
}

/** Set or clear (undefined) a Shortcut's custom icon. */
export function setShortcutIcon(layout: Layout, bookmarkId: string, icon: string | undefined): Layout {
  return {
    ...layout,
    shortcuts: layout.shortcuts.map((s) => {
      if (s.bookmarkId !== bookmarkId) return s;
      const next = { ...s };
      if (icon === undefined) delete next.customIcon;
      else next.customIcon = icon;
      return next;
    }),
  };
}

/** Key of a grid item, as used by `gridItems` and the grid's arrangement. */
export type GridKey = `shortcut:${string}` | `folder:${string}` | `widget:${string}`;

/** Move something that sits on the grid (loose Shortcut, Folder, Widget) to `cell`. */
export function moveGridItem(layout: Layout, key: string, cell: Cell, now: number): Layout {
  const [kind, ...rest] = key.split(':');
  const id = rest.join(':');
  if (kind === 'shortcut') {
    if (!layout.shortcuts.some((s) => s.bookmarkId === id && s.cell)) throw new Error(`No loose Shortcut ${id}`);
    return { ...layout, shortcuts: layout.shortcuts.map((s) => (s.bookmarkId === id ? { ...s, cell: { ...cell } } : s)) };
  }
  if (kind === 'folder') {
    return updateFolder(layout, id, now, (f) => ({ ...f, cell: { ...cell } }));
  }
  if (kind === 'widget') {
    if (!layout.widgets.some((w) => w.id === id)) throw new Error(`No Widget ${id}`);
    return { ...layout, widgets: layout.widgets.map((w) => (w.id === id ? { ...w, cell: { ...cell } } : w)) };
  }
  throw new Error(`Unknown grid item ${key}`);
}

export interface NewFolder {
  id: string;
  name: string;
  cell: Cell;
  mode?: FolderMode;
  now: number;
}

export function createFolder(layout: Layout, { id, name, cell, mode = 'popup', now }: NewFolder): Layout {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('A Folder needs a name');
  if (layout.folders.some((f) => f.id === id)) throw new Error(`Folder ${id} already exists`);
  const folder: Folder = { id, name: trimmed, mode, cell: { ...cell }, shortcutIds: [], createdAt: now, updatedAt: now };
  if (mode === 'inline') folder.span = { ...DEFAULT_INLINE_SPAN };
  return { ...layout, folders: [...layout.folders, folder] };
}

function updateFolder(layout: Layout, id: string, now: number, change: (f: Folder) => Folder): Layout {
  if (!layout.folders.some((f) => f.id === id)) throw new Error(`No Folder ${id}`);
  return { ...layout, folders: layout.folders.map((f) => (f.id === id ? { ...change(f), updatedAt: now } : f)) };
}

export function renameFolder(layout: Layout, id: string, name: string, now: number): Layout {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('A Folder needs a name');
  return updateFolder(layout, id, now, (f) => ({ ...f, name: trimmed }));
}

/** Switching to Inline gives the Folder its default size unless it had one before. */
export function setFolderMode(layout: Layout, id: string, mode: FolderMode, now: number): Layout {
  return updateFolder(layout, id, now, (f) => ({
    ...f,
    mode,
    ...(mode === 'inline' && !f.span ? { span: { ...DEFAULT_INLINE_SPAN } } : {}),
  }));
}

export function setFolderColor(layout: Layout, id: string, color: PaletteColor | undefined, now: number): Layout {
  return updateFolder(layout, id, now, (f) => {
    const next = { ...f };
    if (color === undefined) delete next.color;
    else next.color = color;
    return next;
  });
}

/**
 * Delete a Folder. Its Shortcuts leave the start page; their Bookmarks stay.
 * `removedBookmarkIds` lets the caller delete those Bookmarks only if the user ticked
 * "Also delete the bookmarks".
 */
export function deleteFolder(layout: Layout, id: string): { layout: Layout; removedBookmarkIds: string[] } {
  const folder = layout.folders.find((f) => f.id === id);
  if (!folder) throw new Error(`No Folder ${id}`);
  const removed = new Set(folder.shortcutIds);
  return {
    layout: {
      ...layout,
      folders: layout.folders.filter((f) => f.id !== id),
      shortcuts: layout.shortcuts.filter((s) => !removed.has(s.bookmarkId)),
    },
    removedBookmarkIds: [...folder.shortcutIds],
  };
}
