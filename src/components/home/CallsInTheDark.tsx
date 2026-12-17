import { useMemo, useRef, useState, type CSSProperties, type FocusEvent, type PointerEvent } from 'react';
import { PhoneCall, PhoneMissed } from 'lucide-react';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useStoriesT } from '@/i18n/homeStoriesNamespace';
import { formatCurrency, formatDateTime, formatNumber } from '@/lib/format';
import { container, eyebrow, h2, lead, sectionY } from './sectionStyles';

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

const COMPACT_COUNT = 12;

/** The darkness: a soft hole at (--lx, --ly). Unanswered calls stay faintly visible so the room never looks empty. */
const SHADE =
  'radial-gradient(circle clamp(11rem, 24vw, 18rem) at var(--lx, 50%) var(--ly, 40%), transparent 0%, rgb(var(--bg-primary) / 0.25) 45%, rgb(var(--bg-primary) / 0.86) 100%)';

/**
 * "What is in the dark?": a board of missed calls under a moving light. Answered calls rise above the darkness and
 * stay lit. Every call is a real, focusable button and Tab moves the light. "Switch on Sarah" answers them all.
 */
export function CallsInTheDark() {
  const { t, language } = useStoriesT();
  const compact = !useMediaQuery('(min-width: 768px)');
  const roomRef = useRef<HTMLDivElement | null>(null);
  const [answered, setAnswered] = useState<ReadonlySet<string>>(() => new Set());
  const [lit, setLit] = useState(false);

  const tags = useMemo(() => (compact ? TAG_DEFS.slice(0, COMPACT_COUNT) : TAG_DEFS), [compact]);
  const labels = useMemo(
    () => tags.map((tag) => formatDateTime(new Date(2026, 0, 5 + tag.day, tag.h, tag.m), { weekday: 'short', hour: 'numeric', minute: '2-digit' }, language)),
    [tags, language],
  );
  const money = (n: number): string => formatCurrency(n, 'USD', { maximumFractionDigits: 0 }, language);

  /** Written straight to CSS variables: moving the light never re-renders React. */
  const moveLight = (clientX: number, clientY: number): void => {
    const room = roomRef.current;
    if (!room) return;
    const box = room.getBoundingClientRect();
    room.style.setProperty('--lx', `${clientX - box.left}px`);
    room.style.setProperty('--ly', `${clientY - box.top}px`);
  };
  const onPointer = (e: PointerEvent<HTMLDivElement>): void => moveLight(e.clientX, e.clientY);
  const onTagFocus = (e: FocusEvent<HTMLButtonElement>): void => {
    const r = e.currentTarget.getBoundingClientRect();
    moveLight(r.left + r.width / 2, r.top + r.height / 2);
  };

  const answer = (id: string): void => setAnswered((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  const isAnswered = (id: string): boolean => lit || answered.has(id);

  const found = tags.filter((tag) => isAnswered(tag.id));
  const value = found.reduce((sum, tag) => sum + tag.value, 0);
  const progress = found.length / tags.length;

  return (
    <section id="calls-in-the-dark" aria-labelledby="dark-heading" className={`dark overflow-hidden bg-bg-primary text-text-primary ${sectionY} border-t border-border`}>
      <div className={container}>
        <p className={eyebrow}>{t('dark.eyebrow')}</p>
        <h2 id="dark-heading" className={h2}>{t('dark.title')}</h2>
        <p className={lead}>{t('dark.lead')}</p>

        <div className="mt-10 overflow-hidden rounded-2xl border border-border bg-bg-secondary">
          <div className="flex flex-col gap-4 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="min-w-0 flex-1">
              <p role="status" className="text-lg font-semibold tabular-nums text-text-primary">
                {t('dark.counter', {
                  found: formatNumber(found.length, undefined, language),
                  total: formatNumber(tags.length, undefined, language),
                  value: money(value),
                })}
              </p>
              <div aria-hidden="true" className="mt-2 h-1 max-w-sm overflow-hidden rounded-full bg-bg-tertiary">
                <div
                  className="h-full rounded-full bg-accent transition-all duration-slow motion-reduce:transition-none"
                  style={{ width: `${progress * 100}%` }}
                />
              </div>
            </div>
            <button
              type="button"
              aria-pressed={lit}
              onClick={() => setLit((v) => !v)}
              className="focus-ring inline-flex min-h-touch shrink-0 items-center justify-center gap-2 rounded-full bg-text-primary px-6 text-sm font-semibold text-bg-primary transition-opacity duration-base hover:opacity-90 motion-reduce:transition-none"
            >
              <PhoneCall aria-hidden="true" className="h-4 w-4" />
              {lit ? t('dark.dim') : t('dark.lights')}
            </button>
          </div>

          <div
            ref={roomRef}
            role="group"
            aria-label={t('dark.roomLabel')}
            onPointerMove={onPointer}
            onPointerDown={onPointer}
            className="relative isolate grid touch-pan-y grid-cols-2 gap-2 p-3 sm:gap-3 sm:p-4 md:grid-cols-4 lg:grid-cols-5"
          >
            {tags.map((tag, i) => {
              const done = isAnswered(tag.id);
              const Icon = done ? PhoneCall : PhoneMissed;
              const style: CSSProperties = { transitionDelay: lit ? `${i * 35}ms` : undefined };
              return (
                <button
                  key={tag.id}
                  type="button"
                  aria-pressed={done}
                  onClick={() => answer(tag.id)}
                  onFocus={onTagFocus}
                  style={style}
                  className={`focus-ring flex min-h-[8.5rem] min-w-0 flex-col items-start rounded-xl border p-3 text-start transition-colors duration-slow motion-reduce:transition-none sm:p-4 ${
                    done ? 'relative z-20 border-accent bg-accent text-on-accent' : 'border-border bg-bg-primary text-text-primary'
                  }`}
                >
                  <span className={`flex items-center gap-1.5 text-xs font-medium ${done ? 'text-on-accent' : 'text-text-secondary'}`}>
                    <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    {done ? t('dark.answered') : t('dark.missed')}
                  </span>
                  <span className={`mt-1 text-xs tabular-nums ${done ? 'text-on-accent' : 'text-text-secondary'}`}>{labels[i]}</span>
                  <span className="mt-2 text-sm font-semibold leading-snug">{t(`dark.tags.${tag.id}`)}</span>
                  <span className="mt-auto pt-2 text-base font-semibold tabular-nums">{money(tag.value)}</span>
                </button>
              );
            })}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 z-10 transition-opacity duration-slow motion-reduce:transition-none ${lit ? 'opacity-0' : 'opacity-100'}`}
              style={{ background: SHADE }}
            />
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-1 text-note text-text-secondary sm:flex-row sm:justify-between sm:gap-6">
          <p>{t('dark.hint')}</p>
          <p>{t('dark.note')}</p>
        </div>
      </div>
    </section>
  );
}
