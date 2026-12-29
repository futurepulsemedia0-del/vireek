import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IndustryRegionPacksPage } from './IndustryRegionPacksPage';

const h = vi.hoisted(() => ({ toggle: vi.fn(), toast: vi.fn(), auth: {} as Record<string, unknown>, lang: 'en' }));
vi.mock('react-i18next', async (orig) => ({ ...(await orig<typeof import('react-i18next')>()), useTranslation: () => ({ t: (k: string) => k, i18n: { language: h.lang } }) }));
vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/hooks/useRegionalPacks', () => ({
  useRegionalPacks: () => ({ packs: [], status: 'ready', error: null, reload: vi.fn(), toggle: h.toggle, isEnabled: () => false }),
}));
vi.mock('@/lib/supabase', () => {
  const q: Record<string, unknown> = {};
  for (const k of ['select', 'eq', 'in', 'order']) q[k] = () => q;
  q.limit = async () => ({ data: [], error: null });
  q.maybeSingle = async () => ({ data: { vertical_id: 'home_services' }, error: null });
  return { supabase: { from: () => q } };
});

const view = () => render(<MemoryRouter><IndustryRegionPacksPage /></MemoryRouter>);
const owner = { user: { id: 'u1' }, isOwner: true, teamMember: null, permissions: {}, profile: { company_name: 'Acme' } };
const btn = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

beforeEach(() => { h.auth = owner; h.lang = 'en'; h.toggle.mockReset().mockResolvedValue(undefined); h.toast.mockReset(); });
afterEach(cleanup);

describe('IndustryRegionPacksPage', () => {
  it('writes only after confirmation, then rolls back', async () => {
    view();
    fireEvent.click(btn('Apply pack'));
    expect(h.toggle).not.toHaveBeenCalled();
    fireEvent.click(btn('Confirm'));
    await waitFor(() => expect(h.toggle).toHaveBeenCalledWith('US', true));
    await waitFor(() => expect(btn('Roll back last change').disabled).toBe(false));
    fireEvent.click(btn('Roll back last change'));
    await waitFor(() => expect(h.toggle).toHaveBeenLastCalledWith('US', false));
  });

  it('blocks a member without permission and hides the owner log', () => {
    h.auth = { ...owner, isOwner: false, teamMember: { account_owner_id: 'u1' } };
    view();
    expect(btn('Apply pack').disabled).toBe(true);
    expect(screen.queryByText('Change log')).toBeNull();
  });

  it('keeps rollback disabled when the write fails', async () => {
    h.toggle.mockRejectedValue(new Error('denied'));
    view();
    fireEvent.click(btn('Apply pack'));
    fireEvent.click(btn('Confirm'));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith('denied', 'error'));
    expect(btn('Roll back last change').disabled).toBe(true);
  });

  it('renders Persian, right to left', () => {
    h.lang = 'fa';
    const { container } = view();
    expect(btn('اعمال بسته')).toBeTruthy();
    expect(container.querySelector('[dir="rtl"]')).not.toBeNull();
  });
});
