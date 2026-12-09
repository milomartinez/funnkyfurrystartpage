/** Sample bookmark tree for preview mode, shaped like a real Firefox profile. */
import type { BookmarkNode } from '@/core/bookmarks';

let n = 0;
const b = (title: string, url: string): BookmarkNode => ({ id: `s${++n}`, title, url, type: 'bookmark' });
const folder = (id: string, title: string, children: BookmarkNode[]): BookmarkNode => ({
  id,
  title,
  type: 'folder',
  children,
});

export const OTHER_BOOKMARKS_ID = 'unfiled_____';

export const sampleTree: BookmarkNode[] = [
  folder('root________', '', [
    folder('menu________', 'Bookmarks Menu', [
      folder('f-news', 'News', [
        b('BBC News', 'https://www.bbc.com/news'),
        b('The Guardian', 'https://www.theguardian.com/'),
        b('Hacker News', 'https://news.ycombinator.com/'),
      ]),
      b('Wikipedia', 'https://en.wikipedia.org/'),
      b('MDN Web Docs', 'https://developer.mozilla.org/'),
    ]),
    folder('toolbar_____', 'Bookmarks Toolbar', [
      b('GitHub', 'https://github.com/'),
      b('Gmail', 'https://mail.google.com/'),
      b('Calendar', 'https://calendar.google.com/'),
      b('YouTube', 'https://www.youtube.com/'),
      { id: 'sep1', title: '', type: 'separator' },
      folder('f-work', 'Work', [
        b('Jira', 'https://jira.example.com/'),
        b('Confluence', 'https://confluence.example.com/'),
        b('CI dashboard', 'https://ci.example.com/'),
        folder('f-clients', 'Clients', [
          b('Acme portal', 'https://portal.acme.example/'),
          b('Globex', 'https://globex.example/'),
        ]),
      ]),
    ]),
    folder(OTHER_BOOKMARKS_ID, 'Other Bookmarks', [
      b('Reddit', 'https://www.reddit.com/'),
      b('Mastodon', 'https://mastodon.social/'),
      b('Figma', 'https://www.figma.com/'),
      b('Stack Overflow', 'https://stackoverflow.com/'),
      b('Vue.js', 'https://vuejs.org/'),
      b('Vite', 'https://vite.dev/'),
      b('Open-Meteo', 'https://open-meteo.com/'),
      b('', 'https://example.org/untitled-bookmark'),
      b('A bookmark with a really quite long title that will not fit on a card', 'https://www.example.com/very/long/path?with=query&and=more'),
      b('Recent tags (smart query)', 'place:type=6&sort=14'),
    ]),
    folder('mobile______', 'Mobile Bookmarks', [b('Maps', 'https://www.openstreetmap.org/')]),
  ]),
];
