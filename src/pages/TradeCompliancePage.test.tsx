import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TradeCompliancePage } from './TradeCompliancePage';

const auth = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const fetchLogRange = vi.hoisted(() => vi.fn());
const api = vi.hoisted(() => ({
  usage: vi.fn(), options: vi.fn(), reviews: vi.fn(), shifts: vi.fn(), places: vi.fn(), nodes: vi.fn(),
}));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth.value }));
vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/lib/supabase', () => ({ supabase: {
    from: () => {
      const result = { data: [], error: null };
      const q = { select: () => q, is: () => q, order: () => q, limit: async () => result };
      return q;
    },
  },
}));
vi.mock('@/lib/refrigerantCompliance', () => ({ fetchLogRange }));
vi.mock('@/lib/pesticideReportsApi', () => ({ fetchUsageReport: api.usage }));
vi.mock('@/lib/breakComplianceApi', () => ({ getBreakOptions: api.options, listReviews: api.reviews, listShiftsForReport: api.shifts }));
vi.mock('@/lib/temporalRegulationApi', () => ({ fetchJurisdictions: api.places, fetchNodes: api.nodes }));

const show = (tab = 'refrigerant') =>
  render(<MemoryRouter initialEntries={[`/?tab=${tab}`]}><TradeCompliancePage /></MemoryRouter>);

describe('TradeCompliancePage', () => {
  beforeEach(() => {
    fetchLogRange.mockReset().mockResolvedValue([]);
    api.usage.mockResolvedValue({
      entry_count: 1, voided_count: 0, truncated: false,
      rows: [{ product_name: 'Product A', performed_at: '2026-12-01T10:00:00Z' }],
    });
    api.options.mockResolvedValue({ can_manage: true, settings: {}, members: [] });
    api.shifts.mockResolvedValue([]);
    api.reviews.mockResolvedValue([]);
    api.places.mockResolvedValue([{ id: 'j1', name: 'Texas' }]);
    api.nodes.mockResolvedValue([{ id: 'n1', jurisdiction_id: 'j1', title: 'Rule A', authority: null }]);
    auth.value = { isOwner: true, profile: { id: 'o1' }, teamMember: null, permissions: {} };
  });

  it('shows the empty state when there are no records', async () => {
    show();
    expect(await screen.findByText('No records to show.')).toBeTruthy();
  });

  it('shows retry when loading fails', async () => {
    fetchLogRange.mockRejectedValue(new Error('x'));
    show();
    expect(await screen.findByText('This section could not be loaded.')).toBeTruthy();
  });

  it('loads nothing without permission', () => {
    auth.value = { isOwner: false, profile: null, teamMember: { account_owner_id: 'o1' }, permissions: { can_view_billing: false } };
    show();
    expect(screen.getByText('You do not have access to this page.')).toBeTruthy();
    expect(fetchLogRange).not.toHaveBeenCalled();
  });

  it('lists pesticide applications', async () => {
    show('pesticide');
    expect(await screen.findByText('Product A')).toBeTruthy();
  });

  it('shows the empty state for breaks and queries the account owner', async () => {
    show('breaks');
    expect(await screen.findByText('No records to show.')).toBeTruthy();
    expect(api.shifts).toHaveBeenCalledWith('o1', expect.any(String));
  });

  it('marks a regulation without a version', async () => {
    show('regulations');
    expect(await screen.findByText('Rule A')).toBeTruthy();
    expect(screen.getByText('No version')).toBeTruthy();
  });

  it('prepares the audit report', async () => {
    show('report');
    fireEvent.click(screen.getByRole('button', { name: 'Prepare report' }));
    expect(await screen.findByText(/# Audit report/)).toBeTruthy();
  });

  it('renders the spec tab', () => {
    show('spec');
    expect(screen.getByText(/Prototype design notes/)).toBeTruthy();
  });

  it('hides export when the owner previews as technician', () => {
    show('report');
    fireEvent.change(screen.getByRole('combobox', { name: 'View as' }), { target: { value: 'technician' } });
    expect(screen.getByText('You do not have access to export.')).toBeTruthy();
  });
});
