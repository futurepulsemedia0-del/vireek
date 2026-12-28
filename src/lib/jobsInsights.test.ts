import { describe, expect, it } from 'vitest';
import type { Job } from '@/lib/supabase';
import { isReadyToInvoice, isStuck, matchesInsight, relativeTime } from '@/lib/jobsInsights';

const NOW = Date.parse('2026-06-10T12:00:00Z');
const ago = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();
const job = (patch: Partial<Job>) =>
  ({ job_status: 'scheduled', invoice_status: 'not_sent', scheduled_datetime: null, duration_minutes: null, completed_at: null, ...patch }) as Job;

describe('jobsInsights', () => {
  it('flags a scheduled job only after the 2h grace period', () => {
    expect(isStuck(job({ scheduled_datetime: ago(1.9) }), NOW)).toBe(false);
    expect(isStuck(job({ scheduled_datetime: ago(2.1) }), NOW)).toBe(true);
  });

  it('adds the planned duration for work in progress', () => {
    const running = { job_status: 'in_progress' as const, duration_minutes: 180 };
    expect(isStuck(job({ ...running, scheduled_datetime: ago(4.5) }), NOW)).toBe(false);
    expect(isStuck(job({ ...running, scheduled_datetime: ago(5.5) }), NOW)).toBe(true);
  });

  it('never flags cancelled or unscheduled jobs', () => {
    expect(isStuck(job({ job_status: 'cancelled', scheduled_datetime: ago(50) }), NOW)).toBe(false);
    expect(isStuck(job({}), NOW)).toBe(false);
  });

  it('tracks completed work that is not invoiced', () => {
    const done = job({ job_status: 'completed', completed_at: ago(25) });
    expect(isReadyToInvoice(done)).toBe(true);
    expect(isStuck(done, NOW)).toBe(true);
    expect(isReadyToInvoice(job({ job_status: 'completed', invoice_status: 'sent' }))).toBe(false);
  });

  it('matches every job when no insight is selected', () => {
    expect(matchesInsight(job({}), null, NOW)).toBe(true);
    expect(matchesInsight(job({}), 'ready', NOW)).toBe(false);
  });

  it('formats relative time and survives bad input', () => {
    expect(relativeTime(ago(3), NOW)).toBe('3 hours ago');
    expect(relativeTime('not-a-date', NOW)).toBe('—');
  });
});
