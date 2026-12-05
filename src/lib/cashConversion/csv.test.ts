import { describe, expect, it } from 'vitest';
import { centsToDecimal, csvCell, invoiceListToCsv, toCsv } from './csv';
import type { InvoiceListRow } from './api';

describe('csv', () => {
  it('quotes and escapes', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(12.5)).toBe('12.5');
  });
  it('neutralises spreadsheet formulas', () => {
    for (const bad of ['=HYPERLINK("x")', '+1+1', '-2+3', '@SUM(A1)', '\tcmd']) expect(csvCell(bad).startsWith("'") || csvCell(bad).startsWith('"\'')).toBe(true);
  });
  it('cents use integer math, including negatives and large values', () => {
    expect(centsToDecimal(0)).toBe('0.00');
    expect(centsToDecimal(5)).toBe('0.05');
    expect(centsToDecimal(123456)).toBe('1234.56');
    expect(centsToDecimal(-250)).toBe('-2.50');
    expect(() => centsToDecimal(1.5)).toThrow(RangeError);
  });
  it('builds BOM + CRLF rows for the invoice list', () => {
    const row: InvoiceListRow = { invoice_id: 'i', invoice_number: '=1', customer_name: 'Smith, J', payer_key: 'k', sent_date: '2026-11-13', due_date: null,
      total_cents: 100000, paid_cents: 0, refunded_cents: 0, balance_cents: 100000, age_days: 10, bucket: '0-15', ap_state: null, rejection_reason: null, total_rows: 1 };
    const out = invoiceListToCsv([row]);
    expect(out.startsWith('\uFEFFinvoice_number,customer,')).toBe(true);
    expect(out.split('\r\n')[1]).toBe("'=1,\"Smith, J\",2026-11-13,,1000.00,0.00,0.00,1000.00,10,0-15,,");
    expect(toCsv([], [{ header: 'a', value: () => 1 }])).toBe('\uFEFFa\r\n');
  });
});
