import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Job } from '@/lib/supabase';
import { LowMarginKpi } from './LowMarginKpi';

vi.mock('@/lib/supabase', () => {
  const rows: Record<string, unknown[]> = {
    job_cost_entries: [{ job_id: '1', category: 'labor', total_cost_cents: 20000 }],
    invoices: [],
  };
  const chain = (table: string) => {
    const q = { select: () => q, not: () => q, order: () => q, limit: () => Promise.resolve({ data: rows[table], error: null }) };
    return q;
  };
  return { supabase: { from: chain } };
});

afterEach(cleanup);

describe('LowMarginKpi', () => {
  it('sends the ids of loss-making jobs when clicked', async () => {
    const onFilter = vi.fn();
    render(<LowMarginKpi jobs={[{ id: '1', invoice_amount: 100 } as Job]} active={false} onFilter={onFilter} />);
    const button = screen.getByRole('button') as HTMLButtonElement;
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);
    expect(onFilter).toHaveBeenCalledWith(new Set(['1']));
  });
});
