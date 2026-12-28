import type { Job } from '@/lib/supabase';

export type JobInsight = 'stuck' | 'ready';

const HOUR = 3_600_000;
const GRACE_MS = 2 * HOUR;
const INVOICE_WAIT_MS = 24 * HOUR;

export function isReadyToInvoice(job: Job): boolean {
  return job.job_status === 'completed' && job.invoice_status === 'not_sent';
}

/** Past its slot by 2h+, or completed 24h+ ago and still not invoiced. */
export function isStuck(job: Job, now = Date.now()): boolean {
  if (isReadyToInvoice(job)) {
    return !!job.completed_at && now - Date.parse(job.completed_at) > INVOICE_WAIT_MS;
  }
  if (!['scheduled', 'en_route', 'in_progress'].includes(job.job_status)) return false;
  if (!job.scheduled_datetime) return false;
  const planned = job.job_status === 'in_progress' ? (job.duration_minutes ?? 60) * 60_000 : 0;
  return now - (Date.parse(job.scheduled_datetime) + planned) > GRACE_MS;
}

export function matchesInsight(job: Job, insight: JobInsight | null, now = Date.now()): boolean {
  if (!insight) return true;
  return insight === 'stuck' ? isStuck(job, now) : isReadyToInvoice(job);
}

export function relativeTime(iso: string, now = Date.now()): string {
  const diff = Date.parse(iso) - now;
  if (Number.isNaN(diff)) return '—';
  const [unit, size]: [Intl.RelativeTimeFormatUnit, number] =
    Math.abs(diff) < HOUR ? ['minute', 60_000] : Math.abs(diff) < 24 * HOUR ? ['hour', HOUR] : ['day', 24 * HOUR];
  return new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' }).format(Math.round(diff / size), unit);
}
