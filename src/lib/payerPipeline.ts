// Pure rules for the claims pipeline. No I/O and no clock: callers pass `now`.
// Schema + RPCs: supabase/migrations/20290415000000_payer_claim_pipeline.sql

export type DocKey = 'photos' | 'report' | 'invoice' | 'coverage';
export const DOC_KEYS: DocKey[] = ['photos', 'report', 'invoice', 'coverage'];
export type DenialReason = 'photo' | 'unapproved' | 'preexisting' | 'late' | 'other';
export const DENIAL_REASONS: DenialReason[] = ['photo', 'unapproved', 'preexisting', 'late', 'other'];
export type PayerCategory = 'home_warranty' | 'insurance' | 'property_manager' | 'other';
export const PAYER_CATEGORIES: PayerCategory[] = ['home_warranty', 'insurance', 'property_manager', 'other'];

export type Stage = 'submitted' | 'needs_docs' | 'approved' | 'partial' | 'appeal' | 'denied' | 'paid' | 'closed';

export interface PipelineClaim {
  id: string;
  job_id: string;
  payer_id: string;
  payer_name: string;
  payer_category: PayerCategory;
  required_docs: DocKey[];
  customer_name: string;
  service_type: string | null;
  job_status: string;
  authorization_number: string | null;
  claim_status: 'pending' | 'authorized' | 'invoiced' | 'paid' | 'denied' | 'closed';
  approved_amount_cents: number | null;
  requested_amount_cents: number | null;
  paid_amount_cents: number | null;
  due_date: string | null;
  submitted_at: string | null;
  paid_at: string | null;
  denial_reason: DenialReason | null;
  appeal_draft: string | null;
  appeal_submitted_at: string | null;
  disputed: boolean;
  has_photos: boolean;
  has_report: boolean;
  has_invoice: boolean;
}

export const amountOf = (c: PipelineClaim): number | null => c.requested_amount_cents ?? c.approved_amount_cents;

export function hasDoc(c: PipelineClaim, doc: DocKey): boolean {
  if (doc === 'photos') return c.has_photos;
  if (doc === 'report') return c.has_report;
  if (doc === 'invoice') return c.has_invoice;
  return !!c.authorization_number;
}
export const missingDocs = (c: PipelineClaim): DocKey[] => c.required_docs.filter((d) => !hasDoc(c, d));

export function stageOf(c: PipelineClaim): Stage {
  switch (c.claim_status) {
    case 'paid': {
      const asked = amountOf(c);
      return c.paid_amount_cents !== null && asked !== null && c.paid_amount_cents < asked ? 'partial' : 'paid';
    }
    case 'denied':
      return c.appeal_submitted_at ? 'appeal' : 'denied';
    case 'closed':
      return 'closed';
    case 'authorized':
    case 'invoiced':
      return 'approved';
    default:
      return missingDocs(c).length ? 'needs_docs' : 'submitted';
  }
}

const OPEN_STAGES: Stage[] = ['submitted', 'needs_docs', 'approved', 'partial', 'appeal'];
export const isOpen = (c: PipelineClaim) => OPEN_STAGES.includes(stageOf(c));
export function openCents(c: PipelineClaim): number {
  if (!isOpen(c)) return 0;
  const asked = amountOf(c) ?? 0;
  return stageOf(c) === 'partial' ? Math.max(0, asked - (c.paid_amount_cents ?? 0)) : asked;
}

/** Whole calendar days from `now` (local) to a YYYY-MM-DD deadline; negative = overdue. */
export function daysLeft(due: string | null, now: Date): number | null {
  if (!due) return null;
  const [y, m, d] = due.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
}

export type Risk = 'work_before_approval' | 'disputed';
export function risksOf(c: PipelineClaim): Risk[] {
  const out: Risk[] = [];
  if (c.job_status === 'completed' && c.claim_status === 'pending') out.push('work_before_approval');
  if (c.disputed) out.push('disputed');
  return out;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const i = s.length >> 1;
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}

/** Days between submission and payment. Null when either date is unknown: never estimated. */
export function daysToPay(c: PipelineClaim): number | null {
  if (!c.paid_at || !c.submitted_at) return null;
  return Math.max(0, Math.round((Date.parse(c.paid_at) - Date.parse(c.submitted_at)) / 86_400_000));
}

const average = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const known = <T,>(xs: (T | null)[]) => xs.filter((x): x is T => x !== null);

export function summarize(claims: PipelineClaim[]) {
  const open = claims.filter(isOpen);
  const denied = claims.filter((c) => c.claim_status === 'denied');
  return {
    total: claims.length,
    openCount: open.length,
    openCents: open.reduce((s, c) => s + openCents(c), 0),
    openWithoutAmount: open.filter((c) => amountOf(c) === null).length,
    averageDaysToPay: average(known(claims.map(daysToPay))),
    denied: denied.length,
    documented: claims.filter((c) => missingDocs(c).length === 0).length,
  };
}

export interface PayerScore {
  payerId: string;
  name: string;
  claims: number;
  medianDays: number | null;
  denied: number;
  topReason: DenialReason | null;
}
export function scorecard(claims: PipelineClaim[]): PayerScore[] {
  const groups = new Map<string, PipelineClaim[]>();
  for (const c of claims) groups.set(c.payer_id, [...(groups.get(c.payer_id) ?? []), c]);
  return [...groups.values()]
    .map((g) => {
      const denied = g.filter((c) => c.claim_status === 'denied');
      return {
        payerId: g[0].payer_id,
        name: g[0].payer_name,
        claims: g.length,
        medianDays: median(known(g.map(daysToPay))),
        denied: denied.length,
        topReason: reasonCounts(denied).find((r) => r.count > 0)?.reason ?? null,
      };
    })
    .sort((a, b) => b.claims - a.claims || a.name.localeCompare(b.name));
}

export function reasonCounts(claims: PipelineClaim[]): { reason: DenialReason; count: number }[] {
  return DENIAL_REASONS.map((reason) => ({
    reason,
    count: claims.filter((c) => c.claim_status === 'denied' && c.denial_reason === reason).length,
  })).sort((a, b) => b.count - a.count);
}

export type PipelineFilter = 'all' | 'open' | 'needs_docs' | 'appeal' | 'denied' | 'paid';
export const FILTERS: PipelineFilter[] = ['all', 'open', 'needs_docs', 'appeal', 'denied', 'paid'];

export function filterClaims(claims: PipelineClaim[], filter: PipelineFilter, query: string): PipelineClaim[] {
  const q = query.trim().toLowerCase();
  return claims.filter((c) => {
    if (filter === 'open' && !isOpen(c)) return false;
    if (filter !== 'all' && filter !== 'open' && stageOf(c) !== filter) return false;
    return !q || [c.customer_name, c.payer_name, c.authorization_number, c.service_type].some((v) => v?.toLowerCase().includes(q));
  });
}

export type SortKey = 'customer' | 'payer' | 'amount' | 'due' | 'stage';
export function sortClaims(claims: PipelineClaim[], key: SortKey, dir: 'asc' | 'desc'): PipelineClaim[] {
  const value = (c: PipelineClaim): string | number | null =>
    key === 'customer' ? c.customer_name : key === 'payer' ? c.payer_name : key === 'amount' ? amountOf(c) : key === 'due' ? c.due_date : stageOf(c);
  const sign = dir === 'asc' ? 1 : -1;
  return [...claims].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1; // unknown values always last
    return sign * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y)));
  });
}
