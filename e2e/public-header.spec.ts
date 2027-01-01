import { useEffect, useState, type RefObject } from 'react';

export interface HeaderSurface {
  /** Solid colour painted under the header, e.g. "rgb(14, 21, 24)". */
  color: string;
  dark: boolean;
}

type Rgba = [number, number, number, number];

export function parseRgb(value: string): Rgba | null {
  // color-mix() backgrounds compute to color(srgb r g b / a), with channels from 0 to 1.
  const srgb = /^color\(srgb ([^)]+)\)$/.exec(value.trim());
  if (srgb) {
    const [r, g, b, a = 1] = srgb[1].split(/[\s/]+/).filter(Boolean).map(Number);
    return [r, g, b, a].every(Number.isFinite) ? [r * 255, g * 255, b * 255, a] : null;
  }
  const m = /^rgba?\(([^)]+)\)$/.exec(value.trim());
  if (!m) return null;
  const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return [r, g, b, a].every(Number.isFinite) ? [r, g, b, a] : null;
}

export function isDarkColor([r, g, b]: number[]): boolean {
  const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) < 0.18;
}

/** Blends every background under the point (top-most first) until the stack is opaque. */
function surfaceAt(x: number, y: number, header: HTMLElement): number[] | null {
  if (typeof document.elementsFromPoint !== 'function') return null;
  const out = [0, 0, 0];
  let alpha = 0;
  for (const el of document.elementsFromPoint(x, y)) {
    if (header.contains(el)) continue;
    const bg = parseRgb(getComputedStyle(el).backgroundColor);
    if (!bg || bg[3] === 0) continue;
    const weight = bg[3] * (1 - alpha);
    for (let i = 0; i < 3; i++) out[i] += bg[i] * weight;
    alpha += weight;
    if (alpha >= 0.99) break;
  }
  return alpha > 0.5 ? out.map((c) => Math.round(c / alpha)) : null;
}

export function useHeaderSurface(ref: RefObject<HTMLElement>, routeKey: string): HeaderSurface | null {
  const [surface, setSurface] = useState<HeaderSurface | null>(null);

  useEffect(() => {
    let frame = 0;
    let settle = 0;

    const sample = () => {
      frame = 0;
      const header = ref.current;
      if (!header) return;
      const root = document.documentElement.classList;
      // The accessibility high-contrast palette always wins.
      // Probe the page gutter (full-bleed section colour, never a card) at the header's mid-line.
      const rgb = root.contains('a11y-high-contrast') ? null : surfaceAt(4, header.offsetHeight / 2, header);
      const dark = rgb ? isDarkColor(rgb) : false;
      const pageDark = root.contains('dark') || root.contains('a11y-dark-contrast');
      // There is no scoped light palette, so a light block on a dark page keeps the default header.
      const next = rgb && !(pageDark && !dark) ? { color: `rgb(${rgb.join(', ')})`, dark } : null;
      setSurface((prev) => (prev?.color === next?.color && prev?.dark === next?.dark ? prev : next));
    };

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(sample);
    };
    // Theme switches and late content cross-fade their backgrounds, so read again once they settle.
    const scheduleSettled = () => {
      schedule();
      window.clearTimeout(settle);
      settle = window.setTimeout(schedule, 360);
    };

    // A section or page background that is still cross-fading gives an in-between colour: read it again when done.
    const onFaded = (e: TransitionEvent) => {
      if (e.propertyName === 'background-color' && !ref.current?.contains(e.target as Node)) schedule();
    };

    scheduleSettled();
    document.addEventListener('transitionend', onFaded);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const theme = new MutationObserver(scheduleSettled);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const size = typeof ResizeObserver === 'function' ? new ResizeObserver(scheduleSettled) : null;
    size?.observe(document.body);

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('transitionend', onFaded);
      theme.disconnect();
      size?.disconnect();
    };
  }, [ref, routeKey]);

  return surface;
}
