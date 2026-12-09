import { describe, expect, it } from 'vitest';

import { cardTitle, customIconUrl, displayDomain, faviconUrl, tileColorIndex, tileLetter } from './shortcut-display';

describe('displayDomain', () => {
  it('shows the hostname without www.', () => {
    expect(displayDomain('https://www.github.com/anthropics/claude-code/issues?q=1')).toBe('github.com');
    expect(displayDomain('http://localhost:8080/x')).toBe('localhost');
  });
  it('falls back sensibly for odd URLs', () => {
    expect(displayDomain('file:///home/me/notes.html')).toBe('file:notes.html');
    expect(displayDomain('not a url')).toBe('not a url');
  });
});

describe('tileLetter', () => {
  it('uses the first letter or digit of the title, uppercased', () => {
    expect(tileLetter('github', 'https://github.com')).toBe('G');
    expect(tileLetter('  [9gag]', 'https://9gag.com')).toBe('9');
    expect(tileLetter('élan', 'https://x.fr')).toBe('É');
  });
  it('falls back to the domain', () => {
    expect(tileLetter('   ', 'https://www.mozilla.org')).toBe('M');
  });
});

describe('tileColorIndex', () => {
  it('is stable per domain and within the palette', () => {
    const a = tileColorIndex('https://github.com/a', 8);
    expect(tileColorIndex('https://www.github.com/b', 8)).toBe(a);
    for (const u of ['https://a.com', 'https://b.org', 'https://c.net', 'https://d.io']) {
      const i = tileColorIndex(u, 8);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(8);
    }
  });
});

describe('cardTitle', () => {
  it('falls back to the domain for untitled Bookmarks', () => {
    expect(cardTitle('', 'https://www.example.com/x')).toBe('example.com');
    expect(cardTitle(' Docs ', 'https://x.com')).toBe('Docs');
  });
});

describe('faviconUrl', () => {
  it('is /favicon.ico on the same origin, for web pages only', () => {
    expect(faviconUrl('https://www.github.com/a/b?c=1')).toBe('https://www.github.com/favicon.ico');
    expect(faviconUrl('http://localhost:8080/x')).toBe('http://localhost:8080/favicon.ico');
    expect(faviconUrl('file:///x.html')).toBeUndefined();
    expect(faviconUrl('nope')).toBeUndefined();
  });
});

describe('customIconUrl', () => {
  it('accepts http(s) and base64 image data URIs only', () => {
    expect(customIconUrl(' https://x.org/i.png ')).toBe('https://x.org/i.png');
    expect(customIconUrl('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(customIconUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBeUndefined();
    expect(customIconUrl('javascript:alert(1)')).toBeUndefined();
    expect(customIconUrl('x.png')).toBeUndefined();
  });
});
