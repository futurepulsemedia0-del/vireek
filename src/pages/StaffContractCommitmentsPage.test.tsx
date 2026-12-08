import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { CommitmentRow } from '@/lib/contractCommitments';

const fetchCommitments = vi.fn();
const saveCommitment = vi.fn();
const importCommitments = vi.fn();
const toast = vi.fn();
vi.mock('@/lib/contractCommitmentsApi', () => ({
  fetchCommitments: (...a: unknown[]) => fetchCommitments(...a),
  saveCommitment: (...a: unknown[]) => saveCommitment(...a),
  importCommitments: (...a: unknown[]) => importCommitments(...a),
}));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast }) }));

import { StaffContractCommitmentsPage } from './StaffContractCommitmentsPage';

const row = (o: Partial<CommitmentRow>): CommitmentRow => ({
  id: 'c-a', customer_name: 'Alpha Co', contract_ref: null, sla_summary: null, dpa_version: null, residency_region: null,
  renewal_date: null, notice_period_days: null, auto_renews: false, status: 'active', notes: null,
  created_at: '2027-01-01T00:00:00Z', updated_at: '2027-01-01T00:00:00Z', updated_by: null, ...o,
});
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const ROWS = [
  row({ id: 'c-a', customer_name: 'Alpha Co', renewal_date: day(400) }),
  row({ id: 'c-b', customer_name: 'Beta Ltd', renewal_date: day(-3) }),
];

beforeEach(() => { fetchCommitments.mockReset(); saveCommitment.mockReset(); importCommitments.mockReset(); toast.mockReset(); });

describe('StaffContractCommitmentsPage', () => {
  it('shows loading, then the most urgent commitment first with a count needing action', async () => {
    fetchCommitments.mockResolvedValue(ROWS);
    render(<StaffContractCommitmentsPage />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    const table = await screen.findByRole('table');
    expect(within(within(table).getAllByRole('row')[1]).getByText('Beta Ltd')).toBeInTheDocument();
    expect(within(table).getByText('Renewal date passed')).toBeInTheDocument();
    expect(screen.getByText(/1 commitment needs action/)).toBeInTheDocument();
  });

  it('shows an error state with retry', async () => {
    fetchCommitments.mockRejectedValueOnce(new Error('forbidden'));
    render(<StaffContractCommitmentsPage />);
    expect(await screen.findByText(/Couldn't load commitments/i)).toBeInTheDocument();
    fetchCommitments.mockResolvedValue(ROWS);
    fireEvent.click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('shows the empty state and disables export', async () => {
    fetchCommitments.mockResolvedValue([]);
    render(<StaffContractCommitmentsPage />);
    expect(await screen.findByText(/No commitments yet/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /export csv/i })).toBeDisabled();
  });

  it('validates before saving (no API call), then adds a commitment', async () => {
    fetchCommitments.mockResolvedValue(ROWS);
    render(<StaffContractCommitmentsPage />);
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: /add commitment/i }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(await screen.findByText(/Enter the customer name/i)).toBeInTheDocument();
    expect(saveCommitment).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Customer'), { target: { value: 'Gamma Inc' } });
    fireEvent.change(screen.getByLabelText('Renewal date'), { target: { value: '2027-09-30' } });
    fireEvent.change(screen.getByLabelText('Notice period (days)'), { target: { value: '90' } });
    saveCommitment.mockResolvedValue(row({ id: 'c-c', customer_name: 'Gamma Inc', renewal_date: '2027-09-30', notice_period_days: 90 }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(saveCommitment).toHaveBeenCalledTimes(1));
    expect(saveCommitment.mock.calls[0][0]).toMatchObject({ id: '', customer_name: 'Gamma Inc', renewal_date: '2027-09-30', notice_period_days: '90' });
    expect(await screen.findByText('Gamma Inc')).toBeInTheDocument();
  });

  it('edits an existing commitment by id and rejects a bad notice period', async () => {
    fetchCommitments.mockResolvedValue(ROWS);
    render(<StaffContractCommitmentsPage />);
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Alpha Co' }));
    fireEvent.change(screen.getByLabelText('Notice period (days)'), { target: { value: '9999' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(await screen.findByText(/whole number of days/i)).toBeInTheDocument();
    expect(saveCommitment).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Notice period (days)'), { target: { value: '30' } });
    saveCommitment.mockResolvedValue(row({ id: 'c-a', customer_name: 'Alpha Co', notice_period_days: 30 }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(saveCommitment.mock.calls[0][0]).toMatchObject({ id: 'c-a', notice_period_days: '30' }));
  });

  it('keeps Import disabled until a valid file is chosen, lists problems for a bad file, and imports a good one', async () => {
    fetchCommitments.mockResolvedValue(ROWS);
    render(<StaffContractCommitmentsPage />);
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: /import csv/i }));
    expect(screen.getByRole('button', { name: /^import$/i })).toBeDisabled();

    const input = screen.getByLabelText('CSV file') as HTMLInputElement;
    const file = (text: string, name = 'c.csv') => Object.assign(new File([text], name, { type: 'text/csv' }), { text: () => Promise.resolve(text) });

    fireEvent.change(input, { target: { files: [file('customer_name,renewal_date\nGamma Inc,2027-02-30\n')] } });
    expect(await screen.findByText(/1 problem found. Nothing was imported./)).toBeInTheDocument();
    expect(screen.getByText(/Row 1, renewal_date/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^import$/i })).toBeDisabled();
    expect(importCommitments).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { files: [file('customer_name,renewal_date\nGamma Inc,2027-09-30\nDelta Co,\n')] } });
    expect(await screen.findByText(/2 rows are ready to import/)).toBeInTheDocument();
    importCommitments.mockResolvedValue({ inserted: 2, updated: 0 });
    fetchCommitments.mockResolvedValue(ROWS);
    fireEvent.click(screen.getByRole('button', { name: /import 2 rows/i }));
    await waitFor(() => expect(importCommitments).toHaveBeenCalledTimes(1));
    expect(importCommitments.mock.calls[0][0]).toHaveLength(2);
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Imported: 2 new, 0 updated', 'success'));
  });
});
