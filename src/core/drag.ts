/**
 * What a drop means (spec §2.1 "Edit mode", "Drop to create a Folder"; Phase 3 plan).
 * The UI works out the source and the target under the pointer; these rules decide the
 * new layout, or refuse (the item snaps back). Coordinates are displayed cells: what
 * the user sees for the current column count. Only the moved items get new saved cells.
 *
 * - Empty cell(s): the item moves there.
 * - Occupied cell: swap if the item and the single occupant are both one cell and the
 *   item is on the grid; otherwise refuse.
 * - Shortcut held over a Shortcut on the grid: merge into a new Popup Folder at the
 *   target's cell, target first ("New Folder", no color).
 * - Shortcut onto a Folder: into it (at `index`, or at the end).
 * - Folder onto a Folder: never nested; treated as a cell drop.
 */
import type { Cell, Span } from '@/shared/types';
import { arrange, type Arrangement } from './grid';
import {
  createFolder,
  folderOf,
  gridItems,
  moveGridItem,
  placeBookmark,
  type Layout,
} from './layout';

export type DragSource =
  /** A Shortcut (on the grid or in a Folder), or a Bookmark dragged from the picker. */
  | { kind: 'shortcut'; bookmarkId: string }
  | { kind: 'folder'; folderId: string }
  | { kind: 'widget'; widgetId: string };

export type DropTarget =
  | { kind: 'cell'; cell: Cell }
  | { kind: 'merge'; bookmarkId: string }
  | { kind: 'folder'; folderId: string; index?: number };

export interface DropContext {
  columns: number;
  now: number;
  newId: () => string;
  /** Localized "New Folder". */
  newFolderName: string;
}

export type DropResult = { ok: true; layout: Layout; createdFolderId?: string } | { ok: false };

const REFUSE: DropResult = { ok: false };
const ONE: Span = { cols: 1, rows: 1 };

export function sourceKey(source: DragSource): string {
  if (source.kind === 'shortcut') return `shortcut:${source.bookmarkId}`;
  if (source.kind === 'folder') return `folder:${source.folderId}`;
  return `widget:${source.widgetId}`;
}

/** Keys of items whose displayed footprint overlaps `cell`+`span`, ignoring `exclude`. */
export function occupants(arrangement: Arrangement, cell: Cell, span: Span, exclude?: string): string[] {
  const hits: string[] = [];
  for (const [key, c] of arrangement.cells) {
    if (key === exclude) continue;
    const s = arrangement.spans.get(key) ?? ONE;
    const overlaps =
      c.col < cell.col + span.cols && cell.col < c.col + s.cols && c.row < cell.row + span.rows && cell.row < c.row + s.rows;
    if (overlaps) hits.push(key);
  }
  return hits;
}

function dropOnCell(layout: Layout, source: DragSource, cell: Cell, ctx: DropContext): DropResult {
  const arrangement = arrange(gridItems(layout), ctx.columns);
  const key = sourceKey(source);
  const fromCell = arrangement.cells.get(key); // undefined: from a Folder or the picker
  const span = arrangement.spans.get(key) ?? ONE;
  if (cell.col < 0 || cell.row < 0 || cell.col + span.cols > Math.max(1, ctx.columns)) return REFUSE;
  if (fromCell && fromCell.row === cell.row && fromCell.col === cell.col) return REFUSE; // didn't move

  const hits = occupants(arrangement, cell, span, key);
  if (hits.length === 0) {
    const layoutNext =
      source.kind === 'shortcut' && !fromCell
        ? placeBookmark(layout, source.bookmarkId, { kind: 'page', cell }, ctx.now)
        : moveGridItem(layout, key, cell, ctx.now);
    return { ok: true, layout: layoutNext };
  }

  // Swap two one-cell items that are both on the grid.
  const [other] = hits;
  const otherSpan = other ? arrangement.spans.get(other) : undefined;
  const otherCell = other ? arrangement.cells.get(other) : undefined;
  const oneCell = (s: Span | undefined) => s?.cols === 1 && s.rows === 1;
  if (hits.length === 1 && other && otherCell && fromCell && oneCell(span) && oneCell(otherSpan)) {
    let next = moveGridItem(layout, key, otherCell, ctx.now);
    next = moveGridItem(next, other, fromCell, ctx.now);
    return { ok: true, layout: next };
  }
  return REFUSE;
}

function merge(layout: Layout, bookmarkId: string, targetId: string, ctx: DropContext): DropResult {
  if (bookmarkId === targetId) return REFUSE;
  const target = layout.shortcuts.find((s) => s.bookmarkId === targetId);
  if (!target?.cell) return REFUSE; // only Shortcuts directly on the start page merge
  const folderId = ctx.newId();
  let next = createFolder(layout, { id: folderId, name: ctx.newFolderName, cell: target.cell, now: ctx.now });
  next = placeBookmark(next, targetId, { kind: 'folder', folderId }, ctx.now);
  next = placeBookmark(next, bookmarkId, { kind: 'folder', folderId }, ctx.now);
  return { ok: true, layout: next, createdFolderId: folderId };
}

function intoFolder(layout: Layout, bookmarkId: string, folderId: string, index: number | undefined, ctx: DropContext): DropResult {
  const folder = layout.folders.find((f) => f.id === folderId);
  if (!folder) return REFUSE;
  let at = index === undefined ? undefined : Math.max(0, Math.min(index, folder.shortcutIds.length));
  const current = folderOf(layout, bookmarkId);
  if (current?.id === folderId) {
    const from = folder.shortcutIds.indexOf(bookmarkId);
    if (at === undefined) return REFUSE; // already in it, no position: nothing to do
    if (from < at) at -= 1; // its own slot disappears before re-inserting
    if (from === at) return REFUSE;
  }
  return { ok: true, layout: placeBookmark(layout, bookmarkId, { kind: 'folder', folderId }, ctx.now, at) };
}

/** The layout after dropping `source` on `target`, or `{ ok: false }` if the drop is refused. */
export function drop(layout: Layout, source: DragSource, target: DropTarget, ctx: DropContext): DropResult {
  try {
    if (target.kind === 'cell') return dropOnCell(layout, source, target.cell, ctx);
    if (source.kind !== 'shortcut') {
      // Folders and Widgets never go inside anything: a drop on an item is a cell drop there.
      if (target.kind === 'folder') {
        const cell = arrange(gridItems(layout), ctx.columns).cells.get(`folder:${target.folderId}`);
        return cell ? dropOnCell(layout, source, cell, ctx) : REFUSE;
      }
      return REFUSE;
    }
    if (target.kind === 'merge') return merge(layout, source.bookmarkId, target.bookmarkId, ctx);
    return intoFolder(layout, source.bookmarkId, target.folderId, target.index, ctx);
  } catch {
    return REFUSE;
  }
}

export const MIN_INLINE_SPAN: Span = { cols: 2, rows: 2 };

/**
 * Resize an Inline Folder to `span` (at least 2×2, at most the grid width from where it
 * is shown). Refused if it would overlap anything. Also saves its displayed cell, so it
 * doesn't jump when the window is narrower than when it was placed.
 */
export function resizeInlineFolder(layout: Layout, folderId: string, span: Span, ctx: Pick<DropContext, 'columns' | 'now'>): DropResult {
  const folder = layout.folders.find((f) => f.id === folderId);
  if (folder?.mode !== 'inline') return REFUSE;
  const key = `folder:${folderId}`;
  const arrangement = arrange(gridItems(layout), ctx.columns);
  const cell = arrangement.cells.get(key);
  if (!cell) return REFUSE;
  const cols = Math.max(MIN_INLINE_SPAN.cols, Math.min(span.cols, Math.max(1, ctx.columns) - cell.col));
  const rows = Math.max(MIN_INLINE_SPAN.rows, span.rows);
  if (cols < MIN_INLINE_SPAN.cols) return REFUSE; // not enough room at this position
  const next: Span = { cols, rows };
  if (occupants(arrangement, cell, next, key).length > 0) return REFUSE;
  return {
    ok: true,
    layout: {
      ...layout,
      folders: layout.folders.map((f) => (f.id === folderId ? { ...f, cell: { ...cell }, span: next, updatedAt: ctx.now } : f)),
    },
  };
}
