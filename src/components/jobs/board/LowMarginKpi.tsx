import { useEffect, useState } from 'react';
import { supabase, type Job } from '@/lib/supabase';
import { jobRevenueCents, summarizeCosts } from '@/lib/jobDetail';
import { marginTier } from '@/lib/jobCosting';

type CostRow = Parameters<typeof summarizeCosts>[0][number] & { job_id: string };
type InvoiceRow = Parameters<typeof jobRevenueCents>[1][number] & { job_id: string };

function groupByJob<T extends { job_id: string }>(rows: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) map.set(row.job_id, [...(map.get(row.job_id) ?? []), row]);
  return map;
}

/** Jobs at a loss or thin margin, using the latest 1000 cost entries and invoices visible through RLS. */
interface Props {
  jobs: Job[];
  active: boolean;
  onFilter: (ids: Set<string> | null) => void;
}

export function LowMarginKpi({ jobs, active, onFilter }: Props) {
  const [data, setData] = useState<{ costs: Map<string, CostRow[]>; invoices: Map<string, InvoiceRow[]> } | null>(null);

  useEffect(() => {
    let alive = true;
    void Promise.all([
      supabase.from('job_cost_entries').select('job_id, category, total_cost_cents').order('created_at', { ascending: false }).limit(1000),
      supabase.from('invoices').select('job_id, status, line_items, tax_percent').not('job_id', 'is', null).order('created_at', { ascending: false }).limit(1000),
    ]).then(([costs, invoices]) => {
      if (!alive || costs.error || invoices.error) return;
      setData({
        costs: groupByJob((costs.data ?? []) as CostRow[]),
        invoices: groupByJob((invoices.data ?? []) as InvoiceRow[]),
      });
    });
    return () => {
      alive = false;
    };
  }, []);

  let ids: string[] | null = null;
  if (data && data.costs.size > 0) {
    ids = jobs.filter((job) => {
      const entries = data.costs.get(job.id);
      if (!entries) return false;
      const tier = marginTier(summarizeCosts(entries, jobRevenueCents(job, data.invoices.get(job.id) ?? [])).marginPct);
      return tier === 'loss' || tier === 'thin';
    }).map((job) => job.id);
  }

  return (
    <button
      type="button"
      disabled={!ids}
      aria-pressed={active}
      onClick={() => onFilter(active || !ids ? null : new Set(ids))}
      className={`focus-ring flex flex-col gap-0.5 rounded-lg border p-3 text-start ${
        active ? 'border-accent bg-accent/10' : 'border-border bg-bg-secondary'
      }`}
    >
      <span className="text-xs font-medium text-text-secondary">Low margin</span>
      <span className="text-[22px] font-semibold tabular-nums text-text-primary">{ids ? ids.length : '—'}</span>
    </button>
  );
}
