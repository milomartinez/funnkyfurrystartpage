/**
 * Themes (spec §2.3): each is a JSON file here (`<id>.json`) giving a value for every
 * token in THEME_TOKENS. Applying one sets them as CSS variables (`--<token>`) on the
 * page's root, plus `color-scheme` (Firefox's own scrollbars and form controls) and
 * `data-theme`. Every color, font and corner on the start page comes from these
 * variables; theme.css only has sizes and spacing.
 *
 * The setting is System (follow the OS's light/dark), Light, Dark or Terminal. The last
 * setting is also kept in localStorage, so the page can apply it before it draws
 * (settings load asynchronously): no flash of the wrong theme.
 */
import type { ThemeSetting } from '@/shared/types';
import dark from './dark.json';
import light from './light.json';
import terminal from './terminal.json';

export const THEME_TOKENS = [
  'bg',
  'surface',
  'surface-hover',
  'surface-raised',
  'text',
  'text-muted',
  'border',
  'focus',
  'accent',
  'accent-text',
  'danger',
  /** The sun in the Weather Widget's arc. */
  'sun',
  /** Text on the strong palette colors (letter tiles). */
  'on-strong',
  'shadow-card',
  'shadow-overlay',
  'backdrop',
  'font-ui',
  'radius-card',
  'radius-small',
  /** text-shadow on all text ("none", or a glow). */
  'text-glow',
  /** CSS filter on site icons and weather emoji, to fit them to the theme ("none" to leave them). */
  'icon-filter',
  /** A background-image over the whole page, e.g. scan lines ("none" for nothing). */
  'scanlines',
  'pal-red',
  'pal-orange',
  'pal-yellow',
  'pal-green',
  'pal-teal',
  'pal-blue',
  'pal-purple',
  'pal-pink',
  'pal-red-strong',
  'pal-orange-strong',
  'pal-yellow-strong',
  'pal-green-strong',
  'pal-teal-strong',
  'pal-blue-strong',
  'pal-purple-strong',
  'pal-pink-strong',
] as const;

export type ThemeToken = (typeof THEME_TOKENS)[number];
export type ThemeId = Exclude<ThemeSetting, 'system'>;

export interface Theme {
  id: ThemeId;
  colorScheme: 'light' | 'dark';
  tokens: Record<ThemeToken, string>;
}

/** All themes, in the order the Settings dialog lists them (after System). themes.test.ts checks each file. */
export const THEMES: Record<ThemeId, Theme> = {
  light: light as Theme,
  dark: dark as Theme,
  terminal: terminal as Theme,
};

export const THEME_SETTINGS: readonly ThemeSetting[] = ['system', 'light', 'dark', 'terminal'];

export function isThemeSetting(v: unknown): v is ThemeSetting {
  return typeof v === 'string' && (THEME_SETTINGS as readonly string[]).includes(v);
}

/** The theme a setting shows: System is Light or Dark as the OS prefers. */
export function resolveTheme(setting: ThemeSetting, prefersDark: boolean): ThemeId {
  if (setting === 'system') return prefersDark ? 'dark' : 'light';
  return setting;
}

/** Set a theme's tokens as CSS variables on `root`. */
export function applyTheme(id: ThemeId, root: HTMLElement = document.documentElement): void {
  const theme = THEMES[id];
  for (const token of THEME_TOKENS) root.style.setProperty(`--${token}`, theme.tokens[token]);
  root.style.colorScheme = theme.colorScheme;
  root.dataset.theme = id;
}

const STORAGE_KEY = 'startPage:theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

const prefersDark = () => globalThis.matchMedia?.(DARK_QUERY).matches ?? false;

/** The setting last used on this device (System if none). */
export function rememberedTheme(): ThemeSetting {
  try {
    const v = globalThis.localStorage?.getItem(STORAGE_KEY);
    return isThemeSetting(v) ? v : 'system';
  } catch {
    return 'system';
  }
}

let current: ThemeSetting = 'system';
let listening = false;

function onSchemeChange() {
  if (current === 'system') applyTheme(resolveTheme('system', prefersDark()));
}

/**
 * Show a theme setting, remember it on this device, and (for System) follow the OS's
 * light/dark as it changes.
 */
export function useThemeSetting(setting: ThemeSetting): void {
  current = setting;
  applyTheme(resolveTheme(setting, prefersDark()));
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, setting);
  } catch {
    // Can't remember it: the page may briefly show System next time.
  }
  if (!listening) {
    globalThis.matchMedia?.(DARK_QUERY).addEventListener?.('change', onSchemeChange);
    listening = true;
  }
}
