import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '@/locales/en/instantAlerts.json';

const state = vi.hoisted(() => ({
  flag: true,
  soundOn: true,
  items: [] as Array<Record<string, unknown>>,
  rpc: vi.fn(),
  navigate: vi.fn(),
  played: [] as string[],
  toneOk: true,
}));

vi.mock('@/hooks/useFeatureFlag', () => ({ useFeatureFlag: () => state.flag }));
vi.mock('@/contexts/NotificationsContext', () => ({ useNotifications: () => ({ items: state.items, soundOn: state.soundOn }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => state.navigate }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => state.rpc(...a) } }));
vi.mock('@/i18n/instantAlertsNamespace', () => ({
  useInstantAlertsT: () => ({
    t: (key: string, o?: { n?: number }) => {
      const v = key.split('.').reduce<unknown>((acc, k) => (acc as Record<string, unknown>)?.[k], en) as string;
      return o?.n !== undefined ? v.replace('{{n}}', String(o.n)) : v;
    },
  }),
}));
vi.mock('@/lib/alertRinger', async (orig) => ({
  ...(await orig<typeof import('@/lib/alertRinger')>()),
  playBrowserTone: (t: string) => { if (state.toneOk) state.played.push(t); return state.toneOk; },
  unlockAudio: () => { state.toneOk = true; return true; },
  vibrateDevice: () => undefined,
}));

import InstantAlertBanner from './InstantAlertBanner';

const row = (id: string, type: string, extra: Record<string, unknown> = {}) => ({
  id, type, user_id: 'u', title: 't', message: `msg-${id}`, is_read: false, action_url: '/dashboard/calls',
  created_at: new Date(Date.now() - 1000).toISOString(), ...extra,
});

beforeEach(() => {
  state.flag = true; state.soundOn = true; state.items = []; state.played = []; state.toneOk = true;
  state.rpc = vi.fn().mockResolvedValue({ data: true, error: null });
  state.navigate = vi.fn();
});

describe('InstantAlertBanner', () => {
  it('renders nothing when the flag is off, even with a pending emergency, and does not ring', () => {
    state.flag = false; state.items = [row('e1', 'emergency_call')];
    const { container } = render(<InstantAlertBanner />);
    expect(container).toBeEmptyDOMElement();
    expect(state.played).toEqual([]);
  });

  it('shows the emergency first as an alert region and rings once', () => {
    state.items = [row('l1', 'new_lead'), row('e1', 'emergency_call')];
    render(<InstantAlertBanner />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Emergency call');
    expect(alert).toHaveTextContent('msg-e1');
    expect(screen.getByText('+1 more')).toBeInTheDocument();
    expect(state.played).toEqual(['emergency_call']);
  });

  it('does not ring when alert sound is off, but still shows the banner', () => {
    state.soundOn = false; state.items = [row('e1', 'emergency_call')];
    render(<InstantAlertBanner />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(state.played).toEqual([]);
  });

  it('acknowledge calls the RPC with the notification id and hides the banner', async () => {
    state.items = [row('m1', 'missed_call')];
    render(<InstantAlertBanner />);
    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith('acknowledge_notification', { p_notification_id: 'm1' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('a failed acknowledge keeps the banner and shows the error', async () => {
    state.rpc = vi.fn().mockResolvedValue({ data: false, error: null });
    state.items = [row('e1', 'emergency_call')];
    render(<InstantAlertBanner />);
    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
    expect(await screen.findByText(en.ackFailed)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('Open navigates only to same-origin paths and acknowledges', async () => {
    state.items = [row('e1', 'emergency_call', { action_url: '/dashboard/calls' })];
    const { unmount } = render(<InstantAlertBanner />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(state.navigate).toHaveBeenCalledWith('/dashboard/calls');
    await waitFor(() => expect(state.rpc).toHaveBeenCalled());
    unmount();
    state.navigate.mockClear();
    state.items = [row('e2', 'emergency_call', { action_url: 'https://evil.test/x' })];
    render(<InstantAlertBanner />);
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
    expect(state.navigate).not.toHaveBeenCalled();
  });

  it('emergency can be silenced but not dismissed; a lead can be dismissed', () => {
    state.items = [row('e1', 'emergency_call')];
    const { unmount } = render(<InstantAlertBanner />);
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Silence ringing' }));
    expect(screen.queryByRole('button', { name: 'Silence ringing' })).toBeNull();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    unmount();
    state.items = [row('l1', 'new_lead')];
    render(<InstantAlertBanner />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('an old unacknowledged alert shows but does not ring; acknowledged or read alerts do not show', () => {
    state.items = [
      row('old', 'emergency_call', { created_at: new Date(Date.now() - 5 * 60_000).toISOString() }),
      row('acked', 'emergency_call', { acknowledged_at: new Date().toISOString() }),
      row('read', 'missed_call', { is_read: true }),
    ];
    render(<InstantAlertBanner />);
    expect(screen.getByRole('alert')).toHaveTextContent('msg-old');
    expect(screen.queryByText('+1 more')).toBeNull();
    expect(state.played).toEqual([]);
  });

  it('blocked audio shows the hint; the first tap unlocks and rings', () => {
    state.toneOk = false; state.items = [row('e1', 'emergency_call')];
    render(<InstantAlertBanner />);
    expect(screen.getByTestId('instant-alert-blocked')).toBeInTheDocument();
    fireEvent.pointerDown(window);
    expect(state.played).toEqual(['emergency_call']);
    expect(screen.queryByTestId('instant-alert-blocked')).toBeNull();
  });
});
