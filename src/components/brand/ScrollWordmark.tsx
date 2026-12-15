import { useEffect, useRef, useState } from 'react';
import './scrollWordmark.css';
import {
  WM_DOT_END,
  WM_K,
  WM_ORDER,
  WM_PATHS,
  WM_VB_H,
  WM_VB_Y,
  WM_X,
  frameAt,
  wordmarkWidth,
  type WmLetter,
  type WordmarkFrame,
} from './scrollWordmarkGeometry';

/**
 * Vireek wordmark that physically rebuilds itself on scroll: the letters r-e-e-k tuck behind the V,
 * the "i" shrinks away and its orange dot travels into the mouth of the V, where it pulses softly.
 *
 *   collapsed     false → full wordmark, true → "V + dot". Animates (0.75s) whenever it changes.
 *   height        rendered height in px (width follows the artwork)
 *   reserveSpace  keep the FULL wordmark width as the slot, so neighbours never shift while it morphs
 *   decorative    hide from assistive tech (use when a parent link already carries aria-label)
 *
 * Imperative SVG updates (no React re-render per frame). Honors prefers-reduced-motion (instant swap)
 * and the html[data-vrk-paused] background-tab pause. Colours follow --text-primary / --accent-graphic.
 */
export interface ScrollWordmarkProps {
  collapsed?: boolean;
  height?: number;
  reserveSpace?: boolean;
  decorative?: boolean;
  className?: string;
}

const DURATION_S = 0.75;
const SLIDERS = ['k', 'e2', 'e1', 'r'] as const;

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const slideTransform = (f: WordmarkFrame, n: (typeof SLIDERS)[number]): string => `translate(${f.slide[n].tx} 0)`;
const iTransform = (f: WordmarkFrame): string => `translate(0 100) scale(1 ${f.i.scaleY}) translate(0 -100)`;

export function ScrollWordmark({
  collapsed = false,
  height = 28,
  reserveSpace = true,
  decorative = false,
  className,
}: ScrollWordmarkProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const progress = useRef(collapsed ? 1 : 0);
  const [first] = useState(() => frameAt(collapsed ? 1 : 0));

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const q = (sel: string) => svg.querySelector<SVGElement>(sel);
    const letters = {
      k: q('[data-wm="k"]'),
      e2: q('[data-wm="e2"]'),
      e1: q('[data-wm="e1"]'),
      r: q('[data-wm="r"]'),
      i: q('[data-wm="i"]'),
    };
    const dot = q('[data-wm="dot"]');
    const ring = q('[data-wm="ring"]');
    if (!letters.k || !letters.e2 || !letters.e1 || !letters.r || !letters.i || !dot || !ring) return undefined;

    const apply = (p: number): void => {
      const f = frameAt(p);
      for (const n of SLIDERS) {
        const el = letters[n] as SVGElement;
        el.setAttribute('transform', slideTransform(f, n));
        el.style.opacity = String(f.slide[n].opacity);
      }
      letters.i!.setAttribute('transform', iTransform(f));
      letters.i!.style.opacity = String(f.i.opacity);
      dot.setAttribute('cx', String(f.dot.cx));
      dot.setAttribute('cy', String(f.dot.cy));
      dot.setAttribute('r', String(f.dot.r));
      ring.classList.toggle('is-on', f.settled);
      svg.setAttribute('viewBox', `0 ${WM_VB_Y} ${f.vbw} ${WM_VB_H}`);
      svg.setAttribute('width', String((height * f.vbw) / WM_VB_H));
    };

    const target = collapsed ? 1 : 0;
    if (prefersReducedMotion() || progress.current === target) {
      progress.current = target;
      apply(target);
      return undefined;
    }

    let raf = 0;
    let last = performance.now();
    const tick = (now: number): void => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      const step = dt / DURATION_S;
      progress.current =
        target > progress.current ? Math.min(target, progress.current + step) : Math.max(target, progress.current - step);
      apply(progress.current);
      if (progress.current !== target) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [collapsed, height]);

  const a11y = decorative
    ? ({ 'aria-hidden': true, focusable: 'false' } as const)
    : ({ role: 'img', 'aria-label': 'Vireek' } as const);
  const slot = reserveSpace ? wordmarkWidth(height) : undefined;

  return (
    <span className={className ? `vk-wm ${className}` : 'vk-wm'} style={{ width: slot, height }}>
      <svg
        ref={svgRef}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 ${WM_VB_Y} ${first.vbw} ${WM_VB_H}`}
        width={(height * first.vbw) / WM_VB_H}
        height={height}
        {...a11y}
      >
        {WM_ORDER.map((n: WmLetter) => {
          const isSlider = (SLIDERS as readonly string[]).includes(n);
          const transform = isSlider ? slideTransform(first, n as (typeof SLIDERS)[number]) : n === 'i' ? iTransform(first) : undefined;
          const opacity = isSlider ? first.slide[n as (typeof SLIDERS)[number]].opacity : n === 'i' ? first.i.opacity : 1;
          return (
            <g key={n} data-wm={n} transform={transform} style={{ opacity }}>
              <path
                className="vk-wm__ink"
                d={WM_PATHS[n]}
                transform={`translate(${WM_X[n]} 100) scale(${WM_K} -${WM_K})`}
              />
            </g>
          );
        })}
        <circle data-wm="ring" className={`vk-wm__ring${first.settled ? ' is-on' : ''}`} cx={WM_DOT_END[0]} cy={WM_DOT_END[1]} r={WM_DOT_END[2]} opacity={0} />
        <circle data-wm="dot" className="vk-wm__acc" cx={first.dot.cx} cy={first.dot.cy} r={first.dot.r} />
      </svg>
    </span>
  );
}

export { wordmarkWidth };
export default ScrollWordmark;
