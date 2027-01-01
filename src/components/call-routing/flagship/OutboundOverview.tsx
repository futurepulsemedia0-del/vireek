import { usePhoneFlagshipT } from '@/i18n/phoneFlagshipNamespace';
import { formatNumber } from '@/lib/format';
import type { DialerCampaign, DialerStats } from '@/lib/powerDialer';
import { PANEL_CLASS } from './shared';

/** Totals over data the campaign list already loaded, so nothing is fetched twice. */
export function OutboundOverview({ campaigns, stats }: { campaigns: Pick<DialerCampaign, 'id'>[]; stats: Record<string, DialerStats> }) {
  const { t, language } = usePhoneFlagshipT();
  // A missing stats row means "unknown". Showing a partial total would understate it.
  if (campaigns.length === 0 || campaigns.some((c) => !stats[c.id])) return null;

  const sum = (pick: (s: DialerStats) => number) => campaigns.reduce((total, c) => total + (Number(pick(stats[c.id])) || 0), 0);
  const totals = {
    campaigns: campaigns.length,
    contacts: sum((s) => s.total_contacts),
    ready: sum((s) => s.ready_now),
    dnc: sum((s) => s.dnc),
  };

  return (
    <section aria-label={t('outbound.title')} className={`${PANEL_CLASS} mb-4`}>
      <h2 className="mb-2 font-display text-lg text-text-primary">{t('outbound.title')}</h2>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(['campaigns', 'contacts', 'ready', 'dnc'] as const).map((key) => (
          <div key={key}>
            <dt className="text-xs text-text-secondary">{t(`outbound.${key}`)}</dt>
            <dd className="font-display text-3xl tabular-nums text-text-primary">{formatNumber(totals[key], undefined, language)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-text-secondary">{t('outbound.note')}</p>
    </section>
  );
}
