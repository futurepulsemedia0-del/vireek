// supabase/functions/_shared/sidecar/qboToExternal.ts
//
// Maps raw QuickBooks Online records onto the vendor-neutral external DTOs, REUSING the connector's own parsers
// (parseQboInvoice / parseQboPayment) so Sidecar and the two-way sync can never disagree about what a QBO
// invoice means. Read-only: this module builds data, it never calls QBO.

import { paymentMethodFromName, parseQboInvoice, parseQboPayment, recordMeta, type RawRecord } from '../quickbooks/engine.ts';
import type { ExternalCustomerDto, ExternalInvoiceDto, ExternalInvoiceStatus, ExternalPaymentDto } from './types.ts';

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const obj = (v: unknown): RawRecord => (v && typeof v === 'object' && !Array.isArray(v) ? (v as RawRecord) : {});
const iso = (ms: number | null): string | null => (ms === null ? null : new Date(ms).toISOString());

/** QBO exposes the customer PO as a custom field. [VERIFY] the exact field name against a live QBO company. */
export function qboPoNumber(raw: RawRecord): string | null {
  const fields = Array.isArray(raw.CustomField) ? (raw.CustomField as RawRecord[]) : [];
  for (const f of fields) {
    if (/^p\.?\s?o\.?(\s?(number|no\.?|#))?$/i.test(String(f.Name ?? '').trim())) return str(f.StringValue);
  }
  return null;
}

export type QboMapResult<T> = { ok: true; value: T } | { ok: false; reason: string };

export function qboInvoiceToExternal(raw: RawRecord): QboMapResult<ExternalInvoiceDto> {
  const p = parseQboInvoice(raw);
  if (!p.ok) return { ok: false, reason: p.reason };
  const d = p.doc;
  const status: ExternalInvoiceStatus = d.voided ? 'void' : d.totalCents > 0 && d.balanceCents === 0 ? 'paid' : d.balanceCents > 0 && d.balanceCents < d.totalCents ? 'partial' : 'sent';
  return {
    ok: true,
    value: {
      sourceId: d.id,
      invoiceNumber: d.docNumber,
      customerSourceId: d.customerId,
      customerName: str(obj(raw.CustomerRef).name),
      jobSourceId: null,
      poNumber: qboPoNumber(raw),
      status,
      issuedOn: d.txnDate,
      dueOn: d.dueDate,
      paidOn: null, // QBO has no single "paid on"; reconciliation derives it from the payments
      subtotalCents: d.subtotalCents,
      taxCents: d.taxCents,
      totalCents: d.totalCents,
      balanceCents: d.balanceCents,
      modifiedAt: iso(d.modifiedAt),
    },
  };
}

/** One DTO per invoice application ("<paymentId>:<invoiceId>"), plus the unapplied remainder as an unlinked payment. */
export function qboPaymentToExternal(raw: RawRecord): ExternalPaymentDto[] {
  const p = parseQboPayment(raw);
  if (!p || p.voided) return [];
  const method = paymentMethodFromName(p.methodName);
  const mapped: ExternalPaymentDto['method'] = method === 'ach' ? 'bank_transfer' : method;
  const base = { method: mapped, paidOn: p.txnDate, reference: str(raw.PaymentRefNum), modifiedAt: iso(p.modifiedAt) };
  const out: ExternalPaymentDto[] = p.applications.map((a) => ({ sourceId: `${p.id}:${a.invoiceId}`, invoiceSourceId: a.invoiceId, amountCents: a.amountCents, ...base }));
  const applied = p.applications.reduce((s, a) => s + a.amountCents, 0);
  const rest = p.totalCents - applied;
  if (rest > 0) out.push({ sourceId: `${p.id}:unapplied`, invoiceSourceId: null, amountCents: rest, ...base });
  return out;
}

export function qboCustomerToExternal(raw: RawRecord): ExternalCustomerDto | null {
  const m = recordMeta(raw);
  const name = str(raw.DisplayName) ?? str(raw.CompanyName) ?? str(raw.FullyQualifiedName);
  if (!m.id || !name) return null;
  return {
    sourceId: m.id,
    name: name.slice(0, 200),
    email: str(obj(raw.PrimaryEmailAddr).Address),
    phone: str(obj(raw.PrimaryPhone).FreeFormNumber) ?? str(obj(raw.Mobile).FreeFormNumber),
    modifiedAt: iso(m.modifiedAt),
  };
}
