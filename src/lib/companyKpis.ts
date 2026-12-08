/**
 * Company KPI engine for /staff/company-kpis. PURE (no I/O): the page feeds it the ledger events and the month's
 * cost aggregates; every number on screen comes from here, so the formulas are unit-tested in one place.
 *
 * Rules that apply to every KPI:
 *  - A KPI that cannot be computed from real data is `value: null` with a human `reason`. It is NEVER 0.
 *  - A true zero (e.g. no churn in a month the ledger fully covers) stays 0.
 *  - MRR comes from the Stripe-derived ledger (list price x quantity, no discounts, USD assumed; see
 *    docs/finance/company-kpis.md). Cost comes from cost_ledger (variable usage cost only).
 *  - Subscription/ledger logic is reused from the founder KPI engine, not re-implemented.
 */
import {
  activeAccountIds, addMonths, bp, buildLedger, computeRetention, monthBounds,
  type Ledger, type MrrPoint, type RetentionResult,
} from '../../supabase/functions/_shared/analytics/founderKpis';

/** [account_key, event_at ISO, mrr_cents, stripe status | null, kind] - as returned by staff_company_kpi_events(). */
export type LedgerEvent = readonly [accountKey: string, at: string, mrrCents: number, status: string | null, kind: string];

export interface Kpi {
  value: number | null;
  /** Why value is null (shown instead of a number). Null when value is present. */
  reason: string | null;
}

export interface CostSummary {
  month: string;
  events: number;
  totalMicro: number;
  estimatedMicro: number;
  aiMicro: number;
  aiEstimatedMicro: number;
  aiAccounts: number;
  unattributedMicro: number;
  byResource: { resourceType: string; costMicro: number; estimatedMicro: number; events: number }[];
}

export interface TrialConversion {
  started: number;
  converted: number;
  lost: number;
  pending: number;
  /** Accounts that were already paying before their first trial event: not a new-logo trial, excluded. */
  excludedPriorPaying: number;
  rateBp: Kpi;
}

export interface CompanyKpis {
  month: string;
  /** The month has not ended yet: flows are month-to-date and cost-based KPIs are provisional. */
  inProgress: boolean;
  /** Oldest subscription event in the ledger (ISO) or null when the ledger is empty. */
  ledgerOldestAt: string | null;
  mrrCents: Kpi;
  newMrrCents: Kpi;
  churnedMrrCents: Kpi;
  /** Logo churn in basis points: accounts paying at month start and not paying at month end / accounts paying at start. */
  logoChurnBp: Kpi;
  activeAccounts: Kpi;
  trial: TrialConversion;
  /** AI (llm_tokens) cost in micro-USD per active paying account. */
  aiCostPerAccountMicro: Kpi;
  /** (MRR - variable cost) / MRR in basis points. Can be negative. */
  grossMarginBp: Kpi;
  variableCostMicro: Kpi;
  /** Share of this month's variable cost that is an estimate rather than provider-reported/invoiced. */
  estimatedCostShareBp: Kpi;
  rejectedLedgerRows: number;
}

const NO_LEDGER = 'No subscription events have been recorded yet.';
const NO_COST = 'No cost has been recorded in the cost ledger for this month.';
const LOST_STATUSES: ReadonlySet<string> = new Set(['canceled', 'incomplete_expired', 'unpaid']);

const ok = (value: number): Kpi => ({ value, reason: null });
const none = (reason: string): Kpi => ({ value: null, reason });
const bpKpi = (a: number, b: number, reason: string): Kpi => {
  const v = bp(a, b);
  return v === null ? none(reason) : ok(v);
};

export function toMrrPoints(events: readonly LedgerEvent[]): MrrPoint[] {
  return events.map((e) => ({ accountId: e[0], at: e[1], mrrCents: e[2] }));
}

/** First trial of each account that started inside [start, end) and how it resolved. Pure. */
export function computeTrialConversion(events: readonly LedgerEvent[], startIso: string, endIso: string): TrialConversion {
  const t0 = Date.parse(startIso);
  const t1 = Date.parse(endIso);
  if (!Number.isFinite(t0) || !Number.isFinite(t1) || t1 <= t0) throw new Error('Invalid period: end must be after start.');

  const byAccount = new Map<string, { t: number; mrr: number; status: string | null; kind: string }[]>();
  for (const e of events) {
    const t = Date.parse(e[1]);
    if (!e[0] || !Number.isFinite(t) || !Number.isFinite(e[2]) || e[2] < 0) continue; // invalid rows are skipped, never guessed
    const arr = byAccount.get(e[0]) ?? [];
    arr.push({ t, mrr: e[2], status: e[3], kind: e[4] });
    byAccount.set(e[0], arr);
  }

  let started = 0, converted = 0, lost = 0, pending = 0, excludedPriorPaying = 0;
  for (const arr of byAccount.values()) {
    arr.sort((a, b) => a.t - b.t); // stable: equal timestamps keep ledger order
    const first = arr.findIndex((x) => x.status === 'trialing');
    if (first === -1) continue;
    const trialAt = arr[first].t;
    if (trialAt < t0 || trialAt >= t1) continue;
    if (arr.slice(0, first).some((x) => x.mrr > 0)) { excludedPriorPaying++; continue; }
    started++;
    const after = arr.slice(first + 1);
    if (after.some((x) => x.mrr > 0)) { converted++; continue; }
    const last = after.length > 0 ? after[after.length - 1] : arr[first];
    if (last.kind === 'subscription_deleted' || (last.status !== null && LOST_STATUSES.has(last.status))) lost++;
    else pending++;
  }

  const resolved = converted + lost;
  const rateBp: Kpi = resolved === 0
    ? none(started === 0 ? 'No trials started in this month.' : `${pending} trial(s) started this month have not resolved yet.`)
    : ok(bp(converted, resolved) as number);
  return { started, converted, lost, pending, excludedPriorPaying, rateBp };
}

interface MonthFlows { retention: RetentionResult; active: number }

function flowsFor(ledger: Ledger, month: string): MonthFlows {
  const { start, end } = monthBounds(month);
  return { retention: computeRetention(ledger, start, end), active: activeAccountIds(ledger, end).length };
}

/** Subscription-only KPIs for one month given a prebuilt ledger. Shared by the headline and the trend table. */
function subscriptionKpis(ledger: Ledger, month: string, oldestMs: number | null) {
  const { start, end } = monthBounds(month);
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  const f = flowsFor(ledger, month);
  const r = f.retention;

  if (oldestMs === null) {
    return { mrr: none(NO_LEDGER), newMrr: none(NO_LEDGER), churned: none(NO_LEDGER), logo: none(NO_LEDGER), active: none(NO_LEDGER), flows: f };
  }
  if (endMs <= oldestMs) {
    const why = 'This month ended before the first recorded subscription event.';
    return { mrr: none(why), newMrr: none(why), churned: none(why), logo: none(why), active: none(why), flows: f };
  }
  const mrr = ok(r.closingMrrCents);
  const active = ok(f.active);
  if (oldestMs > startMs) {
    // The ledger starts mid-month: everybody already subscribed would be miscounted as "new".
    const why = 'The subscription ledger starts after this month began, so month-start state is unknown.';
    return { mrr, newMrr: none(why), churned: none(why), logo: none(why), active, flows: f };
  }
  return {
    mrr,
    newMrr: ok(r.newMrrCents),
    churned: ok(r.churnedCents),
    logo: bpKpi(r.churnedAccounts, r.cohortAccounts, 'No paying accounts at the start of this month.'),
    active,
    flows: f,
  };
}

export interface ComputeInput {
  month: string;
  events: readonly LedgerEvent[];
  costs: CostSummary | null;
  now?: Date;
}

export function computeCompanyKpis(input: ComputeInput): CompanyKpis {
  const now = input.now ?? new Date();
  const { start, end } = monthBounds(input.month); // throws on a malformed month
  const { ledger, stats } = buildLedger(toMrrPoints(input.events));
  const oldestMs = input.events.length === 0 ? null
    : input.events.reduce((m, e) => { const t = Date.parse(e[1]); return Number.isFinite(t) && t < m ? t : m; }, Number.POSITIVE_INFINITY);
  const oldest = oldestMs === null || !Number.isFinite(oldestMs) ? null : oldestMs;

  const sub = subscriptionKpis(ledger, input.month, oldest);
  const trial = computeTrialConversion(input.events, start, end);
  const inProgress = now.getTime() < Date.parse(end);

  const c = input.costs;
  const hasCost = c !== null && c.events > 0;
  const activeN = sub.active.value;
  const aiPerAccount: Kpi = !hasCost ? none(NO_COST)
    : activeN === null ? none('Active paying accounts are unknown for this month.')
    : activeN === 0 ? none('There were no active paying accounts at the end of this month.')
    : ok(Math.round(c.aiMicro / activeN));

  const mrrCents = sub.mrr.value;
  let grossMargin: Kpi;
  if (!hasCost) grossMargin = none(NO_COST);
  else if (mrrCents === null) grossMargin = none(sub.mrr.reason ?? NO_LEDGER);
  else if (mrrCents <= 0) grossMargin = none('MRR is zero at the end of this month, so a margin percentage is undefined.');
  else grossMargin = ok(bp(mrrCents * 10_000 - c.totalMicro, mrrCents * 10_000) as number); // cents -> micro-USD

  return {
    month: input.month,
    inProgress,
    ledgerOldestAt: oldest === null ? null : new Date(oldest).toISOString(),
    mrrCents: sub.mrr,
    newMrrCents: sub.newMrr,
    churnedMrrCents: sub.churned,
    logoChurnBp: sub.logo,
    activeAccounts: sub.active,
    trial,
    aiCostPerAccountMicro: aiPerAccount,
    grossMarginBp: grossMargin,
    variableCostMicro: hasCost ? ok(c.totalMicro) : none(NO_COST),
    estimatedCostShareBp: hasCost ? bpKpi(c.estimatedMicro, c.totalMicro, 'Recorded cost is zero, so no estimate share exists.') : none(NO_COST),
    rejectedLedgerRows: stats.rejected,
  };
}

export interface TrendRow { month: string; mrrCents: Kpi; newMrrCents: Kpi; churnedMrrCents: Kpi; logoChurnBp: Kpi; activeAccounts: Kpi }

/** Subscription KPIs for the `count` months ending at `month` (oldest first). Costs are per-month RPCs, so not in the trend. */
export function computeTrend(events: readonly LedgerEvent[], month: string, count = 6): TrendRow[] {
  const { ledger } = buildLedger(toMrrPoints(events));
  const oldest = events.length === 0 ? null : events.reduce((m, e) => { const t = Date.parse(e[1]); return Number.isFinite(t) && t < m ? t : m; }, Number.POSITIVE_INFINITY);
  const oldestMs = oldest === null || !Number.isFinite(oldest) ? null : oldest;
  const rows: TrendRow[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const m = addMonths(month, -i);
    const s = subscriptionKpis(ledger, m, oldestMs);
    rows.push({ month: m, mrrCents: s.mrr, newMrrCents: s.newMrr, churnedMrrCents: s.churned, logoChurnBp: s.logo, activeAccounts: s.active });
  }
  return rows;
}

// ------------------------------------------------------------------ response parsers (defensive, no casts of unknown shapes)

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

export interface ParsedEvents { events: LedgerEvent[]; truncated: boolean; total: number; cap: number | null; oldestAt: string | null; newestAt: string | null; dropped: number }

export function parseKpiEvents(raw: unknown): ParsedEvents | null {
  if (!isRec(raw) || !Array.isArray(raw.events)) return null;
  const events: LedgerEvent[] = [];
  let dropped = 0;
  for (const row of raw.events) {
    if (Array.isArray(row) && typeof row[0] === 'string' && row[0] && typeof row[1] === 'string' && Number.isFinite(Date.parse(row[1]))
      && num(row[2]) !== null && (row[3] === null || typeof row[3] === 'string') && typeof row[4] === 'string') {
      events.push([row[0], row[1], num(row[2]) as number, row[3] as string | null, row[4]]);
    } else dropped++;
  }
  return {
    events, dropped, truncated: raw.truncated === true, total: num(raw.total) ?? events.length, cap: num(raw.cap),
    oldestAt: typeof raw.oldest_at === 'string' ? raw.oldest_at : null, newestAt: typeof raw.newest_at === 'string' ? raw.newest_at : null,
  };
}

export function parseKpiCosts(raw: unknown): CostSummary | null {
  if (!isRec(raw) || typeof raw.month !== 'string') return null;
  const n = (k: string) => num(raw[k]);
  const [events, total, est, ai, aiEst, aiAcc, unattr] = [n('events'), n('total_micro'), n('estimated_micro'), n('ai_micro'), n('ai_estimated_micro'), n('ai_accounts'), n('unattributed_micro')];
  if ([events, total, est, ai, aiEst, aiAcc, unattr].some((v) => v === null)) return null;
  const byResource = (Array.isArray(raw.by_resource) ? raw.by_resource : []).flatMap((x) => {
    if (!isRec(x) || typeof x.resource_type !== 'string') return [];
    const cm = num(x.cost_micro), em = num(x.estimated_micro), ev = num(x.events);
    return cm === null || em === null || ev === null ? [] : [{ resourceType: x.resource_type, costMicro: cm, estimatedMicro: em, events: ev }];
  });
  return {
    month: raw.month, events: events as number, totalMicro: total as number, estimatedMicro: est as number, aiMicro: ai as number,
    aiEstimatedMicro: aiEst as number, aiAccounts: aiAcc as number, unattributedMicro: unattr as number, byResource,
  };
}

// ------------------------------------------------------------------ formatting (null is an em dash, never 0)

export const fmtMicroUsd = (micro: number | null, digits = 2): string =>
  micro === null ? '—' : (micro / 1_000_000).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits });
