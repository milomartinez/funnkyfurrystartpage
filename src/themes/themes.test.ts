import { afterEach, describe, expect, it, vi } from 'vitest';

import { PALETTE } from '@/shared/palette';
import { applyTheme, rememberedTheme, resolveTheme, THEME_TOKENS, THEMES, useThemeSetting, type ThemeId } from './themes';

const ids = Object.keys(THEMES) as ThemeId[];

/** WCAG contrast ratio between two #rrggbb colors. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('theme files', () => {
  it.each(ids)('%s: has its id, a color scheme, and exactly every token', (id) => {
    const theme = THEMES[id];
    expect(theme.id).toBe(id);
    expect(['light', 'dark']).toContain(theme.colorScheme);
    expect(Object.keys(theme.tokens).sort()).toEqual([...THEME_TOKENS].sort());
    for (const token of THEME_TOKENS) expect(theme.tokens[token].trim(), token).not.toBe('');
  });

  it.each(ids)('%s: colors are #rrggbb where text is checked for contrast', (id) => {
    const t = THEMES[id].tokens;
    const hex = /^#[0-9a-f]{6}$/i;
    for (const token of THEME_TOKENS) {
      if (/^(bg|surface|text|border|focus|accent|danger|sun|on-strong|pal-)/.test(token) && token !== 'text-glow') {
        expect(t[token], token).toMatch(hex);
      }
    }
  });

  it.each(ids)('%s: text is readable (WCAG AA)', (id) => {
    const t = THEMES[id].tokens;
    for (const surface of [t.bg, t.surface, t['surface-hover'], t['surface-raised']]) {
      expect(contrast(t.text, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t['text-muted'], surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.danger, surface)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(t['accent-text'], t.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.focus, t.bg)).toBeGreaterThanOrEqual(3);
    for (const color of PALETTE) {
      expect(contrast(t.text, t[`pal-${color}`]), `text on pal-${color}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t['on-strong'], t[`pal-${color}-strong`]), `letter on pal-${color}-strong`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('applying themes', () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('System is Light or Dark as the OS prefers; the others are themselves', () => {
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('terminal', false)).toBe('terminal');
  });

  it('sets every token as a CSS variable, with the color scheme', () => {
    const root = document.createElement('div');
    applyTheme('terminal', root);
    expect(root.style.getPropertyValue('--bg')).toBe(THEMES.terminal.tokens.bg);
    expect(root.style.getPropertyValue('--font-ui')).toBe(THEMES.terminal.tokens['font-ui']);
    expect(root.style.colorScheme).toBe('dark');
    expect(root.dataset.theme).toBe('terminal');
  });

  it('remembers the setting on this device, and follows the OS for System', () => {
    let dark = false;
    let listener: (() => void) | undefined;
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return dark;
      },
      addEventListener: (_: string, l: () => void) => (listener = l),
    }));
    expect(rememberedTheme()).toBe('system');
    useThemeSetting('terminal');
    expect(rememberedTheme()).toBe('terminal');
    expect(document.documentElement.dataset.theme).toBe('terminal');

    useThemeSetting('system');
    expect(document.documentElement.dataset.theme).toBe('light');
    dark = true;
    listener?.();
    expect(document.documentElement.dataset.theme).toBe('dark');

    useThemeSetting('light'); // a chosen theme ignores the OS
    listener?.();
    expect(document.documentElement.dataset.theme).toBe('light');
    localStorage.setItem('startPage:theme', 'neon');
    expect(rememberedTheme()).toBe('system');
  });
});
