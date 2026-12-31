import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const invoices = [{
  id: 'i1', invoice_number: 'INV-1', customer_name: 'Ada Lovelace', customer_email: 'ada@example.com', customer_phone: null,
  line_items: [{ description: 'Repair', quantity: 1, unit_price_cents: 12_500 }], tax_percent: 0, status: 'sent',
  due_date: '2020-01-01', sent_at: '2019-12-01T00:00:00Z', viewed_at: null, paid_at: null, created_at: '2019-12-01T00:00:00Z',
}];

vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    const rows = table === 'invoices' ? invoices : [];
    const q: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok),
    };
    for (const m of ['select', 'eq', 'is', 'order', 'range', 'limit', 'in']) q[m] = () => q;
    return q;
  };
  return { supabase: { from: builder } };
});
vi.mock('@/lib/collections', () => ({ fetchPromises: () => Promise.resolve([]), createPromise: vi.fn() }));
vi.mock('@/lib/disputesApi', () => ({ fetchDisputes: () => Promise.resolve([]) }));
vi.mock('@/components/disputes/DisputeDetailPanel', () => ({ DisputeDetailPanel: () => null }));
vi.mock('@/components/refunds/RefundDialog', () => ({ RefundDialog: () => null }));
vi.mock('@/lib/financing', () => ({ fetchFinancingOffers: () => Promise.resolve([]), FINANCING_STATUS_META: {} }));
vi.mock('@/lib/financingCenter', () => ({ estimateMonthlyCents: () => null, providerName: (x: string) => x }));
vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
const auth = { profile: { id: 'o1' }, teamMember: null, isOwner: true, permissions: { can_view_billing: true, can_issue_refunds: true } };
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
const toast = { toast: vi.fn() };
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => toast }));

import { MoneyDeskPage } from './MoneyDeskPage';

describe('MoneyDeskPage', () => {
  it('shows the overdue queue and renders every tab', async () => {
    render(<MemoryRouter><MoneyDeskPage /></MemoryRouter>);
    expect(await screen.findAllByText('Ada Lovelace')).not.toHaveLength(0);
    for (const name of ['Invoices', 'Aging radar', 'Payouts', 'Disputes & refunds', 'Financing', 'Cash desk']) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(await screen.findByRole('heading', { level: 1, name })).toBeTruthy();
    }
    fireEvent.click(screen.getByRole('button', { name: /^Remind$/ }));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
