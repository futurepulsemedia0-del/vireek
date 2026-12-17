import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent, type PointerEvent } from 'react';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useStoriesT } from '@/i18n/homeStoriesNamespace';
import { formatCurrency, formatDateTime, formatNumber } from '@/lib/format';
import { FALLBACK_PALETTE, mulberry32, readPalette, rgba, type Palette } from '@/lib/storyCanvas';
import { container, eyebrow, exampleChip, h2, lead, sectionY } from './sectionStyles';

interface TagDef {
  id: string;
  /** Days after a fixed Monday, hour, minute. Only used to format a locale-aware time label. */
  day: number;
  h: number;
  m: number;
  /** Illustrative job value in USD. */
  value: number;
}

const TAG_DEFS: readonly TagDef[] = [
  { id: 't01', day: 0, h: 2, m: 14, value: 850 },
  { id: 't02', day: 0, h: 3, m: 2, value: 620 },
  { id: 't03', day: 0, h: 6, m: 40, value: 1400 },
  { id: 't04', day: 0, h: 7, m: 15, value: 280 },
  { id: 't05', day: 0, h: 9, m: 30, value: 3200 },
  { id: 't06', day: 0, h: 12, m: 5, value: 540 },
  { id: 't07', day: 0, h: 12, m: 41, value: 1100 },
  { id: 't08', day: 0, h: 13, m: 20, value: 240 },
  { id: 't09', day: 0, h: 16, m: 48, value: 460 },
  { id: 't10', day: 0, h: 17, m: 32, value: 190 },
  { id: 't11', day: 1, h: 18, m: 10, value: 1800 },
  { id: 't12', day: 1, h: 20, m: 55, value: 320 },
  { id: 't13', day: 1, h: 22, m: 20, value: 700 },
  { id: 't14', day: 1, h: 23, m: 47, value: 950 },
  { id: 't15', day: 5, h: 8, m: 12, value: 410 },
  { id: 't16', day: 5, h: 11, m: 30, value: 7800 },
  { id: 't17', day: 5, h: 15, m: 9, value: 260 },
  { id: 't18', day: 5, h: 21, m: 40, value: 2400 },
  { id: 't19', day: 6, h: 7, m: 5, value: 380 },
  { id: 't20', day: 6, h: 14, m: 25, value: 1200 },
];

/** Deterministic scatter: the same layout on every render, in tests and across visitors. */
const JITTER = (() => {
  const rnd = mulberry32(7);
  return TAG_DEFS.map(() => [rnd(), rnd()] as const);
})();

const COMPACT_COUNT = 12;

function place(index: number, compact: boolean): { left: string; top: string } {
  const cols = compact ? 2 : 5;
  const count = compact ? COMPACT_COUNT : TAG_DEFS.length;
  const rows = Math.ceil(count / cols);
  const col = index % cols;
  const row = Math.floor(index / cols);
  const [jx, jy] = JITTER[index] ?? [0, 0];
  const left = (col * 100) / cols + 2 + jx * (compact ? 4 : 5);
  const top = (row * 100) / rows + 3 + jy * (compact ? 3 : 5);
  return { left: `${left}%`, top: `${top}%` };
}

const lightRadius = (width: number): number => Math.max(96, Math.min(200, width * 0.17));

/**
 * "What is in the dark?": a dark room where missed calls are only visible inside a moving light.
 * The darkness is a canvas drawn on demand (no animation loop); every call is a real, focusable button whose text
 * is always available to screen readers, and Tab moves the light. "Switch on Sarah" answers them all.
 */
export function CallsInTheDark() {
  const { t, language } = useStoriesT();
  const compact = !useMediaQuery('(min-width: 768px)');
  const roomRef = useRef<HTMLDivElement | null>(null);
  const shadeRef = useRef<HTMLCanvasElement | null>(null);
  const light = useRef({ x: 0, y: 0, placed: false });
  const palette = useRef<Palette>(FALLBACK_PALETTE);
  const raf = useRef(0);
  const [answered, setAnswered] = useState<ReadonlySet<string>>(() => new Set());
  const [lit, setLit] = useState(false);

  const tags = useMemo(() => (compact ? TAG_DEFS.slice(0, COMPACT_COUNT) : TAG_DEFS), [compact]);
  const total = tags.length;
  const labels = useMemo(
    () => tags.map((tag) => formatDateTime(new Date(2026, 0, 5 + tag.day, tag.h, tag.m), { weekday: 'short', hour: 'numeric', minute: '2-digit' }, language)),
    [tags, language],
  );

  const paint = useCallback((): void => {
    const canvas = shadeRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    if (!light.current.placed) light.current = { x: w * 0.5, y: h * 0.55, placed: true };
    const { x, y } = light.current;
    const r = lightRadius(w);
    const pal = palette.current;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = rgba(pal.bg, 0.97);
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createRadialGradient(x, y, r * 0.15, x, y, r);
    g.addColorStop(0, rgba(pal.ink, 1));
    g.addColorStop(0.6, rgba(pal.ink, 0.55));
    g.addColorStop(1, rgba(pal.ink, 0));
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }, []);

  const schedule = useCallback((): void => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      paint();
    });
  }, [paint]);

  useEffect(() => {
    const canvas = shadeRef.current;
    const room = roomRef.current;
    if (!canvas || !room || typeof ResizeObserver === 'undefined') return undefined;
    palette.current = readPalette(room);
    const ro = new ResizeObserver(() => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
      canvas.getContext('2d')?.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint();
    });
    ro.observe(canvas);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf.current);
    };
  }, [paint]);

  const moveLight = (clientX: number, clientY: number): void => {
    const box = roomRef.current?.getBoundingClientRect();
    if (!box) return;
    light.current = { x: clientX - box.left, y: clientY - box.top, placed: true };
    schedule();
  };
  const onPointer = (e: PointerEvent<HTMLDivElement>): void => moveLight(e.clientX, e.clientY);
  const onTagFocus = (e: FocusEvent<HTMLButtonElement>): void => {
    const r = e.currentTarget.getBoundingClientRect();
    moveLight(r.left + r.width / 2, r.top + r.height / 2);
  };

  const answer = (id: string): void => setAnswered((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  const isAnswered = (id: string): boolean => lit || answered.has(id);

  const foundTags = tags.filter((tag) => isAnswered(tag.id));
  const value = foundTags.reduce((sum, tag) => sum + tag.value, 0);

  return (
    <section id="calls-in-the-dark" aria-labelledby="dark-heading" className={`dark overflow-hidden bg-bg-primary text-text-primary ${sectionY} border-t border-border`}>
      <div className={container}>
        <p className={eyebrow}>{t('dark.eyebrow')}</p>
        <h2 id="dark-heading" className={h2}>{t('dark.title')}</h2>
        <p className={lead}>{t('dark.lead')}</p>

        <div
          ref={roomRef}
          role="group"
          aria-label={t('dark.roomLabel')}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          className="relative mt-10 h-[34rem] touch-pan-y overflow-hidden rounded-xl border border-border bg-bg-secondary md:aspect-[16/9] md:h-auto"
        >
          {tags.map((tag, i) => {
            const done = isAnswered(tag.id);
            const pos = place(i, compact);
            return (
              <button
                key={tag.id}
                type="button"
                aria-pressed={done}
                onClick={() => answer(tag.id)}
                onFocus={onTagFocus}
                className={`focus-ring absolute w-36 rounded-lg border p-3 text-start transition-colors duration-slow motion-reduce:transition-none md:w-40 ${
                  done ? 'border-accent bg-accent text-on-accent' : 'border-border bg-bg-primary text-text-primary'
                }`}
                style={{ left: pos.left, top: pos.top, transitionDelay: lit ? `${i * 40}ms` : undefined }}
              >
                <span className={`block text-xs ${done ? 'text-on-accent' : 'text-text-secondary'}`}>
                  {done ? t('dark.answered') : t('dark.missed')} · {labels[i]}
                </span>
                <span className="mt-1 block text-sm font-semibold">{t(`dark.tags.${tag.id}`)}</span>
                <span className={`mt-0.5 block text-xs ${done ? 'text-on-accent' : 'text-text-secondary'}`}>
                  {formatCurrency(tag.value, 'USD', { maximumFractionDigits: 0 }, language)}
                </span>
              </button>
            );
          })}
          <canvas
            ref={shadeRef}
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity motion-reduce:transition-none ${lit ? 'opacity-0' : 'opacity-100'}`}
            style={{ transitionDuration: '900ms' }}
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <p role="status" className="text-base font-semibold text-text-primary">
            {t('dark.counter', {
              found: formatNumber(foundTags.length, undefined, language),
              total: formatNumber(total, undefined, language),
              value: formatCurrency(value, 'USD', { maximumFractionDigits: 0 }, language),
            })}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-note text-text-secondary">{t('dark.hint')}</span>
            <button
              type="button"
              aria-pressed={lit}
              onClick={() => setLit((v) => !v)}
              className="focus-ring min-h-touch rounded-full bg-text-primary px-6 text-sm font-semibold text-bg-primary transition-opacity duration-base hover:opacity-90 motion-reduce:transition-none"
            >
              {lit ? t('dark.dim') : t('dark.lights')}
            </button>
          </div>
        </div>
        <p className="mt-3"><span className={exampleChip}>{t('dark.note')}</span></p>
      </div>
    </section>
  );
}
