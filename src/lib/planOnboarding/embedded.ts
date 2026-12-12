// src/lib/planOnboarding/embedded.ts
//
// Pure helpers for the branded embedded checkout page (/checkout). No network, no React, so Vitest covers all of it.
// Every price shown here comes from PRICING_PLANS. The amount Stripe actually charges is always the Stripe session's own
// total, shown inside the payment box; the summary on our page is a plain-language preview and says so.

import { PRICING_PLANS, type BillingCycle, type PricingPlan } from '@/lib/pricing';
import { TRIAL_DAYS } from './trial';
import { DEFAULT_BILLING, parseBillingParam, parsePlanParam, type SelectablePlanId } from './intent';

export const CHECKOUT_PATH = '/checkout';
export type PurchasablePlanId = Exclude<SelectablePlanId, 'enterprise'>;

/** Rollout switch. Off (anything but the string "true") keeps the existing hosted Stripe page exactly as before. */
export function embeddedCheckoutEnabled(flag: unknown = (import.meta as { env?: Record<string, unknown> }).env?.VITE_EMBEDDED_CHECKOUT): boolean {
  return flag === 'true';
}

export function isPurchasablePlanId(v: unknown): v is PurchasablePlanId {
  const p = parsePlanParam(v);
  return p !== null && p !== 'enterprise';
}

export function buildCheckoutPath(plan: PurchasablePlanId, billing: BillingCycle): string {
  return `${CHECKOUT_PATH}?plan=${encodeURIComponent(plan)}&billing=${encodeURIComponent(billing)}`;
}

export function parseCheckoutParams(search: string | URLSearchParams): { plan: PurchasablePlanId; billing: BillingCycle } | null {
  const sp = typeof search === 'string' ? new URLSearchParams(search) : search;
  const plan = parsePlanParam(sp.get('plan'));
  if (!plan || plan === 'enterprise') return null;
  return { plan, billing: parseBillingParam(sp.get('billing')) ?? DEFAULT_BILLING };
}

const usd2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 });
/** Whole dollars when exact ($99), cents otherwise ($82.50). */
export const formatUsd = (n: number): string => (Number.isInteger(n) ? usd0.format(n) : usd2.format(n));

export interface OrderSummary {
  planName: string;
  cycleLabel: 'Monthly' | 'Yearly';
  /** What one renewal costs. */
  renewalAmount: string;
  renewalUnit: 'month' | 'year';
  /** Yearly plans only: the per-month equivalent, e.g. "$82.50 / month, billed once a year". */
  perMonthNote: string | null;
  /** Yearly plans only, and only when it really is cheaper than 12 monthly payments. */
  yearlySavings: string | null;
  dueToday: string;
  trialDays: number | null;
  afterTrialLine: string | null;
}

export function buildOrderSummary(plan: PricingPlan, billing: BillingCycle, trial: boolean): OrderSummary | null {
  const price = billing === 'annual' ? plan.annual : plan.monthly;
  if (price === null || price <= 0) return null;
  const yearly = billing === 'annual';
  const unit = yearly ? 'year' : 'month';
  const perMonth = yearly ? Math.round((price * 100) / 12) / 100 : null;
  const saved = yearly && plan.monthly !== null ? Math.round((plan.monthly * 12 - price) * 100) / 100 : 0;
  const renewal = formatUsd(price);
  return {
    planName: plan.name,
    cycleLabel: yearly ? 'Yearly' : 'Monthly',
    renewalAmount: renewal,
    renewalUnit: unit,
    perMonthNote: perMonth !== null ? `${formatUsd(perMonth)} / month, billed once a year` : null,
    yearlySavings: saved > 0 ? `You save ${formatUsd(saved)} a year compared with paying monthly` : null,
    dueToday: trial ? formatUsd(0) : renewal,
    trialDays: trial ? TRIAL_DAYS : null,
    afterTrialLine: trial ? `Then ${renewal} per ${unit}, starting after your ${TRIAL_DAYS}-day free trial` : null,
  };
}

export type EmbeddedErrorCode = 'rate_limited' | 'promo_invalid' | 'annual_unavailable' | 'not_eligible' | 'not_configured' | 'unavailable';
export type EmbeddedResult =
  | { kind: 'embedded'; clientSecret: string; publishableKey: string }
  | { kind: 'already_subscribed' }
  | { kind: 'error'; code: EmbeddedErrorCode };

const CODES: readonly EmbeddedErrorCode[] = ['rate_limited', 'promo_invalid', 'annual_unavailable', 'not_eligible', 'not_configured', 'unavailable'];
const CLIENT_SECRET_RE = /^cs_(test|live)_[A-Za-z0-9_]+_secret_[A-Za-z0-9_]+$/;
const PUBLISHABLE_RE = /^pk_(test|live)_[A-Za-z0-9]+$/;

/** Accepts only well-formed Stripe values, so a tampered response can never reach Stripe.js. */
export function parseEmbeddedBody(body: unknown): EmbeddedResult {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  if (b.alreadySubscribed === true || b.processing === true) return { kind: 'already_subscribed' };
  if (typeof b.clientSecret === 'string' && CLIENT_SECRET_RE.test(b.clientSecret) && typeof b.publishableKey === 'string' && PUBLISHABLE_RE.test(b.publishableKey)) {
    return { kind: 'embedded', clientSecret: b.clientSecret, publishableKey: b.publishableKey };
  }
  return { kind: 'error', code: CODES.find((c) => c === b.code) ?? 'unavailable' };
}

export const EMBEDDED_ERROR_COPY: Record<EmbeddedErrorCode, string> = {
  rate_limited: 'Too many tries in a short time. Wait a minute and try again.',
  promo_invalid: 'That promo code isn’t valid. Check it and try again.',
  annual_unavailable: 'Yearly billing isn’t available for this plan yet. Choose monthly.',
  not_eligible: 'Only the account owner can choose a plan.',
  not_configured: 'Checkout isn’t ready on our side. You can use Stripe’s secure page below instead.',
  unavailable: 'We couldn’t load the payment form. Try again, or use Stripe’s secure page below.',
};
