import { describe, expect, it } from 'vitest';

import { createMemoryAdapter } from '@/browser/memory';
import { findSiteIcon } from './siteIcon';

const adapter = (pages: Record<string, string> = {}, images: Record<string, Blob> = {}) =>
  createMemoryAdapter({ tree: [], defaultFolderId: 'other', siteIcons: { pages, images } });

describe('findSiteIcon', () => {
  it('finds nothing when neither the page nor /favicon.ico can be read', async () => {
    const tried: string[] = [];
    const icon = await findSiteIcon(adapter().siteIcons, 'https://example.com/', async (u) => (tried.push(u), true));
    expect(icon).toBeUndefined();
    expect(tried).toEqual([]); // same-site icons aren't loaded a second time
  });

  it("keeps the address of an icon on another host that can't be read but loads", async () => {
    const html = '<link rel="icon" href="https://cdn.example.net/icon.png" sizes="192x192">';
    const api = adapter({ 'https://example.com/': html }).siteIcons;
    const icon = await findSiteIcon(api, 'https://example.com/', async (u) => u === 'https://cdn.example.net/icon.png');
    expect(icon).toBe('https://cdn.example.net/icon.png');
  });
});

describe('memory siteIcons access', () => {
  it('grants access for the site and gives it back', async () => {
    const a = adapter();
    const release = await a.siteIcons.requestAccess('https://www.example.com/x');
    expect([...a.siteAccess]).toEqual(['*://example.com/*', '*://www.example.com/*']);
    await release?.();
    expect(a.siteAccess.size).toBe(0);
  });

  it('can refuse', async () => {
    const a = createMemoryAdapter({ tree: [], defaultFolderId: 'other', siteIcons: { grant: false } });
    expect(await a.siteIcons.requestAccess('https://example.com/')).toBeUndefined();
  });
});
