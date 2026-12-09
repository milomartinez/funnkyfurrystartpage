<script setup lang="ts">
/**
 * The Clock Widget: time and date in the browser's language, and under them the other
 * cities (as many as fit its height). It can be as small as one cell (with a short
 * date). Too small for its cities, it grows (2 wide, a row per CITIES_PER_ROW cities)
 * whenever the grid has room: after cities are added, and after something that was in
 * the way moves. It never shrinks by itself: a Clock made bigger by hand stays so
 * (ClockSettings shrinks it when cities are removed, if it was at the size they needed).
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { useLayout } from '@/newtab/composables/useLayout';
import { useUi } from '@/newtab/composables/useUi';
import { t } from '@/newtab/i18n';
import type { WidgetConfig } from '@/shared/types';
import {
  citiesShown,
  clockMinCols,
  clockRows,
  clockSettings,
  DATE_OPTIONS,
  dayDifference,
  msToNextTick,
  SHORT_DATE_OPTIONS,
  timeOptions,
} from './clock';

const props = defineProps<{ widget: WidgetConfig }>();

const settings = computed(() => clockSettings(props.widget.settings));
const now = ref(Date.now());

const time = computed(() => new Intl.DateTimeFormat(undefined, timeOptions(settings.value)).format(now.value));
const date = computed(() => new Intl.DateTimeFormat(undefined, DATE_OPTIONS).format(now.value));
const shortDate = computed(() => new Intl.DateTimeFormat(undefined, SHORT_DATE_OPTIONS).format(now.value));
const iso = computed(() => new Date(now.value).toISOString());

const cities = computed(() =>
  citiesShown(settings.value.cities, props.widget.span.rows).map((c) => {
    const days = dayDifference(c.timeZone, now.value);
    return {
      ...c,
      time: new Intl.DateTimeFormat(undefined, { ...timeOptions(settings.value), timeZone: c.timeZone }).format(now.value),
      day: days > 0 ? t('clockDayAhead') : days < 0 ? t('clockDayBehind') : '',
    };
  }),
);

const store = useLayout();
const ui = useUi();
/** Saved size (the store's, not a drag preview's). */
const saved = computed(() => store.layout.value.widgets.find((w) => w.id === props.widget.id)?.span);
let resizing = false;
watch(
  () => [settings.value.cities.length, saved.value, store.layout.value, ui.columns.value] as const,
  async ([n, current]) => {
    const rows = clockRows(n);
    const minCols = clockMinCols(n);
    if (resizing || !current || (current.rows >= rows && current.cols >= minCols)) return;
    resizing = true;
    try {
      await store.growWidget(props.widget.id, { rows: Math.max(rows, current.rows), minCols }, ui.columns.value);
    } finally {
      resizing = false;
    }
  },
  { immediate: true },
);

let timer: ReturnType<typeof setTimeout> | undefined;
function tick() {
  now.value = Date.now();
  timer = setTimeout(tick, msToNextTick(now.value, settings.value.seconds));
}
onMounted(tick);
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <div class="clock" :class="{ 'has-cities': cities.length > 0 }">
    <div class="local">
      <time class="time" :datetime="iso">{{ time }}</time>
      <span class="date long">{{ date }}</span>
      <span class="date short">{{ shortDate }}</span>
    </div>
    <ul v-if="cities.length" class="cities" :aria-label="t('clockCitiesList')">
      <li v-for="c in cities" :key="c.timeZone + c.label" class="city">
        <span class="city-name">{{ c.label }}</span>
        <span class="city-time">{{ c.time }}<small v-if="c.day" class="day">{{ c.day }}</small></span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.clock {
  display: grid;
  grid-template-rows: 1fr;
  height: 100%;
  padding: 0 var(--space-3);
  overflow: hidden;
}
/* With cities: one grid row (less the card's border) for the local time; each further
   row of the Clock (a cell plus a gap) holds a row of cities. */
.clock.has-cities {
  grid-template-rows: calc(var(--cell-height) - 2px) 1fr;
}
.local {
  container-type: size;
  display: grid;
  align-content: center;
  min-width: 0;
}
/* The time grows with the space it has (a bigger Clock), within reason. */
.time {
  font-size: clamp(22px, min(9cqi, 48cqh), 96px);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}
.date.short {
  display: none;
}
/* One cell wide: the short date ("Wed, Dec 9"). */
@container (max-width: 240px) {
  .date.long {
    display: none;
  }
  .date.short {
    display: block;
  }
}
.date {
  overflow: hidden;
  color: var(--text-muted);
  font-size: var(--font-size-small);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cities {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-auto-rows: calc(var(--cell-height) + var(--gap));
  align-items: center;
  gap: 0 var(--space-2);
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--border);
  list-style: none;
}
.city {
  display: grid;
  min-width: 0;
}
.city-name {
  overflow: hidden;
  color: var(--text-muted);
  font-size: var(--font-size-small);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.city-time {
  font-size: 17px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.day {
  margin-inline-start: 4px;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 400;
}
</style>
