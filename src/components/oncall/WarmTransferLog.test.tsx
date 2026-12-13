import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const { fetchRows } = vi.hoisted(() => ({ fetchRows: vi.fn() }));
vi.mock('@/lib/warmTransferLog', async () => {
  const actual = await vi.importActual<typeof import('@/lib/warmTransferLog')>('@/lib/warmTransferLog');
  return { ...actual, fetchWarmTransferAttempts: (...a: unknown[]) => fetchRows(...a) };
});

import { WarmTransferLog } from '@/components/oncall/WarmTransferLog';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'r1', created_at: '2029-01-14T10:00:00Z', source: 'on_call_rotation', transfer_mode: 'warm_message', status: 'unconfirmed',
  shadow: false, initiated_by: 'ai', destination_last4: '4417', ...over,
});

beforeEach(() => fetchRows.mockReset());
afterEach(cleanup);

describe('WarmTransferLog', () => {
  it('shows a loading state, then the transfers with readable labels and only the last four digits', async () => {
    fetchRows.mockResolvedValue([row(), row({ id: 'r2', status: 'no_answer', source: 'profile_escalation', transfer_mode: 'cold', initiated_by: 'operator', destination_last4: '0009' })]);
    render(<WarmTransferLog />);
    expect(screen.getByRole('status')).toHaveTextContent(/loading transfers/i);
    expect(await screen.findByText('Not confirmed')).toBeInTheDocument();
    expect(screen.getByText('No answer')).toBeInTheDocument();
    expect(screen.getByText(/On-call rotation · Warm transfer with briefing · AI assistant/)).toBeInTheDocument();
    expect(screen.getByText(/Escalation number · Direct transfer · Team member/)).toBeInTheDocument();
    expect(screen.getByText('Number ending 4417')).toBeInTheDocument();
    expect(screen.getByText('Number ending 0009')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\+\d{7,}/);
  });

  it('marks shadow rows with a text badge', async () => {
    fetchRows.mockResolvedValue([row({ shadow: true })]);
    render(<WarmTransferLog />);
    const badge = await screen.findByText('Log only');
    expect(badge).toHaveAttribute('title', 'Recorded only. The call followed the normal routing.');
  });

  it('shows an empty state', async () => {
    fetchRows.mockResolvedValue([]);
    render(<WarmTransferLog />);
    expect(await screen.findByText('No transfers yet.')).toBeInTheDocument();
  });

  it('shows an error with a working retry', async () => {
    fetchRows.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce([row()]);
    render(<WarmTransferLog />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load transfers.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Not confirmed')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(fetchRows).toHaveBeenCalledTimes(2);
  });

  it('falls back to the raw value for an unknown enum value instead of crashing', async () => {
    fetchRows.mockResolvedValue([row({ status: 'brand_new_status', source: 'brand_new_source' })]);
    render(<WarmTransferLog />);
    expect(await screen.findByText('brand_new_status')).toBeInTheDocument();
  });

  it('does not update state after unmount', async () => {
    let resolve: (v: unknown[]) => void = () => {};
    fetchRows.mockReturnValue(new Promise((r) => { resolve = r; }));
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = render(<WarmTransferLog />);
    unmount();
    resolve([row()]);
    await Promise.resolve();
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });
});
