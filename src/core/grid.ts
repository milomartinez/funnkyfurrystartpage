/**
 * Grid geometry (spec §2.4 "Page & layout").
 *
 * Saved cells are the user's intended positions. The grid on screen has as many
 * columns as the window allows; `arrange` maps saved cells to displayed cells for
 * that column count without changing what's saved, so widening the window again
 * restores the layout.
 */
import type { Cell, Span } from '@/shared/types';

export interface GridItem {
  /** Stable key, e.g. `shortcut:<bookmarkId>`, `folder:<id>`, `widget:<id>`. */
  key: string;
  cell: Cell;
  span: Span;
}

export interface Arrangement {
  /** Displayed top-left cell per item key. */
  cells: Map<string, Cell>;
  /** Displayed span per item key (clamped to the column count). */
  spans: Map<string, Span>;
  /** Number of rows in use. */
  rows: number;
}

const ONE: Span = { cols: 1, rows: 1 };

/** Column count as a safe positive integer: NaN, Infinity, 0 or negative become 1. */
function safeColumns(columns: number): number {
  return Number.isFinite(columns) && columns >= 1 ? Math.floor(columns) : 1;
}

class Occupancy {
  private taken = new Set<string>();

  constructor(private readonly columns: number) {}

  fits(cell: Cell, span: Span): boolean {
    if (cell.col < 0 || cell.row < 0 || cell.col + span.cols > this.columns) return false;
    for (let r = cell.row; r < cell.row + span.rows; r++) {
      for (let c = cell.col; c < cell.col + span.cols; c++) {
        if (this.taken.has(`${r},${c}`)) return false;
      }
    }
    return true;
  }

  take(cell: Cell, span: Span): void {
    for (let r = cell.row; r < cell.row + span.rows; r++) {
      for (let c = cell.col; c < cell.col + span.cols; c++) this.taken.add(`${r},${c}`);
    }
  }

  /** First cell, in reading order starting at row `fromRow`, where `span` fits. */
  firstFree(span: Span, fromRow = 0): Cell {
    for (let row = fromRow; ; row++) {
      for (let col = 0; col + span.cols <= this.columns; col++) {
        if (this.fits({ row, col }, span)) return { row, col };
      }
    }
  }
}

function clampSpan(span: Span, columns: number): Span {
  return { cols: Math.max(1, Math.min(span.cols, columns)), rows: Math.max(1, span.rows) };
}

function readingOrder(a: GridItem, b: GridItem): number {
  return a.cell.row - b.cell.row || a.cell.col - b.cell.col || a.key.localeCompare(b.key);
}

/**
 * Displayed positions for `columns` columns.
 * Pass 1: items whose saved cell fits and is free stay there.
 * Pass 2: the rest wrap to the first free cell in reading order, starting at their saved row.
 * Robust to overlapping saved cells (the later one in reading order wraps).
 */
export function arrange(items: readonly GridItem[], columns: number): Arrangement {
  const cols = safeColumns(columns);
  const grid = new Occupancy(cols);
  const cells = new Map<string, Cell>();
  const spans = new Map<string, Span>();
  const sorted = [...items].sort(readingOrder);
  const deferred: GridItem[] = [];

  for (const item of sorted) {
    const span = clampSpan(item.span, cols);
    spans.set(item.key, span);
    if (grid.fits(item.cell, span)) {
      grid.take(item.cell, span);
      cells.set(item.key, { ...item.cell });
    } else {
      deferred.push(item);
    }
  }
  for (const item of deferred) {
    const span = spans.get(item.key) ?? ONE;
    const cell = grid.firstFree(span, Math.max(0, item.cell.row));
    grid.take(cell, span);
    cells.set(item.key, cell);
  }

  let rows = 0;
  for (const [key, cell] of cells) rows = Math.max(rows, cell.row + (spans.get(key) ?? ONE).rows);
  return { cells, spans, rows };
}

/**
 * First empty cell in reading order on the displayed grid, adding a row when full.
 * Used for "+" picks and Toolbar seeding; the result is saved as the item's cell.
 */
export function firstEmptyCell(items: readonly GridItem[], columns: number, span: Span = ONE): Cell {
  const cols = safeColumns(columns);
  const { cells, spans } = arrange(items, cols);
  const grid = new Occupancy(cols);
  for (const [key, cell] of cells) grid.take(cell, spans.get(key) ?? ONE);
  return grid.firstFree(clampSpan(span, cols));
}

/** How many columns of `cellWidth` fit in `width`, with `gap` between them. */
export function columnsFor(width: number, cellWidth: number, gap: number): number {
  // Before layout/styles are ready, width and sizes can be 0 or NaN: show one column.
  return safeColumns((width + gap) / (cellWidth + gap));
}
