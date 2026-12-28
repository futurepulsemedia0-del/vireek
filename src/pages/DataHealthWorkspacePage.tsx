/** Data quality and sync health — /dashboard/data-quality. Real account data only. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, ChevronRight, Loader2 } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardNav';
import { FreshnessBadge } from '@/components/trust/FreshnessBadge';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { trackEvent } from '@/lib/analytics';
import { useFreshness } from '@/hooks/useFreshness';
import { useSystemHealth } from '@/hooks/useSystemHealth';
import { applyFix, buildDataHealth } from '@/lib/dataQualityApi';
import { applyBulkWithUndo } from '@/lib/dataQualityUndo';
import { downloadCsv, issuesToCsv } from '@/lib/dataQualityExport';
import { mergeFixes, type DataHealth, type DqCheck, type DqFix, type DqIssue } from '@/lib/dataQuality';
import { gradeTone } from '@/lib/dataQualityUi';
import { DismissedList, DismissForm, isDismissed, useDismissals } from '@/components/DataQualityDismissals';
import { DataAnomaliesPanel } from '@/components/DataAnomaliesPanel';
import { DataReconciliationPanel } from '@/components/DataReconciliationPanel';
import { DataWeeklyReport, useSnapshot } from '@/components/DataWeeklyReport';
import { localizeCheck } from '@/lib/systemHealthFa';

const EN = {
  title: 'Data quality and sync health', numbers: 'Numbers', inbox: 'Inbox', sources: 'Sources', anomalies: 'Anomalies', recon: 'Reconciliation', weekly: 'Weekly report',
  score: 'Data health score', trust: 'Trust this number', rule: 'Weight {w} in the health score. Areas with no records are left out.', none: 'Nothing to judge yet',
  impact: 'Impact', cause: 'What was found', records: '{n} records affected', sample: 'Showing {s} of {n}.', fix: 'Fix', fixAll: 'Fix {n} automatically',
  link: 'Copy preference link', equip: 'Link to latest job', empty: 'No open issues', pick: 'Choose an issue to see its impact and fix.',
  summary: '{ok} healthy · {warn} need attention · {bad} broken · {off} not set up', checked: 'Checked {t}',
  loadErr: 'Could not scan your data.', srcErr: 'Could not check your connections.', retry: 'Try again', denied: 'Ask the account owner for billing access.',
  truncated: 'Large account: only the most recent records were scanned.', fixed: 'Fixed.', fixErr: 'Could not apply that fix.', dup: 'That value belongs to another customer.',
  copied: 'Preference link copied.', offline: 'You are offline. The last values are shown.', measured: 'Measured', undo: 'Undo last bulk fix', undone: '{a} restored · {d} left unchanged', export: 'Export CSV', confirm: 'Apply {n} fixes? This cannot be undone.', yes: 'Apply', no: 'Cancel', bulk: 'Fixed {a} · {d} duplicates skipped · {f} failed',
  high: 'High', medium: 'Medium', low: 'Low', green: 'Healthy', amber: 'Needs attention', red: 'Broken', off: 'Not set up',
  contact: 'Customer contact details', equipment: 'Equipment matching', costing: 'Job costing', consent: 'Messaging consent', reality: 'Operational reality',
};
type Key = keyof typeof EN;
const FA: Record<Key, string> = {
  title: 'کیفیت داده و سلامت همگام‌سازی', numbers: 'اعداد', inbox: 'صندوق مشکلات', sources: 'منابع', anomalies: 'ناهنجاری‌ها', recon: 'تطبیق', weekly: 'گزارش هفتگی',
  score: 'امتیاز سلامت داده', trust: 'اعتماد به این عدد', rule: 'وزن {w} در امتیاز سلامت. بخش‌های بدون رکورد حساب نمی‌شوند.', none: 'هنوز چیزی برای سنجش نیست',
  impact: 'اثر', cause: 'یافته', records: '{n} رکورد درگیر', sample: 'نمایش {s} از {n}.', fix: 'رفع', fixAll: 'رفع خودکار {n} مورد',
  link: 'کپی لینک تنظیمات', equip: 'اتصال به آخرین کار', empty: 'مشکل بازی نیست', pick: 'یک مشکل را انتخاب کنید تا اثر و راه رفع آن را ببینید.',
  summary: '{ok} سالم · {warn} نیازمند توجه · {bad} خراب · {off} راه‌اندازی‌نشده', checked: 'بررسی در {t}',
  loadErr: 'بررسی داده‌ها انجام نشد.', srcErr: 'بررسی اتصال‌ها انجام نشد.', retry: 'تلاش دوباره', denied: 'از مالک حساب دسترسی مالی بگیرید.',
  truncated: 'حساب بزرگ است: فقط رکوردهای اخیر بررسی شدند.', fixed: 'رفع شد.', fixErr: 'رفع انجام نشد.', dup: 'این مقدار متعلق به مشتری دیگری است.',
  copied: 'لینک تنظیمات کپی شد.', offline: 'آفلاین هستید؛ آخرین مقادیر نمایش داده می‌شود.', measured: 'اندازه‌گیری‌شده', undo: 'برگرداندن آخرین رفع دسته‌ای', undone: '{a} برگشت · {d} بدون تغییر ماند', export: 'خروجی CSV', confirm: '{n} مورد اعمال شود؟ قابل بازگشت نیست.', yes: 'اعمال', no: 'انصراف', bulk: '{a} رفع شد · {d} تکراری رد شد · {f} ناموفق',
  high: 'زیاد', medium: 'متوسط', low: 'کم', green: 'سالم', amber: 'نیازمند توجه', red: 'خراب', off: 'راه‌اندازی‌نشده',
  contact: 'اطلاعات تماس مشتری', equipment: 'تطبیق تجهیزات', costing: 'هزینه‌ی کارها', consent: 'رضایت پیام', reality: 'واقعیت عملیاتی',
};
const FA_CHECK: Record<DqCheck['kind'], [string, string]> = {
  missing_phone: ['مشتریان بدون تلفن', 'تأیید نوبت، پیامک زمان رسیدن و تماس مجدد ممکن نیست.'],
  missing_address: ['مشتریان بدون نشانی', 'اعزام، مسیریابی و سابقه‌ی ملک به نشانی وابسته است.'],
  missing_email: ['مشتریان بدون ایمیل', 'ارسال فاکتور، رسید و پیش‌فاکتور با ایمیل ممکن نیست.'],
  unmatched_equipment: ['تجهیزات متصل‌نشده', 'سابقه‌ی سرویس تجهیزات ناقص می‌ماند.'],
  job_without_cost: ['کارهای تمام‌شده بدون هزینه', 'سود این کارها قابل اتکا نیست.'],
  no_consent: ['مشتریان بدون ثبت رضایت', 'ارسال پیام بازاریابی به آن‌ها پشتوانه‌ای ندارد.'],
};
const detailFa = (text: string | null) => text
  ?.replace(/^Found on file: /, 'در پرونده پیدا شد: ')
  .replace(/^Send them their preference link.*$/, 'لینک تنظیمات را بفرستید؛ رضایت فقط با انتخاب خود مشتری ثبت می‌شود.') ?? null;
const TONE = { high: 'text-danger', medium: 'text-warning', low: 'text-text-secondary', green: 'text-success', amber: 'text-warning', red: 'text-danger', off: 'text-text-muted' };
const TABS = ['numbers', 'inbox', 'sources', 'anomalies', 'recon', 'weekly'] as const;
const CARD = 'rounded-xl border border-border bg-bg-secondary p-4';
const BTN = 'focus-ring inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent disabled:opacity-50';

export function DataHealthWorkspacePage() {
  const { isOwner, permissions } = useAuth();
  const canView = isOwner || permissions.can_view_billing;
  const { toast } = useToast();
  const { i18n } = useTranslation();
  const fa = i18n.language?.startsWith('fa') ?? false;
  const t = (k: Key, v: Record<string, string | number> = {}) => Object.entries(v).reduce((s, [a, b]) => s.replace(`{${a}}`, String(b)), (fa ? FA : EN)[k]);
  const title = (c: DqCheck) => (fa ? FA_CHECK[c.kind][0] : c.title);

  const [tab, setTab] = useState<(typeof TABS)[number]>('numbers');
  const [health, setHealth] = useState<DataHealth | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<DqFix[] | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => { window.removeEventListener('online', sync); window.removeEventListener('offline', sync); };
  }, []);
  const [selected, setSelected] = useState<string | null>(null);
  const seq = useRef(0);
  const [undo, setUndo] = useState<(() => Promise<{ reverted: number; skipped: number }>) | null>(null);
  const rawSys = useSystemHealth(canView);
  const sys = { ...rawSys, checks: rawSys.checks.map((c) => localizeCheck(c, fa)) };
  useSnapshot(health);
  const dismissals = useDismissals(canView);

  const load = useCallback(async () => {
    const id = ++seq.current;
    setFailed(false);
    try {
      let timer: number | undefined;
      const next = await Promise.race([
        buildDataHealth(),
        new Promise<never>((_, reject) => { timer = window.setTimeout(() => reject(new Error('timeout')), 10_000); }),
      ]).finally(() => window.clearTimeout(timer));
      if (id === seq.current) setHealth(next);
    } catch (e) {
      if (id === seq.current) setFailed(true);
      throw e;
    }
  }, []);
  const fresh = useFreshness({ refresh: load, enabled: canView && !busy });
  const { markUpdated } = fresh;
  const reload = useCallback(() => load().then(markUpdated).catch(() => undefined), [load, markUpdated]);
  useEffect(() => { if (canView) void reload(); }, [canView, reload]);

  useEffect(() => { if (canView) trackEvent('dq_viewed', { tab }); }, [canView, tab]);

  const fixOne = async (issue: DqIssue) => {
    if (!issue.fix || issue.fix.type === 'open') return;
    trackEvent('dq_primary_action_started', { issue_kind: issue.fix.type });
    setBusy(true);
    try {
      const r = await applyFix(issue.fix);
      trackEvent(r.ok ? 'dq_primary_action_completed' : 'dq_primary_action_failed', { issue_kind: issue.fix.type });
      if (!r.ok) toast(t(r.reason === 'duplicate' ? 'dup' : 'fixErr'), 'error');
      else if (issue.fix.type === 'consent_link') {
        const link = r.link ?? '';
        const ok = await navigator.clipboard.writeText(link).then(() => true, () => false);
        toast(ok ? t('copied') : link, ok ? 'success' : 'info');
      } else { toast(t('fixed'), 'success'); await reload(); }
    } catch {
      trackEvent('dq_primary_action_failed', { issue_kind: issue.fix.type });
      toast(t('fixErr'), 'error');
    } finally { setBusy(false); }
  };
  const fixMany = async (fixes: DqFix[]) => {
    trackEvent('dq_bulk_action_started', { item_count: fixes.length });
    setBusy(true);
    try {
      const { summary: s, undo: revert } = await applyBulkWithUndo(fixes);
      setUndo(s.applied ? () => revert : null);
      trackEvent('dq_bulk_action_completed', { item_count: s.applied });
      toast(t('bulk', { a: s.applied, d: s.duplicates, f: s.failed }), s.failed ? 'error' : 'success');
    } catch { toast(t('fixErr'), 'error'); } finally { await reload(); setBusy(false); }
  };

  const undoBulk = async () => {
    if (!undo) return;
    setBusy(true);
    try {
      const r = await undo();
      trackEvent('dq_bulk_action_undone', { item_count: r.reverted });
      toast(t('undone', { a: r.reverted, d: r.skipped }), r.skipped ? 'info' : 'success');
      setUndo(null);
    } finally { await reload(); setBusy(false); }
  };
  const exportCsv = () => {
    trackEvent('dq_export_started', { format: 'csv' });
    downloadCsv('data-quality.csv', issuesToCsv(checks));
    trackEvent('dq_export_completed', { format: 'csv', row_count: checks.reduce((n, c) => n + c.issues.length, 0) });
  };

  const rank = { high: 0, medium: 1, low: 2 };
  const sorted = [...(health?.checks ?? [])].sort((a, b) => rank[a.severity] - rank[b.severity]);
  const checks = sorted.filter((c) => !isDismissed(c, dismissals.rows));
  const current = checks.find((c) => c.kind === selected);
  const all = mergeFixes(checks.flatMap((c) => c.bulkFixes));
  const broken = sys.checks.filter((c) => c.state === 'red' || c.state === 'amber');
  const count = (s: string) => sys.checks.filter((c) => c.state === s).length;
  const skeleton = <div className="h-32 animate-pulse rounded-xl bg-bg-tertiary motion-reduce:animate-none" />;
  const problem = (text: Key, retry: () => void) => (
    <div role="alert" className={CARD}><p className="text-sm text-danger">{t(text)}</p><button type="button" onClick={() => { trackEvent('dq_retry_clicked', { section: tab }); retry(); }} className={`${BTN} mt-2`}>{t('retry')}</button></div>
  );

  return (
    <DashboardLayout activeLabel="Data Quality">
      <div dir={fa ? 'rtl' : 'ltr'} className="mx-auto max-w-5xl px-4 py-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold text-text-primary">{t('title')}</h1>
          {canView && <FreshnessBadge lastUpdatedAt={fresh.lastUpdatedAt} now={fresh.now} decision={fresh.decision} refreshing={fresh.refreshing} onRefresh={() => { void fresh.refresh(); sys.refresh(); }} />}
        </div>
        {!canView ? <p className={CARD}>{t('denied')}</p> : (
          <>
            <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
              {TABS.map((k) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} id={`dq-${k}`} tabIndex={tab === k ? 0 : -1}
                  onKeyDown={(e) => {
                    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                    e.preventDefault();
                    const step = (e.key === 'ArrowRight') !== fa ? 1 : TABS.length - 1;
                    const next = TABS[(TABS.indexOf(k) + step) % TABS.length] ?? 'numbers';
                    setTab(next);
                    document.getElementById(`dq-${next}`)?.focus();
                  }} className={`focus-ring border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? 'border-accent text-text-primary' : 'border-transparent text-text-secondary'}`}>
                  {t(k)}{k === 'inbox' && checks.length + broken.length > 0 ? ` (${checks.length + broken.length})` : ''}
                </button>
              ))}
            </div>
            {!online && <p role="status" className="mb-3 rounded-lg bg-warning-subtle px-3 py-2 text-xs text-warning">{t('offline')}</p>}
            {pending && (
              <div role="alertdialog" aria-label={t('confirm', { n: pending.length })} className={`${CARD} mb-3 flex flex-wrap items-center gap-2`}>
                <p className="me-auto text-sm text-text-primary">{t('confirm', { n: pending.length })}</p>
                <button type="button" disabled={busy || !online} onClick={() => { const fixes = pending; setPending(null); void fixMany(fixes); }} className={BTN}>{t('yes')}</button>
                <button type="button" onClick={() => setPending(null)} className="focus-ring rounded-lg border border-border px-3 py-1.5 text-xs">{t('no')}</button>
              </div>
            )}
            {health?.truncated && <p className="mb-3 rounded-lg bg-warning-subtle px-3 py-2 text-xs text-warning">{t('truncated')}</p>}

            {(tab === 'numbers' || tab === 'inbox') && !health && (failed ? problem('loadErr', () => void reload()) : skeleton)}

            {tab === 'numbers' && health && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className={CARD}>
                  <p className="text-xs text-text-secondary">{t('score')} · {t('measured')}</p>
                  <p className={`mt-1 text-4xl font-semibold tabular-nums ${gradeTone(health.grade)}`}>{health.score}</p>
                </div>
                {health.dimensions.map((d) => (
                  <div key={d.dimension} className={CARD}>
                    <p className="text-xs text-text-secondary">{t(d.dimension)}</p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums text-text-primary">{d.pct === null ? '—' : `${d.pct}%`}</p>
                    {d.pct === null && <p className="text-xs text-text-muted">{t('none')}</p>}
                    <details className="mt-2 text-xs text-text-secondary" onToggle={(e) => { if (e.currentTarget.open) trackEvent('dq_lineage_opened', { metric_id: d.dimension }); }}>
                      <summary className="focus-ring cursor-pointer">{t('trust')}</summary>
                      <p className="mt-1">{t('rule', { w: d.weight })}</p>
                      {d.dimension === 'reality' && <Link to="/dashboard/reality" className="underline">Business Reality</Link>}
                    </details>
                  </div>
                ))}
              </div>
            )}

            {tab === 'inbox' && health && (
              <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    {undo && <button type="button" disabled={busy || !online} onClick={() => void undoBulk()} className={BTN}>{t('undo')}</button>}
                    {checks.length > 0 && <button type="button" onClick={exportCsv} className="focus-ring rounded-lg border border-border px-3 py-1.5 text-xs">{t('export')}</button>}
                  </div>
                  {all.length > 0 && <button type="button" disabled={busy} onClick={() => setPending(all)} className={BTN}>{busy && <Loader2 size={12} className="animate-spin" />}{t('fixAll', { n: all.length })}</button>}
                  {broken.map((c) => (
                    <Link key={c.id} to={c.fix?.href ?? '/dashboard/integrations'} className={`focus-ring block ${CARD}`}>
                      <span className={`text-xs font-medium ${TONE[c.state]}`}>{t(c.state)}</span>
                      <span className="block text-sm text-text-primary">{c.label}: {c.summary}</span>
                    </Link>
                  ))}
                  {checks.map((c) => (
                    <button key={c.kind} type="button" aria-pressed={selected === c.kind} onClick={() => setSelected(c.kind)} className={`focus-ring flex w-full items-center gap-2 text-start ${CARD} ${selected === c.kind ? 'border-accent' : ''}`}>
                      <span className="min-w-0 flex-1">
                        <span className={`text-xs font-medium ${TONE[c.severity]}`}>{t(c.severity)}</span>
                        <span className="block text-sm text-text-primary">{title(c)}</span>
                        <span className="text-xs text-text-secondary">{t('records', { n: c.count })}</span>
                      </span>
                      <ChevronRight size={16} className="text-text-muted rtl:rotate-180" />
                    </button>
                  ))}
                  <DismissedList checks={sorted} api={dismissals} fa={fa} label={title} />
                  {checks.length + broken.length === 0 && sys.status === 'ready' && <p className={CARD}><CheckCircle2 size={16} className="me-2 inline text-success" />{t('empty')}</p>}
                </div>
                <div className={`${CARD} self-start`} aria-live="polite">
                  {!current ? <p className="text-sm text-text-secondary">{t('pick')}</p> : (
                    <>
                      <h2 className="text-base font-semibold text-text-primary">{title(current)}</h2>
                      <p className="mt-3 text-xs font-medium text-text-muted">{t('impact')}</p>
                      <p className="text-sm text-text-secondary">{fa ? FA_CHECK[current.kind][1] : current.why}</p>
                      <p className="mt-3 text-xs font-medium text-text-muted">{t('cause')}</p>
                      <p className="text-sm text-text-secondary">{t('records', { n: current.count })}</p>
                      {current.fixable > 0 && <button type="button" disabled={busy} onClick={() => setPending(current.bulkFixes)} className={`${BTN} mt-3`}>{t('fixAll', { n: current.fixable })}</button>}
                      <DismissForm key={current.kind} check={current} api={dismissals} fa={fa} />
                      <ul className="mt-3 divide-y divide-border">
                        {current.issues.map((i) => (
                          <li key={i.id} className="flex items-center gap-2 py-2">
                            <span className="min-w-0 flex-1"><span className="block truncate text-sm text-text-primary">{i.label}</span><span className="block truncate text-xs text-text-secondary">{fa ? detailFa(i.detail) : i.detail}</span></span>
                            {i.fix?.type === 'open' ? <Link to={i.fix.href} onClick={() => trackEvent('dq_record_opened', { record_kind: current.kind })} className="focus-ring text-xs text-accent underline">{i.fix.label}</Link>
                              : i.fix && <button type="button" disabled={busy} onClick={() => void fixOne(i)} className={BTN}>{t(i.fix.type === 'consent_link' ? 'link' : i.fix.type === 'link_equipment' ? 'equip' : 'fix')}</button>}
                          </li>
                        ))}
                      </ul>
                      {current.count > current.issues.length && <p className="text-xs text-text-muted">{t('sample', { s: current.issues.length, n: current.count })}</p>}
                    </>
                  )}
                </div>
              </div>
            )}

            {tab === 'anomalies' && <DataAnomaliesPanel fa={fa} />}
            {tab === 'recon' && <DataReconciliationPanel fa={fa} />}
            {tab === 'weekly' && <DataWeeklyReport fa={fa} labels={(k) => (fa ? FA_CHECK[k as DqCheck['kind']]?.[0] : sorted.find((c) => c.kind === k)?.title) ?? k.replace(/_/g, ' ')} />}

            {tab === 'sources' && (sys.status === 'error' ? problem('srcErr', sys.refresh) : sys.status === 'loading' ? skeleton : (
              <>
                <p className="mb-3 text-sm text-text-secondary">
                  {t('summary', { ok: count('green'), warn: count('amber'), bad: count('red'), off: count('off') })}
                  {sys.checkedAt && ` · ${t('checked', { t: sys.checkedAt.toLocaleTimeString(i18n.language) })}`}
                </p>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {sys.checks.map((c) => (
                    <li key={c.id} className={CARD}>
                      <div className="flex justify-between gap-2"><span className="text-sm font-semibold text-text-primary">{c.label}</span><span className={`text-xs font-medium ${TONE[c.state]}`}>{t(c.state)}</span></div>
                      <p className="mt-1 text-xs text-text-secondary">{c.summary}</p>
                      {c.fix && <Link to={c.fix.href} className="focus-ring mt-2 inline-block text-xs text-accent underline">{c.fix.label}</Link>}
                    </li>
                  ))}
                </ul>
              </>
            ))}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
