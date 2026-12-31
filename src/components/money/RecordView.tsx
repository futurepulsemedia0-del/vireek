import { useCallback, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Ban, Bell, Download, ExternalLink, HandCoins, RotateCcw, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { RefundDialog, VoidDialog } from '@/components/invoicing/InvoiceDialogs';
import { useToast } from '@/contexts/ToastContext';
import { getInvoiceLink } from '@/lib/invoices';
import { buildTimeline, computeInvoiceLedger, fetchInvoiceDetail, parseMoneyInput, recordInvoiceRefund, rpcErrorMessage, voidInvoice } from '@/lib/invoiceDetail';
import { createPromise } from '@/lib/collections';
import { fetchPlans } from '@/lib/paymentPlansApi';
import { buildRows, daysBetween, isOpen } from '@/lib/moneyDesk';
import { localToday } from '@/lib/moneyFront';
import type { RowActions } from './DeskView';
import { field, linkButton, Modal, money, Panel, panel, Pending, Pill, Table, useDesk, useLoad } from './shared';

export function RecordView({ ownerId, id, busy, canRefund, actions, onBack, onChanged }: {
  ownerId: string; id: string; busy: boolean; canRefund: boolean; actions: RowActions; onBack: () => void; onChanged: () => void;
}) {
  const { t, date } = useDesk();
  const { toast } = useToast();
  const load = useCallback(async () => {
    const detail = await fetchInvoiceDetail(ownerId, id);
    const jobId = detail?.invoice.job_id;
    // A plan belongs to the job; show the live one if this role may read plans.
    const plans = jobId ? await fetchPlans(ownerId).catch(() => []) : [];
    return { detail, plan: plans.find((p) => p.job_id === jobId && p.status !== 'canceled') ?? null };
  }, [ownerId, id]);
  const { data, failed, reload } = useLoad(load);
  const [dialog, setDialog] = useState<'refund' | 'void' | 'promise' | null>(null);

  const back = <button type="button" onClick={onBack} className={linkButton}><ArrowLeft className="icon-sm rtl:rotate-180" />{t('back')}</button>;
  if (!data || failed) return <div className="space-y-3">{back}<Pending failed={failed} onRetry={reload} /></div>;
  if (!data.detail) return <div className="space-y-3">{back}<p className="text-text-secondary">{t('notFound')}</p></div>;

  const { invoice, payments, refunds, reminders, businessName } = data.detail;
  const ledger = computeInvoiceLedger(invoice, payments, refunds);
  const [row] = buildRows([invoice], payments, refunds, localToday());
  const open = isOpen(row);
  const stages: [string, string | null][] = [
    [t('stageCreated'), invoice.created_at], [t('stageSent'), invoice.sent_at], [t('stageViewed'), invoice.viewed_at],
    [t('stagePaid'), row.status === 'paid' ? invoice.paid_at ?? payments[0]?.paid_at ?? null : null],
  ];
  const stuckAt = stages.findIndex(([, at]) => !at);

  const act = async (run: () => Promise<void>, done: string) => {
    try { await run(); } catch (e) { throw new Error(rpcErrorMessage(e, t('failed'))); }
    setDialog(null);
    toast(done, 'success');
    reload();
    onChanged();
  };
  const pdf = async () => {
    try {
      const { downloadInvoicePdf } = await import('@/lib/invoicePdf');
      await downloadInvoicePdf({ invoice, ledger, payments, refunds, businessName });
    } catch { toast(t('failed'), 'error'); }
  };

  return (
    <div className="space-y-4">
      {back}
      <article className={`${panel} p-4 sm:p-6`}>
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs text-text-secondary">{t('invoice')}</p>
            <h2 className="font-display text-2xl text-text-primary"><bdi>{invoice.invoice_number}</bdi></h2>
            <p className="mb-2 text-sm text-text-secondary">{invoice.customer_name} · {t('due', { date: date(invoice.due_date) })}</p>
            <Pill status={row.status} />
          </div>
          <div className="text-end">
            <p className="font-display text-4xl tabular-nums text-text-primary">{money(row.balanceCents)}</p>
            <p className="text-sm text-text-secondary">{t('of', { amount: money(ledger.totalCents) })}</p>
          </div>
        </header>

        <div className="mt-4 flex flex-wrap gap-2">
          {open && <Button size="sm" disabled={busy} onClick={() => actions.record(row)}><Wallet className="icon-sm" />{t('record')}</Button>}
          {(open || row.status === 'draft') && invoice.customer_email && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => actions.remind([row])}><Bell className="icon-sm" />{t(row.status === 'draft' ? 'sendInvoice' : 'remind')}</Button>
          )}
          {open && <Button size="sm" variant="secondary" onClick={() => setDialog('promise')}><HandCoins className="icon-sm" />{t('promise')}</Button>}
          {canRefund && ledger.netPaidCents > 0 && <Button size="sm" variant="secondary" onClick={() => setDialog('refund')}><RotateCcw className="icon-sm" />{t('refund')}</Button>}
          {row.status !== 'void' && ledger.netPaidCents === 0 && <Button size="sm" variant="secondary" onClick={() => setDialog('void')}><Ban className="icon-sm" />{t('writeOff')}</Button>}
          <Button size="sm" variant="secondary" onClick={() => void pdf()}><Download className="icon-sm" />{t('preview')}</Button>
          {row.status !== 'draft' && row.status !== 'void' && <a className={linkButton} href={getInvoiceLink(invoice.invoice_token)} target="_blank" rel="noreferrer"><ExternalLink className="icon-sm" />{t('customerPage')}</a>}
          {open && <Link className={linkButton} to="/dashboard/payment-plans">{t('plan')}</Link>}
          <Link className={linkButton} to="/dashboard/statements">{t('statement')}</Link>
        </div>

        <h3 className="mb-2 mt-6 text-sm font-semibold text-text-primary">{t('stages')}</h3>
        <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stages.map(([label, at], i) => (
            <li key={label} className={`border-t-2 pt-2 ${at ? 'border-success' : i === stuckAt ? 'border-warning' : 'border-border'}`} aria-current={i === stuckAt ? 'step' : undefined}>
              <p className="text-sm font-medium text-text-primary">{label}</p>
              <p className="text-xs text-text-secondary">
                {at ? date(at) : i === stuckAt && stages[i - 1]?.[1] ? t('waiting', { days: Math.max(0, daysBetween(stages[i - 1][1]!, localToday())) }) : t('notYet')}
              </p>
            </li>
          ))}
        </ol>

        <h3 className="mb-2 mt-6 text-sm font-semibold text-text-primary">{t('payments')}</h3>
        <Table empty={t('noPayments')} head={[t('date'), t('methodCol'), t('amount')]}
          rows={payments.map((p) => ({ key: p.id, cells: [date(p.paid_at), t(`method.${p.method}`), money(p.amount_cents)] }))} />

        {data.plan && (
          <>
            <h3 className="mb-2 mt-6 text-sm font-semibold text-text-primary">{t('plan')}</h3>
            <Table empty="—" head={['#', t('date'), t('statusCol'), t('amount')]}
              rows={data.plan.payment_plan_installments.map((i) => ({ key: i.id, cells: [i.seq + 1, date(i.due_date), t(`installment.${i.status}`), money(i.amount_cents + i.late_fee_cents)] }))} />
          </>
        )}

        <h3 className="mb-2 mt-6 text-sm font-semibold text-text-primary">{t('lines')}</h3>
        <Table empty="—" head={[t('lines'), t('amount')]} rows={[
          ...invoice.line_items.map((l, i) => ({ key: String(i), cells: [<><bdi>{l.description}</bdi> × {l.quantity}</>, money(Math.round(l.quantity * l.unit_price_cents))] })),
          ...(ledger.taxCents ? [{ key: 'tax', cells: [t('tax'), money(ledger.taxCents)] }] : []),
        ]} />

        <h3 className="mb-2 mt-6 text-sm font-semibold text-text-primary">{t('history')}</h3>
        <ul className="space-y-1.5 text-sm">
          {buildTimeline(invoice, payments, refunds, reminders).map((e) => (
            <li key={e.id} className="flex justify-between gap-3"><span className="text-text-primary">{e.title}</span><span className="shrink-0 text-xs text-text-secondary">{date(e.at)}</span></li>
          ))}
        </ul>
      </article>

      {dialog === 'void' && <VoidDialog invoiceNumber={invoice.invoice_number} onClose={() => setDialog(null)} onSubmit={(reason) => act(() => voidInvoice(invoice.id, reason), t('voided'))} />}
      {dialog === 'refund' && <RefundDialog payments={payments} refunds={refunds} onClose={() => setDialog(null)} onSubmit={(v) => act(() => recordInvoiceRefund(v), t('refunded'))} />}
      {dialog === 'promise' && <PromiseDialog balanceCents={row.balanceCents} onClose={() => setDialog(null)} onSubmit={(cents, day) => act(() => createPromise(invoice.id, cents, day), t('saved'))} />}
      <Panel><p className="text-xs text-text-secondary">{t('measured')}</p></Panel>
    </div>
  );
}

function PromiseDialog({ balanceCents, onClose, onSubmit }: { balanceCents: number; onClose: () => void; onSubmit: (cents: number, day: string) => Promise<void> }) {
  const { t } = useDesk();
  const [amount, setAmount] = useState((balanceCents / 100).toFixed(2));
  const [day, setDay] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseMoneyInput(amount, balanceCents);
    if (!parsed.ok || !day || day < localToday()) { setError(t('promiseInvalid')); return; }
    setSaving(true);
    try { await onSubmit(parsed.cents, day); }
    catch (err) { setError(err instanceof Error ? err.message : t('failed')); setSaving(false); }
  };
  return (
    <Modal title={t('promiseTitle')} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3" noValidate>
        <label className="block text-sm text-text-secondary">{t('promiseAmount')}<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${field} mt-1 w-full`} /></label>
        <label className="block text-sm text-text-secondary">{t('promiseDate')}<input type="date" min={localToday()} value={day} onChange={(e) => setDay(e.target.value)} className={`${field} mt-1 w-full`} /></label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>{t('cancel')}</Button>
          <Button type="submit" disabled={saving}>{t('confirm')}</Button>
        </div>
      </form>
    </Modal>
  );
}
