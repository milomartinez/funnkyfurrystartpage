<script setup lang="ts">
/**
 * A Shortcut's icon (ADR 0002, 0004): custom icon if set, else the icon its site last
 * showed on a tab, else the icon Firefox keeps for the site in its history, else the site's /favicon.ico loaded as
 * a plain image, else the letter tile. Each image that fails moves on to the next. The
 * letter tile shows until an image has actually loaded, so a slow or missing icon never
 * shows a broken image. The image waits under it with `visibility: hidden`, not
 * `display: none`: Firefox never loads a lazy image that isn't rendered.
 */
import { computed, ref, watch } from 'vue';

import { iconSources } from '@/core/site-icon-cache';
import { useHistoryIcons, useSiteIcons } from '../composables/useSiteIcons';
import LetterTile from './LetterTile.vue';

const props = defineProps<{ title: string; url: string; customIcon?: string | undefined; mini?: boolean }>();

const siteIcons = useSiteIcons();
const history = useHistoryIcons();
const sources = computed(() => iconSources(props.url, props.customIcon, siteIcons.value, history.value));
const tried = ref(0);
const loaded = ref(false);
const src = computed(() => sources.value[tried.value]);
watch(
  () => sources.value.join('\n'),
  () => {
    tried.value = 0;
    loaded.value = false;
  },
);

function next() {
  loaded.value = false;
  tried.value++;
}

function onLoad(e: Event) {
  // Some servers answer /favicon.ico with an HTML page or a 1×1 pixel.
  const img = e.target as HTMLImageElement;
  if (img.naturalWidth > 1) loaded.value = true;
  else next();
}
</script>

<template>
  <span class="icon" :class="{ mini }">
    <LetterTile v-if="!loaded" :title="title" :url="url" :mini="mini" />
    <img
      v-if="src"
      :class="{ waiting: !loaded }"
      :key="src"
      :src="src"
      alt=""
      referrerpolicy="no-referrer"
      loading="lazy"
      decoding="async"
      draggable="false"
      @load="onLoad"
      @error="next"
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
.icon img.waiting {
  visibility: hidden;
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
