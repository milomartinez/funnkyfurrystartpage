import { describe, expect, it } from 'vitest';

import { createFolder, emptyLayout, placeBookmark, type Layout } from './layout';
import { reconcile } from './reconcile';

const NOW = 1;
const exists = (...ids: string[]) => (id: string) => ids.includes(id);

function sample(): Layout {
  let l = createFolder(emptyLayout(), { id: 'f', name: 'Work', cell: { row: 1, col: 0 }, now: NOW });
  l = placeBookmark(l, 'a', { kind: 'page', cell: { row: 0, col: 0 } }, NOW);
  l = placeBookmark(l, 'b', { kind: 'folder', folderId: 'f' }, NOW);
  l = placeBookmark(l, 'c', { kind: 'folder', folderId: 'f' }, NOW);
  return l;
}

describe('reconcile', () => {
  it('leaves a healthy layout untouched (same object, not changed)', () => {
    const l = sample();
    const r = reconcile(l, exists('a', 'b', 'c'));
    expect(r.changed).toBe(false);
    expect(r.layout).toBe(l);
  });

  it('drops Shortcuts whose Bookmark was deleted in Firefox, keeping the Folder', () => {
    const r = reconcile(sample(), exists('a', 'c'));
    expect(r.changed).toBe(true);
    expect(r.layout.shortcuts.map((s) => s.bookmarkId)).toEqual(['a', 'c']);
    expect(r.layout.folders[0]?.shortcutIds).toEqual(['c']);
  });

  it('keeps an emptied Folder', () => {
    const r = reconcile(sample(), exists('a'));
    expect(r.layout.folders).toHaveLength(1);
    expect(r.layout.folders[0]?.shortcutIds).toEqual([]);
  });

  it('repairs duplicates and double placement from damaged storage', () => {
    const l = sample();
    const damaged: Layout = {
      ...l,
      shortcuts: [...l.shortcuts, { bookmarkId: 'a', cell: { row: 5, col: 5 } }, { bookmarkId: 'b', cell: { row: 3, col: 3 } }],
      folders: [
        ...l.folders,
        { id: 'g', name: 'Dup', mode: 'popup', cell: { row: 2, col: 0 }, shortcutIds: ['b', 'ghost'], createdAt: 0, updatedAt: 0 },
      ],
    };
    // Make "b" also carry a cell, as if it were both on the page and in a Folder.
    damaged.shortcuts = damaged.shortcuts.map((s) => (s.bookmarkId === 'b' ? { ...s, cell: { row: 3, col: 3 } } : s));
    const r = reconcile(damaged, exists('a', 'b', 'c'));
    expect(r.changed).toBe(true);
    expect(r.layout.shortcuts.filter((s) => s.bookmarkId === 'a')).toHaveLength(1);
    expect(r.layout.shortcuts.find((s) => s.bookmarkId === 'b')?.cell).toBeUndefined();
    expect(r.layout.folders.map((f) => f.shortcutIds)).toEqual([['b', 'c'], []]);
  });

  it('drops a Shortcut that has no place at all', () => {
    const l: Layout = { ...emptyLayout(), shortcuts: [{ bookmarkId: 'x' }] };
    const r = reconcile(l, exists('x'));
    expect(r.layout.shortcuts).toEqual([]);
  });
});
