import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ArrowLeft, ArrowRight, CalendarCheck, Camera, MessageSquare, Moon, Pause, Phone, Play, Plug, Route, ShieldCheck, ThumbsUp, TriangleAlert, type LucideIcon,
} from 'lucide-react';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { useMotionLoop } from '@/hooks/useMotionLoop';
import { useHomeT } from '@/i18n/homeNamespace';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { isMotionReduced, subscribeMotion } from '@/lib/motionPolicy';
import { container, sectionY } from './sectionStyles';
import './spotlight.css';

/* Homepage product showcase. Copy: locales/<lng>/home.json `tour.*`. Photos: public/images/spotlight/<key>.webp
   (16:9, subject centred). A missing photo falls back to a tinted card with its icon. */

const ITEMS: ReadonlyArray<{ key: string; icon: LucideIcon; tone: string; href: string }> = [
  { key: 'disp', icon: Route, tone: 'cta', href: '/demo' },
  { key: 'urgent', icon: TriangleAlert, tone: 'danger', href: '/features/live-escalation' },
  { key: 'int', icon: Plug, tone: 'info', href: '/integrations' },
  { key: 'secure', icon: ShieldCheck, tone: 'cta', href: '/security' },
  { key: 'call', icon: Phone, tone: 'cta', href: '/features' },
  { key: 'night', icon: Moon, tone: 'info', href: '/features' },
  { key: 'book', icon: CalendarCheck, tone: 'warning', href: '/features' },
  { key: 'sms', icon: MessageSquare, tone: 'success', href: '/features/sms-text-back' },
  { key: 'photo', icon: Camera, tone: 'warning', href: '/features' },
  { key: 'approve', icon: ThumbsUp, tone: 'success', href: '/features' },
];
const COUNT = ITEMS.length;
const INTERVAL_MS = 5000;
const wrap = (i: number) => ((i % COUNT) + COUNT) % COUNT;

/** Widths of the closed cards as a share of the row (measured from the reference design). */
function sideShares(width: number): number[] {
  if (width < 640) return [0.1, 0.022, 0.016];
  if (width < 900) return [0.13, 0.06, 0.028, 0.008, 0.007];
  return [0.14, 0.062, 0.028, 0.008, 0.006, 0.006];
}

function layout(width: number) {
  const gap = width < 640 ? 6 : 8;
  const sides = sideShares(width).map((s) => Math.max(5, Math.round(s * width)));
  const open = width - sides.reduce((a, b) => a + b, 0) - gap * sides.length;
  const screen = typeof window === 'undefined' ? 800 : window.innerHeight;
  const height = Math.round(Math.min(width < 640 ? open * 1.25 : open * 0.5625, Math.max(260, screen * 0.56)));
  return { gap, sides, open, height };
}

type Box = { x: number; w: number };
type Geometry = ReturnType<typeof layout>;

/** Resting place of card `k` when `active` is open, or null when it is off stage. */
function slot(g: Geometry, k: number, active: number): Box | null {
  const d = wrap(k - active);
  if (d === 0) return { x: 0, w: g.open };
  if (d > g.sides.length) return null;
  return { x: g.open + g.gap + g.sides.slice(0, d - 1).reduce((a, b) => a + b + g.gap, 0), w: g.sides[d - 1]! };
}

/** The start and end box of every card for one move. Forward moves leave at the start and enter at the end. */
function plan(g: Geometry, width: number, now: ReadonlyArray<Box | null>, target: number, dir: number): Array<[Box, Box] | null> {
  const atStart: Box = { x: -(g.open + g.gap), w: g.open };
  const atEnd: Box = { x: width + g.gap, w: g.sides[g.sides.length - 1]! };
  return ITEMS.map((_, k) => {
    const a = now[k] ?? null, b = slot(g, k, target);
    if (!a && !b) return null;
    return [a ?? (dir > 0 ? atEnd : atStart), b ?? (dir > 0 ? atStart : atEnd)];
  });
}

/* Critically damped spring: no overshoot, and it keeps the speed of a flick. */
const STIFF = 11;
const spring = (t: number, v: number) => 1 - Math.exp(-STIFF * t) * (1 + (STIFF - v) * t);

export function Spotlight() {
  const { t } = useHomeT();
  const loop = useMotionLoop<HTMLElement>();
  const motionReduced = useSyncExternalStore(subscribeMotion, isMotionReduced, () => false);
  const reduced = loop.reduced || motionReduced;

  const [active, setActive] = useState(0);
  const [keyboard, setKeyboard] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [missing, setMissing] = useState<Record<string, true>>({});
  const [width, setWidth] = useState(1104);
  const { gap, sides, open, height } = layout(width);

  const trackRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const boxes = useRef<Array<Box | null>>([]);
  const raf = useRef(0);
  const move = useRef({ dir: 1, velocity: 0, width: 0 });
  const drag = useRef<{ x: number; y: number; t: number; dx: number; v: number; on: boolean } | null>(null);
  const clickBlocked = useRef(false);

  const isRtl = () => trackRef.current?.closest('[dir]')?.getAttribute('dir') === 'rtl';

  /** Writes one frame straight to the DOM, so dragging and sliding never re-render React. */
  const paint = useCallback((moves: Array<[Box, Box] | null>, p: number) => {
    const sign = isRtl() ? -1 : 1;
    moves.forEach((m, k) => {
      const el = cardRefs.current[k];
      const box = m ? { x: m[0].x + (m[1].x - m[0].x) * p, w: m[0].w + (m[1].w - m[0].w) * p } : null;
      boxes.current[k] = box;
      if (!el) return;
      el.style.visibility = box ? 'visible' : 'hidden';
      if (!box) return;
      el.style.width = `${box.w}px`;
      el.style.transform = `translate3d(${box.x * sign}px,0,0)`;
    });
  }, []);

  useLayoutEffect(() => {
    if (dragging) return undefined;
    const g = layout(width);
    const { dir, velocity, width: was } = move.current;
    move.current = { dir, velocity: 0, width };
    cancelAnimationFrame(raf.current);
    const rest = () => {
      const all = ITEMS.map((_, k) => { const b = slot(g, k, active); return b ? ([b, b] as [Box, Box]) : null; });
      paint(all, 1);
    };
    if (reduced || was !== width || !boxes.current.some(Boolean)) { rest(); return undefined; }
    const moves = plan(g, width, boxes.current.slice(), active, dir);
    const start = performance.now();
    const frame = (now: number) => {
      const p = spring(Math.max(0, now - start) / 1000, velocity);
      if (p > 0.999) { rest(); return; }
      paint(moves, p);
      raf.current = requestAnimationFrame(frame);
    };
    frame(start);
    return () => cancelAnimationFrame(raf.current);
  }, [active, width, reduced, paint, dragging]);

  const go = useCallback((target: number, dir: number) => { move.current.dir = dir; setActive(wrap(target)); }, []);
  const step = useCallback((d: number) => { move.current.dir = d; setActive((a) => wrap(a + d)); }, []);

  /* Autoplay. Hovering never stops it; Pause, keyboard focus, a drag, a hidden tab or scrolling away do. */
  const playing = loop.running && !reduced && !keyboard && !dragging;
  useEffect(() => {
    if (!playing) return undefined;
    const id = window.setTimeout(() => step(1), INTERVAL_MS);
    return () => window.clearTimeout(id);
  }, [playing, active, step]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => { if (el.clientWidth) setWidth(el.clientWidth); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* Live drag: the row follows the finger or mouse, then springs to the nearest card. */
  const onPointerDown = (e: ReactPointerEvent) => {
    clickBlocked.current = false;
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0, v: 0, on: false };
  };
  const dragBase = useRef<Array<Box | null> | null>(null);
  const onPointerMove = (e: ReactPointerEvent) => {
    const s = drag.current;
    if (!s) return;
    const dx = (e.clientX - s.x) * (isRtl() ? -1 : 1);
    if (!s.on) {
      if (e.pointerType === 'mouse' && e.buttons === 0) { drag.current = null; return; }
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - s.y)) return;
      s.on = true;
      clickBlocked.current = true;
      cancelAnimationFrame(raf.current);
      trackRef.current?.setPointerCapture?.(e.pointerId);
      setDragging(true);
    }
    const dt = Math.max(1, e.timeStamp - s.t);
    s.v = (dx - s.dx) / dt;
    s.dx = dx;
    s.t = e.timeStamp;
    dragBase.current ??= boxes.current.slice();
    const dir = dx < 0 ? 1 : -1;
    const g = layout(width);
    paint(plan(g, width, dragBase.current, wrap(active + dir), dir), Math.min(1, Math.abs(dx) / (g.open + g.gap)));
  };
  const release = (e: ReactPointerEvent) => {
    const s = drag.current;
    drag.current = null;
    dragBase.current = null;
    if (!s?.on) return;
    const dir = s.dx < 0 ? 1 : -1;
    const flick = e.timeStamp - s.t < 80 && Math.abs(s.v) > 0.35 && Math.sign(s.v) === Math.sign(s.dx);
    const commit = e.type !== 'pointercancel' && (flick || Math.abs(s.dx) > (open + gap) * 0.25);
    move.current.dir = commit ? dir : -dir;
    move.current.velocity = commit && flick ? Math.min(6, (Math.abs(s.v) * 1000) / (open + gap)) : 0;
    if (commit) setActive(wrap(active + dir));
    setDragging(false);
  };

  const item = ITEMS[active]!;
  const text = (f: string) => t(`tour.items.${item.key}.${f}`);
  const flip = 'rtl:-scale-x-100';

  return (
    <section
      ref={loop.ref}
      id="tour"
      aria-labelledby="spotlight-title"
      aria-roledescription="carousel"
      className={`sp ${sectionY} border-t border-border`}
      onFocus={(e) => {
        if (e.target instanceof HTMLElement && e.target.dataset.pause !== undefined) return;
        try { if (e.target.matches(':focus-visible')) setKeyboard(true); } catch { /* selector unsupported */ }
      }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setKeyboard(false); }}
    >
      <div className={container}>
        <div className="sp-head">
          <div>
            <h2 id="spotlight-title" className="sp-title">{t('tour.title')}</h2>
            <p className="sp-lead">{t('tour.lead')}</p>
          </div>
          <div className="sp-nav">
            <button type="button" className="sp-btn focus-ring" aria-label={t('tour.controls.prev')} onClick={() => step(-1)}>
              <ArrowLeft size={16} aria-hidden="true" className={flip} />
            </button>
            {!reduced && (
              <button type="button" data-pause="" className="sp-btn focus-ring" aria-label={t(loop.userPaused ? 'tour.controls.play' : 'tour.controls.pause')} onClick={loop.toggle}>
                {loop.userPaused ? <Play size={14} aria-hidden="true" className={flip} /> : <Pause size={14} aria-hidden="true" />}
              </button>
            )}
            <button type="button" className="sp-btn focus-ring" aria-label={t('tour.controls.next')} onClick={() => step(1)}>
              <ArrowRight size={16} aria-hidden="true" className={flip} />
            </button>
          </div>
        </div>

        <div
          ref={trackRef}
          className="sp-track"
          data-dragging={dragging}
          style={{ height, '--open': `${open}px` } as CSSProperties}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={release}
          onPointerCancel={release}
        >
          {ITEMS.map((card, k) => {
            const Icon = card.icon, isOpen = k === active;
            return (
              <div
                key={card.key}
                ref={(el) => { cardRefs.current[k] = el; }}
                aria-hidden="true"
                className={`sp-card sp-${card.tone}`}
                data-open={isOpen}
                data-photo={!missing[card.key]}
                onClick={() => { if (!isOpen && !clickBlocked.current) go(k, wrap(k - active) <= COUNT / 2 ? 1 : -1); }}
              >
                <div className="sp-media">
                  {missing[card.key] ? <Icon size={72} strokeWidth={1.25} /> : (
                    <img src={`/images/spotlight/${card.key}.webp`} alt="" decoding="async" draggable={false} onError={() => setMissing((m) => ({ ...m, [card.key]: true }))} />
                  )}
                </div>
                <p className="sp-cap">{t(`tour.items.${card.key}.title`)}</p>
                <Icon size={26} className="sp-mark" />
              </div>
            );
          })}
        </div>

        <div className="sp-foot" aria-live={playing ? 'off' : 'polite'}>
          <div key={item.key} className="sp-copy">
            <h3>{text('line')}</h3>{' '}
            <p>{text('desc')}</p>
          </div>
          <ButtonLink to={item.href} variant="secondary" size="sm" className="flex-none" onClick={() => trackHomeCta('tour_cta', { item: item.key })}>
            {text('cta')}
            <ArrowRight size={14} aria-hidden="true" className={flip} />
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
