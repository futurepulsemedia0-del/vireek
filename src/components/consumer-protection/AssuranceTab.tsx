import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/EmptyState';
import { useConsumerProtectionT } from '@/i18n/consumerProtectionNamespace';
import { fetchOutcomes, fetchPaymentStates, paymentCounts, type PaymentBucket } from '@/lib/consumerProtection';
import { BUTTON, CARD, Chip, Pending, useLoad, type Tone } from './shared';

const BUCKETS: readonly (readonly [PaymentBucket, Tone])[] = [['held', 'accent'], ['awaiting', 'warning'], ['released', 'success'], ['disputed', 'danger']];

export function AssuranceTab({ canBilling, paymentsEnabled }: { canBilling: boolean; paymentsEnabled: boolean }) {
  const { t, i18n } = useConsumerProtectionT();
  const outcomes = useLoad(fetchOutcomes);
  const payments = useLoad(fetchPaymentStates, canBilling && paymentsEnabled);
  const date = useMemo(() => new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'UTC' }), [i18n.language]);
  const num = useMemo(() => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }), [i18n.language]);
  const counts = payments.data ? paymentCounts(payments.data) : null;

  return (
    <div className="grid gap-5 lg:grid-cols-5">
      <section className={`${CARD} lg:col-span-3`}>
        <h2 className="mb-3 text-base font-semibold text-text-primary">{t('assure.outcomes')}</h2>
        {!outcomes.data ? <Pending failed={outcomes.failed} onRetry={outcomes.reload} />
          : outcomes.data.length === 0 ? <EmptyState title={t('assure.noOutcomes')} /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-text-primary">
                <thead><tr className="text-xs text-text-secondary">
                  {['colGuarantee', 'colPeriod', 'colMeasured', 'colTarget', 'colResult'].map((k) => <th key={k} scope="col" className="p-2 text-start">{t(`assure.${k}`)}</th>)}
                </tr></thead>
                <tbody>{outcomes.data.map((o) => {
                  const met = Number(o.shortfall_pts) === 0;
                  return (
                    <tr key={o.id} className="border-t border-border tabular-nums">
                      <td className="p-2">{o.outcome_guarantee_quotes?.name ?? '—'}</td>
                      <td className="p-2">{date.format(new Date(o.period_end))}</td>
                      <td className="p-2">{num.format(Number(o.measured_uptime_pct))}%</td>
                      <td className="p-2">{o.outcome_guarantee_quotes ? `${num.format(Number(o.outcome_guarantee_quotes.target_uptime_pct))}%` : '—'}</td>
                      <td className="p-2"><Chip tone={met ? 'success' : 'danger'}>{t(met ? 'assure.met' : 'assure.missed')}</Chip></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          )}
      </section>
      <section className={`${CARD} lg:col-span-2`}>
        <h2 className="mb-3 text-base font-semibold text-text-primary">{t('assure.payments')}</h2>
        {!canBilling ? <p className="text-sm text-text-secondary">{t('common.noBilling')}</p>
          : !paymentsEnabled ? <p className="text-sm text-text-secondary">{t('assure.paymentsOff')}</p>
            : !counts ? <Pending failed={payments.failed} onRetry={payments.reload} /> : (
              <>
                <ul className="divide-y divide-border">
                  {BUCKETS.map(([key, tone]) => (
                    <li key={key} className="flex items-center justify-between gap-2 py-2">
                      <Chip tone={tone}>{t(`assure.${key}`)}</Chip><span className="font-semibold tabular-nums text-text-primary">{num.format(counts[key])}</span>
                    </li>
                  ))}
                </ul>
                <Link to="/dashboard/payment-protection" className={`${BUTTON} mt-3 inline-flex items-center`}>{t('assure.managePayments')}</Link>
              </>
            )}
      </section>
    </div>
  );
}
