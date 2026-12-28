import type { Job } from '@/lib/supabase';
import { MedianInvoiceKpi } from '@/components/jobs/board/MedianInvoiceKpi';
import { LowMarginKpi } from '@/components/jobs/board/LowMarginKpi';
import { isReadyToInvoice, isStuck, type JobInsight } from '@/lib/jobsInsights';

interface Props {
  jobs: Job[];
  active: JobInsight | null;
  onToggle: (next: JobInsight | null) => void;
  marginActive: boolean;
  onMarginFilter: (ids: Set<string> | null) => void;
}

export function JobsKpiStrip({ jobs, active, onToggle, marginActive, onMarginFilter }: Props) {
  const items: { key: JobInsight; label: string; count: number }[] = [
    { key: 'stuck', label: 'Stuck', count: jobs.filter((j) => isStuck(j)).length },
    { key: 'ready', label: 'Ready to invoice', count: jobs.filter(isReadyToInvoice).length },
  ];

  return (
    <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-pressed={active === item.key}
          onClick={() => onToggle(active === item.key ? null : item.key)}
          className={`focus-ring flex flex-col gap-0.5 rounded-lg border p-3 text-start ${
            active === item.key ? 'border-accent bg-accent/10' : 'border-border bg-bg-secondary'
          }`}
        >
          <span className="text-xs font-medium text-text-secondary">{item.label}</span>
          <span className="text-[22px] font-semibold tabular-nums text-text-primary">{item.count}</span>
        </button>
      ))}
      <LowMarginKpi jobs={jobs} active={marginActive} onFilter={onMarginFilter} />
      <MedianInvoiceKpi jobs={jobs} />
    </div>
  );
}
