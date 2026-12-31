import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { RecordPaymentDialog } from '@/components/invoicing/InvoiceDialogs';
import { recordInvoicePayment, rpcErrorMessage, sendInvoiceEmail } from '@/lib/invoiceDetail';
import { fetchPromises } from '@/lib/collections';
import { fetchDisputes } from '@/lib/disputesApi';
import { isInReview, isNeedsResponse } from '@/lib/disputes';
import { fetchMoneyDesk, isOpen, type MoneyRow } from '@/lib/moneyDesk';
import { DeskView, type RowActions } from '@/components/money/DeskView';
import { InvoicesView } from '@/components/money/InvoicesView';
import { RecordView } from '@/components/money/RecordView';
import { RadarView } from '@/components/money/RadarView';
import { PayoutsView } from '@/components/money/PayoutsView';
import { DisputesView } from '@/components/money/DisputesView';
import { FinancingView } from '@/components/money/FinancingView';
import { chip, Modal, Pending, useDesk, useLoad } from '@/components/money/shared';
import '@/i18n/moneyDeskNamespace';

const TABS = ['desk', 'invoices', 'radar', 'payouts', 'disputes', 'financing'] as const;
type Tab = (typeof TABS)[number];

export function MoneyDeskPage() {
  const { t } = useDesk();
  const { profile, teamMember, isOwner, permissions } = useAuth();
  const canAccess = isOwner || permissions.can_view_billing;
  const canRefund = isOwner || permissions.can_issue_refunds;
  const ownerId = isOwner ? profile?.id : teamMember?.account_owner_id;

  return (
    <DashboardLayout activeLabel="Money front">
      {!canAccess ? <Card><p className="text-text-secondary">{t('denied')}</p></Card>
        : ownerId ? <Desk key={ownerId} ownerId={ownerId} memberId={isOwner ? null : teamMember?.id ?? null} canRefund={canRefund} />
          : <Pending failed={false} onRetry={() => undefined} />}
    </DashboardLayout>
  );
}

function Desk({ ownerId, memberId, canRefund }: { ownerId: string; memberId: string | null; canRefund: boolean }) {
  const { t } = useDesk();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.find((x) => x === params.get('tab')) ?? 'desk';
  const invoiceId = params.get('invoice');

  const load = useCallback(async () => {
    const [desk, promises, disputes] = await Promise.all([
      fetchMoneyDesk(ownerId),
      // Optional context: the desk still works if these are not available to this role.
      fetchPromises('open').catch(() => []),
      fetchDisputes(ownerId).catch(() => []),
    ]);
    return {
      desk,
      promises: new Map(promises.map((p) => [p.invoice_id, p.promised_date])),
      disputed: disputes.filter((d) => isNeedsResponse(d.status) || isInReview(d.status)).length,
    };
  }, [ownerId]);
  const { data, failed, reload } = useLoad(load);

  const [paying, setPaying] = useState<MoneyRow | null>(null);
  const [reminding, setReminding] = useState<MoneyRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const changed = useCallback(() => { reload(); setVersion((v) => v + 1); }, [reload]);

  const actions = useMemo<RowActions>(() => ({
    open: (id) => setParams((p) => { p.set('invoice', id); return p; }),
    record: setPaying,
    remind: (rows) => {
      const eligible = rows.filter((r) => r.invoice.customer_email && (isOpen(r) || r.status === 'draft'));
      if (eligible.length) setReminding(eligible);
      else toast(t('nothing'), 'error');
    },
  }), [setParams, toast, t]);

  // One email at a time: bounded load on the mail function, and a clear count of failures.
  const sendReminders = async () => {
    if (!reminding || busy) return;
    setBusy(true);
    let ok = 0, lastRecipient = '', lastError = '';
    for (const r of reminding) {
      try {
        const res = await sendInvoiceEmail(r.invoice.id, r.status === 'draft' ? 'initial' : 'reminder');
        ok += 1;
        lastRecipient = res.recipient;
      } catch (e) { lastError = rpcErrorMessage(e, t('failed')); }
    }
    const bad = reminding.length - ok;
    if (reminding.length === 1) toast(ok ? t('reminded', { to: lastRecipient }) : lastError, ok ? 'success' : 'error');
    else toast(t('bulkDone', { ok, bad }), bad ? 'error' : 'success');
    setBusy(false);
    setReminding(null);
    changed();
  };

  const go = (next: Tab) => setParams({ tab: next });

  return (
    <>
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-text-secondary">{t(`lead.${tab}`)}</p>
          <h1 className="font-display text-3xl text-text-primary">{t(`tabs.${tab}`)}</h1>
        </div>
        <Button onClick={() => navigate('/dashboard/invoicing')}>
          <Plus className="icon-sm" aria-hidden="true" />{t('newInvoice')}
        </Button>
      </header>
      <nav className="mb-5 flex gap-2 overflow-x-auto pb-1">
        {TABS.map((x) => <button key={x} type="button" aria-pressed={!invoiceId && x === tab} onClick={() => go(x)} className={`${chip} whitespace-nowrap`}>{t(`tabs.${x}`)}</button>)}
      </nav>

      {!data || failed ? <Pending failed={failed} onRetry={reload} />
        : invoiceId ? (
          <RecordView key={`${invoiceId}:${version}`} ownerId={ownerId} id={invoiceId} busy={busy} canRefund={canRefund} actions={actions} onChanged={reload}
            onBack={() => setParams((p) => { p.delete('invoice'); return p; })} />
        ) : tab === 'desk' ? <DeskView rows={data.desk.rows} promises={data.promises} disputed={data.disputed} busy={busy} actions={actions} />
          : tab === 'invoices' ? <InvoicesView rows={data.desk.rows} ownerId={ownerId} memberId={memberId} busy={busy} actions={actions} />
            : tab === 'radar' ? <RadarView data={data.desk} promises={data.promises} busy={busy} actions={actions} />
              : tab === 'payouts' ? <PayoutsView ownerId={ownerId} data={data.desk} />
                : tab === 'disputes' ? <DisputesView ownerId={ownerId} data={data.desk} canRefund={canRefund} onOpenInvoice={actions.open} />
                  : <FinancingView />}

      {paying && (
        <RecordPaymentDialog balanceCents={paying.balanceCents} onClose={() => setPaying(null)}
          onSubmit={async (v) => {
            try { await recordInvoicePayment({ invoiceId: paying.invoice.id, ...v }); }
            catch (e) { throw new Error(rpcErrorMessage(e, t('failed'))); }
            setPaying(null);
            toast(t('recorded'), 'success');
            changed();
          }} />
      )}
      {reminding && (
        <Modal title={t('bulkTitle', { n: reminding.length })} onClose={() => { if (!busy) setReminding(null); }}>
          <p className="text-sm text-text-secondary">{t('bulkBody')}</p>
          <ul className="my-3 max-h-48 overflow-y-auto text-sm text-text-primary">
            {reminding.map((r) => <li key={r.invoice.id}>{r.invoice.customer_name} · <bdi>{r.invoice.customer_email}</bdi></li>)}
          </ul>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => setReminding(null)}>{t('cancel')}</Button>
            <Button disabled={busy} onClick={() => void sendReminders()}>{t('confirm')}</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
