import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';

const { showToast } = vi.hoisted(() => ({ showToast: vi.fn() }));

vi.mock('framer-motion', () => ({
  motion: { div: ({ children, className }: { children?: ReactNode; className?: string }) => <div className={className}>{children}</div> },
}));
vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children?: ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/oncall/WarmTransferLog', () => ({ WarmTransferLog: () => null }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('@/lib/supabase', () => {
  const rows: Record<string, unknown> = {
    on_call_schedules: { id: 's1', user_id: 'u1', name: 'Emergency Dispatch', rotation_type: 'weekly', handoff_hour: 9, timezone: 'America/New_York' },
    on_call_schedule_members: [{ id: 'm1', team_member_id: 'tm1', position: 0, team_member: { member_name: 'Dana Ruiz', member_phone: '+15551110001' } }],
    team_members: [{ id: 'tm1', member_name: 'Dana Ruiz', member_email: 'd@x.test' }, { id: 'tm2', member_name: 'Lee Park', member_email: 'l@x.test' }],
    escalation_tiers: [
      { id: 't1', tier_order: 1, team_member_id: null, delay_minutes: 5, notify_via: 'sms' },
      { id: 't2', tier_order: 2, team_member_id: 'tm2', delay_minutes: 10, notify_via: 'both' },
    ],
    escalation_events: [{ id: 'e1', current_tier: 2, created_at: '2029-01-14T10:00:00Z', status: 'acknowledged' }],
  };
  const from = (table: string) => {
    const ops: string[] = [];
    const b: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'order', 'limit', 'maybeSingle', 'insert', 'update', 'delete']) b[m] = () => { ops.push(m); return b; };
    b.then = (ok: (r: unknown) => unknown) => ok({ data: rows[table] ?? [], error: null });
    return b;
  };
  return { supabase: { from, rpc: () => Promise.resolve({ data: 'tm1' }) } };
});

import { OnCallPage } from '@/pages/OnCallPage';
import i18n from '@/i18n';

afterEach(async () => { cleanup(); await act(async () => { await i18n.changeLanguage('en'); }); showToast.mockReset(); });

describe('OnCallPage i18n', () => {
  it('renders the whole page in English', async () => {
    render(<OnCallPage />);
    expect(await screen.findByRole('heading', { name: 'On-Call Rotation & Escalation' })).toBeInTheDocument();
    expect(screen.getByText('Currently on call:')).toBeInTheDocument();
    expect(screen.getByText('Weekly rotation')).toBeInTheDocument();
    expect(screen.getByText(/Tier 1: Current on-call — after 5 min, via Text message/)).toBeInTheDocument();
    expect(screen.getByText(/Tier 2: Lee Park — after 10 min, via Text \+ call/)).toBeInTheDocument();
    expect(screen.getByText('Acknowledged')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Recent escalations' })).toBeInTheDocument();
  });

  it('gives the icon-only buttons accessible names', async () => {
    render(<OnCallPage />);
    await screen.findByRole('heading', { name: 'On-Call Rotation & Escalation' });
    expect(screen.getByRole('button', { name: 'Move up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move down' })).toBeDisabled();
    expect(screen.getAllByRole('button', { name: 'Remove' })).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Add member' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Delay (min)' })).toBeInTheDocument();
  });

  it('switches to German without leaving English strings behind', async () => {
    render(<OnCallPage />);
    await screen.findByRole('heading', { name: 'On-Call Rotation & Escalation' });
    await act(async () => { await i18n.changeLanguage('de'); });
    expect(await screen.findByRole('heading', { name: 'Bereitschaftsrotation & Eskalation' })).toBeInTheDocument();
    expect(screen.getByText('Aktuell in Bereitschaft:')).toBeInTheDocument();
    expect(screen.getByText(/Stufe 1: Aktuelle Bereitschaft — nach 5 Min., per SMS/)).toBeInTheDocument();
    expect(screen.getByText('Bestätigt')).toBeInTheDocument();
    expect(screen.queryByText('Recent escalations')).toBeNull();
    expect(screen.queryByText('Escalation tiers')).toBeNull();
    const list = screen.getByRole('heading', { name: 'Letzte Eskalationen' }).parentElement!;
    expect(within(list).queryByText('Acknowledged')).toBeNull();
  });
});
