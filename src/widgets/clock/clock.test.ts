import { describe, expect, it } from 'vitest';

import { clockSettings, msToNextTick, timeOptions } from './clock';

describe('clock', () => {
  it('reads settings with defaults', () => {
    expect(clockSettings({})).toEqual({ hourCycle: 'auto', seconds: false });
    expect(clockSettings({ hourCycle: '24', seconds: true })).toEqual({ hourCycle: '24', seconds: true });
    expect(clockSettings({ hourCycle: 13, seconds: 'yes' })).toEqual({ hourCycle: 'auto', seconds: false });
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
});
