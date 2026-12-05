import {
  BUCKET_IDS,
  type ActionSuggestion,
  type AgingSummary,
  type BucketId,
  type BucketTotals,
  type Confidence,
  type InvoiceFact,
  type PayerStats,
} from './types';

/**
 * Documented formulas (shown in-app):
 * - Age (days) = local calendar days from sent date to as-of date, in the business time zone, min 0.
 * - Open balance = total - payments(<= as-of) + refunds(<= as-of), clamped to [0, total].
 * - Countable invoice = status not draft/void AND sent_at present.
 * - Aging buckets by age: 0-15, 16-30, 31-45, 46-60, 61-90, 90+.
 * - cash_at_risk = sum of open balance where age > 30.
 * - DSO = (open balance of all countable invoices / total invoiced in window) * window days;
 *   invoiced = totals of countable invoices whose sent date is in (asOf - window, asOf]. null if invoiced = 0.
 * - days_to_cash = days from sent date to the payment that first brought cumulative payments >= total.
 */

export const PAYER_MIN_SAMPLE = 5;

function assertCents(n: number, label: string): void {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError(`${label} must be a non-negative integer (cents)`);
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = fmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    fmtCache.set(timeZone, f);
  }
  return f;
}

export function localDate(iso: string, timeZone: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new RangeError(`Invalid instant: ${iso}`);
  return formatterFor(timeZone).format(d);
}

export function daysBetween(fromDate: string, toDate: string): number {
  const p = (s: string): number => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((p(toDate) - p(fromDate)) / 86_400_000);
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

export function isCountable(inv: InvoiceFact): boolean {
  return inv.status !== 'draft' && inv.status !== 'void' && inv.sentAt !== null;
}

export function balanceAsOf(inv: InvoiceFact, asOf: string): number {
  assertCents(inv.totalCents, 'totalCents');
  const cutoff = new Date(asOf).getTime();
  let paid = 0;
  for (const p of inv.payments) {
    assertCents(p.amountCents, 'payment.amountCents');
    if (new Date(p.paidAt).getTime() <= cutoff) paid += p.amountCents;
  }
  let refunded = 0;
  for (const r of inv.refunds) {
    assertCents(r.amountCents, 'refund.amountCents');
    if (new Date(r.refundedAt).getTime() <= cutoff) refunded += r.amountCents;
  }
  return Math.min(inv.totalCents, Math.max(0, inv.totalCents - paid + refunded));
}

export function ageDays(inv: InvoiceFact, asOf: string, tz: string): number {
  if (inv.sentAt === null) return 0;
  return Math.max(0, daysBetween(localDate(inv.sentAt, tz), localDate(asOf, tz)));
}

export function bucketOf(age: number): BucketId {
  if (age <= 15) return '0-15';
  if (age <= 30) return '16-30';
  if (age <= 45) return '31-45';
  if (age <= 60) return '46-60';
  if (age <= 90) return '61-90';
  return '90+';
}

export function agingSummary(invoices: readonly InvoiceFact[], asOf: string, tz: string): AgingSummary {
  const acc = Object.fromEntries(BUCKET_IDS.map((b) => [b, { count: 0, balanceCents: 0 }])) as Record<BucketId, BucketTotals>;
  let openCount = 0;
  let openBalance = 0;
  let atRisk = 0;
  for (const inv of invoices) {
    if (!isCountable(inv)) continue;
    const bal = balanceAsOf(inv, asOf);
    if (bal === 0) continue;
    const age = ageDays(inv, asOf, tz);
    const id = bucketOf(age);
    acc[id] = { count: acc[id].count + 1, balanceCents: acc[id].balanceCents + bal };
    openCount += 1;
    openBalance += bal;
    if (age > 30) atRisk += bal;
  }
  return { buckets: acc, openCount, openBalanceCents: openBalance, cashAtRiskCents: atRisk };
}

export function dso(invoices: readonly InvoiceFact[], asOf: string, tz: string, windowDays = 90): number | null {
  if (!Number.isInteger(windowDays) || windowDays <= 0) throw new RangeError('windowDays must be a positive integer');
  const today = localDate(asOf, tz);
  const start = addDays(today, -windowDays); // exclusive
  let invoiced = 0;
  let ar = 0;
  for (const inv of invoices) {
    if (!isCountable(inv) || inv.sentAt === null) continue;
    ar += balanceAsOf(inv, asOf);
    const sent = localDate(inv.sentAt, tz);
    if (sent > start && sent <= today) invoiced += inv.totalCents;
  }
  return invoiced === 0 ? null : (ar / invoiced) * windowDays;
}

export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  if (p < 0 || p > 1) throw new RangeError('p must be within [0, 1]');
  const s = [...values].sort((a, b) => a - b);
  const idx = p * (s.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return s[lo] + (s[hi] - s[lo]) * (idx - lo);
}

export const median = (values: readonly number[]): number | null => percentile(values, 0.5);

export function daysToCash(inv: InvoiceFact, tz: string): number | null {
  if (!isCountable(inv) || inv.sentAt === null || inv.totalCents === 0) return null;
  const sorted = [...inv.payments].sort((a, b) => new Date(a.paidAt).getTime() - new Date(b.paidAt).getTime());
  let cum = 0;
  for (const p of sorted) {
    cum += p.amountCents;
    if (cum >= inv.totalCents) {
      return Math.max(0, daysBetween(localDate(inv.sentAt, tz), localDate(p.paidAt, tz)));
    }
  }
  return null;
}

export function confidenceFor(sample: number): Confidence | null {
  if (sample < PAYER_MIN_SAMPLE) return null;
  if (sample < 10) return 'low';
  if (sample < 30) return 'medium';
  return 'high';
}

export function payerStats(invoices: readonly InvoiceFact[], tz: string): PayerStats {
  const days = invoices.map((i) => daysToCash(i, tz)).filter((d): d is number => d !== null);
  const confidence = confidenceFor(days.length);
  if (confidence === null) {
    return { sample: days.length, medianDays: null, p80Days: null, confidence: null, hiddenReason: 'insufficient_sample' };
  }
  return { sample: days.length, medianDays: median(days), p80Days: percentile(days, 0.8), confidence, hiddenReason: null };
}

/** Expected pay date = sent date + payer median days. null when the sample is too small. */
export function expectedPayDate(inv: InvoiceFact, stats: PayerStats, tz: string): string | null {
  if (inv.sentAt === null || stats.medianDays === null) return null;
  return addDays(localDate(inv.sentAt, tz), Math.round(stats.medianDays));
}

/** Transparent rule table, first match wins. No scoring model. */
export function nextBestAction(inv: InvoiceFact, asOf: string, tz: string): ActionSuggestion | null {
  if (!isCountable(inv)) return null;
  const balanceCents = balanceAsOf(inv, asOf);
  if (balanceCents === 0) return null;
  const age = ageDays(inv, asOf, tz);
  const mk = (action: ActionSuggestion['action'], priority: number, reasonCode: string, params: Record<string, number | string> = {}): ActionSuggestion => ({
    invoiceId: inv.id, action, priority, reasonCode, reasonParams: { ageDays: age, ...params }, balanceCents,
  });
  if (inv.apState === 'rejected') {
    return inv.fixedSinceRejection
      ? mk('resubmit', 95, 'rejection_fixed_not_resubmitted')
      : mk('fix_rejection', 100, 'rejected_unfixed', { reason: inv.rejectionReason ?? '' });
  }
  if (age >= 90) return mk('draft_demand_letter_for_review', 90, 'age_90_plus');
  if (age >= 60) return mk('escalate', 80, 'age_60_plus');
  if ((inv.apState === 'sent' || inv.apState === null) && age >= 15) return mk('request_approval', 60, 'no_receipt_confirmation_15d');
  if (inv.apState === 'received' && age >= 15) return mk('call_ap_contact', 55, 'received_not_approved_15d');
  if (inv.apState === 'approved' && age > 30) return mk('call_ap_contact', 50, 'approved_unpaid_30d');
  return null;
}

export function rankQueue(invoices: readonly InvoiceFact[], asOf: string, tz: string): ActionSuggestion[] {
  const out: ActionSuggestion[] = [];
  for (const inv of invoices) {
    const s = nextBestAction(inv, asOf, tz);
    if (s) out.push(s);
  }
  return out.sort((a, b) => b.priority - a.priority || b.balanceCents - a.balanceCents || a.invoiceId.localeCompare(b.invoiceId));
}

/** Idempotency key: one digest per tenant, recipient and ISO week (Monday-based, local zone). */
export function weeklyDigestKey(tenantId: string, recipient: string, asOf: string, tz: string): string {
  const d = localDate(asOf, tz);
  const [y, m, day] = d.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, day));
  const dow = (t.getUTCDay() + 6) % 7; // Mon=0
  t.setUTCDate(t.getUTCDate() - dow + 3); // Thursday of this ISO week
  const isoYear = t.getUTCFullYear();
  const week = Math.ceil(((t.getTime() - Date.UTC(isoYear, 0, 1)) / 86_400_000 + 1) / 7);
  return `${tenantId}:${recipient.toLowerCase()}:${isoYear}-W${String(week).padStart(2, '0')}`;
}
