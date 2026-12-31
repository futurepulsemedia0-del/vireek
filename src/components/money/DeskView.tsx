import { useEffect, useState } from 'react';
import { Bell, Phone, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { isOpen, sumBalance, type MoneyRow } from '@/lib/moneyDesk';
import { money, Panel, panel, Pill, useDesk } from './shared';

export interface RowActions {
  open: (id: string) => void;
  record: (row: MoneyRow) => void;
  remind: (rows: MoneyRow[]) => void;
}

export function DeskView({ rows, promises, disputed, busy, actions }: {
  rows: MoneyRow[]; promises: Map<string, string>; disputed: number; busy: boolean; actions: RowActions;
}) {
  const { t, date } = useDesk();
  const queue = rows.filter((r) => r.status === 'overdue')
    .sort((a, b) => Number(promises.has(b.invoice.id)) - Number(promises.has(a.invoice.id)) || b.balanceCents - a.balanceCents);
  const [limit, setLimit] = useState(12);
  const [cursor, setCursor] = useState(0);
  const shown = queue.slice(0, limit);
  const kind = (r: MoneyRow) => promises.has(r.invoice.id) ? 'record' : r.invoice.customer_email ? 'remind' : r.invoice.customer_phone ? 'call' : 'record';
  const run = (r: MoneyRow) => {
    if (kind(r) === 'record') actions.record(r);
    else if (kind(r) === 'remind') actions.remind([r]);
    else window.location.href = `tel:${r.invoice.customer_phone}`;
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || target.closest('input,textarea,select,[role="dialog"]')) return;
      if (e.key === 'j' || e.key === 'k') {
        const next = Math.min(Math.max(cursor + (e.key === 'j' ? 1 : -1), 0), shown.length - 1);
        setCursor(next);
        document.getElementById(`desk-row-${next}`)?.focus();
      } else if (e.key === 'Enter' && target.id.startsWith('desk-row-') && shown[cursor] && !busy) {
        run(shown[cursor]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const oldest = [...queue].sort((a, b) => b.daysLate - a.daysLate)[0];
  const stuck: [string, number][] = [
    [t('drafts'), rows.filter((r) => r.status === 'draft').length],
    [t('sentNotViewed'), rows.filter((r) => isOpen(r) && !r.invoice.viewed_at).length],
    [t('viewedNotPaid'), rows.filter((r) => isOpen(r) && !!r.invoice.viewed_at).length],
    [t('overdue'), queue.length],
    [t('disputed'), disputed],
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div>
        <p className="mb-3 text-sm text-text-secondary">
          {t('openActions')} <strong className="mx-1 text-2xl tabular-nums text-text-primary">{queue.length}</strong> {t('worth', { amount: money(sumBalance(queue)) })}
        </p>
        {!queue.length ? <p className={`${panel} p-10 text-center text-text-secondary`}>{t('nothing')}</p> : (
          <ul className={`${panel} divide-y divide-border`}>
            {shown.map((r, i) => (
              <li key={r.invoice.id} id={`desk-row-${i}`} tabIndex={-1} onFocus={() => setCursor(i)}
                className="focus-ring flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap">
                <Pill status={r.status} />
                <button type="button" onClick={() => actions.open(r.invoice.id)} className="focus-ring min-h-11 min-w-0 flex-1 text-start">
                  <span className="block truncate text-sm font-semibold text-text-primary">{r.invoice.customer_name}</span>
                  <span className="block truncate text-xs text-text-secondary">
                    <bdi>{r.invoice.invoice_number}</bdi> · {t('late', { days: r.daysLate })}
                    {promises.has(r.invoice.id) && ` · ${t('promised', { date: date(promises.get(r.invoice.id)) })}`}
                  </span>
                </button>
                <span className="text-sm font-semibold tabular-nums text-text-primary">{money(r.balanceCents)}</span>
                <Button size="sm" variant={i === cursor ? 'primary' : 'secondary'} disabled={busy} onClick={() => run(r)} className="w-full sm:w-40">
                  {kind(r) === 'record' ? <Wallet className="icon-sm" aria-hidden="true" /> : kind(r) === 'remind' ? <Bell className="icon-sm" aria-hidden="true" /> : <Phone className="icon-sm" aria-hidden="true" />}
                  {t(kind(r))}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {queue.length > limit && <Button variant="secondary" className="mt-3" onClick={() => setLimit((n) => n + 12)}>+ {Math.min(12, queue.length - limit)}</Button>}
        <p className="mt-3 text-xs text-text-secondary">{t('keys')}</p>
      </div>

      <aside className="space-y-4">
        {oldest && (
          <Panel title={t('next')}>
            <p className="text-sm font-medium text-text-primary">
              {oldest.invoice.customer_phone ? t('nextCall', { name: oldest.invoice.customer_name, days: oldest.daysLate }) : t('nextRemind', { name: oldest.invoice.customer_name })}
            </p>
            <p className="my-2 text-xs text-text-secondary">{t('nextWhy')}</p>
            <Button size="sm" variant="secondary" onClick={() => actions.open(oldest.invoice.id)}>{t('invoice')} <bdi>{oldest.invoice.invoice_number}</bdi></Button>
          </Panel>
        )}
        <Panel title={t('stuck')}>
          <dl className="space-y-1.5">
            {stuck.map(([label, n]) => (
              <div key={label} className="flex justify-between rounded-control border border-border px-3 py-2 text-sm">
                <dt className="text-text-secondary">{label}</dt><dd className="font-semibold tabular-nums text-text-primary">{n}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-text-secondary">{t('measured')}</p>
        </Panel>
      </aside>
    </div>
  );
}
