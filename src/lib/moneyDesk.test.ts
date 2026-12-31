import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import type { Invoice } from './invoices';
import { buildRows, csvCell, forecast, outstandingOn, sortRows, wilson, type MoneyPayment } from './moneyDesk';

const inv = (id: string, patch: Partial<Invoice> = {}) => ({
  id, invoice_number: id, customer_name: id, line_items: [{ quantity: 1, unit_price_cents: 10_000 }],
  tax_percent: 0, status: 'sent', due_date: '2026-01-01', sent_at: '2025-12-01T00:00:00Z', paid_at: null, ...patch,
}) as unknown as Invoice;
const pay = (invoice_id: string, amount_cents: number, paid_at = '2026-01-05T00:00:00Z'): MoneyPayment =>
  ({ id: `${invoice_id}-${paid_at}`, invoice_id, amount_cents, method: 'cash', paid_at });

describe('money desk', () => {
  it('derives status and balance', () => {
    const rows = buildRows(
      [inv('a'), inv('b', { status: 'draft' }), inv('c', { status: 'paid' }), inv('d', { status: 'void' })],
      [pay('a', 4_000)], [], '2026-01-11');
    expect(rows.map((r) => [r.status, r.balanceCents, r.daysLate])).toEqual(
      [['overdue', 6_000, 10], ['draft', 10_000, 10], ['paid', 0, 0], ['void', 0, 0]]);
  });

  it('rebuilds the outstanding amount for an earlier date', () => {
    const payments = [pay('a', 4_000)];
    const rows = buildRows([inv('a')], payments, [], '2026-01-11');
    expect(outstandingOn(rows, payments, [], '2026-01-04')).toBe(10_000);
    expect(outstandingOn(rows, payments, [], '2026-01-05')).toBe(6_000);
    expect(outstandingOn(rows, payments, [], '2025-11-30')).toBe(0);
  });

  it('gives no estimate without enough history', () => {
    const rows = buildRows([inv('a')], [], [], '2026-01-11');
    expect(forecast(rows, [], '2026-01-11')).toMatchObject({ coveredCents: 0, uncoveredCents: 10_000 });
  });

  it('keeps the interval inside 0..1', () => {
    expect(wilson(0, 10)[0]).toBeCloseTo(0);
    expect(wilson(0, 10)[0]).toBeGreaterThanOrEqual(0);
    expect(wilson(10, 10)[1]).toBeLessThanOrEqual(1);
  });

  it('sorts by more than one column', () => {
    const rows = buildRows([inv('b', { customer_name: 'x' }), inv('a', { customer_name: 'x' }), inv('c', { customer_name: 'a' })], [], [], '2026-01-11');
    expect(sortRows(rows, [{ key: 'customer', dir: 1 }]).map((r) => r.invoice.id)).toEqual(['c', 'a', 'b']);
  });

  it('neutralises formulas in CSV', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell(-5)).toBe('-5');
  });
});
