import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/resultsPlanApi', () => ({
  currentMonth: () => '2026-11',
  formatMoney: (cents: number, currency = 'USD') => `${currency} ${(cents / 100).toFixed(2)}`,
  staffEconomics: vi.fn(),
}));

import { EconomicsSection } from './EconomicsSection';

const NOW = new Date('2026-12-06T00:00:00Z');
const account = { user_id: 'u1', company_name: 'Acme HVAC', status: 'active', opted_in_at: '2026-11-03T10:00:00+00:00', flat_plan_cents: 20000, currency: 'USD', model: 'hybrid' as const, base_fee_cents: 5000, monthly_floor_cents: 0 };
const row = (o: Record<string, unknown> = {}) => ({
  user_id: 'u1', month: '2026-11', outcome: 'service call', jobs_served: 40, jobs_posted: 36, jobs_credited: 4, jobs_voided: 0, jobs_unposted: 0,
  posted_cents: 36000, credited_cents: 4000, disputes: 3, monthly_cap_hits: 2, flat_cap_hits: 1, guarantee_cap_hits: 0, waived_cents: 1500, ...o,
});

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('EconomicsSection', () => {
  it('shows margin, dispute rate, cap hits and the flat-plan comparison when the sample is large enough', async () => {
    const load = vi.fn().mockResolvedValue({ accounts: [account], rows: [row()] });
    render(<EconomicsSection load={load} now={NOW} />);
    expect(await screen.findByText('Acme HVAC')).toBeInTheDocument();
    expect(load).toHaveBeenCalledWith('2026-09', '2026-11');
    expect(screen.getAllByText(/7\.5%/).length).toBeGreaterThan(0); // 3 disputes / 40 jobs
    expect(screen.getByText('Est. cost-to-serve')).toBeInTheDocument();
    expect(screen.getByText(/Results Plan earned/)).toBeInTheDocument();
    expect(screen.queryByText(/Pilot data insufficient/)).not.toBeInTheDocument();
  });

  it('says "Pilot data insufficient" and withholds margin, rates and the comparison below the minimum sample', async () => {
    const load = vi.fn().mockResolvedValue({ accounts: [account], rows: [row({ jobs_served: 12, jobs_posted: 12, jobs_credited: 0, posted_cents: 12000, credited_cents: 0 })] });
    render(<EconomicsSection load={load} now={NOW} />);
    await waitFor(() => expect(screen.getAllByText(/Pilot data insufficient \(12 of 30 served jobs\)/).length).toBeGreaterThan(0));
    expect(screen.queryByText('Est. cost-to-serve')).not.toBeInTheDocument(); // account-level estimate cells are not rendered at all
    expect(screen.queryByText(/%\)/)).not.toBeInTheDocument(); // no margin percentage anywhere
    expect(screen.getByText(/Flat-plan comparison unavailable/)).toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    render(<EconomicsSection load={vi.fn().mockResolvedValue({ accounts: [], rows: [] })} now={NOW} />);
    expect(await screen.findByText(/No Results Plan accounts or charges/)).toBeInTheDocument();
  });

  it('shows a retryable error state', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce({ accounts: [account], rows: [row()] });
    render(<EconomicsSection load={load} now={NOW} />);
    expect(await screen.findByText('Could not load economics.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText('Acme HVAC')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('rejects a reversed range without calling the API again', async () => {
    const load = vi.fn().mockResolvedValue({ accounts: [], rows: [] });
    render(<EconomicsSection load={load} now={NOW} />);
    await screen.findByText(/No Results Plan accounts or charges/);
    load.mockClear();
    fireEvent.change(screen.getByLabelText(/From/), { target: { value: '2027-01' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(/must not be after/);
    expect(load).not.toHaveBeenCalled();
  });
});
