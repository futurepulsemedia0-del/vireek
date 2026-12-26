import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Droplets, House, Pause, Play, Snowflake, Zap, type LucideIcon } from 'lucide-react';
import {
  GoogleCalendarMark,
  InitialMark,
  MicrosoftTeamsMark,
  QuickBooksMark,
  SalesforceMark,
  SlackMark,
  StripeMark,
} from '@/components/brand/thirdPartyLogos';
import {
  HousecallProMark,
  JobberMark,
  Microsoft365Mark,
  ServiceTitanMark,
} from '@/components/brand/fieldServiceMarks';
import type { MarqueeItem } from '@/components/ui/LogoMarquee';
import { LogoWall } from '@/components/ui/LogoWall';
import { TRADES } from '@/lib/homeContent';
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';

/**
 * Only integrations with real backend code in this repo. The proof (file paths)
 * lives in integrationsMarquee.evidence.ts and is enforced by a Vitest test, so
 * this list cannot silently drift from what Vireek actually ships.
 *
 * Wordmarks are plain text until an official brand-kit SVG is supplied via
 * `logo` (see the brand guidelines of each vendor).
 */
const FIELD_AND_CRM: readonly MarqueeItem[] = [
  // Order is deliberate: it sets which six brands the logo wall shows first.
  { id: 'servicetitan', tone: 'danger', name: 'ServiceTitan', href: '/integrations/servicetitan', showName: true, logo: <ServiceTitanMark /> },
  { id: 'jobber', tone: 'warning', name: 'Jobber', href: '/integrations/jobber', showName: true, logo: <JobberMark /> },
  { id: 'quickbooks', tone: 'success', name: 'QuickBooks', href: '/integrations/quickbooks', showName: true, logo: <QuickBooksMark /> },
  { id: 'housecall-pro', tone: 'cta', name: 'Housecall Pro', href: '/integrations', showName: true, logo: <HousecallProMark /> },
  { id: 'salesforce', tone: 'info', name: 'Salesforce', href: '/integrations/salesforce', showName: true, logo: <SalesforceMark /> },
];

const CALENDAR_AND_PAYMENTS: readonly MarqueeItem[] = [
  { id: 'google-calendar', tone: 'success', name: 'Google Calendar', href: '/integrations/google-calendar', showName: true, logo: <GoogleCalendarMark /> },
  { id: 'microsoft-365', tone: 'warning', name: 'Microsoft 365', href: '/integrations/microsoft-365', showName: true, logo: <Microsoft365Mark /> },
  { id: 'slack', tone: 'danger', name: 'Slack', href: '/integrations/slack', showName: true, logo: <SlackMark /> },
  { id: 'microsoft-teams', tone: 'info', name: 'Microsoft Teams', href: '/integrations', showName: true, logo: <MicrosoftTeamsMark /> },
  { id: 'stripe', tone: 'cta', name: 'Stripe', href: '/integrations/stripe', showName: true, logo: <StripeMark /> },
];

const TRADE_STYLES: Record<(typeof TRADES)[number], { icon: LucideIcon; pill: string; color: string }> = {
  Plumbing: { icon: Droplets, pill: 'border-info/30 bg-info/10', color: 'text-info-graphic' },
  HVAC: { icon: Snowflake, pill: 'border-cta/30 bg-cta/10', color: 'text-cta-graphic' },
  Electrical: { icon: Zap, pill: 'border-warning/40 bg-warning/10', color: 'text-warning-graphic' },
  Roofing: { icon: House, pill: 'border-accent/30 bg-accent/10', color: 'text-accent-graphic' },
};

/** Every trade pill links to its public /industries/<slug> page (slugs exist in src/lib/industries.ts). */
const TRADE_SLUGS: Record<(typeof TRADES)[number], string> = {
  Plumbing: 'plumbing',
  HVAC: 'hvac',
  Electrical: 'electrical',
  Roofing: 'roofing',
};

export const MARQUEE_ITEMS: readonly MarqueeItem[] = [...FIELD_AND_CRM, ...CALENDAR_AND_PAYMENTS];

export function IntegrationsMarquee() {
  const headingId = useId();
  const reduced = usePrefersReducedMotion();
  const [paused, setPaused] = useState(false);

  return (
    <section
      aria-labelledby={headingId}
      data-testid="integrations-marquee"
      className="border-y border-border/60 bg-bg-primary py-10 sm:py-12"
    >
      <div className="mx-auto max-w-5xl px-4 text-center sm:px-6">
        <h2 id={headingId} className="text-balance font-display text-display-lg text-text-primary">
          Works with the tools you already use
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-copy text-text-secondary">
          Keep your CRM, calendar and books. Vireek connects to them.
        </p>
        <div className="mt-8">
          <LogoWall items={MARQUEE_ITEMS} label="Supported integrations" paused={paused} />
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="mt-10">
          <h3 className="text-center text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-text-secondary sm:text-xs sm:tracking-[0.18em]">
            Built for the vocabulary of each trade
          </h3>
          <ul aria-label="Trades we support" className="mt-4 flex flex-wrap items-center justify-center gap-3">
            {TRADES.map((trade) => {
              const { icon: Icon, pill, color } = TRADE_STYLES[trade];
              return (
                <li key={trade}>
                  <Link
                    to={`/industries/${TRADE_SLUGS[trade]}`}
                    className={`focus-ring inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-tertiary ${pill}`}
                  >
                    <Icon size={16} aria-hidden="true" className={color} />
                    {trade}
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-center">
            <Link
              to="/industries"
              className="inline-flex items-center gap-1 rounded-md text-xs font-semibold text-accent transition-colors hover:text-accent-hover"
            >
              Find your trade: browse all industries
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </p>
        </div>

        <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
          <p className="text-xs text-text-secondary">
            Logos are trademarks of their respective owners. Names shown for compatibility; no
            partnership is implied.
          </p>
          <div className="flex items-center gap-5">
            {!reduced && (
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-text-secondary transition-colors hover:text-text-primary"
              >
                {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
                {paused ? 'Play logo motion' : 'Pause logo motion'}
              </button>
            )}
            <Link
              to="/integrations"
              className="inline-flex items-center gap-1 rounded-md text-xs font-semibold text-accent transition-colors hover:text-accent-hover"
            >
              See all integrations
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
