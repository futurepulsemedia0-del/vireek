import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Job } from '@/lib/supabase';
import { MedianInvoiceKpi } from './MedianInvoiceKpi';

const limit = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ not: () => ({ order: () => ({ limit }) }) }) }) },
}));

afterEach(cleanup);

const jobs = ['1', '2'].map((id) => ({ id, completed_at: '2026-06-01T00:00:00Z' }) as Job);

describe('MedianInvoiceKpi', () => {
  it('uses the first invoice of each job', async () => {
    limit.mockResolvedValue({
      data: [
        { job_id: '1', created_at: '2026-06-03T00:00:00Z' },
        { job_id: '2', created_at: '2026-06-01T04:00:00Z' },
        { job_id: '1', created_at: '2026-06-01T02:00:00Z' },
      ],
      error: null,
    });
    render(<MedianInvoiceKpi jobs={jobs} />);
    expect(await screen.findByText('3.0 h')).toBeTruthy();
  });

  it('shows a dash when the query fails', () => {
    limit.mockResolvedValue({ data: null, error: new Error('denied') });
    render(<MedianInvoiceKpi jobs={jobs} />);
    expect(screen.getByText('—')).toBeTruthy();
  });
});
