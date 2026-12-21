import { supabase } from '@/lib/supabase';
import { getDocumentTotals } from '@/lib/salesTax';

export const BUCKETS = ['current', 'd30', 'd60', 'd90', 'd90plus'] as const;
export type Bucket = (typeof BUCKETS)[number];

export interface InvoiceRow {
  id: string;
  invoice_number: string | null;
  customer_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  line_items: { quantity: number; unit_price_cents: number }[];
  tax_percent: number;
  tax_cents?: number | null;
  status: 'sent' | 'viewed';
  due_date: string | null;
}
export interface PaymentRow { invoice_id: string; amount_cents: number }
export interface OpenInvoice extends InvoiceRow { balanceCents: number; daysLate: number; bucket: Bucket }

export function bucketFor(daysLate: number): Bucket {
  if (daysLate <= 0) return 'current';
  if (daysLate <= 30) return 'd30';
  if (daysLate <= 60) return 'd60';
  return daysLate <= 90 ? 'd90' : 'd90plus';
}

/** Open balances, most overdue first, then largest. `today` is YYYY-MM-DD. */
export function buildOpenInvoices(invoices: InvoiceRow[], payments: PaymentRow[], today: string): OpenInvoice[] {
  const paid = new Map<string, number>();
  for (const p of payments) paid.set(p.invoice_id, (paid.get(p.invoice_id) ?? 0) + p.amount_cents);
  return invoices
    .map((inv) => {
      const balanceCents = getDocumentTotals(inv).totalCents - (paid.get(inv.id) ?? 0);
      const daysLate = inv.due_date
        ? Math.max(0, Math.round((Date.parse(today) - Date.parse(inv.due_date.slice(0, 10))) / 86_400_000))
        : 0;
      return { ...inv, balanceCents, daysLate, bucket: bucketFor(daysLate) };
    })
    .filter((i) => i.balanceCents > 0)
    .sort((a, b) => b.daysLate - a.daysLate || b.balanceCents - a.balanceCents);
}

export function localToday(now = new Date()): string {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

const PAGE = 1000;
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    const chunk = (data ?? []) as T[];
    rows.push(...chunk);
    if (chunk.length < PAGE) return rows;
  }
}

export async function fetchMoneyFront(ownerId: string) {
  const invoices = await all<InvoiceRow>((a, b) =>
    supabase.from('invoices').select('*').eq('user_id', ownerId).in('status', ['sent', 'viewed'])
      .is('deleted_at', null).order('id').range(a, b));

  const payments: PaymentRow[] = [];
  for (let i = 0; i < invoices.length; i += 100) {
    const ids = invoices.slice(i, i + 100).map((x) => x.id);
    payments.push(...await all<PaymentRow>((a, b) =>
      supabase.from('invoice_payments').select('invoice_id, amount_cents').eq('user_id', ownerId)
        .in('invoice_id', ids).order('id').range(a, b)));
  }

  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const recent = await all<{ amount_cents: number }>((a, b) =>
    supabase.from('invoice_payments').select('amount_cents').eq('user_id', ownerId)
      .gte('paid_at', since).order('id').range(a, b));

  return {
    open: buildOpenInvoices(invoices, payments, localToday()),
    collectedCents: recent.reduce((s, p) => s + p.amount_cents, 0),
  };
}
