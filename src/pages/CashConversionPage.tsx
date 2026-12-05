import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Download, Lock, WifiOff } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { EmptyState } from '@/components/EmptyState';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { MiniLoader } from '@/components/ui/MiniLoader';
import { formatCurrency, formatDate, formatNumber, formatPercent } from '@/lib/format';
import {
  createBaseline, deleteView, fetchAccess, fetchAging, fetchBaselines, fetchCustomers, fetchInvoiceList, fetchIsOwner, fetchPayers,
  fetchQuality, fetchQueue, fetchRecipients, fetchRejections, fetchSettings, fetchSummary, fetchViews, fetchWorkflow, saveDigest,
  saveSettings, saveView, verifyBaseline,
  type AgingRow, type BaselineRow, type CcSettings, type CcSummary, type CustomerRow, type DigestRecipient, type DrillFilters,
  type InvoiceListRow, type PayerRow, type QualityRow, type QueueRow, type RejectionRow, type SavedView, type WorkflowMetrics,
} from '@/lib/cashConversion/api';
import { addDays } from '@/lib/cashConversion/formulas';
import { invoiceListToCsv } from '@/lib/cashConversion/csv';
import { CASH_CONVERSION_NS } from '@/lib/cashConversion/i18n';

type Tab = 'overview' | 'queue' | 'payers' | 'quality' | 'settings';
type Gate = 'loading' | 'error' | 'denied' | 'off' | 'ready';

interface Data {
  summary: CcSummary | null; aging: AgingRow[] | null; workflow: WorkflowMetrics | null; customers: CustomerRow[] | null;
  queue: QueueRow[] | null; payers: PayerRow[] | null; quality: QualityRow | null; rejections: RejectionRow[] | null;
  baselines: BaselineRow[] | null; views: SavedView[] | null; recipients: DigestRecipient[] | null;
}
const EMPTY: Data = { summary: null, aging: null, workflow: null, customers: null, queue: null, payers: null, quality: null, rejections: null, baselines: null, views: null, recipients: null };
const PAYER_MIN_SAMPLE = 5;
const cents = (c: number) => formatCurrency(c / 100);
const input = 'w-full rounded-lg border border-border bg-transparent p-2 text-text-primary';
const th = 'p-2 text-start font-medium text-text-secondary';
const td = 'p-2 text-text-primary';

function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true); const off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

export function CashConversionPage() {
  const { t } = useTranslation(CASH_CONVERSION_NS);
  const { user } = useAuth();
  const { toast } = useToast();
  const online = useOnline();
  const [gate, setGate] = useState<Gate>('loading');
  const [settings, setSettings] = useState<CcSettings | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [data, setData] = useState<Data>(EMPTY);
  const [failed, setFailed] = useState<string[]>([]);
  const [tab, setTab] = useState<Tab>('overview');
  const [drill, setDrill] = useState<DrillFilters | null>(null);
  const [drillLabel, setDrillLabel] = useState('');

  const load = useCallback(async () => {
    setGate('loading');
    try {
      const [s, owner] = await Promise.all([fetchSettings(), fetchIsOwner()]);
      setSettings(s); setIsOwner(owner);
      if (!s) { setGate(owner ? 'off' : 'denied'); return; }
      if (!s.enabled) { setGate('off'); return; }
      if (!(await fetchAccess())) { setGate('denied'); return; }
      const names = ['summary', 'aging', 'workflow', 'customers', 'queue', 'payers', 'quality', 'rejections', 'baselines', 'views', 'recipients'] as const;
      const results = await Promise.allSettled([
        fetchSummary(), fetchAging(), fetchWorkflow(), fetchCustomers(), fetchQueue(), fetchPayers(), fetchQuality(), fetchRejections(), fetchBaselines(), fetchViews(),
        owner ? fetchRecipients() : Promise.resolve([] as DigestRecipient[]),
      ]);
      const next: Record<string, unknown> = {};
      const bad: string[] = [];
      results.forEach((r, i) => { if (r.status === 'fulfilled') next[names[i]] = r.value; else bad.push(names[i]); });
      if (bad.includes('summary') || bad.includes('aging')) { setGate('error'); return; }
      setData({ ...EMPTY, ...(next as Partial<Data>) });
      setFailed(bad);
      setGate('ready');
    } catch { setGate('error'); }
  }, []);
  const userId = user?.id;
  useEffect(() => { if (userId) void load(); }, [userId, load]);

  const openDrill = (f: DrillFilters, label: string) => { setDrill(f); setDrillLabel(label); };
  const tabs: { id: Tab; label: string }[] = [
    { id: 'overview', label: t('tabs.overview') }, { id: 'queue', label: t('tabs.queue') }, { id: 'payers', label: t('tabs.payers') },
    { id: 'quality', label: t('tabs.quality') }, { id: 'settings', label: t('tabs.settings') },
  ];

  return (
    <DashboardLayout>
      <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-text-primary">{t('title')}</h1>
            <p className="text-sm text-text-secondary">{t('subtitle')}</p>
          </div>
          {settings && <span className="rounded-full bg-bg-tertiary px-3 py-1 text-xs font-semibold text-text-primary" role="status">{settings.enabled ? t('status.on') : t('status.off')}</span>}
        </header>

        {!online && (
          <div role="alert" className="flex items-center gap-2 rounded-xl border border-border p-3 text-sm text-text-primary">
            <WifiOff className="h-4 w-4" aria-hidden="true" /> {t('offline')}
          </div>
        )}

        {gate === 'loading' && <div className="flex justify-center py-16" role="status" aria-live="polite"><MiniLoader size={24} /><span className="sr-only">{t('loading')}</span></div>}
        {gate === 'error' && <EmptyState variant="load-failed" icon={AlertTriangle} title={t('errors.load')} onRetry={() => void load()} />}
        {gate === 'denied' && <EmptyState icon={Lock} title={t('access.deniedTitle')} description={t('access.deniedDesc')} />}
        {gate === 'off' && <TurnOn isOwner={isOwner} online={online} onDone={() => { toast(t('enable.done'), 'success'); void load(); }} onError={() => toast(t('errors.action'), 'error')} />}

        {gate === 'ready' && settings && (
          <>
            {failed.length > 0 && <div role="status" className="rounded-xl border border-border p-3 text-sm text-text-primary">{t('errors.partial', { sections: failed.join(', ') })}</div>}
            <div role="tablist" aria-label={t('title')} className="flex gap-2 overflow-x-auto pb-1">
              {tabs.map((x) => (
                <Button key={x.id} role="tab" id={`cc-tab-${x.id}`} aria-selected={tab === x.id} aria-controls={`cc-panel-${x.id}`} variant={tab === x.id ? 'primary' : 'secondary'} size="sm" onClick={() => setTab(x.id)}>{x.label}</Button>
              ))}
            </div>
            <div role="tabpanel" id={`cc-panel-${tab}`} aria-labelledby={`cc-tab-${tab}`} className="space-y-6">
              {tab === 'overview' && <Overview data={data} onDrill={openDrill} />}
              {tab === 'queue' && <Queue rows={data.queue} />}
              {tab === 'payers' && <Payers rows={data.payers} />}
              {tab === 'quality' && <Quality data={data} isOwner={isOwner} online={online} onChanged={() => void load()} />}
              {tab === 'settings' && <SettingsTab settings={settings} data={data} isOwner={isOwner} online={online} drill={drill} onChanged={() => void load()} onApply={(f, name) => openDrill(f, name)} />}
            </div>
            {drill && <DrillPanel filters={drill} label={drillLabel} payers={data.payers ?? []} online={online} onClose={() => setDrill(null)} />}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}

function TurnOn({ isOwner, online, onDone, onError }: { isOwner: boolean; online: boolean; onDone: () => void; onError: () => void }) {
  const { t } = useTranslation(CASH_CONVERSION_NS);
  const zones = useMemo<string[]>(() => (typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['UTC']), []);
  const [tz, setTz] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [busy, setBusy] = useState(false);
  if (!isOwner) return <EmptyState icon={Lock} title={t('off.title')} description={t('off.nonOwnerDesc')} />;
  return (
    <Card interactive={false} className="max-w-xl space-y-3 p-4">
      <h2 className="text-lg font-semibold text-text-primary">{t('off.title')}</h2>
      <p className="text-sm text-text-secondary">{t('off.ownerDesc')}</p>
      <label className="block text-sm text-text-primary" htmlFor="cc-tz">{t('enable.timezone')}</label>
      <select id="cc-tz" className={input} value={tz} onChange={(e) => setTz(e.target.value)}>{zones.map((z) => <option key={z} value={z}>{z}</option>)}</select>
      <Button disabled={busy || !online} onClick={async () => { setBusy(true); try { await saveSettings(true, tz); onDone(); } catch { onError(); } finally { setBusy(false); } }}>{busy ? t('enable.working') : t('enable.button')}</Button>
    </Card>
  );
}

function Stat({ label, value, hint, onClick }: { label: string; value: string; hint?: string; onClick?: () => void }) {
  const body = (<><div className="text-xs text-text-secondary">{label}</div><div className="text-2xl font-semibold text-text-primary">{value}</div>{hint && <div className="mt-1 text-xs text-text-secondary">{hint}</div>}</>);
  return (
    <Card interactive={false} className="p-4">
      {onClick ? <button type="button" onClick={onClick} className="w-full text-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">{body}</button> : body}
    </Card>
  );
}

function Overview({ data, onDrill }: { data: Data; onDrill: (f: DrillFilters, label: string) => void }) {
  const { t } = useTranslation(CASH_CONVERSION_NS);
  const s = data.summary; const w = data.workflow;
  const noData = t('cards.noData');
  const max = Math.max(1, ...(data.aging ?? []).map((a) => a.balance_cents));
  const total = (data.aging ?? []).reduce((n, a) => n + a.balance_cents, 0);
  if (!s) return null;
  return (
    <>
      <section aria-labelledby="cc-cards" className="space-y-3">
        <h2 id="cc-cards" className="sr-only">{t('title')}</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label={t('cards.open')} value={cents(s.open_balance_cents)} hint={t('cards.count', { n: formatNumber(s.open_count) })} onClick={() => onDrill({}, t('drill.all'))} />
          <Stat label={t('cards.atRisk')} value={cents(s.cash_at_risk_cents)} hint={t('cards.viewInvoices')} onClick={() => onDrill({ atRiskOnly: true }, t('drill.atRisk'))} />
          <Stat label={t('cards.dso')} value={s.dso_days === null ? noData : formatNumber(s.dso_days, { maximumFractionDigits: 1 })}
            hint={s.dso_days === null ? undefined : t('cards.dsoFormula', { open: cents(s.open_balance_cents), invoiced: cents(s.invoiced_window_cents), days: s.window_days })} />
          <Stat label={t('cards.firstPass')} value={w?.first_pass_rate == null ? noData : formatPercent(w.first_pass_rate)} hint={`${t('cards.approx')} · ${t('cards.sample', { n: formatNumber(w?.decided_count ?? 0) })}`} />
          <Stat label={t('cards.medianApproval')} value={w?.median_days_to_approval == null ? noData : formatNumber(w.median_days_to_approval, { maximumFractionDigits: 1 })} hint={`${t('cards.approx')} · ${t('cards.sample', { n: formatNumber(w?.approval_sample ?? 0) })}`} />
          <Stat label={t('cards.medianCash')} value={w?.median_days_to_cash == null ? noData : formatNumber(w.median_days_to_cash, { maximumFractionDigits: 1 })} hint={t('cards.sample', { n: formatNumber(w?.cash_sample ?? 0) })} />
          <Stat label={t('cards.missingEvidence')} value={w?.missing_evidence_pct == null ? noData : `${formatNumber(w.missing_evidence_pct, { maximumFractionDigits: 1 })}%`} hint={`${t('cards.approx')} · ${t('cards.sample', { n: formatNumber(w?.missing_evidence_sample ?? 0) })}`} />
        </div>
      </section>

      <section aria-labelledby="cc-aging">
        <h2 id="cc-aging" className="text-lg font-semibold text-text-primary">{t('aging.title')}</h2>
        <p className="mb-2 text-xs text-text-secondary">{t('aging.desc')}</p>
        {s.open_count === 0 ? <EmptyState icon={AlertTriangle} title={t('aging.empty')} /> : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[480px] border-collapse text-sm">
              <caption className="sr-only">{t('aging.title')}</caption>
              <thead><tr><th scope="col" className={th}>{t('aging.bucket')}</th><th scope="col" className={th}>{t('aging.count')}</th><th scope="col" className={th}>{t('aging.balance')}</th><th scope="col" className={th}>{t('aging.share')}</th></tr></thead>
              <tbody>
                {(data.aging ?? []).map((a) => (
                  <tr key={a.bucket} className="border-t border-border">
                    <th scope="row" className="p-2 text-start font-medium">
                      <button type="button" disabled={a.invoice_count === 0} onClick={() => onDrill({ bucket: a.bucket }, t('drill.bucket', { bucket: a.bucket }))} className="text-accent underline disabled:text-text-secondary disabled:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">{t('aging.days', { bucket: a.bucket })}</button>
                    </th>
                    <td className={td}>{formatNumber(a.invoice_count)}</td>
                    <td className={td}>{cents(a.balance_cents)}</td>
                    <td className={td}>
                      <span className="flex items-center gap-2"><span aria-hidden="true" className="block h-2 rounded bg-accent" style={{ width: `${Math.round((a.balance_cents / max) * 100)}%`, minWidth: a.balance_cents > 0 ? 4 : 0 }} />{total > 0 ? formatPercent(a.balance_cents / total) : formatPercent(0)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="cc-cust">
        <h2 id="cc-cust" className="text-lg font-semibold text-text-primary">{t('customers.title')}</h2>
        <p className="mb-2 text-xs text-text-secondary">{t('customers.unavailable')}</p>
        {(data.customers ?? []).length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[480px] border-collapse text-sm">
              <caption className="sr-only">{t('customers.title')}</caption>
              <thead><tr><th scope="col" className={th}>{t('customers.customer')}</th><th scope="col" className={th}>{t('customers.open')}</th><th scope="col" className={th}>{t('customers.atRisk')}</th></tr></thead>
              <tbody>{(data.customers ?? []).map((c) => (
                <tr key={c.payer_key} className="border-t border-border">
                  <th scope="row" className="p-2 text-start font-medium"><button type="button" onClick={() => onDrill({ payerKey: c.payer_key }, t('drill.payer', { name: c.customer_name }))} className="text-accent underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">{c.customer_name}</button></th>
                  <td className={td}>{cents(c.open_balance_cents)}</td><td className={td}>{cents(c.cash_at_risk_cents)}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="cc-rej">
        <h2 id="cc-rej" className="text-lg font-semibold text-text-primary">{t('rejections.title')}</h2>
        <p className="mb-2 text-xs text-text-secondary">{t('rejections.note')}</p>
        {(data.rejections ?? []).length === 0 ? <p className="text-sm text-text-secondary">{t('rejections.none')}</p> : (
          <div className="overflow-x-auto rounded-xl border border-border"><table className="w-full border-collapse text-sm">
            <caption className="sr-only">{t('rejections.title')}</caption>
            <thead><tr><th scope="col" className={th}>{t('rejections.reason')}</th><th scope="col" className={th}>{t('rejections.count')}</th><th scope="col" className={th}>{t('aging.balance')}</th></tr></thead>
            <tbody>{(data.rejections ?? []).map((r) => <tr key={r.reason} className="border-t border-border"><td className={td}>{r.reason || '—'}</td><td className={td}>{formatNumber(r.invoice_count)}</td><td className={td}>{cents(r.balance_cents)}</td></tr>)}</tbody>
          </table></div>
        )}
      </section>

      <details className="rounded-xl border border-border p-3">
        <summary className="cursor-pointer text-sm font-semibold text-text-primary">{t('formulas.title')}</summary>
        <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-text-secondary">
          {(['age', 'balance', 'buckets', 'atRisk', 'dso', 'cash', 'approx'] as const).map((k) => <li key={k}>{t(`formulas.${k}`)}</li>)}
        </ul>
      </details>
    </>
  );
}

function Queue({ rows }: { rows: QueueRow[] | null }) {
  const { t } = useTranslation(CASH_CONVERSION_NS);
  return (
    <section aria-labelledby="cc-queue">
      <h2 id="cc-queue" className="text-lg font-semibold text-text-primary">{t('queue.title')}</h2>
      <p className="text-xs text-text-secondary">{t('queue.desc')}</p>
      <p className="mb-2 text-xs text-text-secondary">{t('queue.note')}</p>
      {!rows || rows.length === 0 ? <EmptyState icon={AlertTriangle} title={t('queue.empty')} /> : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <caption className="sr-only">{t('queue.title')}</caption>
            <thead><tr>{(['invoice', 'customer', 'balance', 'age', 'action', 'why'] as const).map((k) => <th key={k} scope="col" className={th}>{t(`queue.${k}`)}</th>)}</tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.invoice_id} className="border-t border-border align-top">
                <td className={td}>{r.invoice_number ?? '—'}</td><td className={td}>{r.customer_name}</td><td className={td}>{cents(r.balance_cents)}</td><td className={td}>{formatNumber(r.age_days)}</td>
                <td className={`${td} font-semibold`}>{t(`action.${r.action}`)}</td>
                <td className={`${td} text-text-secondary`}>{t(`reason.${r.reason_code}`, { age: r.age_days, reasonSuffix: r.rejection_reason ? `: ${r.rejection_reason}` : '' })}</td>
              </tr>))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Payers({ rows }: { rows: PayerRow[] | null }) {
  const { t } = useTranslation(CASH_CONVERSION_NS);
  return (
    <section aria-labelledby="cc-payers">
      <h2 id="cc-payers" className="text-lg font-semibold text-text-primary">{t('payers.title')}</h2>
      <p className="text-xs text-text-secondary">{t('payers.desc')}</p>
      <p className="mb-2 text-xs text-text-secondary">{t('payers.method')}</p>
      {!rows || rows.length === 0 ? <EmptyState icon={AlertTriangle} title={t('payers.none')} /> : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <caption className="sr-only">{t('payers.title')}</caption>
            <thead><tr>{(['payer', 'sample', 'median', 'p80', 'confidence'] as const).map((k) => <th key={k} scope="col" className={th}>{t(`payers.${k}`)}</th>)}</tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.payer_key} className="border-t border-border">
                <td className={td}>{r.payer_key}</td><td className={td}>{formatNumber(r.sample)}</td>
                {r.hidden_reason ? <td className={`${td} text-text-secondary`} colSpan={3}>{t('payers.hidden', { min: PAYER_MIN_SAMPLE })}</td> : (
                  <><td className={td}>{formatNumber(r.median_days ?? 0, { maximumFractionDigits: 1 })}</td><td className={td}>{formatNumber(r.p80_days ?? 0, { maximumFractionDigits: 1 })}</td><td className={td}>{r.confidence ? t(`confidence.${r.confidence}`) : '—'}</td></>
                )}
              </tr>))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Quality({ data, isOwner, online, onChanged }: { data: Data; isOwner: boolean; online: boolean; onChanged: () => void }) {
  const { t } = useTranslation(CASH_CONVERSION_NS);
  const { toast } = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const q = data.quality;
  const issues: [string, number][] = q ? [['noDue', q.open_without_due_date], ['noCustomer', q.without_customer_link], ['paidWithBalance', q.marked_paid_with_balance], ['openZero', q.open_status_zero_balance], ['overpaid', q.overpaid_invoices]] : [];
  const latest = (data.baselines ?? [])[0];
  const s = data.summary; const w = data.workflow;
  const rows: [string, string, string][] = latest && s ? [
    [t('cards.dso'), latest.metrics.dso_days == null ? '—' : formatNumber(latest.metrics.dso_days, { maximumFractionDigits: 1 }), s.dso_days == null ? '—' : formatNumber(s.dso_days, { maximumFractionDigits: 1 })],
    [t('cards.atRisk'), cents(latest.metrics.cash_at_risk_cents), cents(s.cash_at_risk_cents)],
    [t('cards.open'), cents(latest.metrics.open_balance_cents), cents(s.open_balance_cents)],
    [t('cards.medianCash'), latest.metrics.median_days_to_cash == null ? '—' : formatNumber(latest.metrics.median_days_to_cash, { maximumFractionDigits: 1 }), w?.median_days_to_cash == null ? '—' : formatNumber(w.median_days_to_cash, { maximumFractionDigits: 1 })],
  ] : [];
  return (
    <>
      <section aria-labelledby="cc-dq">
        <h2 id="cc-dq" className="text-lg font-semibold text-text-primary">{t('quality.title')}</h2>
        <p className="mb-2 text-xs text-text-secondary">{t('quality.desc')}</p>
        {q && (
          <div className="overflow-x-auto rounded-xl border border-border"><table className="w-full border-collapse text-sm">
            <caption className="sr-only">{t('quality.title')}</caption>
            <tbody>
              <tr><th scope="row" className="p-2 text-start font-medium">{t('quality.countable')}</th><td className={td}>{formatNumber(q.countable_invoices)}</td><td className={td} /></tr>
              {issues.map(([k, n]) => <tr key={k} className="border-t border-border"><th scope="row" className="p-2 text-start font-medium">{t(`quality.${k}`)}</th><td className={td}>{formatNumber(n)}</td><td className={`${td} text-warning`}>{n > 0 ? t('quality.check') : ''}</td></tr>)}
            </tbody>
          </table></div>
        )}
        {q && issues.every(([, n]) => n === 0) && <p className="mt-2 text-sm text-text-secondary">{t('quality.ok')}</p>}
      </section>

      <section aria-labelledby="cc-bl" className="space-y-3">
        <h2 id="cc-bl" className="text-lg font-semibold text-text-primary">{t('baseline.title')}</h2>
        <p className="text-xs text-text-secondary">{t('baseline.desc')}</p>
        {isOwner ? (
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[200px] flex-1"><label htmlFor="cc-note" className="block text-sm text-text-primary">{t('baseline.note')}</label><input id="cc-note" className={input} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>
            <Button disabled={busy || !online} onClick={async () => { setBusy(true); try { await createBaseline(note.trim() || null); toast(t('baseline.created'), 'success'); setNote(''); onChanged(); } catch { toast(t('errors.action'), 'error'); } finally { setBusy(false); } }}>{busy ? t('baseline.creating') : t('baseline.create')}</Button>
          </div>
        ) : <p className="text-sm text-text-secondary">{t('baseline.ownerOnly')}</p>}
        {(data.baselines ?? []).length === 0 ? <p className="text-sm text-text-secondary">{t('baseline.none')}</p> : (
          <ul className="space-y-2">{(data.baselines ?? []).map((b) => (
            <li key={b.id} className="rounded-xl border border-border p-3 text-sm text-text-primary">
              <div className="font-semibold">{t('baseline.version', { n: b.version })} · {t('baseline.window', { start: formatDate(b.window_start), end: formatDate(b.window_end) })}</div>
              <div className="break-all text-xs text-text-secondary">{t('baseline.hash')}: <span dir="ltr">{b.sha256}</span></div>
              <Button size="sm" variant="secondary" disabled={!online} onClick={async () => { try { setChecked((c) => ({ ...c, [b.id]: false })); const ok = await verifyBaseline(b.id); setChecked((c) => ({ ...c, [b.id]: ok })); toast(ok ? t('baseline.verified') : t('baseline.failed'), ok ? 'success' : 'error'); } catch { toast(t('errors.action'), 'error'); } }}>{t('baseline.verify')}</Button>
              {checked[b.id] && <span role="status" className="ms-2 text-xs text-text-secondary">{t('baseline.verified')}</span>}
            </li>))}</ul>
        )}
        {rows.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-border"><table className="w-full border-collapse text-sm">
            <caption className="p-2 text-start font-medium text-text-primary">{t('baseline.vsNow')}</caption>
            <thead><tr><th scope="col" className={th}>{t('baseline.metric')}</th><th scope="col" className={th}>{t('baseline.baselineCol')}</th><th scope="col" className={th}>{t('baseline.nowCol')}</th></tr></thead>
            <tbody>{rows.map(([m, a, b]) => <tr key={m} className="border-t border-border"><th scope="row" className="p-2 text-start font-medium">{m}</th><td className={td}>{a}</td><td className={td}>{b}</td></tr>)}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}

function SettingsTab({ settings, data, isOwner, online, drill, onChanged, onApply }: { settings: CcSettings; data: Data; isOwner: boolean; online: boolean; drill: DrillFilters | null; onChanged: () => void; onApply: (f: DrillFilters, name: string) => void }) {
  const { t } = useTranslation(CASH_CONVERSION_NS);
  const { toast } = useToast();
  const [enabled, setEnabled] = useState(settings.digest_enabled);
  const [lang, setLang] = useState<'en' | 'fa'>(settings.digest_lang);
  const [emails, setEmails] = useState((data.recipients ?? []).filter((r) => !r.unsubscribed_at).map((r) => r.email).join('\n'));
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const unsub = (data.recipients ?? []).filter((r) => r.unsubscribed_at);
  const parse = () => emails.split(/[\n,;]+/).map((e) => e.trim()).filter(Boolean);
  return (
    <>
      <section aria-labelledby="cc-dg" className="space-y-3">
        <h2 id="cc-dg" className="text-lg font-semibold text-text-primary">{t('settings.digestTitle')}</h2>
        <p className="text-xs text-text-secondary">{t('settings.digestDesc')} {t('settings.timezone', { tz: settings.timezone })}</p>
        {!isOwner ? <p className="text-sm text-text-secondary">{t('settings.ownerOnly')}</p> : (
          <div className="max-w-xl space-y-3">
            <label className="flex items-center gap-2 text-sm text-text-primary"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> {t('settings.enabled')}</label>
            <div><label htmlFor="cc-rcp" className="block text-sm text-text-primary">{t('settings.recipients')}</label><textarea id="cc-rcp" rows={4} className={input} dir="ltr" value={emails} onChange={(e) => setEmails(e.target.value)} /></div>
            {unsub.length > 0 && <p className="text-xs text-text-secondary" dir="ltr">{unsub.map((r) => `${r.email} ${t('settings.unsubscribed')}`).join(', ')}</p>}
            <div><label htmlFor="cc-lang" className="block text-sm text-text-primary">{t('settings.language')}</label><select id="cc-lang" className={input} value={lang} onChange={(e) => setLang(e.target.value === 'fa' ? 'fa' : 'en')}><option value="en">{t('lang.en')}</option><option value="fa">{t('lang.fa')}</option></select></div>
            <Button disabled={busy || !online} onClick={async () => { setBusy(true); try { await saveDigest(enabled, parse(), lang); toast(t('settings.saved'), 'success'); onChanged(); } catch { toast(t('errors.action'), 'error'); } finally { setBusy(false); } }}>{busy ? t('settings.saving') : t('settings.save')}</Button>
          </div>
        )}
      </section>

      <section aria-labelledby="cc-views" className="space-y-3">
        <h2 id="cc-views" className="text-lg font-semibold text-text-primary">{t('settings.viewsTitle')}</h2>
        {(data.views ?? []).length === 0 ? <p className="text-sm text-text-secondary">{t('settings.viewNone')}</p> : (
          <ul className="space-y-2">{(data.views ?? []).map((v) => (
            <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-2 text-sm text-text-primary">
              <span>{v.name}</span>
              <span className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => onApply(v.filters, v.name)}>{t('settings.viewApply')}</Button>
                <Button size="sm" variant="secondary" disabled={!online} onClick={async () => { try { await deleteView(v.id); onChanged(); } catch { toast(t('errors.action'), 'error'); } }}>{t('settings.viewDelete')}</Button>
              </span>
            </li>))}</ul>
        )}
        {drill ? (
          <div className="flex max-w-xl flex-wrap items-end gap-2">
            <div className="min-w-[200px] flex-1"><label htmlFor="cc-vn" className="block text-sm text-text-primary">{t('settings.viewName')}</label><input id="cc-vn" className={input} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></div>
            <Button disabled={!name.trim() || !online} onClick={async () => { try { await saveView(name.trim(), drill); toast(t('settings.viewSaved'), 'success'); setName(''); onChanged(); } catch { toast(t('errors.action'), 'error'); } }}>{t('settings.viewSave')}</Button>
          </div>
        ) : <p className="text-xs text-text-secondary">{t('settings.viewNeedsFilter')}</p>}
      </section>
    </>
  );
}

function DrillPanel({ filters, label, payers, online, onClose }: { filters: DrillFilters; label: string; payers: PayerRow[]; online: boolean; onClose: () => void }) {
  const { t } = useTranslation(CASH_CONVERSION_NS);
  const { toast } = useToast();
  const [rows, setRows] = useState<InvoiceListRow[] | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [exporting, setExporting] = useState(false);
  const key = JSON.stringify(filters);

  useEffect(() => {
    let alive = true;
    setState('loading');
    fetchInvoiceList(filters, 200, 0).then((r) => { if (alive) { setRows(r); setState('ready'); } }).catch(() => { if (alive) setState('error'); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const payerMap = useMemo(() => new Map(payers.map((p) => [p.payer_key, p])), [payers]);
  const expected = (r: InvoiceListRow): string => {
    const p = payerMap.get(r.payer_key);
    if (!p || p.hidden_reason || p.median_days === null || !p.confidence) return t('drill.unknown');
    return `${formatDate(addDays(r.sent_date, Math.round(p.median_days)))} (${t('drill.confidence', { level: t(`confidence.${p.confidence}`) })})`;
  };
  const exportCsv = async () => {
    setExporting(true);
    try {
      const all = await fetchInvoiceList(filters, 2000, 0);
      const blob = new Blob([invoiceListToCsv(all)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `cash-conversion-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
      URL.revokeObjectURL(url);
      const totalRows = all[0]?.total_rows ?? 0;
      toast(totalRows > all.length ? t('drill.exportedPartial', { n: formatNumber(all.length) }) : t('drill.exported'), 'success');
    } catch { toast(t('errors.export'), 'error'); } finally { setExporting(false); }
  };

  return (
    <section aria-labelledby="cc-drill" className="space-y-3 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="cc-drill" className="text-lg font-semibold text-text-primary">{t('drill.title')}: {label}</h2>
        <span className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={!online || exporting || state !== 'ready' || !rows || rows.length === 0} onClick={() => void exportCsv()}><Download className="h-4 w-4" aria-hidden="true" /> {exporting ? t('drill.exporting') : t('drill.export')}</Button>
          <Button size="sm" variant="secondary" onClick={onClose}>{t('drill.clear')}</Button>
        </span>
      </div>
      {state === 'loading' && <div className="flex justify-center py-6" role="status" aria-live="polite"><MiniLoader size={20} /><span className="sr-only">{t('loading')}</span></div>}
      {state === 'error' && <p role="alert" className="text-sm text-text-primary">{t('errors.load')}</p>}
      {state === 'ready' && rows && (rows.length === 0 ? <p className="text-sm text-text-secondary">{t('drill.empty')}</p> : (
        <>
          <p className="text-xs text-text-secondary" role="status">{t('drill.showing', { shown: formatNumber(rows.length), total: formatNumber(rows[0]?.total_rows ?? rows.length) })}</p>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[860px] border-collapse text-sm">
              <caption className="sr-only">{t('drill.title')}</caption>
              <thead><tr>{(['invoice', 'customer', 'sent', 'due', 'total', 'paid', 'balance', 'age', 'state', 'expected'] as const).map((k) => <th key={k} scope="col" className={th}>{t(`drill.${k}`)}</th>)}</tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.invoice_id} className="border-t border-border">
                  <td className={td}>{r.invoice_number ?? '—'}</td><td className={td}>{r.customer_name}</td><td className={td}>{formatDate(r.sent_date)}</td>
                  <td className={td}>{r.due_date ? formatDate(r.due_date) : t('drill.noDue')}</td>
                  <td className={td}>{cents(r.total_cents)}</td><td className={td}>{cents(r.paid_cents)}</td><td className={td}>{cents(r.balance_cents)}</td>
                  <td className={td}>{formatNumber(r.age_days)}</td><td className={td}>{r.ap_state ?? '—'}</td><td className={`${td} text-text-secondary`}>{expected(r)}</td>
                </tr>))}</tbody>
            </table>
          </div>
        </>
      ))}
    </section>
  );
}
