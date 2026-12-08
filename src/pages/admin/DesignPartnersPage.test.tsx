import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DesignPartnersPage } from '@/pages/admin/DesignPartnersPage';
import { toDesignPartner, toGrantableFlag, toPartnerFlag } from '@/lib/designPartners';

vi.mock('@/components/Header', () => ({ Header: () => null }));
vi.mock('@/lib/seo', () => ({ useSEO: () => undefined }));

const toast = vi.fn();
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast }) }));

const api = vi.hoisted(() => ({
  listPartners: vi.fn(), createPartner: vi.fn(), updatePartner: vi.fn(), deletePartner: vi.fn(),
  listPartnerFlags: vi.fn(), listGrantableFlags: vi.fn(), grantFlag: vi.fn(), revokeFlag: vi.fn(), listPartnerAudit: vi.fn(),
}));
vi.mock('@/lib/designPartnersApi', () => api);

const searchTenants = vi.hoisted(() => vi.fn());
vi.mock('@/lib/featureFlagsApi', () => ({ searchTenants }));

const raw = (over: Record<string, unknown> = {}) => ({
  id: 'p1', tenant_id: '11111111-1111-4111-8111-111111111111', display_name: 'Alpha Heating', status: 'active', segment: 'hvac',
  focus_areas: ['dispatch'], started_on: '2029-03-01', ended_on: null, feedback_cadence: 'monthly', last_feedback_on: '2029-03-01',
  next_feedback_due_on: '2029-03-29', feedback_overdue: true, agreement_status: 'signed', agreement_ref: null, notes: null,
  tenant_email: 'alpha@example.com', company_name: 'Alpha Heating Ltd', plan: 'pro', flag_grants: 1, updated_at: '2029-03-10T10:00:00Z', ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  window.scrollTo = vi.fn();
  api.listPartners.mockResolvedValue([
    toDesignPartner(raw()),
    toDesignPartner(raw({ id: 'p2', display_name: 'Beta Plumbing', status: 'prospect', tenant_id: null, agreement_status: 'draft', flag_grants: 0, feedback_overdue: false, company_name: null, tenant_email: null })),
    toDesignPartner(raw({ id: 'p3', display_name: 'Gamma Electric', status: 'ended', flag_grants: 0, feedback_overdue: false })),
  ]);
  api.listGrantableFlags.mockResolvedValue([
    toGrantableFlag({ id: 'f1', key: 'new_board', name: 'New board', enabled: true, risk: 'low' }),
    toGrantableFlag({ id: 'f2', key: 'billing_rewrite', name: 'Billing rewrite', enabled: true, risk: 'high' }),
  ]);
  api.listPartnerFlags.mockResolvedValue([toPartnerFlag({ flag_id: 'f0', flag_key: 'old_flag', flag_name: 'Old flag', risk: 'low', flag_enabled: true, override_state: 'on', override_is_programme: true, granted_at: '2029-03-02T10:00:00Z' })]);
  api.listPartnerAudit.mockResolvedValue([{ id: 1, action: 'flag_grant', changes: { flag_key: 'old_flag' }, created_at: '2029-03-02T10:00:00Z', actor_email: 'staff@vireek.com' }]);
  api.createPartner.mockResolvedValue(undefined);
  api.grantFlag.mockResolvedValue(undefined);
  searchTenants.mockResolvedValue([]);
});
afterEach(() => cleanup());

describe('DesignPartnersPage', () => {
  it('lists open partners with a summary and hides finished ones by default', async () => {
    render(<DesignPartnersPage />);
    expect(await screen.findByText('Alpha Heating')).toBeTruthy();
    expect(screen.getByText('Beta Plumbing')).toBeTruthy();
    expect(screen.queryByText('Gamma Electric')).toBeNull();
    expect(screen.getByText('Feedback overdue')).toBeTruthy();
    expect(screen.getByText('No account linked yet')).toBeTruthy();
  });

  it('shows finished partners when the status filter is widened', async () => {
    render(<DesignPartnersPage />);
    await screen.findByText('Alpha Heating');
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'all' } });
    expect(await screen.findByText('Gamma Electric')).toBeTruthy();
  });

  it('filters by search text', async () => {
    render(<DesignPartnersPage />);
    await screen.findByText('Alpha Heating');
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'plumbing' } });
    expect(screen.queryByText('Alpha Heating')).toBeNull();
    expect(screen.getByText('Beta Plumbing')).toBeTruthy();
  });

  it('refuses to save an active partner without a signed agreement and never calls the API', async () => {
    render(<DesignPartnersPage />);
    await screen.findByText('Alpha Heating');
    fireEvent.click(screen.getByRole('button', { name: /New partner/ }));
    fireEvent.change(screen.getByLabelText(/^Label/), { target: { value: 'Delta Roofing' } });
    fireEvent.change(screen.getAllByLabelText('Status')[0]!, { target: { value: 'active' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register partner' }));
    expect(await screen.findByText('An active partner needs a signed agreement.')).toBeTruthy();
    expect(api.createPartner).not.toHaveBeenCalled();
  });

  it('registers a prospect with a business label only', async () => {
    render(<DesignPartnersPage />);
    await screen.findByText('Alpha Heating');
    fireEvent.click(screen.getByRole('button', { name: /New partner/ }));
    fireEvent.change(screen.getByLabelText(/^Label/), { target: { value: 'Delta Roofing' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register partner' }));
    await waitFor(() => expect(api.createPartner).toHaveBeenCalledTimes(1));
    expect(api.createPartner.mock.calls[0]![0]).toMatchObject({ display_name: 'Delta Roofing', status: 'prospect', tenant_id: null, focus_areas: [] });
    expect(toast).toHaveBeenCalledWith('Partner registered.', 'success');
  });

  it('rejects an email address used as the label', async () => {
    render(<DesignPartnersPage />);
    await screen.findByText('Alpha Heating');
    fireEvent.click(screen.getByRole('button', { name: /New partner/ }));
    fireEvent.change(screen.getByLabelText(/^Label/), { target: { value: 'jo@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Register partner' }));
    expect(await screen.findByText(/business label/)).toBeTruthy();
    expect(api.createPartner).not.toHaveBeenCalled();
  });

  it('opens the access panel, blocks high-risk flags and grants a low-risk one', async () => {
    render(<DesignPartnersPage />);
    await screen.findByText('Alpha Heating');
    fireEvent.click(screen.getAllByRole('button', { name: /Access & history/ })[0]!);
    expect(await screen.findByText('Old flag')).toBeTruthy();
    expect(screen.getByText('Live for partner')).toBeTruthy();
    const select = (await screen.findByLabelText('Grant a flag')) as HTMLSelectElement;
    const high = Array.from(select.options).find((o) => o.value === 'f2')!;
    expect(high.disabled).toBe(true);
    expect(high.textContent).toMatch(/two-person/);
    fireEvent.change(select, { target: { value: 'f1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Grant' }));
    await waitFor(() => expect(api.grantFlag).toHaveBeenCalledWith('p1', 'f1'));
  });

  it('does not offer grants for a partner that is not active', async () => {
    render(<DesignPartnersPage />);
    await screen.findByText('Beta Plumbing');
    fireEvent.click(screen.getAllByRole('button', { name: /Access & history/ })[1]!);
    expect(await screen.findByText(/Link an account to this partner before granting flags/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Grant' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows an error with retry when the list cannot be loaded', async () => {
    api.listPartners.mockRejectedValueOnce(new Error('Could not load design partners.'));
    render(<DesignPartnersPage />);
    expect(await screen.findByText('Could not load design partners.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText('Alpha Heating')).toBeTruthy();
  });
});
