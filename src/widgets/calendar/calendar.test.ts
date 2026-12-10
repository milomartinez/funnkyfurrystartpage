import { describe, expect, it } from 'vitest';

import {
  addDays,
  agenda,
  calendarSettings,
  eventsOn,
  eventsUrl,
  firstDayOfWeek,
  monthWeeks,
  parseCalendarList,
  parseEvents,
  shownCalendars,
  startOfDay,
  viewRange,
  weekDays,
  type CalendarEvent,
  type CalendarInfo,
} from './calendar';

const day = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const ymd = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};
const MONDAY = 1;
const SUNDAY = 0;

const cal = (id: string, extra: Partial<CalendarInfo> = {}): CalendarInfo => ({
  id,
  name: id,
  color: '#000',
  selected: false,
  primary: false,
  ...extra,
});
const ev = (id: string, start: number, end: number, allDay = false): CalendarEvent => ({
  id,
  calendarId: 'c',
  title: id,
  start,
  end,
  allDay,
});

describe('calendar settings', () => {
  it('reads the view and chosen calendars, with defaults for anything missing or broken', () => {
    expect(calendarSettings({})).toEqual({ view: 'month' });
    expect(calendarSettings({ view: 'day', calendarIds: ['a', 'b'] })).toEqual({ view: 'day', calendarIds: ['a', 'b'] });
    expect(calendarSettings({ view: 'year', calendarIds: ['a', 2] })).toEqual({ view: 'month' });
  });

  it('shows the chosen calendars, else those selected in Google, else the primary', () => {
    const all = [cal('me', { primary: true }), cal('work', { selected: true }), cal('x')];
    expect(shownCalendars(all, ['x']).map((c) => c.id)).toEqual(['x']);
    expect(shownCalendars(all, []).map((c) => c.id)).toEqual([]);
    expect(shownCalendars(all, undefined).map((c) => c.id)).toEqual(['work']);
    expect(shownCalendars([cal('me', { primary: true }), cal('x')], undefined).map((c) => c.id)).toEqual(['me']);
  });
});

describe('calendar days', () => {
  it('weeks start on the locale’s first day', () => {
    expect(firstDayOfWeek('de-DE')).toBe(MONDAY);
    expect(firstDayOfWeek('en-US')).toBe(SUNDAY);
    expect(firstDayOfWeek('not a locale!')).toBe(MONDAY);
  });

  it('adds calendar days, not 24 hours', () => {
    expect(ymd(addDays(day(2026, 3, 28), 2))).toBe('2026-3-30');
    expect(addDays(day(2026, 3, 28), 2)).toBe(day(2026, 3, 30));
    expect(startOfDay(day(2026, 12, 10, 15, 30))).toBe(day(2026, 12, 10));
  });

  it('a month is the whole weeks covering it, moved by an offset', () => {
    // December 2026 starts on a Tuesday and ends on a Thursday.
    const { month, weeks } = monthWeeks(day(2026, 12, 10), 0, MONDAY);
    expect(ymd(month)).toBe('2026-12-1');
    expect(weeks).toHaveLength(5);
    expect(ymd(weeks[0]![0]!)).toBe('2026-11-30');
    expect(ymd(weeks[4]![6]!)).toBe('2027-1-3');
    expect(weeks.every((w) => w.length === 7)).toBe(true);

    const next = monthWeeks(day(2026, 12, 10), 1, SUNDAY);
    expect(ymd(next.month)).toBe('2027-1-1');
    expect(ymd(next.weeks[0]![0]!)).toBe('2026-12-27');
  });

  it('a week, moved by an offset', () => {
    expect(weekDays(day(2026, 12, 10), 0, MONDAY).map(ymd)).toEqual([
      '2026-12-7', '2026-12-8', '2026-12-9', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13',
    ]);
    expect(ymd(weekDays(day(2026, 12, 10), -1, SUNDAY)[0]!)).toBe('2026-11-29');
  });

  it('each view fetches the days it shows', () => {
    const today = day(2026, 12, 10);
    expect(viewRange('month', today, 0, MONDAY)).toEqual({ start: day(2026, 11, 30), end: day(2027, 1, 4) });
    expect(viewRange('week', today, 0, MONDAY)).toEqual({ start: day(2026, 12, 7), end: day(2026, 12, 14) });
    expect(viewRange('day', today, 0, MONDAY)).toEqual({ start: today, end: day(2027, 1, 9) });
    expect(viewRange('day', today, 1, MONDAY).start).toBe(day(2027, 1, 9));
  });
});

describe('events by day', () => {
  const events = [
    ev('late', day(2026, 12, 10, 18), day(2026, 12, 10, 19)),
    ev('early', day(2026, 12, 10, 9), day(2026, 12, 10, 10)),
    ev('trip', day(2026, 12, 10), day(2026, 12, 13), true), // all day, 10th to 12th
    ev('overnight', day(2026, 12, 11, 22), day(2026, 12, 12, 2)),
    ev('reminder', day(2026, 12, 20, 8), day(2026, 12, 20, 8)), // no length
  ];

  it('a day’s events: all-day first, then by time; ones that span days on each of them', () => {
    expect(eventsOn(events, day(2026, 12, 10)).map((e) => e.id)).toEqual(['trip', 'early', 'late']);
    expect(eventsOn(events, day(2026, 12, 12)).map((e) => e.id)).toEqual(['trip', 'overnight']);
    expect(eventsOn(events, day(2026, 12, 13)).map((e) => e.id)).toEqual([]); // all-day end is exclusive
    expect(eventsOn(events, day(2026, 12, 20)).map((e) => e.id)).toEqual(['reminder']);
  });

  it('the day list only has days with events', () => {
    const list = agenda(events, day(2026, 12, 9), day(2026, 12, 31));
    expect(list.map((g) => ymd(g.day))).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-20']);
    expect(agenda(events, day(2027, 1, 1), day(2027, 1, 31))).toEqual([]);
  });
});

describe('Google Calendar JSON', () => {
  it('reads calendars, preferring the user’s own name for one', () => {
    const list = parseCalendarList({
      items: [
        { id: 'me@example.com', summary: 'me@example.com', backgroundColor: '#4285f4', selected: true, primary: true },
        { id: 'team', summary: 'Team', summaryOverride: 'My team', backgroundColor: '#0b8043' },
        { summary: 'no id' },
      ],
    });
    expect(list).toEqual([
      { id: 'me@example.com', name: 'me@example.com', color: '#4285f4', selected: true, primary: true },
      { id: 'team', name: 'My team', color: '#0b8043', selected: false, primary: false },
    ]);
    expect(parseCalendarList('nonsense')).toEqual([]);
  });

  it('reads events: timed, all-day (local days), untitled; skips cancelled and broken ones', () => {
    const json = {
      items: [
        {
          id: 'a',
          summary: 'Stand-up',
          start: { dateTime: '2026-12-10T10:30:00+01:00' },
          end: { dateTime: '2026-12-10T10:45:00+01:00' },
          htmlLink: 'https://calendar.google.com/calendar/event?eid=a',
        },
        { id: 'b', start: { date: '2026-12-24' }, end: { date: '2026-12-26' }, htmlLink: 'javascript:alert(1)' },
        { id: 'c', status: 'cancelled', start: { date: '2026-12-24' }, end: { date: '2026-12-25' } },
        { id: 'd', summary: 'Broken', start: {}, end: { date: '2026-12-25' } },
      ],
    };
    expect(parseEvents(json, 'cal')).toEqual([
      {
        id: 'a',
        calendarId: 'cal',
        title: 'Stand-up',
        start: Date.parse('2026-12-10T09:30:00Z'),
        end: Date.parse('2026-12-10T09:45:00Z'),
        allDay: false,
        link: 'https://calendar.google.com/calendar/event?eid=a',
      },
      { id: 'b', calendarId: 'cal', title: '', start: day(2026, 12, 24), end: day(2026, 12, 26), allDay: true },
    ]);
  });

  it('asks for single events, in order, for exactly the days shown', () => {
    const url = new URL(eventsUrl('work@group.calendar.google.com', day(2026, 12, 7), day(2026, 12, 14)));
    expect(url.pathname).toBe('/calendar/v3/calendars/work%40group.calendar.google.com/events');
    expect(url.searchParams.get('singleEvents')).toBe('true');
    expect(url.searchParams.get('orderBy')).toBe('startTime');
    expect(url.searchParams.get('timeMin')).toBe(new Date(day(2026, 12, 7)).toISOString());
    expect(url.searchParams.get('timeMax')).toBe(new Date(day(2026, 12, 14)).toISOString());
  });
});
