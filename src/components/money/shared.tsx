import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Ban, CheckCircle2, Circle, Clock, Eye, FileText, RotateCcw, Send, X } from 'lucide-react';
import { useEscapeToClose, useFocusTrap } from '@/lib/a11y/focusTrap';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { formatCents } from '@/lib/invoices';
import { formatDate } from '@/lib/format';
import { MONEY_DESK_NS } from '@/i18n/moneyDeskNamespace';
import type { MoneyStatus } from '@/lib/moneyDesk';

export const money = (cents: number) => formatCents(cents);
export const panel = 'rounded-surface border border-border bg-bg-secondary';
export const field = 'focus-ring min-h-11 rounded-control border border-border bg-bg-primary px-3 text-sm text-text-primary';
export const chip = 'focus-ring inline-flex min-h-11 items-center gap-2 rounded-control border border-border px-3 text-sm text-text-primary hover:bg-bg-tertiary aria-pressed:border-accent aria-pressed:bg-accent/10';
export const linkButton = 'focus-ring inline-flex min-h-11 items-center gap-2 rounded-control border border-border px-3 text-sm font-medium text-text-primary hover:bg-bg-tertiary';

export function useDesk() {
  const { t, i18n } = useTranslation(MONEY_DESK_NS);
  // Date-only values are calendar days: format in UTC so they never shift.
  const date = useCallback((iso: string | null | undefined) =>
    formatDate(iso, iso?.length === 10 ? { dateStyle: 'medium', timeZone: 'UTC' } : 'medium', i18n.language), [i18n.language]);
  return { t, date };
}

/** Loads once per key; ignores responses that arrive after the key changed. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    load().then((d) => { if (live) setData(d); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [load, version]);
  return { data, failed, reload: useCallback(() => setVersion((v) => v + 1), []) };
}

export function Pending({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  const { t } = useDesk();
  if (failed) return (
    <Card padding="md"><p role="alert" className="mb-3 text-text-primary">{t('error')}</p><Button onClick={onRetry}>{t('retry')}</Button></Card>
  );
  return <div role="status" className="animate-pulse rounded-surface bg-bg-tertiary p-8 text-sm text-text-secondary">{t('loading')}</div>;
}

const TONE: Record<MoneyStatus, [string, typeof Send]> = {
  draft: ['border-border bg-bg-tertiary text-text-secondary', FileText],
  sent: ['border-border bg-bg-tertiary text-text-primary', Send],
  viewed: ['border-accent/25 bg-accent/10 text-accent', Eye],
  partial: ['border-accent/25 bg-accent/10 text-accent', Circle],
  overdue: ['border-danger/25 bg-danger/10 text-danger', AlertTriangle],
  paid: ['border-success/25 bg-success/10 text-success', CheckCircle2],
  refunded: ['border-warning/25 bg-warning-subtle text-warning', RotateCcw],
  void: ['border-border bg-bg-tertiary text-text-secondary', Ban],
};

export function Pill({ status }: { status: MoneyStatus }) {
  const { t } = useDesk();
  const [tone, Icon] = TONE[status] ?? [TONE.draft[0], Clock];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ${tone}`}>
      <Icon className="icon-micro" aria-hidden="true" />{t(`status.${status}`)}
    </span>
  );
}

export function Panel({ title, actions, children }: { title?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className={`${panel} p-4 sm:p-5`}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-sm font-semibold text-text-primary">{title}</h2>}{actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Table({ head, rows, empty }: { head: string[]; rows: { key: string; cells: ReactNode[] }[]; empty: string }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-text-secondary">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr>{head.map((h, i) => <th key={h} scope="col" className={`border-b border-border p-2 font-medium text-text-secondary ${i === head.length - 1 ? 'text-end' : 'text-start'}`}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key} className="border-b border-border last:border-0">{r.cells.map((c, i) => <td key={i} className={`p-2 align-top text-text-primary ${i === head.length - 1 ? 'text-end tabular-nums' : ''}`}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useDesk();
  const ref = useFocusTrap(true);
  useEscapeToClose(true, onClose);
  return (
    <>
      <div className="fixed inset-0 z-overlay bg-overlay/40 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className="fixed inset-x-3 bottom-3 z-modal max-h-[var(--money-modal-max,90vh)] overflow-y-auto rounded-overlay border border-border bg-bg-secondary p-5 shadow-card-hover sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold text-text-primary">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t('close')} className="focus-ring rounded-control p-1 text-text-secondary"><X className="icon-md" /></button>
        </div>
        {children}
      </div>
    </>
  );
}
