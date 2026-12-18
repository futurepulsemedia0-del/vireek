type ViewTransitionLike = { ready: Promise<void>; finished: Promise<void> };
type DocWithViewTransition = Document & {
  startViewTransition?: (callback: () => void) => ViewTransitionLike;
};

let running = false;

/**
 * Runs `apply` (which must change the theme synchronously) inside a View Transition
 * and reveals the new theme as a circle growing from `origin`.
 * Falls back to a plain, instant `apply()` when the browser has no View Transitions,
 * when the user prefers reduced motion, or while another transition is running.
 */
export function runThemeTransition(origin: { x: number; y: number }, apply: () => void): void {
  const doc = document as DocWithViewTransition;
  const reduce =
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (running || reduce || typeof doc.startViewTransition !== 'function') {
    apply();
    return;
  }

  const { x, y } = origin;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

  running = true;
  let transition: ViewTransitionLike;
  try {
    transition = doc.startViewTransition(apply);
  } catch {
    running = false;
    apply();
    return;
  }

  transition.ready
    .then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        {
          duration: 600,
          easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
          pseudoElement: '::view-transition-new(root)',
        },
      );
    })
    .catch(() => {
      /* transition was skipped: nothing to animate */
    });

  transition.finished
    .catch(() => {
      /* ignore */
    })
    .finally(() => {
      running = false;
    });
}
