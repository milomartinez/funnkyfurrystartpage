/**
 * Where Shortcut icons come from (ADR 0004): the tab icon cache, loaded once and kept up
 * to date, and Firefox's history icons; each shared by every Shortcut icon.
 */
import { shallowRef, type Ref } from 'vue';

import { adapter } from '@/browser';
import { historyIcons, type HistoryIcons, type SiteIconCache } from '@/core/site-icon-cache';

let cache: Ref<SiteIconCache> | undefined;
let history: Ref<HistoryIcons> | undefined;

/** How many of Firefox's most visited sites to take icons from (its API's most). */
const HISTORY_SITES = 100;

/** The tab icon cache. */
export function useSiteIcons(): Ref<SiteIconCache> {
  if (!cache) {
    const c = shallowRef<SiteIconCache>({});
    cache = c;
    adapter.iconCache.onChange((next) => (c.value = next));
    void adapter.iconCache.load().then((loaded) => (c.value = loaded), () => undefined);
  }
  return cache;
}

/**
 * Icons Firefox keeps for the user's most visited sites (through topSites, ADR 0006),
 * read once per start page: a Shortcut shows its site's icon before ever being opened
 * from here. Nothing is stored and no site is contacted.
 */
export function useHistoryIcons(): Ref<HistoryIcons> {
  if (!history) {
    const h = shallowRef<HistoryIcons>({});
    history = h;
    void adapter.topSites.get(HISTORY_SITES).then((sites) => (h.value = historyIcons(sites)), () => undefined);
  }
  return history;
}
