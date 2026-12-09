<script setup lang="ts">
/** The Clock Widget: time and date in the browser's language. */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

import type { WidgetConfig } from '@/shared/types';
import { clockSettings, DATE_OPTIONS, msToNextTick, timeOptions } from './clock';

const props = defineProps<{ widget: WidgetConfig }>();

const settings = computed(() => clockSettings(props.widget.settings));
const now = ref(Date.now());

const time = computed(() => new Intl.DateTimeFormat(undefined, timeOptions(settings.value)).format(now.value));
const date = computed(() => new Intl.DateTimeFormat(undefined, DATE_OPTIONS).format(now.value));
const iso = computed(() => new Date(now.value).toISOString());

let timer: ReturnType<typeof setTimeout> | undefined;
function tick() {
  now.value = Date.now();
  timer = setTimeout(tick, msToNextTick(now.value, settings.value.seconds));
}
onMounted(tick);
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <div class="clock">
    <time class="time" :datetime="iso">{{ time }}</time>
    <span class="date">{{ date }}</span>
  </div>
</template>

<style scoped>
.clock {
  display: grid;
  align-content: center;
  height: 100%;
  padding: 0 var(--space-3);
}
.time {
  font-size: 28px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}
.date {
  overflow: hidden;
  color: var(--text-muted);
  font-size: var(--font-size-small);
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
