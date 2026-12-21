import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { bucketFor, buildOpenInvoices, type InvoiceRow } from './moneyFront';

const inv = (id: string, due: string | null): InvoiceRow => ({
  id, invoice_number: id, customer_name: id, customer_email: null, customer_phone: null,
  line_items: [{ quantity: 1, unit_price_cents: 10_000 }], tax_percent: 0, status: 'sent', due_date: due,
});

describe('money front', () => {
  it('assigns aging buckets at the boundaries', () => {
    expect([0, 1, 30, 31, 60, 61, 90, 91].map(bucketFor))
      .toEqual(['current', 'd30', 'd30', 'd60', 'd60', 'd90', 'd90', 'd90plus']);
  });

  it('subtracts partial payments, drops settled invoices, sorts by lateness', () => {
    const rows = buildOpenInvoices(
      [inv('a', null), inv('b', '2026-01-01'), inv('c', '2026-01-01')],
      [{ invoice_id: 'b', amount_cents: 4_000 }, { invoice_id: 'c', amount_cents: 10_000 }],
      '2026-01-11',
    );
    expect(rows.map((r) => [r.id, r.balanceCents, r.daysLate])).toEqual([['b', 6_000, 10], ['a', 10_000, 0]]);
  });
});
