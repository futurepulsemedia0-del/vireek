import type { DragEvent } from 'react';
import { AlertTriangle, CircleDollarSign, RotateCcw } from 'lucide-react';
import type { Job, TeamMember } from '@/lib/supabase';
import { isReadyToInvoice, isStuck, relativeTime } from '@/lib/jobsInsights';

interface Props {
  job: Job;
  technician: TeamMember | null;
  onClick: () => void;
  onDragStart: (e: DragEvent) => void;
  onDragEnd: (e: DragEvent) => void;
  isDragging: boolean;
}

const FLAG = 'inline-flex h-5 items-center gap-1 rounded-md border px-1.5 text-xs font-medium';

function money(amount: number, currency: string | null): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD' }).format(amount);
  } catch {
    return amount.toFixed(2);
  }
}

export function JobBoardCard({ job, technician, onClick, onDragStart, onDragEnd, isDragging }: Props) {
  const techName = technician ? technician.member_name ?? technician.member_email : null;
  const when = job.scheduled_datetime ?? job.created_at;

  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      className={`focus-ring flex cursor-pointer flex-col gap-1 rounded-xl border border-border bg-bg-secondary p-3 shadow-sm transition-all duration-200 hover:-translate-y-px hover:shadow-md motion-reduce:transform-none motion-reduce:transition-none ${
        isDragging ? 'opacity-40' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium tabular-nums text-text-secondary">J-{job.id.slice(0, 6).toUpperCase()}</span>
        <span className="flex flex-wrap gap-1">
          {job.is_rework && (
            <span className={`${FLAG} border-border text-text-secondary`}><RotateCcw size={11} /> Rework</span>
          )}
          {isStuck(job) && (
            <span className={`${FLAG} border-warning/30 bg-warning-subtle text-warning`}><AlertTriangle size={11} /> Stuck</span>
          )}
          {isReadyToInvoice(job) && (
            <span className={`${FLAG} border-success/30 bg-success-subtle text-success`}><CircleDollarSign size={11} /> Ready to invoice</span>
          )}
        </span>
      </div>
      <p className="truncate text-sm font-semibold text-text-primary">{job.service_type || 'Service job'}</p>
      <p className="truncate text-[13px] text-text-primary"><bdi>{job.customer_name}</bdi></p>
      <div className="mt-2 flex items-end justify-between gap-2">
        {techName ? (
          <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-text-primary" title={techName}>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-bg-tertiary text-xs font-semibold">
              {techName.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
            </span>
            <span className="truncate">{techName.split(' ')[0]}</span>
          </span>
        ) : (
          <span className="text-[13px] text-text-muted">Unassigned</span>
        )}
        <span className="flex shrink-0 flex-col items-end text-xs tabular-nums text-text-secondary">
          <span>{relativeTime(when)}</span>
          {job.invoice_amount != null && <span>{money(job.invoice_amount, job.invoice_currency)}</span>}
        </span>
      </div>
    </div>
  );
}
