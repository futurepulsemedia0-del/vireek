// Churn-risk scoring (rules v1). Pure: no I/O, no Deno / npm imports, so vitest can run it.
//
// A deliberately simple, transparent additive model. Three signal groups, each capped, summed to 0..100
// (higher = more likely to churn). Every point comes with a reason. Thresholds below are PROPOSALS that
// have NOT been validated against real churn outcomes: the UI labels every score "Model not validated"
// (see docs/cs/churn-forecast-model.md). TODO(owner): validate against historical cancellations, then tune.

export const MODEL_VERSION = 'rules-v1';
export const MODEL_VALIDATED = false; // flip only after a documented back-test; the staff page reads its own label constant

/** Accounts younger than this have no usable usage trend yet. */
export const MIN_ACCOUNT_AGE_DAYS = 14;
/** A usage decline is only trusted when the previous 30 days had at least this many calls. */
export const MIN_PREV_CALLS_FOR_TREND = 10;
/** With a tiny previous window, "zero calls now" still counts once the account is at least this old. */
export const NO_USAGE_MIN_AGE_DAYS = 45;

export const CAPS = { usage: 40, payment: 40, support: 20 } as const;
export const BAND_HIGH_MIN = 60;
export const BAND_MEDIUM_MIN = 30;

export type RiskBand = 'high' | 'medium' | 'low' | 'insufficient_data';
export type SignalGroup = 'usage' | 'payment' | 'support';

export interface ChurnSignals {
  account_id: string;
  account_age_days: number;
  subscription_status: string; // 'active' | 'past_due' | 'suspended' (anything else is treated as active)
  dunning_stage: number;
  payment_failures_90d: number;
  calls_30d: number;
  calls_prev_30d: number;
  tickets_30d: number;
}

export interface ChurnReason {
  code: string;
  group: SignalGroup;
  label: string;
  points: number;
}

export interface ChurnScore {
  account_id: string;
  score: number | null; // null when there is not enough history
  band: RiskBand;
  reasons: ChurnReason[];
  components: { usage: number; payment: number; support: number };
  model_version: string;
}

/** Non-finite, negative or fractional inputs become safe whole numbers (>= 0). */
const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

function usageReasons(s: { age: number; c30: number; prev: number }): ChurnReason[] {
  const { age, c30, prev } = s;
  if (prev >= MIN_PREV_CALLS_FOR_TREND) {
    const ratio = c30 / prev;
    const label = `Calls fell from ${prev} to ${c30} over the last 30 days vs the 30 before`;
    if (ratio <= 0.25) return [{ code: 'usage_decline_severe', group: 'usage', label, points: 40 }];
    if (ratio <= 0.5) return [{ code: 'usage_decline_major', group: 'usage', label, points: 28 }];
    if (ratio <= 0.75) return [{ code: 'usage_decline_moderate', group: 'usage', label, points: 14 }];
    return [];
  }
  if (c30 === 0 && age >= NO_USAGE_MIN_AGE_DAYS) {
    return [{ code: 'usage_none', group: 'usage', label: 'No calls in the last 30 days', points: 30 }];
  }
  return [];
}

function paymentReasons(s: { status: string; dunning: number; failures: number }): ChurnReason[] {
  const { status, dunning, failures } = s;
  if (status === 'suspended') return [{ code: 'payment_suspended', group: 'payment', label: 'Account suspended for non-payment', points: 40 }];
  if (status === 'past_due') {
    const out: ChurnReason[] = [{ code: 'payment_past_due', group: 'payment', label: `Payment past due (dunning stage ${dunning})`, points: 30 }];
    if (failures >= 2) out.push({ code: 'payment_failures_repeat', group: 'payment', label: `${failures} failed payments in the last 90 days`, points: 10 });
    return out;
  }
  if (failures >= 2) return [{ code: 'payment_failures_repeat', group: 'payment', label: `${failures} failed payments in the last 90 days`, points: 15 }];
  if (failures === 1) return [{ code: 'payment_failure_recent', group: 'payment', label: '1 failed payment in the last 90 days', points: 8 }];
  return [];
}

function supportReasons(t30: number): ChurnReason[] {
  if (t30 >= 6) return [{ code: 'support_volume_high', group: 'support', label: `${t30} support tickets in the last 30 days`, points: 20 }];
  if (t30 >= 3) return [{ code: 'support_volume_elevated', group: 'support', label: `${t30} support tickets in the last 30 days`, points: 10 }];
  return [];
}

const sum = (rs: ChurnReason[]) => rs.reduce((a, r) => a + r.points, 0);

export function bandFor(score: number): Exclude<RiskBand, 'insufficient_data'> {
  return score >= BAND_HIGH_MIN ? 'high' : score >= BAND_MEDIUM_MIN ? 'medium' : 'low';
}

export function scoreAccount(input: ChurnSignals): ChurnScore {
  const age = n(input.account_age_days);
  const usage = usageReasons({ age, c30: n(input.calls_30d), prev: n(input.calls_prev_30d) });
  const payment = paymentReasons({ status: String(input.subscription_status ?? ''), dunning: n(input.dunning_stage), failures: n(input.payment_failures_90d) });
  const support = supportReasons(n(input.tickets_30d));

  const components = {
    usage: Math.min(CAPS.usage, sum(usage)),
    payment: Math.min(CAPS.payment, sum(payment)),
    support: Math.min(CAPS.support, sum(support)),
  };
  const reasons = [...usage, ...payment, ...support].sort((a, b) => b.points - a.points || a.code.localeCompare(b.code));

  // A payment problem is a fact, not a trend, so it is scored even for a brand-new account.
  if (age < MIN_ACCOUNT_AGE_DAYS && components.payment === 0) {
    return { account_id: input.account_id, score: null, band: 'insufficient_data', reasons: [], components: { usage: 0, payment: 0, support: 0 }, model_version: MODEL_VERSION };
  }

  const score = Math.min(100, components.usage + components.payment + components.support);
  return { account_id: input.account_id, score, band: bandFor(score), reasons, components, model_version: MODEL_VERSION };
}

/** Parses the jsonb array from churn_risk_collect_signals(); malformed rows are dropped, never guessed. */
export function parseSignals(raw: unknown): ChurnSignals[] {
  if (!Array.isArray(raw)) return [];
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const out: ChurnSignals[] = [];
  for (const x of raw) {
    const o = (x ?? {}) as Record<string, unknown>;
    if (typeof o.account_id !== 'string' || !UUID_RE.test(o.account_id)) continue;
    out.push({
      account_id: o.account_id,
      account_age_days: n(o.account_age_days),
      subscription_status: typeof o.subscription_status === 'string' ? o.subscription_status : 'active',
      dunning_stage: n(o.dunning_stage),
      payment_failures_90d: n(o.payment_failures_90d),
      calls_30d: n(o.calls_30d),
      calls_prev_30d: n(o.calls_prev_30d),
      tickets_30d: n(o.tickets_30d),
    });
  }
  return out;
}
