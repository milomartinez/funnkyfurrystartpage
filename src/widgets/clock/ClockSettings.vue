<script setup lang="ts">
/**
 * Clock settings: 12/24-hour, show seconds, other cities. Changes apply at once. The
 * Clock grows by itself to fit added cities when there's room; removing cities shrinks
 * it only if it was just the size they needed (not if it was made bigger by hand).
 */
import { computed, ref, useId } from 'vue';

import { useLayout } from '@/newtab/composables/useLayout';
import { useUi } from '@/newtab/composables/useUi';
import { t } from '@/newtab/i18n';
import type { WidgetConfig } from '@/shared/types';
import {
  clockMinCols,
  clockRows,
  clockSettings,
  findTimeZones,
  MAX_CITIES,
  MAX_LABEL_LENGTH,
  zoneCity,
  type ClockCity,
  type HourCycle,
  type ZoneMatch,
} from './clock';

const props = defineProps<{ widget: WidgetConfig }>();
const store = useLayout();
const ui = useUi();
const ids = { query: useId(), hint: useId() };

const settings = computed(() => clockSettings(props.widget.settings));
const save = (change: Record<string, unknown>) => store.setWidgetSettings(props.widget.id, { ...props.widget.settings, ...change });

const hourCycle = computed({ get: () => settings.value.hourCycle, set: (v: HourCycle) => void save({ hourCycle: v }) });
const seconds = computed({ get: () => settings.value.seconds, set: (v: boolean) => void save({ seconds: v }) });

// Other cities
const cities = computed(() => settings.value.cities);
const full = computed(() => cities.value.length >= MAX_CITIES);
/** Too short to show them all: something on the grid was in the way when it grew. */
const needsRoom = computed(
  () => props.widget.span.rows < clockRows(cities.value.length) || props.widget.span.cols < clockMinCols(cities.value.length),
);

const saveCities = (list: ClockCity[]) => save({ cities: list.map((c) => ({ ...c })) });

const query = ref('');
const matches = computed<ZoneMatch[]>(() => findTimeZones(query.value, Date.now()));

function add(m: ZoneMatch) {
  if (full.value) return;
  void saveCities([...cities.value, { timeZone: m.timeZone, label: m.city }]);
  query.value = '';
  ui.announce(t('clockCityAdded', m.city));
}

function rename(i: number, e: Event) {
  const list = [...cities.value];
  const c = list[i];
  if (!c) return;
  const label = (e.target as HTMLInputElement).value.trim().slice(0, MAX_LABEL_LENGTH);
  list[i] = { ...c, label: label || zoneCity(c.timeZone) };
  void saveCities(list);
}

function move(i: number, by: -1 | 1) {
  const list = [...cities.value];
  const [c] = list.splice(i, 1);
  if (!c) return;
  list.splice(i + by, 0, c);
  void saveCities(list);
}

async function remove(i: number) {
  const c = cities.value[i];
  const wasFitted = props.widget.span.rows === clockRows(cities.value.length);
  const rest = cities.value.filter((_, j) => j !== i);
  await saveCities(rest);
  if (c) ui.announce(t('clockCityRemoved', c.label));
  const rows = clockRows(rest.length);
  if (wasFitted && rows < props.widget.span.rows) await store.growWidget(props.widget.id, { rows }, ui.columns.value);
}
</script>

<template>
  <fieldset class="group">
    <legend>{{ t('clockHourCycle') }}</legend>
    <label class="check"><input v-model="hourCycle" type="radio" value="auto" /> {{ t('clockAuto') }}</label>
    <label class="check"><input v-model="hourCycle" type="radio" value="12" /> {{ t('clock12') }}</label>
    <label class="check"><input v-model="hourCycle" type="radio" value="24" /> {{ t('clock24') }}</label>
  </fieldset>
  <label class="check"><input v-model="seconds" type="checkbox" /> {{ t('clockSeconds') }}</label>

  <fieldset class="group">
    <legend>{{ t('clockCities') }}</legend>
    <ol v-if="cities.length" class="cities">
      <li v-for="(c, i) in cities" :key="c.timeZone + i" class="city">
        <input
          class="input"
          type="text"
          :value="c.label"
          :maxlength="MAX_LABEL_LENGTH"
          :aria-label="t('clockCityName', c.timeZone.replace(/_/g, ' '))"
          @change="rename(i, $event)"
        />
        <button type="button" class="btn icon" :disabled="i === 0" :aria-label="t('clockMoveUp', c.label)" @click="move(i, -1)">↑</button>
        <button
          type="button"
          class="btn icon"
          :disabled="i === cities.length - 1"
          :aria-label="t('clockMoveDown', c.label)"
          @click="move(i, 1)"
        >
          ↓
        </button>
        <button type="button" class="btn icon" :aria-label="t('clockRemoveCity', c.label)" @click="remove(i)">×</button>
      </li>
    </ol>
    <p v-if="needsRoom" class="error">{{ t('clockNeedsRoom') }}</p>

    <p v-if="full" class="muted hint">{{ t('clockCitiesFull', String(MAX_CITIES)) }}</p>
    <template v-else>
      <label class="label" :for="ids.query">{{ t('clockFindCity') }}</label>
      <input
        :id="ids.query"
        v-model="query"
        class="input"
        type="search"
        autocomplete="off"
        :placeholder="t('clockCityPlaceholder')"
        :aria-describedby="ids.hint"
      />
      <p :id="ids.hint" class="muted hint">{{ t('clockCityHint') }}</p>
      <p v-if="query.trim() && !matches.length" class="muted" role="status">{{ t('clockNoZones') }}</p>
      <ul v-if="matches.length" class="matches" :aria-label="t('clockZonesFound')">
        <li v-for="m in matches" :key="m.timeZone">
          <button type="button" class="btn match" @click="add(m)">
            <span>{{ m.city }}<span v-if="m.region" class="muted"> · {{ m.region }}</span></span>
            <span class="muted">{{ m.offset }}</span>
          </button>
        </li>
      </ul>
    </template>
  </fieldset>
</template>

<style scoped>
.label {
  color: var(--text-muted);
  font-size: var(--font-size-small);
}
.hint {
  margin: 0;
  font-size: var(--font-size-small);
}
.cities,
.matches {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}
.matches {
  max-height: 200px;
  overflow-y: auto;
}
.city {
  display: flex;
  gap: var(--space-1);
}
.city .input {
  flex: 1;
  min-width: 0;
}
.icon {
  min-width: 32px;
  justify-content: center;
}
.match {
  width: 100%;
  justify-content: space-between;
  gap: var(--space-2);
  text-align: start;
}
.error {
  margin: 0;
}
</style>
