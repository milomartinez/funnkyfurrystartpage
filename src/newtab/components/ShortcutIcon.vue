<script setup lang="ts">
/**
 * A Shortcut's icon (ADR 0002): custom icon if set, else the site's /favicon.ico
 * loaded as a plain image, else the letter tile. The letter tile shows until an image
 * has actually loaded, so a slow or missing favicon never shows a broken image.
 */
import { computed, ref, watch } from 'vue';

import { faviconUrl } from '@/core/shortcut-display';
import LetterTile from './LetterTile.vue';

const props = defineProps<{ title: string; url: string; customIcon?: string | undefined; mini?: boolean }>();

const src = computed(() => props.customIcon ?? faviconUrl(props.url));
const loaded = ref(false);
const failed = ref(false);
watch(src, () => {
  loaded.value = false;
  failed.value = false;
});

function onLoad(e: Event) {
  // Some servers answer /favicon.ico with an HTML page or a 1×1 pixel.
  const img = e.target as HTMLImageElement;
  if (img.naturalWidth > 1) loaded.value = true;
  else failed.value = true;
}
</script>

<template>
  <span class="icon" :class="{ mini }">
    <LetterTile v-if="!loaded" :title="title" :url="url" :mini="mini" />
    <img
      v-if="src && !failed"
      v-show="loaded"
      :src="src"
      alt=""
      referrerpolicy="no-referrer"
      loading="lazy"
      decoding="async"
      draggable="false"
      @load="onLoad"
      @error="failed = true"
    />
  </span>
</template>

<style scoped>
.icon {
  display: inline-grid;
  flex: none;
  width: 40px;
  height: 40px;
}
.icon > * {
  grid-area: 1 / 1;
}
.icon img {
  width: 100%;
  height: 100%;
  filter: var(--icon-filter);
  border-radius: 10px;
  object-fit: contain;
}
.icon.mini {
  width: 18px;
  height: 18px;
}
.icon.mini img {
  border-radius: 4px;
}
</style>
