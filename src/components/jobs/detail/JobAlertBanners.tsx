import { AlertTriangle, Clock3 } from 'lucide-react';
import type { Job } from '@/lib/supabase';
import { isStuck } from '@/lib/jobsInsights';
import { formatMargin, marginTier } from '@/lib/jobCosting';
import { jobRevenueCents, summarizeCosts } from '@/lib/jobDetail';

interface Props {
  job: Job;
  canSeeBilling: boolean;
  costs: Parameters<typeof summarizeCosts>[0];
  invoices: Parameters<typeof jobRevenueCents>[1];
}

const BANNER = 'flex items-center gap-3 rounded-lg border border-warning/30 bg-warning-subtle p-3 text-[13px] text-warning';

export function JobAlertBanners({ job, canSeeBilling, costs, invoices }: Props) {
  const stuck = isStuck(job);
  const summary = canSeeBilling && costs.length > 0 ? summarizeCosts(costs, jobRevenueCents(job, invoices)) : null;
  const tier = summary ? marginTier(summary.marginPct) : null;
  const lowMargin = tier === 'loss' || tier === 'thin';
  if (!stuck && !lowMargin) return null;

  return (
    <div className="space-y-2">
      {stuck && (
        <p role="note" className={BANNER}>
          <Clock3 size={16} aria-hidden="true" className="shrink-0" />
          {job.job_status === 'completed' ? 'Completed over 24 hours ago and not invoiced yet.' : 'This job is more than 2 hours behind its schedule.'}
        </p>
      )}
      {lowMargin && summary && (
        <p role="note" className={BANNER}>
          <AlertTriangle size={16} aria-hidden="true" className="shrink-0" />
          Low margin on this job: {formatMargin(summary.marginPct)}
        </p>
      )}
    </div>
  );
}
