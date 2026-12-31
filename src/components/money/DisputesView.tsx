import { useCallback, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { DisputeDetailPanel } from '@/components/disputes/DisputeDetailPanel';
import { RefundDialog } from '@/components/refunds/RefundDialog';
import { fetchDisputes } from '@/lib/disputesApi';
import { statusMeta, type StripeDisputeRow } from '@/lib/disputes';
import { fetchRefundablePayments, fetchRefunds, REFUND_STATUS_META, type RefundablePayment } from '@/lib/refunds';
import { useToast } from '@/contexts/ToastContext';
import type { MoneyDeskData } from '@/lib/moneyDesk';
import { Modal, money, Panel, Pending, Table, useDesk, useLoad } from './shared';

export function DisputesView({ ownerId, data, canRefund, onOpenInvoice }: { ownerId: string; data: MoneyDeskData; canRefund: boolean; onOpenInvoice: (id: string) => void }) {
  const { t, date } = useDesk();
  const { toast } = useToast();
  const load = useCallback(async () => {
    const [disputes, refunds] = await Promise.all([fetchDisputes(ownerId), fetchRefunds()]);
    return { disputes, refunds };
  }, [ownerId]);
  const { data: remote, failed, reload } = useLoad(load);
  const [active, setActive] = useState<StripeDisputeRow | null>(null);
  const [choices, setChoices] = useState<RefundablePayment[] | null>(null);
  const [payment, setPayment] = useState<RefundablePayment | null>(null);

  if (!remote || failed) return <Pending failed={failed} onRetry={reload} />;
  const startRefund = async () => {
    try { setChoices(await fetchRefundablePayments()); } catch { toast(t('failed'), 'error'); }
  };
  const numbers = new Map(data.rows.map((r) => [r.invoice.id, r.invoice.invoice_number]));
  const refundRows = [
    ...remote.refunds.map((r) => ({ key: r.id, at: r.created_at, cells: [date(r.created_at), r.customer_name, REFUND_STATUS_META[r.status]?.label ?? r.status, money(r.amount_cents)] })),
    ...data.refunds.map((r) => ({ key: r.id, at: r.refunded_at, cells: [date(r.refunded_at), <button type="button" className="focus-ring text-accent underline" onClick={() => onOpenInvoice(r.invoice_id)}><bdi>{numbers.get(r.invoice_id) ?? t('invoice')}</bdi></button>, <bdi>{r.reason}</bdi>, money(r.amount_cents)] })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <div className="space-y-4">
      <Panel title={t('tabs.disputes')}>
        {!remote.disputes.length ? <p className="py-6 text-center text-sm text-text-secondary">{t('noDisputes')}</p> : (
          <ul className="divide-y divide-border">
            {remote.disputes.map((d) => (
              <li key={d.id}>
                <button type="button" onClick={() => setActive(d)} className="focus-ring flex min-h-14 w-full flex-wrap items-center justify-between gap-2 py-2 text-start text-sm">
                  <span><strong className="block text-text-primary">{d.customer_name ?? '—'}</strong><span className="text-xs text-text-secondary">{statusMeta(d.status).label}{d.evidence_due_by && !d.closed_at ? ` · ${t('respondBy', { date: date(d.evidence_due_by) })}` : ''}</span></span>
                  <span className="font-semibold tabular-nums text-text-primary">{money(d.amount_cents)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={t('refunds')} actions={canRefund && <Button size="sm" variant="secondary" onClick={() => void startRefund()}><RotateCcw className="icon-sm" />{t('newRefund')}</Button>}>
        <Table empty={t('noRefunds')} head={[t('date'), t('reference'), t('detail'), t('amount')]} rows={refundRows} />
      </Panel>
      {active && <DisputeDetailPanel dispute={active} ownerId={ownerId} onClose={() => setActive(null)} onChanged={reload} />}
      {choices && !payment && (
        <Modal title={t('pickPayment')} onClose={() => setChoices(null)}>
          {!choices.length ? <p className="text-sm text-text-secondary">{t('noRefundable')}</p> : (
            <ul className="space-y-2">{choices.map((c) => (
              <li key={c.payment_request_id}><button type="button" onClick={() => setPayment(c)} className="focus-ring flex min-h-11 w-full justify-between gap-3 rounded-control border border-border px-3 py-2 text-sm text-text-primary"><span>{c.customer_name}</span><span className="tabular-nums">{t('refundable', { amount: money(c.refundable_cents) })}</span></button></li>
            ))}</ul>
          )}
        </Modal>
      )}
      {payment && <RefundDialog payment={payment} onClose={() => { setPayment(null); setChoices(null); }} onDone={() => { setPayment(null); setChoices(null); reload(); }} />}
    </div>
  );
}
