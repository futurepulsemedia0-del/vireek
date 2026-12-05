// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';

/** Polls until the assertion stops throwing (RTL's waitFor did not retry reliably under this vitest setup). */
async function eventually(fn: () => void, ms = 3000): Promise<void> {
  const end = Date.now() + ms;
  for (;;) {
    try { fn(); return; } catch (e) { if (Date.now() > end) throw e; await new Promise((r) => setTimeout(r, 25)); }
  }
}

const rpc = vi.fn();
const settingsRow = { current: null as null | Record<string, unknown> };
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: (table: string) => ({
      select: () => ({
        maybeSingle: async () => ({ data: table === 'cc_settings' ? settingsRow.current : null, error: null }),
        order: () => ({ limit: async () => ({ data: [], error: null }) }),
      }),
    }),
  },
}));

import { CashConversionPage } from './CashConversionPage';

const SUMMARY = { open_count: '4', open_balance_cents: '220000', cash_at_risk_cents: '120000', invoiced_window_cents: '250000', dso_days: '79.2', window_days: 90 };
const AGING = [['0-15', 1, 100000], ['16-30', 0, 0], ['31-45', 1, 30000], ['46-60', 0, 0], ['61-90', 1, 80000], ['90+', 1, 10000]].map(([bucket, c, b]) => ({ bucket, invoice_count: c, balance_cents: b }));
const LIST_ROW = { invoice_id: 'i1', invoice_number: '0C', customer_name: 'Acme', payer_key: 'acme', sent_date: '2026-09-01', due_date: null, total_cents: 80000, paid_cents: 0, refunded_cents: 0, balance_cents: 80000, age_days: 83, bucket: '61-90', ap_state: null, rejection_reason: null, total_rows: 1 };
const QUEUE = [{ invoice_id: 'i1', invoice_number: '0C', customer_name: 'Acme', balance_cents: 80000, age_days: 83, action: 'escalate', priority: 80, reason_code: 'age_60_plus', rejection_reason: null }];

function serve(opts: { owner: boolean; access?: boolean }) {
  rpc.mockImplementation(async (fn: string, args?: Record<string, unknown>) => {
    const ok = (data: unknown) => ({ data, error: null });
    switch (fn) {
      case 'cc_is_owner': return ok(opts.owner);
      case 'cc_access_ok': return ok(opts.access ?? true);
      case 'cc_summary': return ok([SUMMARY]);
      case 'cc_aging': return ok(AGING);
      case 'cc_workflow_metrics': return ok([{ decided_count: 0, first_pass_rate: null, median_days_to_approval: null, approval_sample: 0, median_days_to_cash: null, cash_sample: 0, missing_evidence_pct: null, missing_evidence_sample: 0 }]);
      case 'cc_stuck_queue': return ok(QUEUE);
      case 'cc_invoice_list': return ok(args?.p_bucket === '61-90' ? [LIST_ROW] : []);
      case 'cc_data_quality': return ok([{ countable_invoices: 7, open_without_due_date: 4, without_customer_link: 0, marked_paid_with_balance: 0, open_status_zero_balance: 0, overpaid_invoices: 0 }]);
      default: return ok([]);
    }
  });
}

beforeEach(() => { rpc.mockReset(); settingsRow.current = null; });
afterEach(cleanup);

describe('CashConversionPage', () => {
  it('shows permission-denied to a non-owner without a visible settings row', async () => {
    serve({ owner: false });
    render(<CashConversionPage />);
    await eventually(() => { screen.getByText('You do not have access'); });
    expect(rpc).not.toHaveBeenCalledWith('cc_summary', expect.anything());
  });

  it('offers the owner a turn-on card when disabled, and never loads data', async () => {
    serve({ owner: true });
    render(<CashConversionPage />);
    await eventually(() => { screen.getByRole('button', { name: 'Turn on' }); });
    screen.getByText(/Turn it on to see aging/);
    expect(rpc.mock.calls.some(([fn]) => fn === 'cc_summary')).toBe(false);
  });

  it('renders numbers, a text-table alternative for aging, and drills down to the invoices', async () => {
    settingsRow.current = { user_id: 'owner-1', enabled: true, timezone: 'Europe/Berlin', digest_enabled: false, digest_lang: 'en' };
    serve({ owner: true });
    render(<CashConversionPage />);
    await eventually(() => { screen.getByText('$1,200.00'); });
    expect(screen.getByText('$1,200.00')).toBeTruthy();
    expect(screen.getByText('79.2')).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Aging' });
    expect(within(table).getAllByRole('row')).toHaveLength(7);
    fireEvent.click(within(table).getByRole('button', { name: '61-90 days' }));
    await eventually(() => expect(rpc).toHaveBeenCalledWith('cc_invoice_list', expect.objectContaining({ p_bucket: '61-90' })));
    await eventually(() => { screen.getByText('0C'); });
    expect(screen.getByRole('button', { name: /Export CSV/ })).toBeTruthy();
  });

  it('keeps working when a non-critical section fails (partial state)', async () => {
    settingsRow.current = { user_id: 'owner-1', enabled: true, timezone: 'UTC', digest_enabled: false, digest_lang: 'en' };
    serve({ owner: true });
    const base = rpc.getMockImplementation()!;
    rpc.mockImplementation(async (fn: string, a?: Record<string, unknown>) => (fn === 'cc_payer_stats' ? { data: null, error: { message: 'boom' } } : base(fn, a)));
    render(<CashConversionPage />);
    await eventually(() => { screen.getByText('$1,200.00'); });
    await eventually(() => { screen.getByText(/Some sections could not load: payers/); });
  });

  it('shows the load-failed state when summary fails', async () => {
    settingsRow.current = { user_id: 'owner-1', enabled: true, timezone: 'UTC', digest_enabled: false, digest_lang: 'en' };
    serve({ owner: true });
    const base = rpc.getMockImplementation()!;
    rpc.mockImplementation(async (fn: string, a?: Record<string, unknown>) => (fn === 'cc_summary' ? { data: null, error: { message: 'boom' } } : base(fn, a)));
    render(<CashConversionPage />);
    await eventually(() => { screen.getByText('Could not load cash conversion data.'); });
  });

  it('shows the queue with the rule reason', async () => {
    settingsRow.current = { user_id: 'owner-1', enabled: true, timezone: 'UTC', digest_enabled: false, digest_lang: 'en' };
    serve({ owner: true });
    render(<CashConversionPage />);
    await eventually(() => { screen.getByText('$1,200.00'); });
    fireEvent.click(screen.getByRole('tab', { name: 'Stuck invoices' }));
    await eventually(() => { screen.getByText('Escalate'); });
    expect(screen.getByText('Unpaid for 83 days (60 or more).')).toBeTruthy();
  });

  it('has no axe violations on overview, queue and drill-down (colour contrast is not evaluable in jsdom)', async () => {
    settingsRow.current = { user_id: 'owner-1', enabled: true, timezone: 'UTC', digest_enabled: false, digest_lang: 'en' };
    serve({ owner: true });
    const { container } = render(<CashConversionPage />);
    await eventually(() => { screen.getByText('$1,200.00'); });
    const run = async (label: string) => {
      const r = await axe.run(container, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } });
      expect(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.map((n) => n.html.slice(0, 80)).join(' | ')}`)).toEqual([]);
    };
    await run('overview');
    fireEvent.click(within(screen.getByRole('table', { name: 'Aging' })).getByRole('button', { name: '61-90 days' }));
    await eventually(() => { screen.getByText('0C'); });
    await run('drill');
    fireEvent.click(screen.getByRole('tab', { name: 'Stuck invoices' }));
    await eventually(() => { screen.getByText('Escalate'); });
    await run('queue');
  });
});
