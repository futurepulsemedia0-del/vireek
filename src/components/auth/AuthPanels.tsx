import { useEffect, useRef, useState, type RefObject } from 'react';
import { VireekMark } from '@/components/brand/VireekMark';
import { AuthIcon } from './AuthIcon';

/* ------------------------------------------------------------------ */
/*  Reduced motion: OS setting OR the Accessibility Center class       */
/* ------------------------------------------------------------------ */

export function useAuthReducedMotion(): boolean {
  const read = () =>
    typeof window !== 'undefined' &&
    ((typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
      document.documentElement.classList.contains('a11y-reduce-motion'));
  const [rm, setRm] = useState(read);
  useEffect(() => {
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const update = () => setRm(read());
    mq?.addEventListener('change', update);
    const mo = new MutationObserver(update);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    update();
    return () => {
      mq?.removeEventListener('change', update);
      mo.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return rm;
}

/** Shared pause/play state for ambient canvases (WCAG 2.2.2: the moving background can always be paused). */
export function usePlayState(reduced: boolean) {
  const [playing, setPlaying] = useState(!reduced);
  const playRef = useRef(playing);
  const wakeRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    setPlaying(!reduced);
  }, [reduced]);
  useEffect(() => {
    playRef.current = playing;
    wakeRef.current();
  }, [playing]);
  return { playing, setPlaying, playRef, wakeRef };
}

export function PlayButton({ playing, onToggle, className = 'vk-amb-pp' }: { playing: boolean; onToggle: () => void; className?: string }) {
  return (
    <button type="button" className={`vk-play ${className}`} onClick={onToggle} aria-label={playing ? 'Pause' : 'Play'} aria-pressed={!playing}>
      <AuthIcon name={playing ? 'pause' : 'play'} />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Tide — ambient water canvas scene + the big animated mark. Sign-up panel. */
/* ------------------------------------------------------------------ */

const TOK = ['bg-page', 'bg-card', 'bg-well', 'border', 'border-strong', 'clay-graphic', 'clay-tint', 'clay-tint-border', 'text-muted'] as const;
type TideTokens = Record<string, string>;
const ssm = (a: number, b: number, x: number) => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const calmAt = (x: number, y: number, w: number, h: number) => ssm(0.55, 1.15, Math.hypot((x - w / 2) / (w * 0.36), (y - h * 0.5) / (h * 0.27)));

function drawTide(ctx: CanvasRenderingContext2D, tk: TideTokens, w: number, h: number, t: number) {
  const TC = (n: string, a = 1) => `rgba(${tk[n]},${a})`;
  ctx.fillStyle = TC('bg-page');
  ctx.fillRect(0, 0, w, h);
  const hz = h * 0.6;
  const K = 26;
  /* quiet pad behind the mark so its line reads cleanly against the water */
  const mw = Math.max(240, Math.min(window.innerWidth * 0.32, w * 0.92, h * 0.62, 440));
  const pad = ctx.createRadialGradient(w / 2, h / 2, mw * 0.2, w / 2, h / 2, mw * 0.62);
  pad.addColorStop(0, TC('bg-page', 0.88));
  pad.addColorStop(0.7, TC('bg-page', 0.55));
  pad.addColorStop(1, TC('bg-page', 0));
  ctx.fillStyle = pad;
  ctx.fillRect(w / 2 - mw, h / 2 - mw, mw * 2, mw * 2);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = TC('border-strong', 0.8);
  ctx.beginPath();
  ctx.moveTo(0, hz);
  ctx.lineTo(w, hz);
  ctx.stroke();
  for (let k = 1; k <= K; k++) {
    const f = Math.pow(k / K, 1.7);
    const y0 = hz + (h - hz) * f;
    const amp = 1.5 + 12 * f;
    const wl = 0.02 - 0.013 * f;
    ctx.lineWidth = 1 + f * 1.2;
    let prev: [number, number] | null = null;
    for (let x = 0; x <= w + 10; x += 10) {
      const y = y0 + amp * Math.sin(x * wl + t * (0.5 + f * 0.4) + k * 1.7) + amp * 0.5 * Math.sin(x * wl * 2.3 - t * 0.4 + k);
      if (prev) {
        ctx.strokeStyle = TC('border-strong', calmAt(x, y, w, h) * (0.25 + 0.55 * f));
        ctx.beginPath();
        ctx.moveTo(prev[0], prev[1]);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      prev = [x, y];
    }
  }
}

function readTideTokens(host: HTMLElement): TideTokens {
  const app = (host.closest('.vk-app') as HTMLElement | null) ?? document.documentElement;
  const cs = getComputedStyle(app);
  const out: TideTokens = {};
  TOK.forEach((n) => {
    out[n] = cs.getPropertyValue(`--${n}`).trim().split(/\s+/).join(',');
  });
  return out;
}

export function TidePanel() {
  const hostRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const reduced = useAuthReducedMotion();
  const { playing, setPlaying, playRef, wakeRef } = usePlayState(reduced);

  useEffect(() => {
    const host = hostRef.current;
    const cv = cvRef.current;
    const ctx = cv?.getContext('2d');
    if (!host || !cv || !ctx) return undefined;
    let tk = readTideTokens(host);
    let T = 18;
    let vis = true;
    let raf = 0;
    let last = 0;
    let W = 0;
    let H = 0;
    let dead = false;
    const draw = () => drawTide(ctx, tk, W, H, T);
    const size = () => {
      const r = host.getBoundingClientRect();
      const d = Math.min(window.devicePixelRatio || 1, 2);
      W = r.width;
      H = r.height;
      if (!W) return;
      cv.width = W * d;
      cv.height = H * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      draw();
    };
    const tick = (now: number) => {
      raf = 0;
      if (dead || !playRef.current || !vis || document.hidden) return;
      T += Math.min((now - last) / 1000, 0.05);
      last = now;
      draw();
      raf = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (!raf && !dead && playRef.current && vis && !document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    wakeRef.current = wake;
    const io = new IntersectionObserver(([e]) => {
      vis = e.isIntersecting;
      wake();
    });
    io.observe(host);
    const ro = new ResizeObserver(size);
    ro.observe(host);
    /* light ⇄ dark (or high-contrast): re-read the tokens and repaint */
    const mo = new MutationObserver(() => {
      tk = readTideTokens(host);
      draw();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    document.addEventListener('visibilitychange', wake);
    size();
    wake();
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      mo.disconnect();
      document.removeEventListener('visibilitychange', wake);
      wakeRef.current = () => undefined;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const animated = playing && !reduced;
  return (
    <div ref={hostRef} className="vk-filmhost" data-testid="auth-tide">
      <canvas ref={cvRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
      <div className="vk-amb-mark">
        <VireekMark key={animated ? 'a' : 's'} size={440} className="" animated={animated} intro="once" interactive={animated} loop decorative />
      </div>
      <PlayButton playing={playing} onToggle={() => setPlaying((p) => !p)} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Story — invite panels                                              */
/* ------------------------------------------------------------------ */

export function StartList({ labels }: { labels?: readonly string[] }) {
  const items = labels ?? ['Create your account', 'Connect your phone number', 'Take your first call'];
  return (
    <div className="vk-start">
      <h3>Getting started</h3>
      <ol>
        {items.map((x, i) => (
          <li key={x}>
            <i>{i + 1}</i>
            <span>{x}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function StoryPanelMark({ markRef }: { markRef?: RefObject<HTMLDivElement> }) {
  const reduced = useAuthReducedMotion();
  return (
    <div className="vk-panelmark" ref={markRef}>
      <VireekMark size={340} animated={!reduced} intro="once" interactive={!reduced} loop={false} decorative />
    </div>
  );
}
