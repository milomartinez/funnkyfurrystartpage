<script setup lang="ts">
/**
 * Weather settings: the city, typed and looked up with Open-Meteo's geocoding (no
 * `geolocation`), and °C/°F (from the browser's language unless chosen).
 */
import { computed, ref, useId } from 'vue';

import { useLayout } from '@/newtab/composables/useLayout';
import { t } from '@/newtab/i18n';
import type { WidgetConfig } from '@/shared/types';
import { cityLabel, localeUnit, weatherSettings, type City, type Units } from './forecast';
import { weatherClient } from './openMeteo';

const props = defineProps<{ widget: WidgetConfig }>();
const store = useLayout();
const ids = { query: useId() };

const settings = computed(() => weatherSettings(props.widget.settings));
const save = (change: Record<string, unknown>) =>
  void store.setWidgetSettings(props.widget.id, { ...props.widget.settings, ...change });

// City
const query = ref('');
const results = ref<City[]>([]);
const state = ref<'idle' | 'searching' | 'none' | 'failed'>('idle');

async function find() {
  const q = query.value.trim();
  if (!q) return;
  state.value = 'searching';
  results.value = [];
  try {
    results.value = await weatherClient().geocode(q, navigator.language.split('-')[0] || 'en');
    state.value = results.value.length ? 'idle' : 'none';
  } catch {
    state.value = 'failed';
  }
}

function choose(c: City) {
  save({ city: { ...c } });
  results.value = [];
  query.value = '';
  state.value = 'idle';
}

// Units
const autoUnit = computed(() => (localeUnit(navigator.language) === 'fahrenheit' ? '°F' : '°C'));
const units = computed({ get: () => settings.value.units, set: (u: Units) => save({ units: u }) });
</script>

<template>
  <form class="field" @submit.prevent="find">
    <label class="label" :for="ids.query">{{ t('weatherCity') }}</label>
    <div class="row">
      <input
        :id="ids.query"
        v-model="query"
        class="input"
        type="search"
        autocomplete="off"
        :placeholder="t('weatherCityPlaceholder')"
      />
      <button type="submit" class="btn">{{ t('weatherFind') }}</button>
    </div>
    <p v-if="settings.city" class="muted hint">{{ t('weatherCurrentCity', cityLabel(settings.city, true)) }}</p>
    <p v-else class="muted hint">{{ t('weatherCityHint') }}</p>
  </form>

  <p v-if="state === 'searching'" class="muted" role="status">{{ t('weatherSearching') }}</p>
  <p v-else-if="state === 'none'" class="error" role="status">{{ t('weatherNoCities') }}</p>
  <p v-else-if="state === 'failed'" class="error" role="status">{{ t('weatherSearchFailed') }}</p>
  <ul v-if="results.length" class="results" :aria-label="t('weatherResults')">
    <li v-for="c in results" :key="`${c.latitude},${c.longitude}`">
      <button type="button" class="btn result" @click="choose(c)">{{ cityLabel(c, true) }}</button>
    </li>
  </ul>

  <fieldset class="group">
    <legend>{{ t('weatherUnits') }}</legend>
    <label class="check"><input v-model="units" type="radio" value="auto" /> {{ t('weatherUnitsAuto', autoUnit) }}</label>
    <label class="check"><input v-model="units" type="radio" value="celsius" /> {{ t('weatherCelsius') }}</label>
    <label class="check"><input v-model="units" type="radio" value="fahrenheit" /> {{ t('weatherFahrenheit') }}</label>
  </fieldset>
</template>

<style scoped>
.label {
  color: var(--text-muted);
  font-size: var(--font-size-small);
}
.row {
  display: flex;
  gap: var(--space-2);
}
.row .input {
  flex: 1;
  min-width: 0;
}
.hint {
  margin: 0;
  font-size: var(--font-size-small);
}
.results {
  display: grid;
  gap: var(--space-1);
  max-height: 200px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}
.result {
  width: 100%;
  justify-content: flex-start;
  text-align: start;
}
</style>
