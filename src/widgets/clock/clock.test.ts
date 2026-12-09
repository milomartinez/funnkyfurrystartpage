import { describe, expect, it } from 'vitest';

import {
  citiesShown,
  clockRows,
  clockSettings,
  dayDifference,
  findTimeZones,
  msToNextTick,
  timeOptions,
  zoneCity,
  zoneRegion,
} from './clock';

describe('clock', () => {
  it('reads settings with defaults', () => {
    expect(clockSettings({})).toEqual({ hourCycle: 'auto', seconds: false, cities: [] });
    expect(clockSettings({ hourCycle: '24', seconds: true })).toEqual({ hourCycle: '24', seconds: true, cities: [] });
    expect(clockSettings({ hourCycle: 13, seconds: 'yes', cities: 'Tokyo' })).toEqual({ hourCycle: 'auto', seconds: false, cities: [] });
  });

  it('formats 12/24-hour time and seconds as set, or as the language does', () => {
    const at = Date.UTC(2026, 11, 9, 15, 4, 9);
    const fmt = (s: Parameters<typeof timeOptions>[0]) => new Intl.DateTimeFormat('en-GB', { ...timeOptions(s), timeZone: 'UTC' }).format(at);
    expect(fmt({ hourCycle: 'auto', seconds: false })).toBe('15:04');
    expect(fmt({ hourCycle: '12', seconds: false }).replace(/\s/g, ' ')).toBe('3:04 pm');
    expect(fmt({ hourCycle: '24', seconds: true })).toBe('15:04:09');
  });

  it('wakes just after the next second or minute', () => {
    expect(msToNextTick(60_000 * 5 + 59_000, false)).toBe(1_005);
    expect(msToNextTick(12_300, true)).toBe(705);
  });

  it('reads other cities: valid time zones only, named after their city unless renamed, at most 6', () => {
    const cities = clockSettings({
      cities: [
        { timeZone: 'Asia/Tokyo', label: '  ' },
        { timeZone: 'Europe/Madrid', label: ' Barcelona ' },
        { timeZone: 'Mars/Olympus_Mons', label: 'Nope' },
        'Asia/Tokyo',
        { timeZone: 'America/Argentina/Buenos_Aires' },
        ...Array(9).fill({ timeZone: 'UTC', label: 'u' }),
      ],
    }).cities;
    expect(cities.slice(0, 3)).toEqual([
      { timeZone: 'Asia/Tokyo', label: 'Tokyo' },
      { timeZone: 'Europe/Madrid', label: 'Barcelona' },
      { timeZone: 'America/Argentina/Buenos_Aires', label: 'Buenos Aires' },
    ]);
    expect(cities).toHaveLength(6);
  });

  it('needs a row per 3 cities, and shows those that fit', () => {
    expect([0, 1, 3, 4, 6, 9].map(clockRows)).toEqual([1, 2, 2, 3, 3, 3]);
    const four = ['A', 'B', 'C', 'D'].map((label) => ({ timeZone: 'UTC', label }));
    expect(citiesShown(four, 1)).toEqual([]);
    expect(citiesShown(four, 2).map((c) => c.label)).toEqual(['A', 'B', 'C']);
    expect(citiesShown(four, 3)).toHaveLength(4);
  });

  it('names time zones by city and region', () => {
    expect(zoneCity('America/Argentina/Buenos_Aires')).toBe('Buenos Aires');
    expect(zoneRegion('America/Argentina/Buenos_Aires')).toBe('America / Argentina');
    expect(zoneRegion('UTC')).toBe('');
  });

  it('finds time zones by city, zone or offset, offline', () => {
    const at = Date.UTC(2026, 11, 9, 12);
    const cities = (q: string) => findTimeZones(q, at).map((m) => m.city);
    expect(cities('tok')[0]).toBe('Tokyo');
    expect(cities('NEW YORK')).toEqual(['New York']);
    expect(cities('buenos')).toContain('Buenos Aires');
    expect(findTimeZones('tokyo', at)[0]).toMatchObject({ timeZone: 'Asia/Tokyo', region: 'Asia', offset: 'GMT+9' });
    expect(findTimeZones('UTC+9', at).map((m) => m.timeZone)).toContain('Asia/Tokyo');
    expect(findTimeZones('gmt +05:30', at).map((m) => m.timeZone).join()).toMatch(/Asia\/(Kolkata|Calcutta)/);
    expect(findTimeZones('australia', at).length).toBeGreaterThan(1);
    expect(cities('zzzz')).toEqual([]);
    expect(cities('  ')).toEqual([]);
    expect(findTimeZones('a', at, undefined, 3)).toHaveLength(3);
  });

  it('tells when a city is already tomorrow, or still yesterday', () => {
    const evening = Date.UTC(2026, 11, 9, 20); // 20:00 in London, 05:00 next day in Tokyo
    expect(dayDifference('Asia/Tokyo', evening, 'Europe/London')).toBe(1);
    expect(dayDifference('Europe/Madrid', evening, 'Europe/London')).toBe(0);
    const early = Date.UTC(2026, 11, 9, 5); // 05:00 in London, 19:00 the day before in Honolulu
    expect(dayDifference('Pacific/Honolulu', early, 'Europe/London')).toBe(-1);
  });
});
