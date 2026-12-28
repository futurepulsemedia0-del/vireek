import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { useCurrency } from '@/contexts/CurrencyContext';
import { DashboardLayout } from '@/components/DashboardNav';
import { fetchReportRows, formatMetricNumber, type RangePreset } from '@/lib/reportBuilder';
import { METRICS, type MetricData, type MetricDef } from '@/lib/reportMetrics';
import { MetricGoal } from '@/components/reports/MetricGoal';

const RANGES: [RangePreset, string, string][] = [['30d', '30 days', '۳۰ روز'], ['90d', '90 days', '۹۰ روز'], ['12m', '12 months', '۱۲ ماه']];

export function ReportsMetricsPage() {
  const { i18n } = useTranslation();
  const fa = i18n.language.startsWith('fa');
  const tx = (en: string, f: string) => (fa ? f : en);
  const { currency } = useCurrency();
  const { profile, teamMember, isOwner, permissions } = useAuth();
  const canAccess = isOwner || permissions.can_view_billing;
  const ownerId = isOwner ? profile?.id : teamMember?.account_owner_id;
  const [range, setRange] = useState<RangePreset>('30d');
  const [query, setQuery] = useState('');
  const [state, setState] = useState<{ data?: MetricData; truncated?: boolean; error?: boolean }>({});
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!ownerId || !canAccess) return;
    let live = true; // ignore a slow response after the range changes
    setState({});
    Promise.all([fetchReportRows('jobs', ownerId, range), fetchReportRows('calls', ownerId, range)])
      .then(([j, c]) => { if (live) setState({ data: { jobs: j.rows, calls: c.rows }, truncated: j.truncated || c.truncated }); })
      .catch(() => { if (live) setState({ error: true }); });
    return () => { live = false; };
  }, [ownerId, canAccess, range, attempt]);

  const show = (m: MetricDef) => {
    if (!state.data) return '…';
    const v = m.value(state.data);
    if (v === null) return '—';
    if (m.format === 'percent') return new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { style: 'percent', maximumFractionDigits: 1 }).format(v);
    return m.format === 'currency' ? formatMetricNumber(v, 'currency', currency) : v.toLocaleString(fa ? 'fa-IR' : 'en-US');
  };
  const q = query.trim().toLowerCase();
  const items = METRICS.filter((m) => !q || `${m.name.join(' ')} ${m.definition.join(' ')}`.toLowerCase().includes(q));
  const control = 'focus-ring min-h-11 rounded-lg border border-border bg-bg-secondary px-3 text-sm text-text-primary';

  return (
    <DashboardLayout activeLabel="Reports">
      {!canAccess ? (
        <p className="text-text-secondary">{tx('You need billing permission to see reports.', 'برای دیدن گزارش‌ها دسترسی صورت‌حساب لازم است.')}</p>
      ) : (
        <div className="space-y-4">
          <header>
            <h1 className="text-2xl font-semibold text-text-primary">{tx('Data catalog', 'فهرست داده‌ها')}</h1>
            <p className="text-sm text-text-secondary">{tx('One written definition for each number.', 'برای هر عدد یک تعریف مکتوب.')}</p>
          </header>
          <div className="flex flex-wrap gap-2">
            <input className={`${control} min-w-0 flex-1`} value={query} onChange={(e) => setQuery(e.target.value)}
              aria-label={tx('Search metrics', 'جست‌وجوی شاخص')} placeholder={tx('Search metrics', 'جست‌وجوی شاخص')} />
            <select className={control} value={range} onChange={(e) => setRange(e.target.value as RangePreset)} aria-label={tx('Period', 'دوره')}>
              {RANGES.map(([v, en, f]) => <option key={v} value={v}>{tx(en, f)}</option>)}
            </select>
          </div>
          {state.error && (
            <div role="alert" className="flex items-center gap-3 text-sm text-text-primary">
              {tx('Could not load data.', 'داده‌ها بارگذاری نشد.')}
              <button type="button" className={control} onClick={retry}>{tx('Try again', 'تلاش دوباره')}</button>
            </div>
          )}
          {state.truncated && <p role="status" className="text-sm text-text-secondary">{tx('Too many rows; choose a shorter period for complete numbers.', 'ردیف‌ها زیاد است؛ برای عدد کامل دوره‌ی کوتاه‌تری انتخاب کنید.')}</p>}
          {items.length === 0 && <p className="text-sm text-text-secondary">{tx('No metric matches.', 'شاخصی پیدا نشد.')}</p>}
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {items.map((m) => (
              <li key={m.id} className="rounded-2xl border border-border bg-bg-secondary p-5 shadow-card dark:shadow-card-dark">
                <h2 className="text-sm font-medium text-text-secondary">{m.name[fa ? 1 : 0]}</h2>
                <p className="mt-2 text-3xl font-bold tabular-nums text-text-primary">{state.error ? '—' : show(m)}</p>
                <p className="mt-2 text-xs text-text-muted">{m.definition[fa ? 1 : 0]}</p>
                <code className="mt-2 block break-words text-xs text-text-muted" dir="ltr">{m.formula}</code>
                {ownerId && !['jobs', 'calls', 'reworkRate', 'emergencyShare'].includes(m.id) && (
                  <MetricGoal ownerId={ownerId} metricId={m.id} period={range} percent={m.format === 'percent'} value={state.data ? m.value(state.data) : null} />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </DashboardLayout>
  );
}
