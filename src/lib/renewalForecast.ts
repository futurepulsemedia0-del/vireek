// Pure renewal-forecast logic for /staff/renewals (staff only). No React, no network, no clock reads
// except the injectable `now`. Facts come from the staff_renewal_forecast() RPC
// (supabase/migrations/20290314000002_staff_renewal_forecast.sql); every date bucket and risk rule is here.
//
// Dates are UTC calendar days, like the rest of staff tooling, so a bucket never depends on the viewer's time zone.
// Usage windows (calls in the last 30 days vs the 30 days before) and their thresholds mirror computeHealth()
// in supabase/functions/_shared/staff/accountExplorer.ts, so a renewal flag never disagrees with the health score.

import { daysBetween, utcDate } from './pilotEndReminder';

export const RENEWAL_HORIZONS = [30, 60, 90, 120] as const;
export type RenewalHorizon = (typeof RENEWAL_HORIZONS)[number];

/** past = the stored date has already passed (stale or overdue); unknown = no date in the stored event. */
export type RenewalBucket = '30' | '60' | '90' | '120' | 'later' | 'past' | 'unknown';
export const BUCKET_ORDER: readonly RenewalBucket[] = ['past', '30', '60', '90', '120', 'later', 'unknown'];

/** Below this many calls in the earlier 30 days a ratio is too noisy to judge. TODO(owner): proposed, not validated. */
export const MIN_PRIOR_CALLS_FOR_TREND = 5;

export type UsageTrend = 'inactive' | 'stopped' | 'sharp_decline' | 'declining' | 'stable' | 'growing' | 'low_volume';
export type RiskLevel = 'high' | 'medium' | 'low' | 'unknown';

export interface RenewalRow {
  accountId: string;
  email: string | null;
  companyName: string | null;
  plan: string | null;
  subscriptionStatus: string | null; // profiles.subscription_status
  dunningStage: number;
  stripeSubscriptionId: string;
  subStatus: string; // Stripe status of the latest event: active | past_due
  billingInterval: 'month' | 'year' | null;
  currency: string | null;
  mrrCents: number;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null; // ISO timestamp
  calls30d: number;
  callsPrev30d: number;
}

export interface RiskAssessment { level: RiskLevel; usage: UsageTrend; reasons: string[] }
export interface ForecastRow extends RenewalRow { daysUntil: number | null; bucket: RenewalBucket; risk: RiskAssessment }
export interface MoneyByCurrency { [currency: string]: number }
export interface BucketSummary {
  bucket: RenewalBucket;
  rows: ForecastRow[];
  count: number;
  mrrByCurrency: MoneyByCurrency;
  highRiskMrrByCurrency: MoneyByCurrency;
  highRiskCount: number;
}

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** Normalises one RPC row. Returns null for a row that cannot be used (no account or subscription id). */
export function toRenewalRow(r: Record<string, unknown>): RenewalRow | null {
  const accountId = str(r.account_id);
  const sub = str(r.stripe_subscription_id);
  if (!accountId || !sub) return null;
  const interval = r.billing_interval === 'month' || r.billing_interval === 'year' ? r.billing_interval : null;
  return {
    accountId,
    email: str(r.email),
    companyName: str(r.company_name),
    plan: str(r.plan),
    subscriptionStatus: str(r.subscription_status),
    dunningStage: Math.max(0, Math.trunc(num(r.dunning_stage))),
    stripeSubscriptionId: sub,
    subStatus: str(r.sub_status) ?? 'active',
    billingInterval: interval,
    currency: str(r.currency)?.toLowerCase() ?? null,
    mrrCents: Math.max(0, Math.trunc(num(r.mrr_cents))),
    cancelAtPeriodEnd: r.cancel_at_period_end === true,
    currentPeriodEnd: str(r.current_period_end),
    calls30d: Math.max(0, Math.trunc(num(r.calls_30d))),
    callsPrev30d: Math.max(0, Math.trunc(num(r.calls_prev_30d))),
  };
}

/** Whole UTC calendar days from `now` to the renewal instant; null when there is no readable date. */
export function daysUntilRenewal(periodEndIso: string | null, now: Date): number | null {
  if (!periodEndIso) return null;
  const t = Date.parse(periodEndIso);
  if (Number.isNaN(t)) return null;
  return daysBetween(utcDate(now), new Date(t).toISOString().slice(0, 10));
}

/** Boundaries are inclusive on the upper side: 0-30 -> 30, 31-60 -> 60, 61-90 -> 90, 91-120 -> 120, 121+ -> later. */
export function bucketForDays(days: number | null): RenewalBucket {
  if (days === null) return 'unknown';
  if (days < 0) return 'past';
  for (const h of RENEWAL_HORIZONS) if (days <= h) return String(h) as RenewalBucket;
  return 'later';
}

export function classifyUsage(calls30d: number, callsPrev30d: number): UsageTrend {
  if (calls30d === 0 && callsPrev30d === 0) return 'inactive';
  if (calls30d === 0) return 'stopped';
  if (callsPrev30d === 0) return 'growing';
  if (callsPrev30d < MIN_PRIOR_CALLS_FOR_TREND) return 'low_volume';
  const ratio = calls30d / callsPrev30d;
  if (ratio >= 1.1) return 'growing';
  if (ratio >= 0.75) return 'stable';
  if (ratio >= 0.5) return 'declining';
  return 'sharp_decline';
}

const pctChange = (a: number, b: number): string => `${Math.round((a / b - 1) * 100)}%`;

export function assessRisk(row: Pick<RenewalRow, 'calls30d' | 'callsPrev30d' | 'cancelAtPeriodEnd' | 'subStatus' | 'subscriptionStatus' | 'dunningStage'>): RiskAssessment {
  const usage = classifyUsage(row.calls30d, row.callsPrev30d);
  const high: string[] = [];
  const medium: string[] = [];

  if (row.cancelAtPeriodEnd) high.push('Cancellation already scheduled for the period end');
  if (row.subStatus === 'past_due' || row.dunningStage > 0 || (row.subscriptionStatus !== null && row.subscriptionStatus !== 'active')) {
    high.push('Payment problem (past due, in dunning or suspended)');
  }
  switch (usage) {
    case 'inactive': high.push('No calls in the last 60 days'); break;
    case 'stopped': high.push(`Calls stopped: 0 in the last 30 days vs ${row.callsPrev30d} before`); break;
    case 'sharp_decline': high.push(`Calls fell ${pctChange(row.calls30d, row.callsPrev30d)}: ${row.calls30d} vs ${row.callsPrev30d} the 30 days before`); break;
    case 'declining': medium.push(`Calls down ${pctChange(row.calls30d, row.callsPrev30d)}: ${row.calls30d} vs ${row.callsPrev30d} the 30 days before`); break;
    default: break;
  }

  if (high.length) return { level: 'high', usage, reasons: [...high, ...medium] };
  if (medium.length) return { level: 'medium', usage, reasons: medium };
  if (usage === 'low_volume') return { level: 'unknown', usage, reasons: [`Too few calls before (${row.callsPrev30d}) to judge a trend`] };
  return { level: 'low', usage, reasons: [] };
}

export function toForecastRow(row: RenewalRow, now: Date): ForecastRow {
  const daysUntil = daysUntilRenewal(row.currentPeriodEnd, now);
  return { ...row, daysUntil, bucket: bucketForDays(daysUntil), risk: assessRisk(row) };
}

const RISK_RANK: Record<RiskLevel, number> = { high: 0, medium: 1, unknown: 2, low: 3 };
const label = (r: Pick<RenewalRow, 'companyName' | 'email'>) => r.companyName ?? r.email ?? '';

function add(m: MoneyByCurrency, currency: string | null, cents: number) {
  const k = currency ?? 'unknown';
  m[k] = (m[k] ?? 0) + cents;
}

export interface ForecastOptions {
  /** 'year' (default) hides monthly plans, which renew every month by themselves; 'all' keeps them. */
  intervals?: 'year' | 'all';
}

/** Buckets rows by renewal date. MRR is summed per currency and never across currencies. Does not mutate input. */
export function buildForecast(rows: readonly RenewalRow[], now: Date = new Date(), opts: ForecastOptions = {}): BucketSummary[] {
  const only = opts.intervals ?? 'year';
  const kept = rows.filter((r) => only === 'all' || r.billingInterval === 'year');
  const forecast = kept.map((r) => toForecastRow(r, now));

  return BUCKET_ORDER.map((bucket) => {
    const inBucket = forecast
      .filter((r) => r.bucket === bucket)
      .sort((a, b) =>
        (a.daysUntil ?? 0) - (b.daysUntil ?? 0) ||
        RISK_RANK[a.risk.level] - RISK_RANK[b.risk.level] ||
        label(a).localeCompare(label(b)) ||
        a.stripeSubscriptionId.localeCompare(b.stripeSubscriptionId));
    const mrrByCurrency: MoneyByCurrency = {};
    const highRiskMrrByCurrency: MoneyByCurrency = {};
    let highRiskCount = 0;
    for (const r of inBucket) {
      add(mrrByCurrency, r.currency, r.mrrCents);
      if (r.risk.level === 'high') { add(highRiskMrrByCurrency, r.currency, r.mrrCents); highRiskCount += 1; }
    }
    return { bucket, rows: inBucket, count: inBucket.length, mrrByCurrency, highRiskMrrByCurrency, highRiskCount };
  });
}

export const BUCKET_LABEL: Record<RenewalBucket, string> = {
  past: 'Date passed (verify in Stripe)',
  '30': 'Renews in 0-30 days',
  '60': 'Renews in 31-60 days',
  '90': 'Renews in 61-90 days',
  '120': 'Renews in 91-120 days',
  later: 'Renews in more than 120 days',
  unknown: 'Renewal date unknown',
};

export const USAGE_LABEL: Record<UsageTrend, string> = {
  inactive: 'No calls in 60 days', stopped: 'Calls stopped', sharp_decline: 'Sharp decline', declining: 'Declining',
  stable: 'Stable', growing: 'Growing', low_volume: 'Too few calls to judge',
};
