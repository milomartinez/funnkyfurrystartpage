<script setup lang="ts">
/**
 * The Calendar Widget (ADR 0005): the user's Google Calendar as a month grid, a week,
 * or a day list that only shows days with events. ‹ › move through months, weeks or
 * 30-day stretches; the view picked here is saved. Fetched when the page opens (and
 * when it's shown again after the cache ran out), never in the background. Signed out,
 * it shows "Sign in with Google".
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';

import { adapter, type MessageKey } from '@/browser';
import { useLayout } from '@/newtab/composables/useLayout';
import { t, tCount } from '@/newtab/i18n';
import type { WidgetConfig } from '@/shared/types';
import {
  addDays,
  agenda,
  CACHE_MS,
  calendarSettings,
  eventsOn,
  firstDayOfWeek,
  monthWeeks,
  startOfDay,
  viewRange,
  weekDays,
  type CalendarEvent,
  type CalendarView,
  type Day,
} from './calendar';
import { calendarClient, GOOGLE_AUTH, type CalendarResult } from './googleCalendar';

const props = defineProps<{ widget: WidgetConfig }>();
const store = useLayout();
const client = calendarClient();

const settings = computed(() => calendarSettings(props.widget.settings));
const view = computed(() => settings.value.view);
const firstDay = firstDayOfWeek(navigator.language);

const now = ref(Date.now());
const today = computed(() => startOfDay(now.value));
/** Months, weeks or 30-day stretches away from today's; not saved. */
const offset = ref(0);
const range = computed(() => viewRange(view.value, today.value, offset.value, firstDay));

// Signing in
const signedIn = ref<boolean>();
const signInError = ref<MessageKey>();
let unsubscribe: (() => void) | undefined;

async function signIn() {
  signInError.value = undefined;
  const r = await adapter.google.signIn(GOOGLE_AUTH);
  if (r === 'ok') signedIn.value = true;
  else if (r === 'not-configured') signInError.value = 'calendarNotConfigured';
  else if (r === 'failed') signInError.value = 'calendarSignInFailed';
}

// Loading
const result = shallowRef<CalendarResult | null>(null);
const loading = ref(false);
let seq = 0;
/** When the last load started (a load within CACHE_MS of it is answered from the cache). */
let lastTry = 0;

async function load() {
  const mine = ++seq;
  lastTry = Date.now();
  if (!signedIn.value) {
    result.value = null;
    return;
  }
  loading.value = true;
  try {
    const r = await client.load(settings.value.calendarIds, range.value);
    if (mine !== seq) return;
    if (r.status === 'signed-out') {
      signedIn.value = false;
      result.value = null;
    } else {
      result.value = r;
    }
  } finally {
    if (mine === seq) loading.value = false;
  }
}

watch(
  () => [signedIn.value, range.value.start, range.value.end, JSON.stringify(settings.value.calendarIds)],
  () => {
    result.value = null; // other days or calendars: don't show the old ones meanwhile
    void load();
  },
);
watch(view, () => (offset.value = 0));

/**
 * A tab left open, on screen or shown again: refresh every CACHE_MS. Also retries after
 * a failed load. Hidden tabs wait until they're shown.
 */
function refreshIfOld() {
  if (document.visibilityState !== 'visible') return;
  now.value = Date.now();
  if (signedIn.value && !loading.value && now.value - lastTry >= CACHE_MS) void load();
}
let clock: ReturnType<typeof setInterval> | undefined;
onMounted(async () => {
  document.addEventListener('visibilitychange', refreshIfOld);
  clock = setInterval(() => {
    now.value = Date.now();
    refreshIfOld();
  }, 60_000);
  unsubscribe = adapter.google.onChange((s) => {
    if (s !== signedIn.value) signedIn.value = s;
  });
  signedIn.value = await adapter.google.signedIn();
});
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', refreshIfOld);
  clearInterval(clock);
  unsubscribe?.();
});

function setView(v: CalendarView) {
  if (v !== view.value) void store.setWidgetSettings(props.widget.id, { ...props.widget.settings, view: v });
}

// Display
const data = computed(() => (result.value?.status === 'ok' ? result.value.data : undefined));
const events = computed(() => data.value?.events ?? []);
const colors = computed(() => new Map(data.value?.calendars.map((c) => [c.id, c.color])));
const color = (e: CalendarEvent) => ({ '--ev': colors.value.get(e.calendarId) ?? 'var(--accent)' });
const title = (e: CalendarEvent) => e.title || t('calendarUntitled');

const VIEWS: { view: CalendarView; label: MessageKey }[] = [
  { view: 'month', label: 'calendarMonth' },
  { view: 'week', label: 'calendarWeek' },
  { view: 'day', label: 'calendarDay' },
];

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, opts);
const monthFmt = fmt({ month: 'long', year: 'numeric' });
const shortDate = fmt({ month: 'short', day: 'numeric' });
const longDate = fmt({ weekday: 'long', month: 'long', day: 'numeric' });
const weekdayNarrow = fmt({ weekday: 'narrow' });
const weekdayShort = fmt({ weekday: 'short' });
const timeFmt = fmt({ hour: 'numeric', minute: '2-digit' });

const month = computed(() => monthWeeks(today.value, offset.value, firstDay));
const week = computed(() => weekDays(today.value, offset.value, firstDay));
const days = computed(() => agenda(events.value, range.value.start, range.value.end));

const period = computed(() => {
  if (view.value === 'month') return monthFmt.format(month.value.month);
  return shortDate.formatRange(range.value.start, addDays(range.value.end, -1));
});

const inMonth = (d: Day) => new Date(d).getMonth() === new Date(month.value.month).getMonth();
const dayLabel = (d: Day) =>
  d === today.value ? t('calendarToday') : d === addDays(today.value, 1) ? t('calendarTomorrow') : longDate.format(d);
const time = (e: CalendarEvent, day: Day) =>
  e.allDay ? t('calendarAllDay') : e.start < day ? t('calendarContinues') : timeFmt.format(e.start);
const dayCount = (d: Day) => eventsOn(events.value, d).length;
const cellLabel = (d: Day) => {
  const n = dayCount(d);
  return n ? `${longDate.format(d)}, ${tCount('calendarOneEvent', 'calendarEvents', n)}` : longDate.format(d);
};

const MONTH_CHIPS = 3;
</script>

<template>
  <div class="calendar">
    <template v-if="signedIn === false">
      <div class="state">
        <button type="button" class="btn" @click="signIn">
          <span aria-hidden="true">📅</span> {{ t('calendarSignIn') }}
        </button>
        <p v-if="signInError" class="error" role="status">{{ t(signInError) }}</p>
      </div>
    </template>
    <template v-else-if="signedIn">
      <header class="bar">
        <div class="views" role="group" :aria-label="t('calendarViewLabel')">
          <button
            v-for="v in VIEWS"
            :key="v.view"
            type="button"
            class="view-btn"
            :aria-pressed="view === v.view"
            @click="setView(v.view)"
          >
            {{ t(v.label) }}
          </button>
        </div>
        <span class="period" aria-live="polite">{{ period }}</span>
        <div class="nav">
          <button type="button" class="nav-btn" :aria-label="t('calendarPrevious')" :title="t('calendarPrevious')" @click="offset--">‹</button>
          <button type="button" class="nav-btn today-btn" :disabled="offset === 0" @click="offset = 0">{{ t('calendarToday') }}</button>
          <button type="button" class="nav-btn" :aria-label="t('calendarNext')" :title="t('calendarNext')" @click="offset++">›</button>
        </div>
      </header>

      <p v-if="!result && loading" class="state muted">{{ t('calendarLoading') }}</p>
      <div v-else-if="!data" class="state">
        <span class="muted">{{ t('calendarUnavailable') }}</span>
        <button type="button" class="btn" @click="load">{{ t('weatherRetry') }}</button>
      </div>

      <div v-else-if="view === 'month'" class="month">
        <div class="weekdays" aria-hidden="true">
          <span v-for="d in month.weeks[0]" :key="d">{{ weekdayNarrow.format(d) }}</span>
        </div>
        <ol class="month-days">
          <li
            v-for="d in month.weeks.flat()"
            :key="d"
            class="cell"
            :class="{ other: !inMonth(d), today: d === today }"
            :aria-label="cellLabel(d)"
          >
            <span class="num" aria-hidden="true">{{ new Date(d).getDate() }}</span>
            <span class="dots" aria-hidden="true">
              <i v-for="e in eventsOn(events, d).slice(0, MONTH_CHIPS)" :key="e.id" :style="color(e)" />
            </span>
            <component
              :is="e.link ? 'a' : 'span'"
              v-for="e in eventsOn(events, d).slice(0, MONTH_CHIPS)"
              :key="e.id"
              class="chip"
              :style="color(e)"
              :href="e.link"
              rel="noreferrer"
              :title="`${time(e, d)} ${title(e)}`"
            >
              {{ title(e) }}
            </component>
            <span v-if="dayCount(d) > MONTH_CHIPS" class="more">{{ t('calendarMore', String(dayCount(d) - MONTH_CHIPS)) }}</span>
          </li>
        </ol>
      </div>

      <ol v-else-if="view === 'week'" class="week">
        <li v-for="d in week" :key="d" class="week-day" :class="{ today: d === today }">
          <span class="week-head">
            <span class="muted">{{ weekdayShort.format(d) }}</span> {{ new Date(d).getDate() }}
          </span>
          <ul class="events">
            <li v-for="e in eventsOn(events, d)" :key="e.id">
              <component :is="e.link ? 'a' : 'span'" class="event" :style="color(e)" :href="e.link" rel="noreferrer">
                <span class="time">{{ time(e, d) }}</span>
                <span class="title">{{ title(e) }}</span>
              </component>
            </li>
          </ul>
        </li>
      </ol>

      <div v-else class="agenda">
        <p v-if="!days.length" class="state muted">{{ t('calendarNoEvents') }}</p>
        <section v-for="g in days" :key="g.day" class="agenda-day">
          <h3 class="agenda-head" :class="{ today: g.day === today }">{{ dayLabel(g.day) }}</h3>
          <ul class="events">
            <li v-for="e in g.events" :key="e.id">
              <component :is="e.link ? 'a' : 'span'" class="event" :style="color(e)" :href="e.link" rel="noreferrer">
                <span class="time">{{ time(e, g.day) }}</span>
                <span class="title">{{ title(e) }}</span>
              </component>
            </li>
          </ul>
        </section>
      </div>

      <p v-if="result?.status === 'ok' && result.stale" class="stale muted">{{ t('calendarStale') }}</p>
    </template>
  </div>
</template>

<style scoped>
.calendar {
  container-type: size;
  display: grid;
  grid-template-rows: auto 1fr auto;
  gap: var(--space-1);
  height: 100%;
  box-sizing: border-box;
  padding: var(--space-2) var(--space-3);
  overflow: hidden;
}
.state {
  display: grid;
  grid-row: 1 / -1;
  place-self: center;
  justify-items: center;
  gap: var(--space-2);
  margin: 0;
}
.bar ~ .state {
  grid-row: 2;
}
.bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}
.views,
.nav {
  display: flex;
  flex: none;
  gap: 2px;
}
.view-btn,
.nav-btn {
  min-height: 24px;
  padding: 0 var(--space-2);
  border: 1px solid transparent;
  border-radius: var(--radius-small);
  background: none;
  color: var(--text-muted);
  font: inherit;
  font-size: var(--font-size-small);
  cursor: pointer;
}
.view-btn:hover,
.nav-btn:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text);
}
.view-btn[aria-pressed='true'] {
  border-color: var(--border);
  color: var(--text);
}
.nav-btn:disabled {
  opacity: 0.5;
  cursor: default;
}
.period {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-weight: 600;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Month */
.month {
  display: grid;
  grid-template-rows: auto 1fr;
  min-height: 0;
}
.weekdays,
.month-days {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
}
.weekdays {
  color: var(--text-muted);
  font-size: 11px;
  text-align: center;
}
.month-days {
  grid-auto-rows: minmax(0, 1fr);
  gap: 1px;
  min-height: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}
.cell {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-height: 0;
  padding: 1px 2px;
  overflow: hidden;
  border-radius: 4px;
  font-size: 11px;
}
.cell.other .num {
  opacity: 0.45;
}
.num {
  align-self: center;
  padding: 0 4px;
  border-radius: 999px;
  line-height: 1.4;
}
.today .num,
.week-day.today .week-head,
.agenda-head.today {
  color: var(--accent);
  font-weight: 700;
}
.cell.today {
  background: var(--surface-hover);
}
.dots {
  display: none;
  justify-content: center;
  gap: 2px;
}
.dots i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--ev);
}
.chip {
  overflow: hidden;
  padding: 0 3px;
  border-inline-start: 2px solid var(--ev);
  border-radius: 2px;
  background: color-mix(in srgb, var(--ev) 18%, transparent);
  color: var(--text);
  line-height: 1.35;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.more {
  color: var(--text-muted);
  font-size: 10px;
  text-align: center;
}
/* Too short for titles: a dot per event. */
@container (max-height: 320px) {
  .chip,
  .more {
    display: none;
  }
  .dots {
    display: flex;
  }
}

/* Week */
.week {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: var(--space-1);
  min-height: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}
.week-day {
  display: grid;
  grid-template-rows: auto 1fr;
  min-width: 0;
  min-height: 0;
}
.week-head {
  font-size: var(--font-size-small);
  text-align: center;
  white-space: nowrap;
}
.week .event {
  flex-direction: column;
  gap: 0;
}

/* Day list */
.agenda {
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
}
.agenda-day + .agenda-day {
  margin-top: var(--space-2);
}
.agenda-head {
  margin: 0 0 2px;
  font-size: var(--font-size-small);
  font-weight: 600;
}

/* Events in the week and day list */
.events {
  display: grid;
  align-content: start;
  gap: 2px;
  min-height: 0;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
  scrollbar-width: thin;
}
.event {
  display: flex;
  gap: var(--space-2);
  min-width: 0;
  padding: 1px var(--space-1);
  border-inline-start: 3px solid var(--ev);
  border-radius: 3px;
  background: color-mix(in srgb, var(--ev) 14%, transparent);
  color: var(--text);
  font-size: var(--font-size-small);
  text-decoration: none;
}
a.event:hover,
a.chip:hover {
  background: color-mix(in srgb, var(--ev) 28%, transparent);
}
.time {
  flex: none;
  color: var(--text-muted);
  font-size: 11px;
}
.title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.stale {
  margin: 0;
  font-size: 10px;
}
@container (max-width: 420px) {
  .today-btn {
    display: none;
  }
}
</style>
