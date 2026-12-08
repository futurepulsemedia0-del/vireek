import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { RiskRow } from '@/lib/enterpriseRisks';

const fetchRisks = vi.fn();
const saveRisk = vi.fn();
const markReviewed = vi.fn();
const toast = vi.fn();
vi.mock('@/lib/enterpriseRisksApi', () => ({
  fetchRisks: (...a: unknown[]) => fetchRisks(...a),
  saveRisk: (...a: unknown[]) => saveRisk(...a),
  markReviewed: (...a: unknown[]) => markReviewed(...a),
}));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast }) }));

import { StaffEnterpriseRisksPage } from './StaffEnterpriseRisksPage';

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const risk = (o: Partial<RiskRow>): RiskRow => ({
  id: 'r-a', title: 'Vendor outage', description: null, category: 'vendor', owner: 'COO', likelihood: 3, impact: 4, score: 12,
  mitigation: null, status: 'open', next_review_date: day(60), last_reviewed_on: null,
  created_at: '2027-01-01T00:00:00Z', updated_at: '2027-01-01T00:00:00Z', updated_by: null, ...o,
});
const ROWS = [
  risk({ id: 'r-a', title: 'Vendor outage', score: 12 }),
  risk({ id: 'r-b', title: 'Key hire leaves', category: 'people', score: 6, likelihood: 2, impact: 3, next_review_date: day(-5) }),
  risk({ id: 'r-c', title: 'Old closed risk', status: 'closed', next_review_date: day(-400) }),
];

beforeEach(() => { fetchRisks.mockReset(); saveRisk.mockReset(); markReviewed.mockReset(); toast.mockReset(); });

describe('StaffEnterpriseRisksPage', () => {
  it('shows the overdue risk first with an overdue badge, and hides closed risks by default', async () => {
    fetchRisks.mockResolvedValue(ROWS);
    render(<StaffEnterpriseRisksPage />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    const table = await screen.findByRole('table');
    expect(within(within(table).getAllByRole('row')[1]).getByText('Key hire leaves')).toBeInTheDocument();
    expect(within(table).getByText('Overdue 5 days')).toBeInTheDocument();
    expect(within(table).queryByText('Old closed risk')).not.toBeInTheDocument();
    expect(screen.getByText(/1 review is overdue/)).toBeInTheDocument();
  });

  it('shows an error state with retry', async () => {
    fetchRisks.mockRejectedValueOnce(new Error('forbidden'));
    render(<StaffEnterpriseRisksPage />);
    expect(await screen.findByText(/Couldn't load risks/i)).toBeInTheDocument();
    fetchRisks.mockResolvedValue(ROWS);
    fireEvent.click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('shows the empty state, nothing pre-filled, and disables export', async () => {
    fetchRisks.mockResolvedValue([]);
    render(<StaffEnterpriseRisksPage />);
    expect(await screen.findByText(/No risks yet/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /export csv/i })).toBeDisabled();
  });

  it('filters by category and by overdue only', async () => {
    fetchRisks.mockResolvedValue(ROWS);
    render(<StaffEnterpriseRisksPage />);
    await screen.findByRole('table');
    fireEvent.click(screen.getByLabelText('Overdue reviews only'));
    expect(screen.queryByText('Vendor outage')).not.toBeInTheDocument();
    expect(screen.getByText('Key hire leaves')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Filter by category'), { target: { value: 'legal' } });
    expect(await screen.findByText(/No risks match these filters/i)).toBeInTheDocument();
  });

  it('validates before saving (no API call), shows the live score, then adds a risk', async () => {
    fetchRisks.mockResolvedValue(ROWS);
    render(<StaffEnterpriseRisksPage />);
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: /add risk/i }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(await screen.findByText(/Fix 6 fields to save/i)).toBeInTheDocument();
    expect(saveRisk).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Risk'), { target: { value: 'Payment provider lock-in' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'vendor' } });
    fireEvent.change(screen.getByLabelText('Owner (person or role)'), { target: { value: 'CFO' } });
    fireEvent.change(screen.getByLabelText('Likelihood'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Impact'), { target: { value: '5' } });
    expect(screen.getByText('20')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Next review date'), { target: { value: day(30) } });
    saveRisk.mockResolvedValue(risk({ id: 'r-d', title: 'Payment provider lock-in', likelihood: 4, impact: 5, score: 20 }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(saveRisk).toHaveBeenCalledTimes(1));
    expect(saveRisk.mock.calls[0][0]).toMatchObject({ id: '', title: 'Payment provider lock-in', likelihood: '4', impact: '5' });
    expect(await screen.findByText('Payment provider lock-in')).toBeInTheDocument();
  });

  it('refuses a mitigating risk without a mitigation', async () => {
    fetchRisks.mockResolvedValue(ROWS);
    render(<StaffEnterpriseRisksPage />);
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Vendor outage' }));
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'mitigating' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(await screen.findByText(/Describe the mitigation/i)).toBeInTheDocument();
    expect(saveRisk).not.toHaveBeenCalled();
  });

  it('marks a risk reviewed with a future date only', async () => {
    fetchRisks.mockResolvedValue(ROWS);
    render(<StaffEnterpriseRisksPage />);
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Mark Key hire leaves reviewed' }));
    fireEvent.change(screen.getByLabelText('Next review date'), { target: { value: day(-1) } });
    fireEvent.click(screen.getByRole('button', { name: /record review/i }));
    expect(await screen.findByText(/must be after today/i)).toBeInTheDocument();
    expect(markReviewed).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Next review date'), { target: { value: day(90) } });
    markReviewed.mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole('button', { name: /record review/i }));
    await waitFor(() => expect(markReviewed).toHaveBeenCalledWith('r-b', day(90)));
    await waitFor(() => expect(fetchRisks).toHaveBeenCalledTimes(2));
  });
});
