import type { Job } from '@/lib/supabase';

type NextStatus = 'en_route' | 'in_progress' | 'completed';

const NEXT: Partial<Record<string, { to: NextStatus; title: string }>> = {
  scheduled: { to: 'en_route', title: 'Start travel' },
  en_route: { to: 'in_progress', title: 'Start work' },
  in_progress: { to: 'completed', title: 'Complete job' },
};

interface Props {
  job: Job;
  canEdit: boolean;
  canManage: boolean;
  busy: boolean;
  creatingInvoice: boolean;
  onAdvance: (status: NextStatus) => void;
  onCreateInvoice: () => void;
}

export function JobNextActionCard({ job, canEdit, canManage, busy, creatingInvoice, onAdvance, onCreateInvoice }: Props) {
  const next = NEXT[job.job_status];
  const toInvoice = job.job_status === 'completed' && job.invoice_status === 'not_sent';
  if (!next && !toInvoice) return null;

  const live = job.job_status === 'in_progress';
  const showButton = next ? canEdit : canManage && !!job.quote_id;
  const pending = next ? busy : creatingInvoice;

  return (
    <section
      aria-label="Next action"
      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-accent/30 bg-bg-secondary p-6 shadow-sm"
    >
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-xs font-medium text-text-secondary">
          {live && <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />}
          {live ? 'Now' : 'Next up'}
        </p>
        <h2 className="my-2 text-[clamp(26px,3.4vw,40px)] font-semibold leading-tight text-text-primary">
          {next ? next.title : 'Ready to invoice'}
        </h2>
        <p className="break-words text-[13px] text-text-muted">
          {job.service_type || 'Service job'}, <bdi>{job.customer_name}</bdi>
        </p>
      </div>
      {showButton && (
        <button
          type="button"
          disabled={pending}
          aria-busy={pending}
          onClick={() => (next ? onAdvance(next.to) : onCreateInvoice())}
          className="focus-ring min-h-[48px] w-full rounded-lg bg-accent px-6 text-base font-medium text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {pending ? 'Working…' : next ? next.title : 'Create invoice'}
        </button>
      )}
    </section>
  );
}
