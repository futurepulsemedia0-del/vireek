import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { trackEvent } from '@/lib/analytics';
import { useToast } from '@/contexts/ToastContext';
import { evaluateAnomaly, WEEK_MS, type Anomaly } from '@/lib/dataAnomalies';

const TABLES = ['jobs', 'leads'] as const;

async function loadAnomaly(table: (typeof TABLES)[number], now: number): Promise<Anomaly> {
  const weeks = await Promise.all([0, 1, 2, 3, 4].map(async (i) => {
    const { count, error } = await supabase.from(table).select('id', { count: 'exact', head: true })
      .gte('created_at', new Date(now - (i + 1) * WEEK_MS).toISOString())
      .lt('created_at', new Date(now - i * WEEK_MS).toISOString());
    if (error || count === null) throw error ?? new Error('No count');
    return count;
  }));
  return evaluateAnomaly(weeks);
}

const TEXT = {
  en: { jobs: 'Jobs created', leads: 'Leads received', rule: 'Last 7 days compared with the average of the 4 weeks before.', up: 'Higher than usual', down: 'Lower than usual', normal: 'Normal', insufficient: 'Not enough history', avg: 'Usual', hint: 'Hypothesis, not a fact: possible reasons include holidays or imports. Check before acting.', fail: 'Could not load trends.', retry: 'Try again', reason: 'Reason (at least 3 characters)', dismiss: 'Dismiss for 7 days', dismissed: 'Dismissed', saveFail: 'Could not save.' },
  fa: { jobs: 'کارهای ثبت‌شده', leads: 'سرنخ‌های دریافتی', rule: '۷ روز اخیر در مقایسه با میانگین ۴ هفته‌ی قبل.', up: 'بیشتر از معمول', down: 'کمتر از معمول', normal: 'عادی', insufficient: 'سابقه کافی نیست', avg: 'معمول', hint: 'فرضیه، نه واقعیت: دلیل ممکن است تعطیلات یا ورود دسته‌ای داده باشد. پیش از اقدام بررسی کنید.', fail: 'روندها بارگذاری نشد.', retry: 'تلاش دوباره', reason: 'دلیل (حداقل ۳ نویسه)', dismiss: 'نادیده‌گرفتن برای ۷ روز', dismissed: 'نادیده‌گرفته‌شد', saveFail: 'ذخیره نشد.' },
};

export function DataAnomaliesPanel({ fa }: { fa: boolean }) {
  const t = TEXT[fa ? 'fa' : 'en'];
  const [rows, setRows] = useState<Anomaly[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { toast } = useToast();
  const [hidden, setHidden] = useState<string[]>([]);
  const [reason, setReason] = useState<Record<string, string>>({});
  const loadHidden = useCallback(async () => {
    const { data } = await supabase.from('data_quality_dismissals').select('check_kind')
      .like('check_kind', 'anomaly_%').gte('dismissed_at', new Date(Date.now() - WEEK_MS).toISOString());
    setHidden((data ?? []).map((d: { check_kind: string }) => d.check_kind));
  }, []);
  useEffect(() => { void loadHidden(); }, [loadHidden]);
  const dismiss = async (kind: string, count: number, text: string) => {
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase.from('data_quality_dismissals').upsert(
      { check_kind: kind, reason: text, affected_count: count, dismissed_by: auth.user?.id, dismissed_at: new Date().toISOString() },
      { onConflict: 'account_owner_id,check_kind' });
    if (error) { toast(t.saveFail, 'error'); return; }
    trackEvent('dq_anomaly_dismissed', { kind });
    await loadHidden();
  };
  const load = useCallback(async () => {
    setFailed(false);
    setRows(null);
    try {
      const now = Date.now();
      const next = await Promise.all(TABLES.map((table) => loadAnomaly(table, now)));
      next.forEach((r, i) => { if (r.state === 'up' || r.state === 'down') trackEvent('dq_anomaly_viewed', { kind: `anomaly_${TABLES[i]}` }); });
      setRows(next);
    } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (failed) return <div role="alert" className="text-sm text-danger">{t.fail} <button type="button" onClick={() => void load()} className="focus-ring underline">{t.retry}</button></div>;
  if (!rows) return <div className="h-32 animate-pulse rounded-xl bg-bg-tertiary motion-reduce:animate-none" />;

  return (
    <>
      <p className="mb-3 text-sm text-text-secondary">{t.rule}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {rows.map((r, i) => {
          const kind = `anomaly_${TABLES[i]}`;
          const isHidden = hidden.includes(kind);
          const flagged = !isHidden && (r.state === 'up' || r.state === 'down');
          const text = (reason[kind] ?? '').trim();
          return (
            <div key={TABLES[i]} className="rounded-xl border border-border bg-bg-secondary p-4">
              <p className="text-xs text-text-secondary">{t[TABLES[i]]}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-text-primary">{r.current}{r.pct !== null && <span dir="ltr" className="ms-2 text-sm text-text-secondary">{r.pct > 0 ? '+' : ''}{r.pct}%</span>}</p>
              <p className={`text-xs font-medium ${flagged ? 'text-warning' : 'text-text-secondary'}`}>{isHidden ? t.dismissed : t[r.state]}</p>
              {r.state !== 'insufficient' && <p className="text-xs text-text-muted">{t.avg}: {Math.round(r.baseline * 10) / 10}</p>}
              {flagged && (
                <>
                  <p className="mt-2 text-xs text-text-secondary">{t.hint}</p>
                  <input value={reason[kind] ?? ''} onChange={(e) => setReason({ ...reason, [kind]: e.target.value })} maxLength={500} aria-label={t.reason} placeholder={t.reason} className="focus-ring mt-2 w-full rounded-lg border border-border bg-bg-primary p-2 text-xs text-text-primary" />
                  <button type="button" disabled={text.length < 3} onClick={() => void dismiss(kind, r.current, text)} className="focus-ring mt-2 rounded-lg border border-border px-3 py-1.5 text-xs disabled:opacity-50">{t.dismiss}</button>
                </>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
