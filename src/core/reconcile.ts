/**
 * Out-of-step rules (spec §2.1 "Staying in step with Firefox", ADR 0001).
 * Run on every load and after Bookmark changes. Title/URL changes need nothing
 * here: the start page always reads them from the Bookmark.
 */
import type { Layout } from './layout';

export interface ReconcileResult {
  layout: Layout;
  /** True if anything was dropped or repaired, i.e. the layout should be saved. */
  changed: boolean;
}

/**
 * - Drops Shortcuts whose Bookmark no longer exists (and their Folder entries).
 * - Repairs broken invariants from storage: duplicate Shortcuts, a Shortcut listed in
 *   several Folders (first Folder wins), a Shortcut both in a Folder and on the page
 *   (the Folder wins), Folder entries without a Shortcut, Shortcuts with no place
 *   (dropped).
 */
export function reconcile(layout: Layout, bookmarkExists: (id: string) => boolean): ReconcileResult {
  let changed = false;

  const seen = new Set<string>();
  const shortcuts = layout.shortcuts.filter((s) => {
    const keep = bookmarkExists(s.bookmarkId) && !seen.has(s.bookmarkId);
    seen.add(s.bookmarkId);
    if (!keep) changed = true;
    return keep;
  });
  const alive = new Set(shortcuts.map((s) => s.bookmarkId));

  const inFolder = new Set<string>();
  const folders = layout.folders.map((f) => {
    const ids = f.shortcutIds.filter((id) => {
      const keep = alive.has(id) && !inFolder.has(id);
      inFolder.add(id);
      return keep;
    });
    if (ids.length !== f.shortcutIds.length) {
      changed = true;
      return { ...f, shortcutIds: ids };
    }
    return f;
  });

  const placed = shortcuts.flatMap((s) => {
    if (inFolder.has(s.bookmarkId)) {
      if (!s.cell) return [s];
      changed = true;
      const { cell: _cell, ...rest } = s;
      return [rest];
    }
    if (s.cell) return [s];
    changed = true;
    return [];
  });

  return { layout: changed ? { ...layout, shortcuts: placed, folders } : layout, changed };
}
