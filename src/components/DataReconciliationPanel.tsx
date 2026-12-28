/** Open conflicts between Vireek and connected accounting (Xero, Zoho Books, NetSuite). Resolved on the accounting page. */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { listConflicts, listRuns, syncNow, type AcctRun } from '@/lib/accounting';
import { trackEvent } from '@/lib/analytics';
import { useToast } from '@/contexts/ToastContext';
import { summarizeRuns } from '@/lib/syncHistory';

interface Row { id: string; provider: string; status: string; company_name: string | null; last_synced_at: string | null; conflicts: number; runs: AcctRun[] }

const NAMES: Record<string, string> = { xero: 'Xero', zoho_books: 'Zoho Books', netsuite: 'NetSuite' };
const TEXT = {
  en: { none: 'No accounting connection is visible to you. Connect one, or ask for accounting access.', open: 'Open accounting', conflicts: 'Open conflicts: {n}', clear: 'No open conflicts', last: 'Last sync: {t}', never: 'Never synced', connected: 'Connected', error: 'Sync error', disconnected: 'Disconnected', resolve: 'Review', fail: 'Could not load reconciliation.', retry: 'Try again', sync: 'Sync now', started: 'Sync started. Refresh in a moment.', syncFail: 'Could not start the sync.', ok: 'Within 24h SLA', late: 'Behind 24h SLA', failures: '{f} of the last {n} runs failed', history: 'Recent runs', success: 'Success', partial: 'Partial', failed: 'Failed', running: 'Running' },
  fa: { none: 'اتصال حسابداری قابل مشاهده‌ای ندارید. یکی را وصل کنید یا دسترسی حسابداری بگیرید.', open: 'رفتن به حسابداری', conflicts: 'مغایرت‌های باز: {n}', clear: 'مغایرت بازی نیست', last: 'آخرین همگام‌سازی: {t}', never: 'هنوز همگام نشده', connected: 'متصل', error: 'خطای همگام‌سازی', disconnected: 'قطع', resolve: 'بررسی', fail: 'تطبیق بارگذاری نشد.', retry: 'تلاش دوباره', sync: 'همگام‌سازی', started: 'همگام‌سازی شروع شد. کمی بعد تازه‌سازی کنید.', syncFail: 'همگام‌سازی شروع نشد.', ok: 'در محدوده‌ی SLA ۲۴ ساعته', late: 'عقب‌تر از SLA ۲۴ ساعته', failures: '{f} اجرا از {n} اجرای اخیر ناموفق بود', history: 'اجراهای اخیر', success: 'موفق', partial: 'ناقص', failed: 'ناموفق', running: 'در حال اجرا' },
};

export function DataReconciliationPanel({ fa }: { fa: boolean }) {
  const t = TEXT[fa ? 'fa' : 'en'];
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { toast } = useToast();
  const [syncing, setSyncing] = useState<string | null>(null);
  const load = useCallback(async () => {
    setFailed(false);
    setRows(null);
    try {
      const { data, error } = await supabase.from('acct_connections').select('id, provider, status, company_name, last_synced_at');
      if (error) throw error;
      const list = (data ?? []) as Omit<Row, 'conflicts' | 'runs'>[];
      setRows(await Promise.all(list.map(async (c) => {
        const [conflicts, runs] = await Promise.all([listConflicts(c.id), listRuns(c.id, 30)]);
        return { ...c, conflicts: conflicts.length, runs };
      })));
    } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const sync = async (r: Row) => {
    trackEvent('dq_sync_retry_clicked', { source_id: r.provider, status_before: r.status });
    setSyncing(r.id);
    try {
      await syncNow(r.id);
      toast(t.started, 'success');
      await load();
    } catch { toast(t.syncFail, 'error'); } finally { setSyncing(null); }
  };

  if (failed) return <div role="alert" className="text-sm text-danger">{t.fail} <button type="button" onClick={() => void load()} className="focus-ring underline">{t.retry}</button></div>;
  if (!rows) return <div className="h-32 animate-pulse rounded-xl bg-bg-tertiary motion-reduce:animate-none" />;
  if (!rows.length) return <p className="text-sm text-text-secondary">{t.none} <Link to="/dashboard/accounting" className="focus-ring underline">{t.open}</Link></p>;

  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {rows.map((r) => (
        <li key={r.id} className="rounded-xl border border-border bg-bg-secondary p-4">
          <div className="flex justify-between gap-2">
            <span className="min-w-0 truncate text-sm font-semibold text-text-primary">{NAMES[r.provider] ?? r.provider}{r.company_name ? ` · ${r.company_name}` : ''}</span>
            <span className={`shrink-0 text-xs font-medium ${r.status === 'connected' ? 'text-success' : 'text-danger'}`}>{t[r.status as 'connected' | 'error' | 'disconnected'] ?? r.status}</span>
          </div>
          <p className={`mt-2 text-sm ${r.conflicts ? 'text-warning' : 'text-text-secondary'}`}>{r.conflicts ? t.conflicts.replace('{n}', r.conflicts >= 50 ? '50+' : String(r.conflicts)) : t.clear}</p>
          <p className="mt-1 text-xs text-text-muted">{r.last_synced_at ? t.last.replace('{t}', new Date(r.last_synced_at).toLocaleString(fa ? 'fa' : 'en')) : t.never}</p>
          {r.status !== 'disconnected' && (() => {
            const h = summarizeRuns(r.runs, r.last_synced_at, Date.now());
            return (
              <>
                <p className={`mt-1 text-xs font-medium ${h.late ? 'text-warning' : 'text-success'}`}>{h.late ? t.late : t.ok}</p>
                {h.total > 0 && (
                  <details className="mt-1 text-xs text-text-secondary">
                    <summary className="focus-ring cursor-pointer">{t.history} · {t.failures.replace('{f}', String(h.failed)).replace('{n}', String(h.total))}</summary>
                    <ul>{r.runs.slice(0, 8).map((run) => <li key={run.id} className="flex justify-between gap-2 py-0.5"><span>{new Date(run.started_at).toLocaleString(fa ? 'fa' : 'en')}</span><span>{t[run.status]}</span></li>)}</ul>
                  </details>
                )}
                <button type="button" disabled={syncing !== null} onClick={() => void sync(r)} className="focus-ring me-3 mt-2 rounded-lg border border-border px-3 py-1.5 text-xs disabled:opacity-50">{t.sync}</button>
              </>
            );
          })()}
          <Link to={`/dashboard/accounting/${r.provider}`} className="focus-ring mt-2 inline-block text-xs text-accent underline">{t.resolve}</Link>
        </li>
      ))}
    </ul>
  );
}
