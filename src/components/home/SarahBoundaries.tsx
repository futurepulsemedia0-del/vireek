import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { motion, useAnimationFrame, useInView, useMotionValue } from 'framer-motion';
import { Check, Pause, PhoneForwarded, Play, ShieldCheck, type LucideIcon } from 'lucide-react';
import { LIVE_DEMO_SECTION_ID } from '@/lib/site';
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';
import { TONES, container, eyebrow, h2, textLink, type Tone } from './sectionStyles';

type Outcome = 'handles' | 'handsOver' | 'holdsBack';

const OUTCOMES: Record<Outcome, { label: string; short: string; tone: Tone; icon: LucideIcon }> = {
  handles: { label: 'Sarah handles it', short: 'Handled', tone: 'success', icon: Check },
  handsOver: { label: 'Your team takes over', short: 'Your team', tone: 'warning', icon: PhoneForwarded },
  holdsBack: { label: 'Sarah will not guess', short: 'No guessing', tone: 'info', icon: ShieldCheck },
};

/** Claims are limited to behaviour described in the FAQ, pricing features and agent instructions. */
const CASES: readonly { caller: string; short: string; reply: string; outcome: Outcome; rule: string; note?: string }[] = [
  {
    caller: 'Can someone come out Thursday morning?',
    short: 'Book a visit',
    reply: 'Let me check the calendar and find you a time that is actually open.',
    outcome: 'handles',
    rule: 'She books from your calendar and is instructed never to offer a time the calendar did not return.',
  },
  {
    caller: 'A pipe just burst and water is everywhere.',
    short: 'Emergency',
    reply: 'That sounds urgent. I am flagging this as an emergency now.',
    outcome: 'handsOver',
    rule: 'Urgent language marks the call as an emergency, so it does not sit in a voicemail box.',
    note: 'Warm transfer to your on-call person is included on the Professional plan and above.',
  },
  {
    caller: 'How much will it cost to fix my water heater?',
    short: 'Price question',
    reply: 'I do not want to guess at a price. The team will confirm it for you.',
    outcome: 'holdsBack',
    rule: 'She is instructed not to invent prices, discounts or guarantees that you have not given her.',
  },
  {
    caller: 'I would rather talk to a real person.',
    short: 'Wants a person',
    reply: 'Of course. I will make sure someone from the team follows up with you.',
    outcome: 'handsOver',
    rule: 'Sarah is software and says so. A caller who asks for a person is told that someone will follow up.',
  },
  {
    caller: 'Do you service my kind of system?',
    short: 'Unsure fit',
    reply: 'I am not certain about that one. I can pass your question to the team.',
    outcome: 'holdsBack',
    rule: 'Facts about your business come from what you told her. When the answer is not there, she says so.',
  },
];

/** How long each call stays on stage while the tour is playing. */
const CASE_MS = 7000;
const WAVE = [0.4, 0.8, 0.55, 1, 0.7, 0.9, 0.45, 0.75, 0.5];
const ROUTES = Object.keys(OUTCOMES) as Outcome[];
const EASE = [0.16, 1, 0.3, 1] as const;

/** Seconds at which the decision lands: just after the last word of the reply. */
const decidedAt = (reply: string): number => 0.6 + reply.split(' ').length * 0.05 + 0.1;

/** The voice bars run on the compositor (CSS), not as nine JS-driven animations. */
const WAVE_CSS = `
.sb-wave span{transform:scaleY(var(--peak));transform-origin:center}
.sb-wave[data-play='true'] span{animation:sb-wave var(--dur) ease-in-out var(--delay) infinite alternate}
@keyframes sb-wave{from{transform:scaleY(.2)}to{transform:scaleY(var(--peak))}}
`;

type CaseItem = (typeof CASES)[number];

/** One call. All five are stacked in the same grid cell, so the stage is always as tall as the tallest call and never jumps. */
function CasePanel({ item, active, reduced }: { item: CaseItem; active: boolean; reduced: boolean }) {
  const outcome = OUTCOMES[item.outcome];
  const Icon = outcome.icon;
  const words = item.reply.split(' ');
  const decided = decidedAt(item.reply);
  const still = reduced || !active;

  const enter = (delay: number, y = 8) => ({
    initial: still ? false : ({ opacity: 0, y } as const),
    animate: { opacity: 1, y: 0 },
    transition: { delay: still ? 0 : delay, duration: still ? 0 : 0.4, ease: EASE },
  });

  return (
    <div aria-hidden={!active} className={`col-start-1 row-start-1 flex min-w-0 flex-col ${active ? '' : 'invisible'}`}>
      <div className="flex flex-col gap-2.5">
        <motion.p {...enter(0)} className="max-w-[88%] self-end rounded-surface rounded-ee-sm bg-bg-tertiary px-3.5 py-2.5 text-sm sm:text-base">
          <span className="sr-only">Caller: </span>
          {item.caller}
        </motion.p>
        <motion.p {...enter(0.4)} className="max-w-[92%] self-start rounded-surface rounded-es-sm bg-text-primary px-3.5 py-2.5 text-sm text-bg-primary sm:text-base">
          <span className="mb-0.5 block text-xs font-semibold">Sarah</span>
          {active && !reduced
            ? words.map((word, i) => (
                <motion.span key={`${word}-${i}`} {...enter(0.6 + i * 0.05, 0)}>
                  {word}{' '}
                </motion.span>
              ))
            : item.reply}
        </motion.p>
      </div>

      <motion.div {...enter(decided + 0.1)} className="mt-4">
        <p className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold ${TONES[outcome.tone].chip}`}>
          <Icon aria-hidden="true" className="h-4 w-4" />
          {outcome.label}
        </p>
        <p className="mt-2.5 text-sm leading-relaxed sm:text-[0.9375rem]">{item.rule}</p>
        {item.note && <p className="mt-1.5 text-xs leading-relaxed text-text-secondary sm:text-sm">{item.note}</p>}
      </motion.div>
    </div>
  );
}

export function SarahBoundaries() {
  const reduced = usePrefersReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const inView = useInView(rootRef, { amount: 0.3 });
  const uid = useId();
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const progress = useMotionValue(0);

  const active = CASES[index];
  const activeOutcome = OUTCOMES[active.outcome];
  const decided = decidedAt(active.reply);
  const playing = auto && !hovered && !focused && inView && !reduced;
  const tabId = (i: number) => `${uid}-tab-${i}`;
  const panelId = `${uid}-panel`;

  useAnimationFrame((_, delta) => {
    if (!playing) return;
    const next = progress.get() + Math.min(delta, 100) / CASE_MS;
    if (next < 1) {
      progress.set(next);
      return;
    }
    progress.set(0);
    setIndex((i) => (i + 1) % CASES.length);
  });

  /** On phones the callers are a horizontal strip: keep the active one centred (direction-agnostic, never scrolls the page). */
  useEffect(() => {
    const list = listRef.current;
    const btn = tabRefs.current[index];
    if (!list || !btn || list.scrollWidth <= list.clientWidth + 1) return;
    const b = btn.getBoundingClientRect();
    const l = list.getBoundingClientRect();
    const delta = b.left + b.width / 2 - (l.left + l.width / 2);
    list.scrollBy({ left: delta, behavior: reduced ? 'auto' : 'smooth' });
  }, [index, reduced]);

  const select = (i: number): void => {
    setAuto(false);
    progress.set(0);
    setIndex(i);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = rtl ? 'ArrowRight' : 'ArrowLeft';
    let to = index;
    if (e.key === 'ArrowDown' || e.key === forward) to = (index + 1) % CASES.length;
    else if (e.key === 'ArrowUp' || e.key === back) to = (index - 1 + CASES.length) % CASES.length;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = CASES.length - 1;
    else return;
    e.preventDefault();
    select(to);
    tabRefs.current[to]?.focus({ preventScroll: true });
  };

  return (
    <section id="what-sarah-does" aria-labelledby="boundaries-heading" className="py-12 sm:py-16 lg:py-20">
      <style>{WAVE_CSS}</style>
      <div className={container}>
        <div
          ref={rootRef}
          onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHovered(true); }}
          onPointerLeave={() => setHovered(false)}
          onFocusCapture={() => setFocused(true)}
          onBlurCapture={() => setFocused(false)}
          className="grid gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:items-stretch lg:gap-x-10 lg:gap-y-0"
        >
          {/* Heading + callers. On laptops this is the left column; on tablets and phones it is a heading with a swipeable strip. */}
          <div className="min-w-0">
            <p className={eyebrow}>You stay in control</p>
            <h2 id="boundaries-heading" className={`${h2} !mt-2`}>What Sarah does, and what she leaves to you.</h2>
            <p className="mt-3 max-w-xl text-base leading-relaxed text-text-secondary">
              Your reputation is on every call. Pick something a customer might say and watch how it is meant to go.
            </p>

            <div
              ref={listRef}
              role="tablist"
              aria-label="Things a caller might say"
              aria-orientation="vertical"
              onKeyDown={onKeyDown}
              className="no-scrollbar relative -mx-5 mt-5 flex snap-x gap-2 overflow-x-auto px-5 pb-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:mt-6 lg:snap-none lg:flex-col lg:gap-0 lg:divide-y lg:divide-border lg:overflow-hidden lg:rounded-xl lg:border lg:border-border lg:bg-bg-secondary lg:p-0"
            >
              {CASES.map((c, i) => {
                const item = OUTCOMES[c.outcome];
                const on = i === index;
                return (
                  <button
                    key={c.caller}
                    ref={(el) => { tabRefs.current[i] = el; }}
                    id={tabId(i)}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    aria-controls={panelId}
                    tabIndex={on ? 0 : -1}
                    onClick={() => select(i)}
                    className={[
                      'focus-ring relative flex shrink-0 snap-start items-center gap-2.5 text-start transition-colors duration-base motion-reduce:transition-none',
                      'min-h-touch rounded-full border px-4 text-sm font-medium',
                      'lg:min-h-0 lg:w-full lg:rounded-none lg:border-0 lg:px-5 lg:py-3',
                      on
                        ? 'border-transparent bg-surface-inverse text-on-inverse lg:bg-bg-tertiary lg:text-text-primary'
                        : 'border-border bg-bg-secondary text-text-primary hover:bg-bg-tertiary',
                      on ? 'lg:before:absolute lg:before:inset-y-0 lg:before:start-0 lg:before:w-0.5 lg:before:bg-accent' : '',
                    ].join(' ')}
                  >
                    <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${TONES[item.tone].dot}`} />
                    {/* Phones and tablets: a short label. Laptops: the caller's own words plus who handles it. */}
                    <span className="whitespace-nowrap lg:hidden">{c.short}</span>
                    <span className="hidden min-w-0 lg:block">
                      <span className={`block text-[0.9375rem] leading-snug ${on ? 'font-semibold' : 'font-medium'}`}>{c.caller}</span>
                      <span className="mt-0.5 block text-xs font-normal text-text-secondary">{item.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* The call */}
          <div className="dark relative flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-bg-primary text-text-primary">
            <div className="flex h-12 items-center justify-between gap-3 border-b border-border px-4 sm:px-6">
              <div className="flex items-center gap-2.5">
                <span aria-hidden="true" data-play={playing} className="sb-wave flex h-5 items-center gap-0.5">
                  {WAVE.map((peak, i) => (
                    <span
                      key={i}
                      className="h-full w-0.5 rounded-full bg-accent"
                      style={{ '--peak': playing ? peak : peak * 0.5, '--dur': `${0.7 + (i % 3) * 0.15}s`, '--delay': `${i * -0.09}s` } as CSSProperties}
                    />
                  ))}
                </span>
                <p className="text-sm font-medium text-text-secondary">Example call</p>
              </div>
              {!reduced && (
                <button
                  type="button"
                  onClick={() => setAuto((v) => !v)}
                  aria-label={auto ? 'Pause the call tour' : 'Play the call tour'}
                  className="focus-ring flex min-h-touch min-w-touch items-center justify-center rounded-full text-text-primary hover:bg-bg-tertiary"
                >
                  {auto ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                </button>
              )}
            </div>

            <div className="flex flex-1 flex-col p-4 sm:p-6">
              <div role="tabpanel" id={panelId} aria-labelledby={tabId(index)} aria-live={auto ? 'off' : 'polite'} className="grid">
                {CASES.map((c, i) => (
                  <CasePanel key={`${c.caller}-${i === index}`} item={c} active={i === index} reduced={reduced} />
                ))}
              </div>

              {/* Where the call ends up. On phones the chip above already says it, so the strip is hidden. */}
              <ul aria-hidden="true" className="mt-auto hidden grid-cols-3 gap-2 pt-5 sm:grid">
                {ROUTES.map((route) => {
                  const { icon: RouteIcon, tone, short } = OUTCOMES[route];
                  const on = route === active.outcome;
                  return (
                    <li key={route} className="relative flex items-center justify-center gap-2 rounded-lg border border-border px-2 py-2 text-xs">
                      {on && (
                        <motion.span
                          key={index}
                          className={`absolute inset-0 rounded-lg border ${TONES[tone].chip}`}
                          initial={reduced ? false : { opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ delay: reduced ? 0 : decided, duration: reduced ? 0 : 0.35, ease: EASE }}
                        />
                      )}
                      <RouteIcon className="relative h-4 w-4 shrink-0" />
                      <span className={`relative ${on ? 'font-semibold' : 'text-text-secondary'}`}>{short}</span>
                    </li>
                  );
                })}
              </ul>
            </div>

            {auto && !reduced && (
              <motion.span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-accent rtl:origin-right" style={{ scaleX: progress }} />
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-text-secondary">Example wording. Real replies vary with the caller and your settings.</p>
          <a href={`#${LIVE_DEMO_SECTION_ID}`} className={textLink}>Test her yourself in the live demo</a>
        </div>
      </div>
    </section>
  );
}
