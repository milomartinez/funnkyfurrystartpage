/**
 * The Widget types' components: what each shows on the grid and, if it has any, its
 * settings (shown in the Widget settings dialog in Edit mode). Order and sizes come
 * from catalog.ts; every type there must have an entry here.
 */
import type { Component } from 'vue';

import type { MessageKey } from '@/browser';
import Calendar from './calendar/Calendar.vue';
import CalendarSettings from './calendar/CalendarSettings.vue';
import { WIDGET_TYPES, type WidgetTypeId } from './catalog';
import Clock from './clock/Clock.vue';
import ClockSettings from './clock/ClockSettings.vue';
import Search from './search/Search.vue';
import TopSites from './topSites/TopSites.vue';
import Weather from './weather/Weather.vue';
import WeatherSettings from './weather/WeatherSettings.vue';

export interface WidgetView {
  view: Component;
  settings?: Component;
}

export const WIDGET_VIEWS: Record<WidgetTypeId, WidgetView> = {
  clock: { view: Clock, settings: ClockSettings },
  search: { view: Search },
  weather: { view: Weather, settings: WeatherSettings },
  calendar: { view: Calendar, settings: CalendarSettings },
  topSites: { view: TopSites },
};

export function widgetView(type: string): WidgetView | undefined {
  return (WIDGET_VIEWS as Record<string, WidgetView | undefined>)[type];
}

/** A Widget type's name, e.g. "Clock". */
export const widgetName = (type: string) => `widget_${type}` as MessageKey;

export { WIDGET_TYPES };
