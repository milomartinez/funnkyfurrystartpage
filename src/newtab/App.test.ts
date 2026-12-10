/**
 * Smoke test: the whole start page against the preview adapter (sample bookmarks,
 * localStorage), in jsdom. Catches runtime errors the type check can't.
 */
import { flushPromises, mount } from '@vue/test-utils';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@/browser', () => import('@/browser/preview'));

beforeAll(() => {
  // jsdom lacks these.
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
  await new Promise((r) => setTimeout(r, 200)); // bookmark-change debounce
  await flushPromises();
}

describe('start page', () => {
  it('goes from empty, to picked Shortcuts, to a Folder', async () => {
    localStorage.clear();
    const { default: App } = await import('./App.vue');
    const wrapper = mount(App, { attachTo: document.body });
    await settle();

    // Empty start page.
    expect(wrapper.text()).toContain('Pick some Bookmarks to get started.');

    // "+" → picker → pick GitHub.
    await wrapper.get('button[aria-label="Add"]').trigger('click');
    const option = wrapper.findAll('[role="option"]').find((o) => o.text().includes('GitHub'));
    expect(option).toBeDefined();
    await option!.trigger('click');
    await settle();
    expect(wrapper.find('a[aria-label="GitHub, github.com"]').exists()).toBe(true);
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false); // picker closed

    // Smart queries are never offered.
    await wrapper.get('button[aria-label="Add"]').trigger('click');
    expect(wrapper.text()).not.toContain('Recent tags');
    // Already-picked Bookmarks are marked.
    expect(wrapper.findAll('[role="option"]').find((o) => o.text().includes('GitHub'))?.text()).toContain('On start page');

    // New page from the picker.
    const newPage = wrapper.findAll('button').find((b) => b.text().includes('New page'));
    await newPage!.trigger('click');
    await wrapper.get('input[inputmode="url"]').setValue('not a url');
    await wrapper.get('dialog[open] form').trigger('submit');
    expect(wrapper.text()).toContain('Enter a web address');
    await wrapper.get('input[inputmode="url"]').setValue('vuejs.org/guide');
    await wrapper.get('dialog[open] form').trigger('submit');
    await settle();
    expect(wrapper.find('a[aria-label="vuejs.org, vuejs.org"]').exists()).toBe(true);

    // Edit mode (Alt+E) → New Folder → its settings open.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e', altKey: true }));
    await settle();

    // Edit mode docks the Bookmark picker; clicking a row places it and the panel stays.
    expect(wrapper.find('aside[data-drop="none"]').text()).toContain('Add to start page');
    const wikipedia = wrapper.findAll('aside [role="option"]').find((o) => o.text().includes('Wikipedia'));
    await wikipedia!.trigger('click');
    await settle();
    expect(wrapper.find('a[aria-label="Wikipedia, en.wikipedia.org"]').exists()).toBe(true);
    expect(wrapper.find('aside[data-drop="none"]').exists()).toBe(true);
    expect(wikipedia!.text()).toContain('On start page');
    const newFolder = wrapper.findAll('button').find((b) => b.text() === 'New Folder');
    await newFolder!.trigger('click');
    await settle();
    expect(wrapper.find('dialog[open]').text()).toContain('Folder');
    const nameInput = wrapper.get('dialog[open] input[type="text"]');
    expect((nameInput.element as HTMLInputElement).value).toBe('New Folder');
    await nameInput.setValue('Code');
    await nameInput.trigger('blur');
    await wrapper.get('dialog[open] input[value="inline"]').setValue(true);
    await settle();
    (wrapper.get('dialog[open] button[aria-label="Close"]').element as HTMLButtonElement).click();
    await settle();

    // Move GitHub into the Folder via its settings.
    await wrapper.get('a[aria-label="GitHub, github.com"]').trigger('click');
    await settle();
    const select = wrapper.get('dialog[open] select');
    const codeOption = select.findAll('option').find((o) => o.text() === 'Code');
    await select.setValue(codeOption!.element.value);
    await settle();
    (wrapper.get('dialog[open] button[aria-label="Close"]').element as HTMLButtonElement).click();
    await settle();

    const inline = wrapper.get('section[aria-label^="Code, folder"]');
    expect(inline.attributes('aria-label')).toBe('Code, folder, 1 Shortcut');
    expect(inline.find('a[aria-label="GitHub, github.com"]').exists()).toBe(true);

    // Saved layout survives (what a reload would read).
    const saved = JSON.parse(localStorage.getItem('preview:startPage') ?? '{}');
    expect(saved.settings.folders[0]).toMatchObject({ name: 'Code', mode: 'inline' });

    // Keyboard, in Edit mode: F2 opens settings; Enter picks up, arrows move, Enter drops.
    const wikiCell = () =>
      JSON.parse(localStorage.getItem('preview:startPage') ?? '{}').settings.shortcuts.find(
        (sc: { bookmarkId: string; cell?: { row: number } }) =>
          sc.cell && wrapper.find(`a[data-item-key="shortcut:${sc.bookmarkId}"][aria-label^="Wikipedia"]`).exists(),
      )?.cell;
    const wiki = wrapper.get('a[aria-label="Wikipedia, en.wikipedia.org"]');
    await wiki.trigger('keydown', { key: 'F2' });
    await settle();
    expect((wrapper.get('dialog[open] input[type="text"]').element as HTMLInputElement).value).toBe('Wikipedia');
    (wrapper.get('dialog[open] button[aria-label="Close"]').element as HTMLButtonElement).click();
    await settle();

    const before = wikiCell();
    (wiki.element as HTMLElement).focus();
    await wiki.trigger('keydown', { key: 'Enter' });
    expect(wrapper.get('[role="status"]').text()).toContain('Wikipedia picked up');
    for (let i = 0; i < 10; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    await settle();
    expect(wrapper.find('.kb-cursor').exists()).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    await settle();
    expect(wrapper.get('[role="status"]').text()).toContain('Wikipedia dropped');
    expect(wrapper.find('.kb-cursor').exists()).toBe(false);
    expect(wikiCell().row).toBeGreaterThan(before.row);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Wikipedia, en.wikipedia.org');

    wrapper.unmount();
  });
});
