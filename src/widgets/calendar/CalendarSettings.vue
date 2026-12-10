<script setup lang="ts">
/**
 * Calendar settings: the Google account (sign in or out), which calendars to show
 * (the ones selected in Google Calendar until changed here), and the view.
 * Signing out applies to every Calendar Widget: the sign-in belongs to this device.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { adapter, type MessageKey } from '@/browser';
import { useLayout } from '@/newtab/composables/useLayout';
import { t } from '@/newtab/i18n';
import type { WidgetConfig } from '@/shared/types';
import { calendarSettings, shownCalendars, type CalendarInfo, type CalendarView } from './calendar';
import { calendarClient, GOOGLE_AUTH } from './googleCalendar';

const props = defineProps<{ widget: WidgetConfig }>();
const store = useLayout();
const client = calendarClient();

const settings = computed(() => calendarSettings(props.widget.settings));
const save = (change: Record<string, unknown>) =>
  void store.setWidgetSettings(props.widget.id, { ...props.widget.settings, ...change });

// Account
const signedIn = ref<boolean>();
const message = ref<MessageKey>();
let unsubscribe: (() => void) | undefined;
onMounted(async () => {
  unsubscribe = adapter.google.onChange((s) => (signedIn.value = s));
  signedIn.value = await adapter.google.signedIn();
});
onBeforeUnmount(() => unsubscribe?.());

async function signIn() {
  message.value = undefined;
  const r = await adapter.google.signIn(GOOGLE_AUTH);
  if (r === 'ok') signedIn.value = true;
  else if (r === 'not-configured') message.value = 'calendarNotConfigured';
  else if (r === 'failed') message.value = 'calendarSignInFailed';
}

async function signOut() {
  client.clearCache();
  await adapter.google.signOut();
  signedIn.value = false;
}

// Calendars
const calendars = ref<CalendarInfo[]>([]);
const listState = ref<'idle' | 'loading' | 'failed'>('idle');

async function loadCalendars() {
  listState.value = 'loading';
  const r = await client.calendars();
  if (r.status === 'ok') {
    calendars.value = r.calendars;
    listState.value = 'idle';
  } else {
    calendars.value = [];
    listState.value = 'failed';
    if (r.status === 'signed-out') signedIn.value = false;
  }
}
watch(signedIn, (s) => (s ? void loadCalendars() : (calendars.value = [])));

const shownIds = computed(() => new Set(shownCalendars(calendars.value, settings.value.calendarIds).map((c) => c.id)));

function toggle(id: string, on: boolean) {
  const ids = new Set(shownIds.value);
  if (on) ids.add(id);
  else ids.delete(id);
  // Keep Google's order.
  save({ calendarIds: calendars.value.map((c) => c.id).filter((c) => ids.has(c)) });
}

const account = computed(() => calendars.value.find((c) => c.primary)?.id);

// View
const view = computed({ get: () => settings.value.view, set: (v: CalendarView) => save({ view: v }) });
</script>

<template>
  <section class="group">
    <h3 class="label">{{ t('calendarAccount') }}</h3>
    <template v-if="signedIn">
      <p class="hint">{{ account ? t('calendarSignedInAs', account) : t('calendarSignedIn') }}</p>
      <div>
        <button type="button" class="btn" @click="signOut">{{ t('calendarSignOut') }}</button>
      </div>
    </template>
    <template v-else-if="signedIn === false">
      <div>
        <button type="button" class="btn btn-primary" @click="signIn">{{ t('calendarSignIn') }}</button>
      </div>
      <p v-if="message" class="error" role="status">{{ t(message) }}</p>
      <p class="muted hint">{{ t('calendarPrivacy') }}</p>
    </template>
  </section>

  <fieldset v-if="signedIn" class="group">
    <legend>{{ t('calendarCalendars') }}</legend>
    <p v-if="listState === 'loading'" class="muted hint" role="status">{{ t('calendarLoading') }}</p>
    <p v-else-if="listState === 'failed'" class="error" role="status">{{ t('calendarUnavailable') }}</p>
    <label v-for="c in calendars" :key="c.id" class="check">
      <input type="checkbox" :checked="shownIds.has(c.id)" @change="toggle(c.id, ($event.target as HTMLInputElement).checked)" />
      <span class="swatch" :style="{ background: c.color }" aria-hidden="true" />
      {{ c.name }}
    </label>
  </fieldset>

  <fieldset class="group">
    <legend>{{ t('calendarViewLabel') }}</legend>
    <label class="check"><input v-model="view" type="radio" value="month" /> {{ t('calendarMonth') }}</label>
    <label class="check"><input v-model="view" type="radio" value="week" /> {{ t('calendarWeek') }}</label>
    <label class="check"><input v-model="view" type="radio" value="day" /> {{ t('calendarDayList') }}</label>
  </fieldset>
</template>

<style scoped>
.label {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-small);
  font-weight: normal;
}
.hint {
  margin: 0;
  font-size: var(--font-size-small);
}
.swatch {
  width: 10px;
  height: 10px;
  flex: none;
  border-radius: 3px;
}
</style>
