import { useRef, useState } from 'react';
import { motion, useAnimationFrame, useInView, useMotionValue } from 'framer-motion';
import { Check, Pause, PhoneForwarded, Play, ShieldCheck, type LucideIcon } from 'lucide-react';
import { LIVE_DEMO_SECTION_ID } from '@/lib/site';
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';
import { TONES, container, eyebrow, h2, lead, panel, sectionY, textLink, type Tone } from './sectionStyles';

type Outcome = 'handles' | 'handsOver' | 'holdsBack';

const OUTCOMES: Record<Outcome, { label: string; tone: Tone; icon: LucideIcon }> = {
  handles: { label: 'Sarah handles it', tone: 'success', icon: Check },
  handsOver: { label: 'Your team takes over', tone: 'warning', icon: PhoneForwarded },
  holdsBack: { label: 'Sarah will not guess', tone: 'info', icon: ShieldCheck },
};

/** Claims are limited to behaviour described in the FAQ, pricing features and agent instructions. */
const CASES: readonly { caller: string; reply: string; outcome: Outcome; rule: string; note?: string }[] = [
  {
    caller: 'Can someone come out Thursday morning?',
    reply: 'Let me check the calendar and find you a time that is actually open.',
    outcome: 'handles',
    rule: 'She books from your calendar and is instructed never to offer a time the calendar did not return.',
  },
  {
    caller: 'A pipe just burst and water is everywhere.',
    reply: 'That sounds urgent. I am flagging this as an emergency now.',
    outcome: 'handsOver',
    rule: 'Urgent language marks the call as an emergency, so it does not sit in a voicemail box.',
    note: 'Warm transfer to your on-call person is included on the Professional plan and above.',
  },
  {
    caller: 'How much will it cost to fix my water heater?',
    reply: 'I do not want to guess at a price. The team will confirm it for you.',
    outcome: 'holdsBack',
    rule: 'She is instructed not to invent prices, discounts or guarantees that you have not given her.',
  },
  {
    caller: 'I would rather talk to a real person.',
    reply: 'Of course. I will make sure someone from the team follows up with you.',
    outcome: 'handsOver',
    rule: 'Sarah is software and says so. A caller who asks for a person is told that someone will follow up.',
  },
  {
    caller: 'Do you service my kind of system?',
    reply: 'I am not certain about that one. I can pass your question to the team.',
    outcome: 'holdsBack',
    rule: 'Facts about your business come from what you told her. When the answer is not there, she says so.',
  },
];

/** How long each call stays on stage while the tour is playing. */
const CASE_MS = 8000;
const WAVE = [0.4, 0.8, 0.55, 1, 0.7, 0.9, 0.45, 0.75, 0.5];
const ROUTES = Object.keys(OUTCOMES) as Outcome[];
const EASE = [0.16, 1, 0.3, 1] as const;

export function SarahBoundaries() {
  const reduced = usePrefersReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const inView = useInView(stageRef, { amount: 0.35 });
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(true);
  const [held, setHeld] = useState(false);
  const progress = useMotionValue(0);

  const active = CASES[index];
  const outcome = OUTCOMES[active.outcome];
  const Icon = outcome.icon;
  const playing = auto && !held && inView && !reduced;
  const words = active.reply.split(' ');
  /** Seconds at which the decision lands: just after the last word of the reply. */
  const decided = 0.9 + words.length * 0.07;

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

  const select = (i: number): void => {
    setAuto(false);
    progress.set(0);
    setIndex(i);
  };

  /** Entrance for one element of the call. Under reduced motion everything is simply there. */
  const enter = (delay: number, y = 10) => ({
    initial: reduced ? false : ({ opacity: 0, y } as const),
    animate: { opacity: 1, y: 0 },
    transition: { delay: reduced ? 0 : delay, duration: reduced ? 0 : 0.45, ease: EASE },
  });

  return (
    <section id="what-sarah-does" aria-labelledby="boundaries-heading" className={sectionY}>
      <div className={container}>
        <p className={eyebrow}>You stay in control</p>
        <h2 id="boundaries-heading" className={h2}>What Sarah does, and what she leaves to you.</h2>
        <p className={lead}>
          Your reputation is on every call. Pick something a customer might say and watch how it is meant to go.
        </p>

        <div
          ref={stageRef}
          onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHeld(true); }}
          onPointerLeave={() => setHeld(false)}
          className={`${panel} mt-10 grid overflow-hidden lg:grid-cols-[1fr_1.15fr]`}
        >
          <div role="group" aria-label="Things a caller might say" className="flex min-w-0 flex-col divide-y divide-border">
            {CASES.map((c, i) => {
              const item = OUTCOMES[c.outcome];
              const on = i === index;
              return (
                <button
                  key={c.caller}
                  type="button"
                  aria-pressed={on}
                  onClick={() => select(i)}
                  className={`focus-ring relative flex flex-1 items-center gap-4 p-4 text-start transition-colors duration-base motion-reduce:transition-none sm:px-6 ${on ? 'bg-bg-tertiary' : 'hover:bg-bg-tertiary'}`}
                >
                  <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${TONES[item.tone].dot}`} />
                  <span className="min-w-0">
                    <span className={`block text-base text-text-primary ${on ? 'font-semibold' : 'font-medium'}`}>{c.caller}</span>
                    <span className="mt-0.5 block text-xs text-text-secondary">{item.label}</span>
                  </span>
                  {on && auto && !reduced && (
                    <motion.span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-accent rtl:origin-right" style={{ scaleX: progress }} />
                  )}
                </button>
              );
            })}
          </div>

          <div className="dark flex min-w-0 flex-col bg-bg-primary p-5 text-text-primary sm:p-8">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="flex h-6 items-center gap-0.5">
                  {WAVE.map((peak, i) => (
                    <motion.span
                      key={i}
                      className="h-full w-0.5 rounded-full bg-accent"
                      initial={false}
                      animate={{ scaleY: playing ? [0.2, peak, 0.2] : peak * 0.5 }}
                      transition={playing ? { duration: 0.9 + (i % 3) * 0.2, repeat: Infinity, delay: i * 0.07 } : { duration: reduced ? 0 : 0.3 }}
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
                  className="focus-ring flex min-h-touch min-w-touch items-center justify-center rounded-full border border-border text-text-primary hover:bg-bg-tertiary"
                >
                  {auto ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                </button>
              )}
            </div>

            <div aria-live={auto ? 'off' : 'polite'} className="flex flex-1 flex-col">
              <div key={index} className="flex flex-1 flex-col">
                <div className="mt-6 flex min-h-48 flex-col gap-3">
                  <motion.p {...enter(0)} className="max-w-[85%] self-end rounded-surface rounded-ee-sm bg-bg-tertiary px-4 py-3 text-base">
                    <span className="sr-only">Caller: </span>
                    {active.caller}
                  </motion.p>
                  <motion.p {...enter(0.6)} className="max-w-[85%] self-start rounded-surface rounded-es-sm bg-text-primary px-4 py-3 text-base text-bg-primary">
                    <span className="mb-1 block text-xs font-semibold">Sarah</span>
                    {words.map((word, i) => (
                      <motion.span key={`${word}-${i}`} {...enter(0.8 + i * 0.07, 0)}>
                        {word}{' '}
                      </motion.span>
                    ))}
                  </motion.p>
                </div>

                <motion.div {...enter(decided + 0.2)} className="mt-4 min-h-28">
                  <p className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold ${TONES[outcome.tone].chip}`}>
                    <Icon aria-hidden="true" className="h-4 w-4" />
                    {outcome.label}
                  </p>
                  <p className="mt-3 text-base leading-relaxed">{active.rule}</p>
                  {active.note && <p className="mt-2 text-sm text-text-secondary">{active.note}</p>}
                </motion.div>
              </div>
            </div>

            <ul aria-hidden="true" className="mt-6 grid grid-cols-3 gap-2 border-t border-border pt-5">
              {ROUTES.map((route) => {
                const { icon: RouteIcon, tone } = OUTCOMES[route];
                const on = route === active.outcome;
                return (
                  <li key={route} className="relative flex flex-col items-center gap-2 rounded-surface border border-border px-2 py-3 text-center">
                    {on && (
                      <motion.span
                        key={index}
                        className={`absolute inset-0 rounded-surface border ${TONES[tone].chip}`}
                        initial={reduced ? false : { opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: reduced ? 0 : decided, duration: reduced ? 0 : 0.4, ease: EASE }}
                      />
                    )}
                    <RouteIcon className="relative h-5 w-5" />
                    <span className={`relative text-xs ${on ? 'font-semibold' : 'text-text-secondary'}`}>
                      {{ handles: 'Handled', handsOver: 'Your team', holdsBack: 'No guessing' }[route]}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-text-secondary">Example wording. Real replies vary with the caller and your settings.</p>
          <a href={`#${LIVE_DEMO_SECTION_ID}`} className={textLink}>Test her yourself in the live demo</a>
        </div>
      </div>
    </section>
  );
}
