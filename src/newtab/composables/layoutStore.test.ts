import { describe, expect, it, vi } from 'vitest';

import { createMemoryAdapter } from '@/browser/memory';
import type { BookmarkNode } from '@/core/bookmarks';
import { toStoredState, defaultSettings } from '@/core/settings';
import type { UserSettings } from '@/shared/types';
import { createLayoutStore, type LayoutStoreOptions } from './layoutStore';

const tree = (): BookmarkNode[] => [
  {
    id: 'root',
    title: '',
    type: 'folder',
    children: [
      {
        id: 'toolbar',
        title: 'Bookmarks Toolbar',
        type: 'folder',
        children: [
          { id: 'a', title: 'GitHub', url: 'https://github.com/', type: 'bookmark' },
          { id: 'b', title: 'Gmail', url: 'https://mail.google.com/', type: 'bookmark' },
          { id: 'c', title: 'Docs', url: 'https://docs.example.com/', type: 'bookmark' },
        ],
      },
      { id: 'other', title: 'Other Bookmarks', type: 'folder', children: [] },
    ],
  },
];

function stored(change: Partial<UserSettings>) {
  return toStoredState({ ...defaultSettings(), ...change });
}

const tick = () => new Promise((r) => setTimeout(r, 5));

async function setup(storedState?: unknown, extra: Partial<LayoutStoreOptions> = {}) {
  const mem = createMemoryAdapter({ tree: tree(), stored: storedState, defaultFolderId: 'other', toolbarId: 'toolbar' });
  let id = 0;
  const store = createLayoutStore(mem, {
    startPageFolderTitle: 'Start Page',
    newFolderName: 'New Folder',
    now: () => 42,
    newId: () => `id${++id}`,
    debounceMs: 0,
    ...extra,
  });
  await store.init();
  return { mem, store };
}

const savedSettings = (mem: ReturnType<typeof createMemoryAdapter>) =>
  (mem.snapshot().stored as { settings: UserSettings }).settings;

describe('layout store', () => {
  it('starts empty when nothing was saved, and saves that first run is done', async () => {
    const { mem, store } = await setup();
    expect(store.ready.value).toBe(true);
    expect(store.layout.value.shortcuts).toEqual([]);
    expect(savedSettings(mem).firstRunDone).toBe(true);
  });

  const DEFAULTS = [
    { type: 'clock', span: { cols: 2, rows: 1 } },
    { type: 'search', span: { cols: 4, rows: 1 } },
    { type: 'weather', span: { cols: 4, rows: 2 } },
  ];

  it('first run: places every default Widget in order, in the first empty cells, once', async () => {
    const { mem, store } = await setup(undefined, { defaultWidgets: DEFAULTS, columns: () => 6 });
    const widgets = savedSettings(mem).widgets.map((w) => [w.type, w.cell, w.span]);
    expect(widgets).toEqual([
      ['clock', { row: 0, col: 0 }, { cols: 2, rows: 1 }],
      ['search', { row: 0, col: 2 }, { cols: 4, rows: 1 }],
      ['weather', { row: 1, col: 0 }, { cols: 4, rows: 2 }],
    ]);
    expect(savedSettings(mem).firstRunDone).toBe(true);
    expect(store.layout.value.widgets).toHaveLength(3);

    // A second start page on this profile doesn't add them again.
    const again = createLayoutStore(mem, { startPageFolderTitle: 'Start Page', newFolderName: 'New Folder', defaultWidgets: DEFAULTS, debounceMs: 0 });
    await again.init();
    expect(again.layout.value.widgets).toHaveLength(3);
  });

  it('first run on a start page already in use adds nothing, and only marks it done', async () => {
    const { mem } = await setup(stored({ shortcuts: [{ bookmarkId: 'a', cell: { row: 0, col: 0 } }] }), { defaultWidgets: DEFAULTS });
    expect(savedSettings(mem).widgets).toEqual([]);
    expect(savedSettings(mem).firstRunDone).toBe(true);
  });

  it('adds, configures and removes Widgets', async () => {
    const { mem, store } = await setup();
    await store.placeBookmark('a', { kind: 'page', cell: { row: 0, col: 0 } });
    const id = await store.addWidget('clock', { cols: 2, rows: 1 }, 4);
    expect(savedSettings(mem).widgets).toEqual([
      { id, type: 'clock', cell: { row: 0, col: 1 }, span: { cols: 2, rows: 1 }, settings: {}, enabled: true },
    ]);
    await store.setWidgetSettings(id, { seconds: true });
    expect(savedSettings(mem).widgets[0]?.settings).toEqual({ seconds: true });
    await store.removeWidget(id);
    expect(savedSettings(mem).widgets).toEqual([]);
  });

  it('drops Shortcuts whose Bookmark was deleted while no start page was open, and saves', async () => {
    const { mem, store } = await setup(
      stored({ shortcuts: [{ bookmarkId: 'a', cell: { row: 0, col: 0 } }, { bookmarkId: 'gone', cell: { row: 0, col: 1 } }] }),
    );
    expect(store.layout.value.shortcuts.map((s) => s.bookmarkId)).toEqual(['a']);
    expect(savedSettings(mem).shortcuts.map((s) => s.bookmarkId)).toEqual(['a']);
  });

  it('follows a Bookmark deleted in Firefox while the page is open', async () => {
    const { mem, store } = await setup();
    await store.placeBookmark('a', { kind: 'page', cell: { row: 0, col: 0 } });
    mem.external.removeBookmark('a');
    await tick();
    expect(store.layout.value.shortcuts).toEqual([]);
  });

  it('reads titles live from the Bookmark', async () => {
    const { mem, store } = await setup();
    await store.placeBookmark('a', { kind: 'page', cell: { row: 0, col: 0 } });
    mem.external.renameBookmark('a', 'GitHub (work)');
    await tick();
    expect(store.bookmark('a')?.title).toBe('GitHub (work)');
  });

  it("renames a Shortcut by renaming its Bookmark in Firefox, at once", async () => {
    const { mem, store } = await setup();
    await store.placeBookmark('a', { kind: 'page', cell: { row: 0, col: 0 } });
    await store.renameBookmark('a', '  Code  ');
    expect(store.bookmark('a')?.title).toBe('Code'); // no wait for the change event
    const node = mem.snapshot().tree[0]?.children?.[0]?.children?.find((n) => n.id === 'a');
    expect(node?.title).toBe('Code');
    await store.renameBookmark('a', '');
    expect(store.bookmark('a')?.title).toBe(''); // the card then shows the domain
    expect(store.layout.value.shortcuts.map((s) => s.bookmarkId)).toEqual(['a']);
  });

  it('places at the next free cell', async () => {
    const { store } = await setup();
    await store.placeBookmark('a', { kind: 'page', cell: store.nextFreeCell(3) });
    await store.placeBookmark('b', { kind: 'page', cell: store.nextFreeCell(3) });
    expect(store.layout.value.shortcuts.map((s) => s.cell)).toEqual([
      { row: 0, col: 0 },
      { row: 0, col: 1 },
    ]);
  });

  it('removing a Shortcut keeps the Bookmark unless asked', async () => {
    const { mem, store } = await setup();
    await store.placeBookmark('a', { kind: 'page', cell: { row: 0, col: 0 } });
    await store.placeBookmark('b', { kind: 'page', cell: { row: 0, col: 1 } });
    await store.removeShortcut('a');
    await store.removeShortcut('b', { deleteBookmark: true });
    await tick();
    expect(store.bookmark('a')).toBeDefined();
    expect(store.bookmark('b')).toBeUndefined();
    expect(JSON.stringify(mem.snapshot().tree)).not.toContain('"id":"b"');
  });

  it('deleting a Folder deletes its Bookmarks only if asked', async () => {
    const { store } = await setup();
    const f1 = await store.createFolder('Work', { row: 0, col: 0 });
    const f2 = await store.createFolder('Mail', { row: 0, col: 1 });
    await store.placeBookmark('a', { kind: 'folder', folderId: f1 });
    await store.placeBookmark('b', { kind: 'folder', folderId: f2 });
    await store.deleteFolder(f1);
    await store.deleteFolder(f2, { deleteBookmarks: true });
    await tick();
    expect(store.layout.value.folders).toEqual([]);
    expect(store.bookmark('a')).toBeDefined();
    expect(store.bookmark('b')).toBeUndefined();
  });

  describe('New page', () => {
    it('creates the Start Page bookmark folder once and saves pages into it', async () => {
      const { mem, store } = await setup();
      const p1 = await store.addNewPage({ title: ' Figma ', url: 'https://figma.com/' }, { kind: 'page', cell: { row: 0, col: 0 } });
      const p2 = await store.addNewPage({ title: 'Vite', url: 'https://vite.dev/' }, { kind: 'page', cell: { row: 0, col: 1 } });
      const folders = await mem.bookmarks.findFolders('Start Page');
      expect(folders).toHaveLength(1);
      expect(folders[0]?.children?.map((c) => c.id)).toEqual([p1, p2]);
      expect(store.bookmark(p1)?.title).toBe('Figma');
      expect(store.layout.value.shortcuts.map((s) => s.bookmarkId)).toEqual([p1, p2]);
      expect(store.settings.value.startPageBookmarkFolderId).toBe(folders[0]?.id);
    });

    it('reuses an existing "Start Page" folder when the saved id is lost (e.g. reinstall)', async () => {
      const { mem, store } = await setup();
      const existing = await mem.bookmarks.createFolder('Start Page');
      await store.addNewPage({ title: 'X', url: 'https://x.org/' }, { kind: 'page', cell: { row: 0, col: 0 } });
      expect(store.settings.value.startPageBookmarkFolderId).toBe(existing.id);
      expect(await mem.bookmarks.findFolders('Start Page')).toHaveLength(1);
    });

    it('recreates the folder if the user deleted it', async () => {
      const { mem, store } = await setup();
      await store.addNewPage({ title: 'X', url: 'https://x.org/' }, { kind: 'page', cell: { row: 0, col: 0 } });
      const first = store.settings.value.startPageBookmarkFolderId!;
      mem.external.removeBookmark(first);
      await tick();
      await store.addNewPage({ title: 'Y', url: 'https://y.org/' }, { kind: 'page', cell: { row: 0, col: 0 } });
      expect(store.settings.value.startPageBookmarkFolderId).not.toBe(first);
      expect(store.layout.value.shortcuts.map((s) => store.bookmark(s.bookmarkId)?.title)).toEqual(['Y']);
    });
  });

  it('picks up a layout saved by another open start page without saving it back', async () => {
    const { mem, store } = await setup();
    const other = stored({ shortcuts: [{ bookmarkId: 'c', cell: { row: 2, col: 2 } }] });
    mem.external.setStored(other);
    await tick();
    expect(store.layout.value.shortcuts).toEqual([{ bookmarkId: 'c', cell: { row: 2, col: 2 } }]);
    expect(mem.snapshot().stored).toEqual(other);
  });

  it('does not wipe the layout when the bookmark tree is momentarily empty', async () => {
    const { mem, store } = await setup();
    await store.placeBookmark('a', { kind: 'page', cell: { row: 0, col: 0 } });
    for (const id of ['a', 'b', 'c']) mem.external.removeBookmark(id);
    await tick();
    expect(store.layout.value.shortcuts).toHaveLength(1);
  });

  it('applies a drop and saves it', async () => {
    const { mem, store } = await setup();
    await store.placeBookmark('a', { kind: 'page', cell: { row: 0, col: 0 } });
    await store.placeBookmark('b', { kind: 'page', cell: { row: 0, col: 1 } });
    const result = await store.applyDrop({ kind: 'shortcut', bookmarkId: 'a' }, { kind: 'cell', cell: { row: 0, col: 1 } }, 4);
    expect(result.ok).toBe(true);
    const cells = Object.fromEntries(savedSettings(mem).shortcuts.map((s) => [s.bookmarkId, s.cell]));
    expect(cells).toEqual({ a: { row: 0, col: 1 }, b: { row: 0, col: 0 } });
  });

  it('changes and saves nothing when a drop is refused', async () => {
    const { mem, store } = await setup();
    await store.placeBookmark('a', { kind: 'page', cell: { row: 0, col: 0 } });
    const before = mem.snapshot().stored;
    const result = await store.applyDrop({ kind: 'shortcut', bookmarkId: 'a' }, { kind: 'cell', cell: { row: 0, col: 9 } }, 4);
    expect(result.ok).toBe(false);
    expect(store.layout.value.shortcuts[0]?.cell).toEqual({ row: 0, col: 0 });
    expect(mem.snapshot().stored).toEqual(before);
  });

  it('resizes an Inline Folder and saves it, refusing sizes that overlap', async () => {
    const { mem, store } = await setup();
    const id = await store.createFolder('Work', { row: 0, col: 0 }, 'inline');
    // The new Folder is 4×2; a sits below its right edge.
    await store.placeBookmark('a', { kind: 'page', cell: { row: 2, col: 3 } });
    expect((await store.applyResize(`folder:${id}`, { cols: 3, rows: 3 }, 4)).ok).toBe(true);
    expect(savedSettings(mem).folders[0]?.span).toEqual({ cols: 3, rows: 3 });
    expect((await store.applyResize(`folder:${id}`, { cols: 4, rows: 3 }, 4)).ok).toBe(false);
    expect(savedSettings(mem).folders[0]?.span).toEqual({ cols: 3, rows: 3 });
  });

  it("seeds the start page from the Bookmarks Toolbar, skipping what's already there, in one save", async () => {
    const { mem, store } = await setup();
    expect(store.toolbar.value.map((b) => b.id)).toEqual(['a', 'b', 'c']);
    await store.placeBookmark('b', { kind: 'page', cell: { row: 0, col: 0 } });
    const save = vi.spyOn(mem.storage, 'save');
    expect(await store.seedFromToolbar(4)).toEqual(['a', 'c']);
    expect(save).toHaveBeenCalledTimes(1);
    const cells = Object.fromEntries(savedSettings(mem).shortcuts.map((s) => [s.bookmarkId, s.cell]));
    expect(cells).toEqual({ b: { row: 0, col: 0 }, a: { row: 0, col: 1 }, c: { row: 0, col: 2 } });
    expect(await store.seedFromToolbar(4)).toEqual([]);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('survives garbage in storage', async () => {
    const { store } = await setup({ version: 1, settings: { shortcuts: [{ nope: 1 }, { bookmarkId: 'a', cell: { row: 0, col: 0 } }], folders: 'x' } });
    expect(store.layout.value.shortcuts).toEqual([{ bookmarkId: 'a', cell: { row: 0, col: 0 } }]);
    expect(store.layout.value.folders).toEqual([]);
  });

  describe('export and import', () => {
    const exported = () =>
      stored({
        theme: 'dark',
        shortcuts: [{ bookmarkId: 'a', cell: { row: 0, col: 0 } }, { bookmarkId: 'b' }, { bookmarkId: 'c' }],
        folders: [{ id: 'F', name: 'Mail', mode: 'popup', cell: { row: 0, col: 1 }, shortcutIds: ['b', 'c'], createdAt: 1, updatedAt: 1 }],
        firstRunDone: true,
      });

    it('round-trips: export, then import on a device with other Bookmark ids', async () => {
      const { store: from } = await setup(exported());
      const file = from.exportLayout();
      expect(file.shortcuts.map((s) => s.url)).toEqual(['https://github.com/', 'https://mail.google.com/', 'https://docs.example.com/']);

      // Another device: same pages, other ids, one missing, and nothing placed yet.
      const other = createMemoryAdapter({
        tree: [
          {
            id: 'root',
            title: '',
            type: 'folder',
            children: [
              {
                id: 'menu',
                title: 'Bookmarks Menu',
                type: 'folder',
                children: [
                  { id: 'gh', title: 'GitHub', url: 'https://github.com', type: 'bookmark' },
                  { id: 'gm', title: 'Gmail', url: 'https://mail.google.com/', type: 'bookmark' },
                ],
              },
              { id: 'other', title: 'Other Bookmarks', type: 'folder', children: [] },
            ],
          },
        ],
        stored: stored({ firstRunDone: true }),
        defaultFolderId: 'other',
      });
      const to = createLayoutStore(other, { startPageFolderTitle: 'Start Page', newFolderName: 'New Folder', debounceMs: 0 });
      await to.init();
      const plan = to.planImport(file);
      expect(plan.matches.size).toBe(2);
      expect(plan.missing.map((s) => s.title)).toEqual(['Docs']);

      expect(await to.importLayout(file, 'create')).toBe(1);
      await tick();
      const created = to.bookmarks.value.find((b) => b.url === 'https://docs.example.com/');
      expect(created?.path).toEqual(['Other Bookmarks', 'Start Page']);
      expect(to.settings.value.theme).toBe('dark');
      expect(to.layout.value.shortcuts.map((s) => s.bookmarkId)).toEqual(['gh', 'gm', created?.id]);
      expect(to.layout.value.folders[0]?.shortcutIds).toEqual(['gm', created?.id]);
      expect(to.settings.value.firstRunDone).toBe(true);
    });

    it('skips Shortcuts with no Bookmark here when asked, creating nothing', async () => {
      const { store: from } = await setup(exported());
      const file = from.exportLayout();
      file.shortcuts[2] = { ...file.shortcuts[2]!, url: 'https://nowhere.example/' };
      const { mem, store } = await setup(stored({ firstRunDone: true }));
      const before = JSON.stringify(mem.snapshot().tree);
      expect(await store.importLayout(file, 'skip')).toBe(0);
      expect(JSON.stringify(mem.snapshot().tree)).toBe(before);
      expect(store.layout.value.shortcuts.map((s) => s.bookmarkId)).toEqual(['a', 'b']);
      expect(store.layout.value.folders[0]?.shortcutIds).toEqual(['b']);
      expect(savedSettings(mem).shortcuts.map((s) => s.bookmarkId)).toEqual(['a', 'b']);
    });
  });
});
