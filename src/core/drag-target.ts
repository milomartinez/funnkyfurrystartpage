/**
 * Where a drag is pointing (Phase 3 plan, "Picking the target"). Pure geometry: the UI
 * measures the grid and passes it in, so this is testable without a DOM.
 */
import type { Cell, Span } from '@/shared/types';
import { occupants, sourceKey, type DragSource, type DropTarget } from './drag';
import { arrange } from './grid';
import { gridItems, type Layout } from './layout';

/** The grid as measured on screen, in viewport (client) pixels. */
export interface GridGeometry {
  left: number;
  top: number;
  /** Content width of the grid. */
  width: number;
  columns: number;
  rowHeight: number;
  gap: number;
}

/** How far (px) the pointer must move before a press becomes a drag; less is a click. */
export const DRAG_THRESHOLD = 6;

/**
 * Touch: how long (ms) a finger must rest on an item before it lifts for dragging.
 * Moving sooner is a scroll, as on a phone home screen.
 */
export const TOUCH_HOLD_MS = 300;

/** Outside Edit mode, holding this long (ms) on the start page enters Edit mode. */
export const LONG_PRESS_MS = 500;

/** Moving more than this (px) while waiting for a hold cancels it (it's a scroll or a drag). */
export const HOLD_SLOP_PX = 10;

/** Dragging within this many px of the window's top or bottom edge scrolls the page. */
export const AUTO_SCROLL_EDGE_PX = 60;

/** Fastest auto-scroll, in px per frame (at the very edge). */
export const AUTO_SCROLL_MAX_PX = 18;

/** How long (ms) a Shortcut must be held over another before they merge into a Folder. */
export const MERGE_DELAY_MS = 500;

/** Moving more than this (px) while waiting to merge starts the wait again. */
export const MERGE_STILL_PX = 8;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const safeColumns = (columns: number) => (Number.isFinite(columns) && columns >= 1 ? Math.floor(columns) : 1);
const finite = (n: number, fallback = 0) => (Number.isFinite(n) ? n : fallback);

/** True once the pointer has moved at least `threshold` px from where it was pressed. */
export function movedPastThreshold(dx: number, dy: number, threshold = DRAG_THRESHOLD): boolean {
  return dx * dx + dy * dy >= threshold * threshold;
}

/**
 * The displayed cell under a point. Columns are as wide as the grid allows (they stretch
 * to fill it), so their width comes from the measured width, not from --cell-width.
 * Points left/right of the grid clamp to the first/last column; points above it to row 0.
 */
export function cellAt(geo: GridGeometry, x: number, y: number): Cell {
  const cols = safeColumns(geo.columns);
  const gap = Math.max(0, finite(geo.gap));
  const colWidth = Math.max(1, (finite(geo.width) - gap * (cols - 1)) / cols);
  const rowHeight = Math.max(1, finite(geo.rowHeight, 1));
  const col = Math.floor((finite(x) - finite(geo.left)) / (colWidth + gap));
  const row = Math.floor((finite(y) - finite(geo.top)) / (rowHeight + gap));
  return { col: clamp(col, 0, cols - 1), row: Math.max(0, row) };
}

/** Which of an item's own cells was grabbed (so a wide item keeps its offset under the pointer). */
export function grabOffset(pointerCell: Cell, itemCell: Cell, span: Span): Cell {
  return {
    col: clamp(pointerCell.col - itemCell.col, 0, Math.max(0, span.cols - 1)),
    row: clamp(pointerCell.row - itemCell.row, 0, Math.max(0, span.rows - 1)),
  };
}

/** Top-left cell the item would land on, kept inside the grid's columns. */
export function dropCell(pointerCell: Cell, grab: Cell, span: Span, columns: number): Cell {
  const cols = safeColumns(columns);
  const maxCol = cols - clamp(span.cols, 1, cols);
  return {
    col: clamp(pointerCell.col - grab.col, 0, maxCol),
    row: Math.max(0, pointerCell.row - grab.row),
  };
}

/**
 * The Shortcut on the grid that a dragged Shortcut would merge with if held at
 * `pointerCell`, as its bookmark id; undefined if there's none (empty cell, a Folder or
 * Widget, the dragged item itself, or the source isn't a Shortcut). Uses the saved
 * layout's displayed positions, the same ones the drop rules use.
 */
export function mergeCandidate(layout: Layout, source: DragSource, pointerCell: Cell, columns: number): string | undefined {
  if (source.kind !== 'shortcut') return undefined;
  const hits = occupants(arrange(gridItems(layout), columns), pointerCell, { cols: 1, rows: 1 }, sourceKey(source));
  const [hit] = hits;
  if (hits.length !== 1 || !hit?.startsWith('shortcut:')) return undefined;
  return hit.slice('shortcut:'.length);
}

/**
 * The `index` to drop with (core/drag.ts `folder` target) so that the dragged Shortcut
 * lands just before (or `after`) the hovered one. Positions are counted among the
 * Folder's other Shortcuts, whose order the preview never changes, so the result stays
 * put while the preview moves the dragged one around. Undefined if `hoveredId` isn't in
 * the Folder or is the dragged Shortcut.
 */
export function folderDropIndex(shortcutIds: readonly string[], draggedId: string, hoveredId: string, after: boolean): number | undefined {
  if (hoveredId === draggedId) return undefined;
  const others = shortcutIds.filter((id) => id !== draggedId);
  const position = others.indexOf(hoveredId);
  if (position < 0) return undefined;
  const k = position + (after ? 1 : 0);
  const from = shortcutIds.indexOf(draggedId);
  // Moving within the Folder: the drop rules take its own slot out before inserting.
  return from >= 0 && k >= from ? k + 1 : k;
}

/**
 * The span a resize handle asks for: from the item's top-left cell to the cell under
 * the pointer, inclusive. At least 1×1; the resize rules clamp it further.
 */
export function resizeSpan(itemCell: Cell, pointerCell: Cell): Span {
  return {
    cols: Math.max(1, pointerCell.col - itemCell.col + 1),
    rows: Math.max(1, pointerCell.row - itemCell.row + 1),
  };
}

/**
 * Auto-scroll speed (px per frame) for a pointer at `y` in a window `height` px tall:
 * negative (up) near the top edge, positive (down) near the bottom, faster closer to
 * the edge, 0 elsewhere.
 */
export function autoScrollSpeed(y: number, height: number, edge = AUTO_SCROLL_EDGE_PX, max = AUTO_SCROLL_MAX_PX): number {
  if (!Number.isFinite(y) || !Number.isFinite(height) || height <= 2 * edge) return 0;
  const speed = (depth: number) => Math.ceil(max * Math.min(1, depth / edge));
  if (y < edge) return -speed(edge - y);
  if (y > height - edge) return speed(y - (height - edge));
  return 0;
}

// ── Keyboard moves (spec §2.4 "Keyboard": Enter picks up, arrows move, Enter drops) ──

const ARROWS: Record<string, Cell> = {
  ArrowLeft: { col: -1, row: 0 },
  ArrowRight: { col: 1, row: 0 },
  ArrowUp: { col: 0, row: -1 },
  ArrowDown: { col: 0, row: 1 },
};

/** True for the four arrow keys. */
export function isArrowKey(key: string): boolean {
  return key in ARROWS;
}

/**
 * Where an arrow key moves a lifted grid item's top-left cell: one cell, kept inside the
 * columns and between row 0 and `maxRow` (the first empty row, so it can go below
 * everything). The same cell if it can't move that way.
 */
export function stepCell(cell: Cell, key: string, span: Span, columns: number, maxRow: number): Cell {
  const d = ARROWS[key] ?? { col: 0, row: 0 };
  const cols = safeColumns(columns);
  return {
    col: clamp(cell.col + d.col, 0, cols - clamp(span.cols, 1, cols)),
    row: clamp(cell.row + d.row, 0, Math.max(0, maxRow)),
  };
}

/** The first row below everything on the displayed grid. */
export function spareRow(layout: Layout, columns: number): number {
  return arrange(gridItems(layout), columns).rows;
}

/**
 * What a keyboard drop at `cell` means. A Shortcut over a Folder goes into it; over
 * another Shortcut, the user chooses between swapping and making a Folder (there's no
 * hover delay on a keyboard); anywhere else it's a cell drop.
 */
export type KeyboardAim =
  | { kind: 'drop'; target: DropTarget }
  | { kind: 'choose'; bookmarkId: string; swap: DropTarget };

export function keyboardAim(layout: Layout, source: DragSource, cell: Cell, columns: number): KeyboardAim {
  const onCell: DropTarget = { kind: 'cell', cell: { ...cell } };
  if (source.kind !== 'shortcut') return { kind: 'drop', target: onCell };
  const hits = occupants(arrange(gridItems(layout), columns), cell, { cols: 1, rows: 1 }, sourceKey(source));
  const [hit] = hits;
  if (hits.length === 1 && hit?.startsWith('folder:')) {
    return { kind: 'drop', target: { kind: 'folder', folderId: hit.slice('folder:'.length) } };
  }
  if (hits.length === 1 && hit?.startsWith('shortcut:')) {
    return { kind: 'choose', bookmarkId: hit.slice('shortcut:'.length), swap: onCell };
  }
  return { kind: 'drop', target: onCell };
}

/**
 * The `index` to drop with so a Shortcut moved by keyboard inside its Folder ends up at
 * `position` (0-based, among all its Shortcuts). Undefined if that's where it already is.
 */
export function folderKeyboardIndex(shortcutIds: readonly string[], draggedId: string, position: number): number | undefined {
  const from = shortcutIds.indexOf(draggedId);
  if (from < 0) return undefined;
  const p = clamp(position, 0, shortcutIds.length - 1);
  if (p === from) return undefined;
  return p > from ? p + 1 : p; // the drop rules take its own slot out first
}
