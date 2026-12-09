/**
 * First run (spec §2.1), on the whole start page against the preview adapter (sample
 * bookmarks: the Toolbar holds GitHub, Gmail, Calendar, YouTube, a separator and a
 * "Work" folder). Its own file, so it starts from a fresh page state.
 */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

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

/** A start page with nothing saved, outside Edit mode. */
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
});

const savedShortcuts = () =>
  (JSON.parse(localStorage.getItem('preview:startPage') ?? '{}').settings?.shortcuts ?? []) as { bookmarkId: string; cell?: { row: number; col: number } }[];

describe('first run', () => {
  it('offers the Bookmarks Toolbar, and puts its Bookmarks on the start page in order', async () => {
    const w = await freshPage();
    expect(w.text()).toContain('Pick some Bookmarks to get started.');
    const button = w.findAll('button').find((b) => b.text().startsWith('Start with my Bookmarks Toolbar'));
    expect(button?.text()).toBe('Start with my Bookmarks Toolbar (4 Bookmarks)');

    await button!.trigger('click');
    await settle();
    for (const label of ['GitHub, github.com', 'Gmail, mail.google.com', 'Calendar, calendar.google.com', 'YouTube, youtube.com']) {
      expect(w.find(`a[aria-label="${label}"]`).exists()).toBe(true);
    }
    expect(w.find('a[aria-label^="Jira"]').exists()).toBe(false); // in a Toolbar folder
    const rows = savedShortcuts().map((s) => s.cell?.row);
    expect(rows).toEqual([...rows].sort((a, b) => (a ?? 0) - (b ?? 0))); // reading order
    expect(savedShortcuts()).toHaveLength(4);

    expect(w.text()).not.toContain('Pick some Bookmarks to get started.');
    expect(w.get('.page-status').text()).toBe('Added 4 Bookmarks from your Bookmarks Toolbar.');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('GitHub, github.com');
  });

  it('"Pick Bookmarks" enters Edit mode with the docked picker, and the card hides', async () => {
    const w = await freshPage();
    const pick = w.findAll('button').find((b) => b.text() === 'Pick Bookmarks');
    await pick!.trigger('click');
    await settle();
    expect(w.find('aside[data-drop="none"]').exists()).toBe(true);
    expect(w.find('dialog[open]').exists()).toBe(false);
    expect(w.text()).not.toContain('Pick some Bookmarks to get started.');
  });

  it('"Pick Bookmarks" also opens the picker dialog when the window is too narrow to dock it', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const w = await freshPage();
    const pick = w.findAll('button').find((b) => b.text() === 'Pick Bookmarks');
    await pick!.trigger('click');
    await settle();
    expect(w.find('dialog[open] [role="listbox"]').exists()).toBe(true);
  });
});
