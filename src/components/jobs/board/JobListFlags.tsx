import { AlertTriangle, CircleDollarSign } from 'lucide-react';
import type { Job } from '@/lib/supabase';
import { isReadyToInvoice, isStuck } from '@/lib/jobsInsights';

export function JobListFlags({ job }: { job: Job }) {
  return (
    <>
      {isStuck(job) && (
        <span title="Stuck" className="inline-flex shrink-0 text-warning">
          <AlertTriangle size={12} aria-hidden="true" />
          <span className="sr-only">Stuck</span>
        </span>
      )}
      {isReadyToInvoice(job) && (
        <span title="Ready to invoice" className="inline-flex shrink-0 text-success">
          <CircleDollarSign size={12} aria-hidden="true" />
          <span className="sr-only">Ready to invoice</span>
        </span>
      )}
    </>
  );
}
