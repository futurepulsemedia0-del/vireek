import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { CalendarCheck, MessageSquareText, RotateCcw } from 'lucide-react';

const EASE = [0.16, 1, 0.3, 1] as const;
const BARS = [0.45, 0.75, 1, 0.6, 0.85, 0.5, 0.7];

const LINES = [
  { who: 'Caller', text: 'My water heater is leaking all over the garage.', at: 0.3 },
  { who: 'Sarah', text: 'I can get a plumber out at 8:00 AM. Does that work?', at: 1.4 },
  { who: 'Caller', text: 'Yes, please.', at: 2.6 },
] as const;

const RESULTS = [
  { icon: CalendarCheck, text: 'Job booked for 8:00 AM', at: 3.5 },
  { icon: MessageSquareText, text: 'Confirmation text sent', at: 4.1 },
] as const;

/** Sample call for the hero. Plays once (under 5 s), then rests; space is reserved, so nothing shifts. */
export function HeroLiveCall() {
  const [run, setRun] = useState(0);
  const reduce = useReducedMotion();
  const enter = (delay: number) => ({
    initial: reduce ? false : ({ opacity: 0, y: 10 } as const),
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.45, delay, ease: EASE },
  });

  return (
    <figure className="w-full max-w-md" aria-label="Example of a call answered by Sarah">
      <div className="overflow-hidden rounded-2xl border border-border bg-bg-secondary shadow-card dark:shadow-card-dark">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <p className="text-sm font-semibold text-text-primary">Incoming call</p>
            <p className="text-xs text-text-secondary">2:14 AM · Example</p>
          </div>
          <div key={run} className="flex h-6 items-center gap-1" aria-hidden="true">
            {BARS.map((h, i) => (
              <motion.span
                key={i}
                className="h-6 w-1 rounded-full bg-accent"
                initial={{ scaleY: 0.2 }}
                animate={reduce ? { scaleY: 0.2 } : { scaleY: [0.2, h, 0.35, h * 0.8, 0.45, h, 0.2] }}
                transition={{ duration: 3.2, delay: i * 0.06, ease: 'easeInOut' }}
              />
            ))}
          </div>
        </div>

        <div key={`body-${run}`} className="space-y-3 p-5">
          {LINES.map((line) => (
            <motion.div key={line.text} {...enter(line.at)} className={line.who === 'Sarah' ? 'ms-10' : 'me-10'}>
              <p className="mb-1 text-xs text-text-secondary">{line.who}</p>
              <p
                className={`rounded-xl px-3.5 py-2.5 text-sm leading-snug ${
                  line.who === 'Sarah' ? 'bg-accent text-on-accent' : 'bg-bg-tertiary text-text-primary'
                }`}
              >
                {line.text}
              </p>
            </motion.div>
          ))}

          <ul className="space-y-2 border-t border-border pt-3">
            {RESULTS.map(({ icon: Icon, text, at }) => (
              <motion.li key={text} {...enter(at)} className="flex items-center gap-2.5 text-sm font-medium text-text-primary">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-success/10 text-success">
                  <Icon size={14} aria-hidden="true" />
                </span>
                {text}
              </motion.li>
            ))}
          </ul>
        </div>
      </div>

      <figcaption className="mt-3 flex items-center justify-between gap-3 text-xs text-text-secondary">
        <span>Illustration with made-up data.</span>
        {!reduce && (
          <button type="button" onClick={() => setRun((n) => n + 1)} className="focus-ring inline-flex items-center gap-1.5 rounded px-2 py-1 hover:text-text-primary">
            <RotateCcw size={12} aria-hidden="true" />
            Replay
          </button>
        )}
      </figcaption>
    </figure>
  );
}
