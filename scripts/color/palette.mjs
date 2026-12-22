// scripts/color/palette.mjs — Vireek "Verdant Signal" colour system (v5): SINGLE SOURCE OF TRUTH.
//
// Everything is declared in OKLCH ([L, C, h]) and solved against WCAG 2.2 contrast targets.
// `npm run tokens:build` turns this file into CSS variables, Tailwind colours, TS/Deno hex constants and the docs table.
//
// Vireek's own colour roles. Each role owns one hue so meanings never blur:
//   brand / primary action (`accent`)  Vireek Teal   h 195
//   live / AI signal only (`cta`)      Iris violet   h 300   (family name kept so existing classes keep working)
//   info / links                       Azure         h 255
//   success                            Leaf          h 145
//   warning                            Amber         h 80
//   danger                             Crimson       h 22    (never close to the brand hue)
// Neutrals are a cool "Mist / Deep Ink" ramp (h 225). The solver moves lightness only, never hue.
// Colour alone never carries meaning: pair status colours with an icon or a label.

import { oklchToRgb, contrast, solveL, over, toHex, rgbToOklch } from './oklch.mjs';

export const THEMES = ['light', 'dark', 'light-hc', 'dark-hc'];

// ---------------------------------------------------------------- thresholds
export const MIN = { text: 4.5, textAAA: 7, ui: 3, large: 3 };
// Solver targets carry a safety margin over the AA minimum (rounding to 8-bit, anti-aliasing, compositing).
const T = { text: 4.8, strong: 7.0, ui: 3.3, secondary: 5.6, muted: 4.65, placeholder: 4.6, on: 4.65 }; // on: small margin above the 4.5 AA minimum
const HC = { text: 7.0, ui: 4.5, secondary: 7.0, muted: 7.0, placeholder: 7.0, on: 7.0 };

// Peak alpha of the brand radial wash (.bg-gradient-mesh). Was .22/.16 — lowered so secondary text keeps AA
// without darkening the whole neutral ramp. Used by the solver AND emitted into the CSS.
export const MESH_ALPHA = { accent: 0.18, cta: 0.12 };
// Aurora wash (.bg-gradient-aurora, hero backdrop): four soft pools. Alphas are the PEAK values used in index.css;
// the solver clears secondary text against every one of them at full strength.
export const AURORA_ALPHA = { 'aurora-1': 0.22, 'aurora-2': 0.16, 'aurora-3': 0.24, 'aurora-4': 0.1 };
// In the dark themes the same wash would lift the page surface and force every secondary text lighter, so index.css uses the
// alphas scaled by this factor under `.dark` (and the solver uses the same scaled values there).
export const AURORA_DARK_SCALE = 0.4;
// Ink-band glow (.bg-ink-glow — the black "final CTA" section): PEAK alphas of its three pools over surface-inverse. Gated in declaredPairs.
export const INK_GLOW_ALPHA = { 'aurora-1': 0.22, 'aurora-3': 0.22, 'cta-graphic': 0.28 }; // high-contrast themes switch the glow off in CSS
const AURORA_OKLCH = { 'aurora-1': [0.68, 0.11, 195], 'aurora-2': [0.76, 0.13, 165], 'aurora-3': [0.66, 0.11, 250], 'aurora-4': [0.62, 0.09, 220] }; // Teal / Mint / Azure / Mist

// ---------------------------------------------------------------- surfaces & neutrals (OKLCH)
const SURFACE = {
  light: { bg1: [0.98, 0.004, 220], bg2: [1, 0, 0], bg3: [0.95, 0.008, 220], overlay: [1, 0, 0] }, // Mist page / white card / tile
  dark: { bg1: [0.19, 0.012, 230], bg2: [0.232, 0.014, 230], bg3: [0.29, 0.016, 230], overlay: [0.345, 0.017, 230] }, // Deep Ink page / card / tile / overlay
};
const INK = { light: [0.19, 0.012, 230], dark: [0.98, 0.004, 220] }; // text-primary = the other theme's page colour
const rgbOf = ([L, C, h]) => oklchToRgb(L, C, h);
const WHITE = [255, 255, 255];
const GRAPHITE = rgbOf(INK.light); // the ink used on bright fills

// ---------------------------------------------------------------- semantic families
// text/fill/graphic seeds are the brand anchors; the solver only moves lightness (never hue) when needed.
// `on` = text colour used on the family's solid fill, per theme.
const FAMILIES = {
  accent: { // Vireek Teal: brand + primary action
    seed: { light: [0.72, 0.115, 195], dark: [0.76, 0.12, 192] },
    fillSeed: { light: [0.72, 0.115, 195], dark: [0.76, 0.12, 192] },
    on: { light: 'ink', dark: 'ink' },
    scale: { anchorStep: 500, anchorL: 0.72 },
  },
  cta: { // Iris: live / AI signal only
    seed: { light: [0.52, 0.22, 300], dark: [0.68, 0.17, 300] },
    fillSeed: { light: [0.52, 0.22, 300], dark: [0.68, 0.17, 300] },
    on: { light: 'white', dark: 'ink' },
    scale: { anchorStep: 600, anchorL: 0.52 },
  },
  success: { // Leaf
    seed: { light: [0.72, 0.17, 145], dark: [0.77, 0.18, 145] },
    fillSeed: { light: [0.72, 0.17, 145], dark: [0.77, 0.18, 145] },
    on: { light: 'ink', dark: 'ink' },
    scale: { anchorStep: 500, anchorL: 0.72 },
  },
  danger: { // Crimson
    seed: { light: [0.65, 0.225, 22], dark: [0.66, 0.22, 18] },
    fillSeed: { light: [0.65, 0.225, 22], dark: [0.66, 0.22, 18] },
    on: { light: 'ink', dark: 'ink' },
    scale: { anchorStep: 500, anchorL: 0.65 },
  },
  warning: { // Amber
    seed: { light: [0.81, 0.16, 80], dark: [0.84, 0.16, 85] },
    fillSeed: { light: [0.81, 0.16, 80], dark: [0.84, 0.16, 85] },
    on: { light: 'ink', dark: 'ink' },
    scale: { anchorStep: 500, anchorL: 0.81 },
  },
  info: { // Azure
    seed: { light: [0.53, 0.18, 255], dark: [0.68, 0.15, 252] },
    fillSeed: { light: [0.53, 0.18, 255], dark: [0.68, 0.15, 252] },
    on: { light: 'white', dark: 'ink' },
    scale: { anchorStep: 600, anchorL: 0.53 },
  },
};

// ---------------------------------------------------------------- scales 50–950 (perceptually even lightness)
const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const BASE_L = { 50: 0.975, 100: 0.945, 200: 0.895, 300: 0.82, 400: 0.73, 500: 0.64, 600: 0.55, 700: 0.46, 800: 0.38, 900: 0.3, 950: 0.22 };
const chromaCurve = (L) => Math.min(1, 0.25 + 1.1 * (1 - Math.abs(L - 0.62) / 0.5)); // bell around mid-lightness
export function buildScale({ seed, fillSeed, scale }) {
  const [, C, h] = (fillSeed.light[0] === scale.anchorL ? fillSeed : seed).light;
  const aL = scale.anchorL, bs = BASE_L[scale.anchorStep];
  const out = {};
  for (const s of STEPS) {
    const b = BASE_L[s];
    const L = b >= bs ? aL + ((b - bs) * (0.975 - aL)) / (0.975 - bs) : aL - ((bs - b) * (aL - 0.22)) / (bs - 0.22);
    const c = s === scale.anchorStep ? C : C * Math.max(0.08, chromaCurve(L)) * 0.9;
    out[s] = toHex(oklchToRgb(L, c, h));
  }
  return out;
}
export const NEUTRAL_SCALE = {
  50: '#FAF9F5', 100: '#F5F4ED', 200: '#E8E6DC', 300: '#D1CFC5', 400: '#B0AEA5', 500: '#87867F',
  600: '#5E5D59', 700: '#3D3D3A', 800: '#30302E', 900: '#1F1E1D', 950: '#141413',
};

// ---------------------------------------------------------------- data-viz
// 8 categorical colours. Slot 1 is ALWAYS the brand teal hue. Found by a maximin search: distinguishable under normal, protan,
// deutan and tritan vision (ΔE >= 0.09) and >= 3:1 on every surface of the theme and its high-contrast twin.
// Charts must also use patterns, markers and direct labels.
const VIZ_CAT_OKLCH = {
  light: [[0.4115,0.1079,195],[0.4114,0.1904,307.06],[0.5181,0.1911,263.82],[0.6124,0.1715,143.28],[0.5112,0.1247,89.38],[0.5454,0.1819,340.58],[0.4101,0.1589,37.63],[0.6307,0.0006,227.57]],
  dark: [[0.838841965384242,0.10845610647856077,195],[0.6289,0.1842,291.32],[0.7393,0.1694,256.77],[0.8737,0.1205,133.83],[0.7655,0.1642,82.72],[0.6179,0.07,361.19],[0.6333,0.1879,49.53],[0.7333,0.009,215.21]],
};

// ---------------------------------------------------------------- the solver
function surfaces(mode) {
  const s = SURFACE[mode];
  return { bg1: rgbOf(s.bg1), bg2: rgbOf(s.bg2), bg3: rgbOf(s.bg3), overlay: rgbOf(s.overlay) };
}

/** Build every token (rgb triple) for one theme. */
export function buildTheme(theme) {
  const mode = theme.startsWith('dark') ? 'dark' : 'light';
  const hc = theme.endsWith('-hc');
  const dir = mode === 'light' ? -1 : +1; // direction that INCREASES contrast against the page
  const tgt = hc ? HC : T;
  const S = surfaces(mode);
  const surf = [S.bg1, S.bg2, S.bg3, S.overlay];
  const tok = {};
  const meta = {}; // documentation: purpose

  // surfaces (high-contrast: pure extremes)
  if (hc) {
    const b = mode === 'light' ? WHITE : [0, 0, 0];
    tok['bg-primary'] = b; tok['bg-secondary'] = b;
    tok['bg-tertiary'] = mode === 'light' ? [240, 240, 240] : [20, 20, 20];
    tok['surface-overlay'] = mode === 'light' ? WHITE : [12, 12, 12];
  } else {
    tok['bg-primary'] = S.bg1; tok['bg-secondary'] = S.bg2; tok['bg-tertiary'] = S.bg3; tok['surface-overlay'] = S.overlay;
  }
  const SF = [tok['bg-primary'], tok['bg-secondary'], tok['bg-tertiary'], tok['surface-overlay']];

  // text
  tok['text-primary'] = hc ? (mode === 'light' ? [0, 0, 0] : WHITE) : rgbOf(INK[mode]);
  const nL = 225; // cool neutral hue
  // brand radial wash worst case (bg-gradient-mesh pools at full strength) must not reduce secondary/muted text
  const POOLS = [
    ...Object.entries(MESH_ALPHA).map(([f, a]) => { const [L, C, h] = FAMILIES[f].fillSeed[mode]; return over(oklchToRgb(L, C, h), a, tok['bg-primary']); }),
    ...Object.entries(AURORA_ALPHA).map(([k, a]) => over(rgbOf(AURORA_OKLCH[k]), mode === 'dark' ? a * AURORA_DARK_SCALE : a, tok['bg-primary'])),
  ];
  const solveNeutral = (seedL, C, target) => oklchToRgb(solveL(seedL, C, nL, [...SF, ...POOLS], target, dir), C, nL);
  tok['text-secondary'] = solveNeutral(mode === 'light' ? 0.5 : 0.749863, mode === 'light' ? 0.011 : 0.014, tgt.secondary);
  tok['text-muted'] = oklchToRgb(solveL(mode === 'light' ? 0.551 : 0.62, 0.009, nL, SF, tgt.muted, dir), 0.009, nL); // never place muted text over .bg-gradient-mesh
  tok['text-placeholder'] = oklchToRgb(solveL(mode === 'light' ? 0.64 : 0.58, 0.012, nL, SF, tgt.placeholder, dir), 0.012, nL); // informational placeholder: AA on every neutral surface
  if (hc) tok['text-placeholder'] = tok['text-muted']; // keeps the hierarchy exact after 8-bit rounding
  tok['graphic-muted'] = oklchToRgb(solveL(mode === 'light' ? 0.68 : 0.52, 0.01, nL, SF, tgt.ui, dir), 0.01, nL); // neutral icon/glyph colour (non-text, >= 3:1, WCAG 1.4.11)
  tok['text-inverse'] = mode === 'light' ? rgbOf(SURFACE.light.bg1) : rgbOf(SURFACE.dark.bg1);

  // borders: tier 1 decorative (exempt), tier 2 control borders >= 3:1 (WCAG 1.4.11)
  tok['border-default'] = hc ? solveNeutral(mode === 'light' ? 0.6 : 0.5, 0.01, 4.5) : rgbOf(mode === 'light' ? [0.915, 0.012, 222] : [0.4, 0.02, 230]);
  tok['border-strong'] = oklchToRgb(solveL(mode === 'light' ? 0.7 : 0.5, 0.014, 225, SF, hc ? 4.5 : 3.2, dir), 0.014, 225);

  // always-dark "inverse" panel (marketing dark sections / code blocks) — identical meaning in both themes
  const inv = rgbOf(mode === 'light' ? INK.light : [0.305, 0.02, 230]);
  tok['surface-inverse'] = inv;
  tok['on-inverse'] = rgbOf(INK.dark);
  tok['on-inverse-muted'] = oklchToRgb(solveL(0.749863, 0.014, 222, [inv], hc ? 7 : 5.2, +1), 0.014, 222); // non-HC: re-solved below against the ink-glow pools
  tok['border-inverse'] = oklchToRgb(solveL(0.45, 0.014, 225, [inv], 3.2, +1), 0.014, 225);

  // families
  const subtleOf = (f) => oklchToRgb(mode === 'light' ? 0.965 : 0.3, mode === 'light' ? 0.03 : 0.055, f.seed[mode][2]);
  for (const [name, f] of Object.entries(FAMILIES)) {
    const [sL, sC, sh] = f.seed[mode];
    const [fL, fC, fh] = f.fillSeed[mode];
    const subtle = subtleOf(f);
    // `bg-<family>/5|10|15|20` (translucent tints) are used all over the product: the text colour must clear the WORST of them
    // blended over every page surface, not only the opaque `subtle` token (surface gate: scripts/color/check-surfaces.mjs).
    const fillSeedRgb = oklchToRgb(fL, fC, fh);
    const tints = [0.05, 0.1, 0.15, 0.2].flatMap((a) => SF.map((sf) => over(fillSeedRgb, a, sf)));
    const surfPlusSubtle = [...SF, subtle];
    // opaque surfaces keep the full safety margin (tgt.text); translucent tints only need the AA minimum plus a rounding margin,
    // so the text is moved no further than necessary (keeps accent/danger/… text as distinguishable as possible).
    const tintTarget = hc ? tgt.text : 4.55;
    const textOpaque = solveL(sL, sC, sh, surfPlusSubtle, tgt.text, dir);
    const textTint = solveL(sL, sC, sh, tints, tintTarget, dir);
    const text = oklchToRgb(dir < 0 ? Math.min(textOpaque, textTint) : Math.max(textOpaque, textTint), sC, sh);
    // `-strong` must also stay AA on the translucent tints (bg-<family>/20 over the lighter dark surfaces), not only on the opaque `subtle`.
    const strongOpaque = solveL(sL, sC, sh, [subtle], hc ? 10 : T.strong, dir);
    const strongTint = solveL(sL, sC, sh, tints, tintTarget, dir);
    const strong = oklchToRgb(dir < 0 ? Math.min(strongOpaque, strongTint) : Math.max(strongOpaque, strongTint), sC, sh);
    const graphic = oklchToRgb(solveL(fL, fC, fh, SF, tgt.ui, dir), fC, fh);
    const onIsWhite = f.on[mode] === 'white';
    const on = onIsWhite ? WHITE : GRAPHITE;
    const fill = oklchToRgb(solveL(fL, fC, fh, [on], tgt.on, onIsWhite ? -1 : +1), fC, fh);
    const fillL = rgbToOklch(fill)[0];
    const shift = onIsWhite ? -1 : +1; // hover/active move AWAY from the `on` colour => contrast only grows
    tok[`${name}-fill`] = fill;
    tok[`on-${name}`] = on;
    tok[`${name}-text`] = text;
    tok[`${name}-graphic`] = graphic;
    tok[`${name}-subtle`] = subtle;
    tok[`${name}-subtle-border`] = oklchToRgb(mode === 'light' ? 0.88 : 0.42, mode === 'light' ? 0.06 : 0.075, sh);
    tok[`${name}-strong`] = strong;
    tok[`${name}-hover`] = oklchToRgb(fillL + 0.04 * shift, fC, fh);
    tok[`${name}-active`] = oklchToRgb(fillL + 0.08 * shift, fC, fh);
  }
  if (hc) { // high-contrast: collapse on-colours to pure extremes and re-solve
    for (const name of Object.keys(FAMILIES)) {
      const f = FAMILIES[name];
      const [fL, fC, fh] = f.fillSeed[mode];
      const on = f.on[mode] === 'white' ? WHITE : [0, 0, 0];
      tok[`on-${name}`] = on;
      tok[`${name}-fill`] = oklchToRgb(solveL(fL, fC, fh, [on], 7, on === WHITE ? -1 : +1), fC, fh);
    }
  }

  // on-inverse-muted over the ink-band glow (.bg-ink-glow). Solved here (after the families, because the glow uses cta-graphic) against the flat
  // inverse surface AND the three composited glow pools at full strength. Before this, dark themes measured 4.2-4.4:1 on the pools (< 4.5).
  if (!hc) {
    const glows = Object.entries(INK_GLOW_ALPHA).map(([k, a]) => over(AURORA_OKLCH[k] ? rgbOf(AURORA_OKLCH[k]) : tok[k], a, inv)); // aurora-* tokens are assigned further down, so read their seeds directly
    tok['on-inverse-muted'] = oklchToRgb(solveL(0.749863, 0.014, 222, [inv, ...glows], 5.2, +1), 0.014, 222);
  }

  // brand gradient (Teal -> Iris). ONE on-colour must clear BOTH ends:
  //   light themes: white text on both ends, each end deepened (hue kept) until white passes 4.8:1 (7:1 in HC);
  //   dark themes : Slate text on both ends, each end kept at its seed or lightened until Slate passes.
  // 
  {
    const onInk = mode === 'dark';
    const onRgb = onInk ? (hc ? [0, 0, 0] : GRAPHITE) : WHITE;
    // Step 1 clears the on-colour (text); step 2 lifts/deepens the SAME hue just enough that the gradient edge is also >= 3:1 against every
    // page surface (WCAG 1.4.11). Dark: the old violet end sat at 2.67:1 on surface-overlay. Moving away from the page also moves away from `on`, so step 2 never breaks step 1.
    const end = (fam) => {
      const [L, C, h] = FAMILIES[fam].fillSeed[mode];
      const L1 = solveL(L, C, h, [onRgb], tgt.on, onInk ? +1 : -1);
      const L2 = hc ? L1 : solveL(L1, C, h, SF, 3.05, onInk ? +1 : -1);
      return oklchToRgb(L2, C, h);
    };
    tok['brand-from'] = end('accent');
    tok['brand-to'] = end('cta');
    tok['on-brand'] = onRgb;
  }

  // legacy aliases (kept so every existing `rgb(var(--accent-primary))` keeps working)
  tok['accent-primary'] = tok['accent-text'];
  tok['accent-secondary'] = tok['cta-graphic'];
  tok['success'] = tok['success-text'];
  tok['danger'] = tok['danger-text'];
  tok['warning'] = tok['warning-text'];
  // aliases referenced by existing code that previously pointed at NON-EXISTENT variables (silently invalid colours)
  tok['accent'] = tok['accent-graphic'];
  tok['border'] = tok['border-default'];
  tok['success-500'] = tok['success-graphic'];

  // interaction + system
  tok['focus-ring'] = tok['accent-text'];
  tok['selection-bg'] = tok['accent-subtle-border'];
  tok['selection-fg'] = tok['text-primary'];
  tok['disabled-bg'] = oklchToRgb(mode === 'light' ? 0.94 : 0.24, 0.008, 225);
  tok['disabled-fg'] = oklchToRgb(mode === 'light' ? 0.66 : 0.5, 0.01, 225);
  tok['text-disabled'] = tok['disabled-fg']; // EXEMPT from contrast (WCAG 1.4.3: inactive components) — never use for readable content
  tok['overlay'] = mode === 'light' ? [...GRAPHITE] : [0, 0, 0]; // light scrim = ink
  tok['static-white'] = WHITE;
  tok['static-black'] = [0, 0, 0];

  // glass: opaque-enough surface so text passes over the WORST backdrop (pure white or pure black)
  const glassBase = tok['bg-secondary'];
  let alpha = 0.6;
  for (; alpha < 1; alpha += 0.02) {
    const worst = [WHITE, [0, 0, 0]].flatMap((bd) => [over(glassBase, alpha, bd)]);
    if (worst.every((g) => contrast(tok['text-primary'], g) >= 7 && contrast(tok['text-secondary'], g) >= 4.5)) break;
  }
  tok['glass-bg'] = glassBase;
  meta.glassAlpha = Math.min(1, Math.round(alpha * 100) / 100);

  for (const [k, lch] of Object.entries(AURORA_OKLCH)) tok[k] = rgbOf(lch); // decorative wash colours (same in every theme)

  // data-viz: categorical (pre-optimised), sequential (monotonic lightness => grayscale-safe), diverging (teal <-> warm orange)
  VIZ_CAT_OKLCH[mode].forEach(([L, C, h], i) => { tok[`viz-${i + 1}`] = oklchToRgb(L, C, h); });
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const L = mode === 'light' ? 0.96 - t * 0.6 : 0.3 + t * 0.55;
    tok[`viz-seq-${i + 1}`] = oklchToRgb(L, 0.15 * Math.sin(Math.PI * (0.15 + 0.75 * t)) + 0.015, 195);
  }
  for (let i = 0; i < 9; i++) {
    const d = (i - 4) / 4; // -1 .. +1 ; centre is neutral, ends are saturated and darker (light) / lighter (dark)
    tok[`viz-div-${i + 1}`] = oklchToRgb(mode === 'light' ? 0.95 - Math.abs(d) * 0.45 : 0.3 + Math.abs(d) * 0.48, 0.15 * Math.abs(d) + 0.005, d < 0 ? 195 : 55);
  }
  // Anthropic look (light + dark only; the high-contrast themes keep the solved values)
  if (!hc) {
    const set = (o) => { for (const [k, v] of Object.entries(o)) tok[k] = [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)); };
    const fam = (n, v) => set(Object.fromEntries(['fill', 'text', 'graphic', 'subtle', 'subtle-border', 'strong', 'hover', 'active'].map((k, i) => [`${n}-${k}`, v.split(' ')[i]])));
    const L = mode === 'light';
    set(L ? {
      'bg-primary': '#FAF9F5', 'bg-secondary': '#FFFFFF', 'bg-tertiary': '#F5F4ED', 'surface-overlay': '#FFFFFF',
      'text-primary': '#141413', 'text-secondary': '#3D3D3A', 'text-muted': '#5E5D59', 'text-placeholder': '#66655F', 'text-inverse': '#FAF9F5',
      'border-default': '#E8E6DC', 'surface-inverse': '#141413', 'on-inverse': '#FAF9F5', 'on-inverse-muted': '#B0AEA5',
    } : {
      'bg-primary': '#141413', 'bg-secondary': '#1F1E1D', 'bg-tertiary': '#262624', 'surface-overlay': '#30302E',
      'text-primary': '#FAF9F5', 'text-secondary': '#D1CFC5', 'text-muted': '#B0AEA5', 'text-placeholder': '#A3A199', 'text-inverse': '#141413',
      'border-default': '#3D3D3A', 'surface-inverse': '#262624', 'on-inverse': '#FAF9F5', 'on-inverse-muted': '#B8B6AC',
    });
    // order: fill text graphic subtle subtle-border strong hover active
    fam('accent', L ? '#D97757 #9F4223 #C15F3C #FFF0EB #FCCBBB #8F3513 #E08766 #E69677' : '#D97757 #F69271 #D97757 #381D14 #602C1B #FFB49C #E08766 #E69677');
    fam('cta', L ? '#6A9BCC #2A5F96 #4A7DAD #EAF3FF #C1DBFF #1F4F86 #7DA9D3 #8FB6DA' : '#6A9BCC #98C4FF #6A9BCC #14263A #193F65 #B8D6FF #7DA9D3 #8FB6DA');
    set({ 'aurora-1': '#D97757', 'aurora-2': '#E08766', 'aurora-3': '#6A9BCC', 'aurora-4': '#788C5D', 'on-accent': '#141413', 'on-cta': '#141413', 'brand-from': '#CC6B49', 'brand-to': '#CC6B49', 'on-brand': '#141413', 'viz-1': L ? '#A8390A' : '#D97757' });
    Object.assign(tok, {
      'accent-primary': tok['accent-text'], 'accent-secondary': tok['cta-graphic'], accent: tok['accent-graphic'], border: tok['border-default'],
      'focus-ring': tok['accent-text'], 'selection-bg': tok['accent-subtle-border'], 'selection-fg': tok['text-primary'], 'glass-bg': tok['bg-secondary'],
    });
  }

  return { tok, meta, mode, hc };
}

/**
 * Every foreground/background pair the product is allowed to use. Each entry is asserted in CI.
 * min: 4.5 text (AA), 7 for AAA-targeted body text, 3 for UI/graphics/large text.
 */
export function declaredPairs(theme) {
  const { tok, meta } = buildTheme(theme);
  const hc = theme.endsWith('-hc');
  const P = [];
  const add = (fg, bg, min, label) => P.push({ fg, bg, min, label, fgRgb: tok[fg] ?? fg, bgRgb: tok[bg] ?? bg });
  const surfaces = ['bg-primary', 'bg-secondary', 'bg-tertiary', 'surface-overlay'];
  for (const s of surfaces) {
    add('text-primary', s, hc ? 7 : 7, 'body text (AAA)');
    add('text-secondary', s, hc ? 7 : 4.5, 'secondary text');
    add('text-muted', s, hc ? 7 : 4.5, 'muted text');
    add('text-placeholder', s, hc ? 7 : 4.5, 'placeholder text (informational)');
    add('graphic-muted', s, hc ? 4.5 : 3, 'neutral icon / glyph (1.4.11)');
    add('border-strong', s, hc ? 4.5 : 3, 'control border (1.4.11)');
    add('focus-ring', s, 3, 'focus indicator (2.4.11)');
    for (const f of Object.keys(FAMILIES)) {
      add(`${f}-text`, s, hc ? 7 : 4.5, `${f} text`);
      add(`${f}-graphic`, s, hc ? 4.5 : 3, `${f} icon / graphic`);
    }
    for (let i = 1; i <= 8; i++) add(`viz-${i}`, s, 3, `chart series ${i}`);
  }
  add('text-disabled', 'disabled-bg', 1, 'EXEMPT: inactive component (WCAG 1.4.3) — no AA claim, never for readable content');
  add('text-inverse', 'text-primary', 7, 'text on ink panel');
  add('on-inverse', 'surface-inverse', 7, 'text on inverse panel');
  add('on-inverse-muted', 'surface-inverse', hc ? 7 : 4.5, 'muted text on inverse panel');
  add('border-inverse', 'surface-inverse', 3, 'border on inverse panel');
  add('text-primary', 'selection-bg', 7, 'selected text');
  for (const f of Object.keys(FAMILIES)) {
    add(`on-${f}`, `${f}-fill`, hc ? 7 : 4.5, `text on ${f} fill`);
    add(`on-${f}`, `${f}-hover`, 4.5, `text on ${f} hover`);
    add(`on-${f}`, `${f}-active`, 4.5, `text on ${f} active`);
    add(`${f}-strong`, `${f}-subtle`, 7, `${f} text on its tint (AAA)`);
    add(`${f}-text`, `${f}-subtle`, hc ? 7 : 4.5, `${f} text on its tint`);
    add('text-primary', `${f}-subtle`, 7, `body text on ${f} tint`);
    add('text-secondary', `${f}-subtle`, 4.5, `secondary text on ${f} tint`);
  }
  add('on-brand', 'brand-from', hc ? 7 : 4.5, 'text on brand gradient (start)');
  add('on-brand', 'brand-to', hc ? 7 : 4.5, 'text on brand gradient (end)');
  // High-contrast: a 7:1 fill is necessarily dark (light) / light (dark), so its edge vs the page can't also reach 3:1 — the label (7:1) carries identification, as for every other *-fill.
  if (!hc) for (const s of surfaces) { add('brand-from', s, 3, 'brand gradient start vs page (1.4.11)'); add('brand-to', s, 3, 'brand gradient end vs page (1.4.11)'); }
  // translucent / composited surfaces
  const ink = tok['text-primary'], sec = tok['text-secondary'];
  for (const bd of [WHITE, [0, 0, 0]]) {
    const g = over(tok['glass-bg'], meta.glassAlpha, bd);
    P.push({ fg: 'text-primary', bg: `glass over ${toHex(bd)}`, min: 7, label: 'glass surface', fgRgb: ink, bgRgb: g });
    P.push({ fg: 'text-secondary', bg: `glass over ${toHex(bd)}`, min: 4.5, label: 'glass surface', fgRgb: sec, bgRgb: g });
  }
  // brand radial wash (bg-gradient-mesh): worst case = fully-opaque pool centre over bg-primary
  for (const [pool, a] of [['accent-graphic', MESH_ALPHA.accent], ['cta-graphic', MESH_ALPHA.cta]]) {
    const c = over(tok[pool], a, tok['bg-primary']);
    for (const t of ['text-primary', 'text-secondary', 'accent-text']) {
      P.push({ fg: t, bg: `mesh(${pool}@${a})`, min: t === 'text-primary' ? 7 : 4.5, label: 'text over brand gradient', fgRgb: tok[t], bgRgb: c });
    }
  }
  for (const [k, a0] of Object.entries(AURORA_ALPHA)) {
    const a = theme.startsWith('dark') ? a0 * AURORA_DARK_SCALE : a0;
    const c = over(tok[k], a, tok['bg-primary']);
    for (const t of ['text-primary', 'text-secondary']) P.push({ fg: t, bg: `aurora(${k}@${a})`, min: t === 'text-primary' ? 7 : 4.5, label: 'text over aurora wash', fgRgb: tok[t], bgRgb: c });
  }
  // ink band glow (.bg-ink-glow over surface-inverse): text on the black section must survive the strongest pool
  if (!hc) for (const [k, a] of Object.entries(INK_GLOW_ALPHA)) {
    const c = over(tok[k], a, tok['surface-inverse']);
    P.push({ fg: 'on-inverse', bg: `ink-glow(${k}@${a})`, min: 7, label: 'text over ink glow', fgRgb: tok['on-inverse'], bgRgb: c });
    P.push({ fg: 'on-inverse-muted', bg: `ink-glow(${k}@${a})`, min: 4.5, label: 'muted text over ink glow', fgRgb: tok['on-inverse-muted'], bgRgb: c });
  }
  return P;
}

export const FAMILY_NAMES = Object.keys(FAMILIES);
export const FAMILY_DEFS = FAMILIES;
export { rgbOf, toHex };
