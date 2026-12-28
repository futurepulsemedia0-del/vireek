import { useState } from 'react';
import { formatPercent, summarizeStats } from '@/lib/websiteWidgets';
import { countByChannel, funnel, searchHistory } from '@/lib/widgetStudio';
import { useStudioT } from '@/i18n/widgetStudioNamespace';
import { Gate, Panel, inputCls, rowCls } from './parts';
import { HISTORY_LIMIT, STATS_DAYS, type StudioData } from './useStudioData';

const channelLabel = (c: string) => c.replace(/_/g, ' ');

export function StatsTab({ data }: { data: StudioData }) {
  const { t, lang } = useStudioT();
  const [query, setQuery] = useState('');
  const num = new Intl.NumberFormat(lang);
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' });
  const labels = ['stats.views', 'stats.opens', 'stats.conversions'];

  return (
    <div className="space-y-5">
      <Gate source={data.stats}>{(rows) => {
        // The review badge has no booking or request to complete, so it is left out of the funnel.
        const reviewsId = data.widgets.data?.reviews?.id;
        const sum = summarizeStats(rows.filter((r) => r.widget_id !== reviewsId), STATS_DAYS);
        const steps = funnel(sum.views, sum.opens, sum.conversions);
        return (
          <div className="grid gap-5 lg:grid-cols-[5fr_7fr]">
            <Panel title={t('stats.title', { days: STATS_DAYS })}>
              <p className="font-display text-5xl tabular-nums text-text-primary">{formatPercent(sum.conversionRate)}</p>
              <p className="text-xs text-text-secondary">{t('stats.conversion')}</p>
            </Panel>
            <Panel title={t('stats.conversions')}>
              {sum.views === 0 ? <p className="text-sm text-text-secondary">{t('stats.empty')}</p> : steps.map((s, i) => (
                <div key={labels[i]} className="space-y-1">
                  <div className="flex justify-between gap-2 text-sm text-text-primary">
                    <span>{t(labels[i])}</span>
                    <span className="tabular-nums">
                      <b>{num.format(s.value)}</b>
                      {s.dropPercent !== null && <span className="text-xs text-text-secondary"> · {t('stats.drop', { value: num.format(s.dropPercent) })}</span>}
                    </span>
                  </div>
                  <div className="h-6 rounded-md bg-bg-tertiary">
                    <div className="h-6 rounded-md bg-accent" style={{ width: `${(s.value / steps[0].value) * 100}%` }} />
                  </div>
                </div>
              ))}
            </Panel>
          </div>
        );
      }}</Gate>
      <Gate source={data.history}>{(history) => {
        const found = searchHistory(history, query);
        return (
          <>
            <Panel title={t('stats.byChannel')}>
              {history.length === 0 ? <p className="text-sm text-text-secondary">{t('stats.none')}</p> : (
                <ul>{countByChannel(history).map((c) => <li key={c.channel} className={rowCls}><span>{channelLabel(c.channel)}</span><b className="tabular-nums">{num.format(c.count)}</b></li>)}</ul>
              )}
            </Panel>
            <Panel title={t('stats.history')}>
              <input type="search" className={inputCls} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t('stats.search')} placeholder={t('stats.search')} />
              <p aria-live="polite" className="text-xs text-text-secondary">{t('stats.results', { total: found.length, limit: HISTORY_LIMIT })}</p>
              <div tabIndex={0} className="focus-ring max-h-96 overflow-auto">
                <table className="w-full min-w-[560px] border-collapse text-sm">
                  <thead className="sticky top-0 bg-bg-secondary">
                    <tr>{['customer', 'service', 'when', 'status', 'channel'].map((h) => <th key={h} scope="col" className="p-2 text-start text-xs font-medium text-text-secondary">{t(`stats.${h}`)}</th>)}</tr>
                  </thead>
                  <tbody>
                    {found.map((r) => (
                      <tr key={r.id} className="border-t border-border text-text-primary">
                        <td className="p-2">{r.customer_name ?? '—'}</td>
                        <td className="p-2">{r.service_type ?? '—'}</td>
                        <td className="p-2 tabular-nums">{r.scheduled_datetime ? date.format(new Date(r.scheduled_datetime)) : '—'}</td>
                        <td className="p-2">{r.job_status ? channelLabel(r.job_status) : '—'}</td>
                        <td className="p-2">{channelLabel(r.booking_channel ?? '—')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </>
        );
      }}</Gate>
    </div>
  );
}
