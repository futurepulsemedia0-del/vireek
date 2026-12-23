import { describe, it, expect } from 'vitest';
import { COMPARE_GROUPS } from './pricingCompare';
import { FAQ_GROUPS } from './pricingFaq';
import { PRICING_PLANS } from './pricing';
import { PLAN_LIMITS } from './planLimits';

const row = (label: string) => COMPARE_GROUPS.flatMap((g) => g.rows).find((r) => r.label === label)!.values;

describe('pricing comparison', () => {
  it('gates features by the server entitlement table', () => {
    expect(row('Warm transfer to on-call staff')).toEqual({ free: false, starter: false, professional: true, business: true, enterprise: true });
    expect(row('QuickBooks and Xero sync').professional).toBe(false);
    expect(row('Single sign-on (SSO)').business).toBe(false);
  });
  it('advertises the same seats and locations the server enforces', () => {
    for (const p of PRICING_PLANS.filter((x) => x.id !== 'enterprise')) {
      expect(Number(p.seats.match(/\d+/)![0])).toBe(PLAN_LIMITS[p.id].seats);
      expect(Number(p.locations.match(/\d+/)![0])).toBe(PLAN_LIMITS[p.id].locations);
    }
  });
  it('has unique labels and no unverifiable trial or rounding claims', () => {
    const labels = COMPARE_GROUPS.flatMap((g) => g.rows.map((r) => r.label));
    expect(new Set(labels).size).toBe(labels.length);
    expect(JSON.stringify(FAQ_GROUPS)).not.toMatch(/no credit card|nearest minute/i);
  });
});
