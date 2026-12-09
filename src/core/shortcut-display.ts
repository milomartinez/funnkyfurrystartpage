/** What a Shortcut card shows besides the Bookmark's title (spec §2.1 "Shortcuts", Question 11/13). */

/** The domain shown on a card: hostname without a leading "www.". */
export function displayDomain(url: string): string {
  try {
    const u = new URL(url);
    if (u.hostname) return u.hostname.replace(/^www\./, '');
    return u.protocol.replace(/:$/, '') + ':' + u.pathname.split('/').filter(Boolean).pop();
  } catch {
    return url;
  }
}

/** Letter for the letter tile: first letter/digit of the title, else of the domain. */
export function tileLetter(title: string, url: string): string {
  const pick = (s: string) => s.match(/[\p{L}\p{N}]/u)?.[0];
  return (pick(title) ?? pick(displayDomain(url)) ?? '?').toLocaleUpperCase();
}

/** Stable palette index for a domain (FNV-1a), so a site's letter tile never changes color. */
export function tileColorIndex(url: string, paletteSize: number): number {
  const key = displayDomain(url);
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % paletteSize;
}

/** Title shown on the card; falls back to the domain for untitled Bookmarks. */
export function cardTitle(title: string, url: string): string {
  return title.trim() || displayDomain(url);
}

/**
 * Where a site's own icon lives: `/favicon.ico` on the same origin (ADR 0002).
 * Undefined for anything that isn't an http(s) page.
 */
export function faviconUrl(url: string): string | undefined {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? `${u.origin}/favicon.ico` : undefined;
  } catch {
    return undefined;
  }
}

/** An image address for a custom icon: http(s) or an image data URI, else undefined. */
export function customIconUrl(input: string): string | undefined {
  const text = input.trim();
  if (/^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/i.test(text)) return text;
  try {
    const u = new URL(text);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : undefined;
  } catch {
    return undefined;
  }
}
