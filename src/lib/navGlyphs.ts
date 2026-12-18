// src/lib/navGlyphs.ts
//
// Pure data for the header's sub-menu icon set (no React, so it can be unit-tested and reused).
//
// Every glyph is a small engineered illustration drawn on a 32x32 grid with a 2-unit safe margin. Instead of flat
// line icons, each object is built from LIGHT-AWARE LAYERS so it reads as a real, lit object:
//
//   'b'   BODY    main volume, painted with a diagonal gradient (graphic -> text token of the tone)
//   'i'   INK     solid dark shape (screens, bezels, wheels, wells)
//   'm'   MID     solid mid-tone shape (secondary parts, rear faces, side panels)
//   'p'   PAPER   light shape (glass, labels, display panels, cut-outs)
//   'pf'  PAPER-FAINT  translucent light shape (liquid, reflections inside glass)
//   'h'   HIGHLIGHT  soft specular light on top of a body (white, 38%)
//   's'   SHADE   soft occlusion shadow on the far side of a body (black, 16%)
//   'l'   LINE    1.5px ink detail stroke
//   'lt'  LINE-THICK  2.6px ink stroke (handles, rails, cables)
//   'lp'  LINE-PAPER  1.8px light stroke (marks cut into a body)
//   'tp'  THICK-PAPER 2.6px light stroke (bars, pulse lines)
//   'ml'  MID-LINE    2px mid-tone stroke (connectors, water)
//   'd'   DOT     ink round dot (zero-length round-capped stroke)
//   'dp'  DOT-PAPER light round dot
//
// Colour never lives here: NavGlyph resolves every kind to a palette token of the link's tone (accent / cta / info /
// success / warning), so light, dark and high-contrast themes come from src/styles/tokens.generated.css for free.
// Layers are painted back-to-front in array order.

export type GlyphLayerKind = 'b' | 'i' | 'm' | 'p' | 'pf' | 'h' | 's' | 'l' | 'lt' | 'lp' | 'tp' | 'ml' | 'd' | 'dp';
export type GlyphLayer = readonly [kind: GlyphLayerKind, path: string];

export const GLYPH_KINDS: readonly GlyphLayerKind[] = ['b', 'i', 'm', 'p', 'pf', 'h', 's', 'l', 'lt', 'lp', 'tp', 'ml', 'd', 'dp'];

/** Palette families usable as a decorative tone. `danger` is excluded on purpose: red must keep meaning "something is wrong". */
export type NavTone = 'accent' | 'cta' | 'info' | 'success' | 'warning';

// ---------------------------------------------------------------------------------------------- path helpers
// Small deterministic generators (pure maths) for the radially symmetric parts: fan blades and sun rays.
const f = (n: number): string => String(Math.round(n * 100) / 100);

/** A teardrop blade/leaf fanned out from (cx, cy) at `deg` degrees (0 = pointing up). */
const petal = (cx: number, cy: number, deg: number, len: number, w: number): string => {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const q = (x: number, y: number) => `${f(cx + x * c - y * s)} ${f(cy + x * s + y * c)}`;
  return `M${q(0, 0)}C${q(-w, -len * 0.2)} ${q(-w * 1.15, -len * 0.8)} ${q(0, -len)}C${q(w * 1.15, -len * 0.8)} ${q(w, -len * 0.2)} ${q(0, 0)}z`;
};
const blades = (cx: number, cy: number, n: number, len: number, w: number, start = 0): string =>
  Array.from({ length: n }, (_, i) => petal(cx, cy, start + (360 / n) * i, len, w)).join('');

/** `n` straight rays between radius r1 and r2 around (cx, cy). */
const rays = (cx: number, cy: number, r1: number, r2: number, n: number, start = 0): string =>
  Array.from({ length: n }, (_, i) => {
    const a = ((start + (360 / n) * i) * Math.PI) / 180;
    return `M${f(cx + Math.cos(a) * r1)} ${f(cy + Math.sin(a) * r1)}L${f(cx + Math.cos(a) * r2)} ${f(cy + Math.sin(a) * r2)}`;
  }).join('');

export const NAV_GLYPHS = {
  // ------------------------------------------------------------------ Meet Sarah
  // Funnel with a lit rim, a faceted shade side and a qualified lead dropping out of the spout.
  'lead-qualification': [
    ['b', 'M3.5 6c0 1.9 5.9 3.4 12.5 3.4S28.5 7.9 28.5 6L19 17.2v6.1l-6 3.4V17.2z'],
    ['s', 'M16 9.4c6.6 0 12.5-1.5 12.5-3.4L19 17.2v6.1l-3 1.7z'],
    ['m', 'M16 2.6c6.9 0 12.5 1.5 12.5 3.4S22.9 9.4 16 9.4 3.5 7.9 3.5 6 9.1 2.6 16 2.6z'],
    ['i', 'M16 4c4.8 0 8.6.8 9.9 2-1.3 1.2-5.1 2-9.9 2s-8.6-.8-9.9-2C7.4 4.8 11.2 4 16 4z'],
    ['h', 'M6.6 7.7c1.4.7 3.2 1.1 5 1.4l1.8 7.7-1.3-.2z'],
    ['d', 'M16 29.2h.01'],
  ],
  // Message bubble with a glossy top lip and the three typing dots cut into it.
  'sms-text-back': [
    ['b', 'M6 3.5h20A3.5 3.5 0 0 1 29.5 7v11.5a3.5 3.5 0 0 1-3.5 3.5H16.5l-6.8 6v-6H6a3.5 3.5 0 0 1-3.5-3.5V7A3.5 3.5 0 0 1 6 3.5z'],
    ['s', 'M16.5 22h9.5a3.5 3.5 0 0 0 3.5-3.5V7A3.5 3.5 0 0 0 26 3.5H21c4 2 6.5 7 6 14.4-.2 2.2-.9 3.4-2.5 4.1z'],
    ['h', 'M6 3.5h20A3.5 3.5 0 0 1 29.5 7v1.6c-9 1.6-18.5 1.6-27 0V7A3.5 3.5 0 0 1 6 3.5z'],
    ['dp', 'M9.5 13.6h.01M16 13.6h.01M22.5 13.6h.01'],
  ],
  // Two overlapping chat windows: the rear one in a mid-tone, the front one lit.
  'dm-apps': [
    ['m', 'M12.5 2.5h14A3.5 3.5 0 0 1 30 6v9.5a3.5 3.5 0 0 1-3.5 3.5H25v4.2L20 19h-7.5A3.5 3.5 0 0 1 9 15.5V6a3.5 3.5 0 0 1 3.5-3.5z'],
    ['b', 'M5.5 10h14a3.5 3.5 0 0 1 3.5 3.5v8a3.5 3.5 0 0 1-3.5 3.5H13l-5.5 4.5V25H5.5A3.5 3.5 0 0 1 2 21.5v-8A3.5 3.5 0 0 1 5.5 10z'],
    ['h', 'M5.5 10h14a3.5 3.5 0 0 1 3.5 3.5v.6c-7 1.2-14 1.2-21 0v-.6A3.5 3.5 0 0 1 5.5 10z'],
    ['lp', 'M6.5 17.2h9.5M6.5 21h6'],
  ],
  // Headset: padded ear cups, a spring headband and a boom microphone.
  headset: [
    ['lt', 'M6.5 17v-4.2a9.5 9.5 0 0 1 19 0V17'],
    ['b', 'M4.5 15h3.2a1.3 1.3 0 0 1 1.3 1.3v8.4a1.3 1.3 0 0 1-1.3 1.3H6.9a2.9 2.9 0 0 1-2.9-2.9v-5.9A1.9 1.9 0 0 1 4.5 15z'],
    ['b', 'M27.5 15h-3.2a1.3 1.3 0 0 0-1.3 1.3v8.4a1.3 1.3 0 0 0 1.3 1.3h.8a2.9 2.9 0 0 0 2.9-2.9v-5.9a1.9 1.9 0 0 0-.5-1.2z'],
    ['h', 'M4.8 15.2h2.9a.9.9 0 0 1 .9.9v1.4H4z'],
    ['l', 'M27.5 26v.8a3.2 3.2 0 0 1-3.2 3.2H19'],
    ['i', 'M16.4 27.6h3.6a1.4 1.4 0 0 1 1.4 1.4 1.4 1.4 0 0 1-1.4 1.4h-3.6A1.4 1.4 0 0 1 15 29a1.4 1.4 0 0 1 1.4-1.4z'],
  ],
  // Monitor on a stand with a play button on the lit screen.
  'demo-screen': [
    ['i', 'M6 3h20a3 3 0 0 1 3 3v15a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z'],
    ['p', 'M6.6 5.2h18.8a.9.9 0 0 1 .9.9v14a.9.9 0 0 1-.9.9H6.6a.9.9 0 0 1-.9-.9V6.1a.9.9 0 0 1 .9-.9z'],
    ['h', 'M6.6 5.2h10.4L11 21H6.6a.9.9 0 0 1-.9-.9V6.1a.9.9 0 0 1 .9-.9z'],
    ['b', 'M13.4 8.6c0-.8.9-1.3 1.6-.9l6.4 3.9c.6.4.6 1.3 0 1.7L15 16.2c-.7.4-1.6-.1-1.6-.9z'],
    ['m', 'M13.2 24h5.6l1 3.5h-7.6z'],
    ['b', 'M9.5 27.5h13a1.25 1.25 0 0 1 0 2.5h-13a1.25 1.25 0 0 1 0-2.5z'],
  ],
  // Pocket calculator: lit body, light LCD with a digit readout, a key grid and one accent key.
  calculator: [
    ['b', 'M9 2.5h14a3.5 3.5 0 0 1 3.5 3.5v20a3.5 3.5 0 0 1-3.5 3.5H9A3.5 3.5 0 0 1 5.5 26V6A3.5 3.5 0 0 1 9 2.5z'],
    ['s', 'M18 2.5h5A3.5 3.5 0 0 1 26.5 6v20a3.5 3.5 0 0 1-3.5 3.5h-5z'],
    ['p', 'M9.5 6.5h13a1.2 1.2 0 0 1 1.2 1.2v3.6a1.2 1.2 0 0 1-1.2 1.2h-13a1.2 1.2 0 0 1-1.2-1.2V7.7a1.2 1.2 0 0 1 1.2-1.2z'],
    ['l', 'M16.5 9.5h5.2'],
    ['dp', 'M10.6 17h.01M16 17h.01M21.4 17h.01M10.6 22h.01M16 22h.01M10.6 26.4h.01M16 26.4h.01'],
    ['p', 'M20 20.2h2.8a.9.9 0 0 1 .9.9v4.8a.9.9 0 0 1-.9.9H20a.9.9 0 0 1-.9-.9v-4.8a.9.9 0 0 1 .9-.9z'],
  ],
  // Faceted five-point star: lit left half, shaded right half.
  'star-badge': [
    ['b', 'M16 2.8l3.9 8 8.8 1.3-6.4 6.2 1.5 8.8L16 22.9l-7.8 4.2 1.5-8.8-6.4-6.2 8.8-1.3z'],
    ['s', 'M16 2.8l3.9 8 8.8 1.3-6.4 6.2 1.5 8.8L16 22.9z'],
    ['h', 'M16 4.8l-2.9 6-6.6 1 3.2 3.1z'],
    ['pf', 'M16 9.5l1.7 3.5 3.8.6-2.8 2.7.7 3.8-3.4-1.8-3.4 1.8.7-3.8-2.8-2.7 3.8-.6z'],
  ],

  // -------------------------------------------------------------------- Platform
  // Three connected process nodes with routed connectors.
  workflow: [
    ['ml', 'M13 8.5h1.5a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 0 1.5 1.5H19M24 20v3a2.5 2.5 0 0 1-2.5 2.5H13'],
    ['b', 'M5.5 4h5A2.5 2.5 0 0 1 13 6.5v4a2.5 2.5 0 0 1-2.5 2.5h-5A2.5 2.5 0 0 1 3 10.5v-4A2.5 2.5 0 0 1 5.5 4z'],
    ['b', 'M21.5 11h5a2.5 2.5 0 0 1 2.5 2.5v4a2.5 2.5 0 0 1-2.5 2.5h-5a2.5 2.5 0 0 1-2.5-2.5v-4a2.5 2.5 0 0 1 2.5-2.5z'],
    ['b', 'M5.5 21h5a2.5 2.5 0 0 1 2.5 2.5v4a2.5 2.5 0 0 1-2.5 2.5h-5A2.5 2.5 0 0 1 3 27.5v-4A2.5 2.5 0 0 1 5.5 21z'],
    ['h', 'M5.5 4h5A2.5 2.5 0 0 1 13 6.5v.8H3v-.8A2.5 2.5 0 0 1 5.5 4zM21.5 11h5a2.5 2.5 0 0 1 2.5 2.5v.8H19v-.8a2.5 2.5 0 0 1 2.5-2.5zM5.5 21h5a2.5 2.5 0 0 1 2.5 2.5v.8H3v-.8A2.5 2.5 0 0 1 5.5 21z'],
    ['dp', 'M8 9.8h.01M24 16.8h.01M8 26.8h.01'],
  ],
  // Mains plug: two metal prongs, moulded housing and strain-relief cable.
  plug: [
    ['m', 'M10.8 2.5h2.9v8h-2.9zM18.3 2.5h2.9v8h-2.9z'],
    ['b', 'M6 10h20v4.2a10 10 0 0 1-20 0z'],
    ['s', 'M16 10h10v4.2a10 10 0 0 1-10 10z'],
    ['h', 'M7.4 10.6h17.2v2.4c-5.7 1.2-11.5 1.2-17.2 0z'],
    ['i', 'M14 24h4v1.3l.4 4.2h-4.8l.4-4.2z'],
  ],
  // Shop front: scalloped awning, glass window and door.
  storefront: [
    ['m', 'M6 13.5h20V28a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z'],
    ['p', 'M8.5 17h6.5v5.5H8.5z'],
    ['i', 'M18 29V19a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v10z'],
    ['b', 'M4.2 11.2L6.2 4.5A1 1 0 0 1 7.2 3.8h17.6a1 1 0 0 1 1 .7l2 6.7a3.8 3.8 0 0 1-3.7 3.7 3.8 3.8 0 0 1-3.2-1.7 3.8 3.8 0 0 1-6.4 0 3.8 3.8 0 0 1-3.2 1.7 3.8 3.8 0 0 1-3.2-1.7 3.8 3.8 0 0 1-3.2 1.7 3.8 3.8 0 0 1-3.7-3.7z'],
    ['p', 'M11.2 3.8h3.2l-.6 9.6a3.8 3.8 0 0 1-2.2 1.2zM17.6 3.8h3.2l1 10.8a3.8 3.8 0 0 1-2.4-1.2z'],
    ['h', 'M7.2 3.8h17.6a1 1 0 0 1 1 .7l.6 2H5.6l.6-2a1 1 0 0 1 1-.7z'],
  ],
  // Rocket: lit fuselage, shaded flank, porthole, swept fins and an exhaust flame.
  rocket: [
    ['m', 'M10 15.4L5 20.6v6l5.6-3.2zM22 15.4l5 5.2v6l-5.6-3.2z'],
    ['p', 'M12.5 24.5h7L16 30.5z'],
    ['b', 'M16 1.8c4.6 3.2 7 7.8 7 12.9 0 2.7-.7 5-1.8 6.8H10.8C9.7 19.7 9 17.4 9 14.7c0-5.1 2.4-9.7 7-12.9z'],
    ['s', 'M16 1.8c4.6 3.2 7 7.8 7 12.9 0 2.7-.7 5-1.8 6.8H16z'],
    ['h', 'M16 3.6c-2.9 2.3-4.4 5.4-4.6 8.8l1.6.5c.3-3.4 1.4-6 3-9.3z'],
    ['p', 'M16 8.4a3 3 0 1 1 0 6 3 3 0 0 1 0-6z'],
    ['l', 'M16 8.4a3 3 0 1 1 0 6 3 3 0 0 1 0-6z'],
    ['m', 'M11 21.5h10v2.6H11z'],
  ],
  // Open book: lit left page, shaded right page, cover edge and text lines.
  'book-open': [
    ['m', 'M2.5 7.6V26c5.7-.4 10 .4 13.5 3 3.5-2.6 7.8-3.4 13.5-3V7.6z'],
    ['b', 'M16 7.2C13.2 5 9 4.3 3.8 4.6v19.2c5.3-.3 9.4.5 12.2 2.8z'],
    ['b', 'M16 7.2c2.8-2.2 7-2.9 12.2-2.6v19.2c-5.3-.3-9.4.5-12.2 2.8z'],
    ['s', 'M16 7.2c2.8-2.2 7-2.9 12.2-2.6v19.2c-5.3-.3-9.4.5-12.2 2.8z'],
    ['h', 'M3.8 4.6C9 4.3 13.2 5 16 7.2v2.2C13 7.6 9 7 3.8 7.4z'],
    ['lp', 'M7 11.6c2.6-.2 4.9.3 6.5 1.3M7 15.4c2.6-.2 4.9.3 6.5 1.3M19 12.9c1.6-1 3.9-1.5 6.5-1.3M19 16.7c1.6-1 3.9-1.5 6.5-1.3'],
  ],
  // Code window: title bar with traffic-light dots and a pair of curly braces.
  braces: [
    ['b', 'M5.5 3.5h21A2.5 2.5 0 0 1 29 6v20a2.5 2.5 0 0 1-2.5 2.5h-21A2.5 2.5 0 0 1 3 26V6a2.5 2.5 0 0 1 2.5-2.5z'],
    ['s', 'M3 6a2.5 2.5 0 0 1 2.5-2.5h21A2.5 2.5 0 0 1 29 6v3.5H3z'],
    ['dp', 'M6.6 6.5h.01M9.6 6.5h.01M12.6 6.5h.01'],
    ['lp', 'M13.2 13.2c-1.9 0-2.6.9-2.6 2.5v.6c0 1-.5 1.6-1.6 1.8 1.1.2 1.6.8 1.6 1.8v.6c0 1.6.7 2.5 2.6 2.5M18.8 13.2c1.9 0 2.6.9 2.6 2.5v.6c0 1 .5 1.6 1.6 1.8-1.1.2-1.6.8-1.6 1.8v.6c0 1.6-.7 2.5-2.6 2.5'],
    ['dp', 'M16 19h.01'],
  ],
  // Terminal: dark screen with a light prompt chevron, cursor and a glass sheen.
  terminal: [
    ['i', 'M6 3.5h20A3 3 0 0 1 29 6.5v19a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-19a3 3 0 0 1 3-3z'],
    ['m', 'M6 3.5h20A3 3 0 0 1 29 6.5V10H3V6.5a3 3 0 0 1 3-3z'],
    ['dp', 'M6.4 6.8h.01M9.4 6.8h.01M12.4 6.8h.01'],
    ['lp', 'M8.6 15l4.4 3.6-4.4 3.6M15.5 23h6'],
    ['h', 'M6 3.5h8.5L8 28.5H6a3 3 0 0 1-3-3v-19a3 3 0 0 1 3-3z'],
  ],
  // Erlenmeyer flask: glass body, liquid level with a meniscus, bubbles and a rim.
  flask: [
    ['p', 'M12.6 3.5h6.8V12l7.3 12.3a3 3 0 0 1-2.6 4.5H7.9a3 3 0 0 1-2.6-4.5L12.6 12z'],
    ['b', 'M9.7 19.3c2.2 1.3 4.2 1.3 6.3 0s4.1-1.3 6.3 0l4.4 5a3 3 0 0 1-2.4 4.5H7.7a3 3 0 0 1-2.4-4.5z'],
    ['s', 'M16 19.3c2.2-1.3 4.1-1.3 6.3 0l4.4 5a3 3 0 0 1-2.4 4.5H16z'],
    ['l', 'M12.6 3.5h6.8V12l7.3 12.3a3 3 0 0 1-2.6 4.5H7.9a3 3 0 0 1-2.6-4.5L12.6 12z'],
    ['i', 'M11 2.2h10a.8.8 0 0 1 0 1.6H11a.8.8 0 0 1 0-1.6z'],
    ['dp', 'M13.2 24.2h.01M17.6 22.6h.01M19.4 26h.01'],
    ['h', 'M14 5.5v6.8L8.5 22.5'],
  ],
  // Clock with a counter-clockwise history arrow.
  'clock-back': [
    ['b', 'M16 6.6a9.4 9.4 0 1 1 0 18.8 9.4 9.4 0 0 1 0-18.8z'],
    ['s', 'M16 6.6a9.4 9.4 0 0 1 0 18.8z'],
    ['p', 'M16 9a7 7 0 1 1 0 14 7 7 0 0 1 0-14z'],
    ['l', 'M16 12.2V16l3 2.2'],
    ['d', 'M16 16h.01'],
    ['h', 'M9.4 10.6A8 8 0 0 1 16 7.6'],
    ['lt', 'M3.6 12.3A12.9 12.9 0 1 0 8 5.9M13 6.1L8 5.9 9 1'],
  ],
  // Shield: lit left, shaded right, with a check mark cut into it.
  'shield-check': [
    ['b', 'M16 2.5l10.5 3.9v8c0 6.4-4.4 11-10.5 13.6C9.9 25.4 5.5 20.8 5.5 14.4v-8z'],
    ['s', 'M16 2.5l10.5 3.9v8c0 6.4-4.4 11-10.5 13.6z'],
    ['h', 'M16 4.6L7.6 7.7v6.7c0 1.7.3 3.3.9 4.7C11 17 14 11 16 4.6z'],
    ['tp', 'M10.8 14.8l3.7 3.8 6.8-7.4'],
  ],
  // Padlock: steel shackle, lit body and a keyhole.
  lock: [
    ['lt', 'M10.5 14V9.8a5.5 5.5 0 0 1 11 0V14'],
    ['b', 'M7 13.5h18a2.5 2.5 0 0 1 2.5 2.5v10.5A2.5 2.5 0 0 1 25 29H7a2.5 2.5 0 0 1-2.5-2.5V16A2.5 2.5 0 0 1 7 13.5z'],
    ['s', 'M16 13.5h9a2.5 2.5 0 0 1 2.5 2.5v10.5A2.5 2.5 0 0 1 25 29h-9z'],
    ['h', 'M7 13.5h18a2.5 2.5 0 0 1 2.5 2.5v.8c-7.7 1.2-15.3 1.2-23 0V16A2.5 2.5 0 0 1 7 13.5z'],
    ['p', 'M16 18.2a2.5 2.5 0 0 1 1.3 4.6l.6 3.2h-3.8l.6-3.2a2.5 2.5 0 0 1 1.3-4.6z'],
  ],
  // Office tower with a side block, lit window grid and an entrance.
  building: [
    ['m', 'M20 11.5h4.5A2.5 2.5 0 0 1 27 14v15h-7z'],
    ['b', 'M6 29V5a2.5 2.5 0 0 1 2.5-2.5h9A2.5 2.5 0 0 1 20 5v24z'],
    ['s', 'M14 2.5h3.5A2.5 2.5 0 0 1 20 5v24h-6z'],
    ['h', 'M8.5 2.5h3.2L9 29H6V5a2.5 2.5 0 0 1 2.5-2.5z'],
    ['dp', 'M10 7.5h.01M15 7.5h.01M10 12h.01M15 12h.01M10 16.5h.01M15 16.5h.01M10 21h.01M15 21h.01M23.5 17h.01M23.5 21.5h.01'],
    ['i', 'M11 29v-4.2a2 2 0 0 1 2-2h0a2 2 0 0 1 2 2V29z'],
    ['l', 'M3.5 29.5h25'],
  ],

  // ------------------------------------------------------------------- Resources
  // Newspaper: folded sheets, masthead block and column rules.
  newspaper: [
    ['m', 'M22.5 10h3.5a2.5 2.5 0 0 1 2.5 2.5V25a3 3 0 0 1-3 3h-1.5a3 3 0 0 1-1.5-2.6z'],
    ['b', 'M5.5 4.5A1.5 1.5 0 0 1 7 3h14.5A1.5 1.5 0 0 1 23 4.5v20.9A2.6 2.6 0 0 0 25.6 28H8a3.5 3.5 0 0 1-3.5-3.5z'],
    ['s', 'M16 3h5.5A1.5 1.5 0 0 1 23 4.5v20.9A2.6 2.6 0 0 0 25.6 28H16z'],
    ['p', 'M8.5 7h11v5.2h-11z'],
    ['lp', 'M8.5 16.4h11M8.5 20h11M8.5 23.6h6'],
  ],
  // Studio microphone: grille capsule, cradle, stem and base.
  microphone: [
    ['l', 'M7.5 14.5a8.5 8.5 0 0 0 17 0'],
    ['lt', 'M16 23v4.5M11 28.5h10'],
    ['b', 'M16 2.5a5.2 5.2 0 0 1 5.2 5.2v7.1a5.2 5.2 0 0 1-10.4 0V7.7A5.2 5.2 0 0 1 16 2.5z'],
    ['s', 'M16 2.5a5.2 5.2 0 0 1 5.2 5.2v7.1a5.2 5.2 0 0 1-5.2 5.2z'],
    ['lp', 'M11.4 8.2h9.2M11.2 11.4h9.6M11.4 14.6h9.2'],
    ['h', 'M12.9 6.4c.2-1.4 1.2-2.5 2.5-2.9'],
  ],
  // Mortarboard: lit board, shaded underside, tassel.
  'grad-cap': [
    ['m', 'M8 14.2v6.6c0 2.2 3.6 4.2 8 4.2s8-2 8-4.2v-6.6l-8 4z'],
    ['b', 'M16 4.5L1.8 11.6 16 18.7l14.2-7.1z'],
    ['s', 'M16 11.6l14.2 0L16 18.7z'],
    ['h', 'M16 4.5L5.4 9.8 16 12.2z'],
    ['lt', 'M27.5 13v7.2'],
    ['d', 'M27.5 22.6h.01'],
  ],
  // Reference book with a bound spine, page block and a capital A.
  glossary: [
    ['b', 'M9 2.5h16a2 2 0 0 1 2 2V24H10a3.5 3.5 0 0 0-3.5 3.5V5A2.5 2.5 0 0 1 9 2.5z'],
    ['s', 'M9 2.5h3.5v21.5H10a3.5 3.5 0 0 0-3.5 3.5V5A2.5 2.5 0 0 1 9 2.5z'],
    ['p', 'M10.4 25.2H27v3.6H10.4a1.8 1.8 0 0 1 0-3.6z'],
    ['lp', 'M14 18.5L18.2 7.8l4.2 10.7M15.5 14.8h5.4'],
    ['h', 'M25 2.5a2 2 0 0 1 2 2V8c-3-1.2-6-1.2-9 0V2.5z'],
  ],
  // Camcorder: lit body, side lens barrel, tally light.
  video: [
    ['b', 'M6.5 5.5h12A3.5 3.5 0 0 1 22 9v14a3.5 3.5 0 0 1-3.5 3.5h-12A3.5 3.5 0 0 1 3 23V9a3.5 3.5 0 0 1 3.5-3.5z'],
    ['m', 'M22 13.2l6.2-4.1a.9.9 0 0 1 1.4.7v12.4a.9.9 0 0 1-1.4.7L22 18.8z'],
    ['s', 'M12.5 5.5h6A3.5 3.5 0 0 1 22 9v14a3.5 3.5 0 0 1-3.5 3.5h-6z'],
    ['h', 'M6.5 5.5h12A3.5 3.5 0 0 1 22 9v1.2c-6.3 1.3-12.7 1.3-19 0V9a3.5 3.5 0 0 1 3.5-3.5z'],
    ['p', 'M12.5 14.2a4 4 0 1 1 0 8 4 4 0 0 1 0-8z'],
    ['i', 'M12.5 16.4a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6z'],
  ],
  // Case-study report: folded corner and a bar chart printed on the page.
  'case-study': [
    ['b', 'M8.5 2.5H19l8 8V26a3.5 3.5 0 0 1-3.5 3.5h-15A3.5 3.5 0 0 1 5 26V6a3.5 3.5 0 0 1 3.5-3.5z'],
    ['s', 'M16 2.5h3l8 8V26a3.5 3.5 0 0 1-3.5 3.5H16z'],
    ['p', 'M19 2.5v5a3 3 0 0 0 3 3h5z'],
    ['tp', 'M10.5 24.5v-4M15.5 24.5v-8M20.5 24.5v-5.5'],
    ['lp', 'M10 13.5h6'],
  ],
  // Growth chart card: area fill, trend line, arrow head.
  'trend-up': [
    ['b', 'M7 3.5h18A3.5 3.5 0 0 1 28.5 7v18a3.5 3.5 0 0 1-3.5 3.5H7A3.5 3.5 0 0 1 3.5 25V7A3.5 3.5 0 0 1 7 3.5z'],
    ['s', 'M16 3.5h9A3.5 3.5 0 0 1 28.5 7v18a3.5 3.5 0 0 1-3.5 3.5h-9z'],
    ['pf', 'M7.5 23l5.5-6 4 3.8 7.5-8.6V25H7.5z'],
    ['tp', 'M7.5 23l5.5-6 4 3.8 7.5-8.6'],
    ['lp', 'M20 11.2h4.5v4.5'],
  ],
  // Testimonial quote marks on a lit card.
  quote: [
    ['m', 'M6 4.5h20A3.5 3.5 0 0 1 29.5 8v13a3.5 3.5 0 0 1-3.5 3.5h-6.5L14 29.5v-5H6A3.5 3.5 0 0 1 2.5 21V8A3.5 3.5 0 0 1 6 4.5z'],
    ['b', 'M6 3h20a3.5 3.5 0 0 1 3.5 3.5v13A3.5 3.5 0 0 1 26 23h-6.5L14 28v-5H6a3.5 3.5 0 0 1-3.5-3.5v-13A3.5 3.5 0 0 1 6 3z'],
    ['p', 'M7.5 15.2c0-3.8 1.9-6 5.2-6.6v2.2c-1.5.4-2.3 1.4-2.4 2.8h2.4v5.2H7.5zM17 15.2c0-3.8 1.9-6 5.2-6.6v2.2c-1.5.4-2.3 1.4-2.4 2.8h2.4v5.2H17z'],
  ],
  // Lifebuoy: ring with four bands, shaded inner wall.
  lifebuoy: [
    ['b', 'M16 3.5a12.5 12.5 0 1 1 0 25 12.5 12.5 0 0 1 0-25zM16 10.4a5.6 5.6 0 1 0 0 11.2 5.6 5.6 0 0 0 0-11.2z'],
    ['p', 'M13.74 10.48L9.15 5.89 5.89 9.15l4.59 4.59zM18.26 10.48l4.59-4.59 3.26 3.26-4.59 4.59zM13.74 21.52l-4.59 4.59-3.26-3.26 4.59-4.59zM18.26 21.52l4.59 4.59 3.26-3.26-4.59-4.59z'],
    ['s', 'M16 28.5a12.5 12.5 0 0 0 12.5-12.5h-6.9a5.6 5.6 0 0 1-5.6 5.6z'],
    ['h', 'M5.2 12.6A12.5 12.5 0 0 1 16 3.5v1.6a11 11 0 0 0-9.4 7z'],
  ],
  // Help bubble with a question mark cut into it.
  'faq-bubble': [
    ['b', 'M6 3.5h20A3.5 3.5 0 0 1 29.5 7v11.5a3.5 3.5 0 0 1-3.5 3.5H16.5l-6.8 6v-6H6a3.5 3.5 0 0 1-3.5-3.5V7A3.5 3.5 0 0 1 6 3.5z'],
    ['s', 'M16.5 22h9.5a3.5 3.5 0 0 0 3.5-3.5V7A3.5 3.5 0 0 0 26 3.5H21c4 2 6.5 7 6 14.4-.2 2.2-.9 3.4-2.5 4.1z'],
    ['h', 'M6 3.5h20A3.5 3.5 0 0 1 29.5 7v1.6c-9 1.6-18.5 1.6-27 0V7A3.5 3.5 0 0 1 6 3.5z'],
    ['tp', 'M12.6 10.6a3.6 3.6 0 0 1 6.9 1.2c0 2.3-3.5 2.6-3.5 5'],
    ['dp', 'M16 19.4h.01'],
  ],
  // Community: one person in front, two behind.
  people: [
    ['m', 'M2 25.5a6.2 6.2 0 0 1 11.6-3.1v3.1zM30 25.5a6.2 6.2 0 0 0-11.6-3.1v3.1z'],
    ['m', 'M6.6 11.2a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4zM25.4 11.2a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4z'],
    ['b', 'M16 5.5a4.8 4.8 0 1 1 0 9.6 4.8 4.8 0 0 1 0-9.6z'],
    ['b', 'M6.8 28.5a9.2 9.2 0 0 1 18.4 0z'],
    ['s', 'M16 19.3a9.2 9.2 0 0 1 9.2 9.2H16zM16 5.5a4.8 4.8 0 0 1 0 9.6z'],
    ['h', 'M12.4 8.2a3.6 3.6 0 0 1 2.4-1.5'],
  ],
  // Price/version tag with a punched hole and a string.
  'release-tag': [
    ['b', 'M3.5 6.8A2.8 2.8 0 0 1 6.3 4h8.1a3.4 3.4 0 0 1 2.4 1l10.6 10.6a3.4 3.4 0 0 1 0 4.8l-7.6 7.6a3.4 3.4 0 0 1-4.8 0L4.5 16.9a3.4 3.4 0 0 1-1-2.4z'],
    ['s', 'M16.8 5L27.4 15.6a3.4 3.4 0 0 1 0 4.8l-7.6 7.6a3.4 3.4 0 0 1-4.8 0z'],
    ['h', 'M6.3 4h8.1a3.4 3.4 0 0 1 2.4 1l1.5 1.5C13.6 8 8.5 8 3.5 6.8A2.8 2.8 0 0 1 6.3 4z'],
    ['p', 'M10 7.6a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8z'],
    ['lp', 'M14.5 14.5l6 6'],
  ],
  // Status monitor with a live ECG pulse line.
  'status-pulse': [
    ['b', 'M6 3.5h20A3 3 0 0 1 29 6.5v19a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-19a3 3 0 0 1 3-3z'],
    ['s', 'M16 3.5h10a3 3 0 0 1 3 3v19a3 3 0 0 1-3 3H16z'],
    ['h', 'M6 3.5h20A3 3 0 0 1 29 6.5v1.3c-8.7 1.5-17.3 1.5-26 0V6.5a3 3 0 0 1 3-3z'],
    ['tp', 'M6.5 18h5l2.6-6.5 4.2 11.5 2.9-5H26'],
    ['dp', 'M26.5 12.4h.01'],
  ],

  // --------------------------------------------------------------------- Compare
  // Comparison matrix with a header band, two columns and tick marks.
  matrix: [
    ['b', 'M6 3.5h20A3 3 0 0 1 29 6.5v19a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-19a3 3 0 0 1 3-3z'],
    ['s', 'M3 6.5a3 3 0 0 1 3-3h20a3 3 0 0 1 3 3V12H3z'],
    ['lp', 'M13 12v16.5M3 20.2h26'],
    ['tp', 'M6.6 16.2h3.6M6.6 24.4h3.6'],
    ['lp', 'M17.6 16.4l2.2 2.2 4.4-4.6M17.6 24.6l2.2 2.2 4.4-4.6'],
    ['dp', 'M7 7.8h.01M18 7.8h.01M24 7.8h.01'],
  ],
  // Swap: two opposed arrows with lit and shaded bodies.
  swap: [
    ['b', 'M4 9h15.5V4.2a.7.7 0 0 1 1.2-.5l8.6 7.2a.9.9 0 0 1 0 1.4l-8.6 7.2a.7.7 0 0 1-1.2-.5V14H4a1.5 1.5 0 0 1-1.5-1.5v-2A1.5 1.5 0 0 1 4 9z'],
    ['m', 'M28 23H12.5v-4.8a.7.7 0 0 0-1.2-.5l-8.6 7.2a.9.9 0 0 0 0 1.4l8.6 7.2a.7.7 0 0 0 1.2-.5V28H28a1.5 1.5 0 0 0 1.5-1.5v-2A1.5 1.5 0 0 0 28 23z'],
    ['h', 'M4 9h15.5v2.1H2.5v-.6A1.5 1.5 0 0 1 4 9z'],
    ['s', 'M12.5 28H28a1.5 1.5 0 0 0 1.5-1.5V25H12.5z'],
  ],
  // Toolbox: lit body, darker lid band, steel handle and a latch.
  toolbox: [
    ['lt', 'M11 10V7.2A2.2 2.2 0 0 1 13.2 5h5.6A2.2 2.2 0 0 1 21 7.2V10'],
    ['b', 'M6 9.5h20a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-13a3 3 0 0 1 3-3z'],
    ['s', 'M3 12.5a3 3 0 0 1 3-3h20a3 3 0 0 1 3 3v4.5H3z'],
    ['h', 'M6 9.5h20a3 3 0 0 1 3 3v.6H3v-.6a3 3 0 0 1 3-3z'],
    ['p', 'M13.5 14.5h5a1.2 1.2 0 0 1 1.2 1.2v3.6a1.2 1.2 0 0 1-1.2 1.2h-5a1.2 1.2 0 0 1-1.2-1.2v-3.6a1.2 1.2 0 0 1 1.2-1.2z'],
    ['l', 'M3 17h9.3M19.7 17H29'],
  ],
  // Voice analyser: sound-wave bars on a lit panel.
  'voice-wave': [
    ['b', 'M7 4.5h18a4 4 0 0 1 4 4v15a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4v-15a4 4 0 0 1 4-4z'],
    ['s', 'M16 4.5h9a4 4 0 0 1 4 4v15a4 4 0 0 1-4 4h-9z'],
    ['h', 'M7 4.5h18a4 4 0 0 1 4 4v1.2c-8.7 1.7-17.3 1.7-26 0V8.5a4 4 0 0 1 4-4z'],
    ['tp', 'M8 14.4v3.2M12 11.6v8.8M16 8.6v14.8M20 11.6v8.8M24 14.4v3.2'],
  ],

  // ------------------------------------------------------------------ Industries
  // HVAC condenser: louvred case, dark fan well with a five-blade fan.
  hvac: [
    ['b', 'M6.5 3h19A3.5 3.5 0 0 1 29 6.5v19a3.5 3.5 0 0 1-3.5 3.5h-19A3.5 3.5 0 0 1 3 25.5v-19A3.5 3.5 0 0 1 6.5 3z'],
    ['s', 'M16 3h9.5A3.5 3.5 0 0 1 29 6.5v19a3.5 3.5 0 0 1-3.5 3.5H16z'],
    ['i', 'M16 7.2a9.2 9.2 0 1 1 0 18.4 9.2 9.2 0 0 1 0-18.4z'],
    ['p', blades(16, 16.4, 5, 8, 2.4, -10)],
    ['m', 'M16 14.2a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z'],
    ['h', 'M6.5 3h19A3.5 3.5 0 0 1 29 6.5v.4c-8.7 1.3-17.3 1.3-26 0v-.4A3.5 3.5 0 0 1 6.5 3z'],
  ],
  // Water drop landing on a ripple, with a glass highlight.
  plumbing: [
    ['ml', 'M5.5 28.2c3.3-1.6 6.6-1.6 10.5 0s7.2 1.6 10.5 0'],
    ['b', 'M16 2.5s9 9.4 9 15.4a9 9 0 0 1-18 0c0-6 9-15.4 9-15.4z'],
    ['s', 'M16 2.5s9 9.4 9 15.4a9 9 0 0 1-9 9z'],
    ['pf', 'M16 6.8s5.4 6 5.4 10.6a5.4 5.4 0 0 1-10.8 0C10.6 12.8 16 6.8 16 6.8z'],
    ['lp', 'M10.8 18.2a5.2 5.2 0 0 0 3.2 4.6'],
    ['h', 'M11.6 11.6c.9-1.4 1.8-2.6 2.8-3.8l.6.6c-1.2 1.4-2.1 2.8-2.8 4.4z'],
  ],
  // House: shingled roof with chimney, walls, door and window.
  roofing: [
    ['m', 'M6 15.5V28a1 1 0 0 0 1 1h18a1 1 0 0 0 1-1V15.5L16 7z'],
    ['i', 'M22.2 6h3.6v7.4l-3.6-3.2z'],
    ['p', 'M8.8 18.5h5v4.2h-5z'],
    ['i', 'M18 29v-7.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V29z'],
    ['b', 'M1.8 16.4L16 3.6l14.2 12.8-2.3 2.6L16 8.4 4.1 19z'],
    ['s', 'M16 3.6l14.2 12.8-2.3 2.6L16 8.4z'],
    ['h', 'M1.8 16.4L16 3.6v2.2L4 16.6z'],
  ],
  // Lightning bolt on a soft glow disc.
  electrical: [
    ['pf', 'M16 3.5a12.5 12.5 0 1 1 0 25 12.5 12.5 0 0 1 0-25z'],
    ['b', 'M18.6 2.6L7 17.6h7.4L12.3 29.4 25 13.2h-7.2z'],
    ['s', 'M18.6 2.6L17.8 13.2H25L12.3 29.4l2.1-11.8h-0.9z'],
    ['h', 'M18.4 4.6L9.8 15.8h3.6z'],
  ],
  // Flame: outer fire, bright inner flame, ember.
  restoration: [
    ['b', 'M16.4 2.4c.9 4.7 6 7 7.8 12.2 1.7 4.8-.2 10.2-4.7 12.7a10.4 10.4 0 0 1-11-.2C4.2 23.4 4 17 8.4 12.1c1.6-1.8 2.4-3.4 2.6-5.5 3.2 1 4.7-1.7 5.4-4.2z'],
    ['s', 'M16.4 2.4c.9 4.7 6 7 7.8 12.2 1.7 4.8-.2 10.2-4.7 12.7a10.4 10.4 0 0 1-3.5 1.3c5.5-4.5 4.8-10 1.8-14.2-1.4-2-1.3-5.2-1.4-12z'],
    ['p', 'M16 28.2c-3.4 0-6-2.4-6-5.6 0-3 2.4-4.9 4-8.2.7 2.1 1.9 3 3 4.4 1.7 2.1 2.9 3.2 2.9 5 0 2.5-1.9 4.4-3.9 4.4z'],
    ['b', 'M16 28.2c-2-.4-3.2-1.8-3.2-3.6 0-1.8 1.4-2.8 3.2-5 1.8 2.2 3.2 3.2 3.2 5 0 1.8-1.2 3.2-3.2 3.6z'],
  ],
  // Key: lit bow with a hole, diagonal blade with cut teeth.
  locksmith: [
    ['b', 'M11.23 13.77L13.77 11.23 28.27 25.73 25.73 28.27zM18.23 20.77L21.23 23.77 18.68 26.32 15.68 23.32zM22.73 25.27L25.73 28.27 23.18 30.82 20.18 27.82z'],
    ['b', 'M9 2.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM9 6.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z'],
    ['s', 'M9 15.5a6.5 6.5 0 0 0 6.5-6.5h-3.7A2.8 2.8 0 0 1 9 11.8zM20.5 20.5L25.7 25.7 28.3 25.7 23 20.5z'],
    ['h', 'M4.6 6.4A6.5 6.5 0 0 1 9 2.5V4.2A4.8 4.8 0 0 0 6.2 7z'],
  ],
  // Beetle: head with antennae, shell with a seam, spots and six legs.
  'pest-control': [
    ['l', 'M13.8 6.2L11 2.6M18.2 6.2L21 2.6M9.6 14.6L4 11.8M9.2 19.4H3M9.8 24L4.4 27.4M22.4 14.6L28 11.8M22.8 19.4H29M22.2 24l5.4 3.4'],
    ['i', 'M16 3.8a3.4 3.4 0 0 1 3.4 3.4v1H12.6v-1A3.4 3.4 0 0 1 16 3.8z'],
    ['b', 'M16 8a7 10 0 1 1 0 20 7 10 0 0 1 0-20z'],
    ['s', 'M16 8a7 10 0 0 1 0 20z'],
    ['lp', 'M16 10.5V27'],
    ['dp', 'M12.4 15h.01M19.6 15h.01M12 20.4h.01M20 20.4h.01M12.8 25h.01M19.2 25h.01'],
    ['h', 'M11.2 13c.4-1.7 1.2-3 2.4-4.1'],
  ],
  // Leaf pair with veins, on a soil line.
  'lawn-care': [
    ['m', 'M3.5 13.6c4.6-.6 8 1.1 9.6 5.2-4.6.6-8.4-1-9.6-5.2z'],
    ['b', 'M28 3.5C15.5 4 6.5 10.8 6.5 20.5c0 1.6.3 3 .8 4.2C17.5 24.2 28 18.4 28 3.5z'],
    ['s', 'M28 3.5c0 14.9-10.5 20.7-20.7 21.2 7.2 1 13.6-.8 17.6-5.6C28.8 15.6 28.6 9.8 28 3.5z'],
    ['lp', 'M8 27L21 13.4M13.4 20.6l-.2-5.4M17.6 16.2l4.4.2'],
    ['l', 'M3 28.5h26'],
    ['h', 'M26 5.8C16 7 9.6 12 8.4 18.2c1.2-5.6 7-10.7 17.6-12.4z'],
  ],
  // Sparkles: one large faceted spark and two satellites.
  cleaning: [
    ['b', 'M12.6 3l2.8 8.4 8.4 2.8-8.4 2.8-2.8 8.4-2.8-8.4-8.4-2.8 8.4-2.8z'],
    ['s', 'M12.6 3l2.8 8.4 8.4 2.8-8.4 2.8-2.8 8.4z'],
    ['h', 'M12.6 5.4L10.8 11l-5.6 1.8z'],
    ['m', 'M25 2.8l1.3 3.9 3.9 1.3-3.9 1.3L25 13.2l-1.3-3.9L19.8 8l3.9-1.3z'],
    ['m', 'M24.4 18.6l1.1 3.3 3.3 1.1-3.3 1.1-1.1 3.3-1.1-3.3-3.3-1.1 3.3-1.1z'],
  ],
  // Pool: handrail ladder entering rippling water.
  'pool-service': [
    ['lt', 'M10.5 21V7.6a3.6 3.6 0 0 1 7.2 0V21'],
    ['l', 'M10.5 12.2h7.2M10.5 16.8h7.2'],
    ['b', 'M2.5 19.2c2.6-2 5.2-2 7.8 0s5.2 2 7.8 0 5.2-2 7.8 0 3.4 1.4 3.6 1.4V26a3.5 3.5 0 0 1-3.5 3.5H6A3.5 3.5 0 0 1 2.5 26z'],
    ['s', 'M2.5 24c2.6-1.6 5.2-1.6 7.8 0s5.2 1.6 7.8 0 5.2-1.6 7.8 0 3.4 1.2 3.6 1.2V26a3.5 3.5 0 0 1-3.5 3.5H6A3.5 3.5 0 0 1 2.5 26z'],
    ['lp', 'M5.6 23.4c1.6-.8 3.2-.8 4.8 0M13.8 25.6c1.6-.8 3.2-.8 4.8 0M21.8 23.4c1.6-.8 3.2-.8 4.8 0'],
  ],
  // Front-loading washer: control panel, dial, glass door with a reflection.
  'appliance-repair': [
    ['b', 'M8 2.5h16A2.5 2.5 0 0 1 26.5 5v22a2.5 2.5 0 0 1-2.5 2.5H8A2.5 2.5 0 0 1 5.5 27V5A2.5 2.5 0 0 1 8 2.5z'],
    ['s', 'M16 2.5h8A2.5 2.5 0 0 1 26.5 5v22a2.5 2.5 0 0 1-2.5 2.5h-8z'],
    ['m', 'M5.5 5A2.5 2.5 0 0 1 8 2.5h16A2.5 2.5 0 0 1 26.5 5v4.5h-21z'],
    ['p', 'M9.6 6a1 1 0 1 1 0 2 1 1 0 0 1 0-2zM13 6a1 1 0 1 1 0 2 1 1 0 0 1 0-2z'],
    ['p', 'M22 5.4a2 2 0 1 1 0 4 2 2 0 0 1 0-4z'],
    ['i', 'M16 12a7.8 7.8 0 1 1 0 15.6A7.8 7.8 0 0 1 16 12z'],
    ['m', 'M16 13.8a6 6 0 1 1 0 12 6 6 0 0 1 0-12z'],
    ['i', 'M16 15.6a4.2 4.2 0 1 1 0 8.4 4.2 4.2 0 0 1 0-8.4z'],
    ['pf', 'M11.9 20.6c1.3 0 2-.8 3.1-.8 1.4 0 1.8.9 3.1.9.8 0 1.4-.3 2-.7a4.2 4.2 0 0 1-8.3.5z'],
    ['h', 'M11.4 17.4a5.2 5.2 0 0 1 3.4-2.4l.4 1.2a4 4 0 0 0-2.7 1.9z'],
  ],
  // Solar array: tilted panel with cell grid, mounted under a sun with rays.
  solar: [
    ['ml', rays(16, 8, 5.4, 7.4, 8, 0)],
    ['m', 'M16 4.4a3.6 3.6 0 1 1 0 7.2 3.6 3.6 0 0 1 0-7.2z'],
    ['b', 'M7 15.5h18l4.4 12.5H2.6z'],
    ['s', 'M16 15.5h9l4.4 12.5H16z'],
    ['lp', 'M13 15.5l-1.4 12.5M19 15.5l1.4 12.5M5 21.6h22'],
    ['h', 'M7 15.5h6l-2.6 4.2H5.7z'],
  ],
  // Paint roller: loaded roller, frame arm and handle.
  painting: [
    ['m', 'M14.4 19.6h3.2v8.4a1.6 1.6 0 0 1-3.2 0z'],
    ['lt', 'M27 8h1.4A1.6 1.6 0 0 1 30 9.6V14a1.6 1.6 0 0 1-1.6 1.6H16V19'],
    ['b', 'M6 3.5h18a2.5 2.5 0 0 1 2.5 2.5v6a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 12V6A2.5 2.5 0 0 1 6 3.5z'],
    ['s', 'M14.5 3.5H24A2.5 2.5 0 0 1 26.5 6v6a2.5 2.5 0 0 1-2.5 2.5h-9.5z'],
    ['h', 'M6 3.5h18a2.5 2.5 0 0 1 2.5 2.5v.8c-7.6 1.3-15.4 1.3-23 0V6A2.5 2.5 0 0 1 6 3.5z'],
    ['p', 'M8 20.5c-.1 1.4 1 1.7 1 3.2a1.2 1.2 0 0 1-2.4 0c0-1.5 1.2-1.8 1.4-3.2z'],
  ],

  // -------------------------------------------------------------------- Fallback
  // ------------------------------------------------------------------ Top-level menu rows
  // Three stacked slabs (lit top plane, clay middle, light base): the platform's layers.
  layers: [
    ['b', 'M16 3l13 6.5-13 6.5L3 9.5z'],
    ['s', 'M16 3l13 6.5-13 6.5z'],
    ['h', 'M16 5l8.5 4.25L16 13.5 7.5 9.25z'],
    ['p', 'M16 7.5l4 2-4 2-4-2z'],
    ['m', 'M3 14.2l13 6.5 13-6.5v2.6l-13 6.5-13-6.5z'],
    ['b', 'M3 20.2l13 6.5 13-6.5v2.6l-13 6.5-13-6.5z'],
  ],
  // Hard hat: lit dome with a clay centre ridge, light brim: the trades.
  hardhat: [
    ['b', 'M4.5 21.5C4.5 13 9.5 7.5 16 7.5s11.5 5.5 11.5 14z'],
    ['s', 'M16 7.5c6.5 0 11.5 5.5 11.5 14H16z'],
    ['h', 'M8 12c1.4-2 3.2-3.4 5.2-4.1-2.3 1.2-4 3-5.2 4.1z'],
    ['m', 'M13.3 6.2h5.4a1 1 0 0 1 1 1V21h-7.4V7.2a1 1 0 0 1 1-1z'],
    ['lp', 'M7.6 17.6c.6-2.6 1.8-4.4 3.4-5.6'],
    ['b', 'M2.5 21h27v2.5a2 2 0 0 1-2 2h-23a2 2 0 0 1-2-2z'],
  ],
  // Price tag: rotated tag with a punched hole and two clay price bars.
  tag: [
    ['b', 'M3.5 15.2V5.5a2 2 0 0 1 2-2h9.7a2 2 0 0 1 1.4.6l12.2 12.2a2 2 0 0 1 0 2.8l-9.7 9.7a2 2 0 0 1-2.8 0L4.1 16.6a2 2 0 0 1-.6-1.4z'],
    ['s', 'M22 9.5l6.8 6.8a2 2 0 0 1 0 2.8l-9.7 9.7a2 2 0 0 1-2.8 0z'],
    ['h', 'M5.5 3.5h9.7a2 2 0 0 1 1.4.6l.9.9H3.5V5.5a2 2 0 0 1 2-2z'],
    ['p', 'M9.6 7a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2z'],
    ['ml', 'M13.6 20.4l6.8-6.8M19.2 22.8l3.6-3.6'],
  ],
  // Balance scale: pivot, beam, two hanging pans and a weighted base: comparing options.
  scales: [
    ['ml', 'M6 10.5L2.8 19M6 10.5L9.2 19M26 10.5L22.8 19M26 10.5L29.2 19'],
    ['b', 'M2 19h8a4 4 0 0 1-8 0z'],
    ['b', 'M22 19h8a4 4 0 0 1-8 0z'],
    ['lt', 'M4.5 10h23'],
    ['b', 'M14.6 6.5h2.8v20h-2.8z'],
    ['s', 'M16 6.5h1.4v20H16z'],
    ['b', 'M9 26.5h14a1.5 1.5 0 0 1 0 3H9a1.5 1.5 0 0 1 0-3z'],
    ['h', 'M9 26.5h14a1.5 1.5 0 0 1 1.4 1H7.6a1.5 1.5 0 0 1 1.4-1z'],
    ['m', 'M16 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6z'],
    ['dp', 'M16 6h.01'],
  ],

  spark: [
    ['b', 'M16 2.8l3.6 9.6 9.6 3.6-9.6 3.6L16 29.2l-3.6-9.6L2.8 16l9.6-3.6z'],
    ['s', 'M16 2.8l3.6 9.6 9.6 3.6-9.6 3.6L16 29.2z'],
    ['h', 'M16 5.4l-2.6 7-7 2.6z'],
  ],
} as const satisfies Record<string, readonly GlyphLayer[]>;

export type NavGlyphName = keyof typeof NAV_GLYPHS;
export const NAV_GLYPH_NAMES = Object.keys(NAV_GLYPHS) as NavGlyphName[];

/** Opacity of the specular highlight layers ('h'). */
export const GLYPH_HIGHLIGHT_OPACITY = 0.38;
/** Opacity of the occlusion shade layers ('s'). */
export const GLYPH_SHADE_OPACITY = 0.16;
/** Opacity of the translucent paper layers ('pf'). */
export const GLYPH_FAINT_OPACITY = 0.34;
