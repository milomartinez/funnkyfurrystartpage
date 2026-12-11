/** The Most visited Widget's rules (ADR 0006). */

/** How many sites it lists. */
export const TOP_SITES_COUNT = 5;

/** A site's host without `www.`, as shown under its title (or instead of a missing one). */
export function siteHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
