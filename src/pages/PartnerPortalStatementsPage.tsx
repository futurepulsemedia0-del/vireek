import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { PartnerPortalLayout } from '@/components/partner-portal/PartnerPortalLayout';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/EmptyState';
import { useToast } from '@/contexts/ToastContext';
import { useSEO } from '@/lib/seo';
import {
  CARRY_REASON_LABEL,
  LINE_TYPE_LABEL,
  PAYOUT_STATUS_LABEL,
  periodLabel,
  verifyStatement,
  type PartnerStatement,
  type PayoutRow,
} from '@/lib/partnerStatement';
import { PartnerTierError, fetchMyPayouts, fetchMyStatement } from '@/lib/partnerTiersApi';
import { downloadStatementCsv, downloadStatementPdf } from '@/lib/partnerStatementExport';

function SEO() {
  useSEO({
    title: 'Payout statements — Vireek Partner Portal',
    description: 'Your monthly Vireek partner commission statements.',
    canonical: 'https://vireek.com/partner-portal/statements',
  });
  return null;
}

const usd = (cents: number) => `${cents < 0 ? '-' : ''}$${(Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

export function PartnerPortalStatementsPage() {
  const { toast } = useToast();
  const [rows, setRows] = useState<PayoutRow[] | null>(null);
  const [error, setError] = useState<{ message: string; forbidden: boolean } | null>(null);
  const [statement, setStatement] = useState<PartnerStatement | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setRows(await fetchMyPayouts());
    } catch (e) {
      setError({ message: errMsg(e), forbidden: e instanceof PartnerTierError && e.forbidden });
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const open = async (id: string) => {
    setBusyId(id);
    try {
      setStatement(await fetchMyStatement(id));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const check = useMemo(() => (statement ? verifyStatement(statement) : null), [statement]);

  const csv = () => {
    if (!statement) return;
    try { downloadStatementCsv(statement, 'partner'); } catch (e) { toast(errMsg(e), 'error'); }
  };
  const pdf = async () => {
    if (!statement) return;
    try { await downloadStatementPdf(statement, 'partner'); } catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <PartnerPortalLayout>
      <SEO />
      <div className="flex items-center gap-2">
        <FileText size={22} className="text-accent" aria-hidden="true" />
        <h1 className="text-2xl font-bold tracking-tight text-text-primary">Payout statements</h1>
      </div>
      <p className="mt-1 text-sm text-text-secondary">
        Statements appear here after our team has approved them. Amounts are in US dollars.
      </p>

      {error ? (
        <div className="mt-6">
          <EmptyState
            variant={error.forbidden ? 'no-permission' : 'load-failed'}
            title={error.forbidden ? 'Statements are not available for your account' : 'Could not load statements'}
            description={error.message}
            onRetry={error.forbidden ? undefined : () => void load()}
          />
        </div>
      ) : rows === null ? (
        <div className="flex justify-center py-16" role="status" aria-label="Loading"><div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-accent" /></div>
      ) : rows.length === 0 ? (
        <div className="mt-6"><EmptyState icon={FileText} title="No statements yet" description="Your first statement appears after a full calendar month with earnings above the minimum payout, once it has been approved." /></div>
      ) : (
        <Card className="mt-6 p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-bg-tertiary/50 text-xs font-semibold uppercase tracking-wide text-text-secondary">
                <tr><th className="px-5 py-3">Period</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Net</th><th className="px-5 py-3">Paid</th><th className="px-5 py-3"><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-3 text-text-primary">{r.source === 'adhoc' ? 'One-off payout' : periodLabel(r.period_start)}</td>
                    <td className="px-5 py-3 text-text-secondary">
                      {PAYOUT_STATUS_LABEL[r.status]}{r.carry_reason ? ` — ${CARRY_REASON_LABEL[r.carry_reason]}` : ''}
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-text-primary">{usd(r.net_cents)}</td>
                    <td className="px-5 py-3 text-text-secondary">{r.paid_at ? new Date(r.paid_at).toLocaleDateString() : '—'}</td>
                    <td className="px-5 py-3 text-right">
                      <Button size="xs" variant="secondary" loading={busyId === r.id} onClick={() => void open(r.id)}>View</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {statement && (
        <Card className="mt-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-text-primary">
                {statement.source === 'adhoc' ? 'One-off payout' : periodLabel(statement.period_start)}
              </h2>
              <p className="text-sm text-text-secondary">
                {PAYOUT_STATUS_LABEL[statement.status]}
                {statement.carry_reason ? ` — ${CARRY_REASON_LABEL[statement.carry_reason]}` : ''}
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={!check?.ok} disabledReason="This statement did not pass its consistency check." onClick={csv}><Download size={14} aria-hidden="true" /> CSV</Button>
              <Button size="sm" variant="secondary" disabled={!check?.ok} disabledReason="This statement did not pass its consistency check." onClick={() => void pdf()}><Download size={14} aria-hidden="true" /> PDF</Button>
            </div>
          </div>
          {check && !check.ok && (
            <p role="alert" className="mt-3 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
              This statement does not add up, so exports are disabled. Please contact us and quote the period above.
            </p>
          )}
          <dl className="mt-4 grid gap-3 sm:grid-cols-4">
            <div><dt className="text-xs text-text-secondary">Commissions</dt><dd className="text-lg font-semibold text-text-primary">{usd(statement.gross_cents)}</dd></div>
            <div><dt className="text-xs text-text-secondary">Refund / dispute adjustments</dt><dd className="text-lg font-semibold text-text-primary">{usd(statement.clawback_cents)}</dd></div>
            <div><dt className="text-xs text-text-secondary">Net</dt><dd className="text-lg font-semibold text-text-primary">{usd(statement.net_cents)}</dd></div>
            <div><dt className="text-xs text-text-secondary">Minimum payout</dt><dd className="text-lg font-semibold text-text-primary">{usd(statement.min_payout_cents)}</dd></div>
          </dl>
          {statement.lines.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs font-semibold uppercase tracking-wide text-text-secondary">
                  <tr><th className="py-2 pr-4">Date</th><th className="py-2 pr-4">Type</th><th className="py-2 pr-4">Ref</th><th className="py-2 pr-4 text-right">Base</th><th className="py-2 pr-4 text-right">Rate</th><th className="py-2 text-right">Amount</th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {statement.lines.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 pr-4 text-text-secondary">{l.earned_at.slice(0, 10)}</td>
                      <td className="py-2 pr-4 text-text-primary">{LINE_TYPE_LABEL[l.entry_type]}</td>
                      <td className="py-2 pr-4 font-mono text-xs text-text-secondary">{l.ref}</td>
                      <td className="py-2 pr-4 text-right text-text-secondary">{l.base_cents === null ? '—' : usd(l.base_cents)}</td>
                      <td className="py-2 pr-4 text-right text-text-secondary">{l.rate_pct === null ? '—' : `${l.rate_pct}%`}</td>
                      <td className="py-2 text-right font-medium text-text-primary">{usd(l.amount_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {statement.lines_truncated && <p className="mt-2 text-xs text-text-secondary">The line list is cut at 5,000 rows; the totals above are complete.</p>}
          <p className="mt-4 text-xs text-text-secondary">
            Payments are made outside this portal.
          </p>
        </Card>
      )}
    </PartnerPortalLayout>
  );
}
