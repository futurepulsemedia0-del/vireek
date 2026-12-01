// src/lib/sidecar/columnDetect.ts
//
// Field catalogue + header/content based column auto-detection for the Sidecar mapping wizard.
// The detector only PROPOSES a mapping: the owner confirms it in the UI, and the confirmed mapping (not the
// guess) drives the import. Pure and deterministic.

import { detectDateOrder, parseDateOnly, parseMoneyToCents } from './valueParsers';

export type SidecarEntity = 'invoice' | 'payment' | 'customer' | 'job';
export type FieldKind = 'text' | 'money' | 'date' | 'status' | 'method';

export interface FieldSpec {
  readonly key: string;
  readonly kind: FieldKind;
  readonly required: boolean;
  readonly maxLength?: number;
  readonly synonyms: readonly string[];
}

const f = (key: string, kind: FieldKind, required: boolean, synonyms: string[], maxLength = 200): FieldSpec => ({ key, kind, required, synonyms, maxLength });

export const ENTITY_FIELDS: Record<SidecarEntity, readonly FieldSpec[]> = {
  invoice: [
    f('source_id', 'text', true, ['invoice id', 'id', 'internal id', 'invoice number', 'invoice no', 'invoice', 'doc number', 'document number', 'ref no']),
    f('invoice_number', 'text', false, ['invoice number', 'invoice no', 'invoice', 'inv no', 'doc number', 'number']),
    f('customer_source_id', 'text', false, ['customer id', 'client id', 'customer number', 'customer ref', 'account number']),
    f('customer_name', 'text', false, ['customer', 'customer name', 'client', 'client name', 'bill to', 'name']),
    f('job_source_id', 'text', false, ['job id', 'job number', 'work order', 'work order number', 'wo number', 'job']),
    f('po_number', 'text', false, ['po', 'po number', 'purchase order', 'purchase order number', 'customer po']),
    f('status', 'status', false, ['status', 'invoice status', 'payment status', 'state']),
    f('issued_on', 'date', false, ['invoice date', 'issue date', 'issued', 'issued on', 'date', 'created date', 'txn date']),
    f('due_on', 'date', false, ['due date', 'due', 'due on', 'payment due']),
    f('paid_on', 'date', false, ['paid date', 'date paid', 'paid on', 'payment date']),
    f('subtotal', 'money', false, ['subtotal', 'sub total', 'amount before tax', 'net amount']),
    f('tax', 'money', false, ['tax', 'tax amount', 'sales tax', 'total tax']),
    f('total', 'money', true, ['total', 'invoice total', 'total amount', 'amount', 'grand total', 'gross amount']),
    f('balance', 'money', false, ['balance', 'balance due', 'amount due', 'open balance', 'outstanding', 'amount outstanding']),
  ],
  payment: [
    f('source_id', 'text', true, ['payment id', 'id', 'internal id', 'transaction id', 'payment number', 'receipt number', 'ref no']),
    f('invoice_source_id', 'text', false, ['invoice id', 'invoice number', 'invoice no', 'invoice', 'applied to', 'applied to invoice']),
    f('amount', 'money', true, ['amount', 'payment amount', 'amount paid', 'total', 'paid amount']),
    f('method', 'method', false, ['method', 'payment method', 'type', 'payment type', 'tender']),
    f('paid_on', 'date', false, ['payment date', 'date paid', 'paid on', 'date', 'received date', 'deposit date']),
    f('reference', 'text', false, ['reference', 'check number', 'cheque number', 'check no', 'memo', 'reference number', 'ref']),
  ],
  customer: [
    f('source_id', 'text', true, ['customer id', 'client id', 'id', 'internal id', 'account number', 'customer number']),
    f('name', 'text', true, ['name', 'customer', 'customer name', 'client', 'client name', 'display name', 'company', 'company name']),
    f('email', 'text', false, ['email', 'e mail', 'email address', 'primary email']),
    f('phone', 'text', false, ['phone', 'phone number', 'mobile', 'mobile phone', 'cell', 'primary phone', 'telephone']),
    f('address', 'text', false, ['address', 'street', 'street address', 'service address', 'billing address', 'address 1'], 300),
    f('city', 'text', false, ['city', 'town']),
    f('state', 'text', false, ['state', 'province', 'region']),
    f('postal_code', 'text', false, ['zip', 'zip code', 'postal code', 'postcode']),
  ],
  job: [
    f('source_id', 'text', true, ['job id', 'id', 'internal id', 'job number', 'work order', 'work order number', 'wo number']),
    f('customer_source_id', 'text', false, ['customer id', 'client id', 'customer number']),
    f('title', 'text', false, ['title', 'job title', 'description', 'summary', 'job type', 'service'], 300),
    f('status', 'status', false, ['status', 'job status', 'state']),
    f('scheduled_on', 'date', false, ['scheduled date', 'schedule date', 'start date', 'appointment date', 'date']),
    f('completed_on', 'date', false, ['completed date', 'completion date', 'date completed', 'closed date', 'end date']),
    f('po_number', 'text', false, ['po', 'po number', 'purchase order', 'customer po']),
    f('total', 'money', false, ['total', 'job total', 'amount', 'estimate total']),
  ],
};

export function normalizeHeader(h: string): string {
  return h
    .normalize('NFKD')
    .toLowerCase()
    .replace(/#/g, ' number ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const tokens = (s: string): string[] => (s === '' ? [] : s.split(' '));

function nameScore(header: string, synonyms: readonly string[]): number {
  const n = normalizeHeader(header);
  if (n === '') return 0;
  const ht = tokens(n);
  let best = 0;
  for (const syn of synonyms) {
    const sn = normalizeHeader(syn);
    if (sn === n) return 1;
    const st = tokens(sn);
    if (st.every((t) => ht.includes(t))) best = Math.max(best, 0.75);
    else if (ht.every((t) => st.includes(t))) best = Math.max(best, 0.55);
  }
  return best;
}

function contentBonus(kind: FieldKind, samples: readonly string[]): number {
  const filled = samples.filter((s) => s.trim() !== '');
  if (filled.length === 0) return 0;
  const share = (pred: (s: string) => boolean) => filled.filter(pred).length / filled.length;
  if (kind === 'money') return share((s) => parseMoneyToCents(s).ok) >= 0.8 ? 0.3 : -0.4;
  if (kind === 'date') {
    const order = detectDateOrder(filled).order;
    return share((s) => parseDateOnly(s, order).ok) >= 0.8 ? 0.3 : -0.4;
  }
  return 0;
}

export interface MappingProposal {
  mapping: Record<string, number | null>;
  scores: Record<string, number>;
  missingRequired: string[];
}

/** Proposes field -> column index. Each column is used at most once; weak matches (< 0.6) stay unmapped. */
export function detectMapping(entity: SidecarEntity, headers: readonly string[], sampleRows: readonly (readonly string[])[]): MappingProposal {
  const fields = ENTITY_FIELDS[entity];
  const columnSamples = headers.map((_, i) => sampleRows.map((r) => r[i] ?? ''));
  const candidates: { key: string; col: number; score: number; required: boolean }[] = [];
  for (const spec of fields) {
    headers.forEach((h, col) => {
      const base = nameScore(h, spec.synonyms);
      if (base === 0) return;
      const score = base + contentBonus(spec.kind, columnSamples[col] ?? []);
      if (score >= 0.6) candidates.push({ key: spec.key, col, score, required: spec.required });
    });
  }
  candidates.sort((a, b) => b.score - a.score || Number(b.required) - Number(a.required) || a.col - b.col);
  const mapping: Record<string, number | null> = Object.fromEntries(fields.map((s) => [s.key, null]));
  const scores: Record<string, number> = {};
  const usedCols = new Set<number>();
  for (const c of candidates) {
    if (mapping[c.key] !== null || usedCols.has(c.col)) continue;
    mapping[c.key] = c.col;
    scores[c.key] = Math.round(c.score * 100) / 100;
    usedCols.add(c.col);
  }
  return { mapping, scores, missingRequired: fields.filter((s) => s.required && mapping[s.key] === null).map((s) => s.key) };
}
