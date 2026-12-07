import { describe, expect, it } from 'vitest';
import {
  BAND_HIGH_MIN,
  BAND_MEDIUM_MIN,
  CAPS,
  MODEL_VERSION,
  bandFor,
  parseSignals,
  scoreAccount,
  type ChurnSignals,
} from './scoring.ts';

const ID = '00000000-0000-4000-8000-000000000001';
const base: ChurnSignals = {
  account_id: ID,
  account_age_days: 200,
  subscription_status: 'active',
  dunning_stage: 0,
  payment_failures_90d: 0,
  calls_30d: 40,
  calls_prev_30d: 40,
  tickets_30d: 0,
};
const s = (over: Partial<ChurnSignals> = {}) => scoreAccount({ ...base, ...over });
const codes = (r: ReturnType<typeof scoreAccount>) => r.reasons.map((x) => x.code);

describe('healthy account', () => {
  it('scores 0 / low with no reasons', () => {
    const r = s();
    expect(r).toMatchObject({ score: 0, band: 'low', reasons: [], model_version: MODEL_VERSION });
    expect(r.components).toEqual({ usage: 0, payment: 0, support: 0 });
  });
});

describe('usage decline', () => {
  it('ignores a decline when the previous window is too small to trust', () => {
    expect(s({ calls_prev_30d: 9, calls_30d: 1 }).score).toBe(0);
  });
  it('grades the drop: <=25% severe, <=50% major, <=75% moderate, otherwise none', () => {
    expect(codes(s({ calls_prev_30d: 40, calls_30d: 10 }))).toEqual(['usage_decline_severe']);
    expect(codes(s({ calls_prev_30d: 40, calls_30d: 20 }))).toEqual(['usage_decline_major']);
    expect(codes(s({ calls_prev_30d: 40, calls_30d: 30 }))).toEqual(['usage_decline_moderate']);
    expect(codes(s({ calls_prev_30d: 40, calls_30d: 31 }))).toEqual([]);
  });
  it('treats zero calls now after real usage as the worst decline', () => {
    expect(s({ calls_prev_30d: 12, calls_30d: 0 }).components.usage).toBe(40);
  });
  it('flags a mature account with no calls at all, but not a young one', () => {
    expect(codes(s({ calls_prev_30d: 0, calls_30d: 0, account_age_days: 45 }))).toEqual(['usage_none']);
    expect(codes(s({ calls_prev_30d: 0, calls_30d: 0, account_age_days: 44 }))).toEqual([]);
  });
  it('does not penalise growth', () => {
    expect(s({ calls_prev_30d: 20, calls_30d: 80 }).score).toBe(0);
  });
});

describe('payment failures', () => {
  it('suspended is the maximum payment score', () => {
    expect(s({ subscription_status: 'suspended' }).components.payment).toBe(CAPS.payment);
  });
  it('past due scores 30, plus 10 for repeated failures (capped at 40)', () => {
    expect(s({ subscription_status: 'past_due', dunning_stage: 1 }).components.payment).toBe(30);
    const r = s({ subscription_status: 'past_due', dunning_stage: 2, payment_failures_90d: 3 });
    expect(r.components.payment).toBe(40);
    expect(codes(r)).toEqual(['payment_past_due', 'payment_failures_repeat']);
  });
  it('scores failures on an account that has since recovered', () => {
    expect(codes(s({ payment_failures_90d: 1 }))).toEqual(['payment_failure_recent']);
    expect(s({ payment_failures_90d: 2 }).components.payment).toBe(15);
  });
  it('treats an unknown subscription status as active', () => {
    expect(s({ subscription_status: 'weird' }).score).toBe(0);
  });
});

describe('support volume', () => {
  it('scores 0 / 10 / 20 at <3, 3-5, 6+ tickets in 30 days', () => {
    expect(s({ tickets_30d: 2 }).components.support).toBe(0);
    expect(s({ tickets_30d: 3 }).components.support).toBe(10);
    expect(s({ tickets_30d: 5 }).components.support).toBe(10);
    expect(s({ tickets_30d: 6 }).components.support).toBe(20);
  });
});

describe('combining and bands', () => {
  it('adds the three groups and never exceeds each cap or 100', () => {
    const r = s({ calls_prev_30d: 50, calls_30d: 0, subscription_status: 'suspended', tickets_30d: 20 });
    expect(r.components).toEqual({ usage: CAPS.usage, payment: CAPS.payment, support: CAPS.support });
    expect(r.score).toBe(100);
    expect(r.band).toBe('high');
  });
  it('band boundaries are inclusive at the minimums', () => {
    expect(bandFor(BAND_HIGH_MIN)).toBe('high');
    expect(bandFor(BAND_HIGH_MIN - 1)).toBe('medium');
    expect(bandFor(BAND_MEDIUM_MIN)).toBe('medium');
    expect(bandFor(BAND_MEDIUM_MIN - 1)).toBe('low');
  });
  it('a single moderate usage drop plus elevated support is medium (14 + 10 = 24 is still low; severe + elevated = 50 is medium)', () => {
    expect(s({ calls_prev_30d: 40, calls_30d: 30, tickets_30d: 3 })).toMatchObject({ score: 24, band: 'low' });
    expect(s({ calls_prev_30d: 40, calls_30d: 5, tickets_30d: 3 })).toMatchObject({ score: 50, band: 'medium' });
  });
  it('orders reasons by points, then code, and every reason carries its group', () => {
    const r = s({ calls_prev_30d: 40, calls_30d: 20, subscription_status: 'past_due', tickets_30d: 3 });
    expect(r.reasons.map((x) => [x.code, x.group, x.points])).toEqual([
      ['payment_past_due', 'payment', 30],
      ['usage_decline_major', 'usage', 28],
      ['support_volume_elevated', 'support', 10],
    ]);
  });
  it('reason points always add up to the score when no cap applies', () => {
    const r = s({ calls_prev_30d: 40, calls_30d: 20, payment_failures_90d: 1, tickets_30d: 6 });
    expect(r.reasons.reduce((a, x) => a + x.points, 0)).toBe(r.score);
  });
  it('is deterministic', () => {
    expect(s({ tickets_30d: 4, payment_failures_90d: 1 })).toEqual(s({ tickets_30d: 4, payment_failures_90d: 1 }));
  });
});

describe('not enough history', () => {
  it('returns insufficient_data (null score) for an account under 14 days old', () => {
    expect(s({ account_age_days: 13, calls_prev_30d: 0, calls_30d: 0 })).toMatchObject({ score: null, band: 'insufficient_data', reasons: [] });
  });
  it('is scored from day 14', () => {
    expect(s({ account_age_days: 14 }).score).toBe(0);
  });
  it('still scores a payment problem on a brand-new account', () => {
    expect(s({ account_age_days: 3, subscription_status: 'past_due' })).toMatchObject({ score: 30, band: 'medium' });
  });
});

describe('input hygiene', () => {
  it('treats negative, NaN and non-numeric inputs as 0', () => {
    // age 20: young enough that zero calls is not flagged, so only the sanitising is under test
    const r = s({ account_age_days: 20, calls_30d: -5, calls_prev_30d: Number.NaN, tickets_30d: 'x' as unknown as number, payment_failures_90d: Infinity });
    expect(r.score).toBe(0);
  });
  it('floors fractional counts', () => {
    expect(s({ tickets_30d: 2.9 }).components.support).toBe(0);
    expect(s({ tickets_30d: 3.9 }).components.support).toBe(10);
  });
});

describe('parseSignals', () => {
  it('keeps valid rows, drops bad ids and non-objects, tolerates non-arrays', () => {
    const rows = parseSignals([{ ...base }, { ...base, account_id: 'nope' }, null, 5]);
    expect(rows).toHaveLength(1);
    expect(parseSignals(null)).toEqual([]);
    expect(parseSignals({})).toEqual([]);
  });
  it('defaults a missing subscription status to active and clamps counts', () => {
    const [row] = parseSignals([{ account_id: ID, calls_30d: -3, tickets_30d: '7' }]);
    expect(row.subscription_status).toBe('active');
    expect(row.calls_30d).toBe(0);
    expect(row.tickets_30d).toBe(0);
  });
});
