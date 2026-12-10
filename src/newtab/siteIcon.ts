/**
 * "Find site icon" (ADR 0002), once the user has allowed access to the site: read the
 * page's declared icons and keep the best one that works as a custom icon.
 */
import type { SiteIconsApi } from '@/browser/api';
import { siteIconCandidates } from '@/core/site-icon';
import { faviconUrl } from '@/core/shortcut-display';
import { blobToIconDataUri } from './imageIcon';

/** Most icons tried per site, so a page full of links can't cause a flood of requests. */
const MAX_TRIES = 6;

/**
 * The best icon for the page at `pageUrl`, as a 64×64 PNG data URI. An icon on a host
 * we have no access to (e.g. the site's CDN) can't be read, so it is kept as its address
 * instead, if it loads as an image. Undefined if nothing usable was found.
 */
export async function findSiteIcon(
  api: SiteIconsApi,
  pageUrl: string,
  loads: (url: string) => Promise<boolean> = imageLoads,
): Promise<string | undefined> {
  const page = await api.fetchPage(pageUrl);
  const fallback = faviconUrl(pageUrl);
  const candidates = page ? siteIconCandidates(page.html, page.url) : fallback ? [fallback] : [];

  for (const url of candidates.slice(0, MAX_TRIES)) {
    const blob = await api.fetchImage(url);
    if (blob) {
      try {
        return await blobToIconDataUri(blob);
      } catch {
        continue; // not an image after all, e.g. an HTML error page
      }
    }
    // Same site: fetching already failed, so loading it again would too.
    if (/^https?:/.test(url) && !sameSite(url, pageUrl) && (await loads(url))) return url;
  }
  return undefined;
}

function sameSite(a: string, b: string): boolean {
  const host = (u: string) => new URL(u).hostname.replace(/^www\./, '');
  try {
    return host(a) === host(b);
  } catch {
    return false;
  }
}

/** Whether `url` loads as a real image (not an error page or a 1×1 pixel). */
function imageLoads(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img.naturalWidth > 1);
    img.onerror = () => resolve(false);
    img.src = url;
  });
}
