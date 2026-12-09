import { describe, expect, it } from 'vitest';

import {
  autoScrollSpeed,
  cellAt,
  dropCell,
  folderDropIndex,
  folderKeyboardIndex,
  grabOffset,
  isArrowKey,
  keyboardAim,
  mergeCandidate,
  movedPastThreshold,
  resizeSpan,
  spareRow,
  stepCell, type GridGeometry } from './drag-target';
import { drop } from './drag';
import { createFolder, emptyLayout, placeBookmark } from './layout';

// 4 columns of 100 px with 10 px gaps (430 px wide), rows 50 px high: pitch 110 × 60.
const geo: GridGeometry = { left: 20, top: 100, width: 430, columns: 4, rowHeight: 50, gap: 10 };

describe('movedPastThreshold', () => {
  it('is false for small jitters and true from the threshold on', () => {
    expect(movedPastThreshold(3, 4, 6)).toBe(false);
    expect(movedPastThreshold(0, 6, 6)).toBe(true);
    expect(movedPastThreshold(-5, -5, 6)).toBe(true);
  });
});

describe('cellAt', () => {
  it('maps points to cells, counting a gap with the cell before it', () => {
    expect(cellAt(geo, 20, 100)).toEqual({ col: 0, row: 0 });
    expect(cellAt(geo, 20 + 105, 100 + 55)).toEqual({ col: 0, row: 0 }); // in the gaps
    expect(cellAt(geo, 20 + 110, 100 + 60)).toEqual({ col: 1, row: 1 });
    expect(cellAt(geo, 20 + 429, 100 + 250)).toEqual({ col: 3, row: 4 });
  });

  it('clamps points outside the grid to its columns and to row 0', () => {
    expect(cellAt(geo, -500, 0)).toEqual({ col: 0, row: 0 });
    expect(cellAt(geo, 5000, 100)).toEqual({ col: 3, row: 0 });
  });

  it('copes with a grid that is not measured yet', () => {
    expect(cellAt({ left: 0, top: 0, width: 0, columns: NaN, rowHeight: NaN, gap: NaN }, 50, 50)).toEqual({ col: 0, row: 50 });
  });
});

describe('grabOffset', () => {
  it('is the grabbed cell within the item, clamped to its span', () => {
    expect(grabOffset({ col: 3, row: 2 }, { col: 2, row: 1 }, { cols: 4, rows: 2 })).toEqual({ col: 1, row: 1 });
    expect(grabOffset({ col: 9, row: 9 }, { col: 0, row: 0 }, { cols: 1, rows: 1 })).toEqual({ col: 0, row: 0 });
  });
});

describe('dropCell', () => {
  it('subtracts the grab offset', () => {
    expect(dropCell({ col: 3, row: 4 }, { col: 1, row: 1 }, { cols: 2, rows: 2 }, 6)).toEqual({ col: 2, row: 3 });
  });

  it('keeps wide items inside the columns and rows at 0 or more', () => {
    expect(dropCell({ col: 5, row: 0 }, { col: 0, row: 1 }, { cols: 4, rows: 2 }, 6)).toEqual({ col: 2, row: 0 });
    expect(dropCell({ col: 0, row: 0 }, { col: 1, row: 0 }, { cols: 2, rows: 1 }, 6)).toEqual({ col: 0, row: 0 });
    expect(dropCell({ col: 2, row: 0 }, { col: 0, row: 0 }, { cols: 9, rows: 1 }, 3)).toEqual({ col: 0, row: 0 });
  });
});

describe('mergeCandidate', () => {
  // a b F .   with F a Popup Folder
  let l = emptyLayout();
  l = placeBookmark(l, 'a', { kind: 'page', cell: { row: 0, col: 0 } }, 1);
  l = placeBookmark(l, 'b', { kind: 'page', cell: { row: 0, col: 1 } }, 1);
  l = createFolder(l, { id: 'F', name: 'Work', cell: { row: 0, col: 2 }, now: 1 });
  l = placeBookmark(l, 'x', { kind: 'folder', folderId: 'F' }, 1);
  const a = { kind: 'shortcut' as const, bookmarkId: 'a' };

  it('is the Shortcut on the grid under the pointer', () => {
    expect(mergeCandidate(l, a, { row: 0, col: 1 }, 4)).toBe('b');
  });

  it('is undefined over the dragged Shortcut itself, a Folder or an empty cell', () => {
    expect(mergeCandidate(l, a, { row: 0, col: 0 }, 4)).toBeUndefined();
    expect(mergeCandidate(l, a, { row: 0, col: 2 }, 4)).toBeUndefined();
    expect(mergeCandidate(l, a, { row: 0, col: 3 }, 4)).toBeUndefined();
  });

  it('works for a Shortcut dragged out of a Folder, but never for a Folder', () => {
    expect(mergeCandidate(l, { kind: 'shortcut', bookmarkId: 'x' }, { row: 0, col: 0 }, 4)).toBe('a');
    expect(mergeCandidate(l, { kind: 'folder', folderId: 'F' }, { row: 0, col: 0 }, 4)).toBeUndefined();
  });
});

describe('folderDropIndex', () => {
  // F holds x y z; a is on the grid.
  let l = emptyLayout();
  l = placeBookmark(l, 'a', { kind: 'page', cell: { row: 0, col: 0 } }, 1);
  l = createFolder(l, { id: 'F', name: 'Work', cell: { row: 0, col: 1 }, now: 1 });
  for (const id of ['x', 'y', 'z']) l = placeBookmark(l, id, { kind: 'folder', folderId: 'F' }, 1);
  const ids = ['x', 'y', 'z'];

  /** Order in F after dropping `dragged` before/after `hovered`, or 'refused'. */
  function after(dragged: string, hovered: string, isAfter: boolean) {
    const index = folderDropIndex(ids, dragged, hovered, isAfter);
    if (index === undefined) return 'none';
    const r = drop(l, { kind: 'shortcut', bookmarkId: dragged }, { kind: 'folder', folderId: 'F', index }, {
      columns: 4,
      now: 2,
      newId: () => 'n',
      newFolderName: 'New Folder',
    });
    return r.ok ? r.layout.folders[0]?.shortcutIds.join('') : 'refused';
  }

  it('moves forward and backward within the Folder', () => {
    expect(after('x', 'z', true)).toBe('yzx');
    expect(after('x', 'z', false)).toBe('yxz');
    expect(after('z', 'x', false)).toBe('zxy');
    expect(after('z', 'x', true)).toBe('xzy');
  });

  it('refuses drops that would not change the order', () => {
    expect(after('x', 'y', false)).toBe('refused');
    expect(after('y', 'x', true)).toBe('refused');
  });

  it('inserts a Shortcut from elsewhere before or after the hovered one', () => {
    expect(after('a', 'y', false)).toBe('xayz');
    expect(after('a', 'z', true)).toBe('xyza');
  });

  it('is undefined over the dragged Shortcut itself or a stranger', () => {
    expect(folderDropIndex(ids, 'x', 'x', true)).toBeUndefined();
    expect(folderDropIndex(ids, 'x', 'q', true)).toBeUndefined();
  });
});

describe('resizeSpan', () => {
  it('reaches from the item to the cell under the pointer', () => {
    expect(resizeSpan({ col: 1, row: 2 }, { col: 3, row: 4 })).toEqual({ cols: 3, rows: 3 });
  });
  it('is at least one cell, even above or left of the item', () => {
    expect(resizeSpan({ col: 2, row: 2 }, { col: 0, row: 0 })).toEqual({ cols: 1, rows: 1 });
  });
});

describe('autoScrollSpeed', () => {
  it('is 0 away from the edges', () => {
    expect(autoScrollSpeed(400, 800, 60, 18)).toBe(0);
    expect(autoScrollSpeed(60, 800, 60, 18)).toBe(0);
    expect(autoScrollSpeed(740, 800, 60, 18)).toBe(0);
  });

  it('scrolls up near the top and down near the bottom, faster closer to the edge', () => {
    expect(autoScrollSpeed(30, 800, 60, 18)).toBe(-9);
    expect(autoScrollSpeed(0, 800, 60, 18)).toBe(-18);
    expect(autoScrollSpeed(-50, 800, 60, 18)).toBe(-18);
    expect(autoScrollSpeed(770, 800, 60, 18)).toBe(9);
    expect(autoScrollSpeed(900, 800, 60, 18)).toBe(18);
  });

  it('is 0 in a window too short to have edges, or with bad input', () => {
    expect(autoScrollSpeed(10, 100, 60, 18)).toBe(0);
    expect(autoScrollSpeed(NaN, 800, 60, 18)).toBe(0);
  });
});

describe('keyboard moves', () => {
  // a b F .   with F a Popup Folder holding x y z
  let l = emptyLayout();
  l = placeBookmark(l, 'a', { kind: 'page', cell: { row: 0, col: 0 } }, 1);
  l = placeBookmark(l, 'b', { kind: 'page', cell: { row: 0, col: 1 } }, 1);
  l = createFolder(l, { id: 'F', name: 'Work', cell: { row: 0, col: 2 }, now: 1 });
  for (const id of ['x', 'y', 'z']) l = placeBookmark(l, id, { kind: 'folder', folderId: 'F' }, 1);
  const a = { kind: 'shortcut' as const, bookmarkId: 'a' };
  const one = { cols: 1, rows: 1 };

  it('knows the arrow keys', () => {
    expect(isArrowKey('ArrowUp')).toBe(true);
    expect(isArrowKey('Enter')).toBe(false);
  });

  it('steps one cell, kept inside the columns and the rows in use plus one', () => {
    expect(stepCell({ col: 1, row: 1 }, 'ArrowRight', one, 4, 3)).toEqual({ col: 2, row: 1 });
    expect(stepCell({ col: 0, row: 0 }, 'ArrowLeft', one, 4, 3)).toEqual({ col: 0, row: 0 });
    expect(stepCell({ col: 0, row: 0 }, 'ArrowUp', one, 4, 3)).toEqual({ col: 0, row: 0 });
    expect(stepCell({ col: 0, row: 3 }, 'ArrowDown', one, 4, 3)).toEqual({ col: 0, row: 3 });
    expect(stepCell({ col: 2, row: 0 }, 'ArrowRight', { cols: 2, rows: 2 }, 4, 3)).toEqual({ col: 2, row: 0 });
    expect(stepCell({ col: 1, row: 1 }, 'Enter', one, 4, 3)).toEqual({ col: 1, row: 1 });
  });

  it('counts the first empty row', () => {
    expect(spareRow(l, 4)).toBe(1);
  });

  it('aims a Shortcut into a Folder, at a choice over another Shortcut, else at the cell', () => {
    expect(keyboardAim(l, a, { row: 0, col: 2 }, 4)).toEqual({ kind: 'drop', target: { kind: 'folder', folderId: 'F' } });
    expect(keyboardAim(l, a, { row: 0, col: 1 }, 4)).toEqual({
      kind: 'choose',
      bookmarkId: 'b',
      swap: { kind: 'cell', cell: { row: 0, col: 1 } },
    });
    expect(keyboardAim(l, a, { row: 0, col: 3 }, 4)).toEqual({ kind: 'drop', target: { kind: 'cell', cell: { row: 0, col: 3 } } });
    expect(keyboardAim(l, a, { row: 0, col: 0 }, 4)).toEqual({ kind: 'drop', target: { kind: 'cell', cell: { row: 0, col: 0 } } });
  });

  it('aims a Folder at the cell, whatever is there', () => {
    expect(keyboardAim(l, { kind: 'folder', folderId: 'F' }, { row: 0, col: 1 }, 4)).toEqual({
      kind: 'drop',
      target: { kind: 'cell', cell: { row: 0, col: 1 } },
    });
  });

  it('gives the drop index for a position inside the Folder', () => {
    const order = (dragged: string, position: number) => {
      const index = folderKeyboardIndex(['x', 'y', 'z'], dragged, position);
      if (index === undefined) return 'none';
      const r = drop(l, { kind: 'shortcut', bookmarkId: dragged }, { kind: 'folder', folderId: 'F', index }, {
        columns: 4,
        now: 2,
        newId: () => 'n',
        newFolderName: 'New Folder',
      });
      return r.ok ? r.layout.folders[0]?.shortcutIds.join('') : 'refused';
    };
    expect(order('x', 1)).toBe('yxz');
    expect(order('x', 2)).toBe('yzx');
    expect(order('z', 0)).toBe('zxy');
    expect(order('y', 1)).toBe('none');
    expect(order('y', 9)).toBe('xzy');
  });
});
