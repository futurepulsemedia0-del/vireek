import { ArrowRight, Mic, Phone, Play } from 'lucide-react';
import { ButtonAnchor, ButtonLink } from '@/components/ui/ButtonLink';
import { useExperiment } from '@/contexts/ExperimentContext';
import { LIVE_DEMO_SECTION_ID, SARAH_PHONE } from '@/lib/site';
import { HERO_HEADLINES, HERO_PROOF, SARAH_PHONE_DISPLAY, SARAH_SAMPLE_AUDIO, TRIAL } from '@/lib/homeContent';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { HeroLiveCall } from './HeroLiveCall';
import { container } from './sectionStyles';

const PROOF_BORDER = ['border-accent-graphic', 'border-info-graphic', 'border-success-graphic'] as const;

export function Hero() {
  const variant = useExperiment('hero_headline');
  const headline = variant === 'variant_b' ? HERO_HEADLINES.variant_b : HERO_HEADLINES.control;

  return (
    <section id="top" aria-labelledby="hero-heading" className="pt-28 pb-14 sm:pt-32 sm:pb-20 lg:pt-36">
      <div className={`${container} grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16`}>
        <div className="text-start">
          <p className="inline-block text-sm font-medium text-text-secondary">
            AI receptionist for home service contractors
          </p>

          {/* The page's only H1. Rendered without an entrance animation so it paints immediately (LCP). */}
          <h1
            id="hero-heading"
            className="mt-4 text-balance font-display text-4xl font-semibold leading-[1.08] tracking-tightest text-text-primary sm:text-5xl lg:text-[3.5rem]"
          >
            {headline.line1}
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-text-secondary sm:text-lg">
            Sarah answers every call, even at 2 a.m., books the job on your calendar and texts the customer.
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
              variant="secondary"
              size="lg"
              className="w-full sm:w-auto"
              onClick={() => trackHomeCta('hero_demo')}
            >
              <Mic size={16} aria-hidden="true" />
              Hear Sarah live
            </ButtonAnchor>
          </div>
          <p className="mt-3 text-sm text-text-secondary">{TRIAL.short}</p>
          {SARAH_SAMPLE_AUDIO && (
            <a
              href="#sample-call"
              onClick={() => trackHomeCta('hero_demo')}
              className="focus-ring me-6 mt-1 inline-flex min-h-[44px] items-center gap-2 rounded text-sm font-semibold text-text-primary underline-offset-4 hover:underline"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-cta text-on-cta">
                <Play size={13} aria-hidden="true" />
              </span>
              {SARAH_SAMPLE_AUDIO.synthetic ? 'Listen to a demo call' : 'Hear a real call'} · {SARAH_SAMPLE_AUDIO.durationLabel}
            </a>
          )}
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
          <HeroLiveCall />
        </div>
      </div>
    </section>
  );
}
