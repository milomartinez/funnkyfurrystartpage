/**
 * "Find site icon" (ADR 0002): the icons a page declares, best first. The page is
 * fetched once, only when the user asks and allows it; see newtab/siteIcon.ts.
 */
import { faviconUrl } from './shortcut-display';

/** Icon addresses declared in `html` (read from `pageUrl`, after redirects), best first, ending with /favicon.ico. */
export function siteIconCandidates(html: string, pageUrl: string): string[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const base = resolve(doc.querySelector('base[href]')?.getAttribute('href') ?? '', pageUrl) ?? pageUrl;

  const scored: { url: string; score: number; order: number }[] = [];
  doc.querySelectorAll('link[rel][href]').forEach((link, order) => {
    const rel = (link.getAttribute('rel') ?? '').toLowerCase().split(/\s+/);
    const touch = rel.includes('apple-touch-icon') || rel.includes('apple-touch-icon-precomposed');
    if (!touch && !rel.includes('icon')) return; // also skips mask-icon: one-color outline
    const url = resolve(link.getAttribute('href') ?? '', base);
    if (!url) return;
    scored.push({ url, score: score(link, url, touch), order });
  });

  const urls = scored.sort((a, b) => b.score - a.score || a.order - b.order).map((c) => c.url);
  const fallback = faviconUrl(pageUrl);
  if (fallback) urls.push(fallback);
  return [...new Set(urls)];
}

/** Bigger is better; SVG scales to anything. Icons for one color scheme only come after the rest. */
function score(link: Element, url: string, touch: boolean): number {
  const type = (link.getAttribute('type') ?? '').toLowerCase();
  const sizes = (link.getAttribute('sizes') ?? '').toLowerCase();
  let size: number;
  if (type === 'image/svg+xml' || /\.svg(\?|#|$)/i.test(url) || sizes.split(/\s+/).includes('any')) size = 1024;
  else {
    const declared = [...sizes.matchAll(/(\d+)x(\d+)/g)].map((m) => Math.min(Number(m[1]), Number(m[2])));
    size = declared.length ? Math.max(...declared) : touch ? 180 : 32;
  }
  return link.hasAttribute('media') ? size - 10_000 : size;
}

/** Absolute http(s) or image data address, else undefined. */
function resolve(href: string, base: string): string | undefined {
  if (!href.trim()) return undefined;
  try {
    const u = new URL(href.trim(), base);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
    return u.protocol === 'data:' && /^data:image\//i.test(u.href) ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Host permission patterns for a Shortcut's site: its host with and without "www.",
 * since sites often redirect between the two. Undefined for non-http(s) URLs.
 */
export function siteAccessPatterns(url: string): string[] | undefined {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined;
    const bare = u.hostname.replace(/^www\./, '');
    return [`*://${bare}/*`, `*://www.${bare}/*`];
  } catch {
    return undefined;
  }
}
