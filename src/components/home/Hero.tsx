import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { ArrowRight, BellRing, CalendarCheck, Mic, Pause, Phone, PhoneIncoming, Play, Siren } from 'lucide-react';
import { ButtonAnchor, ButtonLink } from '@/components/ui/ButtonLink';
import { useExperiment } from '@/contexts/ExperimentContext';
import { LIVE_DEMO_SECTION_ID, SARAH_PHONE } from '@/lib/site';
import { HERO_HEADLINES, HERO_PROOF, SARAH_PHONE_DISPLAY, TRADES, TRIAL } from '@/lib/homeContent';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { container, exampleChip, TONES } from './sectionStyles';

// Example lines only — this is an illustration of a typical call, not a recording of a real customer.
const EXAMPLE_LINES = [
  '“Thanks for calling Example Plumbing, this is Sarah. How can I help?”',
  '“Is water actively running right now, or has it stopped?”',
  '“I can have someone out today at 2:30. Does that work?”',
  '“You’re booked. A text confirmation is on its way.”',
] as const;

const EXAMPLE_STEPS = [
  { icon: PhoneIncoming, label: 'Call answered', tone: 'info' },
  { icon: Siren, label: 'Emergency flagged', tone: 'danger' },
  { icon: CalendarCheck, label: 'Job booked on your calendar', tone: 'success' },
  { icon: BellRing, label: 'Customer texted a confirmation', tone: 'cta' },
] as const;

const PROOF_BORDER = ['border-accent-graphic', 'border-info-graphic', 'border-success-graphic'] as const;

/**
 * Line N of the transcript belongs to step N, so the highlighted row follows the conversation.
 * Screen readers get the whole exchange once; the rotating line is visual only and can be paused (WCAG 2.2.2).
 */
function ProductVisual() {
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const animated = !reduceMotion;

  useEffect(() => {
    if (!animated || paused) return undefined;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % EXAMPLE_LINES.length), 3600);
    return () => window.clearInterval(id);
  }, [animated, paused]);

  return (
    <figure className="w-full max-w-md rounded-3xl bg-aurora-3 p-4 sm:p-6" aria-label="Example call handled by Sarah">
      <div className="overflow-hidden rounded-2xl border border-border bg-bg-secondary shadow-card dark:shadow-card-dark">
        <div className="h-1 bg-spectrum" aria-hidden="true" />
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <span className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <span className="h-2 w-2 rounded-full bg-success-graphic" aria-hidden="true" />
            Sarah · incoming call
          </span>
          <span className="flex items-center gap-2">
            <span className={exampleChip}>Example</span>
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
          </span>
        </div>
        <div className="border-b border-border bg-cta-subtle/70">
          {animated ? (
            <>
              <div className="flex min-h-[4.5rem] items-center px-4 py-2" aria-hidden="true">
                <p key={index} className="motion-safe:animate-fade-in text-[0.8125rem] italic leading-snug text-text-secondary">
                  {EXAMPLE_LINES[index]}
                </p>
              </div>
              <ul className="sr-only">
                {EXAMPLE_LINES.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          ) : (
            <ul className="space-y-1.5 px-4 py-4 text-[0.8125rem] italic leading-snug text-text-secondary">
              {EXAMPLE_LINES.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>
        <ol className="divide-y divide-border/60">
          {EXAMPLE_STEPS.map(({ icon: Icon, label, tone }, i) => (
            <li key={label} className={`flex items-center gap-3 px-4 py-3 transition-colors motion-reduce:transition-none ${animated && i === index ? 'bg-accent-subtle' : ''}`}>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${TONES[tone].tile}`}>
                <Icon size={15} aria-hidden="true" />
              </span>
              <span className="text-[0.8125rem] font-medium text-text-primary">{label}</span>
            </li>
          ))}
        </ol>
      </div>
      <figcaption className="mt-4 text-xs text-on-accent">
        Illustration of a typical call. Business name and times are made up.
      </figcaption>
    </figure>
  );
}

export function Hero() {
  const variant = useExperiment('hero_headline');
  const headline = variant === 'variant_b' ? HERO_HEADLINES.variant_b : HERO_HEADLINES.control;

  return (
    <section id="top" aria-labelledby="hero-heading" className="pt-28 pb-14 sm:pt-32 sm:pb-20 lg:pt-36">
      <div className={`${container} grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16`}>
        <div className="text-start">
          <p className="inline-block rounded-lg border border-accent-subtle-border bg-accent-subtle px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-accent-strong">
            AI receptionist for {TRADES.map((t) => t.toLowerCase()).slice(0, 3).join(', ')} &amp; roofing contractors
          </p>

          {/* The page's only H1. Rendered without an entrance animation so it paints immediately (LCP). */}
          <h1
            id="hero-heading"
            className="mt-4 font-display text-4xl font-semibold leading-[1.08] tracking-tightest text-text-primary sm:text-5xl lg:text-[3.5rem]"
          >
            {headline.line1} <span className="block">{headline.line2}</span>
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-text-secondary sm:text-lg">
            Sarah picks up every call, even at 2 a.m., books the job on your calendar and texts the customer. You stop
            losing work to voicemail.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center" data-hero-cta>
            <ButtonLink
              to="/signup"
              size="lg"
              className="w-full sm:w-auto"
              onClick={() => trackHomeCta('hero_primary')}
            >
              Start free trial
              <ArrowRight size={18} aria-hidden="true" className="rtl:-scale-x-100" />
            </ButtonLink>
            <ButtonAnchor
              href={`#${LIVE_DEMO_SECTION_ID}`}
              variant="ink"
              size="lg"
              className="w-full sm:w-auto"
              onClick={() => trackHomeCta('hero_demo')}
            >
              <Mic size={16} aria-hidden="true" />
              Hear Sarah live
            </ButtonAnchor>
          </div>
          <p className="mt-3 text-sm text-text-secondary">{TRIAL.short}</p>
          <a
            href={SARAH_PHONE}
            onClick={() => trackHomeCta('hero_demo')}
            className="focus-ring mt-1 inline-flex min-h-[44px] items-center gap-2 rounded text-sm font-semibold text-info-text underline underline-offset-4 hover:text-info-strong"
          >
            <Phone size={15} aria-hidden="true" />
            Or call Sarah: <span dir="ltr">{SARAH_PHONE_DISPLAY}</span>
          </a>

          <dl className="mt-10 grid gap-5 border-t border-border pt-6 sm:grid-cols-3">
            {HERO_PROOF.map((item, i) => (
              <div key={item.label} className={`border-s-2 ps-4 ${PROOF_BORDER[i % PROOF_BORDER.length]}`}>
                <dt className="text-xs font-semibold uppercase tracking-wide text-text-secondary">{item.label}</dt>
                <dd className="mt-1 font-display text-xl font-semibold text-text-primary">{item.value}</dd>
                <dd className="mt-0.5 text-xs leading-snug text-text-secondary">{item.detail}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="flex justify-center lg:justify-end">
          <ProductVisual />
        </div>
      </div>
    </section>
  );
}
