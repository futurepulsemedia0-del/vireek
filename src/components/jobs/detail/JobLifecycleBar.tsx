import type { Job } from '@/lib/supabase';

function shortDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
}

export function JobLifecycleBar({ job }: { job: Job }) {
  if (job.job_status === 'cancelled' || job.job_status === 'no_show') return null;

  const done = job.job_status === 'completed';
  const invoiced = job.invoice_status !== 'not_sent';
  const stages = [
    { label: 'Created', on: true, date: shortDate(job.created_at) },
    { label: 'Quote', on: !!job.quote_id, date: '' },
    { label: 'Scheduled', on: !!job.scheduled_datetime, date: shortDate(job.scheduled_datetime) },
    { label: 'Work', on: done || job.job_status === 'in_progress', date: '' },
    { label: 'Done', on: done, date: shortDate(job.completed_at) },
    { label: 'Invoice', on: invoiced, date: '' },
    { label: 'Paid', on: job.invoice_status === 'paid', date: '' },
  ];
  const current = stages.map((s) => s.on).lastIndexOf(true);

  return (
    <ol aria-label="Job lifecycle" className="grid grid-cols-4 gap-y-3 sm:grid-cols-7">
      {stages.map((stage, i) => (
        <li
          key={stage.label}
          aria-current={i === current ? 'step' : undefined}
          className="relative min-w-0 pt-5 text-xs text-text-muted"
        >
          <span aria-hidden="true" className={`absolute inset-x-0 top-[7px] h-0.5 ${stage.on ? 'bg-accent' : 'bg-border'}`} />
          <span
            aria-hidden="true"
            className={`absolute start-0 top-0.5 h-3 w-3 rounded-full border-2 ${
              stage.on ? 'border-accent bg-accent' : 'border-border bg-bg-primary'
            } ${i === current ? 'ring-[3px] ring-accent/30' : ''}`}
          />
          <span className="block break-words font-medium text-text-primary">
            {stage.label}
            <span className="sr-only">{stage.on ? ' (reached)' : ' (not reached)'}</span>
          </span>
          {stage.on && stage.date && <span className="block">{stage.date}</span>}
        </li>
      ))}
    </ol>
  );
}
