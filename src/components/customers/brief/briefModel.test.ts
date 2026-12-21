import { describe, expect, it } from 'vitest';
import { invoiceSums, isOverdue, sortPromises } from './briefModel';

describe('briefModel', () => {
  it('splits paid and open invoices and ignores draft/void', () => {
    const rows = ['paid', 'sent', 'viewed', 'draft', 'void'].map((status) => ({ status, cents: 100 }));
    expect(invoiceSums(rows)).toEqual({ paid: 100, open: 200 });
  });

  it('flags only pending promises past their due date', () => {
    const now = Date.parse('2026-12-21T12:00:00Z');
    expect(isOverdue({ status: 'pending', due_at: '2026-12-20T00:00:00Z' }, now)).toBe(true);
    expect(isOverdue({ status: 'fulfilled', due_at: '2026-12-20T00:00:00Z' }, now)).toBe(false);
    expect(isOverdue({ status: 'pending', due_at: null }, now)).toBe(false);
  });

  it('sorts by due date with undated last', () => {
    const out = sortPromises([{ due_at: null }, { due_at: '2026-02-01' }, { due_at: '2026-01-01' }]);
    expect(out.map((r) => r.due_at)).toEqual(['2026-01-01', '2026-02-01', null]);
  });
});
