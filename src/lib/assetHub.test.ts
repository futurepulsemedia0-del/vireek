import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
import { fitJobs } from './assetHub';

const truck = { id: 't', name: 'T', assigned_technician_id: 'a' };
const job = (id: string, tech = 'a') => ({ id, service_type: null, customer_name: id, assigned_technician_id: tech });
const need = (job_id: string) => ({ job_id, part_id: 'p', quantity_required: 1 });
const stock = [{ part_id: 'p', location_id: 't', quantity_on_hand: 2, quantity_reserved: 1 }];

describe('fitJobs', () => {
  it('does not give one unit to two jobs', () => {
    const r = fitJobs(truck, [job('1'), job('2')], [need('1'), need('2')], stock);
    expect(r.map((x) => x.missing.length)).toEqual([0, 1]);
  });
  it('ignores other technicians and unassigned trucks', () => {
    expect(fitJobs(truck, [job('1', 'b')], [], stock)).toEqual([]);
    expect(fitJobs({ ...truck, assigned_technician_id: null }, [job('1')], [], stock)).toEqual([]);
  });
});
