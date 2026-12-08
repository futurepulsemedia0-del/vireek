/**
 * Per-account live unit economics for /staff/unit-economics. PURE (no I/O).
 *
 * Month gross margin of one account = (revenue - variable cost) / revenue.
 *   revenue : Stripe-ledger MRR in effect at month end (list price), or the plan list price when the account has a
 *             Stripe subscription but no ledger events (basis list_price_estimate). NULL = unknown, never 0.
 *   cost    : cost_ledger rows of the month for the account, in integer micro-USD, split by resource.
 *             Rows carry basis estimated | provider_reported | invoiced; the estimated part is tracked per resource.
 *
 * Flagging (all comparisons are exact integer arithmetic, no float rounding at the boundary):
 *   negative         margin < 0                                   (cost exceeds revenue)
 *   below_threshold  0 <= margin < threshold                      (only when a threshold is configured)
 *   no_revenue       revenue = 0 and cost > 0                     (margin undefined; cost with nothing billed)
 *   revenue_unknown  revenue NULL and cost > 0                    (quoted / override account; not flagged, shown)
 *   no_cost          revenue > 0 and cost = 0                     (margin 100% but nothing was metered; not flagged)
 *   no_activity      nothing to compute
 *   ok               everything else
 * A margin exactly equal to the threshold is NOT below it.
 */
import { bp } from '../../supabase/functions/_shared/analytics/founderKpis';

export const COST_BUCKETS = ['voice', 'stt', 'tts', 'llm', 'sms', 'telephony', 'other'] as const;
export type CostBucket = (typeof COST_BUCKETS)[number];

export const BUCKET_LABEL: Record<CostBucket, string> = {
  voice: 'Voice minutes', stt: 'Speech-to-text', tts: 'Text-to-speech', llm: 'LLM tokens', sms: 'SMS', telephony: 'Telephony', other: 'Other (maps, storage, APIs)',
};

export type RevenueBasis = 'stripe_mrr' | 'list_price_estimate' | 'unbilled' | 'unpriced';
export const REVENUE_BASIS_LABEL: Record<RevenueBasis, string> = {
  stripe_mrr: 'Stripe MRR (list price)', list_price_estimate: 'Estimate: plan list price', unbilled: 'Unbilled', unpriced: 'Unpriced (quoted / override)',
};

export type MarginStatus = 'negative' | 'below_threshold' | 'no_revenue' | 'revenue_unknown' | 'no_cost' | 'no_activity' | 'ok';
export const FLAGGED: ReadonlySet<MarginStatus> = new Set<MarginStatus>(['negative', 'below_threshold', 'no_revenue']);

export interface BucketCost { micro: number; estimatedMicro: number }
export interface RawAccount {
  accountId: string;
  email: string | null;
  companyName: string | null;
  planTier: string;
  /** Integer cents; null = unknown. */
  revenueCents: number | null;
  revenueBasis: RevenueBasis;
  buckets: Record<CostBucket, BucketCost>;
  totalMicro: number;
  ledgerEvents: number;
}

export interface AccountMargin extends RawAccount {
  /** revenue - cost in micro-USD; null when revenue is unknown. */
  marginMicro: number | null;
  /** Gross margin in basis points (can be negative); null when it is undefined. */
  marginBp: number | null;
  status: MarginStatus;
  flagged: boolean;
  estimatedMicro: number;
  /** Share of this account's cost that is an estimate, basis points; null when cost is 0. */
  estimatedShareBp: number | null;
}

/** "60" or 60.5 percent -> basis points; null/undefined/NaN -> null (no threshold). */
export function thresholdToBp(pct: number | null | undefined): number | null {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return null;
  if (pct < 0 || pct > 100) return null;
  return Math.round(pct * 100);
}

export function classifyAccount(a: RawAccount, minMarginBp: number | null): AccountMargin {
  const cost = a.totalMicro;
  const estimatedMicro = COST_BUCKETS.reduce((s, b) => s + a.buckets[b].estimatedMicro, 0);
  const estimatedShareBp = cost > 0 ? bp(estimatedMicro, cost) : null;
  const base = { ...a, estimatedMicro, estimatedShareBp };
  const done = (status: MarginStatus, marginMicro: number | null, marginBp: number | null): AccountMargin =>
    ({ ...base, marginMicro, marginBp, status, flagged: FLAGGED.has(status) });

  if (a.revenueCents === null) return cost > 0 ? done('revenue_unknown', null, null) : done('no_activity', null, null);
  if (a.revenueCents === 0) return cost > 0 ? done('no_revenue', -cost, null) : done('no_activity', 0, null);

  const revenueMicro = a.revenueCents * 10_000; // cents -> micro-USD
  const marginMicro = revenueMicro - cost;
  const marginBp = bp(marginMicro, revenueMicro);
  if (marginMicro < 0) return done('negative', marginMicro, marginBp);
  if (cost === 0) return done('no_cost', marginMicro, marginBp);
  // marginMicro / revenueMicro < minBp / 10000  <=>  marginMicro * 10000 < minBp * revenueMicro (exact in BigInt)
  if (minMarginBp !== null && BigInt(marginMicro) * 10_000n < BigInt(minMarginBp) * BigInt(revenueMicro)) return done('below_threshold', marginMicro, marginBp);
  return done('ok', marginMicro, marginBp);
}

const SEVERITY: Record<MarginStatus, number> = { negative: 0, no_revenue: 1, below_threshold: 2, revenue_unknown: 3, ok: 4, no_cost: 5, no_activity: 6 };

/** Worst first: negative (lowest margin first), no_revenue (largest cost first), below_threshold (lowest margin first), then the rest. */
export function sortBySeverity(rows: readonly AccountMargin[]): AccountMargin[] {
  return [...rows].sort((x, y) => {
    if (SEVERITY[x.status] !== SEVERITY[y.status]) return SEVERITY[x.status] - SEVERITY[y.status];
    if (x.status === 'no_revenue' || x.status === 'revenue_unknown') return y.totalMicro - x.totalMicro || x.accountId.localeCompare(y.accountId);
    return (x.marginBp ?? Infinity) - (y.marginBp ?? Infinity) || y.totalMicro - x.totalMicro || x.accountId.localeCompare(y.accountId);
  });
}

export interface Portfolio {
  accounts: number;
  flagged: number;
  byStatus: Record<MarginStatus, number>;
  /** Accounts whose revenue is known (including known-zero). The margin below is computed over exactly these. */
  knownRevenueAccounts: number;
  revenueCents: number;
  costMicroKnownRevenue: number;
  /** Cost of accounts with unknown revenue, excluded from the margin. */
  costMicroUnknownRevenue: number;
  marginBp: number | null;
  marginReason: string | null;
  estimatedShareBp: number | null;
}

export function summarize(rows: readonly AccountMargin[]): Portfolio {
  const byStatus: Record<MarginStatus, number> = { negative: 0, below_threshold: 0, no_revenue: 0, revenue_unknown: 0, no_cost: 0, no_activity: 0, ok: 0 };
  let known = 0, revenueCents = 0, costKnown = 0, costUnknown = 0, est = 0, cost = 0;
  for (const r of rows) {
    byStatus[r.status]++;
    cost += r.totalMicro;
    est += r.estimatedMicro;
    if (r.revenueCents === null) { costUnknown += r.totalMicro; continue; }
    known++;
    revenueCents += r.revenueCents;
    costKnown += r.totalMicro;
  }
  const revenueMicro = revenueCents * 10_000;
  let marginBp: number | null = null;
  let marginReason: string | null = null;
  if (known === 0) marginReason = 'No account has a known revenue figure this month.';
  else if (revenueMicro <= 0) marginReason = 'Known revenue is zero, so a margin percentage is undefined.';
  else marginBp = bp(revenueMicro - costKnown, revenueMicro);
  return {
    accounts: rows.length, flagged: rows.filter((r) => r.flagged).length, byStatus, knownRevenueAccounts: known, revenueCents,
    costMicroKnownRevenue: costKnown, costMicroUnknownRevenue: costUnknown, marginBp, marginReason,
    estimatedShareBp: cost > 0 ? bp(est, cost) : null,
  };
}

export type BucketBasis = 'none' | 'measured' | 'mixed' | 'estimated';
/** Is the cost of a resource entirely measured, entirely estimated, or both? Cost of 0 -> 'none'. */
export function bucketBasis(b: BucketCost): BucketBasis {
  if (b.micro <= 0) return 'none';
  if (b.estimatedMicro <= 0) return 'measured';
  return b.estimatedMicro >= b.micro ? 'estimated' : 'mixed';
}

// ------------------------------------------------------------------ parsing (defensive)

export interface SourceRow { resourceType: string; provider: string; basis: string; costMicro: number; events: number }
export interface AccountEconomicsReport {
  month: string;
  partialMonth: boolean;
  minGrossMarginPct: number | null;
  accounts: RawAccount[];
  accountsWithActivity: number;
  truncated: boolean;
  ledgerEvents: number;
  unmappedMicro: number;
  sources: SourceRow[];
  droppedAccounts: number;
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const BASES: ReadonlySet<string> = new Set(['stripe_mrr', 'list_price_estimate', 'unbilled', 'unpriced']);

function parseAccount(x: unknown): RawAccount | null {
  if (!isRec(x) || typeof x.account_id !== 'string' || !BASES.has(String(x.revenue_basis)) || typeof x.plan_tier !== 'string') return null;
  const rev = x.revenue_cents === null || x.revenue_cents === undefined ? null : num(x.revenue_cents);
  if (x.revenue_cents !== null && x.revenue_cents !== undefined && rev === null) return null;
  if (rev !== null && (rev < 0 || !Number.isInteger(rev))) return null;
  const buckets = {} as Record<CostBucket, BucketCost>;
  for (const b of COST_BUCKETS) {
    const micro = num(x[`${b}_micro`]);
    const est = num(x[`${b}_est_micro`]);
    if (micro === null || est === null) return null;
    buckets[b] = { micro, estimatedMicro: est };
  }
  const total = num(x.total_micro);
  const events = num(x.ledger_events);
  if (total === null || events === null) return null;
  return {
    accountId: x.account_id, email: typeof x.email === 'string' ? x.email : null, companyName: typeof x.company_name === 'string' ? x.company_name : null,
    planTier: x.plan_tier, revenueCents: rev, revenueBasis: x.revenue_basis as RevenueBasis, buckets, totalMicro: total, ledgerEvents: events,
  };
}

export function parseAccountEconomics(raw: unknown): AccountEconomicsReport | null {
  if (!isRec(raw) || typeof raw.month !== 'string' || !Array.isArray(raw.accounts)) return null;
  const accounts: RawAccount[] = [];
  let dropped = 0;
  for (const a of raw.accounts) { const p = parseAccount(a); if (p) accounts.push(p); else dropped++; }
  const sources = (Array.isArray(raw.sources) ? raw.sources : []).flatMap((s): SourceRow[] => {
    if (!isRec(s) || typeof s.resource_type !== 'string' || typeof s.provider !== 'string' || typeof s.basis !== 'string') return [];
    const c = num(s.cost_micro), e = num(s.events);
    return c === null || e === null ? [] : [{ resourceType: s.resource_type, provider: s.provider, basis: s.basis, costMicro: c, events: e }];
  });
  return {
    month: raw.month, partialMonth: raw.partial_month === true, minGrossMarginPct: raw.min_gross_margin_pct === null || raw.min_gross_margin_pct === undefined ? null : num(raw.min_gross_margin_pct),
    accounts, droppedAccounts: dropped, accountsWithActivity: num(raw.accounts_with_activity) ?? accounts.length, truncated: raw.truncated === true,
    ledgerEvents: num(raw.ledger_events) ?? 0, unmappedMicro: num(raw.unmapped_micro) ?? 0, sources,
  };
}

/** Parses the threshold form field. '' -> null (clear). Returns an error string for anything else invalid. */
export function parseThresholdInput(text: string): { ok: true; value: number | null } | { ok: false; error: string } {
  const t = text.trim();
  if (t === '') return { ok: true, value: null };
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return { ok: false, error: 'Enter a percentage between 0 and 100 with at most two decimals.' };
  const n = Number(t);
  if (n < 0 || n > 100) return { ok: false, error: 'The threshold must be between 0 and 100.' };
  return { ok: true, value: n };
}
