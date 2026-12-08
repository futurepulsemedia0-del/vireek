// Pure rules for partner MDF / co-op requests (/staff/mdf). TS twin of supabase/migrations/20290312000101_mdf_requests.sql:
// the database is the authority, this file gives the UI instant feedback and is tested against the same cases.
// Money is integer USD cents. Policy and TODO(owner) items: docs/partners/mdf-coop.md.

export const MDF_ACTIVITY_TYPES = ['webinar', 'event', 'content', 'paid_media', 'co_marketing', 'other'] as const;
export type MdfActivityType = (typeof MDF_ACTIVITY_TYPES)[number];

export const MDF_STATUSES = [
  'submitted',
  'approved',
  'rejected',
  'withdrawn',
  'proof_submitted',
  'proof_rejected',
  'verified',
  'reimbursed',
  'cancelled',
] as const;
export type MdfStatus = (typeof MDF_STATUSES)[number];

export const MDF_STATUS_LABEL: Record<MdfStatus, string> = {
  submitted: 'Awaiting decision',
  approved: 'Approved',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  proof_submitted: 'Proof to review',
  proof_rejected: 'Proof rejected',
  verified: 'Verified, to pay',
  reimbursed: 'Reimbursed',
  cancelled: 'Cancelled',
};

export const MDF_TYPE_LABEL: Record<MdfActivityType, string> = {
  webinar: 'Webinar',
  event: 'Event',
  content: 'Content',
  paid_media: 'Paid media',
  co_marketing: 'Co-marketing',
  other: 'Other',
};

/** Same machine as _mdf_requests_guard(). */
const TRANSITIONS: Record<MdfStatus, readonly MdfStatus[]> = {
  submitted: ['approved', 'rejected', 'withdrawn'],
  approved: ['proof_submitted', 'withdrawn', 'cancelled'],
  proof_submitted: ['verified', 'proof_rejected', 'cancelled'],
  proof_rejected: ['proof_submitted', 'cancelled'],
  verified: ['reimbursed', 'cancelled'],
  rejected: [],
  withdrawn: [],
  reimbursed: [],
  cancelled: [],
};

export function canTransition(from: MdfStatus, to: MdfStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function isTerminal(status: MdfStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

/** Staff actions available on a request in a given status (UI only; the RPCs re-check everything). */
export type StaffAction = 'approve' | 'reject' | 'verify' | 'reject_proof' | 'reimburse' | 'cancel';
export function staffActionsFor(status: MdfStatus): StaffAction[] {
  switch (status) {
    case 'submitted': return ['approve', 'reject'];
    case 'approved': return ['cancel'];
    case 'proof_submitted': return ['verify', 'reject_proof', 'cancel'];
    case 'proof_rejected': return ['cancel'];
    case 'verified': return ['reimburse', 'cancel'];
    default: return [];
  }
}

export interface MdfRequest {
  id: string;
  request_ref: string;
  partner_id: string;
  partner_company_name: string;
  submitted_by: string;
  activity_type: MdfActivityType;
  title: string;
  description: string;
  planned_start: string;
  planned_end: string;
  period_start: string;
  estimated_cost_cents: number;
  requested_cents: number;
  status: MdfStatus;
  approved_cents: number | null;
  approved_at: string | null;
  decision_note: string | null;
  proof_summary: string | null;
  proof_urls: string[];
  actual_cost_cents: number | null;
  proof_submitted_at: string | null;
  verified_cents: number | null;
  proof_note: string | null;
  payment_reference: string | null;
  reimbursed_at: string | null;
  cancel_reason: string | null;
  created_at: string;
}

const isStatus = (v: unknown): v is MdfStatus => typeof v === 'string' && (MDF_STATUSES as readonly string[]).includes(v);
const isType = (v: unknown): v is MdfActivityType => typeof v === 'string' && (MDF_ACTIVITY_TYPES as readonly string[]).includes(v);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const int = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isSafeInteger(n) ? n : null;
};

/** Defensive parse of a database row. Returns null for anything that is not a usable request. */
export function normalizeRequest(raw: unknown): MdfRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const requested = int(r.requested_cents);
  const estimated = int(r.estimated_cost_cents);
  if (typeof r.id !== 'string' || typeof r.request_ref !== 'string' || typeof r.partner_id !== 'string') return null;
  if (!isStatus(r.status) || !isType(r.activity_type) || requested === null || estimated === null) return null;
  const urls = Array.isArray(r.proof_urls) ? r.proof_urls.filter((u): u is string => typeof u === 'string') : [];
  return {
    id: r.id,
    request_ref: r.request_ref,
    partner_id: r.partner_id,
    partner_company_name: str(r.partner_company_name) ?? '',
    submitted_by: str(r.submitted_by) ?? '',
    activity_type: r.activity_type,
    title: str(r.title) ?? '',
    description: str(r.description) ?? '',
    planned_start: str(r.planned_start) ?? '',
    planned_end: str(r.planned_end) ?? '',
    period_start: str(r.period_start) ?? '',
    estimated_cost_cents: estimated,
    requested_cents: requested,
    status: r.status,
    approved_cents: int(r.approved_cents),
    approved_at: str(r.approved_at),
    decision_note: str(r.decision_note),
    proof_summary: str(r.proof_summary),
    proof_urls: urls,
    actual_cost_cents: int(r.actual_cost_cents),
    proof_submitted_at: str(r.proof_submitted_at),
    verified_cents: int(r.verified_cents),
    proof_note: str(r.proof_note),
    payment_reference: str(r.payment_reference),
    reimbursed_at: str(r.reimbursed_at),
    cancel_reason: str(r.cancel_reason),
    created_at: str(r.created_at) ?? '',
  };
}

// ---- quarters (UTC calendar quarters; fiscal-year rule is TODO(owner) in the policy file) -----------------------------
export function quarterStart(iso: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return null;
  const qMonth = Math.floor((month - 1) / 3) * 3 + 1;
  return `${m[1]}-${String(qMonth).padStart(2, '0')}-01`;
}

export function quarterLabel(periodStart: string): string {
  const m = /^(\d{4})-(\d{2})-01$/.exec(periodStart);
  return m ? `Q${Math.floor((Number(m[2]) - 1) / 3) + 1} ${m[1]}` : periodStart;
}

export function shiftQuarter(periodStart: string, delta: number): string | null {
  const m = /^(\d{4})-(\d{2})-01$/.exec(periodStart);
  if (!m) return null;
  const idx = Number(m[1]) * 4 + Math.floor((Number(m[2]) - 1) / 3) + delta;
  const year = Math.floor(idx / 4);
  return `${year}-${String((idx % 4) * 3 + 1).padStart(2, '0')}-01`;
}

// ---- money ----------------------------------------------------------------------------------------------------------
/** "1250.50" -> 125050. Rejects negatives, more than 2 decimals and anything non-numeric. */
export function parseUsdToCents(input: string): number | null {
  const s = input.trim().replace(/^\$/, '').replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents <= 100_000_000_000 ? cents : null;
}

// ---- budget ---------------------------------------------------------------------------------------------------------
/** Amount a request holds against its quarter budget (mirrors _mdf_committed_cents). */
export function committedCents(r: Pick<MdfRequest, 'status' | 'approved_cents' | 'verified_cents'>): number {
  if (r.status === 'verified' || r.status === 'reimbursed') return r.verified_cents ?? 0;
  if (r.status === 'approved' || r.status === 'proof_submitted' || r.status === 'proof_rejected') return r.approved_cents ?? 0;
  return 0;
}

export type BudgetCheck =
  | { ok: true; remainingAfterCents: number }
  | { ok: false; reason: 'budget_not_set' | 'over_budget' | 'over_request_cap' | 'invalid_amount'; remainingCents?: number };

export function checkBudget(input: {
  budgetCents: number | null;
  perRequestCapCents: number | null;
  committedCents: number;
  approveCents: number;
  requestedCents: number;
}): BudgetCheck {
  const { budgetCents, perRequestCapCents, committedCents: used, approveCents, requestedCents } = input;
  if (!Number.isSafeInteger(approveCents) || approveCents <= 0 || approveCents > requestedCents) return { ok: false, reason: 'invalid_amount' };
  if (budgetCents === null) return { ok: false, reason: 'budget_not_set' };
  if (perRequestCapCents !== null && approveCents > perRequestCapCents) return { ok: false, reason: 'over_request_cap' };
  const remaining = budgetCents - used;
  if (approveCents > remaining) return { ok: false, reason: 'over_budget', remainingCents: Math.max(remaining, 0) };
  return { ok: true, remainingAfterCents: remaining - approveCents };
}

// ---- validation -----------------------------------------------------------------------------------------------------
export interface SubmissionDraft {
  activity_type: string;
  title: string;
  description: string;
  planned_start: string;
  planned_end: string;
  estimated_cost: string; // USD text
  requested: string; // USD text
}
export type FieldErrors<K extends string> = Partial<Record<K, string>>;

export function validateSubmission(d: SubmissionDraft, todayIso: string): FieldErrors<keyof SubmissionDraft> {
  const e: FieldErrors<keyof SubmissionDraft> = {};
  if (!(MDF_ACTIVITY_TYPES as readonly string[]).includes(d.activity_type)) e.activity_type = 'Choose an activity type.';
  const title = d.title.trim();
  if (title.length < 3 || title.length > 140) e.title = 'Title must be 3 to 140 characters.';
  const desc = d.description.trim();
  if (desc.length < 20 || desc.length > 2000) e.description = 'Description must be 20 to 2000 characters.';
  const start = quarterStart(d.planned_start) ? d.planned_start : null;
  const end = quarterStart(d.planned_end) ? d.planned_end : null;
  if (!start) e.planned_start = 'Enter a valid start date.';
  else if (start < todayIso) e.planned_start = 'Funding cannot start in the past.';
  if (!end) e.planned_end = 'Enter a valid end date.';
  else if (start && end < start) e.planned_end = 'End date is before the start date.';
  const est = parseUsdToCents(d.estimated_cost);
  const req = parseUsdToCents(d.requested);
  if (est === null || est <= 0) e.estimated_cost = 'Enter the estimated cost in dollars.';
  if (req === null || req <= 0) e.requested = 'Enter the amount requested in dollars.';
  else if (est !== null && req > est) e.requested = 'The amount requested cannot exceed the estimated cost.';
  return e;
}

export interface ProofDraft {
  summary: string;
  urls: string[];
  actual_cost: string;
}

export function isHttpsUrl(v: string): boolean {
  return /^https:\/\/[^\s]{4,490}$/.test(v);
}

export function validateProof(d: ProofDraft): FieldErrors<keyof ProofDraft> {
  const e: FieldErrors<keyof ProofDraft> = {};
  const s = d.summary.trim();
  if (s.length < 20 || s.length > 2000) e.summary = 'Summary must be 20 to 2000 characters.';
  const urls = d.urls.map((u) => u.trim()).filter(Boolean);
  if (urls.length < 1 || urls.length > 10) e.urls = 'Add 1 to 10 evidence links.';
  else if (urls.some((u) => !isHttpsUrl(u))) e.urls = 'Every evidence link must start with https://.';
  const cost = parseUsdToCents(d.actual_cost);
  if (cost === null) e.actual_cost = 'Enter the actual cost in dollars (0 is allowed).';
  return e;
}

/** Largest amount staff may verify for a request: min(approved, actual cost). */
export function maxVerifiable(r: Pick<MdfRequest, 'approved_cents' | 'actual_cost_cents'>): number {
  return Math.max(0, Math.min(r.approved_cents ?? 0, r.actual_cost_cents ?? 0));
}

// ---- reporting ------------------------------------------------------------------------------------------------------
export interface QuarterSummary {
  count: number;
  open: number;
  committedCents: number;
  reimbursedCents: number;
  needsDecision: number;
  needsProofReview: number;
  toPay: number;
}

export function summarize(rows: readonly MdfRequest[]): QuarterSummary {
  const s: QuarterSummary = { count: rows.length, open: 0, committedCents: 0, reimbursedCents: 0, needsDecision: 0, needsProofReview: 0, toPay: 0 };
  for (const r of rows) {
    if (!isTerminal(r.status)) s.open += 1;
    s.committedCents += committedCents(r);
    if (r.status === 'reimbursed') s.reimbursedCents += r.verified_cents ?? 0;
    if (r.status === 'submitted') s.needsDecision += 1;
    if (r.status === 'proof_submitted') s.needsProofReview += 1;
    if (r.status === 'verified') s.toPay += 1;
  }
  return s;
}

/** Maps a database error message to a short, safe sentence. Unknown errors never leak raw text. */
export function mdfErrorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : '';
  const table: Array<[string, string]> = [
    ['two_person_rule', 'You cannot decide a request you submitted.'],
    ['budget_not_set', 'Set the budget for this quarter first.'],
    ['over_budget', 'This would exceed the quarter budget.'],
    ['over_request_cap', 'This exceeds the per-request cap.'],
    ['budget_below_committed', 'The budget cannot be lower than what is already committed.'],
    ['invalid_approved_amount', 'Approved amount must be above zero and not above the amount requested.'],
    ['invalid_verified_amount', 'Verified amount must be above zero and not above the approved amount or the actual cost.'],
    ['no_cost_to_reimburse', 'The actual cost is zero, so there is nothing to reimburse. Reject the proof or cancel.'],
    ['partner_not_approved', 'The partner is not approved.'],
    ['note_required', 'A note is required.'],
    ['reason_required', 'Give a reason of at least 10 characters.'],
    ['payment_reference_required', 'Enter the payment reference (3 to 120 characters).'],
    ['invalid_state', 'This request has already moved on. The list was refreshed.'],
    ['duplicate_request', 'An identical live request already exists.'],
    ['too_many_open_requests', 'Too many open requests for this partner.'],
    ['forbidden', 'Staff only.'],
  ];
  for (const [needle, text] of table) if (m.includes(needle)) return text;
  return 'Something went wrong. Nothing was changed.';
}
