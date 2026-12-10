/**
 * Tab icon cache (ADR 0004): when a tab of a Shortcut's site shows an icon, keep it so
 * the start page can show the same one.
 */
import type { BrowserAdapter } from '@/browser/api';
import { flattenBookmarks } from '@/core/bookmarks';
import { readStoredState } from '@/core/settings';
import { recordTabIcon } from '@/core/site-icon-cache';

/** Bookmark URLs of the current Shortcuts. */
async function shortcutUrls(adapter: BrowserAdapter): Promise<string[]> {
  const ids = new Set(readStoredState(await adapter.storage.load()).shortcuts.map((s) => s.bookmarkId));
  if (!ids.size) return [];
  return flattenBookmarks(await adapter.bookmarks.getTree())
    .filter((b) => ids.has(b.id))
    .map((b) => b.url);
}

/** Update the cache for one tab icon change; writes only when something changed. */
export async function handleTabIcon(adapter: BrowserAdapter, tabUrl: string, iconUrl: string, now: number): Promise<void> {
  const [cache, urls] = await Promise.all([adapter.iconCache.load(), shortcutUrls(adapter)]);
  const next = recordTabIcon(cache, tabUrl, iconUrl, urls, now);
  if (next) await adapter.iconCache.save(next);
}
