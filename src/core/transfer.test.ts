import { describe, expect, it } from 'vitest';

import type { LayoutExport, UserSettings } from '@/shared/types';
import type { BookmarkEntry } from './bookmarks';
import { defaultSettings } from './settings';
import { exportFileName, exportLayout, importedSettings, parseExport, planImport, urlKey } from './transfer';

const AT = new Date(2026, 11, 9, 8, 5);

function settings(): UserSettings {
  return {
    ...defaultSettings(),
    theme: 'terminal',
    startPageBookmarkFolderId: 'sp',
    firstRunDone: true,
    shortcuts: [
      { bookmarkId: 'a', cell: { row: 0, col: 0 }, color: 'blue' },
      { bookmarkId: 'x' },
      { bookmarkId: 'y' },
      { bookmarkId: 'gone', cell: { row: 0, col: 1 } },
    ],
    folders: [{ id: 'F', name: 'Work', mode: 'popup', cell: { row: 1, col: 0 }, shortcutIds: ['x', 'gone', 'y'], createdAt: 1, updatedAt: 2 }],
    widgets: [{ id: 'w', type: 'clock', cell: { row: 2, col: 0 }, span: { cols: 2, rows: 1 }, settings: { seconds: true }, enabled: true }],
  };
}
const HERE: Record<string, { url: string; title: string }> = {
  a: { url: 'https://github.com/', title: 'GitHub' },
  x: { url: 'https://jira.example.com/board', title: 'Jira' },
  y: { url: 'https://ci.example.com/', title: 'CI' },
};

const entry = (id: string, url: string): BookmarkEntry => ({ id, url, title: id, path: [] });

describe('export', () => {
  it('writes the layout, theme, and each Shortcut with its URL and title, but nothing device-specific', () => {
    const file = exportLayout(settings(), (id) => HERE[id], AT);
    expect(file.format).toBe('start-page-layout');
    expect(file.version).toBe(1);
    expect(file.exportedAt).toBe(AT.toISOString());
    expect(file.settings.theme).toBe('terminal');
    expect(file.shortcuts.map((s) => [s.bookmarkId, s.url, s.title])).toEqual([
      ['a', 'https://github.com/', 'GitHub'],
      ['x', 'https://jira.example.com/board', 'Jira'],
      ['y', 'https://ci.example.com/', 'CI'],
    ]); // "gone" has no Bookmark any more
    expect(file.shortcuts[0]).toMatchObject({ cell: { row: 0, col: 0 }, color: 'blue' });
    expect(file.settings.folders[0]?.shortcutIds).toEqual(['x', 'y']);
    expect(file.settings.widgets[0]?.settings).toEqual({ seconds: true });
    expect(JSON.stringify(file)).not.toContain('startPageBookmarkFolderId');
    expect(JSON.stringify(file)).not.toContain('firstRunDone');
  });

  it('names the file by date, and backups by date and time', () => {
    expect(exportFileName(AT)).toBe('start-page-layout-2026-12-09.json');
    expect(exportFileName(AT, true)).toBe('start-page-layout-backup-2026-12-09-0805.json');
  });
});

describe('reading a file to import', () => {
  const file = () => JSON.parse(JSON.stringify(exportLayout(settings(), (id) => HERE[id], AT))) as Record<string, unknown>;

  it('reads back an export', () => {
    const r = parseExport(file());
    expect(r.ok && r.data).toEqual(exportLayout(settings(), (id) => HERE[id], AT));
  });

  it('refuses things that are not layouts, and layouts from a newer version', () => {
    expect(parseExport(null)).toEqual({ ok: false, reason: 'notLayout' });
    expect(parseExport([1, 2])).toEqual({ ok: false, reason: 'notLayout' });
    expect(parseExport({ ...file(), format: 'something-else' })).toEqual({ ok: false, reason: 'notLayout' });
    expect(parseExport({ ...file(), shortcuts: 'no' })).toEqual({ ok: false, reason: 'notLayout' });
    expect(parseExport({ ...file(), version: 2 })).toEqual({ ok: false, reason: 'newer' });
  });

  it('drops malformed items one by one: bad Shortcuts, non-web URLs, broken Folders and Widgets', () => {
    const raw = file();
    raw.shortcuts = [
      ...(raw.shortcuts as unknown[]),
      { bookmarkId: 'js', url: 'javascript:alert(1)', title: 'Bad' },
      { bookmarkId: 'nourl', title: 'No URL' },
      { url: 'https://no-id.example/' },
      { bookmarkId: 'a', url: 'https://duplicate.example/', title: 'Dup' },
    ];
    (raw.settings as Record<string, unknown>).folders = [{ id: 'bad' }, ...((raw.settings as { folders: unknown[] }).folders)];
    (raw.settings as Record<string, unknown>).theme = 'neon';
    const r = parseExport(raw);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.shortcuts.map((s) => s.bookmarkId)).toEqual(['a', 'x', 'y']);
    expect(r.data.shortcuts[0]?.url).toBe('https://github.com/');
    expect(r.data.settings.folders.map((f) => f.id)).toEqual(['F']);
    expect(r.data.settings.theme).toBe('system');
  });
});

describe('matching by URL', () => {
  const data = (): LayoutExport => exportLayout(settings(), (id) => HERE[id], AT);

  it('treats a trailing slash as the same page, but not other differences', () => {
    expect(urlKey('https://github.com/')).toBe(urlKey('https://github.com'));
    expect(urlKey('https://ci.example.com/x/')).toBe(urlKey('https://ci.example.com/x'));
    expect(urlKey('https://ci.example.com/x/?q=1')).toBe(urlKey('https://ci.example.com/x?q=1'));
    expect(urlKey('https://GitHub.com/')).toBe(urlKey('https://github.com/'));
    expect(urlKey('https://github.com/a')).not.toBe(urlKey('https://github.com/b'));
    expect(urlKey('http://github.com/')).not.toBe(urlKey('https://github.com/'));
  });

  it("matches this device's Bookmarks, and lists the ones it can't", () => {
    const plan = planImport(data(), [entry('1', 'https://github.com'), entry('2', 'https://ci.example.com/'), entry('3', 'https://other/')]);
    expect([...plan.matches]).toEqual([
      ['a', '1'],
      ['y', '2'],
    ]);
    expect(plan.missing.map((s) => s.title)).toEqual(['Jira']);
  });

  it('uses each Bookmark for one Shortcut only', () => {
    const d = data();
    d.shortcuts = [
      { bookmarkId: 'p', url: 'https://same.example/', title: 'One' },
      { bookmarkId: 'q', url: 'https://same.example/', title: 'Two' },
    ];
    const plan = planImport(d, [entry('1', 'https://same.example/')]);
    expect([...plan.matches]).toEqual([['p', '1']]);
    expect(plan.missing.map((s) => s.bookmarkId)).toEqual(['q']);
  });

  it("builds the imported layout with this device's ids, leaving out what has none", () => {
    const got = importedSettings(data(), new Map([
      ['a', '1'],
      ['y', '2'],
    ]));
    expect(got.theme).toBe('terminal');
    expect(got.shortcuts).toEqual([
      { bookmarkId: '1', cell: { row: 0, col: 0 }, color: 'blue' },
      { bookmarkId: '2' },
    ]);
    expect(got.folders[0]?.shortcutIds).toEqual(['2']);
    expect(got.widgets[0]).toMatchObject({ type: 'clock', settings: { seconds: true } });
  });
});
