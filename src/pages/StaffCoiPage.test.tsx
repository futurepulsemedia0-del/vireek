import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const api = {
  fetchMyCoiStatus: vi.fn(),
  fetchCoiDeclarations: vi.fn(),
  submitCoiDeclaration: vi.fn(),
  submitCoiAttestation: vi.fn(),
  withdrawCoiDeclaration: vi.fn(),
  reviewCoiDeclaration: vi.fn(),
};
const toast = vi.fn();
let role: 'owner' | 'admin' | 'member' = 'member';

vi.mock('@/lib/coiApi', () => ({
  fetchMyCoiStatus: (...a: unknown[]) => api.fetchMyCoiStatus(...a),
  fetchCoiDeclarations: (...a: unknown[]) => api.fetchCoiDeclarations(...a),
  submitCoiDeclaration: (...a: unknown[]) => api.submitCoiDeclaration(...a),
  submitCoiAttestation: (...a: unknown[]) => api.submitCoiAttestation(...a),
  withdrawCoiDeclaration: (...a: unknown[]) => api.withdrawCoiDeclaration(...a),
  reviewCoiDeclaration: (...a: unknown[]) => api.reviewCoiDeclaration(...a),
}));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, profile: { id: 'me', role } }) }));

import { StaffCoiPage } from './StaffCoiPage';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'd1', declarantId: 'me', kind: 'interest', interestType: 'financial_stake', counterparty: 'Acme Supplies',
  description: 'I hold shares in Acme Supplies.', declaredOn: '2029-03-01', status: 'pending_review', reviewedBy: null,
  reviewedAt: null, reviewNote: null, selfReviewed: false, withdrawnAt: null, ...over,
});

beforeEach(() => {
  Object.values(api).forEach((m) => m.mockReset());
  toast.mockReset();
  role = 'member';
  api.fetchMyCoiStatus.mockResolvedValue({ lastAttestedOn: null, dueOn: null, state: 'never' });
  api.fetchCoiDeclarations.mockResolvedValue([]);
});

describe('StaffCoiPage', () => {
  it('shows loading, then the empty state and the "never declared" banner', async () => {
    render(<StaffCoiPage />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(await screen.findByText(/No declarations yet/i)).toBeInTheDocument();
    expect(screen.getByText(/have not made your annual declaration/i)).toBeInTheDocument();
  });

  it('shows an error state with retry', async () => {
    api.fetchCoiDeclarations.mockRejectedValueOnce(new Error('boom'));
    render(<StaffCoiPage />);
    expect(await screen.findByText(/Could not load your declarations/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByText(/No declarations yet/i)).toBeInTheDocument();
  });

  it('blocks an invalid declaration client-side (no API call)', async () => {
    render(<StaffCoiPage />);
    await screen.findByText(/No declarations yet/i);
    fireEvent.click(screen.getByRole('button', { name: /submit declaration/i }));
    expect(await screen.findByText(/Choose a type of interest/i)).toBeInTheDocument();
    expect(api.submitCoiDeclaration).not.toHaveBeenCalled();
  });

  it('submits a valid declaration with trimmed values', async () => {
    api.submitCoiDeclaration.mockResolvedValue('d1');
    render(<StaffCoiPage />);
    await screen.findByText(/No declarations yet/i);
    fireEvent.change(screen.getByLabelText(/Type of interest/i), { target: { value: 'financial_stake' } });
    fireEvent.change(screen.getByLabelText(/Person or organisation/i), { target: { value: 'Acme Supplies' } });
    fireEvent.change(screen.getByLabelText(/What is the interest/i), { target: { value: 'I hold shares in Acme Supplies.' } });
    fireEvent.click(screen.getByRole('button', { name: /submit declaration/i }));
    await waitFor(() => expect(api.submitCoiDeclaration).toHaveBeenCalledTimes(1));
    expect(api.submitCoiDeclaration.mock.calls[0][0]).toMatchObject({ interestType: 'financial_stake', counterparty: 'Acme Supplies' });
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/submitted for review/i), 'success'));
  });

  it('keeps the annual declaration disabled until the checkbox is ticked', async () => {
    api.submitCoiAttestation.mockResolvedValue('a1');
    render(<StaffCoiPage />);
    await screen.findByText(/No declarations yet/i);
    const btn = screen.getByRole('button', { name: /submit annual declaration/i });
    expect(btn).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/declarations are complete and current/i));
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    await waitFor(() => expect(api.submitCoiAttestation).toHaveBeenCalledTimes(1));
  });

  it('offers review controls to reviewers only', async () => {
    api.fetchCoiDeclarations.mockResolvedValue([row()]);
    const { unmount } = render(<StaffCoiPage />);
    await screen.findByText(/Acme Supplies/);
    expect(screen.queryByRole('button', { name: /save review/i })).not.toBeInTheDocument();
    unmount();
    role = 'owner';
    render(<StaffCoiPage />);
    expect(await screen.findByRole('button', { name: /save review/i })).toBeInTheDocument();
  });

  it('requires a note for non-cleared review statuses', async () => {
    role = 'owner';
    api.fetchCoiDeclarations.mockResolvedValue([row({ declarantId: 'someone-else' })]);
    api.reviewCoiDeclaration.mockResolvedValue(undefined);
    render(<StaffCoiPage />);
    await screen.findByText(/Acme Supplies/);
    fireEvent.change(screen.getByLabelText(/Set status/i), { target: { value: 'mitigation_required' } });
    fireEvent.click(screen.getByRole('button', { name: /save review/i }));
    expect(await screen.findByText(/A note is required/i)).toBeInTheDocument();
    expect(api.reviewCoiDeclaration).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/^Note$/i), { target: { value: 'Recuse from Acme decisions.' } });
    fireEvent.click(screen.getByRole('button', { name: /save review/i }));
    await waitFor(() => expect(api.reviewCoiDeclaration).toHaveBeenCalledWith('d1', 'mitigation_required', 'Recuse from Acme decisions.'));
  });

  it('flags self-reviewed declarations and hides Withdraw on other people\'s rows', async () => {
    role = 'owner';
    api.fetchCoiDeclarations.mockResolvedValue([row({ declarantId: 'someone-else', selfReviewed: true, status: 'cleared' })]);
    render(<StaffCoiPage />);
    expect(await screen.findByText(/not independent/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^withdraw$/i })).not.toBeInTheDocument();
  });
});
