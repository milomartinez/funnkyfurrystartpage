/**
 * The preset palette for Folders, Shortcuts and letter tiles (spec §2.1, Question 12).
 * Colors themselves are in each theme (src/themes/<id>.json) as pal-<id> (tint) and
 * pal-<id>-strong (letter tiles), used as the CSS variables --pal-<id>(-strong).
 */
import type { MessageKey } from '@/browser';

export const PALETTE = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'] as const;
export type PaletteId = (typeof PALETTE)[number];

export function isPaletteId(v: unknown): v is PaletteId {
  return typeof v === 'string' && (PALETTE as readonly string[]).includes(v);
}

export const paletteName = (id: PaletteId) => `color_${id}` as MessageKey;
