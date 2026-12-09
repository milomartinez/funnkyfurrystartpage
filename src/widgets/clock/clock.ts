/**
 * Clock Widget rules (spec §2.2): no permissions, no network. Settings: 12/24-hour
 * (or the locale's own), show seconds, other cities.
 *
 * Other cities are time zones picked from the list built into the browser
 * (`Intl.supportedValuesOf('timeZone')`), found by their main city's name or by offset,
 * and can be renamed (Barcelona is "Europe/Madrid").
 */
export type HourCycle = 'auto' | '12' | '24';

export interface ClockCity {
  /** IANA time zone, e.g. "Asia/Tokyo". */
  timeZone: string;
  /** What's shown, e.g. "Tokyo" or "Mum". */
  label: string;
}

export interface ClockSettings {
  hourCycle: HourCycle;
  seconds: boolean;
  cities: ClockCity[];
}

export const MAX_CITIES = 6;
/** Other cities shown side by side in each extra row of the Clock. */
export const CITIES_PER_ROW = 3;
export const MAX_LABEL_LENGTH = 40;

/** Columns the Clock needs: 1 alone, 2 with other cities (3 side by side need the width). */
export function clockMinCols(cityCount: number): number {
  return cityCount > 0 ? 2 : 1;
}

/** Rows the Clock needs: one for the local time, plus one per CITIES_PER_ROW cities. */
export function clockRows(cityCount: number): number {
  return 1 + Math.ceil(Math.min(cityCount, MAX_CITIES) / CITIES_PER_ROW);
}

/** The cities that fit in a Clock `rows` tall. */
export function citiesShown(cities: readonly ClockCity[], rows: number): ClockCity[] {
  return cities.slice(0, Math.max(0, rows - 1) * CITIES_PER_ROW);
}

export function isTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function cities(raw: unknown): ClockCity[] {
  if (!Array.isArray(raw)) return [];
  const list: ClockCity[] = [];
  for (const c of raw) {
    if (typeof c !== 'object' || c === null) continue;
    const { timeZone, label } = c as Record<string, unknown>;
    if (!isTimeZone(timeZone)) continue;
    const name = typeof label === 'string' ? label.trim().slice(0, MAX_LABEL_LENGTH) : '';
    list.push({ timeZone, label: name || zoneCity(timeZone) });
    if (list.length === MAX_CITIES) break;
  }
  return list;
}

/** A Clock's settings from whatever was saved, with defaults for anything missing. */
export function clockSettings(raw: Record<string, unknown>): ClockSettings {
  const hc = raw.hourCycle;
  return {
    hourCycle: hc === '12' || hc === '24' ? hc : 'auto',
    seconds: raw.seconds === true,
    cities: cities(raw.cities),
  };
}

/** "America/Argentina/Buenos_Aires" → "Buenos Aires" */
export function zoneCity(timeZone: string): string {
  return (timeZone.split('/').pop() ?? timeZone).replace(/_/g, ' ');
}

/** "America/Argentina/Buenos_Aires" → "America / Argentina" */
export function zoneRegion(timeZone: string): string {
  return timeZone.split('/').slice(0, -1).join(' / ').replace(/_/g, ' ');
}

/** The zone's UTC offset at `at`, e.g. "GMT+9", "GMT-3:30", "GMT". */
export function zoneOffset(timeZone: string, at: number): string {
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' })
    .formatToParts(at)
    .find((p) => p.type === 'timeZoneName');
  return part?.value ?? 'GMT';
}

export interface ZoneMatch {
  timeZone: string;
  city: string;
  region: string;
  offset: string;
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function allZones(): string[] {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return [];
  }
}

/**
 * Time zones for what was typed: by city ("tok", "new york"), by zone ("asia"), or by
 * offset ("UTC+9", "gmt-3"). Cities starting with the text come first. At most `limit`.
 */
export function findTimeZones(query: string, at: number, zones: readonly string[] = allZones(), limit = 8): ZoneMatch[] {
  const q = fold(query);
  if (!q) return [];
  const offsetQuery = /^(utc|gmt)\s*([+-]\s*\d{1,2}(:\d{2})?)?$/.exec(q.replace('−', '-'));
  const wanted = offsetQuery ? `gmt${(offsetQuery[2] ?? '').replace(/\s/g, '').replace(/^([+-])0(\d)/, '$1$2')}` : undefined;
  const hits: { m: ZoneMatch; rank: number }[] = [];
  for (const timeZone of zones) {
    if (timeZone.startsWith('Etc/')) continue;
    const m = { timeZone, city: zoneCity(timeZone), region: zoneRegion(timeZone), offset: zoneOffset(timeZone, at) };
    let rank: number;
    if (wanted !== undefined) {
      if (m.offset.toLowerCase().replace(/:00$/, '') !== wanted) continue;
      rank = 0;
    } else {
      const city = fold(m.city);
      if (city.startsWith(q)) rank = 0;
      else if (city.includes(q)) rank = 1;
      else if (fold(timeZone).includes(q)) rank = 2;
      else continue;
    }
    hits.push({ m, rank });
  }
  hits.sort((a, b) => a.rank - b.rank || a.m.city.localeCompare(b.m.city));
  return hits.slice(0, limit).map((h) => h.m);
}

const dayNumber = (timeZone: string | undefined, at: number) => {
  const p = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(at);
  const n = (type: string) => Number(p.find((x) => x.type === type)?.value);
  return Date.UTC(n('year'), n('month') - 1, n('day')) / 86_400_000;
};

/** Days the city's date is ahead of (+) or behind (−) the local date at `at`. */
export function dayDifference(timeZone: string, at: number, localTimeZone?: string): number {
  return dayNumber(timeZone, at) - dayNumber(localTimeZone, at);
}

/** Intl options for the time, following the settings. */
export function timeOptions(s: Pick<ClockSettings, 'hourCycle' | 'seconds'>): Intl.DateTimeFormatOptions {
  const o: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
  if (s.seconds) o.second = '2-digit';
  if (s.hourCycle !== 'auto') o.hour12 = s.hourCycle === '12';
  return o;
}

export const DATE_OPTIONS: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' };
/** The date on a narrow (one cell wide) Clock. */
export const SHORT_DATE_OPTIONS: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' };

/** Milliseconds until the shown time next changes (the next second or minute). */
export function msToNextTick(now: number, seconds: boolean): number {
  const unit = seconds ? 1000 : 60_000;
  return unit - (now % unit) + 5; // a little after the boundary, never just before
}
