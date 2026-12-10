/**
 * The Calendar Widget's rules (ADR 0005), without Vue or the network: its settings, the
 * days each view shows, and reading Google Calendar's JSON. All days are local days
 * of this computer; times from Google are instants (epoch ms).
 */

export type CalendarView = 'month' | 'week' | 'day';

export interface CalendarSettings {
  view: CalendarView;
  /** Calendars to show; unset means the ones selected in Google Calendar itself. */
  calendarIds?: string[];
}

export interface CalendarInfo {
  id: string;
  name: string;
  /** CSS colour from Google. */
  color: string;
  /** Selected in Google Calendar's own list. */
  selected: boolean;
  primary: boolean;
}

export interface CalendarEvent {
  id: string;
  calendarId: string;
  /** Empty if the event has no title. */
  title: string;
  /** Epoch ms. All-day events run from local midnight to local midnight (end exclusive). */
  start: number;
  end: number;
  allDay: boolean;
  /** The event in Google Calendar. */
  link?: string;
}

/** A local day's start (midnight) as epoch ms. */
export type Day = number;

/** How long fetched events are reused before asking Google again. */
export const CACHE_MS = 10 * 60 * 1000;
/** The day view lists days with events, starting today, this many days ahead. */
export const AGENDA_DAYS = 30;

const VIEWS: readonly CalendarView[] = ['month', 'week', 'day'];

export function calendarSettings(raw: Record<string, unknown>): CalendarSettings {
  const view = VIEWS.includes(raw.view as CalendarView) ? (raw.view as CalendarView) : 'month';
  const ids = raw.calendarIds;
  return Array.isArray(ids) && ids.every((x) => typeof x === 'string') ? { view, calendarIds: [...ids] } : { view };
}

/** Which calendars to show: the chosen ones, or else those selected in Google (the primary if none). */
export function shownCalendars(calendars: CalendarInfo[], chosen: string[] | undefined): CalendarInfo[] {
  if (chosen) return calendars.filter((c) => chosen.includes(c.id));
  const selected = calendars.filter((c) => c.selected);
  return selected.length ? selected : calendars.filter((c) => c.primary);
}

// Days

export function startOfDay(ms: number): Day {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Calendar days, not 24 h: right across daylight saving changes. */
export function addDays(day: Day, n: number): Day {
  const d = new Date(day);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
}

/** First day of the week for a locale, as `Date.getDay()` (0 = Sunday). Monday if unknown. */
export function firstDayOfWeek(locale: string): number {
  try {
    const loc = new Intl.Locale(locale) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    const info = loc.getWeekInfo?.() ?? loc.weekInfo;
    return info ? info.firstDay % 7 : 1;
  } catch {
    return 1;
  }
}

export function startOfWeek(day: Day, firstDay: number): Day {
  const back = (new Date(day).getDay() - firstDay + 7) % 7;
  return addDays(day, -back);
}

/** `count` days from `from`. */
export function days(from: Day, count: number): Day[] {
  return Array.from({ length: count }, (_, i) => addDays(from, i));
}

/**
 * The month containing `today` moved `offset` months: its first day, and the whole
 * weeks that cover it (4 to 6 rows of 7 days).
 */
export function monthWeeks(today: Day, offset: number, firstDay: number): { month: Day; weeks: Day[][] } {
  const t = new Date(today);
  const month = new Date(t.getFullYear(), t.getMonth() + offset, 1).getTime();
  const next = new Date(t.getFullYear(), t.getMonth() + offset + 1, 1).getTime();
  const weeks: Day[][] = [];
  for (let w = startOfWeek(month, firstDay); w < next; w = addDays(w, 7)) weeks.push(days(w, 7));
  return { month, weeks };
}

/** The week containing `today` moved `offset` weeks. */
export function weekDays(today: Day, offset: number, firstDay: number): Day[] {
  return days(addDays(startOfWeek(today, firstDay), offset * 7), 7);
}

/** Days `[start, end)` to fetch for a view. */
export function viewRange(view: CalendarView, today: Day, offset: number, firstDay: number): { start: Day; end: Day } {
  if (view === 'month') {
    const { weeks } = monthWeeks(today, offset, firstDay);
    const last = weeks.at(-1)!;
    return { start: weeks[0]![0]!, end: addDays(last[6]!, 1) };
  }
  if (view === 'week') {
    const w = weekDays(today, offset, firstDay);
    return { start: w[0]!, end: addDays(w[6]!, 1) };
  }
  const start = addDays(today, offset * AGENDA_DAYS);
  return { start, end: addDays(start, AGENDA_DAYS) };
}

/** Events on a day, all-day ones first, then by start time. */
export function eventsOn(events: CalendarEvent[], day: Day): CalendarEvent[] {
  const end = addDays(day, 1);
  return events
    .filter((e) => e.start < end && (e.end > day || (e.end === e.start && e.start >= day)))
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start || a.title.localeCompare(b.title));
}

/** The day view: only the days in `[start, end)` that have events. */
export function agenda(events: CalendarEvent[], start: Day, end: Day): { day: Day; events: CalendarEvent[] }[] {
  const out: { day: Day; events: CalendarEvent[] }[] = [];
  for (let d = start; d < end; d = addDays(d, 1)) {
    const on = eventsOn(events, d);
    if (on.length) out.push({ day: d, events: on });
  }
  return out;
}

// Google Calendar API

export const API = 'https://www.googleapis.com/calendar/v3';

export function calendarListUrl(): string {
  const p = new URLSearchParams({
    minAccessRole: 'reader',
    fields: 'items(id,summary,summaryOverride,backgroundColor,selected,primary)',
  });
  return `${API}/users/me/calendarList?${p}`;
}

export function eventsUrl(calendarId: string, start: Day, end: Day): string {
  const p = new URLSearchParams({
    timeMin: new Date(start).toISOString(),
    timeMax: new Date(end).toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '250',
    fields: 'items(id,status,summary,start,end,htmlLink)',
  });
  return `${API}/calendars/${encodeURIComponent(calendarId)}/events?${p}`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const items = (json: unknown): unknown[] => (isObject(json) && Array.isArray(json.items) ? json.items : []);

export function parseCalendarList(json: unknown): CalendarInfo[] {
  return items(json).flatMap((c) => {
    if (!isObject(c) || typeof c.id !== 'string') return [];
    const name = [c.summaryOverride, c.summary, c.id].find((x) => typeof x === 'string' && x) as string;
    return [
      {
        id: c.id,
        name,
        color: typeof c.backgroundColor === 'string' ? c.backgroundColor : '#4285f4',
        selected: c.selected === true,
        primary: c.primary === true,
      },
    ];
  });
}

/** `YYYY-MM-DD` as local midnight. */
function localDate(s: string): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : undefined;
}

function when(v: unknown): { ms: number; allDay: boolean } | undefined {
  if (!isObject(v)) return undefined;
  if (typeof v.dateTime === 'string') {
    const ms = Date.parse(v.dateTime);
    return Number.isNaN(ms) ? undefined : { ms, allDay: false };
  }
  if (typeof v.date === 'string') {
    const ms = localDate(v.date);
    return ms === undefined ? undefined : { ms, allDay: true };
  }
  return undefined;
}

export function parseEvents(json: unknown, calendarId: string): CalendarEvent[] {
  return items(json).flatMap((e) => {
    if (!isObject(e) || typeof e.id !== 'string' || e.status === 'cancelled') return [];
    const start = when(e.start);
    const end = when(e.end);
    if (!start || !end) return [];
    const event: CalendarEvent = {
      id: e.id,
      calendarId,
      title: typeof e.summary === 'string' ? e.summary : '',
      start: start.ms,
      end: Math.max(end.ms, start.ms),
      allDay: start.allDay,
    };
    if (typeof e.htmlLink === 'string' && e.htmlLink.startsWith('https://')) event.link = e.htmlLink;
    return [event];
  });
}
