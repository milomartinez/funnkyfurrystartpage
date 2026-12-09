/**
 * Data model (spec §4). All of this is extension storage, device-local, keyed by
 * Firefox bookmark id. Title and URL are never stored: they are read from the Bookmark.
 */

/** Top-left cell of an item on the grid. */
export interface Cell {
  col: number;
  row: number;
}

/** Size of an item, in cells. */
export interface Span {
  cols: number;
  rows: number;
}

/** One of the ~8 preset palette ids. */
export type PaletteColor = string;

export interface Shortcut {
  /** Firefox bookmark id; unique — a Bookmark is at most one Shortcut. */
  bookmarkId: string;
  /** Set only when placed directly on the start page. */
  cell?: Cell;
  color?: PaletteColor;
  /** Data URI or image URL set in Edit mode. */
  customIcon?: string;
}

export type FolderMode = 'inline' | 'popup';

export interface Folder {
  id: string;
  /** Required, not unique. */
  name: string;
  mode: FolderMode;
  color?: PaletteColor;
  cell: Cell;
  /** Inline mode only; Popup Folders take one cell. */
  span?: Span;
  /** Bookmark ids, in display order; may be empty. */
  shortcutIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface WidgetConfig {
  id: string;
  /** Widget type identifier, e.g. 'clock', 'search', 'weather'. */
  type: string;
  cell: Cell;
  span: Span;
  settings: Record<string, unknown>;
  enabled: boolean;
}

export type BackgroundConfig =
  | { kind: 'color'; color: string }
  | { kind: 'gradient'; preset: string }
  /** Image bytes live in IndexedDB under `imageId`. */
  | { kind: 'image'; imageId: string; dim: number; blur: number };

export type ThemeSetting = 'system' | 'light' | 'dark';

export interface UserSettings {
  /** Default 'system'. */
  theme: ThemeSetting;
  background: BackgroundConfig;
  /** Created on first "New page". */
  startPageBookmarkFolderId?: string;
  shortcuts: Shortcut[];
  folders: Folder[];
  widgets: WidgetConfig[];
  firstRunDone: boolean;
}

export interface LayoutExport {
  version: number;
  settings: Omit<UserSettings, 'shortcuts'>;
  /** URL is used to match Shortcuts to Bookmarks on import. */
  shortcuts: (Shortcut & { url: string; title: string })[];
  /** Data URI, only if the user ticked "include images". */
  backgroundImage?: string;
}
