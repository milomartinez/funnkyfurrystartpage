/**
 * Widgets on the whole start page against the preview adapter: first run places every
 * Widget; Weather goes from "Set your city" to a forecast (Open-Meteo faked); Widgets
 * can be configured, removed and added in Edit mode. Its own file, for a fresh page.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { FIXTURE_NOW, forecastJson, geocodingJson } from '@/widgets/weather/forecast.fixture';

vi.mock('@/browser', () => import('@/browser/preview'));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

async function settle() {
  await flushPromises();
  await new Promise((r) => setTimeout(r, 200));
  await flushPromises();
}

let wrapper: VueWrapper | undefined;
async function freshPage() {
  localStorage.clear();
  const { adapter } = await import('@/browser/preview');
  await adapter.storage.save(undefined);
  const { useUi } = await import('./composables/useUi');
  useUi().editMode.value = false;
  const { default: App } = await import('./App.vue');
  wrapper = mount(App, { attachTo: document.body });
  await settle();
  return wrapper;
}

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const altE = () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e', altKey: true }));
const closeDialog = (w: VueWrapper) => (w.get('dialog[open] button[aria-label="Close"]').element as HTMLButtonElement).click();

describe('Widgets', () => {
  it('first run places every Widget, with the welcome card below them', async () => {
    const w = await freshPage();
    const widgets = w.findAll('[data-item-key^="widget:"]');
    expect(widgets.map((x) => x.attributes('aria-label'))).toEqual(['Clock', 'Search', 'Weather']);
    expect(widgets.map((x) => x.get('.title').text())).toEqual(['Clock', 'Search', 'Weather']); // each shows its name
    expect(w.find('time').exists()).toBe(true);
    expect(w.get('input[type="search"][data-search-widget]').attributes('placeholder')).toBe('Search with DuckDuckGo');
    expect(w.text()).toContain('Set your city');
    expect(w.text()).toContain('Pick some Bookmarks to get started.');
    const saved = JSON.parse(localStorage.getItem('preview:startPage') ?? '{}').settings;
    expect(saved.firstRunDone).toBe(true);
    expect(saved.widgets.map((x: { type: string }) => x.type)).toEqual(['clock', 'search', 'weather']);
  });

  it('Weather: set a city, then see its forecast', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FIXTURE_NOW);
    const urls: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      urls.push(url);
      const json = url.includes('geocoding') ? geocodingJson() : forecastJson();
      return Promise.resolve(new Response(JSON.stringify(json), { status: 200 }));
    });
    const w = await freshPage();

    await w.findAll('button').find((b) => b.text().includes('Set your city'))!.trigger('click');
    await settle();
    const dialog = w.get('dialog[open]');
    expect(dialog.text()).toContain('Weather settings');
    await dialog.get('input[type="search"]').setValue('Berlin');
    await dialog.get('form').trigger('submit');
    await settle();
    const berlin = w.findAll('dialog[open] button').find((b) => b.text() === 'Berlin, Land Berlin, Germany');
    expect(berlin).toBeDefined();
    await berlin!.trigger('click');
    await settle();
    expect(w.get('dialog[open]').text()).toContain('Showing the weather for Berlin, Land Berlin, Germany.');
    closeDialog(w);
    altE(); // leave Edit mode
    await settle();

    const weather = w.get('[data-item-key^="widget:"][aria-label="Weather"]');
    expect(weather.text()).toContain('Berlin · Partly cloudy');
    expect(weather.text()).toMatch(/21\s?°F/); // en-US: °F unless chosen
    expect(weather.text()).toContain('Tomorrow');
    expect(weather.findAll('.hour')).toHaveLength(10); // 14:00 to 23:00
    expect(weather.get('.hour').text()).toContain('Now');
    expect(weather.get('[role="img"][aria-label^="Sunrise"]').attributes('aria-label')).toBe('Sunrise 8:10 AM, sunset 4:00 PM');
    expect(weather.get('a[href="https://open-meteo.com/"]').text()).toBe('Weather data by Open-Meteo.com');
    expect(urls.some((u) => u.includes('temperature_unit=fahrenheit') && u.includes('latitude=52.5244'))).toBe(true);
  });

  it('in Edit mode, a Widget opens its settings, can be removed, and added back', async () => {
    const w = await freshPage();
    altE();
    await settle();
    const clock = w.get('[data-item-key^="widget:"][aria-label="Clock, widget"]');
    expect(clock.attributes('tabindex')).toBe('0');
    expect(clock.get('.view').attributes('inert')).toBeDefined();
    await clock.trigger('click');
    await settle();
    const dialog = w.get('dialog[open]');
    expect(dialog.text()).toContain('Clock settings');
    await dialog.get('input[type="checkbox"]').setValue(true); // show seconds
    await settle();
    const savedClock = () =>
      JSON.parse(localStorage.getItem('preview:startPage') ?? '{}').settings.widgets.find((x: { type: string }) => x.type === 'clock');
    expect(savedClock().settings).toEqual({ seconds: true });

    await w.findAll('dialog[open] button').find((b) => b.text() === 'Remove Widget')!.trigger('click');
    await settle();
    expect(savedClock()).toBeUndefined();
    expect(w.find('[aria-label="Clock, widget"]').exists()).toBe(false);
    expect(w.get('.page-status').text()).toBe('Clock removed.');

    await w.findAll('button').find((b) => b.text() === 'Add Widget')!.trigger('click');
    await settle();
    await w.findAll('dialog[open] button').find((b) => b.text().startsWith('Clock'))!.trigger('click');
    await settle();
    expect(savedClock().span).toEqual({ cols: 2, rows: 1 });
    expect(w.find('[aria-label="Clock, widget"]').exists()).toBe(true);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Clock, widget');
  });

  it('Calendar: added by hand, signs in to Google, shows events by month and as a day list, signs out', async () => {
    const w = await freshPage();
    expect(w.find('[aria-label="Calendar"]').exists()).toBe(false); // not on a new start page
    altE();
    await settle();
    await w.findAll('button').find((b) => b.text() === 'Add Widget')!.trigger('click');
    await settle();
    await w.findAll('dialog[open] button').find((b) => b.text().startsWith('Calendar'))!.trigger('click');
    await settle();
    altE(); // leave Edit mode, so the Widget can be used
    await settle();
    const calendar = () => w.get('[data-item-key^="widget:"][aria-label^="Calendar"]');
    await calendar().findAll('button').find((b) => b.text().includes('Sign in with Google'))!.trigger('click');
    await settle();

    // Month: Google's selected calendars only (not Holidays).
    expect(calendar().get('button[aria-pressed="true"]').text()).toBe('Month');
    const chips = calendar().findAll('.chip').map((c) => c.text());
    expect(chips).toContain('Stand-up');
    expect(chips).toContain('Dentist');
    expect(chips).not.toContain('Public holiday');
    expect(calendar().get('a.chip').attributes('href')).toMatch(/^https:\/\/calendar\.google\.com\//);

    // Day list: only days with events, today first; the view is saved.
    await calendar().findAll('button').find((b) => b.text() === 'Day')!.trigger('click');
    await settle();
    const savedCalendar = () =>
      JSON.parse(localStorage.getItem('preview:startPage') ?? '{}').settings.widgets.find((x: { type: string }) => x.type === 'calendar');
    expect(savedCalendar().settings).toEqual({ view: 'day' });
    const heads = calendar().findAll('.agenda-head').map((h) => h.text());
    expect(heads.slice(0, 2)).toEqual(['Today', 'Tomorrow']);
    expect(heads).toHaveLength(8); // today to 3 days ahead, a 3-day trip, and a day 10 days ahead

    // Sign out in its settings: back to "Sign in with Google".
    altE();
    await settle();
    await calendar().trigger('click');
    await settle();
    expect(w.get('dialog[open]').text()).toContain('Signed in as me@example.com.');
    await w.findAll('dialog[open] button').find((b) => b.text() === 'Sign out')!.trigger('click');
    await settle();
    closeDialog(w);
    altE();
    await settle();
    expect(calendar().text()).toContain('Sign in with Google');
  });

  it('Clock: add other cities; it grows to show them once there is room', async () => {
    const w = await freshPage();
    altE();
    await settle();
    await w.get('[aria-label="Clock, widget"]').trigger('click');
    await settle();
    const savedClock = () =>
      JSON.parse(localStorage.getItem('preview:startPage') ?? '{}').settings.widgets.find((x: { type: string }) => x.type === 'clock');

    await w.get('dialog[open] input[type="search"]').setValue('tokyo');
    await w.findAll('dialog[open] button').find((b) => b.text().startsWith('Tokyo'))!.trigger('click');
    await settle();
    expect(savedClock().settings.cities).toEqual([{ timeZone: 'Asia/Tokyo', label: 'Tokyo' }]);
    expect(w.get('.page-status').text()).toBe('Tokyo added.');

    // The test page is one column wide: the Search Widget is right below the Clock, no room yet.
    expect(savedClock().span).toEqual({ cols: 2, rows: 1 });
    expect(w.get('dialog[open]').text()).toContain('Make room next to and below the Clock to show all cities.');

    // Rename it.
    const name = w.get('dialog[open] input[aria-label="Name shown for Asia/Tokyo"]');
    await name.setValue('Office');
    await name.trigger('change');
    await settle();
    expect(savedClock().settings.cities[0].label).toBe('Office');
    closeDialog(w);
    await settle();

    // Search out of the way: the Clock grows by itself and shows the city.
    await w.get('[aria-label="Search, widget"]').trigger('click');
    await settle();
    await w.findAll('dialog[open] button').find((b) => b.text() === 'Remove Widget')!.trigger('click');
    await settle();
    expect(savedClock().span).toEqual({ cols: 2, rows: 2 });
    const clock = w.get('[aria-label="Clock, widget"]');
    expect(clock.get('.city-name').text()).toBe('Office');
    expect(clock.get('.city-time').text()).toMatch(/\d/);

    // Removing the city shrinks it back.
    await clock.trigger('click');
    await settle();
    await w.get('dialog[open] button[aria-label="Remove Office"]').trigger('click');
    await settle();
    expect(savedClock().settings.cities).toEqual([]);
    expect(savedClock().span).toEqual({ cols: 2, rows: 1 });
  });

  it('Shift+arrow keys resize a Widget in Edit mode (here only taller: the test page is one column wide)', async () => {
    const w = await freshPage();
    altE();
    await settle();
    const weather = () => w.get('[aria-label="Weather, widget"]');
    expect(weather().attributes('aria-description')).toBe('Enter to move, Shift+arrow keys to resize, Delete to remove, F2 for settings');
    expect(weather().find('[data-resize-handle]').exists()).toBe(true);
    const savedWeather = () =>
      JSON.parse(localStorage.getItem('preview:startPage') ?? '{}').settings.widgets.find((x: { type: string }) => x.type === 'weather');

    await weather().trigger('keydown', { key: 'ArrowDown', shiftKey: true });
    await settle();
    expect(savedWeather().span).toEqual({ cols: 4, rows: 3 });
    expect(document.body.textContent).toContain('Weather: 4 by 3.');

    await weather().trigger('keydown', { key: 'ArrowDown', shiftKey: true }); // 3 rows at most
    await settle();
    expect(savedWeather().span).toEqual({ cols: 4, rows: 3 });
    expect(document.body.textContent).toContain("Weather can't be resized that way.");
  });

  it('removes a Widget with its × or the Delete key, and Undo brings it back as it was', async () => {
    const w = await freshPage();
    altE();
    await settle();
    const saved = () => JSON.parse(localStorage.getItem('preview:startPage') ?? '{}').settings.widgets as { type: string; cell: unknown; settings: unknown }[];
    const types = () => saved().map((x) => x.type).sort(); // order in the list doesn't matter: cells place them

    // Give the Clock a setting, to see Undo keep it.
    const clockId = w.get('[aria-label="Clock, widget"]').attributes('data-item-key')!.slice('widget:'.length);
    const { useLayout } = await import('./composables/useLayout');
    await useLayout().setWidgetSettings(clockId, { seconds: true });
    const clockBefore = saved().find((x) => x.type === 'clock');

    await w.get('button[aria-label="Remove Clock"]').trigger('click');
    await settle();
    expect(types()).toEqual(['search', 'weather']);
    expect(w.find('[aria-label="Clock, widget"]').exists()).toBe(false);
    expect(w.get('.undo-bar').text()).toContain('Clock removed.');
    expect(w.get('.page-status').text()).toBe('Clock removed.');

    await w.get('.undo-bar button[data-undo-button]').trigger('click');
    await settle();
    expect(saved().find((x) => x.type === 'clock')).toEqual(clockBefore);
    expect(w.find('.undo-bar').exists()).toBe(false);
    expect(w.get('.page-status').text()).toBe('Clock restored.');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Clock, widget');

    // Keyboard: Delete on the focused Widget; focus moves to Undo.
    const search = w.get('[aria-label="Search, widget"]');
    (search.element as HTMLElement).focus();
    await search.trigger('keydown', { key: 'Delete' });
    await settle();
    expect(types()).toEqual(['clock', 'weather']);
    expect(document.activeElement?.hasAttribute('data-undo-button')).toBe(true);

    // The settings dialog's Remove Widget offers Undo too.
    await w.get('[aria-label="Weather, widget"]').trigger('click');
    await settle();
    await w.findAll('dialog[open] button').find((b) => b.text() === 'Remove Widget')!.trigger('click');
    await settle();
    expect(types()).toEqual(['clock']);
    expect(w.get('.undo-bar').text()).toContain('Weather removed.');
  });

  it('the Undo bar goes away by itself after a few seconds', async () => {
    const w = await freshPage();
    altE();
    await settle();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await w.get('button[aria-label="Remove Clock"]').trigger('click');
    await flushPromises();
    expect(w.find('.undo-bar').exists()).toBe(true);
    vi.advanceTimersByTime(8000);
    await flushPromises();
    expect(w.find('.undo-bar').exists()).toBe(false);
  });
});
