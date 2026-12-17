/**
 * Helpers for the homepage canvas artwork.
 * A canvas cannot use Tailwind classes, so colours are read from the design-token CSS variables at runtime
 * (BRAND_GOVERNANCE section 3, "Colors" rule 3). Nothing in the story sections hard-codes a colour.
 */

/** Space-separated RGB channel triplets, the format every token uses (`--accent-graphic: 199 103 72`). */
export interface Palette {
  /** Page background of the surrounding scope (dark inside `.dark`). */
  bg: string;
  panel: string;
  ink: string;
  muted: string;
  /** Copper: "live / urgent / answered" only (BRAND_MOTION). */
  accent: string;
  cta: string;
  info: string;
}

/** Used only when a variable cannot be read (unit tests, SSR). Mirrors the dark-scope token values. */
export const FALLBACK_PALETTE: Palette = {
  bg: '20 20 19',
  panel: '36 36 34',
  ink: '250 249 245',
  muted: '176 174 165',
  accent: '199 103 72',
  cta: '83 58 253',
  info: '0 113 227',
};

export function readPalette(el: Element | null): Palette {
  if (!el || typeof getComputedStyle === 'undefined') return FALLBACK_PALETTE;
  const cs = getComputedStyle(el);
  const read = (name: string, fallback: string): string => {
    const v = cs.getPropertyValue(name).trim();
    return v === '' ? fallback : v;
  };
  return {
    bg: read('--bg-primary', FALLBACK_PALETTE.bg),
    panel: read('--bg-tertiary', FALLBACK_PALETTE.panel),
    ink: read('--text-primary', FALLBACK_PALETTE.ink),
    muted: read('--text-muted', FALLBACK_PALETTE.muted),
    accent: read('--accent-graphic', FALLBACK_PALETTE.accent),
    cta: read('--cta-graphic', FALLBACK_PALETTE.cta),
    info: read('--info-graphic', FALLBACK_PALETTE.info),
  };
}

/** `rgba('20 20 19', 0.5)` -> `rgb(20 20 19 / 0.5)` (CSS Color 4, supported by canvas in every shipped browser). */
export const rgba = (channels: string, alpha = 1): string => `rgb(${channels} / ${alpha})`;

export const clamp = (v: number, min = 0, max = 1): number => Math.min(max, Math.max(min, v));

/** Pointer position relative to the canvas, written by event handlers and read by the draw loop (no re-renders). */
export interface Pointer {
  x: number;
  y: number;
  inside: boolean;
  /** Set on pointerdown; the scene clears it when it has reacted. */
  pressed: boolean;
}

export const createPointer = (): Pointer => ({ x: 0, y: 0, inside: false, pressed: false });

/** Small deterministic PRNG so scattered layouts are identical on every render and in tests. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
