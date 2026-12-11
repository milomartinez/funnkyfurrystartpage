/**
 * The Widget types the start page has (spec §2.2), in the order first run places them.
 * Plain data, no Vue: the store and core rules use it; registry.ts adds the components.
 * Every type listed here is placed on a new start page ("all available Widgets"),
 * except those marked `firstRun: false`.
 */
import type { SizeLimits } from '@/core/drag';
import type { Span, WidgetConfig } from '@/shared/types';
import { clockMinCols, clockRows, clockSettings } from './clock/clock';

export interface WidgetType {
  /** Saved as WidgetConfig.type. Its name is the message `widget_<type>`. */
  type: string;
  /** Size when first placed or added. */
  span: Span;
  /** Smallest and largest size it can be resized to. */
  min: Span;
  max: Span;
  /** False: only added by the user, never placed on a new start page. Default true. */
  firstRun?: boolean;
}

export const WIDGET_TYPES = [
  { type: 'clock', span: { cols: 2, rows: 1 }, min: { cols: 1, rows: 1 }, max: { cols: 4, rows: 4 } },
  // Only wider: a taller search box would just be empty space.
  { type: 'search', span: { cols: 4, rows: 1 }, min: { cols: 2, rows: 1 }, max: { cols: 8, rows: 1 } },
  { type: 'weather', span: { cols: 4, rows: 2 }, min: { cols: 2, rows: 2 }, max: { cols: 6, rows: 3 } },
  // Needs a Google sign-in first, so it isn't there on a new start page (ADR 0005).
  { type: 'calendar', span: { cols: 4, rows: 3 }, min: { cols: 3, rows: 2 }, max: { cols: 8, rows: 6 }, firstRun: false },
  // Added by the user only, like Calendar (ADR 0006).
  { type: 'topSites', span: { cols: 3, rows: 3 }, min: { cols: 2, rows: 2 }, max: { cols: 6, rows: 4 }, firstRun: false },
] as const satisfies readonly WidgetType[];

export type WidgetTypeId = (typeof WIDGET_TYPES)[number]['type'];

/** The Widgets placed on a new start page, in order. */
export const FIRST_RUN_WIDGETS: readonly WidgetType[] = (WIDGET_TYPES as readonly WidgetType[]).filter(
  (w) => w.firstRun !== false,
);

export function isWidgetType(type: string): type is WidgetTypeId {
  return WIDGET_TYPES.some((w) => w.type === type);
}

export function widgetType(type: string): WidgetType | undefined {
  return WIDGET_TYPES.find((w) => w.type === type);
}

/**
 * How small and large this Widget can be made. A Clock with other cities is never
 * narrower or shorter than they need. Unknown types (from a newer version) aren't drawn; any size will do.
 */
export function widgetLimits(widget: WidgetConfig): SizeLimits {
  const t = widgetType(widget.type);
  if (!t) return { min: { cols: 1, rows: 1 }, max: { cols: Infinity, rows: Infinity } };
  const min = { ...t.min };
  if (widget.type === 'clock') {
    const n = clockSettings(widget.settings).cities.length;
    min.cols = Math.max(min.cols, clockMinCols(n));
    min.rows = Math.max(min.rows, clockRows(n));
  }
  return { min, max: { ...t.max } };
}
