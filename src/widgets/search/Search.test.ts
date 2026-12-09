import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import type { MemoryAdapter } from '@/browser/memory';

vi.mock('@/browser', async () => {
  const preview = await vi.importActual<typeof import('@/browser/preview')>('@/browser/preview');
  const { createMemoryAdapter } = await import('@/browser/memory');
  return { ...preview, adapter: createMemoryAdapter({ tree: [], defaultFolderId: 'x', searchEngineName: 'Example' }) };
});

const { adapter } = (await import('@/browser')) as unknown as { adapter: MemoryAdapter };
const { default: Search } = await import('./Search.vue');

const widget = { id: 'w', type: 'search', cell: { row: 0, col: 0 }, span: { cols: 4, rows: 1 }, settings: {}, enabled: true };

describe('Search Widget', () => {
  it('names the default engine, and searches with it in this tab, a new tab or a new window', async () => {
    const w = mount(Search, { props: { widget } });
    await flushPromises();
    const input = w.get('input[type="search"]');
    expect(input.attributes('placeholder')).toBe('Search with Example');

    await input.setValue('  cats ');
    await w.get('form').trigger('submit');
    await input.setValue('dogs');
    await input.trigger('keydown', { key: 'Enter', ctrlKey: true });
    await w.get('form').trigger('submit');
    expect((input.element as HTMLInputElement).value).toBe(''); // cleared: this page stays
    await input.setValue('owls');
    await input.trigger('keydown', { key: 'Enter', shiftKey: true });
    await w.get('form').trigger('submit');
    await input.setValue('   ');
    await w.get('form').trigger('submit');

    expect(adapter.searches).toEqual([
      { query: 'cats', where: 'current' },
      { query: 'dogs', where: 'tab' },
      { query: 'owls', where: 'window' },
    ]);
  });
});
