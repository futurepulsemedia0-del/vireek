// Recreated: verify against original intent (recovered verbatim from homepage-redesign.patch)
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { SARAH_PHONE } from '@/lib/site';
import { TRIAL } from '@/lib/homeContent';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { container, inkBand, inkH2, sectionY, textLink } from './sectionStyles';

export function FinalCta() {
  return (
    <section id="contact" aria-labelledby="final-heading" className="bg-bg-primary py-10 sm:py-14">
      <div className={container}>
        <div className="grid gap-6 rounded-2xl border border-accent-subtle-border bg-accent-subtle p-6 sm:p-10 md:grid-cols-[1fr_auto] md:items-center md:gap-12">
          <div>
            <h2 id="final-heading" className="max-w-md text-balance font-display text-2xl font-semibold leading-tight tracking-tight text-text-primary sm:text-3xl">
              Stop sending your customers to voicemail
            </h2>
            <p className="mt-3 text-sm text-text-secondary">
              Sarah is an AI and tells callers so.{' '}
              <Link to="/security" className="underline underline-offset-2">Security</Link> ·{' '}
              <Link to="/trust" className="underline underline-offset-2">Trust Center</Link> ·{' '}
              <Link to="/refund-policy" className="underline underline-offset-2">Cancellation policy</Link>
            </p>
          </div>
          <div className="flex flex-col items-start md:items-center">
            <ButtonLink to="/signup" size="lg" onClick={() => trackHomeCta('final_primary')}>
              Start free trial
              <ArrowRight size={18} aria-hidden="true" className="rtl:-scale-x-100" />
            </ButtonLink>
            <p className="mt-3 text-sm text-text-secondary">{TRIAL.short}</p>
            <a href={SARAH_PHONE} className={`${textLink} mt-1`} onClick={() => trackHomeCta('final_call')}>
              Or call Sarah and hear her first
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
