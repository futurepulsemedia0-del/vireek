// Recreated: verify against original intent (recovered verbatim from homepage-redesign.patch)
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { SARAH_PHONE } from '@/lib/site';
import { TRIAL } from '@/lib/homeContent';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { container, inkBand, inkH2, sectionY } from './sectionStyles';

export function FinalCta() {
  return (
    <section id="contact" aria-labelledby="final-heading" className={`${sectionY} ${inkBand} text-center`}>
      <div className={`${container} flex flex-col items-center`}>
        <h2 id="final-heading" className={`${inkH2} max-w-2xl`}>Stop sending your customers to voicemail</h2>
        <ButtonLink to="/signup" size="lg" className="mt-8" onClick={() => trackHomeCta('final_primary')}>
          Start free trial
          <ArrowRight size={18} aria-hidden="true" className="rtl:-scale-x-100" />
        </ButtonLink>
        <p className="mt-3 text-sm text-on-inverse-muted">{TRIAL.short}</p>
        <a href={SARAH_PHONE} className="focus-ring mt-2 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-on-inverse underline decoration-border-inverse underline-offset-4 hover:decoration-on-inverse" onClick={() => trackHomeCta('final_call')}>
          Or call Sarah and hear her first
        </a>
        <p className="mt-6 text-xs text-on-inverse-muted">
          Sarah is an AI and tells callers so. <Link to="/security" className="underline underline-offset-2">Security</Link> ·{' '}
          <Link to="/refund-policy" className="underline underline-offset-2">Cancellation policy</Link>
        </p>
      </div>
    </section>
  );
}
