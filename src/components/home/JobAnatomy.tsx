import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useStoriesT } from '@/i18n/homeStoriesNamespace';
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';
import { container, eyebrow, exampleChip, h2, lead, sectionY } from './sectionStyles';

/** Top of the stack first. */
const LAYER_IDS = ['call', 'transcript', 'triage', 'order', 'dispatch', 'calendar', 'texts'] as const;
type LayerId = (typeof LAYER_IDS)[number];

const PERSPECTIVE = 1500;
const LAYER_GAP = 64;
const DEPTH = LAYER_GAP * (LAYER_IDS.length - 1);
const WAVE_BARS = Array.from({ length: 30 }, (_, i) => 18 + Math.round(Math.abs(Math.sin(i * 1.3)) * 82));

type T = (key: string) => string;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border py-1.5 last:border-b-0">
      <dt className="text-xs text-text-secondary">{label}</dt>
      <dd className="text-end text-xs font-semibold text-text-primary">{children}</dd>
    </div>
  );
}

/** The miniature on each layer. Sample data comes from the namespace so it is translated and labelled "example". */
function LayerFace({ id, t }: { id: LayerId; t: T }) {
  const s = (k: string): string => t(`anatomy.sample.${k}`);
  switch (id) {
    case 'call':
      return (
        <div>
          <div className="flex h-16 items-center gap-0.5" aria-hidden="true">
            {WAVE_BARS.map((h, i) => (
              <span key={i} className="flex-1 rounded-full bg-text-primary" style={{ height: `${h}%` }} />
            ))}
          </div>
          <p className="mt-3 flex items-center justify-between text-xs font-semibold text-text-primary">
            <span>{s('incoming')}</span>
            <span className="text-text-secondary">{s('callTime')}</span>
          </p>
        </div>
      );
    case 'transcript':
      return (
        <ul className="space-y-1.5 text-xs">
          <li className="rounded-md bg-bg-tertiary px-2 py-1 text-text-primary">{s('transcript.c1')}</li>
          <li className="rounded-md border border-border px-2 py-1 text-text-secondary">{s('transcript.s1')}</li>
          <li className="rounded-md bg-bg-tertiary px-2 py-1 text-text-primary">{s('transcript.c2')}</li>
        </ul>
      );
    case 'triage':
      return (
        <dl>
          <Row label={s('triage.leak')}>
            <span className="inline-flex items-center gap-1"><Check size={12} aria-hidden="true" />{s('triage.yes')}</span>
          </Row>
          <Row label={s('triage.valve')}>
            <span className="inline-flex items-center gap-1"><Check size={12} aria-hidden="true" />{s('triage.yes')}</span>
          </Row>
          <Row label={s('triage.priority')}>
            <span className="rounded-full bg-accent px-2 py-0.5 text-on-accent">{s('triage.emergency')}</span>
          </Row>
        </dl>
      );
    case 'order':
      return (
        <dl>
          <Row label={s('order.name')}>{s('order.nameValue')}</Row>
          <Row label={s('order.address')}>{s('order.addressValue')}</Row>
          <Row label={s('order.problem')}>{s('order.problemValue')}</Row>
          <Row label={s('triage.priority')}>{s('triage.emergency')}</Row>
          <Row label={s('order.window')}>{s('order.windowValue')}</Row>
        </dl>
      );
    case 'dispatch':
      return (
        <div>
          <svg viewBox="0 0 100 52" className="h-24 w-full rounded-md bg-bg-tertiary" aria-hidden="true">
            <path d="M0 14H100M0 30H100M0 46H100M20 0V52M50 0V52M80 0V52" className="stroke-border" strokeWidth="0.6" fill="none" />
            <path d="M22 44H50V14H78" className="stroke-accent" strokeWidth="1.4" strokeDasharray="3 2.5" fill="none" />
            <rect x="18" y="40" width="8" height="8" rx="1.5" className="fill-current text-text-primary" />
            <circle cx="78" cy="14" r="4" className="fill-accent" />
          </svg>
          <p className="mt-2 flex items-center justify-between text-xs font-semibold text-text-primary">
            <span>{s('dispatch.truck')}</span>
            <span className="text-text-secondary">{s('dispatch.eta')}</span>
          </p>
        </div>
      );
    case 'calendar':
      return (
        <div>
          <p className="text-xs font-semibold text-text-secondary">{s('calendar.day')}</p>
          <div className="mt-2 space-y-1.5" aria-hidden="true">
            <div className="h-5 rounded-md bg-bg-tertiary" />
            <div className="flex h-9 items-center rounded-md bg-accent px-2 text-xs font-semibold text-on-accent">
              {s('order.nameValue')} · {s('order.problemValue')}
            </div>
            <div className="h-5 rounded-md bg-bg-tertiary" />
          </div>
          <p className="mt-2 text-xs font-semibold text-text-primary">{s('calendar.slot')}</p>
        </div>
      );
    case 'texts':
      return (
        <div className="space-y-2 text-xs">
          <div>
            <p className="text-text-secondary">{s('texts.customerLabel')}</p>
            <p className="mt-0.5 rounded-lg bg-bg-tertiary px-2 py-1.5 text-text-primary">{s('texts.customer')}</p>
          </div>
          <div>
            <p className="text-text-secondary">{s('texts.ownerLabel')}</p>
            <p className="mt-0.5 rounded-lg border border-border px-2 py-1.5 text-text-primary">{s('texts.owner')}</p>
          </div>
        </div>
      );
  }
}

/**
 * "One call, seven things done": an exploded 3D stack of what happens to a call. The stack is decorative
 * (aria-hidden); the list beside it carries the same information as real text, so nothing depends on the 3D.
 * Reduced motion: the stack starts spread, does not tilt and never animates.
 */
export function JobAnatomy() {
  const { t } = useStoriesT();
  const reduced = usePrefersReducedMotion();
  const [spread, setSpread] = useState(false);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (reduced) {
      setSpread(true);
      return undefined;
    }
    const el = stageRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setSpread(true);
      return undefined;
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setSpread(true);
        io.disconnect();
      }
    }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, [reduced]);

  const tilt = (e: PointerEvent<HTMLDivElement>): void => {
    if (reduced || !sceneRef.current) return;
    const box = e.currentTarget.getBoundingClientRect();
    const dx = (e.clientX - box.left) / box.width - 0.5;
    const dy = (e.clientY - box.top) / box.height - 0.5;
    sceneRef.current.style.setProperty('--story-rz', `${-38 + dx * 22}deg`);
    sceneRef.current.style.setProperty('--story-rx', `${58 - dy * 16}deg`);
  };
  const untilt = (): void => {
    sceneRef.current?.style.removeProperty('--story-rz');
    sceneRef.current?.style.removeProperty('--story-rx');
  };

  return (
    <section id="job-anatomy" aria-labelledby="anatomy-heading" className={`${sectionY} overflow-hidden border-t border-border`}>
      <div className={`${container} grid items-center gap-10 lg:grid-cols-12`}>
        <div className="lg:col-span-5">
          <p className={eyebrow}>{t('anatomy.eyebrow')}</p>
          <h2 id="anatomy-heading" className={h2}>{t('anatomy.title')}</h2>
          <p className={lead}>{t('anatomy.lead')}</p>

          <ol aria-label={t('anatomy.listLabel')} className="mt-8 border-t border-border">
            {LAYER_IDS.map((id, i) => {
              const on = activeIdx === i;
              return (
                <li key={id} className="border-b border-border">
                  <button
                    type="button"
                    onPointerEnter={() => setActiveIdx(i)}
                    onPointerLeave={() => setActiveIdx(null)}
                    onFocus={() => setActiveIdx(i)}
                    onBlur={() => setActiveIdx(null)}
                    className="focus-ring flex min-h-touch w-full items-start gap-4 py-3 text-start"
                  >
                    <span className="mt-1 w-6 shrink-0 text-xs font-semibold text-text-secondary">{String(i + 1).padStart(2, '0')}</span>
                    <span>
                      <span className={`block text-base font-semibold transition-colors duration-base motion-reduce:transition-none ${on ? 'text-text-primary underline decoration-border underline-offset-4' : 'text-text-primary'}`}>
                        {t(`anatomy.layers.${id}.title`)}
                      </span>
                      <span className="mt-0.5 block text-sm leading-relaxed text-text-secondary">{t(`anatomy.layers.${id}.body`)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button variant="secondary" size="md" aria-pressed={spread} onClick={() => setSpread((v) => !v)}>
              {spread ? t('anatomy.stack') : t('anatomy.spread')}
            </Button>
            <span className={exampleChip}>{t('anatomy.note')}</span>
          </div>
        </div>

        <div
          ref={stageRef}
          aria-hidden="true"
          onPointerMove={tilt}
          onPointerLeave={untilt}
          className="relative flex h-96 items-center justify-center sm:h-[34rem] lg:col-span-7"
          style={{ perspective: PERSPECTIVE }}
        >
          <div
            ref={sceneRef}
            className="relative h-52 w-80 origin-center scale-90 transition-transform duration-slow motion-reduce:transition-none sm:scale-100"
            style={{
              transformStyle: 'preserve-3d',
              transform: `rotateX(var(--story-rx, 58deg)) rotateZ(var(--story-rz, -38deg)) translateZ(${spread ? -DEPTH / 2 : 0}px)`,
            }}
          >
            {LAYER_IDS.map((id, i) => {
              const dim = activeIdx !== null && activeIdx !== i;
              const hot = activeIdx === i;
              return (
                <div
                  key={id}
                  onPointerEnter={() => setActiveIdx(i)}
                  onPointerLeave={() => setActiveIdx(null)}
                  className={`absolute inset-0 overflow-hidden rounded-xl border bg-bg-secondary p-4 shadow-elevation-3 transition-[transform,opacity] duration-slow motion-reduce:transition-none ${
                    hot ? 'border-text-primary' : 'border-border'
                  } ${dim ? 'opacity-30' : 'opacity-100'}`}
                  style={{
                    transform: `translateZ(${spread ? (LAYER_IDS.length - 1 - i) * LAYER_GAP : 0}px)`,
                    transitionDelay: reduced ? undefined : `${spread ? i * 40 : (LAYER_IDS.length - 1 - i) * 30}ms`,
                  }}
                >
                  <p className="mb-2 text-eyebrow font-semibold uppercase text-text-secondary rtl:normal-case">
                    {String(i + 1).padStart(2, '0')} · {t(`anatomy.layers.${id}.title`)}
                  </p>
                  <LayerFace id={id} t={t} />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
