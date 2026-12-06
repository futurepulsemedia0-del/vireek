import { describe, expect, it } from 'vitest';
import {
  BUCKET_ORDER, MIN_PRIOR_CALLS_FOR_TREND, assessRisk, bucketForDays, buildForecast, classifyUsage, daysUntilRenewal, toRenewalRow,
  type RenewalRow,
} from './renewalForecast';

const NOW = new Date('2027-06-10T12:00:00Z');
const plusDays = (n: number, time = '09:00:00') => {
  const d = new Date(Date.UTC(2027, 5, 10 + n));
  return `${d.toISOString().slice(0, 10)}T${time}Z`;
};

const row = (over: Partial<RenewalRow> = {}): RenewalRow => ({
  accountId: 'a1', email: 'a@x.com', companyName: 'Acme', plan: 'professional', subscriptionStatus: 'active', dunningStage: 0,
  stripeSubscriptionId: 'sub_1', subStatus: 'active', billingInterval: 'year', currency: 'usd', mrrCents: 10000,
  cancelAtPeriodEnd: false, currentPeriodEnd: plusDays(45), calls30d: 100, callsPrev30d: 100, ...over,
});

describe('bucketForDays: boundaries', () => {
  const cases: Array<[number | null, string]> = [
    [null, 'unknown'], [-1, 'past'], [-400, 'past'], [0, '30'], [30, '30'], [31, '60'], [60, '60'], [61, '90'], [90, '90'],
    [91, '120'], [120, '120'], [121, 'later'], [5000, 'later'],
  ];
  for (const [days, bucket] of cases) {
    it(`${days} days -> ${bucket}`, () => { expect(bucketForDays(days)).toBe(bucket); });
  }
});

describe('daysUntilRenewal', () => {
  it('counts UTC calendar days, ignoring the time of day', () => {
    expect(daysUntilRenewal('2027-06-10T00:00:00Z', NOW)).toBe(0);
    expect(daysUntilRenewal('2027-06-10T23:59:59Z', NOW)).toBe(0);
    expect(daysUntilRenewal('2027-06-11T00:00:00Z', NOW)).toBe(1);
    expect(daysUntilRenewal('2027-06-09T23:59:59Z', NOW)).toBe(-1);
  });
  it('is stable across the UTC midnight of `now`', () => {
    expect(daysUntilRenewal('2027-07-10T08:00:00Z', new Date('2027-06-10T23:59:59Z'))).toBe(30);
    expect(daysUntilRenewal('2027-07-10T08:00:00Z', new Date('2027-06-11T00:00:00Z'))).toBe(29);
  });
  it('normalises offsets to UTC', () => {
    // 2027-06-11 01:00 at +05:00 is 2027-06-10 20:00 UTC
    expect(daysUntilRenewal('2027-06-11T01:00:00+05:00', NOW)).toBe(0);
  });
  it('handles leap day and year boundaries', () => {
    expect(daysUntilRenewal('2028-03-01T00:00:00Z', new Date('2028-02-28T10:00:00Z'))).toBe(2);
    expect(daysUntilRenewal('2028-01-01T00:00:00Z', new Date('2027-12-31T10:00:00Z'))).toBe(1);
  });
  it('is null for missing or unreadable input', () => {
    expect(daysUntilRenewal(null, NOW)).toBeNull();
    expect(daysUntilRenewal('', NOW)).toBeNull();
    expect(daysUntilRenewal('garbage', NOW)).toBeNull();
  });
});

describe('classifyUsage', () => {
  it('detects inactive and stopped accounts', () => {
    expect(classifyUsage(0, 0)).toBe('inactive');
    expect(classifyUsage(0, 12)).toBe('stopped');
  });
  it('treats first calls after a silent month as growth', () => {
    expect(classifyUsage(7, 0)).toBe('growing');
  });
  it('refuses to judge a trend on a tiny prior sample', () => {
    expect(MIN_PRIOR_CALLS_FOR_TREND).toBe(5);
    expect(classifyUsage(1, 4)).toBe('low_volume');
    expect(classifyUsage(0, 4)).toBe('stopped'); // zero is zero whatever the prior
  });
  it('uses the health-score ratio cut-offs (0.5 and 0.75)', () => {
    expect(classifyUsage(49, 100)).toBe('sharp_decline');
    expect(classifyUsage(50, 100)).toBe('declining');
    expect(classifyUsage(74, 100)).toBe('declining');
    expect(classifyUsage(75, 100)).toBe('stable');
    expect(classifyUsage(100, 100)).toBe('stable');
    expect(classifyUsage(110, 100)).toBe('growing');
  });
});

describe('assessRisk', () => {
  const base = { calls30d: 100, callsPrev30d: 100, cancelAtPeriodEnd: false, subStatus: 'active', subscriptionStatus: 'active', dunningStage: 0 };
  it('is low for a healthy account with no reasons', () => {
    expect(assessRisk(base)).toEqual({ level: 'low', usage: 'stable', reasons: [] });
  });
  it('is medium for a moderate decline and explains it', () => {
    const r = assessRisk({ ...base, calls30d: 60 });
    expect(r.level).toBe('medium');
    expect(r.reasons[0]).toContain('-40%');
  });
  it('is high for a sharp decline, stopped or inactive usage', () => {
    expect(assessRisk({ ...base, calls30d: 20 }).level).toBe('high');
    expect(assessRisk({ ...base, calls30d: 0 }).level).toBe('high');
    expect(assessRisk({ ...base, calls30d: 0, callsPrev30d: 0 }).level).toBe('high');
  });
  it('is high when cancellation is scheduled even with great usage', () => {
    const r = assessRisk({ ...base, cancelAtPeriodEnd: true });
    expect(r.level).toBe('high');
    expect(r.reasons).toContain('Cancellation already scheduled for the period end');
  });
  it('is high for any payment trouble', () => {
    expect(assessRisk({ ...base, subStatus: 'past_due' }).level).toBe('high');
    expect(assessRisk({ ...base, dunningStage: 1 }).level).toBe('high');
    expect(assessRisk({ ...base, subscriptionStatus: 'suspended' }).level).toBe('high');
  });
  it('is unknown, not low, when the sample is too small', () => {
    expect(assessRisk({ ...base, calls30d: 1, callsPrev30d: 3 }).level).toBe('unknown');
  });
  it('keeps the medium reason next to a high one', () => {
    const r = assessRisk({ ...base, calls30d: 60, cancelAtPeriodEnd: true });
    expect(r.level).toBe('high');
    expect(r.reasons).toHaveLength(2);
  });
});

describe('toRenewalRow', () => {
  it('normalises types and trims bad values', () => {
    const r = toRenewalRow({
      account_id: 'a', stripe_subscription_id: 's', email: 'e@x.com', billing_interval: 'year', currency: 'USD', mrr_cents: '12900',
      cancel_at_period_end: true, current_period_end: '2027-07-01T00:00:00Z', calls_30d: '5', calls_prev_30d: -3, dunning_stage: 'x',
    });
    expect(r).toMatchObject({ currency: 'usd', mrrCents: 12900, cancelAtPeriodEnd: true, calls30d: 5, callsPrev30d: 0, dunningStage: 0, billingInterval: 'year' });
  });
  it('rejects rows without an account or subscription id', () => {
    expect(toRenewalRow({ stripe_subscription_id: 's' })).toBeNull();
    expect(toRenewalRow({ account_id: 'a' })).toBeNull();
  });
  it('turns an unknown interval into null', () => {
    expect(toRenewalRow({ account_id: 'a', stripe_subscription_id: 's', billing_interval: 'week' })?.billingInterval).toBeNull();
  });
});

describe('buildForecast', () => {
  const rows = [
    row({ stripeSubscriptionId: 's30', currentPeriodEnd: plusDays(30), companyName: 'B' }),
    row({ stripeSubscriptionId: 's31', currentPeriodEnd: plusDays(31) }),
    row({ stripeSubscriptionId: 's61', currentPeriodEnd: plusDays(61) }),
    row({ stripeSubscriptionId: 's91', currentPeriodEnd: plusDays(91) }),
    row({ stripeSubscriptionId: 's121', currentPeriodEnd: plusDays(121) }),
    row({ stripeSubscriptionId: 'spast', currentPeriodEnd: plusDays(-2) }),
    row({ stripeSubscriptionId: 'snull', currentPeriodEnd: null }),
    row({ stripeSubscriptionId: 'smonth', billingInterval: 'month', currentPeriodEnd: plusDays(5) }),
  ];
  const ids = (b: string, all = buildForecast(rows, NOW)) => all.find((x) => x.bucket === b)!.rows.map((r) => r.stripeSubscriptionId);

  it('returns every bucket in a fixed order, even when empty', () => {
    expect(buildForecast([], NOW).map((b) => b.bucket)).toEqual([...BUCKET_ORDER]);
    expect(buildForecast([], NOW).every((b) => b.count === 0)).toBe(true);
  });
  it('places renewals on the exact inclusive boundaries', () => {
    expect(ids('30')).toEqual(['s30']);
    expect(ids('60')).toEqual(['s31']);
    expect(ids('90')).toEqual(['s61']);
    expect(ids('120')).toEqual(['s91']);
    expect(ids('later')).toEqual(['s121']);
    expect(ids('past')).toEqual(['spast']);
    expect(ids('unknown')).toEqual(['snull']);
  });
  it('hides monthly plans by default and shows them with intervals=all', () => {
    expect(ids('30')).not.toContain('smonth');
    expect(ids('30', buildForecast(rows, NOW, { intervals: 'all' }))).toEqual(['smonth', 's30']);
  });
  it('moves a renewal to the next bucket when the clock crosses UTC midnight', () => {
    const r = [row({ currentPeriodEnd: '2027-07-10T08:00:00Z' })]; // 30 days from 2027-06-10
    expect(buildForecast(r, new Date('2027-06-10T23:59:59Z')).find((b) => b.bucket === '30')!.count).toBe(1);
    expect(buildForecast(r, new Date('2027-06-09T23:59:59Z')).find((b) => b.bucket === '60')!.count).toBe(1);
  });
  it('sums MRR per currency and never across currencies', () => {
    const r = [
      row({ stripeSubscriptionId: 'u1', currentPeriodEnd: plusDays(10), mrrCents: 10000, currency: 'usd' }),
      row({ stripeSubscriptionId: 'u2', currentPeriodEnd: plusDays(11), mrrCents: 5000, currency: 'usd' }),
      row({ stripeSubscriptionId: 'e1', currentPeriodEnd: plusDays(12), mrrCents: 7000, currency: 'eur' }),
      row({ stripeSubscriptionId: 'n1', currentPeriodEnd: plusDays(13), mrrCents: 100, currency: null }),
    ];
    expect(buildForecast(r, NOW).find((b) => b.bucket === '30')!.mrrByCurrency).toEqual({ usd: 15000, eur: 7000, unknown: 100 });
  });
  it('totals the MRR of high-risk rows separately', () => {
    const r = [
      row({ stripeSubscriptionId: 'ok', currentPeriodEnd: plusDays(10) }),
      row({ stripeSubscriptionId: 'bad', currentPeriodEnd: plusDays(11), cancelAtPeriodEnd: true, mrrCents: 2500 }),
    ];
    const b = buildForecast(r, NOW).find((x) => x.bucket === '30')!;
    expect(b.highRiskCount).toBe(1);
    expect(b.highRiskMrrByCurrency).toEqual({ usd: 2500 });
  });
  it('sorts by date, then riskiest first, then name', () => {
    const r = [
      row({ stripeSubscriptionId: '1', companyName: 'Zed', currentPeriodEnd: plusDays(10) }),
      row({ stripeSubscriptionId: '2', companyName: 'Acme', currentPeriodEnd: plusDays(10) }),
      row({ stripeSubscriptionId: '3', companyName: 'Mid', currentPeriodEnd: plusDays(10), cancelAtPeriodEnd: true }),
      row({ stripeSubscriptionId: '4', companyName: 'Early', currentPeriodEnd: plusDays(2) }),
    ];
    expect(buildForecast(r, NOW).find((b) => b.bucket === '30')!.rows.map((x) => x.stripeSubscriptionId)).toEqual(['4', '3', '2', '1']);
  });
  it('does not mutate its input', () => {
    const copy = JSON.stringify(rows);
    buildForecast(rows, NOW, { intervals: 'all' });
    expect(JSON.stringify(rows)).toBe(copy);
  });
});
