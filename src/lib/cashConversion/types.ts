export type InvoiceStatus = 'draft' | 'sent' | 'viewed' | 'paid' | 'void';
export type ApState = 'sent' | 'received' | 'approved' | 'rejected' | 'paid';

export interface PaymentEvent {
  readonly paidAt: string; // ISO-8601 instant
  readonly amountCents: number; // integer > 0
}
export interface RefundEvent {
  readonly refundedAt: string; // ISO-8601 instant
  readonly amountCents: number; // integer > 0
}

/** One invoice with everything the formulas need. Money is integer cents only. */
export interface InvoiceFact {
  readonly id: string;
  readonly status: InvoiceStatus;
  readonly sentAt: string | null;
  readonly dueDate: string | null; // YYYY-MM-DD
  readonly totalCents: number;
  readonly payments: readonly PaymentEvent[];
  readonly refunds: readonly RefundEvent[];
  readonly apState: ApState | null;
  readonly rejectionReason: string | null;
  readonly fixedSinceRejection: boolean;
  readonly payerKey: string | null;
}

export const BUCKET_IDS = ['0-15', '16-30', '31-45', '46-60', '61-90', '90+'] as const;
export type BucketId = (typeof BUCKET_IDS)[number];

export interface BucketTotals {
  readonly count: number;
  readonly balanceCents: number;
}
export interface AgingSummary {
  readonly buckets: Readonly<Record<BucketId, BucketTotals>>;
  readonly openCount: number;
  readonly openBalanceCents: number;
  readonly cashAtRiskCents: number;
}

export type Confidence = 'low' | 'medium' | 'high';
export interface PayerStats {
  readonly sample: number;
  readonly medianDays: number | null;
  readonly p80Days: number | null;
  readonly confidence: Confidence | null;
  readonly hiddenReason: 'insufficient_sample' | null;
}

export type NextAction =
  | 'fix_rejection'
  | 'resubmit'
  | 'request_approval'
  | 'call_ap_contact'
  | 'escalate'
  | 'draft_demand_letter_for_review';

export interface ActionSuggestion {
  readonly invoiceId: string;
  readonly action: NextAction;
  readonly priority: number;
  readonly reasonCode: string;
  readonly reasonParams: Readonly<Record<string, number | string>>;
  readonly balanceCents: number;
}
