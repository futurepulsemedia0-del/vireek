// src/lib/sidecar/reconcile.ts
//
// Reconciliation of external (read-only) invoices/payments against Vireek, and the weekly parallel-run report.
// Pure, integer cents, no PII: review items carry ids, codes and numbers only (never customer names).
//
// Rules of the road:
//  * An invoice is auto-linked only on an UNAMBIGUOUS match (same normalized number, same total, exactly one
//    candidate on each side). Anything else goes to the human review queue; nothing is merged silently.
//  * A payment closes a Vireek invoice only when its link is confirmed AND no mismatch flag is raised for it.
//  * Everything is idempotent: re-running over the same data yields the same items (stable `key`) and skips
//    payments already applied.

export type ReviewKind =
  | 'amount_mismatch' | 'ambiguous_invoice' | 'unmatched_invoice' | 'unmatched_payment'
  | 'duplicate_payment' | 'overpayment' | 'date_mismatch' | 'status_without_payment';

export interface ReviewItem {
  kind: ReviewKind;
  /** stable per (kind, subject): upserting on it keeps the queue free of duplicates across re-runs */
  key: string;
  severity: 'high' | 'medium' | 'low';
  details: Record<string, number | string | null>;
}

export interface ExtInvoice {
  externalId: string;
  invoiceNumber: string | null;
  totalCents: number;
  status: 'draft' | 'sent' | 'paid' | 'partial' | 'void' | 'unknown';
  issuedOn: string | null;
}
export interface VkInvoice {
  id: string;
  invoiceNumber: string | null;
  totalCents: number;
  issuedOn: string | null;
}
export interface ExtPayment {
  externalId: string;
  invoiceExternalId: string | null;
  amountCents: number;
  paidOn: string | null;
  reference: string | null;
}

export const normalizeNumber = (n: string | null): string => (n ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^0+(?=\d)/, '');

export interface InvoiceMatchResult {
  /** externalId -> vireek invoice id (unambiguous matches only) */
  links: Map<string, string>;
  items: ReviewItem[];
}

export function matchInvoices(external: readonly ExtInvoice[], vireek: readonly VkInvoice[]): InvoiceMatchResult {
  const byNumber = new Map<string, VkInvoice[]>();
  for (const v of vireek) {
    const k = normalizeNumber(v.invoiceNumber);
    if (k) byNumber.set(k, [...(byNumber.get(k) ?? []), v]);
  }
  const extCount = new Map<string, number>();
  for (const e of external) {
    const k = normalizeNumber(e.invoiceNumber);
    if (k) extCount.set(k, (extCount.get(k) ?? 0) + 1);
  }
  const links = new Map<string, string>();
  const items: ReviewItem[] = [];
  for (const e of external) {
    if (e.status === 'void' || e.status === 'draft') continue;
    const k = normalizeNumber(e.invoiceNumber);
    const cands = k ? byNumber.get(k) ?? [] : [];
    if (cands.length === 0) {
      items.push({ kind: 'unmatched_invoice', key: `unmatched_invoice|${e.externalId}`, severity: 'medium', details: { externalId: e.externalId, totalCents: e.totalCents } });
    } else if (cands.length > 1 || (extCount.get(k) ?? 0) > 1) {
      items.push({ kind: 'ambiguous_invoice', key: `ambiguous_invoice|${e.externalId}`, severity: 'medium', details: { externalId: e.externalId, candidates: cands.length } });
    } else {
      const v = cands[0] as VkInvoice;
      if (v.totalCents !== e.totalCents) {
        items.push({ kind: 'amount_mismatch', key: `amount_mismatch|${e.externalId}`, severity: 'high', details: { externalId: e.externalId, vireekId: v.id, externalCents: e.totalCents, vireekCents: v.totalCents, deltaCents: e.totalCents - v.totalCents } });
      } else {
        links.set(e.externalId, v.id);
      }
    }
  }
  return { links, items };
}

export type PaymentAction =
  | { kind: 'record_payment'; vireekInvoiceId: string; paymentExternalId: string; amountCents: number; paidOn: string | null }
  | { kind: 'close_invoice'; vireekInvoiceId: string; paidOn: string | null };

export interface PaymentReconInput {
  payments: readonly ExtPayment[];
  invoices: readonly ExtInvoice[];
  /** externalInvoiceId -> vireek invoice id, ONLY links a human/automatic rule has confirmed */
  confirmedLinks: ReadonlyMap<string, string>;
  /** external payment ids already applied in an earlier run (idempotency) */
  appliedPaymentIds: ReadonlySet<string>;
}
export interface PaymentReconResult {
  actions: PaymentAction[];
  items: ReviewItem[];
}

export function reconcilePayments(input: PaymentReconInput): PaymentReconResult {
  const inv = new Map(input.invoices.map((i) => [i.externalId, i]));
  const items: ReviewItem[] = [];
  const actions: PaymentAction[] = [];
  const flagged = new Set<string>(); // external invoice ids with an open problem: nothing is auto-applied to them
  const byInvoice = new Map<string, ExtPayment[]>();

  for (const p of input.payments) {
    const invoice = p.invoiceExternalId ? inv.get(p.invoiceExternalId) : undefined;
    if (!p.invoiceExternalId || !invoice) {
      items.push({ kind: 'unmatched_payment', key: `unmatched_payment|${p.externalId}`, severity: 'medium', details: { paymentId: p.externalId, amountCents: p.amountCents } });
      continue;
    }
    byInvoice.set(invoice.externalId, [...(byInvoice.get(invoice.externalId) ?? []), p]);
  }

  for (const [invId, pays] of byInvoice) {
    const invoice = inv.get(invId) as ExtInvoice;
    // duplicate: same invoice + amount + date (+ same reference when both have one) under different payment ids
    const seen = new Map<string, ExtPayment>();
    const unique: ExtPayment[] = [];
    for (const p of pays) {
      const sig = `${p.amountCents}|${p.paidOn ?? ''}|${p.reference ?? ''}`;
      const first = seen.get(sig);
      if (first && first.externalId !== p.externalId) {
        flagged.add(invId);
        items.push({ kind: 'duplicate_payment', key: `duplicate_payment|${p.externalId}`, severity: 'high', details: { paymentId: p.externalId, duplicateOf: first.externalId, invoiceId: invId, amountCents: p.amountCents } });
      } else {
        seen.set(sig, p);
        unique.push(p);
      }
    }
    const paid = unique.reduce((s, p) => s + p.amountCents, 0);
    if (paid > invoice.totalCents) {
      flagged.add(invId);
      items.push({ kind: 'overpayment', key: `overpayment|${invId}`, severity: 'high', details: { invoiceId: invId, totalCents: invoice.totalCents, paidCents: paid, excessCents: paid - invoice.totalCents } });
    }
    for (const p of unique) {
      if (p.paidOn && invoice.issuedOn && p.paidOn < invoice.issuedOn) {
        flagged.add(invId);
        items.push({ kind: 'date_mismatch', key: `date_mismatch|${p.externalId}`, severity: 'low', details: { paymentId: p.externalId, invoiceId: invId, paidOn: p.paidOn, issuedOn: invoice.issuedOn } });
      }
    }
    const vk = input.confirmedLinks.get(invId);
    if (!vk || flagged.has(invId)) continue;
    let last: string | null = null;
    for (const p of unique) {
      if (input.appliedPaymentIds.has(p.externalId)) continue;
      actions.push({ kind: 'record_payment', vireekInvoiceId: vk, paymentExternalId: p.externalId, amountCents: p.amountCents, paidOn: p.paidOn });
      if (p.paidOn && (!last || p.paidOn > last)) last = p.paidOn;
    }
    if (paid === invoice.totalCents && invoice.totalCents > 0) {
      const closeDate = last ?? [...unique].map((p) => p.paidOn).filter((d): d is string => d !== null).sort().pop() ?? null;
      actions.push({ kind: 'close_invoice', vireekInvoiceId: vk, paidOn: closeDate });
    }
  }

  // The source says "paid" but exported no payment for it.
  for (const i of input.invoices) {
    if (i.status === 'paid' && !byInvoice.has(i.externalId)) {
      items.push({ kind: 'status_without_payment', key: `status_without_payment|${i.externalId}`, severity: 'low', details: { invoiceId: i.externalId, totalCents: i.totalCents } });
    }
  }
  return { actions, items };
}

// ----------------------------------------------------------------------------- parallel-run report

/** Monday (UTC) of the week containing the ISO date. */
export function weekStartOf(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Mon=0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}
const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export interface ParallelRunInput {
  weekStart: string; // Monday
  external: readonly ExtInvoice[];
  vireek: readonly VkInvoice[];
  openReviewItems: number;
}
export interface ParallelRunReport {
  weekStart: string;
  weekEnd: string;
  external: { count: number; totalCents: number };
  vireek: { count: number; totalCents: number };
  matched: number;
  unmatchedExternal: number;
  unmatchedVireek: number;
  amountMismatches: number;
  countDelta: number;
  totalDeltaCents: number;
  openReviewItems: number;
  verdict: 'in_sync' | 'minor_drift' | 'investigate';
}

/** Compares the two systems' view of invoices ISSUED in the week [weekStart, weekStart+7). Void/draft excluded. */
export function buildParallelRunReport(input: ParallelRunInput): ParallelRunReport {
  const end = addDays(input.weekStart, 7);
  const inWeek = (d: string | null) => d !== null && d >= input.weekStart && d < end;
  const ext = input.external.filter((e) => e.status !== 'void' && e.status !== 'draft' && inWeek(e.issuedOn));
  const vk = input.vireek.filter((v) => inWeek(v.issuedOn));
  const vkByNum = new Map<string, VkInvoice>();
  for (const v of vk) vkByNum.set(normalizeNumber(v.invoiceNumber), v);
  let matched = 0;
  let mismatches = 0;
  const matchedVk = new Set<string>();
  for (const e of ext) {
    const v = vkByNum.get(normalizeNumber(e.invoiceNumber));
    if (!v || normalizeNumber(e.invoiceNumber) === '') continue;
    matchedVk.add(v.id);
    if (v.totalCents === e.totalCents) matched++;
    else mismatches++;
  }
  const sum = (xs: readonly { totalCents: number }[]) => xs.reduce((s, x) => s + x.totalCents, 0);
  const extTotal = sum(ext);
  const vkTotal = sum(vk);
  const unmatchedExternal = ext.length - matched - mismatches;
  const unmatchedVireek = vk.filter((v) => !matchedVk.has(v.id)).length;
  const totalDelta = vkTotal - extTotal;
  const base = Math.max(1, ext.length);
  const driftShare = Math.abs(totalDelta) / Math.max(1, Math.abs(extTotal));
  const unmatchedShare = (unmatchedExternal + unmatchedVireek + mismatches) / base;
  const verdict: ParallelRunReport['verdict'] =
    totalDelta === 0 && unmatchedExternal === 0 && unmatchedVireek === 0 && mismatches === 0 ? 'in_sync' : driftShare <= 0.01 && unmatchedShare <= 0.02 ? 'minor_drift' : 'investigate';
  return {
    weekStart: input.weekStart, weekEnd: addDays(input.weekStart, 6),
    external: { count: ext.length, totalCents: extTotal }, vireek: { count: vk.length, totalCents: vkTotal },
    matched, unmatchedExternal, unmatchedVireek, amountMismatches: mismatches,
    countDelta: vk.length - ext.length, totalDeltaCents: totalDelta, openReviewItems: input.openReviewItems, verdict,
  };
}
