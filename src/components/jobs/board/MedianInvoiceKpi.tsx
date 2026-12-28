import { useEffect, useState } from 'react';
import { supabase, type Job } from '@/lib/supabase';

const HOUR = 3_600_000;

/** Median hours from job completion to its first invoice (latest 1000 invoices visible through RLS). */
export function MedianInvoiceKpi({ jobs }: { jobs: Job[] }) {
  const [firstInvoice, setFirstInvoice] = useState<Map<string, number> | null>(null);

  useEffect(() => {
    let alive = true;
    void supabase
      .from('invoices')
      .select('job_id, created_at')
      .not('job_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(1000)
      .then(({ data, error }) => {
        if (!alive || error || !data) return;
        const map = new Map<string, number>();
        // Newest first, so the earliest invoice of each job is written last.
        for (const row of data as { job_id: string; created_at: string }[]) map.set(row.job_id, Date.parse(row.created_at));
        setFirstInvoice(map);
      });
    return () => {
      alive = false;
    };
  }, []);

  const hours: number[] = [];
  for (const job of jobs) {
    const invoicedAt = firstInvoice?.get(job.id);
    if (!invoicedAt || !job.completed_at) continue;
    const diff = invoicedAt - Date.parse(job.completed_at);
    if (diff >= 0) hours.push(diff / HOUR);
  }
  hours.sort((a, b) => a - b);
  const mid = Math.floor(hours.length / 2);
  const median = hours.length === 0 ? null : hours.length % 2 ? hours[mid] : (hours[mid - 1] + hours[mid]) / 2;

  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-border bg-bg-secondary p-3">
      <span className="text-xs font-medium text-text-secondary">Median done to invoice</span>
      <span className="text-[22px] font-semibold tabular-nums text-text-primary">
        {median === null ? '—' : `${median.toFixed(1)} h`}
      </span>
    </div>
  );
}
