import { describe, expect, it } from 'vitest';

import { defaultSettings, readStoredState, toStoredState } from './settings';

describe('readStoredState', () => {
  it('returns defaults for nothing or nonsense', () => {
    expect(readStoredState(undefined)).toEqual(defaultSettings());
    expect(readStoredState('x')).toEqual(defaultSettings());
    expect(readStoredState({ version: 1 })).toEqual(defaultSettings());
  });

  it('round-trips valid settings', () => {
    const s = {
      ...defaultSettings(),
      theme: 'dark' as const,
      startPageBookmarkFolderId: 'f',
      shortcuts: [{ bookmarkId: 'a', cell: { row: 0, col: 1 }, color: 'red' }],
      folders: [
        { id: 'f1', name: 'Work', mode: 'inline' as const, cell: { row: 1, col: 0 }, span: { cols: 4, rows: 2 }, shortcutIds: ['b'], createdAt: 1, updatedAt: 2, color: 'blue' },
      ],
      widgets: [{ id: 'w', type: 'clock', cell: { row: 0, col: 0 }, span: { cols: 2, rows: 1 }, settings: { h24: true }, enabled: true }],
      firstRunDone: true,
    };
    expect(readStoredState(toStoredState(s))).toEqual(s);
  });

  it('reads every theme setting', () => {
    for (const theme of ['system', 'light', 'dark', 'terminal']) {
      expect(readStoredState({ settings: { theme } }).theme).toBe(theme);
    }
  });

  it('drops malformed items one by one', () => {
    const got = readStoredState({
      settings: {
        theme: 'neon',
        shortcuts: [{ bookmarkId: 'a', cell: { row: -1, col: 0 } }, { bookmarkId: 5 }, { bookmarkId: 'b', cell: { row: 0, col: 0 } }],
        folders: [{ id: 'f', name: ' ', mode: 'popup', cell: { row: 0, col: 0 } }, { id: 'g', name: 'Ok', mode: 'grid', cell: { row: 0, col: 0 } }],
        widgets: [{ id: 'w', type: 'clock', cell: { row: 0, col: 0 }, span: { cols: 0, rows: 1 } }],
      },
    });
    expect(got.theme).toBe('system');
    // "a" keeps its id but loses the invalid cell (the out-of-step rules drop it later if it has no place).
    expect(got.shortcuts).toEqual([{ bookmarkId: 'a' }, { bookmarkId: 'b', cell: { row: 0, col: 0 } }]);
    expect(got.folders).toEqual([]);
    expect(got.widgets).toEqual([]);
  });
});
