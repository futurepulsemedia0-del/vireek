import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({ user: null as { id: string } | null, isStaff: false, reject: false }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: () => (h.reject ? Promise.reject(new Error('rls')) : Promise.resolve({ data: { is_staff: h.isStaff } })) }),
      }),
    }),
  },
}));

import { ClaimsExpiryBanner } from '@/components/trust/ClaimsExpiryBanner';

// Far future: every verified claim in the real register is past its review window, so there is always something to report.
const FUTURE = new Date('2099-01-01T00:00:00Z');

beforeEach(() => { h.user = null; h.isStaff = false; h.reject = false; });
afterEach(cleanup);

describe('ClaimsExpiryBanner', () => {
  it('shows expired claims to staff only', async () => {
    h.user = { id: 'u1' }; h.isStaff = true;
    render(<ClaimsExpiryBanner now={FUTURE} />);
    const banner = await screen.findByRole('status');
    expect(banner).toHaveTextContent(/Staff only/);
    expect(banner).toHaveTextContent(/expired/);
    expect(banner).toHaveTextContent('sla.uptime-commitment');
  });

  it('renders nothing for a signed-in non-staff user', async () => {
    h.user = { id: 'u2' }; h.isStaff = false;
    render(<ClaimsExpiryBanner now={FUTURE} />);
    await Promise.resolve();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('renders nothing for a visitor who is not signed in', () => {
    render(<ClaimsExpiryBanner now={FUTURE} />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('renders nothing when the role lookup fails (fails closed)', async () => {
    h.user = { id: 'u1' }; h.reject = true;
    render(<ClaimsExpiryBanner now={FUTURE} />);
    await Promise.resolve();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
