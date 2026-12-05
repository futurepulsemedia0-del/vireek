/**
 * Worker-classification review records — pure logic for the Classification tab of /dashboard/hr.
 *
 * This is a RECORD KEEPER. It never decides, scores, ranks or suggests whether someone is an employee or a
 * contractor: no factor is weighted, nothing is counted toward an outcome, and no function in this file maps
 * answers to a status. What the business records is what the business chose to record.
 * TODO(counsel): the checklist wording and the factor list below are a neutral working draft ("v1-draft").
 * Counsel must supply or approve the factors that apply in each jurisdiction before this is relied on.
 *
 * Framework-free and timezone-safe like lib/hrOnboarding.ts: calendar days are "YYYY-MM-DD" strings, and
 * "today" is always passed in. The database is the authority (supabase/migrations/
 * 20290312000000_hr_worker_classification_reviews.sql); this file mirrors its rules for early validation.
 */

import { diffDays, isValidIsoDate } from '@/lib/hrOnboarding';

// ---------------------------------------------------------------------------
// Statuses (what the business recorded) and checklist answers
// ---------------------------------------------------------------------------

export type ClassificationStatus = 'employee' | 'contractor' | 'needs_advice';
export const CLASSIFICATION_STATUSES: readonly ClassificationStatus[] = ['employee', 'contractor', 'needs_advice'];
export const CLASSIFICATION_STATUS_LABELS: Record<ClassificationStatus, string> = {
  employee: 'Recorded as employee',
  contractor: 'Recorded as contractor',
  needs_advice: 'Needs advice',
};

export type FactorAnswer = 'yes' | 'no' | 'unsure';
export const FACTOR_ANSWERS: readonly FactorAnswer[] = ['yes', 'no', 'unsure'];
export const FACTOR_ANSWER_LABELS: Record<FactorAnswer, string> = { yes: 'Yes', no: 'No', unsure: 'Not sure' };

/** Stored with every review so an old record can always be read against the wording that was in force. */
export const FACTOR_SET_VERSION = 'v1-draft';

export interface ClassificationFactor {
  key: string;
  statement: string;
}
export interface ClassificationFactorGroup {
  id: string;
  title: string;
  factors: readonly ClassificationFactor[];
}

/**
 * Neutral FACT statements, answered yes / no / not sure. There is deliberately no "points to employee" or
 * "points to contractor" direction on any of them. TODO(counsel): confirm, replace or extend per jurisdiction.
 */
export const FACTOR_GROUPS: readonly ClassificationFactorGroup[] = [
  {
    id: 'control',
    title: 'How the work is directed',
    factors: [
      { key: 'schedule_set_by_business', statement: 'The business sets this person’s working days and hours.' },
      { key: 'methods_directed', statement: 'The business instructs this person on how to do the work, not only on the result.' },
      { key: 'training_required', statement: 'The business requires this person to complete its training.' },
      { key: 'work_reviewed_closely', statement: 'The business supervises or reviews this person’s work while it is in progress.' },
    ],
  },
  {
    id: 'money',
    title: 'Money and equipment',
    factors: [
      { key: 'tools_provided_by_business', statement: 'The business provides the tools, vehicle or equipment used for the work.' },
      { key: 'expenses_reimbursed', statement: 'The business reimburses this person’s work expenses.' },
      { key: 'paid_by_time', statement: 'This person is paid by the hour, week or salary rather than per project.' },
      { key: 'serves_other_customers', statement: 'This person offers the same kind of work to other customers or businesses.' },
    ],
  },
  {
    id: 'relationship',
    title: 'The working relationship',
    factors: [
      { key: 'written_agreement', statement: 'There is a signed written agreement describing the relationship.' },
      { key: 'benefits_provided', statement: 'The business provides benefits such as paid leave, insurance or a retirement plan.' },
      { key: 'open_ended', statement: 'The relationship has no set end date or project scope.' },
      { key: 'core_to_business', statement: 'The work is part of the business’s regular line of work.' },
    ],
  },
];

export const ALL_FACTOR_KEYS: readonly string[] = FACTOR_GROUPS.flatMap((g) => g.factors.map((f) => f.key));
export const FACTOR_COUNT = ALL_FACTOR_KEYS.length;

export const MAX_BASIS_LENGTH = 1000;
/** Same ceiling as the database CHECK: a review is never scheduled more than 366 days out. */
export const MAX_REVIEW_INTERVAL_DAYS = 366;
/** Reminder window used by hr_notify_due_classification_reviews(). */
export const REMINDER_WINDOW_DAYS = 14;
/** "Due soon" badge window in the UI. */
export const DUE_SOON_DAYS = 30;

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

export interface ClassificationReview {
  id: string;
  employee_id: string;
  recorded_status: ClassificationStatus;
  basis_note: string;
  factor_set_version: string;
  factors: Record<string, FactorAnswer>;
  reviewed_on: string;
  next_review_due: string;
  created_at: string;
}

const isStatus = (v: unknown): v is ClassificationStatus => typeof v === 'string' && (CLASSIFICATION_STATUSES as readonly string[]).includes(v);
const isAnswer = (v: unknown): v is FactorAnswer => typeof v === 'string' && (FACTOR_ANSWERS as readonly string[]).includes(v);
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);

/** Keeps only known factor keys with valid answers. Unknown keys from an older or newer wording are dropped from the form. */
export function sanitizeAnswers(raw: unknown): Record<string, FactorAnswer> {
  const out: Record<string, FactorAnswer> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const src = raw as Record<string, unknown>;
  for (const key of ALL_FACTOR_KEYS) {
    const v = src[key];
    if (isAnswer(v)) out[key] = v;
  }
  return out;
}

/** Never trusts a row it has not checked. Returns null for anything unusable. */
export function normalizeReview(row: unknown): ClassificationReview | null {
  const r = row as Record<string, unknown> | null;
  const id = text(r?.id);
  const employee_id = text(r?.employee_id);
  const status = r?.recorded_status;
  const reviewedOn = r?.reviewed_on;
  const nextDue = r?.next_review_due;
  if (!id || !employee_id || !isStatus(status) || !isValidIsoDate(reviewedOn) || !isValidIsoDate(nextDue)) return null;
  return {
    id,
    employee_id,
    recorded_status: status,
    basis_note: text(r?.basis_note) ?? '',
    factor_set_version: text(r?.factor_set_version) ?? 'unknown',
    factors: sanitizeAnswers(r?.factors),
    reviewed_on: reviewedOn,
    next_review_due: nextDue,
    created_at: text(r?.created_at) ?? '',
  };
}

export function normalizeReviews(rows: unknown): ClassificationReview[] {
  if (!Array.isArray(rows)) return [];
  return rows.map(normalizeReview).filter((x): x is ClassificationReview => x !== null);
}

/** Newest review first (by review date, then creation time). */
export function sortReviews(reviews: readonly ClassificationReview[]): ClassificationReview[] {
  return [...reviews].sort((a, b) => (a.reviewed_on === b.reviewed_on ? b.created_at.localeCompare(a.created_at) : b.reviewed_on.localeCompare(a.reviewed_on)));
}

/** Latest review for each employee, mirroring the hr_classification_current view. */
export function latestByEmployee(reviews: readonly ClassificationReview[]): Map<string, ClassificationReview> {
  const latest = new Map<string, ClassificationReview>();
  for (const r of sortReviews(reviews)) if (!latest.has(r.employee_id)) latest.set(r.employee_id, r);
  return latest;
}

// ---------------------------------------------------------------------------
// Dates and due states
// ---------------------------------------------------------------------------

/** Same calendar date one year later; 29 February becomes 28 February (matches PostgreSQL date + interval '1 year'). */
export function defaultNextReviewDue(reviewedOn: string): string {
  if (!isValidIsoDate(reviewedOn)) return reviewedOn;
  const [y, m, d] = reviewedOn.split('-').map(Number);
  const candidate = new Date(Date.UTC(y + 1, m - 1, d));
  if (candidate.getUTCMonth() !== m - 1) return new Date(Date.UTC(y + 1, m, 0)).toISOString().slice(0, 10);
  return candidate.toISOString().slice(0, 10);
}

export type DueState = 'never' | 'ok' | 'due_soon' | 'overdue';

export function reviewDueState(latest: ClassificationReview | undefined, today: string): DueState {
  if (!latest) return 'never';
  const days = diffDays(today, latest.next_review_due);
  if (days < 0) return 'overdue';
  if (days <= DUE_SOON_DAYS) return 'due_soon';
  return 'ok';
}

export const DUE_STATE_LABELS: Record<DueState, string> = {
  never: 'Not yet reviewed',
  ok: 'Up to date',
  due_soon: 'Review due soon',
  overdue: 'Review overdue',
};

// ---------------------------------------------------------------------------
// Checklist progress (completeness only — never a score)
// ---------------------------------------------------------------------------

export function checklistProgress(answers: Record<string, FactorAnswer>): { answered: number; total: number; complete: boolean } {
  const answered = ALL_FACTOR_KEYS.filter((k) => isAnswer(answers[k])).length;
  return { answered, total: FACTOR_COUNT, complete: answered === FACTOR_COUNT };
}

// ---------------------------------------------------------------------------
// Draft validation (mirrors hr_record_classification_review)
// ---------------------------------------------------------------------------

export interface ClassificationDraft {
  status: ClassificationStatus | '';
  basis: string;
  reviewedOn: string;
  nextDue: string;
  answers: Record<string, FactorAnswer>;
}

export interface DraftErrors {
  status?: string;
  basis?: string;
  reviewedOn?: string;
  nextDue?: string;
}

export function emptyDraft(today: string): ClassificationDraft {
  return { status: '', basis: '', reviewedOn: today, nextDue: defaultNextReviewDue(today), answers: {} };
}

/** Start a new review from the previous one so the owner edits instead of retyping. Dates reset to today. */
export function draftFromReview(previous: ClassificationReview | undefined, today: string): ClassificationDraft {
  if (!previous) return emptyDraft(today);
  return { status: previous.recorded_status, basis: previous.basis_note, reviewedOn: today, nextDue: defaultNextReviewDue(today), answers: { ...previous.factors } };
}

export function validateDraft(draft: ClassificationDraft, today: string): DraftErrors {
  const errors: DraftErrors = {};
  if (!isStatus(draft.status)) errors.status = 'Choose what the business has recorded.';
  const basis = draft.basis.trim();
  if (basis.length < 1) errors.basis = 'Write the basis for this record.';
  else if (basis.length > MAX_BASIS_LENGTH) errors.basis = `Keep the basis under ${MAX_BASIS_LENGTH} characters.`;
  if (!isValidIsoDate(draft.reviewedOn)) errors.reviewedOn = 'Enter the review date.';
  else if (diffDays(today, draft.reviewedOn) > 1 || diffDays(draft.reviewedOn, today) > MAX_REVIEW_INTERVAL_DAYS) {
    errors.reviewedOn = 'The review date must be today or within the past year.';
  }
  if (!isValidIsoDate(draft.nextDue)) errors.nextDue = 'Enter the next review date.';
  else if (!errors.reviewedOn && isValidIsoDate(draft.reviewedOn)) {
    const gap = diffDays(draft.reviewedOn, draft.nextDue);
    if (gap < 1) errors.nextDue = 'The next review must be after this review.';
    else if (gap > MAX_REVIEW_INTERVAL_DAYS) errors.nextDue = 'Reviews must repeat at least once a year.';
  }
  return errors;
}

export const hasErrors = (e: DraftErrors): boolean => Object.keys(e).length > 0;

// ---------------------------------------------------------------------------
// Informational cross-check with payroll (never a conclusion)
// ---------------------------------------------------------------------------

/**
 * True when the payroll record (employees.employment_type: 'w2' | '1099') and the HR record point at different
 * treatments. It only says the two records differ, so the owner can check which one is out of date.
 */
export function payrollRecordDiffers(status: ClassificationStatus, employmentType: string | null | undefined): boolean {
  if (status === 'needs_advice') return false;
  if (employmentType === 'w2') return status === 'contractor';
  if (employmentType === '1099') return status === 'employee';
  return false;
}

export const PAYROLL_TYPE_LABELS: Record<string, string> = { w2: 'W-2', '1099': '1099' };

// ---------------------------------------------------------------------------
// Summary for the tab badge and header tiles
// ---------------------------------------------------------------------------

export interface ClassificationSummary {
  activeEmployees: number;
  neverReviewed: number;
  overdue: number;
  dueSoon: number;
  needsAdvice: number;
}

export function summarizeClassification(
  employees: readonly { id: string; active: boolean }[],
  reviews: readonly ClassificationReview[],
  today: string,
): ClassificationSummary {
  const latest = latestByEmployee(reviews);
  const s: ClassificationSummary = { activeEmployees: 0, neverReviewed: 0, overdue: 0, dueSoon: 0, needsAdvice: 0 };
  for (const e of employees) {
    if (!e.active) continue;
    s.activeEmployees += 1;
    const l = latest.get(e.id);
    const state = reviewDueState(l, today);
    if (state === 'never') s.neverReviewed += 1;
    else if (state === 'overdue') s.overdue += 1;
    else if (state === 'due_soon') s.dueSoon += 1;
    if (l?.recorded_status === 'needs_advice') s.needsAdvice += 1;
  }
  return s;
}
