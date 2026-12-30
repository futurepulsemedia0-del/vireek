import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import '@/i18n';
import { MaWorkspacePage } from './MaWorkspacePage';

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth.value }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/components/sarah/SarahOrb', () => ({ SarahOrb: () => null }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/maWorkspaceApi', () => ({
  fetchTargets: vi.fn().mockResolvedValue([{ id: 't1', name: 'Alpha Cooling', stage: 5, source: 'broker', ownerLabel: 'Sam', askCents: 100000, revenueCents: null, ebitdaCents: null, multiple: 4, adjustmentsCents: 0, competitorOverlap: true, acquisitionId: null }]),
}));
const show = () => render(<MemoryRouter><MaWorkspacePage /></MemoryRouter>);

describe('MaWorkspacePage', () => {
  it('lists targets, filters them and exposes six tabs', async () => {
    auth.value = { isOwner: true, profile: { id: 'o1' }, permissions: {}, loading: false, profileLoading: false };
    show();
    expect(await screen.findByText('Alpha Cooling')).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(6);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(screen.queryByText('Alpha Cooling')).not.toBeInTheDocument();
  });
  it('blocks a member without permission', () => {
    auth.value = { isOwner: false, teamMember: { account_owner_id: 'o1' }, permissions: {}, loading: false, profileLoading: false };
    show();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });
});
