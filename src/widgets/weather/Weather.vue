<script setup lang="ts">
/**
 * The Weather Widget (spec §2.2, ADR 0003): current conditions and city, tomorrow's
 * forecast, today's remaining hours, and a sunrise → sunset arc. Fetched when the page
 * opens (and when it's shown again after the cache ran out), never in the background.
 * Without a city it shows "Set your city", which opens its settings.
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';

import { useUi } from '@/newtab/composables/useUi';
import { t } from '@/newtab/i18n';
import type { MessageKey } from '@/browser';
import type { WidgetConfig } from '@/shared/types';
import {
  CACHE_MS,
  cityNow,
  hoursLeftToday,
  resolveUnit,
  sunPosition,
  today,
  tomorrow,
  weatherIcon,
  weatherKind,
  weatherSettings,
  type Hour,
} from './forecast';
import { weatherClient, type ForecastResult } from './openMeteo';

const props = defineProps<{ widget: WidgetConfig }>();
const ui = useUi();

const settings = computed(() => weatherSettings(props.widget.settings));
const unit = computed(() => resolveUnit(settings.value.units, navigator.language));

const result = shallowRef<ForecastResult | null>(null);
const loading = ref(false);
const now = ref(Date.now());

let seq = 0;
async function load() {
  const city = settings.value.city;
  const mine = ++seq;
  if (!city) {
    result.value = null;
    return;
  }
  loading.value = true;
  try {
    const r = await weatherClient().forecast(city, unit.value);
    if (mine === seq) result.value = r;
  } catch {
    if (mine === seq) result.value = null;
  } finally {
    if (mine === seq) loading.value = false;
  }
}

watch(
  () => [settings.value.city?.latitude, settings.value.city?.longitude, unit.value],
  () => {
    result.value = null; // another city or unit: don't show the old one meanwhile
    void load();
  },
  { immediate: true },
);

/** A tab left open: refresh when it's shown again and the forecast is old. */
function onVisible() {
  now.value = Date.now();
  if (document.visibilityState === 'visible' && result.value && now.value - result.value.fetchedAt >= CACHE_MS) void load();
}
let clock: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  document.addEventListener('visibilitychange', onVisible);
  clock = setInterval(() => (now.value = Date.now()), 60_000);
});
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisible);
  clearInterval(clock);
});

function setCity() {
  ui.editMode.value = true;
  ui.openSettings({ kind: 'widget', widgetId: props.widget.id });
}

// Display
const forecast = computed(() => result.value?.forecast);
const current = computed(() => forecast.value?.current);
const hours = computed(() => (forecast.value ? hoursLeftToday(forecast.value, now.value) : []));
const day = computed(() => (forecast.value ? today(forecast.value, now.value) : undefined));
const next = computed(() => (forecast.value ? tomorrow(forecast.value, now.value) : undefined));
const sun = computed(() =>
  forecast.value && day.value ? sunPosition(day.value, cityNow(forecast.value, now.value)) : undefined,
);

const kindLabel = (code: number) => t(`wx_${weatherKind(code)}` as MessageKey);
const icon = (h: Pick<Hour, 'code'> & { isDay?: boolean }) => weatherIcon(weatherKind(h.code), h.isDay ?? true);
const fullTemp = (v: number) =>
  new Intl.NumberFormat(undefined, { style: 'unit', unit: unit.value, unitDisplay: 'short', maximumFractionDigits: 0 }).format(v);
const deg = (v: number) => `${Math.round(v)}°`;
/** Open-Meteo times are already the city's local time: format them as-is (as UTC). */
const localTime = (time: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, { ...opts, timeZone: 'UTC' }).format(Date.parse(`${time}Z`));
const hourLabel = (time: string) => localTime(time, { hour: 'numeric' });
const clockTime = (time: string) => localTime(time, { hour: 'numeric', minute: '2-digit' });

/** Sun position on a half circle from (5, 50) to (95, 50), radius 45. */
const sunDot = computed(() => {
  const p = sun.value?.progress ?? 0;
  return { x: 50 - 45 * Math.cos(Math.PI * p), y: 50 - 45 * Math.sin(Math.PI * p) };
});
</script>

<template>
  <div class="weather">
    <button v-if="!settings.city" type="button" class="set-city btn" @click="setCity">
      <span aria-hidden="true">🌤️</span> {{ t('weatherSetCity') }}
    </button>
    <p v-else-if="!result && loading" class="state muted">{{ t('weatherLoading') }}</p>
    <div v-else-if="!result" class="state">
      <span class="muted">{{ t('weatherUnavailable') }}</span>
      <button type="button" class="btn" @click="load">{{ t('weatherRetry') }}</button>
    </div>
    <template v-else-if="current">
      <div class="top">
        <span class="icon big" aria-hidden="true">{{ icon(current) }}</span>
        <div class="now">
          <span class="temp">{{ fullTemp(current.temperature) }}</span>
          <span class="place">{{ settings.city.name }} · {{ kindLabel(current.code) }}</span>
        </div>
        <div v-if="day && sun" class="sun" role="img" :aria-label="t('weatherSun', [clockTime(day.sunrise), clockTime(day.sunset)])">
          <svg viewBox="0 0 100 56" aria-hidden="true">
            <path class="arc" d="M 5 50 A 45 45 0 0 1 95 50" />
            <line class="horizon" x1="0" y1="50" x2="100" y2="50" />
            <circle class="dot" :class="{ down: !sun.up }" :cx="sunDot.x" :cy="sunDot.y" r="6" />
          </svg>
          <span class="sun-times" aria-hidden="true">
            <span>{{ clockTime(day.sunrise) }}</span><span>{{ clockTime(day.sunset) }}</span>
          </span>
        </div>
        <div v-if="next" class="tomorrow" :aria-label="t('weatherTomorrowLabel', [kindLabel(next.code), deg(next.max), deg(next.min)])">
          <span class="label" aria-hidden="true">{{ t('weatherTomorrow') }}</span>
          <span aria-hidden="true">{{ icon(next) }} {{ deg(next.max) }} / {{ deg(next.min) }}</span>
        </div>
      </div>
      <ol class="hours" :aria-label="t('weatherHourly')">
        <li v-for="(h, i) in hours" :key="h.time" class="hour">
          <span class="h-time">{{ i === 0 ? t('weatherNow') : hourLabel(h.time) }}</span>
          <span class="h-icon" role="img" :aria-label="kindLabel(h.code)">{{ icon(h) }}</span>
          <span class="h-temp">{{ deg(h.temperature) }}</span>
        </li>
      </ol>
      <p class="attribution">
        <a href="https://open-meteo.com/" rel="noreferrer">{{ t('weatherAttribution') }}</a>
        <span v-if="result.stale"> · {{ t('weatherStale') }}</span>
      </p>
    </template>
  </div>
</template>

<style scoped>
.weather {
  container-type: size;
  display: grid;
  grid-template-rows: auto 1fr auto;
  gap: var(--space-1);
  height: 100%;
  box-sizing: border-box;
  padding: var(--space-2) var(--space-3);
  overflow: hidden;
}
.set-city,
.state {
  grid-row: 1 / -1;
  place-self: center;
}
.state {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
}
.top {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}
.icon.big {
  font-size: 30px;
  line-height: 1;
}
.icon,
.h-icon,
.set-city > span {
  filter: var(--icon-filter);
}
.now {
  display: grid;
  flex: 1;
  min-width: 0;
}
.temp {
  font-size: 22px;
  font-weight: 600;
  line-height: 1.1;
}
.place {
  overflow: hidden;
  color: var(--text-muted);
  font-size: var(--font-size-small);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sun {
  display: grid;
  width: 76px;
  flex: none;
}
.sun svg {
  width: 100%;
  overflow: visible;
}
.arc {
  fill: none;
  stroke: var(--border);
  stroke-width: 3;
  stroke-dasharray: 5 4;
}
.horizon {
  stroke: var(--border);
  stroke-width: 2;
}
.dot {
  fill: var(--sun);
}
.dot.down {
  fill: var(--text-muted);
  opacity: 0.5;
}
.sun-times {
  display: flex;
  justify-content: space-between;
  color: var(--text-muted);
  font-size: 10px;
}
.tomorrow {
  display: grid;
  flex: none;
  justify-items: end;
  font-size: var(--font-size-small);
}
.tomorrow .label {
  color: var(--text-muted);
}
.hours {
  display: flex;
  gap: var(--space-1);
  min-height: 0;
  margin: 0;
  padding: 0;
  overflow-x: auto;
  list-style: none;
  scrollbar-width: thin;
}
.hour {
  display: grid;
  flex: none;
  justify-items: center;
  align-content: center;
  width: 44px;
  font-size: var(--font-size-small);
}
.h-time {
  color: var(--text-muted);
  font-size: 11px;
  white-space: nowrap;
}
.h-icon {
  font-size: 16px;
}
.attribution {
  margin: 0;
  color: var(--text-muted);
  font-size: 10px;
}
.attribution a {
  color: inherit;
}
/* Three rows tall: a bigger hourly forecast. */
@container (min-height: 220px) {
  .icon.big {
    font-size: 40px;
  }
  .temp {
    font-size: 28px;
  }
  .hour {
    width: 56px;
    gap: 2px;
    font-size: 15px;
  }
  .h-time {
    font-size: var(--font-size-small);
  }
  .h-icon {
    font-size: 24px;
  }
}
@container (max-width: 400px) {
  .sun {
    display: none;
  }
}
@container (max-width: 260px) {
  .tomorrow {
    display: none;
  }
}
</style>
