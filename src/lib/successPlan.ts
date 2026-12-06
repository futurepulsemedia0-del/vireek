/**
 * Success plan — pure logic (no React, no network).
 *
 * A success plan is the set of goals staff wrote for one account. Nothing here generates a goal, a
 * baseline or a target: staff type them. The only computed number is the live "current value", which
 * the database reads from the value ledger. Limits below mirror the CHECK constraints in
 * supabase/migrations/20290315000000_success_plans.sql.
 */

export const PLAN_WINDOW_DAYS = 30;
export const GOAL_MIN = 3;
export const GOAL_MAX = 300;
export const NOTE_MAX = 300;
export const REVIEW_NOTE_MAX = 500;
export const VALUE_MAX = 100_000_000_000;
export const REVIEW_MAX_DAYS_AHEAD = 730;

export type MetricKey =
  | 'recovered_revenue_measured' | 'recovered_revenue_estimated'
  | 'saved_minutes_measured' | 'saved_minutes_estimated'
  | 'avoided_cost_measured' | 'avoided_cost_estimated';

export interface MetricDef {
  key: MetricKey;
  label: string;
  unit: 'cents' | 'minutes';
  confidence: 'measured' | 'estimated';
}

export const METRICS: readonly MetricDef[] = [
  { key: 'recovered_revenue_measured', label: 'Recovered revenue (measured)', unit: 'cents', confidence: 'measured' },
  { key: 'recovered_revenue_estimated', label: 'Recovered revenue (estimated)', unit: 'cents', confidence: 'estimated' },
  { key: 'saved_minutes_measured', label: 'Time saved (measured)', unit: 'minutes', confidence: 'measured' },
  { key: 'saved_minutes_estimated', label: 'Time saved (estimated)', unit: 'minutes', confidence: 'estimated' },
  { key: 'avoided_cost_measured', label: 'Avoided cost (measured)', unit: 'cents', confidence: 'measured' },
  { key: 'avoided_cost_estimated', label: 'Avoided cost (estimated)', unit: 'cents', confidence: 'estimated' },
];

export const metricDef = (key: string): MetricDef | undefined => METRICS.find((m) => m.key === key);

export type GoalStatus = 'active' | 'achieved' | 'missed' | 'dropped';
export const CLOSE_STATUSES: readonly Exclude<GoalStatus, 'active'>[] = ['achieved', 'missed', 'dropped'];

export interface PlanGoal {
  id: string;
  goal: string;
  metricKey: MetricKey;
  currency: string | null;
  baseline: number;
  baselineNote: string | null;
  target: number;
  reviewDate: string; // YYYY-MM-DD
  status: GoalStatus;
  reviewNote: string | null;
  /** Live value for an ACTIVE goal; null for closed goals. */
  current: number | null;
  closedAt: string | null;
}

/** Turns one RPC row into a PlanGoal, or null when the row is not usable. bigint may arrive as a string. */
export function parseGoal(raw: unknown): PlanGoal | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
  const baseline = num(r.baseline_value);
  const target = num(r.target_value);
  if (typeof r.id !== 'string' || typeof r.goal !== 'string' || !metricDef(String(r.metric_key)) || baseline === null || target === null) return null;
  if (!['active', 'achieved', 'missed', 'dropped'].includes(String(r.status))) return null;
  if (typeof r.review_date !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(r.review_date)) return null;
  return {
    id: r.id,
    goal: r.goal,
    metricKey: r.metric_key as MetricKey,
    currency: typeof r.currency === 'string' ? r.currency : null,
    baseline,
    baselineNote: typeof r.baseline_note === 'string' ? r.baseline_note : null,
    target,
    reviewDate: r.review_date.slice(0, 10),
    status: r.status as GoalStatus,
    reviewNote: typeof r.review_note === 'string' ? r.review_note : null,
    current: num(r.current_value),
    closedAt: typeof r.closed_at === 'string' ? r.closed_at : null,
  };
}

export function formatMetricValue(key: MetricKey, value: number, currency: string | null): string {
  const def = metricDef(key);
  if (def?.unit === 'minutes') {
    const h = Math.floor(value / 60);
    const m = value % 60;
    return h > 0 ? `${h} h${m > 0 ? ` ${m} min` : ''}` : `${m} min`;
  }
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency ?? 'USD' }).format(value / 100);
  } catch {
    return `${(value / 100).toFixed(2)} ${currency ?? ''}`.trim();
  }
}

/** Share of the way from baseline to target, 0-100. null when the live value is unavailable. */
export function progressPct(g: Pick<PlanGoal, 'baseline' | 'target' | 'current'>): number | null {
  if (g.current === null || g.target <= g.baseline) return null;
  const raw = ((g.current - g.baseline) / (g.target - g.baseline)) * 100;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export type ReviewState = { kind: 'overdue' | 'today' | 'upcoming'; days: number };

const utcDay = (d: Date) => d.toISOString().slice(0, 10);
const dayNumber = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

/** Compared as UTC calendar days, like the database's current_date. */
export function reviewState(reviewDate: string, now: Date): ReviewState {
  const diff = dayNumber(reviewDate) - dayNumber(utcDay(now));
  if (diff < 0) return { kind: 'overdue', days: -diff };
  if (diff === 0) return { kind: 'today', days: 0 };
  return { kind: 'upcoming', days: diff };
}

/** "12.50" -> 1250, "1,200" -> 120000. null when not a plain amount with at most 2 decimals. */
export function parseMoneyToCents(input: string): number | null {
  const s = input.trim().replace(/,/g, '');
  const m = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || '0');
  return Number.isSafeInteger(cents) ? cents : null;
}

export function parseMinutes(input: string): number | null {
  const s = input.trim();
  return /^\d{1,12}$/.test(s) ? Number(s) : null;
}

/** Edits a value field the way staff see it (dollars or minutes) and returns the stored integer. */
export function parseValueInput(key: MetricKey, input: string): number | null {
  const def = metricDef(key);
  if (!def) return null;
  const v = def.unit === 'cents' ? parseMoneyToCents(input) : parseMinutes(input);
  return v === null || v > VALUE_MAX ? null : v;
}

/** Stored integer -> the text shown in an input (dollars or minutes). */
export function valueToInput(key: MetricKey, value: number): string {
  return metricDef(key)?.unit === 'cents' ? (value / 100).toFixed(2) : String(value);
}

export interface GoalDraft {
  goal: string;
  metricKey: MetricKey | '';
  currency: string;
  baseline: string;
  target: string;
  reviewDate: string;
  baselineNote: string;
}

export const EMPTY_DRAFT: GoalDraft = { goal: '', metricKey: '', currency: '', baseline: '', target: '', reviewDate: '', baselineNote: '' };

export type DraftField = keyof GoalDraft;
export type DraftResult =
  | { ok: true; value: { goal: string; metricKey: MetricKey; currency: string | null; baseline: number; target: number; reviewDate: string; baselineNote: string | null } }
  | { ok: false; errors: Partial<Record<DraftField, string>> };

export function validateReviewDate(reviewDate: string, now: Date): string | null {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(reviewDate) ? Date.parse(`${reviewDate}T00:00:00Z`) : NaN;
  // Round-trip so impossible dates such as 2027-02-31 (which JS rolls over) are rejected.
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== reviewDate) return 'Pick a review date.';
  const diff = dayNumber(reviewDate) - dayNumber(utcDay(now));
  if (diff < 0) return 'The review date can’t be in the past.';
  if (diff > REVIEW_MAX_DAYS_AHEAD) return `The review date must be within ${REVIEW_MAX_DAYS_AHEAD} days.`;
  return null;
}

export function validateGoalText(goal: string): string | null {
  const n = goal.trim().length;
  if (n < GOAL_MIN) return `Describe the goal in at least ${GOAL_MIN} characters.`;
  if (n > GOAL_MAX) return `Keep the goal under ${GOAL_MAX} characters.`;
  return null;
}

export function validateDraft(d: GoalDraft, now: Date): DraftResult {
  const errors: Partial<Record<DraftField, string>> = {};
  const goalErr = validateGoalText(d.goal);
  if (goalErr) errors.goal = goalErr;
  const def = d.metricKey ? metricDef(d.metricKey) : undefined;
  if (!def) errors.metricKey = 'Choose a metric.';
  const ccy = d.currency.trim().toUpperCase();
  if (def?.unit === 'cents' && !/^[A-Z]{3}$/.test(ccy)) errors.currency = 'Enter a 3-letter currency code, e.g. the account’s billing currency.';
  const baseline = def ? parseValueInput(def.key, d.baseline) : null;
  const target = def ? parseValueInput(def.key, d.target) : null;
  if (def && baseline === null) errors.baseline = def.unit === 'cents' ? 'Enter an amount like 1250.00.' : 'Enter whole minutes.';
  if (def && target === null) errors.target = def.unit === 'cents' ? 'Enter an amount like 2500.00.' : 'Enter whole minutes.';
  if (baseline !== null && target !== null && target <= baseline) errors.target = 'The target must be higher than the baseline.';
  const dateErr = validateReviewDate(d.reviewDate, now);
  if (dateErr) errors.reviewDate = dateErr;
  if (d.baselineNote.trim().length > NOTE_MAX) errors.baselineNote = `Keep the note under ${NOTE_MAX} characters.`;
  if (Object.keys(errors).length > 0 || !def || baseline === null || target === null) return { ok: false, errors };
  return {
    ok: true,
    value: {
      goal: d.goal.trim(), metricKey: def.key, currency: def.unit === 'cents' ? ccy : null, baseline, target,
      reviewDate: d.reviewDate, baselineNote: d.baselineNote.trim() || null,
    },
  };
}

/** Maps a database / network error to a message staff can act on. Never echoes raw SQL text. */
export function describePlanError(err: unknown): string {
  const e = (err ?? {}) as { code?: string; message?: string };
  const msg = e.message ?? '';
  if (e.code === '23505') return 'This account already has an active goal for that metric and currency. Close it first.';
  if (e.code === '23514') return 'The database rejected those values. Check the goal text, the target (above baseline) and the limits.';
  if (msg.includes('invalid_review_date')) return 'The review date is outside the allowed range.';
  if (msg.includes('goal_closed')) return 'That goal is already closed and can’t be changed.';
  if (msg.includes('invalid_account')) return 'That account can’t have a success plan.';
  if (msg.includes('currency_mismatch')) return 'Money metrics need a currency; time metrics must not have one.';
  if (e.code === '42501' || msg.includes('forbidden')) return 'You don’t have permission to do that.';
  return 'Something went wrong. Nothing was changed. Try again.';
}
