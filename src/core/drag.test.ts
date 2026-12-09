import { describe, expect, it } from 'vitest';

import { drop, resizeInlineFolder, type DropContext, type DropResult } from './drag';
import { createFolder, emptyLayout, folderOf, placeBookmark, setFolderMode, setShortcutColor, type Layout } from './layout';

const NOW = 7;
const ctx = (columns = 4): DropContext => {
  let n = 0;
  return { columns, now: NOW, newId: () => `new${++n}`, newFolderName: 'New Folder' };
};
const page = (row: number, col: number) => ({ kind: 'page' as const, cell: { row, col } });
const sc = (bookmarkId: string) => ({ kind: 'shortcut' as const, bookmarkId });
const fo = (folderId: string) => ({ kind: 'folder' as const, folderId });
const cell = (row: number, col: number) => ({ kind: 'cell' as const, cell: { row, col } });

function ok(r: DropResult): Layout {
  if (!r.ok) throw new Error('drop was refused');
  return r.layout;
}
const cellOf = (l: Layout, id: string) => l.shortcuts.find((s) => s.bookmarkId === id)?.cell;

/** a b . .   /   [F popup] . . .   with F containing x, y */
function sample(): Layout {
  let l = emptyLayout();
  l = placeBookmark(l, 'a', page(0, 0), NOW);
  l = placeBookmark(l, 'b', page(0, 1), NOW);
  l = createFolder(l, { id: 'F', name: 'Work', cell: { row: 1, col: 0 }, now: NOW });
  l = placeBookmark(l, 'x', { kind: 'folder', folderId: 'F' }, NOW);
  l = placeBookmark(l, 'y', { kind: 'folder', folderId: 'F' }, NOW);
  return l;
}

describe('drop on a cell', () => {
  it('moves a Shortcut to an empty cell', () => {
    expect(cellOf(ok(drop(sample(), sc('a'), cell(0, 3), ctx())), 'a')).toEqual({ row: 0, col: 3 });
  });

  it('swaps two one-cell items', () => {
    const l = ok(drop(sample(), sc('a'), cell(0, 1), ctx()));
    expect(cellOf(l, 'a')).toEqual({ row: 0, col: 1 });
    expect(cellOf(l, 'b')).toEqual({ row: 0, col: 0 });
  });

  it('swaps a Shortcut with a Popup Folder', () => {
    const l = ok(drop(sample(), sc('a'), cell(1, 0), ctx()));
    expect(cellOf(l, 'a')).toEqual({ row: 1, col: 0 });
    expect(l.folders[0]?.cell).toEqual({ row: 0, col: 0 });
  });

  it('takes a Shortcut out of a Folder onto an empty cell', () => {
    const l = ok(drop(sample(), sc('x'), cell(2, 2), ctx()));
    expect(cellOf(l, 'x')).toEqual({ row: 2, col: 2 });
    expect(folderOf(l, 'x')).toBeUndefined();
    expect(l.folders[0]?.shortcutIds).toEqual(['y']);
  });

  it('refuses to drop a Folder Shortcut onto an occupied cell (it has no cell to swap to)', () => {
    expect(drop(sample(), sc('x'), cell(0, 0), ctx()).ok).toBe(false);
  });

  it('places a Bookmark from the picker on an empty cell, refuses an occupied one', () => {
    expect(cellOf(ok(drop(sample(), sc('new'), cell(0, 2), ctx())), 'new')).toEqual({ row: 0, col: 2 });
    expect(drop(sample(), sc('new'), cell(0, 0), ctx()).ok).toBe(false);
  });

  it('refuses drops outside the grid or onto its own cell', () => {
    expect(drop(sample(), sc('a'), cell(0, 4), ctx(4)).ok).toBe(false);
    expect(drop(sample(), sc('a'), cell(0, 0), ctx()).ok).toBe(false);
  });

  it('moves an Inline Folder only where its whole block fits and is free', () => {
    const l = setFolderMode(sample(), 'F', 'inline', NOW); // 4×2 at (1,0)
    expect(drop(l, fo('F'), cell(3, 1), ctx(4)).ok).toBe(false); // would stick out
    expect(drop(l, fo('F'), cell(0, 0), ctx(4)).ok).toBe(false); // overlaps a and b, no swap for big items
    expect(ok(drop(l, fo('F'), cell(3, 0), ctx(4))).folders[0]?.cell).toEqual({ row: 3, col: 0 });
  });

  it('uses displayed positions when the window is narrower than when items were placed', () => {
    let l = placeBookmark(emptyLayout(), 'a', page(0, 0), NOW);
    l = placeBookmark(l, 'z', page(0, 5), NOW); // shown at (0,1) on 2 columns
    const r = ok(drop(l, sc('a'), cell(0, 1), ctx(2)));
    expect(cellOf(r, 'a')).toEqual({ row: 0, col: 1 });
    expect(cellOf(r, 'z')).toEqual({ row: 0, col: 0 });
  });
});

describe('drop to create a Folder (merge)', () => {
  it('creates a Popup Folder at the target cell, target first, and frees the dragged cell', () => {
    const l0 = setShortcutColor(sample(), 'b', 'red');
    const r = drop(l0, sc('a'), { kind: 'merge', bookmarkId: 'b' }, ctx());
    if (!r.ok) throw new Error('refused');
    const f = r.layout.folders.find((x) => x.id === r.createdFolderId);
    expect(f).toMatchObject({ name: 'New Folder', mode: 'popup', cell: { row: 0, col: 1 }, shortcutIds: ['b', 'a'] });
    expect(f?.color).toBeUndefined();
    expect(r.layout.shortcuts.every((s) => s.cell === undefined || s.bookmarkId === 'none')).toBe(true);
    expect(r.layout.shortcuts.find((s) => s.bookmarkId === 'b')?.color).toBe('red'); // keeps its own color
  });

  it('works for a Shortcut dragged out of a Folder or from the picker', () => {
    expect(drop(sample(), sc('x'), { kind: 'merge', bookmarkId: 'a' }, ctx()).ok).toBe(true);
    expect(drop(sample(), sc('fresh'), { kind: 'merge', bookmarkId: 'a' }, ctx()).ok).toBe(true);
  });

  it('never merges onto itself or onto a Shortcut inside a Folder (no Folder in a Folder)', () => {
    expect(drop(sample(), sc('a'), { kind: 'merge', bookmarkId: 'a' }, ctx()).ok).toBe(false);
    expect(drop(sample(), sc('a'), { kind: 'merge', bookmarkId: 'x' }, ctx()).ok).toBe(false);
  });

  it('a Folder can never be merged', () => {
    expect(drop(sample(), fo('F'), { kind: 'merge', bookmarkId: 'a' }, ctx()).ok).toBe(false);
  });
});

describe('drop into a Folder', () => {
  it('appends by default and inserts at an index', () => {
    let l = ok(drop(sample(), sc('a'), { kind: 'folder', folderId: 'F' }, ctx()));
    expect(l.folders[0]?.shortcutIds).toEqual(['x', 'y', 'a']);
    expect(cellOf(l, 'a')).toBeUndefined();
    l = ok(drop(l, sc('b'), { kind: 'folder', folderId: 'F', index: 0 }, ctx()));
    expect(l.folders[0]?.shortcutIds).toEqual(['b', 'x', 'y', 'a']);
  });

  it('reorders within the same Folder (index counts the current slots)', () => {
    // x y → drop x after y (index 2 in the current list)
    expect(ok(drop(sample(), sc('x'), { kind: 'folder', folderId: 'F', index: 2 }, ctx())).folders[0]?.shortcutIds).toEqual(['y', 'x']);
    expect(ok(drop(sample(), sc('y'), { kind: 'folder', folderId: 'F', index: 0 }, ctx())).folders[0]?.shortcutIds).toEqual(['y', 'x']);
    expect(drop(sample(), sc('x'), { kind: 'folder', folderId: 'F', index: 1 }, ctx()).ok).toBe(false); // same spot
    expect(drop(sample(), sc('x'), { kind: 'folder', folderId: 'F' }, ctx()).ok).toBe(false); // already in it
  });

  it('a Folder dropped on a Folder swaps places (never nests)', () => {
    let l = createFolder(sample(), { id: 'G', name: 'Fun', cell: { row: 1, col: 1 }, now: NOW });
    l = ok(drop(l, fo('G'), { kind: 'folder', folderId: 'F' }, ctx()));
    expect(l.folders.find((f) => f.id === 'G')?.cell).toEqual({ row: 1, col: 0 });
    expect(l.folders.find((f) => f.id === 'F')?.cell).toEqual({ row: 1, col: 1 });
    expect(l.folders.every((f) => !f.shortcutIds.includes('G'))).toBe(true);
  });

  it('refuses an unknown Folder', () => {
    expect(drop(sample(), sc('a'), { kind: 'folder', folderId: 'nope' }, ctx()).ok).toBe(false);
  });
});

describe('resizeInlineFolder', () => {
  const inline = () => setFolderMode(sample(), 'F', 'inline', NOW); // 4×2 at (1,0)

  it('resizes within limits', () => {
    expect(ok(resizeInlineFolder(inline(), 'F', { cols: 3, rows: 3 }, { columns: 4, now: NOW })).folders[0]?.span).toEqual({ cols: 3, rows: 3 });
  });

  it('clamps to at least 2×2 and to the grid width', () => {
    expect(ok(resizeInlineFolder(inline(), 'F', { cols: 1, rows: 1 }, { columns: 4, now: NOW })).folders[0]?.span).toEqual({ cols: 2, rows: 2 });
    expect(ok(resizeInlineFolder(inline(), 'F', { cols: 9, rows: 2 }, { columns: 4, now: NOW })).folders[0]?.span).toEqual({ cols: 4, rows: 2 });
  });

  it('refuses to overlap other items and ignores Popup Folders', () => {
    let l = inline();
    l = placeBookmark(l, 'c', page(3, 3), NOW);
    expect(resizeInlineFolder(l, 'F', { cols: 4, rows: 3 }, { columns: 4, now: NOW }).ok).toBe(false);
    expect(resizeInlineFolder(sample(), 'F', { cols: 3, rows: 3 }, { columns: 4, now: NOW }).ok).toBe(false);
  });
});
