// Recreated: verify against original intent (recovered verbatim from homepage-redesign.patch)
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { FOUNDING_OFFER, TRIAL } from '@/lib/homeContent';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { container, sectionY, textLinkOnBlock, BLOCKS } from './sectionStyles';

/**
 * Replaces the fabricated "Coastal Plumbing Co." result. Contains no testimonials, logos or customer metrics.
 * If a real founding offer is defined in homeContent.FOUNDING_OFFER it is shown; otherwise the section says so.
 */
export function FoundingProgram() {
  return (
    <section id="founding" aria-labelledby="founding-heading" className={`${sectionY} border-t border-border`}>
      <div className={container}>
        <div className={`grid gap-8 rounded-2xl p-6 sm:p-10 md:grid-cols-[1.2fr_0.8fr] md:items-center ${BLOCKS.blurple.box}`}>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em]">Founding customers</p>
            <h2 id="founding-heading" className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">We’re early, and we’ll say so</h2>
            <p className="mt-4 max-w-2xl text-base leading-relaxed sm:text-lg">
              Vireek is a young product. We don’t publish customer counts, logos or quotes we can’t back up. Start the
              trial, listen to real calls on your own line, and judge Sarah on that.
            </p>
            {FOUNDING_OFFER && (
              <p className="mt-4 text-sm">
                <strong>{FOUNDING_OFFER.title}.</strong> {FOUNDING_OFFER.terms}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-3">
            <ButtonLink to="/signup" variant="secondary" size="lg" className="w-full" onClick={() => trackHomeCta('founding_primary')}>
              Start free trial
              <ArrowRight size={18} aria-hidden="true" className="rtl:-scale-x-100" />
            </ButtonLink>
            <p className="text-sm">{TRIAL.short}</p>
            <Link to="/demo" className={textLinkOnBlock}>Prefer a walkthrough? Book a demo</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
