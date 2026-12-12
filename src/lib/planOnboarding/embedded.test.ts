import { describe, expect, it } from 'vitest';
import { PRICING_PLANS } from '@/lib/pricing';
import { TRIAL_DAYS } from './trial';
import { buildCheckoutPath, buildOrderSummary, embeddedCheckoutEnabled, formatUsd, parseCheckoutParams, parseEmbeddedBody } from './embedded';

const plan = (id: string) => PRICING_PLANS.find((p) => p.id === id)!;
const CS = 'cs_test_a1B2c3_secret_Z9y8X7';
const PK = 'pk_test_51AbCdEf';

describe('rollout flag', () => {
  it('is on only for the exact string "true"', () => {
    expect(embeddedCheckoutEnabled('true')).toBe(true);
    for (const v of [undefined, '', 'false', '1', 'TRUE', true, null]) expect(embeddedCheckoutEnabled(v)).toBe(false);
  });
});

describe('checkout params', () => {
  it('round-trips plan and billing', () => {
    expect(parseCheckoutParams(buildCheckoutPath('starter', 'annual').split('?')[1])).toEqual({ plan: 'starter', billing: 'annual' });
  });
  it('defaults to monthly and rejects free, enterprise and junk', () => {
    expect(parseCheckoutParams('plan=professional')).toEqual({ plan: 'professional', billing: 'monthly' });
    for (const q of ['plan=free', 'plan=enterprise', 'plan=../x', '', 'billing=annual']) expect(parseCheckoutParams(q)).toBeNull();
  });
});

describe('order summary is derived from PRICING_PLANS only', () => {
  it('starter yearly: renewal, per-month note and savings come from the plan data', () => {
    const p = plan('starter');
    const s = buildOrderSummary(p, 'annual', false)!;
    expect(s.renewalAmount).toBe(formatUsd(p.annual!));
    expect(s.perMonthNote).toBe(`${formatUsd(Math.round((p.annual! * 100) / 12) / 100)} / month, billed once a year`);
    expect(s.yearlySavings).toBe(`You save ${formatUsd(p.monthly! * 12 - p.annual!)} a year compared with paying monthly`);
    expect(s.dueToday).toBe(s.renewalAmount);
    expect(s.afterTrialLine).toBeNull();
  });
  it('monthly has no per-month note and no savings line', () => {
    const s = buildOrderSummary(plan('starter'), 'monthly', false)!;
    expect(s.perMonthNote).toBeNull();
    expect(s.yearlySavings).toBeNull();
    expect(s.renewalUnit).toBe('month');
  });
  it('trial: $0 today and a plain "then" line using the shared trial length', () => {
    const s = buildOrderSummary(plan('professional'), 'monthly', true)!;
    expect(s.dueToday).toBe('$0');
    expect(s.trialDays).toBe(TRIAL_DAYS);
    expect(s.afterTrialLine).toContain(`${TRIAL_DAYS}-day free trial`);
  });
  it('no price (free / enterprise) gives no summary instead of a made-up number', () => {
    expect(buildOrderSummary(plan('enterprise'), 'monthly', false)).toBeNull();
    expect(buildOrderSummary(plan('free'), 'monthly', false)).toBeNull();
  });
  it('formats cents only when needed', () => {
    expect(formatUsd(99)).toBe('$99');
    expect(formatUsd(82.5)).toBe('$82.50');
  });
});

describe('embedded response parsing', () => {
  it('accepts a well-formed secret and key', () => {
    expect(parseEmbeddedBody({ clientSecret: CS, publishableKey: PK })).toEqual({ kind: 'embedded', clientSecret: CS, publishableKey: PK });
  });
  it('rejects malformed or secret-key values', () => {
    for (const b of [{ clientSecret: 'x', publishableKey: PK }, { clientSecret: CS, publishableKey: 'sk_test_abc' }, { clientSecret: CS }, { url: 'https://evil.com' }, null, 5, []])
      expect(parseEmbeddedBody(b).kind).toBe('error');
  });
  it('maps server codes and falls back to unavailable', () => {
    expect(parseEmbeddedBody({ code: 'promo_invalid' })).toEqual({ kind: 'error', code: 'promo_invalid' });
    expect(parseEmbeddedBody({ code: 'weird' })).toEqual({ kind: 'error', code: 'unavailable' });
  });
  it('already subscribed / processing', () => {
    expect(parseEmbeddedBody({ alreadySubscribed: true }).kind).toBe('already_subscribed');
    expect(parseEmbeddedBody({ processing: true }).kind).toBe('already_subscribed');
  });
});
