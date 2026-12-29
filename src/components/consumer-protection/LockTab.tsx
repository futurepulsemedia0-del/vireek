import { useEffect, useMemo, useState } from 'react';
import { Check, Circle, TriangleAlert } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/ui/Button';
import { CancellationDialog } from '@/components/rescission/CancellationDialog';
import { NoticeDialog } from '@/components/rescission/NoticeDialog';
import { useConsumerProtectionT } from '@/i18n/consumerProtectionNamespace';
import { LOCK_STATES, startedEarly, type LockRow, type LockState } from '@/lib/consumerProtection';
import { issueCancelLink } from '@/lib/rescission';
import { BUTTON, CARD, Chip, type Tone } from './shared';

const TONE: Record<LockState, Tone> = { notice_missing: 'warning', notice_overdue: 'danger', running: 'warning', early_start: 'danger', waived: 'accent' };
const FIELD = 'focus-ring min-h-11 rounded-control border border-border bg-bg-secondary px-3 text-sm text-text-primary';

interface Props { rows: LockRow[]; canManage: boolean; businessName: string | null; onChanged: () => void }

export function LockTab({ rows, canManage, businessName, onChanged }: Props) {
  const { t, i18n } = useConsumerProtectionT();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | LockState>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'notice' | 'cancel' | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { setLink(null); setCopied(false); setMessage(null); }, [selected]);

  const money = useMemo(() => new Intl.NumberFormat(i18n.language, { style: 'currency', currency: 'USD' }), [i18n.language]);
  const nameOf = (r: LockRow) => r.customer?.name || r.job?.customer_name || '—';
  const refOf = (r: LockRow) => r.window.id.slice(0, 8).toUpperCase();
  const amountOf = (r: LockRow) => (r.job?.invoice_amount == null ? '—' : money.format(r.job.invoice_amount));
  const leftOf = (r: LockRow) => {
    if (r.msLeft === 0) return t('lock.ended');
    const hours = Math.floor(r.msLeft / 3_600_000);
    return hours >= 24 ? t('lock.days', { d: Math.floor(hours / 24), h: hours % 24 }) : t('lock.hours', { h: hours });
  };
  const chip = (r: LockRow) => (
    <Chip tone={r.state === 'running' && !r.locked ? 'accent' : TONE[r.state]}>
      {t(r.state === 'running' && !r.locked ? 'state.noHold' : `state.${r.state}`)}
    </Chip>
  );

  const needle = query.trim().toLowerCase();
  const shown = rows.filter((r) => (filter === 'all' || r.state === filter)
    && (!needle || `${refOf(r)} ${nameOf(r)} ${r.job?.service_type ?? ''}`.toLowerCase().includes(needle)));
  const current = rows.find((r) => r.window.id === selected) ?? null;
  const checks = current ? [
    ['notice', !!current.window.notice_delivered_at],
    ['onTime', !!current.window.notice_delivered_at && !current.window.notice_late],
    ['job', !!current.job],
    ['noEarly', !startedEarly(current.window, current.job)],
  ] as const : [];

  async function makeLink(id: string) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await issueCancelLink(id);
      setCopied(false);
      setLink(`${window.location.origin}/cancel-contract?t=${encodeURIComponent(res.token)}`);
    } catch {
      setMessage({ ok: false, text: t('lock.actionError') });
    } finally {
      setBusy(false);
    }
  }
  const saved = (text: string) => { setDialog(null); setMessage({ ok: true, text }); onChanged(); };

  return (
    <>
      <p className="text-sm text-text-secondary">{t('lock.lede')}</p>
      <p className="flex items-baseline gap-3">
        <span className="font-display text-6xl tabular-nums text-text-primary">{new Intl.NumberFormat(i18n.language).format(rows.filter((r) => r.locked).length)}</span>
        <span className="text-sm text-text-secondary">{t('lock.lockedNow')}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('lock.search')} aria-label={t('lock.search')} className={FIELD} />
        <select value={filter} onChange={(e) => setFilter(e.target.value as 'all' | LockState)} aria-label={t('lock.stateFilter')} className={FIELD}>
          <option value="all">{t('lock.allStates')}</option>
          {LOCK_STATES.map((s) => <option key={s} value={s}>{t(`state.${s}`)}</option>)}
        </select>
        <span role="status" className="text-xs text-text-secondary">{t('lock.results', { count: shown.length })}</span>
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <section className={`${CARD} lg:col-span-3`} aria-label={t('lock.title')}>
          {rows.length === 0 ? <EmptyState title={t('lock.noneTitle')} description={t('lock.noneBody')} />
            : shown.length === 0 ? <EmptyState variant="no-results" title={t('lock.noMatch')} action={{ label: t('lock.clear'), onClick: () => { setQuery(''); setFilter('all'); } }} />
              : (
                <ul className="max-h-96 divide-y divide-border overflow-auto">
                  <li aria-hidden className="hidden grid-cols-5 gap-2 pb-2 text-xs text-text-secondary sm:grid">
                    <span>{t('lock.colContract')}</span><span>{t('lock.colCustomer')}</span><span>{t('lock.colAmount')}</span><span>{t('lock.colLeft')}</span><span>{t('lock.stateFilter')}</span>
                  </li>
                  {shown.map((r) => (
                    <li key={r.window.id}>
                      <button type="button" aria-pressed={selected === r.window.id} onClick={() => setSelected(r.window.id)}
                        className={`focus-ring grid min-h-11 w-full grid-cols-2 items-center gap-2 py-2 text-start text-sm tabular-nums text-text-primary sm:grid-cols-5 ${selected === r.window.id ? 'bg-accent/10' : ''}`}>
                        <span>{refOf(r)}</span><span className="truncate">{nameOf(r)}</span><span>{amountOf(r)}</span><span>{leftOf(r)}</span><span>{chip(r)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
        </section>

        <section className={`${CARD} lg:col-span-2`} aria-live="polite">
          {!current ? <EmptyState title={t('lock.selectTitle')} description={t('lock.selectBody')} /> : (
            <div className="space-y-3">
              <h2 className="text-base font-semibold text-text-primary">{refOf(current)}, {nameOf(current)}</h2>
              <p className="text-sm tabular-nums text-text-secondary">{amountOf(current)} <span className="ms-3">{leftOf(current)}</span></p>
              {chip(current)}
              {current.customer && !current.customer.email && <p className="rounded-inset bg-warning-subtle p-3 text-sm text-text-primary">{t('lock.noEmail')}</p>}
              {current.state === 'waived' && <p className="rounded-inset bg-accent/10 p-3 text-sm text-text-primary">{t('lock.waivedNote')}</p>}
              {current.state === 'early_start' && <p role="alert" className="flex gap-2 rounded-inset bg-danger/10 p-3 text-sm text-danger"><TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />{t('lock.earlyNote')}</p>}
              <h3 className="text-sm font-semibold text-text-primary">{t('lock.checklist')}</h3>
              <ul className="space-y-2">
                {checks.map(([key, ok]) => (
                  <li key={key} className="flex items-center gap-2 text-sm text-text-primary">
                    {ok ? <Check className="h-4 w-4 shrink-0 text-success" aria-hidden /> : <Circle className="h-4 w-4 shrink-0 text-text-secondary" aria-hidden />}
                    {t(`check.${key}`)}<span className="sr-only">: {t(ok ? 'lock.done' : 'lock.open')}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-text-secondary">{t('lock.checkProgress', { done: checks.filter((c) => c[1]).length, total: checks.length })}</p>
              {message && <p role={message.ok ? 'status' : 'alert'} className={`rounded-inset p-3 text-sm ${message.ok ? 'bg-success-subtle text-success' : 'bg-danger/10 text-danger'}`}>{message.text}</p>}
              {!canManage ? <p className="text-sm text-text-secondary">{t('lock.noPerm')}</p> : current.state !== 'waived' && (
                <div className="flex flex-wrap gap-2">
                  {current.window.status === 'pending_notice' && <Button variant="primary" onClick={() => setDialog('notice')}>{t('lock.recordNotice')}</Button>}
                  <button type="button" className={BUTTON} onClick={() => setDialog('cancel')}>{t('lock.recordCancel')}</button>
                  <button type="button" className={BUTTON} disabled={busy} aria-busy={busy} onClick={() => void makeLink(current.window.id)}>{t('lock.link')}</button>
                </div>
              )}
              {link && (
                <div className="space-y-2">
                  <input readOnly value={link} aria-label={t('lock.linkLabel')} onFocus={(e) => e.currentTarget.select()} className={`${FIELD} w-full`} />
                  <button type="button" className={BUTTON} onClick={() => { void navigator.clipboard?.writeText(link).then(() => setCopied(true)); }}>{t(copied ? 'lock.copied' : 'lock.copy')}</button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {current && dialog === 'notice' && <NoticeDialog window={current.window} businessName={businessName} customerName={current.customer?.name ?? current.job?.customer_name ?? null} onClose={() => setDialog(null)} onSaved={saved} />}
      {current && dialog === 'cancel' && <CancellationDialog window={current.window} onClose={() => setDialog(null)} onSaved={saved} />}
    </>
  );
}
