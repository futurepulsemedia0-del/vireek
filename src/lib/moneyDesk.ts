import { supabase } from '@/lib/supabase';
import { computeInvoiceLedger } from '@/lib/invoiceDetail';
import type { Invoice } from '@/lib/invoices';
import { bucketFor, localToday, type Bucket } from '@/lib/moneyFront';

export interface MoneyPayment { id: string; invoice_id: string; amount_cents: number; method: string; paid_at: string }
export interface MoneyRefund { id: string; invoice_id: string; payment_id: string; amount_cents: number; reason: string; refunded_at: string }
export type MoneyStatus = 'draft' | 'sent' | 'viewed' | 'partial' | 'overdue' | 'paid' | 'refunded' | 'void';

export interface MoneyRow {
  invoice: Invoice;
  totalCents: number;
  balanceCents: number;
  daysLate: number;
  bucket: Bucket;
  status: MoneyStatus;
  location: string | null;
  technicianId: string | null;
  technician: string | null;
}

export interface JobTechnician { id: string | null; name: string | null }

export const DAY = 86_400_000;
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / DAY);
export const addDays = (iso: string, days: number) =>
  new Date(Date.parse(iso.slice(0, 10)) + days * DAY).toISOString().slice(0, 10);
export const isOpen = (r: MoneyRow) => r.balanceCents > 0 && !['draft', 'void', 'refunded'].includes(r.status);
export const sumBalance = (rows: MoneyRow[]) => rows.reduce((s, r) => s + r.balanceCents, 0);

function group<T extends { invoice_id: string }>(items: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const list = map.get(item.invoice_id);
    if (list) list.push(item);
    else map.set(item.invoice_id, [item]);
  }
  return map;
}

export function buildRows(invoices: Invoice[], payments: MoneyPayment[], refunds: MoneyRefund[], today: string, technicians: ReadonlyMap<string, JobTechnician> = new Map()): MoneyRow[] {
  const paid = group(payments);
  const back = group(refunds);
  return invoices.map((invoice) => {
    const ledger = computeInvoiceLedger(invoice, paid.get(invoice.id) ?? [], back.get(invoice.id) ?? []);
    // An invoice marked paid without payment rows is settled, not owed.
    const settled = invoice.status === 'paid' && ledger.paidCents === 0;
    const balanceCents = invoice.status === 'void' || settled ? 0 : ledger.balanceCents;
    const daysLate = balanceCents > 0 && invoice.due_date ? Math.max(0, daysBetween(invoice.due_date, today)) : 0;
    let status: MoneyStatus;
    if (invoice.status === 'void') status = 'void';
    else if (ledger.state === 'refunded') status = 'refunded';
    else if (invoice.status === 'draft') status = 'draft';
    else if (settled || balanceCents === 0) status = 'paid';
    else if (daysLate > 0) status = 'overdue';
    else if (ledger.state === 'partial') status = 'partial';
    else status = invoice.status === 'viewed' ? 'viewed' : 'sent';
    const tech = invoice.job_id ? technicians.get(invoice.job_id) : undefined;
    return {
      invoice, totalCents: ledger.totalCents, balanceCents, daysLate, bucket: bucketFor(daysLate), status,
      location: invoice.service_address?.city || null, technicianId: tech?.id ?? null, technician: tech?.name ?? null,
    };
  });
}

/** What was owed on `date`, rebuilt from send dates and dated payments/refunds. */
export function outstandingOn(rows: MoneyRow[], payments: MoneyPayment[], refunds: MoneyRefund[], date: string): number {
  const paid = group(payments);
  const back = group(refunds);
  return rows.reduce((total, r) => {
    const { invoice } = r;
    if (invoice.status === 'void' || !invoice.sent_at || invoice.sent_at.slice(0, 10) > date) return total;
    if (invoice.status === 'paid' && invoice.paid_at && invoice.paid_at.slice(0, 10) <= date) return total;
    const before = <T extends { amount_cents: number }>(list: T[], at: (x: T) => string) =>
      list.filter((x) => at(x).slice(0, 10) <= date).reduce((s, x) => s + x.amount_cents, 0);
    const net = before(paid.get(invoice.id) ?? [], (p) => p.paid_at) - before(back.get(invoice.id) ?? [], (p) => p.refunded_at);
    return total + Math.max(0, r.totalCents - net);
  }, 0);
}

export const MIN_SAMPLE = 10;
const BUCKET_AGE: Record<Bucket, number> = { current: 0, d30: 1, d60: 31, d90: 61, d90plus: 91 };

/** 80% Wilson score interval for k successes out of n. */
export function wilson(k: number, n: number): [number, number] {
  const z = 1.2816;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

/**
 * Estimate of what is collected in the next 30 days, from this account's own
 * history: of invoices still unpaid at a given age, how many were settled within
 * the following 30 days. Buckets with fewer than MIN_SAMPLE cases are excluded.
 */
export function forecast(rows: MoneyRow[], payments: MoneyPayment[], today: string) {
  const paid = group(payments);
  let low = 0, high = 0, coveredCents = 0, uncoveredCents = 0, sample = 0;
  for (const bucket of Object.keys(BUCKET_AGE) as Bucket[]) {
    const open = sumBalance(rows.filter((r) => isOpen(r) && r.bucket === bucket));
    if (open === 0) continue;
    let n = 0, k = 0;
    for (const r of rows) {
      const { invoice } = r;
      if (!invoice.due_date || !invoice.sent_at || invoice.status === 'void' || invoice.status === 'draft' || r.totalCents <= 0) continue;
      const start = addDays(invoice.due_date, BUCKET_AGE[bucket]);
      const end = addDays(start, 30);
      if (end > today) continue;
      const by = (date: string) => (paid.get(invoice.id) ?? [])
        .filter((p) => p.paid_at.slice(0, 10) <= date).reduce((s, p) => s + p.amount_cents, 0);
      const settledBy = (date: string) => by(date) >= r.totalCents || (!!invoice.paid_at && invoice.paid_at.slice(0, 10) <= date);
      if (settledBy(start)) continue;
      n += 1;
      if (settledBy(end)) k += 1;
    }
    if (n < MIN_SAMPLE) { uncoveredCents += open; continue; }
    const [lo, hi] = wilson(k, n);
    low += open * lo; high += open * hi; coveredCents += open; sample += n;
  }
  return { lowCents: Math.round(low), highCents: Math.round(high), coveredCents, uncoveredCents, sample };
}

/** Who did each job. Optional context: a role without access simply sees no names. */
async function fetchTechnicians(ownerId: string): Promise<Map<string, JobTechnician>> {
  try {
    const [jobs, members] = await Promise.all([
      all<{ id: string; assigned_technician_id: string | null }>((a, b) => supabase.from('jobs').select('id, assigned_technician_id').eq('user_id', ownerId).order('id').range(a, b)),
      all<{ id: string; member_name: string | null }>((a, b) => supabase.from('team_members').select('id, member_name').eq('account_owner_id', ownerId).order('id').range(a, b)),
    ]);
    const names = new Map(members.map((m) => [m.id, m.member_name]));
    return new Map(jobs.filter((j) => j.assigned_technician_id)
      .map((j) => [j.id, { id: j.assigned_technician_id, name: names.get(j.assigned_technician_id!) ?? null }]));
  } catch {
    return new Map();
  }
}

export type SortKey = 'customer' | 'status' | 'due' | 'balance';
export interface Sort { key: SortKey; dir: 1 | -1 }

export function sortRows(rows: MoneyRow[], sorts: Sort[]): MoneyRow[] {
  const value = (r: MoneyRow, key: SortKey): string | number =>
    key === 'customer' ? r.invoice.customer_name.toLowerCase()
      : key === 'status' ? r.status
        : key === 'due' ? r.invoice.due_date ?? '9999' : r.balanceCents;
  return [...rows].sort((a, b) => {
    for (const { key, dir } of sorts) {
      const x = value(a, key), y = value(b, key);
      if (x !== y) return (x < y ? -1 : 1) * dir;
    }
    return a.invoice.id < b.invoice.id ? -1 : 1;
  });
}

/** Neutralises spreadsheet formula injection, then applies CSV quoting. */
export function csvCell(value: string | number): string {
  const text = String(value);
  const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: MoneyRow[]): string {
  const head = ['invoice_number', 'customer', 'status', 'due_date', 'total', 'balance'];
  const body = rows.map((r) => [r.invoice.invoice_number, r.invoice.customer_name, r.status,
    r.invoice.due_date ?? '', r.totalCents / 100, r.balanceCents / 100]);
  return [head, ...body].map((line) => line.map(csvCell).join(',')).join('\n');
}

const PAGE = 1000;
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    const chunk = (data ?? []) as T[];
    out.push(...chunk);
    if (chunk.length < PAGE) return out;
  }
}

export interface MoneyDeskData { rows: MoneyRow[]; payments: MoneyPayment[]; refunds: MoneyRefund[]; today: string }

export async function fetchMoneyDesk(ownerId: string): Promise<MoneyDeskData> {
  const [invoices, payments, refunds, technicians] = await Promise.all([
    all<Invoice>((a, b) => supabase.from('invoices').select('*').eq('user_id', ownerId).is('deleted_at', null).order('id').range(a, b)),
    all<MoneyPayment>((a, b) => supabase.from('invoice_payments').select('id, invoice_id, amount_cents, method, paid_at').eq('user_id', ownerId).order('id').range(a, b)),
    all<MoneyRefund>((a, b) => supabase.from('invoice_refunds').select('id, invoice_id, payment_id, amount_cents, reason, refunded_at').eq('user_id', ownerId).order('id').range(a, b)),
    fetchTechnicians(ownerId),
  ]);
  const today = localToday();
  return { rows: buildRows(invoices, payments, refunds, today, technicians), payments, refunds, today };
}
