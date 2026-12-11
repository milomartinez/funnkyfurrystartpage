import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import type { MemoryAdapter } from '@/browser/memory';

vi.mock('@/browser', async () => {
  const preview = await vi.importActual<typeof import('@/browser/preview')>('@/browser/preview');
  const { createMemoryAdapter } = await import('@/browser/memory');
  return { ...preview, adapter: createMemoryAdapter({ tree: [], defaultFolderId: 'x' }) };
});

const { adapter } = (await import('@/browser')) as unknown as { adapter: MemoryAdapter };
const { default: TopSites } = await import('./TopSites.vue');
const { siteHost } = await import('./topSites');

const widget = { id: 'w', type: 'topSites', cell: { row: 0, col: 0 }, span: { cols: 3, rows: 3 }, settings: {}, enabled: true };
const site = (n: number) => ({ url: `https://www.site${n}.example/page`, title: `Site ${n}` });

async function show() {
  const w = mount(TopSites, { props: { widget } });
  await flushPromises();
  return w;
}

describe('Most visited Widget', () => {
  it('lists the 5 most visited sites, most visited first, as links', async () => {
    adapter.external.setTopSites([1, 2, 3, 4, 5, 6, 7].map(site));
    const w = await show();
    const links = w.findAll('a.site');
    expect(links.map((a) => a.attributes('href'))).toEqual([1, 2, 3, 4, 5].map((n) => site(n).url));
    expect(links[0]!.find('.name').text()).toBe('Site 1');
    expect(links[0]!.find('.host').text()).toBe('site1.example');
  });

  it('shows fewer when there are fewer, and the host for a missing title', async () => {
    adapter.external.setTopSites([site(1), { url: 'https://untitled.example/', title: '' }]);
    const w = await show();
    expect(w.findAll('a.site').map((a) => a.find('.name').text())).toEqual(['Site 1', 'untitled.example']);
  });

  it('is empty, saying so, with no history', async () => {
    adapter.external.setTopSites([]);
    const w = await show();
    expect(w.findAll('a.site')).toHaveLength(0);
    expect(w.text()).toBe('No visited sites yet');
  });

  it('reads the list again each time a start page opens', async () => {
    adapter.external.setTopSites([site(1)]);
    (await show()).unmount();
    adapter.external.setTopSites([site(2), site(1)]);
    const w = await show();
    expect(w.findAll('a.site').map((a) => a.attributes('href'))).toEqual([site(2).url, site(1).url]);
  });

  it("uses the icon Firefox saved for the site", async () => {
    adapter.external.setTopSites([{ ...site(1), favicon: 'data:image/png;base64,AAAA' }]);
    const w = await show();
    expect(w.find('img').attributes('src')).toBe('data:image/png;base64,AAAA');
  });
});

describe('siteHost', () => {
  it('drops www. and falls back to the text', () => {
    expect(siteHost('https://www.example.com/a')).toBe('example.com');
    expect(siteHost('not a url')).toBe('not a url');
  });
});
