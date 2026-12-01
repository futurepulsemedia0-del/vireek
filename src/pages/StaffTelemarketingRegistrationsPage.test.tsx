import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { RegistrationRow } from '@/lib/telemarketingRegistrations';

const fetchRegistrations = vi.fn();
const saveRegistration = vi.fn();
const toast = vi.fn();
vi.mock('@/lib/telemarketingRegistrationsApi', () => ({
  fetchRegistrations: (...a: unknown[]) => fetchRegistrations(...a),
  saveRegistration: (...a: unknown[]) => saveRegistration(...a),
}));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast }) }));

import { StaffTelemarketingRegistrationsPage } from './StaffTelemarketingRegistrationsPage';

const row = (o: Partial<RegistrationRow>): RegistrationRow => ({
  id: 'id-tx', state_code: 'TX', requirement: 'unknown', responsible_party: 'undetermined', status: 'not_assessed',
  registration_number: null, effective_on: null, expires_on: null, bond_amount_cents: null, bond_expires_on: null,
  reminder_days: 60, owner: null, legal_basis: null, counsel_reviewed_on: null, notes: null,
  updated_at: '2027-01-01T00:00:00Z', updated_by: null, ...o,
});

const ROWS = [
  row({ id: 'id-tx', state_code: 'TX' }),
  row({ id: 'id-fl', state_code: 'FL', status: 'lapsed', requirement: 'registration', responsible_party: 'vireek', registration_number: 'F-1' }),
  row({ id: 'id-ca', state_code: 'CA', status: 'not_required', requirement: 'none' }),
];

beforeEach(() => { fetchRegistrations.mockReset(); saveRegistration.mockReset(); toast.mockReset(); });

describe('StaffTelemarketingRegistrationsPage', () => {
  it('shows a loading status, then the table with the most urgent state first', async () => {
    fetchRegistrations.mockResolvedValue(ROWS);
    render(<StaffTelemarketingRegistrationsPage />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    const table = await screen.findByRole('table');
    const bodyRows = within(table).getAllByRole('row').slice(1);
    expect(within(bodyRows[0]).getByText(/Florida/)).toBeInTheDocument(); // lapsed before not-assessed before not-required
    expect(within(bodyRows[2]).getByText(/California/)).toBeInTheDocument();
  });

  it('lists lapsed states in the reminders and counts the rest', async () => {
    fetchRegistrations.mockResolvedValue(ROWS);
    render(<StaffTelemarketingRegistrationsPage />);
    expect(await screen.findByText(/1 state needs action/)).toBeInTheDocument();
    expect(screen.getByText(/1 not assessed/)).toBeInTheDocument();
  });

  it('shows an error state with retry', async () => {
    fetchRegistrations.mockRejectedValueOnce(new Error('forbidden'));
    render(<StaffTelemarketingRegistrationsPage />);
    expect(await screen.findByText(/Couldn't load registrations/i)).toBeInTheDocument();
    fetchRegistrations.mockResolvedValue(ROWS);
    fireEvent.click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('shows the empty state when the migration has not seeded any rows', async () => {
    fetchRegistrations.mockResolvedValue([]);
    render(<StaffTelemarketingRegistrationsPage />);
    expect(await screen.findByText(/No states in the tracker/i)).toBeInTheDocument();
  });

  it('filters by search text and offers to clear when nothing matches', async () => {
    fetchRegistrations.mockResolvedValue(ROWS);
    render(<StaffTelemarketingRegistrationsPage />);
    await screen.findByRole('table');
    fireEvent.change(screen.getByLabelText(/Search state/i), { target: { value: 'zzz' } });
    expect(await screen.findByText(/No matching states/i)).toBeInTheDocument();
  });

  it('blocks an invalid save client-side (no API call) and saves a valid one', async () => {
    fetchRegistrations.mockResolvedValue(ROWS);
    render(<StaffTelemarketingRegistrationsPage />);
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Texas' }));

    // "In progress" without a requirement is rejected before any request is sent.
    const panel = within(screen.getByRole('region', { name: /Edit Texas/ })); // the list filter is also labelled "Status"
    fireEvent.change(panel.getByLabelText('Status'), { target: { value: 'in_progress' } });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    expect(await screen.findByText(/Choose what this state requires/i)).toBeInTheDocument();
    expect(saveRegistration).not.toHaveBeenCalled();

    fireEvent.change(panel.getByLabelText(/What the state requires/i), { target: { value: 'bond' } });
    saveRegistration.mockResolvedValue(row({ id: 'id-tx', state_code: 'TX', status: 'in_progress', requirement: 'bond' }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(saveRegistration).toHaveBeenCalledTimes(1));
    expect(saveRegistration.mock.calls[0][0]).toMatchObject({ id: 'id-tx', status: 'in_progress', requirement: 'bond' });
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Texas saved', 'success'));
  });

  it('keeps the form open and reports the error when saving fails', async () => {
    fetchRegistrations.mockResolvedValue(ROWS);
    saveRegistration.mockRejectedValue(new Error('permission denied'));
    render(<StaffTelemarketingRegistrationsPage />);
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Texas' }));
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('permission denied', 'error'));
    expect(screen.getByRole('heading', { name: /Edit Texas/ })).toBeInTheDocument();
  });
});
