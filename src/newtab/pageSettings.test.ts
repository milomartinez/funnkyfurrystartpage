/** The ⚙ Settings dialog on the whole start page (preview adapter): theme, export/import, home page. */
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { THEMES } from '@/themes/themes';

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
  await new Promise((r) => setTimeout(r, 100));
  await flushPromises();
}

let wrapper: VueWrapper | undefined;
afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  vi.restoreAllMocks();
});

async function freshPage() {
  localStorage.clear();
  const { adapter } = await import('@/browser/preview');
  await adapter.storage.save(undefined);
  const { default: App } = await import('./App.vue');
  wrapper = mount(App, { attachTo: document.body });
  await settle();
  return wrapper;
}

/** Downloads made through a temporary link: file name and JSON content, in order. */
function catchDownloads() {
  const blobs = new Map<string, Blob>();
  let n = 0;
  URL.createObjectURL = (b: Blob) => {
    const url = `blob:test/${++n}`;
    blobs.set(url, b);
    return url;
  };
  URL.revokeObjectURL = () => {};
  const files: { name: string; blob: Blob }[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    files.push({ name: this.download, blob: blobs.get(this.href)! });
  });
  return {
    files,
    json: async (i: number) => JSON.parse(await files[i]!.blob.text()) as Record<string, unknown>,
  };
}

async function openSettings(w: VueWrapper) {
  await w.get('button[aria-label="Settings"]').trigger('click');
  await settle();
  return w.get('dialog[open]');
}

async function pickFile(w: VueWrapper, content: string) {
  const input = w.get('dialog[open] input[data-import-file]');
  Object.defineProperty(input.element, 'files', { value: [new File([content], 'layout.json', { type: 'application/json' })], configurable: true });
  await input.trigger('change');
  await settle();
}

const savedSettings = () => JSON.parse(localStorage.getItem('preview:startPage') ?? '{}').settings;

describe('Settings dialog', () => {
  it('picks a theme: applied at once, saved, and remembered on this device', async () => {
    localStorage.clear();
    const { adapter } = await import('@/browser/preview');
    await adapter.storage.save(undefined);
    const { default: App } = await import('./App.vue');
    wrapper = mount(App, { attachTo: document.body });
    await settle();
    expect(document.documentElement.dataset.theme).toBe('light'); // System, OS light (jsdom)

    await wrapper.get('button[aria-label="Settings"]').trigger('click');
    await settle();
    const dialog = wrapper.get('dialog[open]');
    expect(dialog.text()).toContain('Theme');
    expect(dialog.findAll('input[type="radio"]').map((r) => (r.element as HTMLInputElement).value)).toEqual([
      'system',
      'light',
      'dark',
      'terminal',
    ]);
    expect((dialog.get('input[value="system"]').element as HTMLInputElement).checked).toBe(true);

    await dialog.get('input[value="terminal"]').setValue(true);
    await settle();
    expect(document.documentElement.dataset.theme).toBe('terminal');
    expect(document.documentElement.style.getPropertyValue('--bg')).toBe(THEMES.terminal.tokens.bg);
    expect(JSON.parse(localStorage.getItem('preview:startPage') ?? '{}').settings.theme).toBe('terminal');
    expect(localStorage.getItem('startPage:theme')).toBe('terminal');
  });

  it('exports the layout as a JSON file', async () => {
    const w = await freshPage();
    const downloads = catchDownloads();
    const dialog = await openSettings(w);
    await dialog.findAll('button').find((b) => b.text() === 'Export layout')!.trigger('click');
    expect(downloads.files).toHaveLength(1);
    expect(downloads.files[0]!.name).toMatch(/^start-page-layout-\d{4}-\d{2}-\d{2}\.json$/);
    const file = await downloads.json(0);
    expect(file).toMatchObject({ format: 'start-page-layout', version: 1 });
    expect((file.settings as { widgets: unknown[] }).widgets).toHaveLength(3);
    expect(w.get('.page-status').text()).toBe('Layout exported.');
  });

  it('refuses a file that is not a layout, changing nothing', async () => {
    const w = await freshPage();
    await openSettings(w);
    const before = JSON.stringify(savedSettings());
    await pickFile(w, '{"hello": "world"}');
    expect(w.get('dialog[open] [role="alert"]').text()).toBe("That file isn't a Start Page layout.");
    await pickFile(w, 'not json at all');
    expect(w.get('dialog[open] [role="alert"]').text()).toBe("That file isn't a Start Page layout.");
    await pickFile(w, JSON.stringify({ format: 'start-page-layout', version: 99, settings: {}, shortcuts: [] }));
    expect(w.get('dialog[open] [role="alert"]').text()).toContain('newer version');
    expect(JSON.stringify(savedSettings())).toBe(before);
  });

  it('imports a layout: summary, choice for missing Shortcuts, backup first, then replaced', async () => {
    const w = await freshPage();
    const downloads = catchDownloads();
    await openSettings(w);
    const file = {
      format: 'start-page-layout',
      version: 1,
      exportedAt: '2026-12-01T10:00:00.000Z',
      settings: {
        theme: 'dark',
        background: { kind: 'color', color: '' },
        folders: [],
        widgets: [{ id: 'c1', type: 'clock', cell: { row: 0, col: 0 }, span: { cols: 1, rows: 1 }, settings: {}, enabled: true }],
      },
      shortcuts: [
        { bookmarkId: 'old-1', url: 'https://github.com', title: 'GitHub', cell: { row: 1, col: 0 } },
        { bookmarkId: 'old-2', url: 'https://only-on-my-laptop.example/', title: 'Laptop thing', cell: { row: 1, col: 1 } },
      ],
    };
    await pickFile(w, JSON.stringify(file));
    const confirm = w.get('dialog[open] [role="group"][aria-label="Import this layout?"]');
    expect(confirm.text()).toContain('This replaces your current layout and theme.');
    expect(confirm.text()).toContain('Shortcuts: 2 · Folders: 0 · Widgets: 1');
    expect(confirm.text()).toContain('1 of 2 Shortcuts are in your Bookmarks here.');
    expect(confirm.text()).toContain("1 Shortcut isn't in your Bookmarks here:");
    expect(confirm.text()).toContain('Laptop thing');
    expect(downloads.files).toHaveLength(0); // nothing happens before confirming

    await confirm.get('input[value="skip"]').setValue(true);
    await confirm.findAll('button').find((b) => b.text() === 'Replace my layout')!.trigger('click');
    await settle();

    expect(downloads.files.map((f) => f.name)).toEqual([expect.stringMatching(/^start-page-layout-backup-.*\.json$/)]);
    const backup = await downloads.json(0);
    expect((backup.settings as { widgets: unknown[] }).widgets).toHaveLength(3); // the layout before the import
    const saved = savedSettings();
    expect(saved.theme).toBe('dark');
    expect(saved.widgets.map((x: { id: string }) => x.id)).toEqual(['c1']);
    expect(saved.shortcuts).toHaveLength(1);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(w.find('dialog[open]').exists()).toBe(false);
    expect(w.get('.page-status').text()).toBe('Layout imported.');
  });

  it('shows the address to use as the home page', async () => {
    const w = await freshPage();
    const dialog = await openSettings(w);
    expect(dialog.text()).toContain('Use as home page');
    expect((dialog.get('input[readonly]').element as HTMLInputElement).value).toBe(location.href.split(/[?#]/)[0]);
  });
});
