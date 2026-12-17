import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

/** Classes the Accessibility Center puts on <html>. */
const A11Y_CLASSES = ['a11y-reduce-motion', 'a11y-stop-animations'];

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  const mql = typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null;
  mql?.addEventListener('change', onChange);
  return () => {
    observer.disconnect();
    mql?.removeEventListener('change', onChange);
  };
}

function getSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  const { classList } = document.documentElement;
  if (A11Y_CLASSES.some((c) => classList.contains(c))) return true;
  return typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches;
}

/** Live reduced-motion flag (OS setting or Accessibility Center). Server snapshot is `false`. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
