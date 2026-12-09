/**
 * Clock Widget rules (spec §2.2): no permissions, no network. Settings: 12/24-hour
 * (or the locale's own), show seconds.
 */
export type HourCycle = 'auto' | '12' | '24';

export interface ClockSettings {
  hourCycle: HourCycle;
  seconds: boolean;
}

/** A Clock's settings from whatever was saved, with defaults for anything missing. */
export function clockSettings(raw: Record<string, unknown>): ClockSettings {
  const hc = raw.hourCycle;
  return {
    hourCycle: hc === '12' || hc === '24' ? hc : 'auto',
    seconds: raw.seconds === true,
  };
}

/** Intl options for the time, following the settings. */
export function timeOptions(s: ClockSettings): Intl.DateTimeFormatOptions {
  const o: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
  if (s.seconds) o.second = '2-digit';
  if (s.hourCycle !== 'auto') o.hour12 = s.hourCycle === '12';
  return o;
}

export const DATE_OPTIONS: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' };

/** Milliseconds until the shown time next changes (the next second or minute). */
export function msToNextTick(now: number, seconds: boolean): number {
  const unit = seconds ? 1000 : 60_000;
  return unit - (now % unit) + 5; // a little after the boundary, never just before
}
