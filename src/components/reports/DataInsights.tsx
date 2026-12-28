import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { fetchReportRows } from '@/lib/reportBuilder';
import { findInsights, MEASURE_AFTER_DAYS, type Finding, type RuleId } from '@/lib/actionInsights';

interface Action { rule_id: RuleId; status: 'applied' | 'dismissed'; baseline: number | null; acted_at: string }

const TEXT: Record<RuleId, { to: string; title: [string, string]; metric: [string, string] }> = {
  overdue: { to: '/dashboard/reports', title: ['Follow up on old unpaid invoices', 'پیگیری فاکتورهای قدیمیِ پرداخت‌نشده'], metric: ['Unpaid invoices on jobs older than 30 days', 'فاکتورهای پرداخت‌نشده‌ی کارهای قدیمی‌تر از ۳۰ روز'] },
  weekend: { to: '/dashboard/analytics', title: ['Weekend calls book less often', 'تماس‌های آخر هفته کمتر رزرو می‌شوند'], metric: ['Booking gap vs weekdays', 'فاصله‌ی رزرو با روزهای کاری'] },
  rework: { to: '/dashboard/reports', title: ['Reduce rework', 'کاهش دوباره‌کاری'], metric: ['Jobs flagged as rework', 'کارهای ثبت‌شده به‌عنوان دوباره‌کاری'] },
};

export function DataInsights() {
  const { i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const tx = (en: string, f: string) => (fa ? f : en);
  const { profile, teamMember, isOwner, permissions } = useAuth();
  const ownerId = isOwner ? profile?.id : teamMember?.account_owner_id;
  const canAccess = isOwner || permissions.can_view_billing;
  const [tab, setTab] = useState<'open' | 'acted'>('open');
  const [findings, setFindings] = useState<Finding[] | null>(null);
  const [actions, setActions] = useState<Action[]>([]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!ownerId || !canAccess) return;
    setError(false);
    try {
      const [jobs, calls, saved, business] = await Promise.all([
        fetchReportRows('jobs', ownerId, '90d'), fetchReportRows('calls', ownerId, '90d'),
        supabase.from('insight_actions').select('rule_id,status,baseline,acted_at').eq('user_id', ownerId),
        supabase.from('business_profile').select('timezone').eq('user_id', ownerId).limit(1).maybeSingle(),
      ]);
      if (saved.error) throw saved.error;
      setActions((saved.data ?? []) as Action[]);
      setFindings(findInsights(jobs.rows, calls.rows, business.data?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone));
    } catch {
      setError(true);
    }
  }, [ownerId, canAccess]);
  useEffect(() => { void load(); }, [load]);

  const act = async (f: Finding, status: Action['status']) => {
    if (!ownerId) return;
    setBusy(true);
    const { error: failed } = await supabase.from('insight_actions')
      .upsert({ user_id: ownerId, rule_id: f.id, status, baseline: f.value, acted_at: new Date().toISOString() });
    if (failed) setError(true);
    else await load();
    setBusy(false);
  };

  if (!canAccess) return null;
  const pct = (v: number) => new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { style: 'percent', maximumFractionDigits: 1 }).format(v);
  const acted = new Map(actions.map((a) => [a.rule_id, a]));
  const list = (findings ?? []).filter((f) => (tab === 'open' ? f.open && !acted.has(f.id) : acted.has(f.id)));
  const button = 'focus-ring min-h-11 rounded-lg border border-border px-3 text-sm text-text-primary disabled:opacity-50';

  return (
    <section className="space-y-3" aria-busy={!findings && !error}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="me-auto text-base font-semibold text-text-primary">{tx('From your data (last 90 days)', 'از داده‌های شما (۹۰ روز اخیر)')}</h2>
        {(['open', 'acted'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={tab === k} className={`${button} ${tab === k ? 'border-accent' : ''}`} onClick={() => setTab(k)}>
            {k === 'open' ? tx('Open', 'باز') : tx('Acted on', 'اقدام‌شده')}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-text-primary">{tx('Something went wrong.', 'مشکلی پیش آمد.')} <button type="button" className={button} onClick={() => void load()}>{tx('Try again', 'تلاش دوباره')}</button></p>}
      {!findings && !error && <p className="text-sm text-text-secondary">{tx('Loading…', 'در حال بارگذاری…')}</p>}
      {findings && list.length === 0 && <p className="text-sm text-text-secondary">{tx('Nothing here right now.', 'فعلاً موردی نیست.')}</p>}
      {list.map((f) => {
        const a = acted.get(f.id);
        const days = a ? Math.floor((Date.now() - Date.parse(a.acted_at)) / 864e5) : 0;
        return (
          <article key={f.id} className="rounded-2xl border border-border bg-bg-secondary p-5 shadow-card dark:shadow-card-dark">
            <h3 className="text-sm font-semibold text-text-primary">{TEXT[f.id].title[fa ? 1 : 0]}</h3>
            <p className="mt-1 text-sm text-text-secondary">{TEXT[f.id].metric[fa ? 1 : 0]}: <strong>{pct(f.value)}</strong> ({tx('sample', 'نمونه')}: {f.sample.toLocaleString(fa ? 'fa-IR' : 'en-US')})</p>
            {!a ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <Link to={TEXT[f.id].to} className={`${button} inline-flex items-center`}>{tx('View data', 'دیدن داده‌ها')}</Link>
                <button type="button" disabled={busy} className={button} onClick={() => void act(f, 'applied')}>{tx('I acted on this', 'اقدام کردم')}</button>
                <button type="button" disabled={busy} className={button} onClick={() => void act(f, 'dismissed')}>{tx('Dismiss', 'رد کردن')}</button>
              </div>
            ) : (
              <p className="mt-2 text-xs text-text-muted">
                {a.status === 'dismissed' ? tx('Dismissed', 'رد شده')
                  : days < MEASURE_AFTER_DAYS || a.baseline === null ? tx(`Too early to measure (needs ${MEASURE_AFTER_DAYS} days).`, `برای سنجش زود است (${MEASURE_AFTER_DAYS} روز لازم است).`)
                  : `${tx('Then', 'آن زمان')} ${pct(a.baseline)} → ${tx('now', 'اکنون')} ${pct(f.value)}. ${tx('A change, not proof of cause.', 'این تغییر، اثبات علت نیست.')}`}
              </p>
            )}
          </article>
        );
      })}
    </section>
  );
}
