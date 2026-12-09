/**
 * Export and import (spec §2.3, §4.6): the whole layout as a JSON file, to move it to
 * another device or keep a backup. Bookmark ids differ between devices, so each
 * Shortcut carries its Bookmark's URL and title; on import Shortcuts are matched to
 * this device's Bookmarks by URL, and the missing ones can be created or skipped.
 * Files are read as defensively as saved state: anything malformed is dropped.
 */
import type { ExportedShortcut, LayoutExport, UserSettings } from '@/shared/types';
import type { BookmarkEntry } from './bookmarks';
import type { Layout } from './layout';
import { readStoredState } from './settings';

export const EXPORT_FORMAT = 'start-page-layout';
export const EXPORT_VERSION = 1;

/** The export file for `settings`; Shortcuts whose Bookmark is gone are left out. */
export function exportLayout(
  settings: UserSettings,
  bookmark: (id: string) => Pick<BookmarkEntry, 'url' | 'title'> | undefined,
  at: Date,
): LayoutExport {
  const shortcuts: ExportedShortcut[] = [];
  for (const s of settings.shortcuts) {
    const b = bookmark(s.bookmarkId);
    if (b) shortcuts.push({ ...s, url: b.url, title: b.title });
  }
  const kept = new Set(shortcuts.map((s) => s.bookmarkId));
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: at.toISOString(),
    settings: {
      theme: settings.theme,
      background: settings.background,
      folders: settings.folders.map((f) => ({ ...f, shortcutIds: f.shortcutIds.filter((id) => kept.has(id)) })),
      widgets: settings.widgets,
    },
    shortcuts,
  };
}

/** "start-page-layout-2026-12-09.json" (local date). */
export function exportFileName(at: Date, backup = false): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  return backup
    ? `${EXPORT_FORMAT}-backup-${date}-${pad(at.getHours())}${pad(at.getMinutes())}.json`
    : `${EXPORT_FORMAT}-${date}.json`;
}

export type ParseResult = { ok: true; data: LayoutExport } | { ok: false; reason: 'notLayout' | 'newer' };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function webUrl(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : undefined;
  } catch {
    return undefined;
  }
}

/** A file someone picked to import: a layout export, or why not. */
export function parseExport(json: unknown): ParseResult {
  if (!isObj(json) || json.format !== EXPORT_FORMAT || !isObj(json.settings) || !Array.isArray(json.shortcuts)) {
    return { ok: false, reason: 'notLayout' };
  }
  if (typeof json.version !== 'number' || json.version > EXPORT_VERSION) return { ok: false, reason: 'newer' };

  // The same checks as saved state, item by item.
  const read = readStoredState({ settings: { ...json.settings, shortcuts: json.shortcuts, firstRunDone: true } });
  const extra = new Map<string, { url: string; title: string }>();
  for (const raw of json.shortcuts) {
    if (!isObj(raw) || typeof raw.bookmarkId !== 'string' || extra.has(raw.bookmarkId)) continue; // first one wins
    const url = webUrl(raw.url);
    if (url) extra.set(raw.bookmarkId, { url, title: typeof raw.title === 'string' ? raw.title : '' });
  }
  const shortcuts: ExportedShortcut[] = [];
  for (const s of read.shortcuts) {
    const e = extra.get(s.bookmarkId);
    if (e && !shortcuts.some((x) => x.bookmarkId === s.bookmarkId)) shortcuts.push({ ...s, ...e });
  }
  return {
    ok: true,
    data: {
      format: EXPORT_FORMAT,
      version: json.version,
      exportedAt: typeof json.exportedAt === 'string' ? json.exportedAt : '',
      settings: { theme: read.theme, background: read.background, folders: read.folders, widgets: read.widgets },
      shortcuts,
    },
  };
}

/** URLs that count as the same page: parsed, and without a trailing "/" on the path. */
export function urlKey(url: string): string {
  try {
    const u = new URL(url);
    u.hash = u.hash === '#' ? '' : u.hash;
    return u.href.replace(/\/(?=$|[?#])/, '');
  } catch {
    return url;
  }
}

export interface ImportPlan {
  /** Exported Bookmark id → this device's Bookmark id. */
  matches: Map<string, string>;
  /** Exported Shortcuts with no Bookmark here (by URL). */
  missing: ExportedShortcut[];
}

/**
 * Match each exported Shortcut to a Bookmark here with the same URL. Each Bookmark is
 * used once (a Bookmark is at most one Shortcut): with two Shortcuts for one URL, the
 * second needs a second Bookmark with that URL, or counts as missing.
 */
export function planImport(data: LayoutExport, bookmarks: readonly BookmarkEntry[]): ImportPlan {
  const byUrl = new Map<string, string[]>();
  for (const b of bookmarks) {
    const k = urlKey(b.url);
    byUrl.set(k, [...(byUrl.get(k) ?? []), b.id]);
  }
  const matches = new Map<string, string>();
  const missing: ExportedShortcut[] = [];
  for (const s of data.shortcuts) {
    const id = byUrl.get(urlKey(s.url))?.shift();
    if (id) matches.set(s.bookmarkId, id);
    else missing.push(s);
  }
  return { matches, missing };
}

/**
 * The imported layout and look, with Shortcuts moved to this device's Bookmark ids
 * (`ids`: exported id → id here). Shortcuts without one are left out, also from their
 * Folders.
 */
export function importedSettings(
  data: LayoutExport,
  ids: ReadonlyMap<string, string>,
): Layout & Pick<UserSettings, 'theme' | 'background'> {
  const shortcuts = data.shortcuts.flatMap((s) => {
    const id = ids.get(s.bookmarkId);
    if (!id) return [];
    const { url: _url, title: _title, ...shortcut } = s;
    return [{ ...shortcut, bookmarkId: id }];
  });
  return {
    theme: data.settings.theme,
    background: data.settings.background,
    shortcuts,
    folders: data.settings.folders.map((f) => ({
      ...f,
      shortcutIds: [...new Set(f.shortcutIds.flatMap((old) => ids.get(old) ?? []))],
    })),
    widgets: data.settings.widgets.map((w) => ({ ...w, settings: { ...w.settings } })),
  };
}
