import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { addDays, type MoneyDeskData } from '@/lib/moneyDesk';
import { INSTANT_PAYOUT_STATUS_META, type InstantPayout } from '@/lib/instantPayouts';
import { linkButton, money, Panel, Pending, Table, useDesk, useLoad } from './shared';

export function PayoutsView({ ownerId, data }: { ownerId: string; data: MoneyDeskData }) {
  const { t, date } = useDesk();
  const load = useCallback(async () => {
    const { data: rows, error } = await supabase.from('instant_payouts')
      .select('id, amount_cents, fee_cents, status, arrival_date, created_at, destination_label')
      .eq('user_id', ownerId).order('created_at', { ascending: false }).limit(50);
    if (error) throw error;
    return (rows ?? []) as InstantPayout[];
  }, [ownerId]);
  const { data: payouts, failed, reload } = useLoad(load);

  const since = addDays(data.today, -30);
  const byMethod = new Map<string, number>();
  for (const p of data.payments) {
    if (p.paid_at.slice(0, 10) >= since) byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.amount_cents);
  }
  const total = [...byMethod.values()].reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-4">
      <Panel title={t('byMethod')}>
        <Table empty={t('noPayments')} head={[t('methodCol'), t('amount')]} rows={[
          ...[...byMethod].sort((a, b) => b[1] - a[1]).map(([m, v]) => ({ key: m, cells: [t(`method.${m}`), money(v)] })),
          ...(total ? [{ key: 'total', cells: [<strong>{t('total')}</strong>, <strong>{money(total)}</strong>] }] : []),
        ]} />
      </Panel>
      <Panel title={t('instant')} actions={<Link to="/dashboard/payments" className={linkButton}>{t('managePayouts')}</Link>}>
        {!payouts || failed ? <Pending failed={failed} onRetry={reload} /> : (
          <Table empty={t('noPayouts')} head={[t('date'), t('statusCol'), t('arrival'), t('fee'), t('amount')]}
            rows={payouts.map((p) => ({ key: p.id, cells: [date(p.created_at), INSTANT_PAYOUT_STATUS_META[p.status]?.label ?? p.status, date(p.arrival_date), money(p.fee_cents), money(p.amount_cents)] }))} />
        )}
      </Panel>
    </div>
  );
}
