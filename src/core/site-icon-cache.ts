/**
 * Tab icon cache (ADR 0004): the icon Firefox showed on a tab of a Shortcut's site,
 * kept per site so the start page can show it. Written only by the background script.
 */
import { faviconUrl } from './shortcut-display';

export interface SiteIconEntry {
  /** http(s) address or small image data URI. */
  url: string;
  updatedAt: number;
}

/** Keyed by site: hostname without a leading "www.". */
export type SiteIconCache = Record<string, SiteIconEntry>;

/** Largest data URI icon kept; bigger ones are skipped rather than bloating storage. */
export const MAX_DATA_ICON_LENGTH = 64 * 1024;

/** The cache key for a page: its hostname without "www.", for http(s) pages only. */
export function siteKey(url: string): string | undefined {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined;
    return u.hostname.replace(/^www\./, '') || undefined;
  } catch {
    return undefined;
  }
}

/** A tab icon worth keeping: http(s), or an image data URI that isn't too big. */
export function keepableIcon(iconUrl: string | undefined): string | undefined {
  if (!iconUrl) return undefined;
  if (/^data:image\//i.test(iconUrl)) return iconUrl.length <= MAX_DATA_ICON_LENGTH ? iconUrl : undefined;
  try {
    const u = new URL(iconUrl);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The cache after a tab on `tabUrl` showed `iconUrl`, or undefined if nothing changes
 * (not a Shortcut's site, an icon not worth keeping, or the same icon as before).
 * Sites that are no longer any Shortcut's are dropped at the same time.
 */
export function recordTabIcon(
  cache: SiteIconCache,
  tabUrl: string,
  iconUrl: string | undefined,
  shortcutUrls: string[],
  now: number,
): SiteIconCache | undefined {
  const key = siteKey(tabUrl);
  const icon = keepableIcon(iconUrl);
  const sites = new Set(shortcutUrls.map(siteKey).filter((k): k is string => !!k));
  if (!key || !icon || !sites.has(key) || cache[key]?.url === icon) return undefined;

  const next: SiteIconCache = {};
  for (const [k, v] of Object.entries(cache)) if (sites.has(k)) next[k] = v;
  next[key] = { url: icon, updatedAt: now };
  return next;
}

/** The cache from whatever was in storage, dropping anything malformed. */
export function readIconCache(raw: unknown): SiteIconCache {
  const cache: SiteIconCache = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return cache;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v !== 'object' || v === null) continue;
    const { url, updatedAt } = v as Record<string, unknown>;
    const icon = typeof url === 'string' ? keepableIcon(url) : undefined;
    if (icon) cache[k] = { url: icon, updatedAt: typeof updatedAt === 'number' ? updatedAt : 0 };
  }
  return cache;
}

/** Icons Firefox keeps for sites in its history (ADR 0004), keyed like the cache. */
export type HistoryIcons = Record<string, string>;

/** History icons from Firefox's most visited sites: the first usable icon per site. */
export function historyIcons(sites: readonly { url: string; favicon?: string }[]): HistoryIcons {
  const icons: HistoryIcons = {};
  for (const s of sites) {
    const key = siteKey(s.url);
    const icon = keepableIcon(s.favicon);
    if (key && icon && !(key in icons)) icons[key] = icon;
  }
  return icons;
}

/**
 * Images to try for a Shortcut, in order: custom icon, tab icon, the icon Firefox keeps
 * for the site in its history, /favicon.ico. The letter tile comes after.
 */
export function iconSources(
  url: string,
  customIcon: string | undefined,
  cache: SiteIconCache,
  history: HistoryIcons = {},
): string[] {
  const key = siteKey(url);
  const all = [customIcon, key ? cache[key]?.url : undefined, key ? history[key] : undefined, faviconUrl(url)];
  return [...new Set(all.filter((s): s is string => !!s))];
}
