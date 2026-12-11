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

/** Most visited sites for preview mode (no icons saved: the usual icon fallbacks show). */
export const sampleTopSites = [
  { url: 'https://github.com/', title: 'GitHub' },
  { url: 'https://mail.google.com/mail/u/0/', title: 'Inbox - Gmail' },
  { url: 'https://news.ycombinator.com/', title: 'Hacker News' },
  { url: 'https://en.wikipedia.org/wiki/Main_Page', title: 'Wikipedia, the free encyclopedia' },
  { url: 'https://www.youtube.com/', title: 'YouTube' },
  { url: 'https://developer.mozilla.org/', title: 'MDN Web Docs' },
];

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

/**
 * A fake Google Calendar API for preview mode and tests: three calendars (two selected
 * in Google) and events around `now`, whatever range is asked for.
 */
export function sampleGoogleApi(now: number): (url: string) => unknown {
  const day = (offset: number, h = 0, m = 0) => {
    const d = new Date(now);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset, h, m);
  };
  const at = (offset: number, h: number, m = 0) => ({ dateTime: day(offset, h, m).toISOString() });
  const date = (offset: number) => {
    const d = day(offset);
    const pad = (n: number) => String(n).padStart(2, '0');
    return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` };
  };
  const ev = (id: string, summary: string, start: object, end: object) => ({
    id,
    status: 'confirmed',
    summary,
    start,
    end,
    htmlLink: `https://calendar.google.com/calendar/event?eid=${id}`,
  });
  const events: Record<string, object[]> = {
    'me@example.com': [
      ev('p1', 'Dentist', at(0, 9, 30), at(0, 10, 15)),
      ev('p2', 'Dinner with Sam', at(2, 19), at(2, 21)),
      ev('p3', 'Weekend trip', date(5), date(8)),
      ev('p4', 'Gym', at(-3, 7), at(-3, 8)),
    ],
    'work@example.com': [
      ev('w1', 'Stand-up', at(0, 10, 30), at(0, 10, 45)),
      ev('w2', 'Planning', at(1, 14), at(1, 15, 30)),
      ev('w3', 'Release day', date(3), date(4)),
      ev('w4', 'Retro', at(10, 16), at(10, 17)),
    ],
    'holidays@example.com': [ev('h1', 'Public holiday', date(12), date(13))],
  };
  return (url) => {
    const path = new URL(url).pathname;
    if (path.endsWith('/users/me/calendarList')) {
      return {
        items: [
          { id: 'me@example.com', summary: 'me@example.com', backgroundColor: '#4285f4', selected: true, primary: true },
          { id: 'work@example.com', summary: 'Work', backgroundColor: '#0b8043', selected: true },
          { id: 'holidays@example.com', summary: 'Holidays', backgroundColor: '#e67c73' },
        ],
      };
    }
    const m = /\/calendars\/([^/]+)\/events$/.exec(path);
    return m ? { items: events[decodeURIComponent(m[1]!)] ?? [] } : undefined;
  };
}
