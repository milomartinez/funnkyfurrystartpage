import { describe, expect, it } from 'vitest';

import { arrange, columnsFor, firstEmptyCell, type GridItem } from './grid';

const item = (key: string, row: number, col: number, cols = 1, rows = 1): GridItem => ({
  key,
  cell: { row, col },
  span: { cols, rows },
});

describe('arrange', () => {
  it('keeps saved cells that fit', () => {
    const { cells, rows } = arrange([item('a', 0, 0), item('b', 1, 3)], 6);
    expect(cells.get('a')).toEqual({ row: 0, col: 0 });
    expect(cells.get('b')).toEqual({ row: 1, col: 3 });
    expect(rows).toBe(2);
  });

  it('wraps items that no longer fit to the next free cell, from their saved row', () => {
    // Saved on a 6-column screen, shown on 4 columns.
    const items = [item('a', 0, 0), item('b', 0, 4), item('c', 0, 5), item('d', 1, 0)];
    const { cells } = arrange(items, 4);
    expect(cells.get('a')).toEqual({ row: 0, col: 0 });
    expect(cells.get('d')).toEqual({ row: 1, col: 0 }); // fits, keeps its place
    expect(cells.get('b')).toEqual({ row: 0, col: 1 });
    expect(cells.get('c')).toEqual({ row: 0, col: 2 });
  });

  it('restores saved positions when the window is wide again (nothing saved changes)', () => {
    const items = [item('a', 0, 0), item('b', 0, 5)];
    arrange(items, 3);
    expect(arrange(items, 6).cells.get('b')).toEqual({ row: 0, col: 5 });
  });

  it('places multi-cell items without overlap', () => {
    const items = [item('wide', 0, 0, 4, 2), item('x', 0, 2)];
    const { cells } = arrange(items, 6);
    expect(cells.get('wide')).toEqual({ row: 0, col: 0 });
    expect(cells.get('x')).toEqual({ row: 0, col: 4 }); // its saved cell is covered by "wide"
  });

  it('clamps items wider than the grid', () => {
    const { cells, spans } = arrange([item('w', 0, 0, 4, 1)], 2);
    expect(spans.get('w')).toEqual({ cols: 2, rows: 1 });
    expect(cells.get('w')).toEqual({ row: 0, col: 0 });
  });

  it('resolves two items saved on the same cell (later in reading order wraps)', () => {
    const { cells } = arrange([item('b', 0, 0), item('a', 0, 0)], 3);
    expect(cells.get('a')).toEqual({ row: 0, col: 0 });
    expect(cells.get('b')).toEqual({ row: 0, col: 1 });
  });
});

describe('firstEmptyCell', () => {
  it('scans left to right, top to bottom', () => {
    expect(firstEmptyCell([item('a', 0, 0), item('b', 0, 1)], 3)).toEqual({ row: 0, col: 2 });
  });

  it('adds a row when the grid is full', () => {
    expect(firstEmptyCell([item('a', 0, 0), item('b', 0, 1)], 2)).toEqual({ row: 1, col: 0 });
  });

  it('finds room for a multi-cell span', () => {
    expect(firstEmptyCell([item('a', 0, 1)], 4, { cols: 2, rows: 1 })).toEqual({ row: 0, col: 2 });
  });

  it('uses the displayed arrangement, not saved cells off-screen', () => {
    // "b" is saved at col 5 but shown at (0,1) on 3 columns.
    expect(firstEmptyCell([item('a', 0, 0), item('b', 0, 5)], 3)).toEqual({ row: 0, col: 2 });
  });
});

describe('columnsFor', () => {
  it('fits as many cells as the width allows, at least one', () => {
    expect(columnsFor(1000, 200, 12)).toBe(4);
    expect(columnsFor(1060, 200, 12)).toBe(5);
    expect(columnsFor(50, 200, 12)).toBe(1);
  });

  it('returns 1 for unmeasured or broken sizes instead of NaN/Infinity', () => {
    expect(columnsFor(0, 0, 0)).toBe(1);
    expect(columnsFor(800, NaN, 12)).toBe(1);
    expect(columnsFor(800, 0, 0)).toBe(1);
  });
});

describe('bad column counts', () => {
  it('arrange and firstEmptyCell treat NaN/0/Infinity as one column (and terminate)', () => {
    for (const c of [NaN, 0, -3, Infinity]) {
      expect(firstEmptyCell([item('a', 0, 0)], c)).toEqual({ row: 1, col: 0 });
      expect(arrange([item('a', 0, 2)], c).cells.get('a')).toEqual({ row: 0, col: 0 });
    }
  });
});
