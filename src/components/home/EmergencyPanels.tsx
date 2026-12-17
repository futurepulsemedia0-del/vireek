import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ArrowRight, CalendarCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MotionPauseButton } from '@/components/ui/MotionPauseButton';
import { useCanvasLoop, type CanvasFrame } from '@/hooks/useCanvasLoop';
import { useMotionLoop } from '@/hooks/useMotionLoop';
import { useStoriesT } from '@/i18n/homeStoriesNamespace';
import { createPointer, FALLBACK_PALETTE, readPalette, type Palette } from '@/lib/storyCanvas';
import { createScene, type SceneKind } from './stories/emergencyScenes';
import { container, eyebrow, exampleChip, h2, lead, sectionY } from './sectionStyles';

type Urgency = 'emergency' | 'urgent' | 'sameDay' | 'standard';
type TradeId = 'plumbing' | 'electrical' | 'hvac' | 'roofing' | 'locksmith' | 'restoration' | 'garage';

interface TradeDef {
  id: TradeId;
  scene: SceneKind;
  /** Urgency label of the two example calls (a, b). */
  urgencies: readonly [Urgency, Urgency];
}

/** The trades shown in the picker, each with two example calls. Copy: homeStories.json `emergencies.trades.<id>`. */
const TRADE_DEFS: readonly TradeDef[] = [
  { id: 'plumbing', scene: 'water', urgencies: ['emergency', 'urgent'] },
  { id: 'electrical', scene: 'spark', urgencies: ['emergency', 'sameDay'] },
  { id: 'hvac', scene: 'frost', urgencies: ['urgent', 'sameDay'] },
  { id: 'roofing', scene: 'rain', urgencies: ['urgent', 'standard'] },
  { id: 'locksmith', scene: 'lock', urgencies: ['emergency', 'sameDay'] },
  { id: 'restoration', scene: 'smoke', urgencies: ['emergency', 'urgent'] },
  { id: 'garage', scene: 'door', urgencies: ['urgent', 'sameDay'] },
];
/** Public /industries/<slug> page per trade. `garage` has no industry page yet, so it falls back to the index. */
const INDUSTRY_SLUG: Partial<Record<TradeId, string>> = {
  plumbing: 'plumbing',
  electrical: 'electrical',
  hvac: 'hvac',
  roofing: 'roofing',
  locksmith: 'locksmith',
  restoration: 'restoration',
};
const SCENARIOS = ['a', 'b'] as const;
const FADE_MS = 180;
/** Time between two automatic steps, cross-fade included. */
const ROTATE_MS = 2000;
const DWELL_MS = ROTATE_MS - FADE_MS;

/**
 * "Every trade has its own 2 a.m. call": a trade picker, a living canvas scene that reacts to the pointer,
 * and two example calls per trade. The scene is decorative (aria-hidden); every word of the call is real text.
 * Copper marks only "urgent / emergency", never decoration (BRAND_GOVERNANCE).
 */
export function EmergencyPanels() {
  const { t } = useStoriesT();
  const loop = useMotionLoop<HTMLDivElement>();
  const [active, setActive] = useState({ trade: 0, scenario: 0 });
  const [fading, setFading] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  // Rotation waits while the visitor is reading or operating the section.
  const rotating = loop.running && !hovered && !keyboardFocus;
  const pointer = useRef(createPointer());
  const palette = useRef<Palette>(FALLBACK_PALETTE);

  const def = TRADE_DEFS[active.trade] ?? TRADE_DEFS[0];
  const scene = useMemo(() => createScene(def?.scene ?? 'water'), [def?.scene]);

  useEffect(() => {
    palette.current = readPalette(loop.ref.current);
  }, [loop.ref]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const draw = useCallback((frame: CanvasFrame) => scene.draw(frame, pointer.current, palette.current), [scene]);
  const { canvasRef } = useCanvasLoop(draw, { running: loop.running, warmupFrames: 90, resetKey: scene });

  const select = (trade: number, scenario: number): void => {
    if (trade === active.trade && scenario === active.scenario) return;
    window.clearTimeout(timer.current);
    if (loop.reduced) {
      setActive({ trade, scenario });
      return;
    }
    setFading(true);
    timer.current = window.setTimeout(() => {
      setActive({ trade, scenario });
      setFading(false);
    }, FADE_MS);
  };

  useEffect(() => {
    if (!rotating || fading) return;
    const id = window.setTimeout(() => {
      const trade = (active.trade + 1) % TRADE_DEFS.length;
      // Each full lap switches to the other example call, so all of them get shown.
      const scenario = trade === 0 ? (active.scenario + 1) % SCENARIOS.length : active.scenario;
      select(trade, scenario);
    }, DWELL_MS);
    return () => window.clearTimeout(id);
    // `select` is recreated on every render; depending on it would restart the countdown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rotating, fading, active]);

  // Keep the selected trade visible in the horizontally scrolling list on small screens,
  // without ever scrolling the page itself.
  useEffect(() => {
    const list = listRef.current;
    const tab = tabRefs.current[active.trade];
    if (!list || !tab || list.scrollWidth <= list.clientWidth) return;
    const l = list.getBoundingClientRect();
    const b = tab.getBoundingClientRect();
    list.scrollBy?.({ left: b.left - l.left - (l.width - b.width) / 2, behavior: loop.reduced ? 'auto' : 'smooth' });
  }, [active.trade, loop.reduced]);

  const onTabKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const forward = e.key === 'ArrowDown' || e.key === (rtl ? 'ArrowLeft' : 'ArrowRight');
    const back = e.key === 'ArrowUp' || e.key === (rtl ? 'ArrowRight' : 'ArrowLeft');
    if (!forward && !back && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const n = TRADE_DEFS.length;
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (active.trade + (forward ? 1 : -1) + n) % n;
    select(next, 0);
    tabRefs.current[next]?.focus();
  };

  const track = (e: PointerEvent<HTMLDivElement>): void => {
    const box = e.currentTarget.getBoundingClientRect();
    const p = pointer.current;
    p.x = e.clientX - box.left;
    p.y = e.clientY - box.top;
    p.inside = true;
  };

  const tradeId = def?.id ?? 'plumbing';
  const scenario = SCENARIOS[active.scenario] ?? 'a';
  const urgency = def?.urgencies[active.scenario] ?? 'standard';
  const key = `emergencies.trades.${tradeId}`;
  const urgent = urgency === 'emergency' || urgency === 'urgent';
  const fadeClass = `transition-opacity duration-base motion-reduce:transition-none ${fading ? 'opacity-0' : 'opacity-100'}`;

  return (
    <section id="emergencies" aria-labelledby="emergencies-heading" className={`${sectionY} border-t border-border`}>
      <div className={container}>
        <p className={eyebrow}>{t('emergencies.eyebrow')}</p>
        <h2 id="emergencies-heading" className={h2}>{t('emergencies.title')}</h2>
        <p className={lead}>{t('emergencies.lead')}</p>

        <div
          className="mt-10 grid gap-4 lg:grid-cols-12"
          onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHovered(true); }}
          onPointerLeave={() => setHovered(false)}
          onFocus={(e) => setKeyboardFocus(e.target.matches(':focus-visible'))}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setKeyboardFocus(false); }}
        >
          <div
            ref={listRef}
            role="tablist"
            aria-label={t('emergencies.tabsLabel')}
            onKeyDown={onTabKeyDown}
            className="flex gap-2 overflow-x-auto pb-1 lg:col-span-3 lg:flex-col lg:overflow-visible lg:pb-0"
          >
            {TRADE_DEFS.map((trade, i) => {
              const selected = i === active.trade;
              return (
                <button
                  key={trade.id}
                  ref={(el) => { tabRefs.current[i] = el; }}
                  type="button"
                  role="tab"
                  id={`emergencies-tab-${trade.id}`}
                  aria-selected={selected}
                  aria-controls="emergencies-panel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => select(i, 0)}
                  className={`focus-ring relative min-h-touch shrink-0 overflow-hidden rounded-lg border px-4 py-3 text-start transition-colors duration-base motion-reduce:transition-none lg:w-full ${
                    selected ? 'border-text-primary bg-bg-secondary text-text-primary' : 'border-border text-text-secondary hover:text-text-primary'
                  }`}
                >
                  <span className="block text-sm font-semibold">{t(`emergencies.trades.${trade.id}.name`)}</span>
                  <span className="mt-0.5 block font-display text-lg leading-tight">{t(`emergencies.trades.${trade.id}.word`)}</span>
                  {selected && rotating && !fading && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 origin-left animate-rotate-progress bg-text-primary rtl:origin-right"
                      style={{ animationDuration: `${DWELL_MS}ms` }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="dark lg:col-span-9">
            <div
              ref={loop.ref}
              role="tabpanel"
              id="emergencies-panel"
              aria-labelledby={`emergencies-tab-${tradeId}`}
              onPointerMove={track}
              onPointerEnter={track}
              onPointerLeave={() => { pointer.current.inside = false; }}
              onPointerDown={(e) => { track(e); pointer.current.pressed = true; }}
              className="relative isolate aspect-[4/5] touch-pan-y overflow-hidden rounded-xl border border-border bg-bg-primary text-text-primary sm:aspect-[16/10]"
            >
              <canvas ref={canvasRef} aria-hidden="true" className={`absolute inset-0 h-full w-full ${fadeClass}`} />

              <div className="absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-3 p-4 sm:p-5">
                <div role="group" aria-label={t('emergencies.scenariosLabel')} className="flex flex-wrap gap-2">
                  {SCENARIOS.map((s, i) => {
                    const u = def?.urgencies[i] ?? 'standard';
                    const on = i === active.scenario;
                    return (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={on}
                        onClick={() => select(active.trade, i)}
                        className={`focus-ring min-h-touch rounded-full border px-4 text-xs font-semibold transition-colors duration-base motion-reduce:transition-none ${
                          on ? 'border-text-primary bg-text-primary text-bg-primary' : 'border-border bg-bg-primary text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        {t(`emergencies.urgency.${u}`)}
                      </button>
                    );
                  })}
                </div>
                <MotionPauseButton loop={loop} />
              </div>

              <div className={`absolute inset-x-0 bottom-0 z-10 bg-bg-primary/80 p-5 sm:p-8 ${fadeClass}`} aria-live={rotating ? 'off' : 'polite'}>
                <p className="font-display text-display-xl leading-none text-text-primary sm:text-display-2xl">{t(`${key}.word`)}</p>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-text-secondary rtl:normal-case rtl:tracking-normal">{t('emergencies.callerLabel')}</p>
                    <p className="mt-1 font-display text-lg leading-snug text-text-primary sm:text-xl">{t(`${key}.${scenario}.call`)}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-text-secondary rtl:normal-case rtl:tracking-normal">{t('emergencies.sarahLabel')}</p>
                    <p className="mt-1 text-sm leading-relaxed text-text-secondary sm:text-base">{t(`${key}.${scenario}.sarah`)}</p>
                  </div>
                </div>
                <p className={`mt-4 inline-flex min-h-touch items-center gap-2 rounded-full px-4 text-sm font-semibold ${urgent ? 'bg-accent text-on-accent' : 'bg-bg-tertiary text-text-primary'}`}>
                  <CalendarCheck size={16} aria-hidden="true" />
                  <span className="sr-only">{t('emergencies.outcomeLabel')}: </span>
                  {t(`${key}.${scenario}.outcome`)}
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-note text-text-secondary">
              <span>{t('emergencies.hint')}</span>
              <span className={exampleChip}>{t('emergencies.note')}</span>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1">
              {INDUSTRY_SLUG[tradeId] && (
                <Link
                  to={`/industries/${INDUSTRY_SLUG[tradeId]}`}
                  className="focus-ring inline-flex min-h-touch items-center gap-1.5 text-sm font-semibold text-text-primary underline decoration-border underline-offset-4 hover:decoration-text-primary"
                >
                  {t('emergencies.tradeLink', { trade: t(`${key}.name`) })}
                  <ArrowRight size={16} aria-hidden="true" className="rtl:-scale-x-100" />
                </Link>
              )}
              <Link
                to="/industries"
                className="focus-ring inline-flex min-h-touch items-center gap-1.5 text-sm font-semibold text-text-primary underline decoration-border underline-offset-4 hover:decoration-text-primary"
              >
                {t('emergencies.allIndustries')}
                <ArrowRight size={16} aria-hidden="true" className="rtl:-scale-x-100" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
