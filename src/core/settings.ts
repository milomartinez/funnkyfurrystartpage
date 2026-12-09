/**
 * Saved start page state: defaults, and reading it back defensively. Anything
 * malformed in storage is dropped item by item rather than losing the whole layout.
 */
import type { BackgroundConfig, Cell, Folder, Shortcut, Span, UserSettings, WidgetConfig } from '@/shared/types';

export const SETTINGS_VERSION = 1;

export interface StoredState {
  version: number;
  settings: UserSettings;
}

export function defaultSettings(): UserSettings {
  return {
    theme: 'system',
    background: { kind: 'color', color: '' }, // '' = the theme's own background
    shortcuts: [],
    folders: [],
    widgets: [],
    firstRunDone: false,
  };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const isStr = (v: unknown): v is string => typeof v === 'string';

function cell(v: unknown): Cell | undefined {
  return isObj(v) && isInt(v.row) && isInt(v.col) ? { row: v.row, col: v.col } : undefined;
}

function span(v: unknown): Span | undefined {
  return isObj(v) && isInt(v.cols) && isInt(v.rows) && v.cols > 0 && v.rows > 0
    ? { cols: v.cols, rows: v.rows }
    : undefined;
}

function shortcut(v: unknown): Shortcut | undefined {
  if (!isObj(v) || !isStr(v.bookmarkId)) return undefined;
  const s: Shortcut = { bookmarkId: v.bookmarkId };
  const c = cell(v.cell);
  if (c) s.cell = c;
  if (isStr(v.color)) s.color = v.color;
  if (isStr(v.customIcon)) s.customIcon = v.customIcon;
  return s;
}

function folder(v: unknown): Folder | undefined {
  if (!isObj(v) || !isStr(v.id) || !isStr(v.name) || !v.name.trim()) return undefined;
  const c = cell(v.cell);
  if (!c || (v.mode !== 'inline' && v.mode !== 'popup')) return undefined;
  const f: Folder = {
    id: v.id,
    name: v.name,
    mode: v.mode,
    cell: c,
    shortcutIds: Array.isArray(v.shortcutIds) ? v.shortcutIds.filter(isStr) : [],
    createdAt: typeof v.createdAt === 'number' ? v.createdAt : 0,
    updatedAt: typeof v.updatedAt === 'number' ? v.updatedAt : 0,
  };
  const sp = span(v.span);
  if (sp) f.span = sp;
  if (isStr(v.color)) f.color = v.color;
  return f;
}

function widget(v: unknown): WidgetConfig | undefined {
  if (!isObj(v) || !isStr(v.id) || !isStr(v.type)) return undefined;
  const c = cell(v.cell);
  const sp = span(v.span);
  if (!c || !sp) return undefined;
  return { id: v.id, type: v.type, cell: c, span: sp, settings: isObj(v.settings) ? v.settings : {}, enabled: v.enabled !== false };
}

function background(v: unknown): BackgroundConfig | undefined {
  if (!isObj(v)) return undefined;
  if (v.kind === 'color' && isStr(v.color)) return { kind: 'color', color: v.color };
  if (v.kind === 'gradient' && isStr(v.preset)) return { kind: 'gradient', preset: v.preset };
  if (v.kind === 'image' && isStr(v.imageId) && typeof v.dim === 'number' && typeof v.blur === 'number') {
    return { kind: 'image', imageId: v.imageId, dim: v.dim, blur: v.blur };
  }
  return undefined;
}

function list<T>(v: unknown, parse: (x: unknown) => T | undefined): T[] {
  return Array.isArray(v) ? v.map(parse).filter((x): x is T => x !== undefined) : [];
}

/** Settings from whatever was in storage (or undefined), with defaults for anything missing or broken. */
export function readStoredState(raw: unknown): UserSettings {
  const defaults = defaultSettings();
  const s = isObj(raw) && isObj(raw.settings) ? raw.settings : undefined;
  if (!s) return defaults;
  const result: UserSettings = {
    theme: s.theme === 'light' || s.theme === 'dark' || s.theme === 'terminal' || s.theme === 'system' ? s.theme : defaults.theme,
    background: background(s.background) ?? defaults.background,
    shortcuts: list(s.shortcuts, shortcut),
    folders: list(s.folders, folder),
    widgets: list(s.widgets, widget),
    firstRunDone: s.firstRunDone === true,
  };
  if (isStr(s.startPageBookmarkFolderId)) result.startPageBookmarkFolderId = s.startPageBookmarkFolderId;
  return result;
}

export function toStoredState(settings: UserSettings): StoredState {
  return { version: SETTINGS_VERSION, settings };
}
