import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { JobsCloseoutQueuePage } from './JobsCloseoutQueuePage';

const limit = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ order: () => ({ limit }) }) }) }) },
}));
vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: ReactNode }) => <>{children}</> }));

const base = {
  service_type: 'Repair',
  after_photos: ['a.jpg'],
  quality_check_passed: true,
  customer_signature_at: '2026-06-01T00:00:00Z',
  invoice_status: 'paid',
  completed_at: '2026-06-01T00:00:00Z',
};
const show = () => render(<MemoryRouter><JobsCloseoutQueuePage /></MemoryRouter>);

beforeEach(() => limit.mockReset());
afterEach(cleanup);

describe('JobsCloseoutQueuePage', () => {
  it('lists only jobs with missing steps and links to them', async () => {
    limit.mockResolvedValue({
      data: [
        { ...base, id: '1', customer_name: 'Closed Customer' },
        { ...base, id: '2', customer_name: 'Open Customer', customer_signature_at: null },
      ],
      error: null,
    });
    show();
    expect((await screen.findByRole('link')).getAttribute('href')).toBe('/dashboard/jobs/2');
    expect(screen.getByText('Signature')).toBeTruthy();
    expect(screen.queryByText('Closed Customer')).toBeNull();
  });

  it('shows the empty state', async () => {
    limit.mockResolvedValue({ data: [], error: null });
    show();
    expect(await screen.findByText('Every completed job here is closed out.')).toBeTruthy();
  });

  it('shows a retry when loading fails', async () => {
    limit.mockResolvedValue({ data: null, error: new Error('nope') });
    show();
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
