import { Link } from 'react-router-dom';
import { usePhoneFlagshipT } from '@/i18n/phoneFlagshipNamespace';
import type { BusinessHours, WallClock } from '@/lib/callRouting';
import { formatNumber } from '@/lib/format';
import { hourlyOpen } from './model';
import { PANEL_CLASS } from './shared';

export function DayStrip({ hours, at }: { hours: BusinessHours | null; at: WallClock }) {
  const { t, language } = usePhoneFlagshipT();
  const configured = !!hours && Object.keys(hours).length > 0;
  const open = hourlyOpen(hours, at.date);
  const current = Number(at.time.slice(0, 2));
  return (
    <section aria-labelledby="day-strip-title" className={`${PANEL_CLASS} mt-4`}>
      <h2 id="day-strip-title" className="font-display text-lg text-text-primary">{t('day.title')}</h2>
      <p className="text-sm text-text-secondary">{configured ? t('day.note') : t('day.unset')}</p>
      {configured && (
        <>
          {/* A clock reads left to right in every language. */}
          <div dir="ltr" className="mt-3 grid grid-cols-[repeat(24,minmax(0,1fr))] gap-0.5" role="img" aria-label={t('day.summary', { number: open.filter(Boolean).length, date: at.date })}>
            {open.map((isOpen, h) => (
              <div key={h} className={`h-11 rounded-chip border ${isOpen ? 'border-accent/30 bg-accent/10' : 'border-border bg-bg-tertiary'} ${h === current ? 'outline outline-2 outline-offset-1 outline-text-primary' : ''}`} />
            ))}
          </div>
          <div dir="ltr" aria-hidden="true" className="mt-1 grid grid-cols-8 text-xs tabular-nums text-text-secondary">
            {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => <span key={h}>{formatNumber(h, undefined, language)}</span>)}
          </div>
        </>
      )}
      <Link to="/dashboard/settings" className="focus-ring mt-2 inline-block text-sm text-accent underline-offset-2 hover:underline">{t('day.edit')}</Link>
    </section>
  );
}
