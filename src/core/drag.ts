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
import type { Cell, Span, WidgetConfig } from '@/shared/types';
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

export interface SizeLimits {
  min: Span;
  max: Span;
}

export interface ResizeContext {
  columns: number;
  now: number;
  /** A Widget's size limits (by type); without it, any size from 1×1. */
  widgetLimits?: (widget: WidgetConfig) => SizeLimits;
}

const ANY_SIZE: SizeLimits = { min: { cols: 1, rows: 1 }, max: { cols: Infinity, rows: Infinity } };

/**
 * Resize an Inline Folder (at least 2×2) or a Widget (within its type's limits) to
 * `span`, kept within those limits and the grid width from where it is shown. Refused
 * if it would overlap anything, or the item can't be resized. Also saves its displayed
 * cell, so it doesn't jump when the window is narrower than when it was placed.
 *
 * In a window too narrow for its smallest width (it's shown narrower than it is), only
 * its height can change; its saved width is kept.
 */
export function resizeGridItem(layout: Layout, key: string, span: Span, ctx: ResizeContext): DropResult {
  const [kind, ...rest] = key.split(':');
  const id = rest.join(':');
  let limits: SizeLimits;
  if (kind === 'folder') {
    if (layout.folders.find((f) => f.id === id)?.mode !== 'inline') return REFUSE;
    limits = { min: MIN_INLINE_SPAN, max: ANY_SIZE.max };
  } else if (kind === 'widget') {
    const widget = layout.widgets.find((w) => w.id === id);
    if (!widget) return REFUSE;
    limits = ctx.widgetLimits?.(widget) ?? ANY_SIZE;
  } else {
    return REFUSE;
  }
  const arrangement = arrange(gridItems(layout), ctx.columns);
  const cell = arrangement.cells.get(key);
  const shown = arrangement.spans.get(key);
  if (!cell || !shown) return REFUSE;
  const room = Math.max(1, ctx.columns) - cell.col;
  const rows = Math.min(Math.max(limits.min.rows, span.rows), limits.max.rows);
  let cols: number;
  let saveCols: number;
  if (room < limits.min.cols) {
    // Too narrow here to change the width: height only.
    if (span.cols !== shown.cols) return REFUSE;
    cols = shown.cols;
    saveCols = savedSpan(layout, key)?.cols ?? cols;
  } else {
    cols = Math.min(Math.max(limits.min.cols, span.cols), limits.max.cols, room);
    saveCols = cols;
  }
  if (occupants(arrangement, cell, { cols, rows }, key).length > 0) return REFUSE;
  const resized = { cell: { ...cell }, span: { cols: saveCols, rows } };
  return {
    ok: true,
    layout:
      kind === 'folder'
        ? { ...layout, folders: layout.folders.map((f) => (f.id === id ? { ...f, ...resized, updatedAt: ctx.now } : f)) }
        : { ...layout, widgets: layout.widgets.map((w) => (w.id === id ? { ...w, ...resized } : w)) },
  };
}

function savedSpan(layout: Layout, key: string): Span | undefined {
  const id = key.slice(key.indexOf(':') + 1);
  if (key.startsWith('folder:')) return layout.folders.find((f) => f.id === id)?.span;
  return layout.widgets.find((w) => w.id === id)?.span;
}

/** Resize an Inline Folder to `span` (see resizeGridItem). */
export function resizeInlineFolder(layout: Layout, folderId: string, span: Span, ctx: Pick<ResizeContext, 'columns' | 'now'>): DropResult {
  return resizeGridItem(layout, `folder:${folderId}`, span, ctx);
}

/** One Shift+arrow step: wider (→), narrower (←), taller (↓) or shorter (↑). */
export function stepSpan(span: Span, key: string): Span | undefined {
  switch (key) {
    case 'ArrowRight':
      return { cols: span.cols + 1, rows: span.rows };
    case 'ArrowLeft':
      return { cols: span.cols - 1, rows: span.rows };
    case 'ArrowDown':
      return { cols: span.cols, rows: span.rows + 1 };
    case 'ArrowUp':
      return { cols: span.cols, rows: span.rows - 1 };
    default:
      return undefined;
  }
}

/**
 * The Clock fitting its cities, by itself: make a Widget `rows` tall and, if it's
 * narrower than `minCols`, that wide. Refused if that would overlap anything where it's
 * shown now. Where the window is too narrow to show it `minCols` wide, only the height
 * changes. Never moves it: not the cell it's shown at (which can be moved just for this
 * window size), nor a width it's shown narrowed to.
 */
export function growWidget(
  layout: Layout,
  widgetId: string,
  size: { rows: number; minCols?: number },
  ctx: Pick<DropContext, 'columns'>,
): DropResult {
  const key = `widget:${widgetId}`;
  const widget = layout.widgets.find((w) => w.id === widgetId);
  const arrangement = arrange(gridItems(layout), ctx.columns);
  const cell = arrangement.cells.get(key);
  const shown = arrangement.spans.get(key);
  if (!widget || !cell || !shown) return REFUSE;
  const rows = Math.max(1, Math.round(size.rows));
  const minCols = size.minCols ?? 0;
  const widen = widget.span.cols < minCols && Math.max(1, ctx.columns) - cell.col >= minCols;
  const cols = widen ? minCols : widget.span.cols;
  if (cols === widget.span.cols && rows === widget.span.rows) return { ok: true, layout }; // nothing to do
  if (occupants(arrangement, cell, { cols: widen ? cols : shown.cols, rows }, key).length > 0) return REFUSE;
  return {
    ok: true,
    layout: { ...layout, widgets: layout.widgets.map((w) => (w.id === widgetId ? { ...w, span: { cols, rows } } : w)) },
  };
}

