import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { BellRing, CalendarCheck, Check, Pause, PhoneIncoming, Play, Siren } from 'lucide-react';
import { TONES } from './sectionStyles';

// Example lines only — this is an illustration of a typical call, not a recording of a real customer.
const LINES = [
  '“Thanks for calling Example Plumbing, this is Sarah. How can I help?”',
  '“Is water actively running right now, or has it stopped?”',
  '“I can have someone out today at 2:30. Does that work?”',
  '“You’re booked. A text confirmation is on its way.”',
] as const;

const STEPS = [
  { icon: PhoneIncoming, label: 'Call answered', tone: 'info' as const },
  { icon: Siren, label: 'Emergency flagged', tone: 'danger' as const },
  { icon: CalendarCheck, label: 'Job booked on your calendar', tone: 'success' as const },
  { icon: BellRing, label: 'Customer texted a confirmation', tone: 'cta' as const },
] as const;

const TICK_MS = 50;
const TICKS_PER_LINE = 72;
const BARS = Array.from({ length: 36 }, (_, i) => ({
  height: 30 + Math.round(70 * Math.abs(Math.sin(i * 1.7))),
  delay: -((i * 137) % 900),
}));

const CSS = `
@keyframes hcv-wave { 0%, 100% { transform: scaleY(.2) } 50% { transform: scaleY(1) } }
@keyframes hcv-scan { from { transform: translateX(-100%) } to { transform: translateX(400%) } }
@keyframes hcv-float { 0%, 100% { transform: translateY(0) } 50% { transform: translateY(-6px) } }
`;

/**
 * Line N of the transcript belongs to step N, so the timeline follows the conversation.
 * Screen readers get the whole exchange once; all motion can be paused (WCAG 2.2.2) and is off for reduced motion.
 * The console is always dark: the `dark` class on it switches the theme tokens locally.
 */
export function HeroCallVisual() {
  const animated = !useReducedMotion();
  const [tick, setTick] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!animated || paused) return undefined;
    const id = window.setInterval(() => setTick((t) => (t + 1) % (TICKS_PER_LINE * LINES.length)), TICK_MS);
    return () => window.clearInterval(id);
  }, [animated, paused]);

  const index = animated ? Math.floor(tick / TICKS_PER_LINE) : STEPS.length - 1;
  const typed = LINES[index].slice(0, Math.ceil((tick % TICKS_PER_LINE) * 1.6));
  const seconds = Math.floor((tick * TICK_MS) / 1000);
  const playState = paused ? 'paused' : 'running';

  return (
    <figure className="w-full max-w-md rounded-3xl bg-aurora-3 p-4 sm:p-6" aria-label="Example call handled by Sarah">
      <style>{CSS}</style>
      <div
        className="dark overflow-hidden rounded-2xl border border-border bg-bg-secondary text-text-primary shadow-card-dark"
        style={animated ? { animation: 'hcv-float 7s ease-in-out infinite', animationPlayState: playState } : undefined}
      >
        <div className="relative h-1 overflow-hidden bg-spectrum" aria-hidden="true">
          {animated && (
            <span
              className="absolute inset-y-0 left-0 w-1/4 bg-gradient-to-r from-transparent via-text-primary to-transparent"
              style={{ animation: 'hcv-scan 2.8s linear infinite', animationPlayState: playState }}
            />
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-4 pt-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
              {animated && !paused && <span className="absolute inset-0 animate-ping rounded-full bg-success-graphic opacity-75" />}
              <span className="relative h-2.5 w-2.5 rounded-full bg-success-graphic" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold">Sarah · incoming call</p>
              {animated && (
                <p className="font-mono text-xs tabular-nums text-text-secondary" aria-hidden="true">
                  00:{String(seconds).padStart(2, '0')}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-border bg-bg-tertiary px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-text-secondary">
              Example
            </span>
            {animated && (
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Play example call' : 'Pause example call'}
                className="focus-ring flex h-11 w-11 items-center justify-center rounded-lg text-text-secondary hover:bg-bg-tertiary hover:text-text-primary"
              >
                {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
              </button>
            )}
          </div>
        </div>

        <div className="flex h-12 items-center justify-between gap-0.5 px-4" aria-hidden="true">
          {BARS.map((bar, i) => (
            <span
              key={i}
              className="w-1 rounded-full bg-info-graphic"
              style={{
                height: `${bar.height}%`,
                ...(animated && { animation: `hcv-wave 900ms ease-in-out ${bar.delay}ms infinite`, animationPlayState: playState }),
              }}
            />
          ))}
        </div>

        <div className="mx-4 mb-2 rounded-xl border border-border bg-bg-tertiary px-3 py-2">
          {animated ? (
            <>
              <p className="flex min-h-14 items-center text-sm leading-snug text-text-primary" aria-hidden="true">
                <span>
                  {typed}
                  <span className="ms-0.5 inline-block h-3.5 w-0.5 animate-pulse bg-info-graphic align-middle" />
                </span>
              </p>
              <ul className="sr-only">
                {LINES.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          ) : (
            <ul className="space-y-1.5 py-1 text-sm leading-snug text-text-primary">
              {LINES.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>

        <ol className="px-4 pb-3">
          {STEPS.map(({ icon: Icon, label, tone }, i) => {
            const active = animated && i === index;
            const done = !animated || i < index;
            const reached = active || done;
            return (
              <li key={label} className="relative flex items-center gap-3 py-2">
                {i < STEPS.length - 1 && (
                  <span className="absolute start-4 top-11 h-4 w-px bg-border" aria-hidden="true">
                    <span className={`block w-full bg-success-graphic transition-layout duration-500 ${done ? 'h-full' : 'h-0'}`} />
                  </span>
                )}
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-interactive duration-500 ${reached ? TONES[tone].tile : 'bg-bg-tertiary text-text-secondary'} ${active ? 'ring-2 ring-current' : ''}`}
                >
                  <Icon size={16} aria-hidden="true" />
                </span>
                <span className={`flex-1 text-sm font-medium transition-colors duration-500 ${reached ? 'text-text-primary' : 'text-text-secondary'}`}>
                  {label}
                </span>
                <Check
                  size={15}
                  aria-hidden="true"
                  className={`text-success-graphic transition-interactive duration-300 ${done ? 'scale-100 opacity-100' : 'scale-50 opacity-0'}`}
                />
              </li>
            );
          })}
        </ol>
      </div>
      <figcaption className="mt-4 text-xs text-on-accent">
        Illustration of a typical call. Business name and times are made up.
      </figcaption>
    </figure>
  );
}
