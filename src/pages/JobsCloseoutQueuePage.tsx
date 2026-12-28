import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DashboardLayout } from '@/components/DashboardNav';
import { supabase, type Job } from '@/lib/supabase';

type QueueJob = Pick<
  Job,
  'id' | 'customer_name' | 'service_type' | 'after_photos' | 'customer_signature_at' | 'quality_check_passed' | 'invoice_status' | 'completed_at'
>;

function missingSteps(job: QueueJob): string[] {
  return [
    !job.after_photos?.length && 'After photo',
    job.quality_check_passed !== true && 'Quality check',
    !job.customer_signature_at && 'Signature',
    job.invoice_status !== 'paid' && 'Payment',
  ].filter((s): s is string => !!s);
}

export function JobsCloseoutQueuePage() {
  const [jobs, setJobs] = useState<QueueJob[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase
      .from('jobs')
      .select('id, customer_name, service_type, after_photos, customer_signature_at, quality_check_passed, invoice_status, completed_at')
      .eq('job_status', 'completed')
      .order('completed_at', { ascending: false, nullsFirst: false })
      .limit(500);
    if (error) setFailed(true);
    else setJobs((data ?? []) as QueueJob[]);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const queue = (jobs ?? [])
    .map((job) => ({ job, missing: missingSteps(job) }))
    .filter((x) => x.missing.length > 0)
    .sort((a, b) => b.missing.length - a.missing.length);

  return (
    <DashboardLayout activeLabel="Closeout queue">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <h1 className="mb-4 text-2xl font-bold text-text-primary">
          Closeout queue {jobs && <span className="text-[13px] font-normal tabular-nums text-text-muted">{queue.length}</span>}
        </h1>
        {failed ? (
          <div role="alert" className="rounded-lg border border-border bg-bg-secondary p-4 text-sm text-text-primary">
            Could not load the queue.{' '}
            <button type="button" className="focus-ring text-accent underline" onClick={() => void load()}>Try again</button>
          </div>
        ) : !jobs ? (
          <p role="status" className="text-sm text-text-secondary">Loading…</p>
        ) : queue.length === 0 ? (
          <p className="py-8 text-center text-sm text-text-secondary">Every completed job here is closed out.</p>
        ) : (
          <ul className="space-y-2">
            {queue.map(({ job, missing }) => (
              <li key={job.id}>
                <Link
                  to={`/dashboard/jobs/${job.id}`}
                  className="focus-ring flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-bg-secondary p-3 shadow-sm hover:border-accent/40"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-text-primary"><bdi>{job.customer_name}</bdi></span>
                    <span className="block truncate text-[13px] text-text-secondary">{job.service_type || 'Service job'}</span>
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {missing.map((step) => (
                      <span key={step} className="rounded-md border border-warning/30 bg-warning-subtle px-2 py-0.5 text-xs font-medium text-warning">{step}</span>
                    ))}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </DashboardLayout>
  );
}
