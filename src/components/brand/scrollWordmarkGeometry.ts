/**
 * Geometry for the scroll-morphing Vireek wordmark.
 * Letterforms are outlined (no font dependency) on a 100-unit cap-height grid.
 * `frameAt(p)` is pure: p = 0 → full wordmark, p = 1 → "V" with the orange dot in its mouth.
 */

export const WM_K = 0.134228;
export const WM_W = 421.074;
export const WM_VB_Y = -4;
export const WM_VB_H = 108;

export type WmLetter = 'V' | 'i' | 'r' | 'e1' | 'e2' | 'k';

/** Paint order: back (k) to front (V). */
export const WM_ORDER: readonly WmLetter[] = ['k', 'e2', 'e1', 'r', 'i', 'V'];

export const WM_PATHS: Record<WmLetter, string> = {
  V: 'M266 0 11 745H181L356 200L531 745H701L446 0Z',
  i: 'M44 0V546H194V0Z',
  r: 'M55 0V546H195V465Q213 509 245 528Q286 552 343 552H375V422H328Q273 422 239.0 388.5Q205 355 205 294V0Z',
  e1: 'M318 -12Q231 -12 167.0 26.5Q103 65 68.0 130.0Q33 195 33 274Q33 356 69.5 420.0Q106 484 168.0 521.0Q230 558 308 558Q373 558 423.0 537.5Q473 517 507.5 480.0Q542 443 560.0 394.5Q578 346 578 289Q578 273 576.5 257.5Q575 242 571 231H189Q191 210 199 192Q214 157 245.0 137.5Q276 118 320 118Q360 118 388.5 134.0Q417 150 433 178L553 121Q537 81 502.5 51.0Q468 21 421.0 4.5Q374 -12 318 -12ZM192 341H419Q418 354 414 366Q403 399 375.5 418.5Q348 438 308 438Q269 438 241.0 419.0Q213 400 199 363Q195 353 192 341Z',
  e2: 'M318 -12Q231 -12 167.0 26.5Q103 65 68.0 130.0Q33 195 33 274Q33 356 69.5 420.0Q106 484 168.0 521.0Q230 558 308 558Q373 558 423.0 537.5Q473 517 507.5 480.0Q542 443 560.0 394.5Q578 346 578 289Q578 273 576.5 257.5Q575 242 571 231H189Q191 210 199 192Q214 157 245.0 137.5Q276 118 320 118Q360 118 388.5 134.0Q417 150 433 178L553 121Q537 81 502.5 51.0Q468 21 421.0 4.5Q374 -12 318 -12ZM192 341H419Q418 354 414 366Q403 399 375.5 418.5Q348 438 308 438Q269 438 241.0 419.0Q213 400 199 363Q195 353 192 341Z',
  k: 'M55 0V757H205V349L390 546H575L377 326L574 0H404L265 233L205 167V0Z',
};

/** x offset of each glyph (in wordmark units). */
export const WM_X: Record<WmLetter, number> = { V: -1.477, i: 100.403, r: 131.275, e1: 182.013, e2: 262.953, k: 343.893 };

const LEFT = { r: 138.658, e1: 186.443, e2: 267.383, k: 351.275 } as const;
const V_CX = 46.309;
const V_W = 92.617;
/** Dot: [cx, cy, r] on the "i" (start) and inside the mouth of the "V" (end). */
const DOT0 = [116.376, 11.678, 11.678] as const;
const DOT1 = [46.309, 20.403, 10.744] as const;

export const WM_DOT_END = DOT1;
export const WM_DOT_START = DOT0;

const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (t: number): number => t * t * (3 - 2 * t);
const seg = (p: number, a: number, b: number): number => clamp((p - a) / (b - a));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const WINDOWS = { k: [0, 0.35], e2: [0.05, 0.4], e1: [0.1, 0.45], r: [0.15, 0.5] } as const;
type Sliding = keyof typeof WINDOWS;

export interface WordmarkFrame {
  slide: Record<Sliding, { tx: number; opacity: number }>;
  i: { scaleY: number; opacity: number };
  dot: { cx: number; cy: number; r: number };
  /** viewBox width in wordmark units */
  vbw: number;
  /** settled in the collapsed pose → the dot ring may pulse */
  settled: boolean;
}

export function frameAt(pRaw: number): WordmarkFrame {
  const p = clamp(pRaw);
  const slide = {} as WordmarkFrame['slide'];
  (Object.keys(WINDOWS) as Sliding[]).forEach((n) => {
    const s = seg(p, WINDOWS[n][0], WINDOWS[n][1]);
    slide[n] = { tx: -(LEFT[n] - V_CX + 20) * ease(s), opacity: 1 - seg(s, 0, 0.55) };
  });
  const d = ease(seg(p, 0.3, 0.95));
  return {
    slide,
    i: { scaleY: 1 - ease(seg(p, 0.25, 0.55)), opacity: p >= 0.55 ? 0 : 1 - seg(p, 0.4, 0.55) },
    dot: {
      cx: lerp(DOT0[0], DOT1[0], d),
      cy: lerp(DOT0[1], DOT1[1], d) - 18 * Math.sin(Math.PI * d),
      r: lerp(DOT0[2], DOT1[2], d),
    },
    vbw: p >= 0.95 ? V_W : lerp(WM_W, V_W, ease(seg(p, 0.1, 0.9))),
    settled: p >= 1,
  };
}

/** Rendered width (px) of the full wordmark at a given height. */
export const wordmarkWidth = (height: number): number => Math.round(((height * WM_W) / WM_VB_H) * 10) / 10;
