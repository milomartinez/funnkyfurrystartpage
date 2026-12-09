<script setup lang="ts">
/** Clock settings: 12/24-hour, show seconds. Changes apply at once. */
import { computed } from 'vue';

import { useLayout } from '@/newtab/composables/useLayout';
import { t } from '@/newtab/i18n';
import type { WidgetConfig } from '@/shared/types';
import { clockSettings, type HourCycle } from './clock';

const props = defineProps<{ widget: WidgetConfig }>();
const store = useLayout();

const settings = computed(() => clockSettings(props.widget.settings));
const save = (change: Partial<ReturnType<typeof clockSettings>>) =>
  void store.setWidgetSettings(props.widget.id, { ...props.widget.settings, ...change });

const hourCycle = computed({ get: () => settings.value.hourCycle, set: (v: HourCycle) => save({ hourCycle: v }) });
const seconds = computed({ get: () => settings.value.seconds, set: (v: boolean) => save({ seconds: v }) });
</script>

<template>
  <fieldset class="group">
    <legend>{{ t('clockHourCycle') }}</legend>
    <label class="check"><input v-model="hourCycle" type="radio" value="auto" /> {{ t('clockAuto') }}</label>
    <label class="check"><input v-model="hourCycle" type="radio" value="12" /> {{ t('clock12') }}</label>
    <label class="check"><input v-model="hourCycle" type="radio" value="24" /> {{ t('clock24') }}</label>
  </fieldset>
  <label class="check"><input v-model="seconds" type="checkbox" /> {{ t('clockSeconds') }}</label>
</template>
