import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import './vireekMarkSketch.css';
import {
  NET,
  NET_LINKS,
  SEQUENCE,
  SHAPES,
  VIEW_H,
  VIEW_W,
  copyPts,
  easeInOutCubic,
  follow,
  mix,
  pathFor,
  type Pt,
} from './vireekMarkGeometry';
import type { VireekMarkProps } from './VireekMark';

/**
 * Hand-drawn Vireek mark (the "دست‌کشیده" design).
 *
 * Same props and same behaviour contract as the previous VireekMark (size, animated, intro, interactive,
 * loop, decorative, label, className). What changed is the look:
 *   - three pen layers: a brown echo that trails the line, a thin clay sketch line offset by ~2px,
 *     and the main ink line;
 *   - the whole drawing goes through an SVG "boil" filter (feTurbulence + feDisplacementMap) whose seed
 *     changes every 70 ms, so the line wobbles like a pencil;
 *   - the thread → wave → loop → spiral → thread cycle (geometry is shared with vireekMarkGeometry.ts).
 *
 * Under 32 px the plain V is rendered (no filter, no network, no motion). Under prefers-reduced-motion or
 * animated={false} the settled mark is rendered with the wobble frozen. Motion (and the wobble timer) stops
 * while the tab is hidden or the mark is off-screen.
 */

const SEEN_KEY = 'vireek:mark-intro-seen';
const INTRO = 2.2; // seconds
const MORPH = 1.3;
const HOLD = 1.1;
const HOME_HOLD = 3.2;
const AMP = 5.6; // displacement strength of the wobble
const TAU = 0.14; // how far the echo line lags behind (seconds)
const SEED_MS = 70; // wobble frame time
const SW = 6.5;
const SW_SMALL = 9; // under 48 px the line is thicker so the V stays legible
const SKETCH_SW = 3;
const SKETCH_SW_SMALL = 4;

const readSeen = (): boolean => {
  try {
    return window.sessionStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
};
const writeSeen = (): void => {
  try {
    window.sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* storage unavailable (private mode / blocked): the intro simply replays next time */
  }
};
const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const sg = (t: number, a: number, b: number): number => Math.max(0, Math.min(1, (t - a) / (b - a)));

/** The thin clay line: the same anchors nudged by a fixed offset (the doubled vertex stays doubled). */
const sketchOf = (p: readonly Pt[]): string =>
  pathFor(
    p.map((q, i): Pt => {
      const j = i === 7 ? 6 : i;
      return [q[0] + 1.8 * Math.sin(j * 1.7 + 1), q[1] - 1.8 * Math.cos(j * 1.3)];
    }),
  );

/* One shared wobble timer for every mounted mark (instead of one setInterval per mark). */
const wobbleTargets = new Set<SVGFETurbulenceElement>();
let wobbleTimer = 0;
let wobbleSeed = 1;
function subscribeWobble(el: SVGFETurbulenceElement): () => void {
  wobbleTargets.add(el);
  if (!wobbleTimer) {
    wobbleTimer = window.setInterval(() => {
      if (document.hidden) return;
      wobbleSeed = (wobbleSeed % 50) + 1;
      wobbleTargets.forEach((t) => t.setAttribute('seed', String(wobbleSeed)));
    }, SEED_MS);
  }
  return () => {
    wobbleTargets.delete(el);
    if (wobbleTargets.size === 0 && wobbleTimer) {
      window.clearInterval(wobbleTimer);
      wobbleTimer = 0;
    }
  };
}

export function VireekMarkSketch({
  size = 160,
  animated = true,
  intro = 'always',
  interactive = false,
  loop = true,
  decorative = false,
  label = 'Vireek',
  className,
}: VireekMarkProps) {
  const [reduced] = useState(prefersReducedMotion);
  const filterId = `vks${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const tiny = size < 32;
  const still = !animated || reduced || tiny;
  const pts = tiny ? SHAPES.v : SHAPES.thread;
  const end = pts[9];
  const showNet = !tiny;
  const canMorph = interactive && !still;
  const small = size < 48;
  const sw = small ? SW_SMALL : SW;
  const ssw = small ? SKETCH_SW_SMALL : SKETCH_SW;

  const svgRef = useRef<SVGSVGElement>(null);
  const echoRef = useRef<SVGPathElement>(null);
  const sketchRef = useRef<SVGPathElement>(null);
  const mainRef = useRef<SVGPathElement>(null);
  const netRef = useRef<SVGGElement>(null);
  const ringRef = useRef<SVGCircleElement>(null);
  const nodeRef = useRef<SVGCircleElement>(null);
  const turbRef = useRef<SVGFETurbulenceElement>(null);

  useLayoutEffect(() => {
    if (still) return undefined;
    const svg = svgRef.current;
    const echo = echoRef.current;
    const sketch = sketchRef.current;
    const main = mainRef.current;
    const net = netRef.current;
    const ring = ringRef.current;
    const node = nodeRef.current;
    const turb = turbRef.current;
    if (!svg || !echo || !sketch || !main || !net || !ring || !node || !turb) return undefined;

    const strokes = [main, echo, sketch];
    const home = SHAPES.thread;
    const cur: Pt[] = copyPts(home);
    const lag: Pt[] = copyPts(home);
    let from: Pt[] = copyPts(cur);
    let to: readonly Pt[] = home;
    let k = 0;
    let moving = false;
    let t0 = 0;
    let hold = INTRO + HOME_HOLD;
    let b = 0; // network scale (spring)
    let bv = 0;
    let rot = 0;
    let clock = 0; // accumulated animation time (s): pausing off-screen never skips the intro
    let introDone = false;
    let raf = 0;
    let last = 0;
    let visible = true;
    let disposed = false;
    let unsubWobble: (() => void) | null = null;

    if (intro === 'once' && readSeen()) {
      introDone = true;
      b = 1;
      hold = HOME_HOLD;
    } else {
      for (const p of strokes) {
        p.style.strokeDasharray = '1';
        p.style.strokeDashoffset = '1';
      }
    }

    const write = (appear: number): void => {
      const p = cur[9];
      main.setAttribute('d', pathFor(cur));
      echo.setAttribute('d', pathFor(lag));
      sketch.setAttribute('d', sketchOf(lag));
      const r = (11 + 3 * Math.min(b, 1.3)) * appear;
      node.setAttribute('cx', String(p[0]));
      node.setAttribute('cy', String(p[1]));
      node.setAttribute('r', String(r));
      ring.setAttribute('cx', String(p[0]));
      ring.setAttribute('cy', String(p[1]));
      ring.setAttribute('r', String(r + 7));
      ring.setAttribute('opacity', String(0.3 * appear));
      if (b < 0.01) net.setAttribute('display', 'none');
      else {
        net.removeAttribute('display');
        net.setAttribute('transform', `translate(${p[0]} ${p[1]}) rotate(${rot}) scale(${b})`);
        net.style.opacity = String(Math.min(b, 1));
      }
    };

    const start = (): void => {
      k = (k + 1) % SEQUENCE.length;
      from = copyPts(cur);
      to = SHAPES[SEQUENCE[k]];
      t0 = clock;
      moving = true;
    };

    const canRun = (): boolean => visible && !document.hidden;

    const syncWobble = (): void => {
      if (canRun() && !unsubWobble) unsubWobble = subscribeWobble(turb);
      else if (!canRun() && unsubWobble) {
        unsubWobble();
        unsubWobble = null;
      }
    };

    const frame = (now: number): void => {
      raf = 0;
      if (disposed || !canRun()) return;
      const dt = Math.min(Math.max((now - last) / 1000, 0), 0.05);
      last = now;
      clock += dt;

      const iu = Math.min(clock / INTRO, 1);
      if (!introDone) {
        main.style.strokeDashoffset = String(Math.pow(1 - iu, 3));
        const o2 = String(Math.pow(1 - sg(clock, 0.1, INTRO + 0.1), 3));
        echo.style.strokeDashoffset = o2;
        sketch.style.strokeDashoffset = o2;
        if (iu >= 1) {
          introDone = true;
          for (const p of strokes) {
            p.style.strokeDasharray = 'none';
            p.style.strokeDashoffset = '0';
          }
          if (intro === 'once') writeSeen();
        }
      }
      if (introDone && !moving && (k !== 0 || loop) && clock >= hold) start();
      if (moving) {
        const u = Math.min((clock - t0) / MORPH, 1);
        mix(cur, from, to, easeInOutCubic(u));
        if (u >= 1) {
          moving = false;
          hold = clock + (k === 0 ? HOME_HOLD : HOLD);
        }
      }

      const atHome = introDone && !moving && k === 0;
      bv += (((atHome ? 1 : 0) - b) * 230 - bv * 16) * dt;
      b = Math.max(0, b + bv * dt);
      rot = atHome ? 3 * Math.sin(clock * 1.6) : 0;
      follow(lag, cur, dt, TAU);

      write(introDone ? 1 : Math.max(0, (iu - 0.85) / 0.15));
      raf = requestAnimationFrame(frame);
    };

    const wake = (): void => {
      if (disposed || raf || !canRun()) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const play = (): void => {
      if (introDone && !moving && k === 0) {
        start();
        wake();
      }
    };
    const onVisibility = (): void => {
      syncWobble();
      if (canRun()) wake();
    };

    if (canMorph) svg.addEventListener('pointerdown', play);
    document.addEventListener('visibilitychange', onVisibility);
    svg.addEventListener('vk-play', play);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        syncWobble();
        if (visible) wake();
      });
      observer.observe(svg);
    }

    write(introDone ? 1 : 0);
    syncWobble();
    wake();

    return () => {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      observer?.disconnect();
      unsubWobble?.();
      svg.removeEventListener('pointerdown', play);
      svg.removeEventListener('vk-play', play);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [still, intro, canMorph, loop]);

  const onKeyDown = (ev: KeyboardEvent<SVGSVGElement>): void => {
    if (!canMorph || (ev.key !== 'Enter' && ev.key !== ' ')) return;
    ev.preventDefault();
    svgRef.current?.dispatchEvent(new Event('vk-play'));
  };

  const a11y = decorative
    ? ({ 'aria-hidden': true } as const)
    : canMorph
      ? ({ role: 'button', 'aria-label': `${label} — play animation`, tabIndex: 0 } as const)
      : ({ role: 'img', 'aria-label': label } as const);

  return (
    <svg
      ref={svgRef}
      className={className ? `vk-mark vks ${className}` : 'vk-mark vks'}
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      width={size}
      height={Math.round((size * VIEW_H) / VIEW_W)}
      focusable="false"
      data-still={still ? '' : undefined}
      data-interactive={canMorph ? '' : undefined}
      onKeyDown={onKeyDown}
      {...a11y}
    >
      {!tiny && (
        <defs>
          <filter id={filterId} filterUnits="userSpaceOnUse" x={-40} y={-40} width={VIEW_W + 80} height={VIEW_H + 80}>
            <feTurbulence ref={turbRef} type="fractalNoise" baseFrequency=".022" numOctaves={2} seed={1} />
            <feDisplacementMap in="SourceGraphic" scale={AMP} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      )}
      <g filter={tiny ? undefined : `url(#${filterId})`}>
        {!still && <path ref={echoRef} className="vks-echo" d={pathFor(pts)} strokeWidth={sw} pathLength={1} />}
        {!tiny && <path ref={sketchRef} className="vks-sketch" d={sketchOf(pts)} strokeWidth={ssw} pathLength={1} />}
        <path ref={mainRef} className="vks-main" d={pathFor(pts)} strokeWidth={sw} pathLength={1} />
        {!tiny && <circle ref={ringRef} className="vks-ring" cx={end[0]} cy={end[1]} r={21} opacity={0.3} />}
        {showNet && (
          <g ref={netRef} className="vks-net" transform={`translate(${end[0]} ${end[1]})`}>
            {NET_LINKS.map(([a, c]) => (
              <line key={`l${a}${c}`} className="vks-link" x1={NET[a][0]} y1={NET[a][1]} x2={NET[c][0]} y2={NET[c][1]} />
            ))}
            {NET.map((q, i) => (
              <line key={`s${i}`} className="vks-link vks-spoke" x1={0} y1={0} x2={q[0]} y2={q[1]} />
            ))}
            {NET.map((q, i) => (
              <circle key={`c${i}`} className="vks-dot" cx={q[0]} cy={q[1]} r={q[2]} />
            ))}
          </g>
        )}
        <circle ref={nodeRef} className="vks-dot vks-node" cx={end[0]} cy={end[1]} r={showNet ? 14 : 11} />
      </g>
    </svg>
  );
}
