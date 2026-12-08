import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ContractRow } from '@/lib/vireekContracts';

const fetchContracts = vi.fn();
const saveContract = vi.fn();
const fetchVersions = vi.fn();
const fetchLinks = vi.fn();
const toast = vi.fn();
vi.mock('@/lib/vireekContractsApi', () => ({
  fetchContracts: (...a: unknown[]) => fetchContracts(...a),
  saveContract: (...a: unknown[]) => saveContract(...a),
  fetchVersions: (...a: unknown[]) => fetchVersions(...a),
  fetchLinks: (...a: unknown[]) => fetchLinks(...a),
  uploadVersion: vi.fn(),
  signedPdfUrl: vi.fn(),
  addLink: vi.fn(),
  removeLink: vi.fn(),
}));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast }) }));

import { StaffContractsPage } from './StaffContractsPage';

// Far-future / far-past dates keep the states stable whatever day the test runs.
const row = (o: Partial<ContractRow>): ContractRow => ({
  id: 'id-ok', contract_type: 'msa', title: 'Acme MSA', customer_name: 'Acme', customer_account_id: null, vireek_party: null,
  parent_contract_id: null, status: 'active', effective_on: '2020-01-01', term_end_on: '2999-12-31', auto_renew: false,
  renewal_term_months: null, notice_days: null, reminder_lead_days: 30, terminated_on: null, owner: null, notes: null,
  updated_at: '2027-01-01T00:00:00Z', latest_version_no: 1, latest_signed_on: '2020-01-01', version_count: 1, link_count: 0, ...o,
});

const ROWS = [
  row({ id: 'id-ok', title: 'Acme MSA' }),
  row({ id: 'id-exp', title: 'Beta DPA', customer_name: 'Beta', contract_type: 'dpa', term_end_on: '2021-01-01' }),
  row({ id: 'id-draft', title: 'Gamma Order Form', customer_name: 'Gamma', contract_type: 'order_form', status: 'draft', latest_version_no: null, latest_signed_on: null, version_count: 0 }),
];

beforeEach(() => {
  fetchContracts.mockReset(); saveContract.mockReset(); fetchVersions.mockReset(); fetchLinks.mockReset(); toast.mockReset();
  fetchVersions.mockResolvedValue([]);
  fetchLinks.mockResolvedValue([]);
});

describe('StaffContractsPage', () => {
  it('shows a loading status, then the table with the most urgent contract first', async () => {
    fetchContracts.mockResolvedValue(ROWS);
    render(<StaffContractsPage />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    const table = await screen.findByRole('table');
    const bodyRows = within(table).getAllByRole('row').slice(1);
    expect(within(bodyRows[0]).getByText('Beta DPA')).toBeInTheDocument(); // expired before ok before draft
    expect(within(bodyRows[2]).getByText('Gamma Order Form')).toBeInTheDocument();
  });

  it('counts what needs action in the reminders card', async () => {
    fetchContracts.mockResolvedValue(ROWS);
    render(<StaffContractsPage />);
    expect(await screen.findByText(/1 contract needs action/)).toBeInTheDocument();
  });

  it('shows an error state with retry', async () => {
    fetchContracts.mockRejectedValueOnce(new Error('forbidden'));
    render(<StaffContractsPage />);
    expect(await screen.findByText(/Couldn't load contracts/i)).toBeInTheDocument();
    fetchContracts.mockResolvedValue(ROWS);
    fireEvent.click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('shows the empty state with a create action', async () => {
    fetchContracts.mockResolvedValue([]);
    render(<StaffContractsPage />);
    expect(await screen.findByText(/No contracts yet/i)).toBeInTheDocument();
  });

  it('filters by search text and offers to clear when nothing matches', async () => {
    fetchContracts.mockResolvedValue(ROWS);
    render(<StaffContractsPage />);
    await screen.findByRole('table');
    fireEvent.change(screen.getByLabelText(/Search contracts/i), { target: { value: 'zzz' } });
    expect(await screen.findByText(/No matching contracts/i)).toBeInTheDocument();
  });

  it('blocks an invalid save client-side (no API call) and saves a valid one', async () => {
    fetchContracts.mockResolvedValue(ROWS);
    render(<StaffContractsPage />);
    await screen.findByRole('table');
    fireEvent.click(screen.getAllByRole('button', { name: 'New contract' })[0]);
    const panel = within(await screen.findByRole('region', { name: /New contract/ }));

    fireEvent.click(panel.getByRole('button', { name: /^save$/i }));
    expect(await screen.findByText(/Enter a title/i)).toBeInTheDocument();
    expect(saveContract).not.toHaveBeenCalled();

    fireEvent.change(panel.getByLabelText(/^Title$/), { target: { value: 'Delta MSA' } });
    fireEvent.change(panel.getByLabelText(/Customer \(as the signed document names it\)/), { target: { value: 'Delta' } });
    saveContract.mockResolvedValue(undefined);
    fireEvent.click(panel.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(saveContract).toHaveBeenCalledTimes(1));
    expect(saveContract.mock.calls[0][0]).toMatchObject({ id: null, title: 'Delta MSA', customer_name: 'Delta', contract_type: 'msa' });
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Contract created', 'success'));
  });

  it('keeps the form open and reports the error when saving fails', async () => {
    fetchContracts.mockResolvedValue(ROWS);
    saveContract.mockRejectedValue(new Error('permission denied'));
    render(<StaffContractsPage />);
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Acme MSA' }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('permission denied', 'error'));
    expect(screen.getByRole('heading', { name: /Edit Acme MSA/ })).toBeInTheDocument();
  });

  it('opens the details panel and shows the empty version history', async () => {
    fetchContracts.mockResolvedValue(ROWS);
    render(<StaffContractsPage />);
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Details for Acme MSA' }));
    expect(await screen.findByText(/No signed PDF yet/i)).toBeInTheDocument();
    expect(fetchVersions).toHaveBeenCalledWith('id-ok');
  });
});
