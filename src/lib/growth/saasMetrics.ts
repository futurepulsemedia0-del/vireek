/**
 * Company SaaS metrics — pure definitions (no I/O, NO imports, so the unit tests run under plain node).
 *
 * Division of labour (same rule as growthMetrics.ts):
 *   SQL  (supabase/migrations/20290307000100_saas_metrics_views.sql and 20290314000001_saas_rule40_magic_number.sql)
 *        produces recorded raw numbers from subscription_facts and growth_marketing_spend.
 *   Here every ratio and every "is there enough data?" decision lives, once.
 *
 * Contract: a value is a number or null. null is never shown as 0. Every null carries a stable `reason`
 * key that the UI maps to growth.reason.<reason>. The shape is structurally identical to `MetricValue`
 * in growthMetrics.ts, so <MetricTile> accepts it unchanged.
 *
 * Units: ratios are fractions (0.42 = 42%). Money is integer minor units. Currencies are never mixed.
 * Definitions (mirrored in docs/finance/metrics-definitions.md):
 *   Rule of 40  = ARR growth year over year + profit margin                      (profit margin: staff input)
 *   Magic Number = net new ARR in the quarter / sales & marketing spend of the PRIOR quarter   (ARR-based variant)
 *   NRR, GRR     = taken from metrics_retention_monthly_v (basis points)
 *   CAC payback  = taken from metrics_cac_payback_monthly_v (months)
 */

export type SaasLabel = 'measured' | 'estimated';
export type SaasStatus = 'ok' | 'low_sample' | 'insufficient';

export interface SaasMetric {
  value: number | null;
  status: SaasStatus;
  label: SaasLabel;
  /** Sample size behind the value (accounts or new logos); 0 when the metric has no sample concept. */
  n: number;
  /** growth.reason.<reason>; null unless status is 'insufficient'. */
  reason: string | null;
}

/** Same threshold as MIN_CELL_N in src/lib/stats/inference.ts. Kept literal here to stay import-free. */
export const MIN_SAMPLE = 30;
/** A profit margin outside this range is a typing error, not a result (-1000% .. +100%). */
export const MIN_MARGIN = -10;
export const MAX_MARGIN = 1;

const insufficient = (reason: string, label: SaasLabel, n = 0): SaasMetric => ({ value: null, status: 'insufficient', label, n, reason });
const ok = (value: number, label: SaasLabel, n = 0, status: SaasStatus = 'ok'): SaasMetric => ({
  value,
  status,
  label,
  n,
  reason: status === 'low_sample' ? 'sample_below_minimum' : null,
});

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const round = (v: number, digits: number): number => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

/* ---------- ARR growth ---------- */

/**
 * Year-over-year ARR growth as a fraction: arr / arrYearAgo - 1.
 * Needs a strictly positive year-ago ARR; a company that had no ARR 12 months ago has no defined growth rate.
 */
export function arrGrowthYoY(arrCents: number | null, arrYearAgoCents: number | null): SaasMetric {
  if (!isNum(arrCents) || arrCents < 0) return insufficient('no_history', 'measured');
  if (!isNum(arrYearAgoCents)) return insufficient('history_too_short', 'measured');
  if (arrYearAgoCents <= 0) return insufficient('no_prior_arr', 'measured');
  return ok(round(arrCents / arrYearAgoCents - 1, 6), 'measured');
}

/* ---------- Rule of 40 ---------- */

export interface RuleOf40Input {
  /** ARR at the end of the month (MRR x 12), minor units. */
  arrCents: number | null;
  /** ARR at the end of the same month one year earlier. null when the ledger does not reach back that far. */
  arrYearAgoCents: number | null;
  /** Profit margin for the month as a fraction, entered by staff (operating, EBITDA or FCF; the basis is stored beside it). null = not entered. */
  profitMargin: number | null;
  /** The month is still in progress, so its ARR snapshot can still change. */
  isPartial: boolean;
}

export interface RuleOf40Result extends SaasMetric {
  growth: SaasMetric;
  /** Echo of the margin used; null when none. */
  profitMargin: number | null;
}

/**
 * Rule of 40 = growth + profit margin, as a fraction (0.40 = the "40" threshold).
 * Estimated, because the margin is a staff-entered figure, not derived from a ledger.
 * Never falls back to gross margin: gross margin is not a profit margin and would overstate the score.
 */
export function ruleOf40(i: RuleOf40Input): RuleOf40Result {
  const growth = arrGrowthYoY(i.arrCents, i.arrYearAgoCents);
  const withParts = (m: SaasMetric): RuleOf40Result => ({ ...m, growth, profitMargin: isNum(i.profitMargin) ? i.profitMargin : null });
  if (i.isPartial) return withParts(insufficient('partial_month', 'estimated'));
  if (growth.value === null) return withParts(insufficient(growth.reason ?? 'missing_inputs', 'estimated'));
  if (!isNum(i.profitMargin)) return withParts(insufficient('no_profit_margin', 'estimated'));
  if (i.profitMargin < MIN_MARGIN || i.profitMargin > MAX_MARGIN) return withParts(insufficient('invalid_profit_margin', 'estimated'));
  return withParts(ok(round(growth.value + i.profitMargin, 6), 'estimated'));
}

/* ---------- Magic Number ---------- */

export interface MagicNumberInput {
  /** ARR at the end of the quarter (month m). */
  arrEndCents: number | null;
  /** ARR at the end of the previous quarter (month m-3). */
  arrPriorQuarterEndCents: number | null;
  /** Sum of growth_marketing_spend over the PRIOR quarter (months m-5 .. m-3) in the same currency. null when no row exists. */
  priorQuarterSpendCents: number | null;
  /** How many of those three months have a spend row (0..3). A missing month is not a zero month. */
  priorQuarterSpendMonths: number;
  /** The quarter-end month is still in progress. */
  isPartial: boolean;
}

export interface MagicNumberResult extends SaasMetric {
  netNewArrCents: number | null;
}

/**
 * Magic Number (ARR-based variant) = (ARR end of quarter - ARR end of previous quarter) / S&M spend of the previous quarter.
 * The revenue-based textbook variant uses recognised quarterly revenue, which Vireek does not hold; ARR is MRR x 12 from the Stripe
 * subscription ledger, so this is a run-rate figure and is labelled in the UI. Roughly: above 0.75 spend is converting efficiently,
 * below 0.5 it is not (a heuristic, not a promise). The value can be negative when ARR shrank, which is a real result.
 * Measured: both inputs are recorded data. Insufficient unless all three months of prior-quarter spend were entered.
 */
export function magicNumber(i: MagicNumberInput): MagicNumberResult {
  const done = (m: SaasMetric, net: number | null): MagicNumberResult => ({ ...m, netNewArrCents: net });
  if (i.isPartial) return done(insufficient('partial_month', 'measured'), null);
  if (!isNum(i.arrEndCents) || i.arrEndCents < 0) return done(insufficient('no_history', 'measured'), null);
  if (!isNum(i.arrPriorQuarterEndCents)) return done(insufficient('history_too_short', 'measured'), null);
  const net = i.arrEndCents - i.arrPriorQuarterEndCents;
  if (!isNum(i.priorQuarterSpendCents) || i.priorQuarterSpendMonths <= 0) return done(insufficient('no_spend_recorded', 'measured'), net);
  if (i.priorQuarterSpendMonths < 3) return done(insufficient('incomplete_spend_quarter', 'measured'), net);
  if (i.priorQuarterSpendCents < 0) return done(insufficient('missing_inputs', 'measured'), net);
  if (i.priorQuarterSpendCents === 0) return done(insufficient('zero_spend', 'measured'), net);
  return done(ok(round(net / i.priorQuarterSpendCents, 4), 'measured'), net);
}

/* ---------- Row mappers for views that already compute the value in SQL ---------- */

export interface RetentionRow {
  nrr_bp: number | null;
  grr_bp: number | null;
  cohort_accounts: number;
  availability: string;
  is_partial?: boolean;
}

const AVAILABILITY_REASON: Record<string, string> = {
  not_available_history_too_short: 'history_too_short',
  not_available_no_cohort: 'no_cohort',
  not_available_no_spend: 'no_spend_recorded',
  not_available_no_new_logos: 'no_new_customers',
  not_available_no_new_mrr: 'no_new_mrr',
  not_available_no_gross_margin: 'no_gross_margin',
};
const reasonOf = (availability: string): string => AVAILABILITY_REASON[availability] ?? 'missing_inputs';

function retentionMetric(bp: number | null, row: RetentionRow): SaasMetric {
  const n = isNum(row.cohort_accounts) && row.cohort_accounts > 0 ? row.cohort_accounts : 0;
  if (row.availability !== 'ok' || !isNum(bp)) return insufficient(reasonOf(row.availability), 'measured', n);
  if (row.is_partial) return insufficient('partial_month', 'measured', n);
  return ok(bp / 10000, 'measured', n, n < MIN_SAMPLE ? 'low_sample' : 'ok');
}

/** NRR for one metrics_retention_monthly_v row. Cohorts under MIN_SAMPLE accounts are flagged low_sample. */
export const nrrFromRow = (row: RetentionRow): SaasMetric => retentionMetric(row.nrr_bp, row);
/** GRR for one metrics_retention_monthly_v row. */
export const grrFromRow = (row: RetentionRow): SaasMetric => retentionMetric(row.grr_bp, row);

export interface CacPaybackRow {
  cac_cents: number | null;
  payback_months: number | null;
  new_logos: number;
  availability: string;
  is_partial?: boolean;
}

/** CAC payback for one metrics_cac_payback_monthly_v row. Estimated: gross margin is a staff input. */
export function cacPaybackFromRow(row: CacPaybackRow): SaasMetric {
  const n = isNum(row.new_logos) && row.new_logos > 0 ? row.new_logos : 0;
  if (row.availability !== 'ok' || !isNum(row.payback_months)) return insufficient(reasonOf(row.availability), 'estimated', n);
  if (row.is_partial) return insufficient('partial_month', 'estimated', n);
  return ok(row.payback_months, 'estimated', n, n < MIN_SAMPLE ? 'low_sample' : 'ok');
}

/* ---------- Parsing the raw RPC payload defensively ---------- */

export interface SaasInputRow {
  month: string;
  currency: string;
  arrCents: number | null;
  arrYearAgoCents: number | null;
  arrPriorQuarterEndCents: number | null;
  priorQuarterSpendCents: number | null;
  priorQuarterSpendMonths: number;
  profitMarginBp: number | null;
  profitMarginBasis: string | null;
  isPartial: boolean;
}

const numOrNull = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return isNum(n) ? n : null;
};

/** Parses one row of staff_metrics_rule40_magic().inputs. Anything malformed becomes null, never 0. */
export function parseInputRow(v: unknown): SaasInputRow | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  if (typeof r.month !== 'string' || typeof r.currency !== 'string') return null;
  const months = numOrNull(r.prior_quarter_spend_months);
  return {
    month: r.month,
    currency: r.currency,
    arrCents: numOrNull(r.arr_cents),
    arrYearAgoCents: numOrNull(r.arr_year_ago_cents),
    arrPriorQuarterEndCents: numOrNull(r.arr_prior_quarter_cents),
    priorQuarterSpendCents: numOrNull(r.prior_quarter_spend_cents),
    priorQuarterSpendMonths: months !== null && months >= 0 && months <= 3 ? Math.trunc(months) : 0,
    profitMarginBp: numOrNull(r.profit_margin_bp),
    profitMarginBasis: typeof r.profit_margin_basis === 'string' ? r.profit_margin_basis : null,
    isPartial: r.is_partial === true,
  };
}

/** Rule of 40 for one parsed input row. */
export const ruleOf40FromInput = (r: SaasInputRow): RuleOf40Result =>
  ruleOf40({
    arrCents: r.arrCents,
    arrYearAgoCents: r.arrYearAgoCents,
    profitMargin: r.profitMarginBp === null ? null : r.profitMarginBp / 10000,
    isPartial: r.isPartial,
  });

/** Magic Number for one parsed input row. */
export const magicNumberFromInput = (r: SaasInputRow): MagicNumberResult =>
  magicNumber({
    arrEndCents: r.arrCents,
    arrPriorQuarterEndCents: r.arrPriorQuarterEndCents,
    priorQuarterSpendCents: r.priorQuarterSpendCents,
    priorQuarterSpendMonths: r.priorQuarterSpendMonths,
    isPartial: r.isPartial,
  });
