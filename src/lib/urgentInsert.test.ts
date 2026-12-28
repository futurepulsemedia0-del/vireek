import { describe, expect, it } from 'vitest';
import { planUrgentInsert } from './urgentInsert';
import type { Job, TeamMember } from './supabase';

const tech = { id: 't1', max_jobs_per_day: 8, dispatch_enabled: true, skills: [] } as unknown as TeamMember;
const job = (id: string, hour: number | null, status = 'scheduled') => ({
  id, job_status: status, duration_minutes: 60, service_type: null, customer_name: id,
  assigned_technician_id: hour === null ? null : 't1',
  scheduled_datetime: hour === null ? null : new Date(2030, 0, 10, hour).toISOString(),
}) as unknown as Job;
const now = new Date(2030, 0, 1);

describe('planUrgentInsert', () => {
  it('pushes scheduled jobs, latest first, urgent last', () => {
    const [o] = planUrgentInsert(job('u', null), '2030-01-10', [job('a', 8), job('b', 9), job('u', null)], [tech], now);
    expect(o.moves.map((m) => m.jobId)).toEqual(['b', 'a', 'u']);
    expect(o.delayed.map((d) => d.minutes)).toEqual([60, 60]);
  });
  it('never moves work in progress', () => {
    const [o] = planUrgentInsert(job('u', null), '2030-01-10', [job('a', 8, 'in_progress'), job('u', null)], [tech], now);
    expect(new Date(o.startsAt).getHours()).toBe(9);
    expect(o.moves).toHaveLength(1);
  });
  it('returns nothing for a past day', () => {
    expect(planUrgentInsert(job('u', null), '2029-01-01', [], [tech], now)).toEqual([]);
  });
});
