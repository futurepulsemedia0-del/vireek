/**
 * Staff — /staff/churn-risk. Weekly churn-risk forecast per account (usage decline, payment failures, support volume).
 * Data: public.staff_list_churn_risk() (staff-only RPC). Scoring: supabase/functions/_shared/churn-risk/scoring.ts.
 * Every score is labelled "Model not validated" until someone back-tests it (see docs/cs/churn-forecast-model.md).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, TrendingDown } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { Skeleton } from '@/components/Skeleton';
import { listChurnRisk } from '@/lib/churnRiskApi';
import {
  BAND_LABELS,
  MODEL_VALIDATION_LABEL,
  MODEL_VALIDATION_NOTE,
  countByBand,
  isStale,
  sortChurnRows,
  type ChurnBand,
  type ChurnRiskList,
} from '@/lib/churnRisk';

type Filter = ChurnBand | 'all';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
  { value: 'insufficient_data', label: 'Not enough history' },
];
const BAND_TONE: Record<ChurnBand, string> = {
  high: 'bg-danger/10 text-danger',
  medium: 'bg-warning-subtle text-warning',
  low: 'bg-success-subtle text-success',
  insufficient_data: 'bg-bg-tertiary text-text-secondary',
};

export function StaffChurnRiskPage() {
  const [list, setList] = useState<ChurnRiskList | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    setStatus('loading');
    const r = await listChurnRisk();
    if (!r.ok) {
      setStatus('error');
      return;
    }
    setList(r.data);
    setStatus('ready');
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(() => sortChurnRows(list?.rows ?? []), [list]);
  const counts = useMemo(() => countByBand(rows), [rows]);
  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => (filter === 'all' || r.band === filter) && (!needle || r.label.toLowerCase().includes(needle) || r.email.toLowerCase().includes(needle)));
  }, [rows, filter, q]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-text-primary">Churn forecast</h1>
        <span className="rounded-full bg-warning-subtle px-2.5 py-1 text-xs font-semibold text-warning">{MODEL_VALIDATION_LABEL}</span>
      </div>
      <p role="note" className="mt-1 text-sm text-text-secondary">{MODEL_VALIDATION_NOTE}</p>
      {status === 'ready' && list?.weekStart && (
        <p className="mt-1 text-xs text-text-secondary">
          Week of {list.weekStart}
          {list.computedAt ? ` · computed ${new Date(list.computedAt).toLocaleString()}` : ''}
          {isStale(list.computedAt) && <span className="ml-1 font-medium text-warning">· older than expected; the weekly job may not have run</span>}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Risk filter" className="flex flex-wrap gap-1 rounded-xl bg-bg-tertiary p-1">
          {FILTERS.map((f) => (
            <button key={f.value} type="button" role="tab" aria-selected={filter === f.value} onClick={() => setFilter(f.value)}
              className={`focus-ring rounded-lg px-3 py-1.5 text-xs font-medium ${filter === f.value ? 'bg-bg-secondary text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'}`}>
              {f.label}{status === 'ready' && f.value !== 'all' ? ` · ${counts[f.value]}` : ''}
            </button>
          ))}
        </div>
        <input aria-label="Search accounts" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search company or email"
          className="focus-ring rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary" />
      </div>

      <div className="mt-4">
        {status === 'loading' && <div className="space-y-2" aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}</div>}
        {status === 'error' && <EmptyState icon={AlertCircle} title="Couldn’t load the churn forecast" description="Staff access is required. Check your connection and try again." action={{ label: 'Try again', onClick: () => void load() }} />}
        {status === 'ready' && rows.length === 0 && <EmptyState icon={TrendingDown} title="No forecast yet" description="The weekly job has not written any scores. It runs on Mondays once the churn-risk-weekly function and its schedule are set up." />}
        {status === 'ready' && rows.length > 0 && visible.length === 0 && <EmptyState icon={TrendingDown} title="No accounts match" description="Change the filter or search." />}
        {status === 'ready' && visible.length > 0 && (
          <ul className="space-y-2">
            {visible.map((r) => (
              <li key={r.accountId} className="rounded-xl border border-border bg-bg-secondary p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-text-primary">{r.label}</p>
                    <p className="truncate text-xs text-text-secondary">{r.email}{r.plan ? ` · ${r.plan}` : ''}</p>
                  </div>
                  <p className="flex items-center gap-2 text-sm font-semibold text-text-primary" aria-label={r.score === null ? BAND_LABELS[r.band] : `Churn risk ${r.score} of 100, ${BAND_LABELS[r.band]}`}>
                    <span>{r.score === null ? '—' : `${r.score}/100`}</span>
                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${BAND_TONE[r.band]}`}>{BAND_LABELS[r.band]}</span>
                  </p>
                </div>
                {r.reasons.length > 0 && (
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {r.reasons.map((x) => <li key={x.code} className="rounded-full bg-bg-tertiary px-2.5 py-1 text-xs text-text-primary">{x.label} (+{x.points})</li>)}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
