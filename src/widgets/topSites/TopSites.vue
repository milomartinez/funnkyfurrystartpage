<script setup lang="ts">
/**
 * The Most visited Widget (ADR 0006): Firefox's 5 most visited sites, read each time a
 * start page opens. Each opens in this tab, like a Shortcut. Its icon is the one Firefox
 * saved for the site, else a Shortcut's usual icons. Empty history: says so.
 */
import { onMounted, ref } from 'vue';

import { adapter } from '@/browser';
import type { TopSite } from '@/browser/api';
import ShortcutIcon from '@/newtab/components/ShortcutIcon.vue';
import { t } from '@/newtab/i18n';
import { siteHost, TOP_SITES_COUNT } from './topSites';

const sites = ref<TopSite[]>();

onMounted(async () => {
  sites.value = await adapter.topSites.get(TOP_SITES_COUNT).catch(() => []);
});
</script>

<template>
  <div class="top-sites">
    <p v-if="sites && !sites.length" class="empty muted">{{ t('topSitesEmpty') }}</p>
    <ol v-else-if="sites" class="list">
      <li v-for="s in sites" :key="s.url">
        <a class="site" :href="s.url" :title="s.url">
          <ShortcutIcon :title="s.title || siteHost(s.url)" :url="s.url" :custom-icon="s.favicon" mini />
          <span class="text">
            <span class="name">{{ s.title || siteHost(s.url) }}</span>
            <span class="host">{{ siteHost(s.url) }}</span>
          </span>
        </a>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.top-sites {
  container-type: size;
  height: 100%;
  box-sizing: border-box;
  padding: var(--space-2);
  overflow: hidden;
}
.empty {
  display: grid;
  height: 100%;
  margin: 0;
  place-items: center;
  text-align: center;
}
.muted {
  color: var(--text-muted);
}
.list {
  display: grid;
  /* Five rows share the height; rows too short to read are hidden below. */
  grid-auto-rows: minmax(32px, 1fr);
  height: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
}
.site {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: 100%;
  box-sizing: border-box;
  padding: 0 var(--space-2);
  border-radius: 8px;
  color: inherit;
  text-decoration: none;
}
.site:hover,
.site:focus-visible {
  background: var(--surface-hover);
}
.text {
  display: grid;
  min-width: 0;
}
.name,
.host {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.host {
  color: var(--text-muted);
  font-size: var(--font-size-small);
}
/* Short Widget: one line per site, and only the rows that fit whole. */
@container (max-height: 240px) {
  .host {
    display: none;
  }
}
@container (max-height: 159px) {
  .list li:nth-child(n + 5) {
    display: none;
  }
}
@container (max-height: 127px) {
  .list li:nth-child(n + 4) {
    display: none;
  }
}
</style>
