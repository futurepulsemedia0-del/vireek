import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/EmptyState';
import { Stat } from '@/components/ui/Stat';
import { useConsumerProtectionT } from '@/i18n/consumerProtectionNamespace';
import { fetchClaims, fetchLedger, ledgerStats, startedEarly, type LockRow } from '@/lib/consumerProtection';
import type { RescissionWindow } from '@/lib/rescission';
import { BUTTON, CARD, Pending, useLoad } from './shared';

const BARS: Record<string, string> = {
  eligible: 'bg-accent', packet_pending: 'bg-warning', submitted: 'bg-accent', approved: 'bg-success',
  denied: 'bg-danger', credit_received: 'bg-success', closed: 'bg-text-secondary',
};

export function LedgerTab({ windows, rows, canBilling }: { windows: RescissionWindow[]; rows: LockRow[]; canBilling: boolean }) {
  const { t, i18n } = useConsumerProtectionT();
  const claims = useLoad(fetchClaims);
  const ledger = useLoad(fetchLedger, canBilling);
  const fmt = useMemo(() => ({
    n: new Intl.NumberFormat(i18n.language),
    pct: new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 1 }),
    usd: new Intl.NumberFormat(i18n.language, { style: 'currency', currency: 'USD' }),
  }), [i18n.language]);

  if (!claims.data) return <Pending failed={claims.failed} onRetry={claims.reload} />;
  const s = ledgerStats(windows, claims.data, ledger.data);
  const max = Math.max(1, ...Object.values(s.byStatus));
  const statuses = Object.keys(BARS).filter((k) => s.byStatus[k]);
  const early = rows.filter((r) => startedEarly(r.window, r.job)).length;

  return (
    <>
      <p className="text-sm text-text-secondary">{t('ledger.lede')}</p>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t('ledger.contracts')} value={fmt.n.format(s.contracts)} definition={t('ledger.contractsDef')} />
        <Stat label={t('ledger.rate')} value={s.cancelRate === null ? '—' : fmt.pct.format(s.cancelRate)} definition={t('ledger.rateDef')} />
        <Stat label={t('ledger.claims')} value={fmt.n.format(s.claims)} definition={t('ledger.claimsDef')} />
        <Stat label={t('ledger.cost')} value={s.costPer100 === null ? '—' : fmt.usd.format(s.costPer100)} definition={t(canBilling ? 'ledger.costDef' : 'common.noBilling')} />
      </div>
      {ledger.failed && <Pending failed onRetry={ledger.reload} />}
      <div className="grid gap-5 lg:grid-cols-5">
        <section className={`${CARD} lg:col-span-3`}>
          <h2 className="mb-3 text-base font-semibold text-text-primary">{t('ledger.byStatus')}</h2>
          {statuses.length === 0 ? <EmptyState title={t('ledger.noClaims')} /> : (
            <>
              <ul className="space-y-2">
                {statuses.map((k) => (
                  <li key={k} className="grid grid-cols-3 items-center gap-2 text-sm text-text-primary">
                    <span>{t(`claim.${k}`)}</span>
                    <span aria-hidden><span className={`block h-3 rounded-chip ${BARS[k]}`} style={{ width: `${((s.byStatus[k] ?? 0) / max) * 100}%` }} /></span>
                    <span className="text-end tabular-nums">{fmt.n.format(s.byStatus[k] ?? 0)}</span>
                  </li>
                ))}
              </ul>
              <details className="mt-3">
                <summary className="focus-ring flex min-h-11 cursor-pointer items-center text-sm text-text-primary">{t('ledger.table')}</summary>
                <div className="max-h-96 overflow-auto">
                  <table className="w-full text-sm text-text-primary">
                    <thead><tr className="text-xs text-text-secondary">
                      <th scope="col" className="p-2 text-start">{t('ledger.colClaim')}</th><th scope="col" className="p-2 text-start">{t('lock.colCustomer')}</th>
                      <th scope="col" className="p-2 text-start">{t('lock.stateFilter')}</th><th scope="col" className="p-2 text-end">{t('lock.colAmount')}</th>
                    </tr></thead>
                    <tbody>{claims.data.slice(0, 100).map((c) => {
                      const cents = c.approved_amount_cents ?? c.claimed_amount_cents;
                      return (
                        <tr key={c.id} className="border-t border-border">
                          <td className="p-2 tabular-nums">{c.claim_number ?? c.id.slice(0, 8).toUpperCase()}</td><td className="p-2">{c.customer_name || '—'}</td>
                          <td className="p-2">{t(`claim.${c.status}`)}</td><td className="p-2 text-end tabular-nums">{cents == null ? '—' : fmt.usd.format(cents / 100)}</td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                </div>
              </details>
            </>
          )}
        </section>
        <section className={`${CARD} lg:col-span-2`}>
          <h2 className="mb-3 text-base font-semibold text-text-primary">{t('ledger.summary')}</h2>
          <dl className="space-y-2 text-sm">
            {([['ledger.cancelled', s.cancelled], ['ledger.early', early], ['ledger.expired', s.expiredWarranty]] as const).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3"><dt className="text-text-secondary">{t(k)}</dt><dd className="font-semibold tabular-nums text-text-primary">{fmt.n.format(v)}</dd></div>
            ))}
          </dl>
          {canBilling && <Link to="/dashboard/protection-plans" className={`${BUTTON} mt-4 inline-flex items-center`}>{t('ledger.manage')}</Link>}
        </section>
      </div>
    </>
  );
}
