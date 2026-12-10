import { describe, expect, it } from 'vitest';

import { createMemoryAdapter } from '@/browser/memory';
import { defaultSettings, toStoredState } from '@/core/settings';
import { handleTabIcon } from './tabIcons';

function setup() {
  const settings = { ...defaultSettings(), shortcuts: [{ bookmarkId: 'b1', cell: { row: 0, col: 0 } }] };
  return createMemoryAdapter({
    tree: [
      {
        id: 'root',
        title: '',
        children: [
          { id: 'b1', title: 'GitHub', url: 'https://github.com/', type: 'bookmark' },
          { id: 'b2', title: 'Not a Shortcut', url: 'https://other.org/', type: 'bookmark' },
        ],
      },
    ],
    defaultFolderId: 'root',
    stored: toStoredState(settings),
  });
}

describe('handleTabIcon', () => {
  it("caches the icon of a Shortcut's site, and only that", async () => {
    const adapter = setup();
    await handleTabIcon(adapter, 'https://www.github.com/me', 'https://github.githubassets.com/f.svg', 7);
    await handleTabIcon(adapter, 'https://other.org/', 'https://other.org/f.png', 8);
    expect(await adapter.iconCache.load()).toEqual({
      'github.com': { url: 'https://github.githubassets.com/f.svg', updatedAt: 7 },
    });
  });

  it('tells open start pages when the cache changes', async () => {
    const adapter = setup();
    const seen: unknown[] = [];
    adapter.iconCache.onChange((c) => seen.push(c));
    await handleTabIcon(adapter, 'https://github.com/', 'https://github.com/a.png', 1);
    await handleTabIcon(adapter, 'https://github.com/x', 'https://github.com/a.png', 2); // same icon: no write
    await Promise.resolve();
    expect(seen).toEqual([{ 'github.com': { url: 'https://github.com/a.png', updatedAt: 1 } }]);
  });
});
