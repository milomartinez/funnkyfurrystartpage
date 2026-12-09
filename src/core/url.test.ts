import { describe, expect, it } from 'vitest';

import { normalizePageUrl } from './url';

describe('normalizePageUrl', () => {
  it('adds https:// when missing', () => {
    expect(normalizePageUrl('github.com')).toBe('https://github.com/');
    expect(normalizePageUrl('  www.example.com/a?b=1 ')).toBe('https://www.example.com/a?b=1');
    expect(normalizePageUrl('localhost:3000')).toBe('https://localhost:3000/');
  });
  it('keeps http and https', () => {
    expect(normalizePageUrl('http://intranet.local/')).toBe('http://intranet.local/');
    expect(normalizePageUrl('https://x.org')).toBe('https://x.org/');
  });
  it('rejects non-web schemes and non-URLs', () => {
    expect(normalizePageUrl('javascript:alert(1)')).toBeUndefined();
    expect(normalizePageUrl('file:///etc/passwd')).toBeUndefined();
    expect(normalizePageUrl('just words')).toBeUndefined();
    expect(normalizePageUrl('nodot')).toBeUndefined();
    expect(normalizePageUrl('')).toBeUndefined();
  });
});
