import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/browser', async () => {
  const preview = await vi.importActual<typeof import('@/browser/preview')>('@/browser/preview');
  const { createMemoryAdapter } = await import('@/browser/memory');
  return {
    ...preview,
    adapter: createMemoryAdapter({
      tree: [],
      defaultFolderId: 'x',
      topSites: [{ url: 'https://www.example.com/', title: 'Example', favicon: 'data:image/png;base64,EX' }],
    }),
  };
});

const { default: ShortcutIcon } = await import('./ShortcutIcon.vue');

describe('Shortcut icon', () => {
  it("loads the image while the letter tile shows: hidden, never display: none (Firefox wouldn't load it)", async () => {
    const w = mount(ShortcutIcon, { props: { title: 'Site', url: 'https://site.example/' } });
    await flushPromises();
    const img = w.get('img');
    expect(img.attributes('src')).toBe('https://site.example/favicon.ico');
    expect(img.classes()).toContain('waiting');
    expect(img.attributes('style') ?? '').not.toContain('display: none');

    Object.defineProperty(img.element, 'naturalWidth', { value: 32 });
    await img.trigger('load');
    expect(w.get('img').classes()).not.toContain('waiting');
  });

  it("uses the icon Firefox keeps for the site in its history", async () => {
    const w = mount(ShortcutIcon, { props: { title: 'Example', url: 'https://example.com/page' } });
    await flushPromises();
    expect(w.get('img').attributes('src')).toBe('data:image/png;base64,EX');
  });
});
