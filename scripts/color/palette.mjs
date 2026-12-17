// scripts/color/palette.mjs — Vireek "Signal" colour system: SINGLE SOURCE OF TRUTH.
//
// Everything is declared in OKLCH ([L, C, h]) and solved against WCAG 2.2 contrast targets, so a token can
// never silently drift below AA. `npm run tokens:build` turns this file into CSS variables, Tailwind colours,
// TS/Deno hex constants and the docs table; `npm run test` re-verifies every declared pair.
//
// "Signal Exact" (v4) — Anthropic-first, and every brand colour is used EXACTLY as the brand publishes it (nothing is pushed,
// brightened or recoloured). The solver only moves LIGHTNESS (never hue) where a WCAG pair needs it, so each derived tone stays
// the same hue as its brand seed. Seeds, in priority order:
//   ANTHROPIC (dominant): Ivory #FAF9F5, Slate #141413, Light Gray #E8E6DC, Mid Gray #B0AEA5, surface #F0EEE6,
//                         Clay #D97757 (brand + primary action), Sky #6A9BCC, Sage #788C5D (aurora + charts)
//   APPLE (second):       Blue #0071E3 / #0091FF (info), Green #34C759 / #30D158, Red #FF383C / #FF4245, Yellow #FFCC00 / #FFD600
//   STRIPE (third):       Blurple #533AFD (`cta`; dark tone = same hue, lighter), orange #FF911E (aurora)
//   charts also use:      hue FAMILIES within ~15° of the seeds above (Clay, Blurple, Sky, Sage) plus a warm gold (Apple Yellow family), a plum
//                         (Microsoft magenta family), a teal (SAP teal family) and a warm stone; see VIZ_CAT_OKLCH.
// No other hue is allowed anywhere in the product. Clay = brand/primary action (fill carries Slate text, like NVIDIA's green + black,
// 5.9:1); Blurple (cta) = LIVE / AI signal only; status colours are Apple's, fill + Slate text (red 5.2:1).

import { oklchToRgb, contrast, solveL, over, toHex, rgbToOklch } from './oklch.mjs';

export const THEMES = ['light', 'dark', 'light-hc', 'dark-hc'];

// ---------------------------------------------------------------- thresholds
export const MIN = { text: 4.5, textAAA: 7, ui: 3, large: 3 };
// Solver targets carry a safety margin over the AA minimum (rounding to 8-bit, anti-aliasing, compositing).
const T = { text: 4.8, strong: 7.0, ui: 3.3, secondary: 5.6, muted: 4.65, placeholder: 4.6, on: 4.65 }; // on: 4.65 keeps Apple's exact #0071E3 (white 4.70:1) un-deepened
const HC = { text: 7.0, ui: 4.5, secondary: 7.0, muted: 7.0, placeholder: 7.0, on: 7.0 };

// Peak alpha of the brand radial wash (.bg-gradient-mesh). Was .22/.16 — lowered so secondary text keeps AA
// without darkening the whole neutral ramp. Used by the solver AND emitted into the CSS.
export const MESH_ALPHA = { accent: 0.18, cta: 0.12 };
// Aurora wash (.bg-gradient-aurora, Stripe/SAP-style hero backdrop): four soft pools. Alphas are the PEAK values used in index.css;
// the solver clears secondary text against every one of them at full strength.
export const AURORA_ALPHA = { 'aurora-1': 0.22, 'aurora-2': 0.16, 'aurora-3': 0.24, 'aurora-4': 0.1 };
// In the dark themes the same wash would lift the page surface and force every secondary text lighter, so index.css uses the
// alphas scaled by this factor under `.dark` (and the solver uses the same scaled values there).
export const AURORA_DARK_SCALE = 0.4;
// Ink-band glow (.bg-ink-glow — the black "final CTA" section): PEAK alphas of its three pools over surface-inverse. Gated in declaredPairs.
export const INK_GLOW_ALPHA = { 'aurora-1': 0.22, 'aurora-3': 0.22, 'cta-graphic': 0.28 }; // high-contrast themes switch the glow off in CSS
const AURORA_OKLCH = { 'aurora-1': [0.6724, 0.1308, 38.76], 'aurora-2': [0.7593, 0.1725, 58.85], 'aurora-3': [0.6742, 0.0901, 249.29], 'aurora-4': [0.6118, 0.0713, 127.12] }; // Clay / Stripe orange / Sky / Sage (no purple-pink wash)

// ---------------------------------------------------------------- surfaces & neutrals (OKLCH)
const SURFACE = {
  light: { bg1: [0.981775, 0.005392, 95.0986], bg2: [1, 0, 0], bg3: [0.948457, 0.010853, 95.1664], overlay: [1, 0, 0] }, // Ivory #FAF9F5 / white / #F0EEE6
  dark: { bg1: [0.190839, 0.001983, 106.5859], bg2: [0.262, 0.0038, 106], bg3: [0.325, 0.0048, 104], overlay: [0.375, 0.0052, 102] }, // Slate #141413 page (brand-exact) + clearly separated steps: card / tile / overlay
};
const INK = { light: [0.190839, 0.001983, 106.5859], dark: [0.981775, 0.005392, 95.0986] }; // text-primary: Slate / Ivory
const rgbOf = ([L, C, h]) => oklchToRgb(L, C, h);
const WHITE = [255, 255, 255];
const GRAPHITE = rgbOf([0.190839, 0.001983, 106.5859]); // Anthropic Slate #141413: the "ink" used on bright fills

// ---------------------------------------------------------------- semantic families
// text/fill/graphic seeds are the brand anchors; the solver only moves lightness (never hue) when needed.
// `on` = text colour used on the family's solid fill, per theme.
const FAMILIES = {
  accent: { // CLAY #D97757 — Anthropic's exact primary accent. Brand + primary action. Slate text (5.9:1).
    seed: { light: [0.6724, 0.1308, 38.76], dark: [0.6724, 0.1308, 38.76] },
    fillSeed: { light: [0.6724, 0.1308, 38.76], dark: [0.6724, 0.1308, 38.76] },
    on: { light: 'ink', dark: 'ink' },
    scale: { anchorStep: 500, anchorL: 0.6724 },
  },
  cta: { // Stripe BLURPLE #533AFD (light); dark = the same hue (277.43°) lifted in lightness — live / AI signal only
    seed: { light: [0.5211, 0.2679, 277.43], dark: [0.622379, 0.208774, 277.43] },
    fillSeed: { light: [0.5211, 0.2679, 277.43], dark: [0.622379, 0.208774, 277.43] },
    on: { light: 'white', dark: 'ink' },
    scale: { anchorStep: 600, anchorL: 0.5211 },
  },
  success: { // Apple GREEN #34C759 / #30D158
    seed: { light: [0.730324, 0.194381, 147.4439], dark: [0.755551, 0.208246, 146.9836] },
    fillSeed: { light: [0.730324, 0.194381, 147.4439], dark: [0.755551, 0.208246, 146.9836] },
    on: { light: 'ink', dark: 'ink' },
    scale: { anchorStep: 500, anchorL: 0.730324 },
  },
  danger: { // Apple RED #FF383C / #FF4245
    seed: { light: [0.64965, 0.23834, 17.89816], dark: [0.65772, 0.2317, 16.01796] }, // text/tints: Apple PINK #FF2D55 / #FF375F (hue 17°, further from Clay 39°)
    fillSeed: { light: [0.653197, 0.232821, 25.7394], dark: [0.662002, 0.224599, 25.1223] }, // fill/graphic: Apple RED
    on: { light: 'ink', dark: 'ink' }, // Apple's exact red is kept as published; Slate text on it = 5.2:1 (white would be 3.6:1 and fail AA)
    scale: { anchorStep: 500, anchorL: 0.653197 },
  },
  warning: { // Apple YELLOW #FFCC00 / #FFD600
    seed: { light: [0.865209, 0.176828, 90.3816], dark: [0.884795, 0.181642, 94.8972] },
    fillSeed: { light: [0.865209, 0.176828, 90.3816], dark: [0.884795, 0.181642, 94.8972] },
    on: { light: 'ink', dark: 'ink' },
    scale: { anchorStep: 500, anchorL: 0.865209 },
  },
  info: { // APPLE BLUE #0071E3 (light) / #0091FF (dark) — the Apple pill-button blue
    seed: { light: [0.5629, 0.1933, 256.16], dark: [0.6515, 0.192, 251.47] },
    fillSeed: { light: [0.5629, 0.1933, 256.16], dark: [0.6515, 0.192, 251.47] },
    on: { light: 'white', dark: 'ink' },
    scale: { anchorStep: 600, anchorL: 0.5629 },
  },
};

// ---------------------------------------------------------------- scales 50–950 (perceptually even lightness)
const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const BASE_L = { 50: 0.975, 100: 0.945, 200: 0.895, 300: 0.82, 400: 0.73, 500: 0.64, 600: 0.55, 700: 0.46, 800: 0.38, 900: 0.3, 950: 0.22 };
const chromaCurve = (L) => Math.min(1, 0.25 + 1.1 * (1 - Math.abs(L - 0.62) / 0.5)); // bell around mid-lightness
export function buildScale({ seed, fillSeed, scale }) {
  const [, C, h] = (scale.anchorStep === 500 && fillSeed.light[0] === scale.anchorL ? fillSeed : seed).light;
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
export const NEUTRAL_SCALE = (() => {
  const out = {};
  for (const s of STEPS) out[s] = toHex(oklchToRgb(BASE_L[s] + (s === 50 ? 0.015 : 0), 0.006 + 0.006 * (1 - BASE_L[s]), 97));
  return out;
})();

// ---------------------------------------------------------------- data-viz
// 8 categorical colours ("Signal Calm" chart set). Hue families stay within ~15° of brand seeds: Clay, Blurple, Sky, Sage, a warm gold,
// plum, teal and warm stone. Slot 1 is ALWAYS brand Clay: exact #D97757 in dark; in light it is the same hue (38.76°) deepened to L 0.44
// (#86361A) because a lighter Clay cannot keep both >= 3:1 on every surface AND the CVD separation below. Every colour is held inside a
// calm lightness band (light L 0.44-0.66, dark L 0.62-0.84) with moderate chroma, so charts never show near-black, brown-black or neon
// series. Found by a maximin search (OKLab dE under normal + protan + deutan + tritan vision, >= 3:1 on all four surfaces of the theme
// AND of its high-contrast twin): min pairwise dE 0.0925 (light) / 0.1012 (dark); gate is 0.09.
// Colour alone can NEVER carry meaning: charts must also use VIZ_PATTERNS + VIZ_MARKERS + direct labels.
const VIZ_CAT_OKLCH = {
  light: [[0.44, 0.1173, 38.76], [0.44, 0.1686, 271.8446], [0.5261, 0.116, 252.1562], [0.6179, 0.0808, 118.6192], [0.5305, 0.1564, 78], [0.44, 0.0816, 328.4359], [0.6091, 0.1128, 196.2905], [0.5183, 0.0072, 104.4143]],
  dark: [[0.6724, 0.1308, 38.76], [0.6538, 0.1851, 274.1857], [0.7474, 0.1056, 255.7989], [0.84, 0.0892, 132.9896], [0.7664, 0.1386, 78.6527], [0.6556, 0.0752, 329.6401], [0.8393, 0.095, 203.8786], [0.7469, 0.0115, 103.4104]],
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
  const nL = 98; // Anthropic neutrals are warm (hue ~96-107)
  // brand radial wash worst case (bg-gradient-mesh pools at full strength) must not reduce secondary/muted text
  const POOLS = [
    ...Object.entries(MESH_ALPHA).map(([f, a]) => { const [L, C, h] = FAMILIES[f].fillSeed[mode]; return over(oklchToRgb(L, C, h), a, tok['bg-primary']); }),
    ...Object.entries(AURORA_ALPHA).map(([k, a]) => over(rgbOf(AURORA_OKLCH[k]), mode === 'dark' ? a * AURORA_DARK_SCALE : a, tok['bg-primary'])),
  ];
  const solveNeutral = (seedL, C, target) => oklchToRgb(solveL(seedL, C, nL, [...SF, ...POOLS], target, dir), C, nL);
  tok['text-secondary'] = solveNeutral(mode === 'light' ? 0.5 : 0.749863, mode === 'light' ? 0.011 : 0.012863, tgt.secondary);
  tok['text-muted'] = oklchToRgb(solveL(mode === 'light' ? 0.551 : 0.62, 0.009, nL, SF, tgt.muted, dir), 0.009, nL); // never place muted text over .bg-gradient-mesh
  tok['text-placeholder'] = oklchToRgb(solveL(mode === 'light' ? 0.64 : 0.58, 0.012, nL, SF, tgt.placeholder, dir), 0.012, nL); // informational placeholder: AA on every neutral surface
  tok['graphic-muted'] = oklchToRgb(solveL(mode === 'light' ? 0.68 : 0.52, 0.01, nL, SF, tgt.ui, dir), 0.01, nL); // neutral icon/glyph colour (non-text, >= 3:1, WCAG 1.4.11)
  tok['text-inverse'] = mode === 'light' ? rgbOf(SURFACE.light.bg1) : rgbOf(SURFACE.dark.bg1);

  // borders: tier 1 decorative (exempt), tier 2 control borders >= 3:1 (WCAG 1.4.11)
  tok['border-default'] = hc ? solveNeutral(mode === 'light' ? 0.6 : 0.5, 0.01, 4.5) : rgbOf(mode === 'light' ? [0.923736, 0.013538, 97.4518] : [0.44, 0.005, 100]);
  tok['border-strong'] = oklchToRgb(solveL(mode === 'light' ? 0.7 : 0.5, 0.01, 97, SF, hc ? 4.5 : 3.2, dir), 0.01, 97);

  // always-dark "inverse" panel (marketing dark sections / code blocks) — identical meaning in both themes
  const inv = rgbOf(mode === 'light' ? INK.light : [0.33, 0.005, 104]);
  tok['surface-inverse'] = inv;
  tok['on-inverse'] = rgbOf([0.981775, 0.005392, 95.0986]);
  tok['on-inverse-muted'] = oklchToRgb(solveL(0.749863, 0.012863, 96.4777, [inv], hc ? 7 : 5.2, +1), 0.012863, 96.4777); // non-HC: re-solved below against the ink-glow pools
  tok['border-inverse'] = oklchToRgb(solveL(0.45, 0.01, 98, [inv], 3.2, +1), 0.01, 98);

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
    tok[`${name}-subtle-border`] = oklchToRgb(mode === 'light' ? 0.88 : 0.45, mode === 'light' ? 0.06 : 0.09, sh);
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
    tok['on-inverse-muted'] = oklchToRgb(solveL(0.749863, 0.012863, 96.4777, [inv, ...glows], 5.2, +1), 0.012863, 96.4777);
  }

  // brand gradient (Clay -> Blurple). ONE on-colour must clear BOTH ends:
  //   light themes: white text on both ends, each end deepened (hue kept) until white passes 4.8:1 (7:1 in HC);
  //   dark themes : Slate text on both ends, each end kept at its exact brand colour (Clay / Lilac) or lightened until Slate passes.
  // (White on exact Clay is only 3.1:1, so the light gradient cannot use the plain accent fill.)
  {
    const onInk = mode === 'dark';
    const onRgb = onInk ? (hc ? [0, 0, 0] : GRAPHITE) : WHITE;
    // Step 1 clears the on-colour (text); step 2 lifts/deepens the SAME hue just enough that the gradient edge is also >= 3:1 against every
    // page surface (WCAG 1.4.11). Dark: the old blurple end sat at 2.67:1 on surface-overlay. Moving away from the page also moves away from `on`, so step 2 never breaks step 1.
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
  tok['disabled-bg'] = oklchToRgb(mode === 'light' ? 0.94 : 0.24, 0.006, 97);
  tok['disabled-fg'] = oklchToRgb(mode === 'light' ? 0.66 : 0.5, 0.008, 97);
  tok['text-disabled'] = tok['disabled-fg']; // EXEMPT from contrast (WCAG 1.4.3: inactive components) — never use for readable content
  tok['overlay'] = mode === 'light' ? [20, 20, 19] : [0, 0, 0]; // light scrim = Slate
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

  // data-viz: categorical (pre-optimised), sequential (monotonic lightness => grayscale-safe), diverging (accent <-> gold)
  VIZ_CAT_OKLCH[mode].forEach(([L, C, h], i) => { tok[`viz-${i + 1}`] = oklchToRgb(L, C, h); });
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const L = mode === 'light' ? 0.96 - t * 0.6 : 0.3 + t * 0.55;
    tok[`viz-seq-${i + 1}`] = oklchToRgb(L, 0.15 * Math.sin(Math.PI * (0.15 + 0.75 * t)) + 0.015, 256.16);
  }
  for (let i = 0; i < 9; i++) {
    const d = (i - 4) / 4; // -1 .. +1 ; centre is neutral, ends are saturated and darker (light) / lighter (dark)
    tok[`viz-div-${i + 1}`] = oklchToRgb(mode === 'light' ? 0.95 - Math.abs(d) * 0.45 : 0.3 + Math.abs(d) * 0.48, 0.15 * Math.abs(d) + 0.005, d < 0 ? 256.16 : 38.76);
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
