import '../styles/theme-freeze.css';

const ATTR = 'data-theme-switching';
// Long enough for the forced style flush below to be committed, short enough to be invisible.
const RELEASE_MS = 80;

let releaseTimer = 0;

/**
 * Runs `apply` (which flips the theme synchronously) with every CSS transition suspended, so the whole page
 * changes in a single style recalculation. Safe to nest and to call repeatedly.
 *
 * Why not the View Transitions API: it freezes rendering, snapshots the whole viewport (WebGL sky + canvases +
 * blurred header) twice and animates a full-screen clip-path for 600ms. On phones and desktops alike that is what
 * made the switch hang and arrive late.
 */
export function withThemeFreeze(apply: () => void): void {
  if (typeof document === 'undefined') {
    apply();
    return;
  }
  const root = document.documentElement;
  root.setAttribute(ATTR, '');
  try {
    apply();
  } finally {
    // Force the new styles to be computed NOW, while transitions are still disabled, so none can start later.
    void document.body?.offsetHeight;
    window.clearTimeout(releaseTimer);
    releaseTimer = window.setTimeout(() => {
      root.removeAttribute(ATTR);
      releaseTimer = 0;
    }, RELEASE_MS);
  }
}

/** Kept for the existing call site / tests. `origin` is reserved (no reveal animation any more). */
export function runThemeTransition(_origin: { x: number; y: number }, apply: () => void): void {
  withThemeFreeze(apply);
}
