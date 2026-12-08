/**
 * Enterprise risk register: pure logic (no I/O).
 *
 * score = likelihood x impact (both whole numbers 1-5). A risk's review is overdue when today (UTC) is after its
 * next review date and the risk is not closed. Same rules as supabase/migrations/20290401000002_enterprise_risk_register.sql
 * (enterpriseRisksMigration.test.ts checks the two agree).
 *
 * The scale labels below are the ones already proposed in docs/compliance/risk-register.json (status: PROPOSED).
 * TODO(owner): approve the scoring method, the review interval after a review (REVIEW_INTERVAL_DEFAULT_DAYS is only a
 * form default, quarterly, from docs/compliance/SOC2_READINESS.md) and whether score bands should exist. No bands are defined.
 */
import { toCsv } from '@/lib/cashConversion/csv';

export const RISK_CATEGORIES = ['strategic', 'financial', 'legal', 'vendor', 'people', 'reputational'] as const;
export const RISK_STATUSES = ['open', 'mitigating', 'accepted', 'closed'] as const;
export type RiskCategory = (typeof RISK_CATEGORIES)[number];
export type RiskStatus = (typeof RISK_STATUSES)[number];

export const CATEGORY_LABEL: Record<RiskCategory, string> = {
  strategic: 'Strategic', financial: 'Financial', legal: 'Legal', vendor: 'Vendor', people: 'People', reputational: 'Reputational',
};
export const STATUS_LABEL: Record<RiskStatus, string> = { open: 'Open', mitigating: 'Mitigating', accepted: 'Accepted', closed: 'Closed' };

export const LIKELIHOOD_LABEL: Record<number, string> = { 1: 'Rare', 2: 'Unlikely', 3: 'Possible', 4: 'Likely', 5: 'Almost certain' };
export const IMPACT_LABEL: Record<number, string> = { 1: 'Minor', 2: 'Moderate', 3: 'Significant', 4: 'Major', 5: 'Severe' };

/** Only a default for the "next review" field when marking a risk reviewed. Nothing enforces it. */
export const REVIEW_INTERVAL_DEFAULT_DAYS = 90;

/** Same numbers as the table's CHECK constraints. */
export const LIMITS = {
  title: { min: 3, max: 200 },
  description: { max: 2000 },
  owner: { min: 1, max: 120 },
  mitigation: { max: 3000 },
} as const;

export interface RiskRow {
  id: string;
  title: string;
  description: string | null;
  category: RiskCategory;
  owner: string;
  likelihood: number;
  impact: number;
  score: number;
  mitigation: string | null;
  status: RiskStatus;
  next_review_date: string;
  last_reviewed_on: string | null;
  created_at: string;
  updated_at: string;
  updated_by: string | null;
}

// ------------------------------------------------------------------ scoring
const isScale = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5;

/** likelihood x impact, or null unless both are whole numbers from 1 to 5. */
export function riskScore(likelihood: unknown, impact: unknown): number | null {
  return isScale(likelihood) && isScale(impact) ? likelihood * impact : null;
}

// ------------------------------------------------------------------ dates (UTC, day precision)
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

export function dayNumber(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = DATE_RE.exec(s);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return Math.round(t / DAY_MS);
}
export const todayUtc = (now: Date = new Date()): string => now.toISOString().slice(0, 10);

/** `isoDate` plus `days` days, or null if `isoDate` is invalid. */
export function addDays(isoDate: string, days: number): string | null {
  const n = dayNumber(isoDate);
  return n === null ? null : new Date((n + days) * DAY_MS).toISOString().slice(0, 10);
}

// ------------------------------------------------------------------ overdue
/**
 * Whole days the review is overdue (>= 1), or 0 when it is not overdue.
 * Not overdue: closed risks, and reviews due today or later. A missing or malformed date counts as overdue
 * (it cannot be shown to be on time); the database makes the date NOT NULL, so this only guards bad data.
 */
export function daysOverdue(r: Pick<RiskRow, 'status' | 'next_review_date'>, today: string): number {
  if (r.status === 'closed') return 0;
  const due = dayNumber(r.next_review_date);
  const now = dayNumber(today);
  if (now === null) return 0;
  if (due === null) return 1;
  return due < now ? now - due : 0;
}
export const isReviewOverdue = (r: Pick<RiskRow, 'status' | 'next_review_date'>, today: string): boolean => daysOverdue(r, today) > 0;

export const countOverdue = (rows: readonly RiskRow[], today: string): number => rows.filter((r) => isReviewOverdue(r, today)).length;

/**
 * Display order: overdue reviews first (longest overdue first), then open risks by score (highest first), earliest
 * review date, then title. Closed risks go last. Does not mutate the input.
 */
export function sortRisks<T extends RiskRow>(rows: readonly T[], today: string): T[] {
  const rank = (r: T) => (r.status === 'closed' ? 2 : isReviewOverdue(r, today) ? 0 : 1);
  return [...rows].sort((a, b) =>
    rank(a) - rank(b)
    || daysOverdue(b, today) - daysOverdue(a, today)
    || b.score - a.score
    || (dayNumber(a.next_review_date) ?? Number.MAX_SAFE_INTEGER) - (dayNumber(b.next_review_date) ?? Number.MAX_SAFE_INTEGER)
    || a.title.localeCompare(b.title));
}

// ------------------------------------------------------------------ filters
export interface RiskFilter { category: RiskCategory | 'all'; status: RiskStatus | 'all' | 'not_closed'; overdueOnly: boolean }
export const DEFAULT_FILTER: RiskFilter = { category: 'all', status: 'not_closed', overdueOnly: false };

export function filterRisks<T extends RiskRow>(rows: readonly T[], f: RiskFilter, today: string): T[] {
  return rows.filter((r) =>
    (f.category === 'all' || r.category === f.category)
    && (f.status === 'all' || (f.status === 'not_closed' ? r.status !== 'closed' : r.status === f.status))
    && (!f.overdueOnly || isReviewOverdue(r, today)));
}

// ------------------------------------------------------------------ validation
export type ErrorKey =
  | 'title_length' | 'too_long' | 'owner_required' | 'owner_length' | 'bad_category' | 'bad_scale' | 'bad_status'
  | 'bad_date' | 'mitigation_required' | 'review_in_past';

export const ERROR_MESSAGES: Record<ErrorKey, string> = {
  title_length: `Title must be ${LIMITS.title.min} to ${LIMITS.title.max} characters.`,
  too_long: 'This is longer than the allowed length.',
  owner_required: 'Enter who owns this risk (a person or a role).',
  owner_length: `Owner must be ${LIMITS.owner.min} to ${LIMITS.owner.max} characters.`,
  bad_category: 'Choose a category.',
  bad_scale: 'Choose a whole number from 1 to 5.',
  bad_status: 'Choose a status.',
  bad_date: 'Use a real date in the form YYYY-MM-DD.',
  mitigation_required: 'Describe the mitigation (or the reason for accepting the risk) before using this status.',
  review_in_past: 'The next review date must be after today.',
};

/** Values as typed in the form: everything is a string. */
export interface Draft {
  id: string;
  title: string;
  description: string;
  category: string;
  owner: string;
  likelihood: string;
  impact: string;
  mitigation: string;
  status: string;
  next_review_date: string;
}
export type DraftErrors = Partial<Record<keyof Draft, ErrorKey>>;

export const emptyDraft = (): Draft => ({
  id: '', title: '', description: '', category: '', owner: '', likelihood: '', impact: '', mitigation: '', status: 'open', next_review_date: '',
});

export const toDraft = (r: RiskRow): Draft => ({
  id: r.id, title: r.title, description: r.description ?? '', category: r.category, owner: r.owner,
  likelihood: String(r.likelihood), impact: String(r.impact), mitigation: r.mitigation ?? '', status: r.status, next_review_date: r.next_review_date,
});

const scaleOf = (s: string): number | null => (/^[1-5]$/.test(s.trim()) ? Number(s.trim()) : null);

/**
 * `today` is used only to refuse a new risk, or an edit that moves the review date, to a date in the past. An unchanged
 * overdue date can still be saved (the risk then stays overdue and is shown that way): pass `initialReviewDate`.
 */
export function validateDraft(d: Draft, today: string, initialReviewDate?: string): DraftErrors {
  const e: DraftErrors = {};
  const title = d.title.trim();
  if (title.length < LIMITS.title.min || title.length > LIMITS.title.max) e.title = 'title_length';
  if (d.description.trim().length > LIMITS.description.max) e.description = 'too_long';
  const owner = d.owner.trim();
  if (owner === '') e.owner = 'owner_required';
  else if (owner.length > LIMITS.owner.max) e.owner = 'owner_length';
  if (!(RISK_CATEGORIES as readonly string[]).includes(d.category)) e.category = 'bad_category';
  if (scaleOf(d.likelihood) === null) e.likelihood = 'bad_scale';
  if (scaleOf(d.impact) === null) e.impact = 'bad_scale';
  if (d.mitigation.trim().length > LIMITS.mitigation.max) e.mitigation = 'too_long';
  if (!(RISK_STATUSES as readonly string[]).includes(d.status)) e.status = 'bad_status';
  else if ((d.status === 'mitigating' || d.status === 'accepted') && d.mitigation.trim() === '' && e.mitigation === undefined) e.mitigation = 'mitigation_required';
  const date = d.next_review_date.trim();
  if (dayNumber(date) === null) e.next_review_date = 'bad_date';
  else if (date !== initialReviewDate && (dayNumber(date) as number) < (dayNumber(today) as number)) e.next_review_date = 'review_in_past';
  return e;
}

const blankToNull = (s: string): string | null => (s.trim() === '' ? null : s.trim());

/** Database payload for a validated draft. `score` is never sent: the database computes it. */
export function draftToPatch(d: Draft) {
  return {
    title: d.title.trim(),
    description: blankToNull(d.description),
    category: d.category as RiskCategory,
    owner: d.owner.trim(),
    likelihood: Number(d.likelihood.trim()),
    impact: Number(d.impact.trim()),
    mitigation: blankToNull(d.mitigation),
    status: d.status as RiskStatus,
    next_review_date: d.next_review_date.trim(),
  };
}

/** Validates the "next review" date for Mark reviewed (always strictly after today). */
export function validateNextReview(next: string, today: string): ErrorKey | null {
  const n = dayNumber(next.trim());
  const t = dayNumber(today);
  if (n === null) return 'bad_date';
  return t !== null && n <= t ? 'review_in_past' : null;
}

// ------------------------------------------------------------------ CSV export
export function risksToCsv(rows: readonly RiskRow[], today: string): string {
  return toCsv(sortRisks(rows, today), [
    { header: 'title', value: (r: RiskRow) => r.title },
    { header: 'category', value: (r: RiskRow) => r.category },
    { header: 'owner', value: (r: RiskRow) => r.owner },
    { header: 'likelihood', value: (r: RiskRow) => r.likelihood },
    { header: 'impact', value: (r: RiskRow) => r.impact },
    { header: 'score', value: (r: RiskRow) => r.score },
    { header: 'status', value: (r: RiskRow) => r.status },
    { header: 'mitigation', value: (r: RiskRow) => r.mitigation },
    { header: 'next_review_date', value: (r: RiskRow) => r.next_review_date },
    { header: 'last_reviewed_on', value: (r: RiskRow) => r.last_reviewed_on },
    { header: 'review_overdue_days', value: (r: RiskRow) => daysOverdue(r, today) },
    { header: 'description', value: (r: RiskRow) => r.description },
  ]);
}
