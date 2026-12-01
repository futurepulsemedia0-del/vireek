import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ProviderRow } from '@/lib/telecomProviders';

const fetchProviders = vi.fn();
const saveProvider = vi.fn();
const addProvider = vi.fn();
const toast = vi.fn();
vi.mock('@/lib/telecomProvidersApi', () => ({
  fetchProviders: (...a: unknown[]) => fetchProviders(...a),
  saveProvider: (...a: unknown[]) => saveProvider(...a),
  addProvider: (...a: unknown[]) => addProvider(...a),
}));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast }) }));

import { StaffTelecomProvidersPage } from './StaffTelecomProvidersPage';

const row = (o: Partial<ProviderRow>): ProviderRow => ({
  id: 'p-a', provider_name: 'Alpha Carrier', used_for: 'Voice', rmd_number: null, rmd_status: 'not_checked', rmd_verified_on: null,
  rmd_evidence_ref: null, attestation_level: 'unknown', attestation_checked_on: null, attestation_evidence_ref: null,
  reverify_days: 180, contract_ref: null, owner: null, notes: null, updated_at: '2027-01-01T00:00:00Z', updated_by: null, ...o,
});
const ROWS = [row({ id: 'p-a', provider_name: 'Alpha Carrier' }), row({ id: 'p-b', provider_name: 'Beta Voice', rmd_status: 'not_listed' })];

beforeEach(() => { fetchProviders.mockReset(); saveProvider.mockReset(); addProvider.mockReset(); toast.mockReset(); });

describe('StaffTelecomProvidersPage', () => {
  it('shows loading, then providers with "not listed" first and a count needing action', async () => {
    fetchProviders.mockResolvedValue(ROWS);
    render(<StaffTelecomProvidersPage />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    const table = await screen.findByRole('table');
    expect(within(within(table).getAllByRole('row')[1]).getByText('Beta Voice')).toBeInTheDocument();
    expect(screen.getByText(/2 providers need action/)).toBeInTheDocument();
  });

  it('shows an error state with retry', async () => {
    fetchProviders.mockRejectedValueOnce(new Error('forbidden'));
    render(<StaffTelecomProvidersPage />);
    expect(await screen.findByText(/Couldn't load providers/i)).toBeInTheDocument();
    fetchProviders.mockResolvedValue(ROWS);
    fireEvent.click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    fetchProviders.mockResolvedValue([]);
    render(<StaffTelecomProvidersPage />);
    expect(await screen.findByText(/No providers yet/i)).toBeInTheDocument();
  });

  it('refuses to mark a provider "listed" without number, date and proof (no API call), then saves a complete one', async () => {
    fetchProviders.mockResolvedValue(ROWS);
    render(<StaffTelecomProvidersPage />);
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Alpha Carrier' }));
    fireEvent.change(screen.getByLabelText('RMD status'), { target: { value: 'listed' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(await screen.findByText(/Enter the RMD number exactly/i)).toBeInTheDocument();
    expect(saveProvider).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('RMD number'), { target: { value: 'N-1' } });
    fireEvent.change(screen.getByLabelText('RMD checked on'), { target: { value: '2020-01-02' } });
    fireEvent.change(screen.getByLabelText('Where the proof is kept'), { target: { value: 'ticket-9' } });
    saveProvider.mockResolvedValue(row({ id: 'p-a', provider_name: 'Alpha Carrier', rmd_status: 'listed', rmd_number: 'N-1', rmd_verified_on: '2020-01-02', rmd_evidence_ref: 'ticket-9' }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(saveProvider).toHaveBeenCalledTimes(1));
    expect(saveProvider.mock.calls[0][0]).toMatchObject({ id: 'p-a', rmd_status: 'listed', rmd_number: 'N-1' });
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Alpha Carrier saved', 'success'));
  });

  it('adds a provider and validates the name first', async () => {
    fetchProviders.mockResolvedValue(ROWS);
    render(<StaffTelecomProvidersPage />);
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: /add provider/i }));
    expect(await screen.findByText(/Enter the provider name/i)).toBeInTheDocument();
    expect(addProvider).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Provider name'), { target: { value: 'Gamma Telecom' } });
    addProvider.mockResolvedValue(row({ id: 'p-c', provider_name: 'Gamma Telecom' }));
    fireEvent.click(screen.getByRole('button', { name: /add provider/i }));
    await waitFor(() => expect(addProvider).toHaveBeenCalledWith('Gamma Telecom', ''));
    expect(await screen.findByText('Gamma Telecom')).toBeInTheDocument();
  });
});
