import { describe, expect, it } from 'vitest';

import { resizeGridItem } from '@/core/drag';
import { addWidget, emptyLayout } from '@/core/layout';
import { FIRST_RUN_WIDGETS, WIDGET_TYPES, widgetLimits } from './catalog';

const widget = (type: string, settings: Record<string, unknown> = {}) => ({
  id: 'w',
  type,
  cell: { row: 0, col: 0 },
  span: { cols: 2, rows: 1 },
  settings,
  enabled: true,
});

describe('Widget catalog', () => {
  it('every type starts within its own limits', () => {
    for (const t of WIDGET_TYPES) {
      expect(t.span.cols).toBeGreaterThanOrEqual(t.min.cols);
      expect(t.span.rows).toBeGreaterThanOrEqual(t.min.rows);
      expect(t.span.cols).toBeLessThanOrEqual(t.max.cols);
      expect(t.span.rows).toBeLessThanOrEqual(t.max.rows);
    }
  });

  it('a new start page gets every type but Calendar and Most visited, which the user adds', () => {
    expect(FIRST_RUN_WIDGETS.map((w) => w.type)).toEqual(['clock', 'search', 'weather']);
    expect(WIDGET_TYPES.map((w) => w.type)).toEqual(expect.arrayContaining(['calendar', 'topSites']));
  });

  it('has limits by type; a Clock with cities is never narrower or shorter than they need', () => {
    expect(widgetLimits(widget('search'))).toEqual({ min: { cols: 2, rows: 1 }, max: { cols: 8, rows: 1 } });
    expect(widgetLimits(widget('clock')).min).toEqual({ cols: 1, rows: 1 });
    const cities = Array(4).fill({ timeZone: 'Asia/Tokyo', label: 'Tokyo' });
    expect(widgetLimits(widget('clock', { cities })).min).toEqual({ cols: 2, rows: 3 });
    expect(widgetLimits(widget('from-the-future')).min).toEqual({ cols: 1, rows: 1 });
  });

  it('a Clock resizes down to one cell, but not with other cities', () => {
    const clock = (settings: Record<string, unknown>) =>
      addWidget(emptyLayout(), { id: 'c', type: 'clock', cell: { row: 0, col: 0 }, span: { cols: 2, rows: 2 }, settings });
    const shrink = (settings: Record<string, unknown>) => {
      const r = resizeGridItem(clock(settings), 'widget:c', { cols: 1, rows: 1 }, { columns: 4, now: 0, widgetLimits });
      return r.ok ? r.layout.widgets[0]?.span : undefined;
    };
    expect(shrink({})).toEqual({ cols: 1, rows: 1 });
    expect(shrink({ cities: [{ timeZone: 'Asia/Tokyo', label: 'Tokyo' }] })).toEqual({ cols: 2, rows: 2 });
  });
});
