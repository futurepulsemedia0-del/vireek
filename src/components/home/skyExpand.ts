import './skyExpand.css';

/**
 * Scroll-linked "open to full screen" for the sky hero. At the top of the page the artwork is inset to the text
 * margins; by the time its top edge reaches the header it spans the full width. The value eases after the scroll
 * position, so it settles softly instead of moving rigidly with the wheel.
 *
 * Only `--sky-open` (1 = inset, 0 = full width) is written; CSS turns it into a clip, so nothing is re-laid out
 * and the WebGL canvas is never resized. Reduced motion is handled in skyExpand.css.
 */

/** Easing time constant in seconds. */
export const EASE_SECONDS = 0.2;
const SETTLED = 0.002;

export function openTarget(scrollY: number, distance: number): number {
  return Math.min(1, Math.max(0, 1 - scrollY / Math.max(1, distance)));
}

/** Frame-rate independent exponential easing that snaps once it is visually there. */
export function easeToward(current: number, target: number, seconds: number): number {
  const next = current + (target - current) * (1 - Math.exp(-seconds / EASE_SECONDS));
  return Math.abs(target - next) < SETTLED ? target : next;
}

export function mountSkyExpand(root: HTMLElement): () => void {
  const pin = root.querySelector<HTMLElement>('[data-sky="pin"]');
  if (!pin) return () => {};

  const header = document.querySelector<HTMLElement>('header');
  let distance = 1;
  let current: number | null = null;
  let last = 0;
  let raf = 0;

  const frame = (now: number) => {
    const seconds = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    const target = openTarget(window.scrollY, distance);
    // The first frame jumps straight there: a reload half-way down the page must not animate.
    current = current === null ? target : easeToward(current, target, seconds);
    root.style.setProperty('--sky-open', current.toFixed(4));
    if (current !== target) {
      raf = requestAnimationFrame(frame);
    } else {
      raf = 0;
      last = 0;
    }
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const measure = () => {
    distance = pin.getBoundingClientRect().top + window.scrollY - (header?.offsetHeight ?? 0);
    schedule();
  };

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', measure, { passive: true });
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
  // Whatever sits above the artwork decides where it starts.
  [header, root.previousElementSibling].forEach((el) => { if (el) observer?.observe(el); });
  void document.fonts?.ready.then(measure);
  measure();

  return () => {
    cancelAnimationFrame(raf);
    raf = -1; // a late fonts.ready must not restart the loop
    observer?.disconnect();
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', measure);
    root.style.removeProperty('--sky-open');
  };
}
