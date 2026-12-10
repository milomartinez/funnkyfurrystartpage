import { describe, expect, it } from 'vitest';

import { siteAccessPatterns, siteIconCandidates } from './site-icon';

const page = (head: string) => `<!doctype html><html><head>${head}</head><body></body></html>`;

describe('siteIconCandidates', () => {
  it('falls back to /favicon.ico when the page declares nothing', () => {
    expect(siteIconCandidates(page(''), 'https://example.com/a/b')).toEqual(['https://example.com/favicon.ico']);
  });

  it('puts SVG first, then the largest size, and /favicon.ico last', () => {
    const html = page(`
      <link rel="icon" href="/fav-16.png" sizes="16x16">
      <link rel="apple-touch-icon" href="/touch.png">
      <link rel="icon" href="/fav-32.png" sizes="32x32 192x192">
      <link rel="icon" type="image/svg+xml" href="/logo.svg">
    `);
    expect(siteIconCandidates(html, 'https://example.com/')).toEqual([
      'https://example.com/logo.svg',
      'https://example.com/fav-32.png',
      'https://example.com/touch.png',
      'https://example.com/fav-16.png',
      'https://example.com/favicon.ico',
    ]);
  });

  it('resolves against <base> and the page address, and skips mask icons and odd schemes', () => {
    const html = page(`
      <base href="https://cdn.example.net/assets/">
      <link rel="mask-icon" href="mask.svg">
      <link rel="icon" href="javascript:alert(1)">
      <link rel="shortcut icon" href="fav.ico">
    `);
    expect(siteIconCandidates(html, 'https://www.example.com/start')).toEqual([
      'https://cdn.example.net/assets/fav.ico',
      'https://www.example.com/favicon.ico',
    ]);
  });

  it('keeps icons for one color scheme after the rest and drops duplicates', () => {
    const html = page(`
      <link rel="icon" href="/dark.svg" media="(prefers-color-scheme: dark)">
      <link rel="icon" href="/favicon.ico">
    `);
    expect(siteIconCandidates(html, 'https://example.com/')).toEqual([
      'https://example.com/favicon.ico',
      'https://example.com/dark.svg',
    ]);
  });
});

describe('siteAccessPatterns', () => {
  it('covers the host with and without www.', () => {
    expect(siteAccessPatterns('https://www.example.com/x?y')).toEqual(['*://example.com/*', '*://www.example.com/*']);
    expect(siteAccessPatterns('http://example.com:8080/')).toEqual(['*://example.com/*', '*://www.example.com/*']);
  });
  it('is undefined for non-web URLs', () => {
    expect(siteAccessPatterns('file:///tmp/x.html')).toBeUndefined();
    expect(siteAccessPatterns('nonsense')).toBeUndefined();
  });
});
