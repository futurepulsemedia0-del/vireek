import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Job } from '@/lib/supabase';
import { JobNextActionCard } from './JobNextActionCard';

afterEach(cleanup);

function setup(patch: Partial<Job>, props: { canEdit?: boolean; canManage?: boolean; busy?: boolean } = {}) {
  const onAdvance = vi.fn();
  const onCreateInvoice = vi.fn();
  const job = { job_status: 'scheduled', invoice_status: 'not_sent', customer_name: 'Test Customer', service_type: 'Repair', quote_id: null, ...patch } as Job;
  render(
    <JobNextActionCard job={job} canEdit canManage busy={false} creatingInvoice={false} {...props} onAdvance={onAdvance} onCreateInvoice={onCreateInvoice} />,
  );
  return { onAdvance, onCreateInvoice };
}

describe('JobNextActionCard', () => {
  it('advances a scheduled job to en_route', () => {
    const { onAdvance } = setup({});
    fireEvent.click(screen.getByRole('button', { name: 'Start travel' }));
    expect(onAdvance).toHaveBeenCalledWith('en_route');
  });

  it('hides the action without edit access', () => {
    setup({}, { canEdit: false });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('blocks a double submit while busy', () => {
    const { onAdvance } = setup({}, { busy: true });
    fireEvent.click(screen.getByRole('button'));
    expect(onAdvance).not.toHaveBeenCalled();
  });

  it('offers invoicing only when a quote exists', () => {
    const { onCreateInvoice } = setup({ job_status: 'completed', quote_id: 'q1' });
    fireEvent.click(screen.getByRole('button', { name: 'Create invoice' }));
    expect(onCreateInvoice).toHaveBeenCalledOnce();
  });
});
