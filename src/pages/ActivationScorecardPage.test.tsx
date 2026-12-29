import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ActivationScorecardPage } from './ActivationScorecardPage';

vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: undefined, isOwner: true }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/hooks/useGettingStarted', () => ({
  useGettingStarted: () => ({ status: 'ready', steps: [], summary: { next: null }, refreshing: false, refresh: vi.fn(), skipStep: vi.fn(), unskipStep: vi.fn() }),
}));

describe('ActivationScorecardPage', () => {
  it('shows no invented score and hides staff notes from customers', () => {
    render(<MemoryRouter><ActivationScorecardPage /></MemoryRouter>);
    expect(screen.getByText('Not enough data to score')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'ADR' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Premortem' })).toBeNull();
  });
});
