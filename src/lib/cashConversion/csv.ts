import type { InvoiceListRow } from './api';

export interface CsvColumn<T> { header: string; value: (row: T) => string | number | null }

/** RFC 4180 quoting plus spreadsheet formula-injection neutralisation for text cells. */
export function csvCell(v: string | number | null): string {
  if (v === null) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  let s = v;
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv<T>(rows: readonly T[], columns: readonly CsvColumn<T>[]): string {
  const head = columns.map((c) => csvCell(c.header)).join(',');
  const body = rows.map((r) => columns.map((c) => csvCell(c.value(r))).join(','));
  return `\uFEFF${[head, ...body].join('\r\n')}\r\n`;
}

/** Integer cents -> "12.34" using integer arithmetic only. */
export function centsToDecimal(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new RangeError('cents must be a safe integer');
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export function invoiceListToCsv(rows: readonly InvoiceListRow[]): string {
  return toCsv(rows, [
    { header: 'invoice_number', value: (r) => r.invoice_number },
    { header: 'customer', value: (r) => r.customer_name },
    { header: 'sent_date', value: (r) => r.sent_date },
    { header: 'due_date', value: (r) => r.due_date },
    { header: 'total', value: (r) => centsToDecimal(r.total_cents) },
    { header: 'paid', value: (r) => centsToDecimal(r.paid_cents) },
    { header: 'refunded', value: (r) => centsToDecimal(r.refunded_cents) },
    { header: 'balance', value: (r) => centsToDecimal(r.balance_cents) },
    { header: 'age_days', value: (r) => r.age_days },
    { header: 'bucket', value: (r) => r.bucket },
    { header: 'ap_state', value: (r) => r.ap_state },
    { header: 'rejection_reason', value: (r) => r.rejection_reason },
  ]);
}
