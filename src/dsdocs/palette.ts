import { BRAND_COLORS } from '@/styles/tokens.generated';
import type { Palette } from './model';

export interface Palettes { light: Palette; dark: Palette }

/** "29 116 143" -> "#1d748f". Anything else (unset, alpha, keyword) is null. */
export function tripletToHex(value: string): string | null {
  const parts = value.trim().split(/\s+/);
  if (parts.length !== 3 || parts.some((p) => !/^\d{1,3}$/.test(p) || Number(p) > 255)) return null;
  return `#${parts.map((p) => Number(p).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The colours users really see: later stylesheets (color-law.css) override the generated tokens,
 * so both themes are read from computed CSS. The class swap is synchronous, so nothing repaints.
 */
export function readPalettes(root: HTMLElement = document.documentElement): Palettes {
  const wasDark = root.classList.contains('dark');
  const read = (theme: 'light' | 'dark'): Palette => {
    root.classList.toggle('dark', theme === 'dark');
    const style = getComputedStyle(root);
    const fallback = BRAND_COLORS[theme] as Palette;
    return Object.fromEntries(Object.entries(fallback).map(([name, value]) => [name, tripletToHex(style.getPropertyValue(`--${name}`)) ?? value]));
  };
  const palettes = { light: read('light'), dark: read('dark') };
  root.classList.toggle('dark', wasDark);
  return palettes;
}
