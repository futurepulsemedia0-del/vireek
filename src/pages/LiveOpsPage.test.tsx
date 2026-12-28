import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

const m = vi.hoisted(() => ({ calls: vi.fn(), snapshot: vi.fn(), handoff: vi.fn(), auth: { isOwner: true, permissions: {} as Record<string, boolean> } }));

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/realtime', () => ({ useRealtimeSubscription: () => 'live' }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ profile: { id: 'owner' }, teamMember: { account_owner_id: 'owner' }, user: { id: 'owner' }, ...m.auth }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock('@/lib/liveCalls', async (original) => ({
  ...(await original<typeof import('@/lib/liveCalls')>()),
  fetchLiveCalls: m.calls,
  fetchLines: vi.fn(async () => []),
  requestHandoff: m.handoff,
}));
vi.mock('@/lib/liveOpsApi', () => ({ loadOpsSnapshot: m.snapshot, fetchCustomerContext: vi.fn() }));

import { LiveOpsPage } from './LiveOpsPage';

const empty = { queue: [], businessName: '', conversations: [], messages: [], voicemails: [], triage: [], failed: [] };
const emergency = {
  id: 'c1', vapi_call_id: 'vapi-1', status: 'in_progress', started_at: new Date().toISOString(), ended_at: null, is_emergency: true, wants_human: false,
  human_transfer_requested: false, sentiment: 'neutral', sentiment_score: 0, caller_phone: '+15125550199', caller_name: 'Dana Real', intent: 'emergency',
  handoff_status: 'none', last_line_role: 'caller', last_line_preview: 'I smell gas',
};
const show = (url = '/dashboard/live-ops') => render(<MemoryRouter initialEntries={[url]}><LiveOpsPage /></MemoryRouter>);

describe('LiveOpsPage', () => {
  beforeEach(() => {
    m.auth = { isOwner: true, permissions: {} };
    m.calls.mockReset().mockResolvedValue([emergency]);
    m.snapshot.mockReset().mockResolvedValue(empty);
    m.handoff.mockReset().mockResolvedValue({ destinationHint: '••42' });
  });

  it('asks for confirmation before it takes over a call', async () => {
    show();
    await screen.findByRole('list', { name: 'Work queue' });
    fireEvent.keyDown(document.body, { key: 'Enter' });
    await screen.findByText('Take over this call?');
    expect(m.handoff).not.toHaveBeenCalled();
  });

  it('never exposes numbers on the TV wall', async () => {
    show('/dashboard/live-ops?view=wall&tv=1');
    await screen.findByText('Read only. Phone numbers are masked.');
    expect(document.body.textContent).not.toContain('5125550199');
    expect(document.body.textContent).not.toContain('I smell gas');
  });

  it('does not read live calls without the permission', async () => {
    m.auth = { isOwner: false, permissions: { can_manage_numbers: false } };
    show('/dashboard/live-ops?view=wall');
    await screen.findByText(/need the Manage Numbers permission/);
    expect(m.calls).not.toHaveBeenCalled();
  });

  it('says which source failed and still shows the rest', async () => {
    m.snapshot.mockResolvedValue({ ...empty, failed: ['voicemails'] });
    show();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('voicemail'));
    expect(screen.getByRole('list', { name: 'Work queue' })).toBeTruthy();
  });
});
