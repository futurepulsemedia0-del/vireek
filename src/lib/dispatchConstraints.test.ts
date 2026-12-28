import { describe, expect, it } from 'vitest';
import { buildWarnings, travelMinutes } from './dispatchConstraints';
import type { Job } from './supabase';

const job = (id: string, hour: number, lat: number) => ({
  id, customer_name: id, duration_minutes: 60, assigned_technician_id: 't1',
  latitude: lat, longitude: 0, scheduled_datetime: new Date(2030, 0, 10, hour).toISOString(),
}) as unknown as Job;

describe('dispatchConstraints', () => {
  it('estimates travel and ignores missing coordinates', () => {
    expect(travelMinutes(job('a', 8, 0), job('b', 9, 0.2))).toBeGreaterThan(0);
    expect(travelMinutes(job('a', 8, 0), { id: 'x' } as Job)).toBe(0);
  });
  it('flags a short drive gap, after-hours work and time off', () => {
    const availability = {
      blackouts: [], weekly: {},
      timeOff: [{ id: 'o', technician_id: 't1', status: 'approved', kind: 'sick', start_date: '2030-01-10', end_date: '2030-01-10' }],
    } as never;
    const w = buildWarnings([job('a', 8, 0), job('b', 9, 0.2), job('c', 18, 0.2)], availability, '2030-01-10');
    expect(w.b).toHaveLength(2);
    expect(w.c.join()).toContain('Outside working hours');
  });
});
