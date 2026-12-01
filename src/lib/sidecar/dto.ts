// src/lib/sidecar/dto.ts
// Converts the CSV pipeline's snake_case NormalizedRecord into the camelCase DTOs the ingest endpoint expects,
// and chunks them into batches that respect MAX_BATCH_ROWS. Pure.

import type { SidecarEntityName } from '../../../supabase/functions/_shared/sidecar/types';
import type { NormalizedRecord } from './rowPipeline';

const s = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const n = (v: unknown): number | null => (typeof v === 'number' ? v : null);

export function entityName(e: NormalizedRecord['entity']): SidecarEntityName {
  return e === 'invoice' ? 'invoices' : e === 'payment' ? 'payments' : e === 'customer' ? 'customers' : 'jobs';
}

export function recordToDto(r: NormalizedRecord): Record<string, unknown> {
  const f = r.fields;
  switch (r.entity) {
    case 'invoice':
      return {
        sourceId: r.sourceId, invoiceNumber: s(f.invoice_number), customerSourceId: s(f.customer_source_id), customerName: s(f.customer_name),
        jobSourceId: s(f.job_source_id), poNumber: s(f.po_number), status: s(f.status) ?? 'unknown', issuedOn: s(f.issued_on), dueOn: s(f.due_on),
        paidOn: s(f.paid_on), subtotalCents: n(f.subtotal), taxCents: n(f.tax), totalCents: n(f.total), balanceCents: n(f.balance), modifiedAt: null,
      };
    case 'payment':
      return { sourceId: r.sourceId, invoiceSourceId: s(f.invoice_source_id), amountCents: n(f.amount), method: s(f.method) ?? 'other', paidOn: s(f.paid_on), reference: s(f.reference), modifiedAt: null };
    case 'customer':
      return { sourceId: r.sourceId, name: s(f.name), email: s(f.email), phone: s(f.phone), modifiedAt: null };
    case 'job':
      return {
        sourceId: r.sourceId, customerSourceId: s(f.customer_source_id), title: s(f.title), status: s(f.status) ?? 'unknown',
        scheduledOn: s(f.scheduled_on), completedOn: s(f.completed_on), poNumber: s(f.po_number), totalCents: n(f.total), modifiedAt: null,
      };
  }
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
