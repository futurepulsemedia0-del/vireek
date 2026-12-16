import { ArrowRight, Mic, Phone } from 'lucide-react';
import { ButtonAnchor, ButtonLink } from '@/components/ui/ButtonLink';
import { useExperiment } from '@/contexts/ExperimentContext';
import { LIVE_DEMO_SECTION_ID, SARAH_PHONE } from '@/lib/site';
import { HERO_HEADLINES, HERO_PROOF, SARAH_PHONE_DISPLAY, TRADES, TRIAL } from '@/lib/homeContent';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { HeroCallVisual } from './HeroCallVisual';
import { container } from './sectionStyles';

const PROOF_BORDER = ['border-accent-graphic', 'border-info-graphic', 'border-success-graphic'] as const;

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
          <HeroCallVisual />
        </div>
      </div>
    </section>
  );
}
