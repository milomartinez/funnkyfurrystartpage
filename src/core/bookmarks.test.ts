import { describe, expect, it } from 'vitest';

import { flattenBookmarks, isPickable, searchBookmarks, toolbarBookmarks, type BookmarkNode } from './bookmarks';

const tree: BookmarkNode[] = [
  {
    id: 'root________',
    title: '',
    children: [
      {
        id: 'toolbar_____',
        title: 'Bookmarks Toolbar',
        type: 'folder',
        children: [
          { id: '1', title: 'GitHub', url: 'https://github.com/', type: 'bookmark' },
          { id: 's', title: '', type: 'separator' },
          {
            id: 'w',
            title: 'Work',
            type: 'folder',
            children: [{ id: '2', title: 'Jira board', url: 'https://jira.example.com/board', type: 'bookmark' }],
          },
          { id: '3', title: 'Recent tags', url: 'place:type=6', type: 'bookmark' },
          { id: '4', title: 'Bookmarklet', url: 'javascript:alert(1)', type: 'bookmark' },
        ],
      },
    ],
  },
];

describe('flattenBookmarks', () => {
  it('lists real pages with their folder path, skipping separators, queries and scripts', () => {
    expect(flattenBookmarks(tree)).toEqual([
      { id: '1', title: 'GitHub', url: 'https://github.com/', path: ['Bookmarks Toolbar'] },
      { id: '2', title: 'Jira board', url: 'https://jira.example.com/board', path: ['Bookmarks Toolbar', 'Work'] },
    ]);
  });
});

describe('isPickable', () => {
  it('rejects folders and data: URLs', () => {
    expect(isPickable({ id: 'f', title: 'x', type: 'folder' })).toBe(false);
    expect(isPickable({ id: 'd', title: 'x', url: 'data:text/html,hi' })).toBe(false);
    expect(isPickable({ id: 'p', title: 'x', url: 'https://example.com' })).toBe(true);
  });
});

describe('searchBookmarks', () => {
  const entries = flattenBookmarks(tree);
  it('matches every word against title or URL, case-insensitively', () => {
    expect(searchBookmarks(entries, 'JIRA board').map((e) => e.id)).toEqual(['2']);
    expect(searchBookmarks(entries, 'github.com').map((e) => e.id)).toEqual(['1']);
    expect(searchBookmarks(entries, 'jira github')).toEqual([]);
  });
  it('returns everything for an empty query', () => {
    expect(searchBookmarks(entries, '  ')).toHaveLength(2);
  });
});

describe('toolbarBookmarks', () => {
  const roots = [
    {
      id: 'root',
      title: '',
      children: [
        { id: 'menu', title: 'Bookmarks Menu', children: [{ id: 'm1', title: 'Menu page', url: 'https://menu.example/' }] },
        {
          id: 'tb',
          title: 'Bookmarks Toolbar',
          children: [
            { id: 't1', title: 'One', url: 'https://one.example/' },
            { id: 'sep', title: '', type: 'separator' as const },
            { id: 'q', title: 'Recent', url: 'place:sort=8' },
            { id: 'f', title: 'Work', type: 'folder' as const, children: [{ id: 'w1', title: 'Deep', url: 'https://deep.example/' }] },
            { id: 't2', title: 'Two', url: 'https://two.example/' },
          ],
        },
      ],
    },
  ];

  it("is the Toolbar's own pickable Bookmarks, in order, without those in its folders", () => {
    const got = toolbarBookmarks(roots, 'tb');
    expect(got.map((b) => b.id)).toEqual(['t1', 't2']);
    expect(got[0]?.path).toEqual(['Bookmarks Toolbar']);
  });

  it('is empty when there is no such folder', () => {
    expect(toolbarBookmarks(roots, 'nope')).toEqual([]);
  });
});
