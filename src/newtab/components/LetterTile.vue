<script setup lang="ts">
/** Fallback Shortcut icon: first letter on a fixed color per domain (spec §2.1, ADR 0002). */
import { computed } from 'vue';

import { tileColorIndex, tileLetter } from '@/core/shortcut-display';
import { PALETTE } from '@/shared/palette';

const props = defineProps<{ title: string; url: string; mini?: boolean }>();

const letter = computed(() => tileLetter(props.title, props.url));
const color = computed(() => PALETTE[tileColorIndex(props.url, PALETTE.length)]);
</script>

<template>
  <span class="tile" :class="{ mini }" :style="{ background: `var(--pal-${color}-strong)` }" aria-hidden="true">
    {{ letter }}
  </span>
</template>

<style scoped>
.tile {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 10px;
  color: var(--on-strong);
  text-shadow: none;
  font-weight: 600;
  font-size: 18px;
  user-select: none;
}
.tile.mini {
  width: 18px;
  height: 18px;
  border-radius: 5px;
  font-size: 10px;
}
</style>
