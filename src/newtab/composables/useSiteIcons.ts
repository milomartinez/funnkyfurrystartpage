/** The tab icon cache (ADR 0004), loaded once and kept up to date, shared by every Shortcut icon. */
import { shallowRef, type Ref } from 'vue';

import { adapter } from '@/browser';
import type { SiteIconCache } from '@/core/site-icon-cache';

let cache: Ref<SiteIconCache> | undefined;

export function useSiteIcons(): Ref<SiteIconCache> {
  if (!cache) {
    const c = shallowRef<SiteIconCache>({});
    cache = c;
    adapter.iconCache.onChange((next) => (c.value = next));
    void adapter.iconCache.load().then((loaded) => (c.value = loaded), () => undefined);
  }
  return cache;
}
