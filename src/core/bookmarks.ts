/**
 * Reading Firefox's bookmark tree for the Bookmark picker. Independent of the
 * browser API types so it can be tested and faked in preview mode.
 */

/** The subset of `bookmarks.BookmarkTreeNode` the start page uses. */
export interface BookmarkNode {
  id: string;
  title: string;
  url?: string;
  type?: 'bookmark' | 'folder' | 'separator';
  children?: BookmarkNode[];
}

export interface BookmarkEntry {
  id: string;
  title: string;
  url: string;
  /** Titles of the Firefox bookmark folders above it, root first, e.g. ["Bookmarks Toolbar", "Work"]. */
  path: string[];
}

/** A Bookmark that can become a Shortcut: a real web page, not a smart query or script. */
export function isPickable(node: BookmarkNode): node is BookmarkNode & { url: string } {
  if (!node.url || node.type === 'separator' || node.type === 'folder') return false;
  return !/^(place|javascript|data):/i.test(node.url);
}

/** Every pickable Bookmark in the tree, in tree order. */
export function flattenBookmarks(roots: readonly BookmarkNode[]): BookmarkEntry[] {
  const out: BookmarkEntry[] = [];
  const walk = (node: BookmarkNode, path: string[]) => {
    if (isPickable(node)) {
      out.push({ id: node.id, title: node.title, url: node.url, path });
      return;
    }
    const childPath = node.title ? [...path, node.title] : path;
    for (const child of node.children ?? []) walk(child, childPath);
  };
  for (const root of roots) walk(root, []);
  return out;
}

/** Case-insensitive match on title or URL; every word of the query must match. */
export function searchBookmarks(entries: readonly BookmarkEntry[], query: string): BookmarkEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...entries];
  return entries.filter((e) => {
    const hay = `${e.title} ${e.url}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/**
 * The Bookmarks Toolbar's own Bookmarks that can be picked, in Toolbar order, for
 * "Start with my Bookmarks Toolbar" (spec §2.1 "First run"). Bookmarks inside folders
 * on the Toolbar are left out: Firefox bookmark folders never become Folders.
 */
export function toolbarBookmarks(roots: readonly BookmarkNode[], toolbarId: string): BookmarkEntry[] {
  const find = (nodes: readonly BookmarkNode[]): BookmarkNode | undefined => {
    for (const n of nodes) {
      if (n.id === toolbarId) return n;
      const hit = find(n.children ?? []);
      if (hit) return hit;
    }
    return undefined;
  };
  const toolbar = find(roots);
  if (!toolbar) return [];
  const direct = new Set((toolbar.children ?? []).filter(isPickable).map((n) => n.id));
  return flattenBookmarks(roots).filter((e) => direct.has(e.id));
}
