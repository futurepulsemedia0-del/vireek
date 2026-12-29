import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
import { averageByAdvisor } from './salesExtrasApi';

describe('averageByAdvisor', () => {
  it('averages per advisor and ignores unknown jobs', () => {
    const jobs = new Map([['j1', 'a'], ['j2', 'a']]);
    expect(averageByAdvisor([{ job_id: 'j1', rating: 5 }, { job_id: 'j2', rating: 4 }, { job_id: 'x', rating: 1 }], jobs))
      .toEqual([{ advisorId: 'a', average: 4.5, count: 2 }]);
  });
});
