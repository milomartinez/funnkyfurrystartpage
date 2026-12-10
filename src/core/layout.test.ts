import { describe, expect, it } from 'vitest';

import {
  createFolder,
  deleteFolder,
  emptyLayout,
  folderOf,
  gridItems,
  addWidget,
  placeBookmark,
  placeDefaultWidgets,
  placeOnPage,
  removeWidget,
  restoreWidget,
  setWidgetSettings,
  removeShortcut,
  renameFolder,
  setFolderColor,
  setFolderMode,
  setShortcutColor,
  setShortcutIcon,
  type Layout,
} from './layout';

const NOW = 1_000;
const page = (row: number, col: number) => ({ kind: 'page' as const, cell: { row, col } });
const inFolder = (folderId: string) => ({ kind: 'folder' as const, folderId });

function withFolder(layout = emptyLayout(), id = 'f1'): Layout {
  return createFolder(layout, { id, name: 'Work', cell: { row: 2, col: 0 }, now: NOW });
}

describe('placeBookmark', () => {
  it('puts a new Bookmark directly on the start page', () => {
    const l = placeBookmark(emptyLayout(), 'b1', page(0, 0), NOW);
    expect(l.shortcuts).toEqual([{ bookmarkId: 'b1', cell: { row: 0, col: 0 } }]);
  });

  it('puts a new Bookmark in a Folder, in order', () => {
    let l = withFolder();
    l = placeBookmark(l, 'b1', inFolder('f1'), NOW);
    l = placeBookmark(l, 'b2', inFolder('f1'), NOW);
    l = placeBookmark(l, 'b3', inFolder('f1'), NOW, 0);
    expect(l.folders[0]?.shortcutIds).toEqual(['b3', 'b1', 'b2']);
    expect(l.shortcuts.every((s) => s.cell === undefined)).toBe(true);
  });

  it('moves a Bookmark that is already a Shortcut instead of adding it twice', () => {
    let l = withFolder();
    l = placeBookmark(l, 'b1', page(0, 0), NOW);
    l = setShortcutColor(l, 'b1', 'red');
    l = placeBookmark(l, 'b1', inFolder('f1'), NOW);
    expect(l.shortcuts).toEqual([{ bookmarkId: 'b1', color: 'red' }]);
    expect(folderOf(l, 'b1')?.id).toBe('f1');

    l = placeBookmark(l, 'b1', page(0, 3), NOW);
    expect(l.shortcuts).toEqual([{ bookmarkId: 'b1', color: 'red', cell: { row: 0, col: 3 } }]);
    expect(folderOf(l, 'b1')).toBeUndefined();
  });

  it('moves between Folders', () => {
    let l = withFolder(withFolder(), 'f2');
    l = placeBookmark(l, 'b1', inFolder('f1'), NOW);
    l = placeBookmark(l, 'b1', inFolder('f2'), NOW);
    expect(l.folders.map((f) => f.shortcutIds)).toEqual([[], ['b1']]);
  });

  it('refuses an unknown Folder', () => {
    expect(() => placeBookmark(emptyLayout(), 'b1', inFolder('nope'), NOW)).toThrow();
  });

  it('does not mutate its input', () => {
    const before = withFolder();
    const snapshot = structuredClone(before);
    placeBookmark(before, 'b1', inFolder('f1'), NOW);
    expect(before).toEqual(snapshot);
  });
});

describe('removeShortcut', () => {
  it('removes it from the page and from its Folder', () => {
    let l = withFolder();
    l = placeBookmark(l, 'b1', inFolder('f1'), NOW);
    l = placeBookmark(l, 'b2', page(0, 0), NOW);
    l = removeShortcut(l, 'b1', NOW);
    l = removeShortcut(l, 'b2', NOW);
    expect(l.shortcuts).toEqual([]);
    expect(l.folders[0]?.shortcutIds).toEqual([]);
  });
});

describe('Folders', () => {
  it('creates a Popup Folder by default, empty, with a trimmed name', () => {
    const l = createFolder(emptyLayout(), { id: 'f', name: '  Work ', cell: { row: 0, col: 0 }, now: NOW });
    expect(l.folders[0]).toMatchObject({ name: 'Work', mode: 'popup', shortcutIds: [] });
    expect(l.folders[0]?.span).toBeUndefined();
  });

  it('requires a name but allows duplicates', () => {
    expect(() => createFolder(emptyLayout(), { id: 'f', name: '  ', cell: { row: 0, col: 0 }, now: NOW })).toThrow();
    const l = withFolder(withFolder(), 'f2');
    expect(l.folders.map((f) => f.name)).toEqual(['Work', 'Work']);
    expect(() => renameFolder(l, 'f1', '', NOW)).toThrow();
  });

  it('gives an Inline Folder its default size and keeps it across mode switches', () => {
    let l = withFolder();
    l = setFolderMode(l, 'f1', 'inline', NOW);
    expect(l.folders[0]?.span).toEqual({ cols: 4, rows: 2 });
    expect(gridItems(l)[0]?.span).toEqual({ cols: 4, rows: 2 });
    l = setFolderMode(l, 'f1', 'popup', NOW);
    expect(gridItems(l)[0]?.span).toEqual({ cols: 1, rows: 1 });
  });

  it('sets and clears a color', () => {
    let l = setFolderColor(withFolder(), 'f1', 'blue', NOW);
    expect(l.folders[0]?.color).toBe('blue');
    l = setFolderColor(l, 'f1', undefined, NOW);
    expect('color' in (l.folders[0] ?? {})).toBe(false);
  });

  it('deleting a Folder takes its Shortcuts off the page and reports their Bookmarks', () => {
    let l = withFolder();
    l = placeBookmark(l, 'b1', inFolder('f1'), NOW);
    l = placeBookmark(l, 'b2', page(0, 0), NOW);
    const { layout, removedBookmarkIds } = deleteFolder(l, 'f1');
    expect(layout.folders).toEqual([]);
    expect(layout.shortcuts.map((s) => s.bookmarkId)).toEqual(['b2']);
    expect(removedBookmarkIds).toEqual(['b1']);
  });

  it('empty Folders stay after their last Shortcut leaves', () => {
    let l = placeBookmark(withFolder(), 'b1', inFolder('f1'), NOW);
    l = removeShortcut(l, 'b1', NOW);
    expect(l.folders).toHaveLength(1);
  });
});

describe('gridItems', () => {
  it('lists loose Shortcuts, Folders and Widgets but not Shortcuts inside Folders', () => {
    let l = withFolder();
    l = placeBookmark(l, 'b1', inFolder('f1'), NOW);
    l = placeBookmark(l, 'b2', page(0, 0), NOW);
    expect(gridItems(l).map((i) => i.key)).toEqual(['shortcut:b2', 'folder:f1']);
  });
});

describe('setShortcutIcon', () => {
  it('sets, keeps across moves, and clears a custom icon', () => {
    let l = withFolder();
    l = placeBookmark(l, 'b1', page(0, 0), NOW);
    l = setShortcutIcon(l, 'b1', 'data:image/png;base64,AAAA');
    l = placeBookmark(l, 'b1', inFolder('f1'), NOW);
    expect(l.shortcuts[0]?.customIcon).toBe('data:image/png;base64,AAAA');
    l = setShortcutIcon(l, 'b1', undefined);
    expect('customIcon' in (l.shortcuts[0] ?? {})).toBe(false);
  });
});

describe('moveGridItem', () => {
  it('moves loose Shortcuts, Folders and Widgets; refuses Shortcuts inside Folders', async () => {
    const { moveGridItem } = await import('./layout');
    let l = withFolder();
    l = placeBookmark(l, 'b1', page(0, 0), NOW);
    l = placeBookmark(l, 'b2', inFolder('f1'), NOW);
    l = { ...l, widgets: [{ id: 'w', type: 'clock', cell: { row: 0, col: 1 }, span: { cols: 2, rows: 1 }, settings: {}, enabled: true }] };
    l = moveGridItem(l, 'shortcut:b1', { row: 5, col: 1 }, NOW);
    l = moveGridItem(l, 'folder:f1', { row: 6, col: 0 }, NOW);
    l = moveGridItem(l, 'widget:w', { row: 7, col: 0 }, NOW);
    expect(l.shortcuts[0]?.cell).toEqual({ row: 5, col: 1 });
    expect(l.folders[0]?.cell).toEqual({ row: 6, col: 0 });
    expect(l.widgets[0]?.cell).toEqual({ row: 7, col: 0 });
    expect(() => moveGridItem(l, 'shortcut:b2', { row: 0, col: 0 }, NOW)).toThrow();
  });
});

describe('placeOnPage', () => {
  it('fills the next empty cells in reading order, around what is there', () => {
    let l = emptyLayout();
    l = placeBookmark(l, 'a', { kind: 'page', cell: { row: 0, col: 1 } }, 1);
    l = placeOnPage(l, ['x', 'y', 'z'], 3, 2);
    const cellOf = (id: string) => l.shortcuts.find((s) => s.bookmarkId === id)?.cell;
    expect(cellOf('x')).toEqual({ row: 0, col: 0 });
    expect(cellOf('y')).toEqual({ row: 0, col: 2 });
    expect(cellOf('z')).toEqual({ row: 1, col: 0 });
  });

  it('leaves Bookmarks that are already Shortcuts where they are', () => {
    let l = emptyLayout();
    l = createFolder(l, { id: 'F', name: 'Work', cell: { row: 0, col: 0 }, now: 1 });
    l = placeBookmark(l, 'a', { kind: 'folder', folderId: 'F' }, 1);
    l = placeOnPage(l, ['a', 'b'], 4, 2);
    expect(l.folders[0]?.shortcutIds).toEqual(['a']);
    expect(l.shortcuts.find((s) => s.bookmarkId === 'a')?.cell).toBeUndefined();
    expect(l.shortcuts.find((s) => s.bookmarkId === 'b')?.cell).toEqual({ row: 0, col: 1 });
  });
});

describe('Widgets', () => {
  const DEFAULTS = [
    { type: 'clock', span: { cols: 2, rows: 1 } },
    { type: 'search', span: { cols: 4, rows: 1 } },
    { type: 'weather', span: { cols: 4, rows: 2 } },
  ];
  const ids = () => {
    let n = 0;
    return () => `w${++n}`;
  };

  it('adds, configures and removes a Widget', () => {
    let l = addWidget(emptyLayout(), { id: 'w', type: 'clock', cell: { row: 0, col: 0 }, span: { cols: 2, rows: 1 } });
    expect(l.widgets).toEqual([{ id: 'w', type: 'clock', cell: { row: 0, col: 0 }, span: { cols: 2, rows: 1 }, settings: {}, enabled: true }]);
    expect(gridItems(l)).toEqual([{ key: 'widget:w', cell: { row: 0, col: 0 }, span: { cols: 2, rows: 1 } }]);
    l = setWidgetSettings(l, 'w', { seconds: true });
    expect(l.widgets[0]?.settings).toEqual({ seconds: true });
    expect(() => setWidgetSettings(l, 'nope', {})).toThrow();
    expect(removeWidget(l, 'w').widgets).toEqual([]);
  });

  it('first run places every default Widget in order, wrapping to the columns there are', () => {
    const wide = placeDefaultWidgets(emptyLayout(), DEFAULTS, 6, ids());
    expect(wide.widgets.map((w) => [w.id, w.type, w.cell])).toEqual([
      ['w1', 'clock', { row: 0, col: 0 }],
      ['w2', 'search', { row: 0, col: 2 }],
      ['w3', 'weather', { row: 1, col: 0 }],
    ]);
    const narrow = placeDefaultWidgets(emptyLayout(), DEFAULTS, 4, ids());
    expect(narrow.widgets.map((w) => w.cell)).toEqual([
      { row: 0, col: 0 },
      { row: 1, col: 0 },
      { row: 2, col: 0 },
    ]);
    expect(narrow.widgets[2]?.span).toEqual({ cols: 4, rows: 2 });
  });

  it('first run adds nothing to a start page already in use', () => {
    const l = placeBookmark(emptyLayout(), 'a', { kind: 'page', cell: { row: 0, col: 0 } }, NOW);
    expect(placeDefaultWidgets(l, DEFAULTS, 6, ids())).toBe(l);
  });
});

describe('restoreWidget (Undo)', () => {
  const clock = { id: 'w', type: 'clock', cell: { row: 0, col: 2 }, span: { cols: 2, rows: 1 }, settings: { seconds: true }, enabled: true };

  it('puts a removed Widget back as it was, at its old cell if still free', () => {
    const l = restoreWidget(emptyLayout(), clock, 4);
    expect(l.widgets).toEqual([clock]);
  });

  it('uses the first empty cell if its place was taken, or no longer fits', () => {
    const taken = placeBookmark(emptyLayout(), 'a', { kind: 'page', cell: { row: 0, col: 3 } }, NOW);
    expect(restoreWidget(taken, clock, 4).widgets[0]?.cell).toEqual({ row: 0, col: 0 });
    expect(restoreWidget(emptyLayout(), clock, 3).widgets[0]?.cell).toEqual({ row: 0, col: 0 }); // col 2 + 2 > 3 columns
    expect(restoreWidget(emptyLayout(), { ...clock, enabled: false }, 4).widgets[0]?.enabled).toBe(false);
  });
});

