// supabase/functions/_shared/sidecar/ingest.ts
//
// SERVER-SIDE validation of normalized rows posted by the browser import wizard (or built from QBO/adapters).
// The browser already validated, but the edge function never trusts it: every field is re-checked for type, range,
// length and shape before it can reach the database. Failures are reported as row index + code only (no values).

import type { ExternalCustomerDto, ExternalInvoiceDto, ExternalJobDto, ExternalPaymentDto, SidecarEntityName } from './types.ts';

export const MAX_BATCH_ROWS = 500;
export const MAX_RAW_PAYLOAD_BYTES = 16 * 1024;
const MAX_CENTS = 9_000_000_000_000; // 90 billion dollars; far above any real invoice, far below 2^53

export type IngestRow = { sourceId: string; dto: Record<string, unknown>; rawPayload: Record<string, unknown> | null };
export interface RowRejection { index: number; code: string }
export type BatchResult =
  | { ok: true; rows: IngestRow[]; rejected: RowRejection[] }
  | { ok: false; code: 'not_array' | 'empty_batch' | 'batch_too_large' };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): string | null | undefined => (v === null || v === undefined ? null : typeof v === 'string' && v.length <= max ? (v.trim() === '' ? null : v) : undefined);
const cents = (v: unknown, nullable: boolean): number | null | undefined => (v === null || v === undefined ? (nullable ? null : undefined) : typeof v === 'number' && Number.isSafeInteger(v) && Math.abs(v) <= MAX_CENTS ? v : undefined);
const date = (v: unknown): string | null | undefined => {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && v >= '1900-01-01' && v <= '2100-12-31' ? v : undefined;
};
const ts = (v: unknown): string | null | undefined => (v === null || v === undefined ? null : typeof v === 'string' && !Number.isNaN(Date.parse(v)) && v.length <= 40 ? v : undefined);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[]): T | undefined => (typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : undefined);

const STATUSES = ['draft', 'sent', 'paid', 'partial', 'void', 'unknown'] as const;
const METHODS = ['cash', 'check', 'card', 'bank_transfer', 'other'] as const;

/** Truncation marker instead of rejecting: oversized vendor payloads must not fail an otherwise valid row. */
export function capPayload(v: unknown, maxBytes: number = MAX_RAW_PAYLOAD_BYTES): Record<string, unknown> | null {
  if (!isObj(v)) return null;
  const json = JSON.stringify(v);
  if (json.length <= maxBytes) return v;
  return { _truncated: true, _bytes: json.length };
}

type RowParser = (r: Record<string, unknown>) => { sourceId: string; dto: Record<string, unknown> } | string;

const PARSERS: Record<SidecarEntityName, RowParser> = {
  invoices: (r) => {
    const sourceId = text(r.sourceId, 200);
    const total = cents(r.totalCents, false);
    const status = oneOf(r.status, STATUSES);
    const issued = date(r.issuedOn), due = date(r.dueOn), paid = date(r.paidOn);
    const sub = cents(r.subtotalCents, true), tax = cents(r.taxCents, true), bal = cents(r.balanceCents, true);
    const strs = [text(r.invoiceNumber, 100), text(r.customerSourceId, 200), text(r.customerName, 200), text(r.jobSourceId, 200), text(r.poNumber, 100)];
    if (!sourceId) return 'bad_source_id';
    if (total === undefined || total === null) return 'bad_total';
    if (!status) return 'bad_status';
    if ([issued, due, paid].includes(undefined)) return 'bad_date';
    if ([sub, tax, bal].includes(undefined)) return 'bad_amount';
    if (strs.includes(undefined)) return 'bad_text';
    const dto: ExternalInvoiceDto = {
      sourceId, invoiceNumber: strs[0] as string | null, customerSourceId: strs[1] as string | null, customerName: strs[2] as string | null,
      jobSourceId: strs[3] as string | null, poNumber: strs[4] as string | null, status, issuedOn: issued as string | null, dueOn: due as string | null,
      paidOn: paid as string | null, subtotalCents: sub as number | null, taxCents: tax as number | null, totalCents: total,
      balanceCents: bal as number | null, modifiedAt: null,
    };
    const m = ts(r.modifiedAt);
    if (m === undefined) return 'bad_timestamp';
    dto.modifiedAt = m;
    return { sourceId, dto: { ...dto } };
  },
  payments: (r) => {
    const sourceId = text(r.sourceId, 200);
    const amount = cents(r.amountCents, false);
    const method = oneOf(r.method, METHODS);
    const paid = date(r.paidOn);
    const inv = text(r.invoiceSourceId, 200), ref = text(r.reference, 200), m = ts(r.modifiedAt);
    if (!sourceId) return 'bad_source_id';
    if (amount === undefined || amount === null || amount === 0) return 'bad_amount';
    if (!method) return 'bad_method';
    if (paid === undefined) return 'bad_date';
    if (inv === undefined || ref === undefined) return 'bad_text';
    if (m === undefined) return 'bad_timestamp';
    const dto: ExternalPaymentDto = { sourceId, invoiceSourceId: inv, amountCents: amount, method, paidOn: paid, reference: ref, modifiedAt: m };
    return { sourceId, dto: { ...dto } };
  },
  customers: (r) => {
    const sourceId = text(r.sourceId, 200);
    const name = text(r.name, 200);
    const email = text(r.email, 320), phone = text(r.phone, 60), m = ts(r.modifiedAt);
    if (!sourceId) return 'bad_source_id';
    if (!name) return 'bad_name';
    if (email === undefined || phone === undefined) return 'bad_text';
    if (email !== null && !/^[^\s@]+@[^\s@]+$/.test(email)) return 'bad_email';
    if (m === undefined) return 'bad_timestamp';
    const dto: ExternalCustomerDto = { sourceId, name, email, phone, modifiedAt: m };
    return { sourceId, dto: { ...dto } };
  },
  jobs: (r) => {
    const sourceId = text(r.sourceId, 200);
    const status = oneOf(r.status, STATUSES);
    const sched = date(r.scheduledOn), done = date(r.completedOn);
    const total = cents(r.totalCents, true);
    const cust = text(r.customerSourceId, 200), title = text(r.title, 300), po = text(r.poNumber, 100), m = ts(r.modifiedAt);
    if (!sourceId) return 'bad_source_id';
    if (!status) return 'bad_status';
    if (sched === undefined || done === undefined) return 'bad_date';
    if (total === undefined) return 'bad_amount';
    if (cust === undefined || title === undefined || po === undefined) return 'bad_text';
    if (m === undefined) return 'bad_timestamp';
    const dto: ExternalJobDto = { sourceId, customerSourceId: cust, title, status, scheduledOn: sched, completedOn: done, poNumber: po, totalCents: total, modifiedAt: m };
    return { sourceId, dto: { ...dto } };
  },
};

export function validateBatch(entity: SidecarEntityName, input: unknown): BatchResult {
  if (!Array.isArray(input)) return { ok: false, code: 'not_array' };
  if (input.length === 0) return { ok: false, code: 'empty_batch' };
  if (input.length > MAX_BATCH_ROWS) return { ok: false, code: 'batch_too_large' };
  const rows: IngestRow[] = [];
  const rejected: RowRejection[] = [];
  const seen = new Set<string>();
  input.forEach((item, index) => {
    if (!isObj(item)) return void rejected.push({ index, code: 'not_object' });
    const parsed = PARSERS[entity](item);
    if (typeof parsed === 'string') return void rejected.push({ index, code: parsed });
    if (seen.has(parsed.sourceId)) return void rejected.push({ index, code: 'duplicate_in_batch' });
    seen.add(parsed.sourceId);
    rows.push({ sourceId: parsed.sourceId, dto: parsed.dto, rawPayload: capPayload(item.rawPayload) });
  });
  return { ok: true, rows, rejected };
}

const stable = (dto: Record<string, unknown>): string =>
  JSON.stringify(Object.keys(dto).filter((k) => k !== 'modifiedAt').sort().map((k) => [k, dto[k] ?? null]));

/** SHA-256 over entity|sourceId|content. Server-computed (never trusted from the client); modifiedAt is excluded so a
 *  vendor re-stamping an unchanged record does not look like a change. Same row -> same fingerprint -> no rewrite. */
export async function fingerprintRow(entity: SidecarEntityName, sourceId: string, dto: Record<string, unknown>): Promise<string> {
  const data = new TextEncoder().encode(`${entity}|${sourceId}|${stable(dto)}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const SNAKE: Record<SidecarEntityName, Record<string, string>> = {
  invoices: { invoiceNumber: 'invoice_number', customerSourceId: 'customer_source_id', customerName: 'customer_name', jobSourceId: 'job_source_id', poNumber: 'po_number', status: 'status', issuedOn: 'issued_on', dueOn: 'due_on', paidOn: 'paid_on', subtotalCents: 'subtotal_cents', taxCents: 'tax_cents', totalCents: 'total_cents', balanceCents: 'balance_cents' },
  payments: { invoiceSourceId: 'invoice_source_id', amountCents: 'amount_cents', method: 'method', paidOn: 'paid_on', reference: 'reference' },
  customers: { name: 'name', email: 'email', phone: 'phone' },
  jobs: { customerSourceId: 'customer_source_id', title: 'title', status: 'status', scheduledOn: 'scheduled_on', completedOn: 'completed_on', poNumber: 'po_number', totalCents: 'total_cents' },
};

/** Validated rows -> the snake_case JSON array sidecar_apply_batch() expects (adds fingerprint + raw_payload). */
export async function toRpcRows(entity: SidecarEntityName, rows: readonly IngestRow[]): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (const r of rows) {
    const o: Record<string, unknown> = { source_id: r.sourceId, fingerprint: await fingerprintRow(entity, r.sourceId, r.dto), raw_payload: r.rawPayload };
    for (const [camel, snake] of Object.entries(SNAKE[entity])) o[snake] = r.dto[camel] ?? null;
    out.push(o);
  }
  return out;
}
