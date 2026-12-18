import { useEffect, useRef, useState } from 'react';
import { SHAPES } from '@/components/brand/vireekMarkGeometry';
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';
import { container, h2, lead, sectionY } from './sectionStyles';

const FIELDS = [
  'Healthcare', 'Education', 'Travel', 'Retail', 'Finance', 'Logistics',
  'Energy', 'Agriculture', 'Legal', 'Property', 'Hospitality', 'Manufacturing',
] as const;

const WEAVE_S = 16;
const V = SHAPES.v;

/** Point at `u` (0..1) along the brand V, in the mark's own coordinates. */
function onMark(u: number): [number, number] {
  const s = Math.min(u, 0.9999) * (V.length - 1);
  const i = Math.floor(s);
  const k = s - i;
  return [V[i][0] + (V[i + 1][0] - V[i][0]) * k, V[i][1] + (V[i + 1][1] - V[i][1]) * k];
}

export function LivingThread() {
  const reduced = usePrefersReducedMotion();
  const [paused, setPaused] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const toneRef = useRef<HTMLDivElement>(null);
  const clock = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    const tones = toneRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !tones || !ctx) return;
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    let visible = typeof IntersectionObserver === 'undefined';
    let ink = '';
    let warm = '';
    let cool = '';
    let family = '';
    const running = !reduced && !paused;

    // Theme colours and the font are read ONCE per theme change, never inside the per-frame draw().
    const readTones = () => {
      [ink, warm, cool] = Array.from(tones.children, (el) => getComputedStyle(el).color);
      family = getComputedStyle(canvas).fontFamily;
    };

    const draw = () => {
      if (!w) return;
      const t = reduced ? WEAVE_S : clock.current;
      const narrow = w < 640;
      const scale = Math.min(w / 260, h / 300);
      const ox = w / 2 - 120 * scale;
      const oy = h * 0.4 - 123 * scale;
      ctx.clearRect(0, 0, w, h);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Horizon: the whole world, not one place.
      const R = ((w * 0.44) ** 2 + 2500) / 100;
      const top = h - 110;
      ctx.strokeStyle = ink;
      ctx.globalAlpha = 0.18;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(w / 2, top + R, R, Math.PI, Math.PI * 2);
      ctx.stroke();

      // The mark gathers strength as threads arrive.
      const woven = Math.min(1, t / WEAVE_S);
      ctx.strokeStyle = warm;
      ctx.shadowColor = warm;
      ctx.shadowBlur = 24 * woven;
      ctx.globalAlpha = 0.1 + 0.9 * woven * woven;
      ctx.lineWidth = 5 * scale;
      ctx.beginPath();
      V.forEach(([x, y], i) => (i ? ctx.lineTo(ox + x * scale, oy + y * scale) : ctx.moveTo(ox + x * scale, oy + y * scale)));
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.font = `600 12px ${family}`;
      ctx.textAlign = 'center';

      FIELDS.forEach((name, i) => {
        const sx = w * (0.06 + (0.88 * i) / (FIELDS.length - 1));
        const sy = top + R - Math.sqrt(R * R - (sx - w / 2) ** 2);
        const age = t - i * 0.9;
        const k = reduced ? 1 : age < 0 ? 0 : (age % 11) / 3.2;
        const e = 1 - (1 - Math.min(1, k)) ** 3;
        const [mx, my] = onMark((i + 0.5) / FIELDS.length);
        const tx = ox + mx * scale;
        const ty = oy + my * scale;
        const at = (u: number): [number, number] => {
          const a = (1 - u) ** 3;
          const b = 3 * (1 - u) ** 2 * u;
          const c = 3 * (1 - u) * u * u;
          const d = u ** 3;
          return [a * sx + b * sx + c * tx + d * tx, a * sy + b * (sy - h * 0.22) + c * (ty + h * 0.2) + d * ty];
        };
        const arrived = k >= 1 || age >= 11;
        const fresh = k > 0 && k < 1.6;

        if (age >= 0) {
          ctx.strokeStyle = cool;
          ctx.globalAlpha = fresh ? 0.85 : 0.2;
          ctx.lineWidth = fresh ? 1.6 : 1;
          ctx.beginPath();
          const end = arrived && !fresh ? 1 : e;
          for (let s = 0; s <= 36; s += 1) ctx.lineTo(...at((s / 36) * end));
          ctx.stroke();
          ctx.fillStyle = arrived ? cool : warm;
          ctx.globalAlpha = 1;
          ctx.beginPath();
          ctx.arc(...at(end), 2.6, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = fresh ? warm : ink;
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(sx, sy, fresh ? 4 : 2, 0, Math.PI * 2);
        ctx.fill();
        // Narrow screens name only the newest thread, so labels never collide.
        if (!narrow) ctx.fillText(name, sx, sy + (i % 2 ? 44 : 24));
        else if (!reduced && age >= 0 && age % 11 < 0.9) ctx.fillText(name, w / 2, h - 24);
      });
      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      clock.current += Math.min(0.05, (now - last) / 1000);
      last = now;
      draw();
      raf = requestAnimationFrame(tick);
    };
    const sync = () => {
      cancelAnimationFrame(raf);
      if (running && visible && !document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      } else draw();
    };
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    };

    readTones();
    // Only a real theme (class) change matters. Off-screen the canvas is not redrawn: sync() redraws it on re-entry.
    const theme = new MutationObserver(() => {
      readTones();
      if (visible) draw();
    });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    const size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    size?.observe(canvas);
    const view =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            sync();
          });
    view?.observe(canvas);
    document.addEventListener('visibilitychange', sync);
    resize();
    sync();

    return () => {
      cancelAnimationFrame(raf);
      theme.disconnect();
      size?.disconnect();
      view?.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [paused, reduced]);

  return (
    <section aria-labelledby="living-thread-title" lang="en" dir="ltr" className={`${sectionY} overflow-hidden bg-bg-primary`}>
      <div className={`${container} text-center`}>
        <h2 id="living-thread-title" className={h2}>
          Every field has a question. One thread carries it through.
        </h2>
        <p className={`${lead} mx-auto`}>
          Wherever a request begins, Vireek picks it up, follows it and stays with it until it is done.
        </p>
      </div>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`Threads from ${FIELDS.join(', ')} weave together into the Vireek mark.`}
        className="mt-8 block h-[520px] w-full font-sans sm:h-[640px]"
      />
      <div ref={toneRef} aria-hidden="true" className="hidden">
        <span className="text-text-primary" />
        <span className="text-accent-graphic" />
        <span className="text-info-graphic" />
      </div>
      {!reduced && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="focus-ring min-h-[44px] rounded-full border border-border px-5 text-sm font-semibold text-text-primary"
          >
            {paused ? 'Play animation' : 'Pause animation'}
          </button>
        </div>
      )}
    </section>
  );
}
