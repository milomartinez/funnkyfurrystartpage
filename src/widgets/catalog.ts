/**
 * The Widget types the start page has (spec §2.2), in the order first run places them.
 * Plain data, no Vue: the store and core rules use it; registry.ts adds the components.
 * Every type listed here is placed on a new start page ("all available Widgets").
 */
import type { Span } from '@/shared/types';

export interface WidgetType {
  /** Saved as WidgetConfig.type. Its name is the message `widget_<type>`. */
  type: string;
  /** Size when first placed or added. */
  span: Span;
}

export const WIDGET_TYPES = [
  { type: 'clock', span: { cols: 2, rows: 1 } },
  { type: 'search', span: { cols: 4, rows: 1 } },
  { type: 'weather', span: { cols: 4, rows: 2 } },
] as const satisfies readonly WidgetType[];

export type WidgetTypeId = (typeof WIDGET_TYPES)[number]['type'];

export function isWidgetType(type: string): type is WidgetTypeId {
  return WIDGET_TYPES.some((w) => w.type === type);
}

export function widgetType(type: string): WidgetType | undefined {
  return WIDGET_TYPES.find((w) => w.type === type);
}
