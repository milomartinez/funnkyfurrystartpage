import { describe, expect, it } from 'vitest';

import { historyIcons, iconSources, keepableIcon, readIconCache, recordTabIcon, siteKey } from './site-icon-cache';

const shortcuts = ['https://www.github.com/me', 'https://example.com/'];

describe('siteKey', () => {
  it('is the hostname without www., for web pages only', () => {
    expect(siteKey('https://www.github.com/x')).toBe('github.com');
    expect(siteKey('http://github.com:8080/')).toBe('github.com');
    expect(siteKey('about:blank')).toBeUndefined();
    expect(siteKey('nonsense')).toBeUndefined();
  });
});

describe('keepableIcon', () => {
  it('keeps http(s) and small image data URIs only', () => {
    expect(keepableIcon('https://github.com/favicon.ico')).toBe('https://github.com/favicon.ico');
    expect(keepableIcon('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
    expect(keepableIcon(`data:image/png;base64,${'A'.repeat(70_000)}`)).toBeUndefined();
    expect(keepableIcon('chrome://global/skin/icons/defaultFavicon.svg')).toBeUndefined();
    expect(keepableIcon(undefined)).toBeUndefined();
  });
});

describe('recordTabIcon', () => {
  it("stores the icon for a Shortcut's site, with or without www.", () => {
    expect(recordTabIcon({}, 'https://github.com/anthropics', 'https://github.githubassets.com/fav.svg', shortcuts, 5)).toEqual({
      'github.com': { url: 'https://github.githubassets.com/fav.svg', updatedAt: 5 },
    });
  });

  it("ignores other sites, unusable icons and icons that didn't change", () => {
    const cache = { 'example.com': { url: 'https://example.com/i.png', updatedAt: 1 } };
    expect(recordTabIcon(cache, 'https://other.org/', 'https://other.org/i.png', shortcuts, 2)).toBeUndefined();
    expect(recordTabIcon(cache, 'https://example.com/a', 'chrome://x', shortcuts, 2)).toBeUndefined();
    expect(recordTabIcon(cache, 'https://example.com/a', 'https://example.com/i.png', shortcuts, 2)).toBeUndefined();
  });

  it('drops sites that no longer have a Shortcut', () => {
    const cache = { 'gone.net': { url: 'https://gone.net/i.png', updatedAt: 1 } };
    expect(recordTabIcon(cache, 'https://example.com/', 'https://example.com/new.png', shortcuts, 3)).toEqual({
      'example.com': { url: 'https://example.com/new.png', updatedAt: 3 },
    });
  });
});

describe('readIconCache', () => {
  it('keeps good entries and drops broken ones', () => {
    expect(
      readIconCache({
        'a.com': { url: 'https://a.com/i.png', updatedAt: 4 },
        'b.com': { url: 'javascript:alert(1)' },
        'c.com': 'nope',
      }),
    ).toEqual({ 'a.com': { url: 'https://a.com/i.png', updatedAt: 4 } });
    expect(readIconCache(undefined)).toEqual({});
  });
});

describe('iconSources', () => {
  const cache = { 'github.com': { url: 'https://github.githubassets.com/fav.svg', updatedAt: 1 } };
  it('tries the custom icon, then the tab icon, then /favicon.ico', () => {
    expect(iconSources('https://www.github.com/x', 'data:image/png;base64,AA', cache)).toEqual([
      'data:image/png;base64,AA',
      'https://github.githubassets.com/fav.svg',
      'https://www.github.com/favicon.ico',
    ]);
    expect(iconSources('https://example.com/', undefined, cache)).toEqual(['https://example.com/favicon.ico']);
    expect(iconSources('file:///x.html', undefined, cache)).toEqual([]);
  });
});

describe('history icons', () => {
  it("come after the tab icon and before /favicon.ico, matched by site", () => {
    const history = historyIcons([
      { url: 'https://www.github.com/', favicon: 'data:image/png;base64,GH' },
      { url: 'https://github.com/other', favicon: 'data:image/png;base64,LATER' }, // first one per site wins
      { url: 'https://example.com/', favicon: 'data:image/png;base64,EX' },
      { url: 'https://nofav.example/' },
      { url: 'https://bad.example/', favicon: 'javascript:alert(1)' },
    ]);
    expect(history).toEqual({ 'github.com': 'data:image/png;base64,GH', 'example.com': 'data:image/png;base64,EX' });
    const cache = { 'github.com': { url: 'https://github.githubassets.com/fav.svg', updatedAt: 1 } };
    expect(iconSources('https://github.com/x', undefined, cache, history)).toEqual([
      'https://github.githubassets.com/fav.svg',
      'data:image/png;base64,GH',
      'https://github.com/favicon.ico',
    ]);
    expect(iconSources('https://www.example.com/', undefined, {}, history)).toEqual([
      'data:image/png;base64,EX',
      'https://www.example.com/favicon.ico',
    ]);
  });
});
