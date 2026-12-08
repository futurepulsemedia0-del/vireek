import { describe, expect, it } from 'vitest';
import {
  bucketBasis, classifyAccount, COST_BUCKETS, parseAccountEconomics, parseThresholdInput, sortBySeverity, summarize, thresholdToBp,
  type BucketCost, type CostBucket, type RawAccount,
} from '@/lib/accountUnitEconomics';

const buckets = (over: Partial<Record<CostBucket, [number, number]>> = {}): Record<CostBucket, BucketCost> => {
  const out = {} as Record<CostBucket, BucketCost>;
  for (const b of COST_BUCKETS) out[b] = { micro: over[b]?.[0] ?? 0, estimatedMicro: over[b]?.[1] ?? 0 };
  return out;
};
/** Account with revenue in cents and a single total cost placed on the voice bucket. */
const acct = (revenueCents: number | null, costMicro: number, id = 'a', over: Partial<RawAccount> = {}): RawAccount => ({
  accountId: id, email: `${id}@example.test`, companyName: null, planTier: 'starter', revenueCents, revenueBasis: 'stripe_mrr',
  buckets: buckets({ voice: [costMicro, 0] }), totalMicro: costMicro, ledgerEvents: 1, ...over,
});

describe('classifyAccount - margin formula', () => {
  it('margin = (revenue - cost) / revenue, in basis points', () => {
    const m = classifyAccount(acct(9900, 20_000_000), null); // $99 revenue, $20 cost
    expect(m.marginMicro).toBe(79_000_000);
    expect(m.marginBp).toBe(7980);
    expect(m.status).toBe('ok');
    expect(m.flagged).toBe(false);
  });
  it('cost above revenue is a negative margin and is flagged', () => {
    const m = classifyAccount(acct(9900, 120_000_000), null);
    expect(m.marginMicro).toBe(-21_000_000);
    expect(m.marginBp).toBe(-2121);
    expect(m.status).toBe('negative');
    expect(m.flagged).toBe(true);
  });
  it('a margin of exactly zero is not negative; it is below any positive threshold', () => {
    expect(classifyAccount(acct(9900, 99_000_000), null).status).toBe('ok');
    expect(classifyAccount(acct(9900, 99_000_000), 0).status).toBe('ok');
    expect(classifyAccount(acct(9900, 99_000_000), 3000).status).toBe('below_threshold');
  });
});

describe('classifyAccount - threshold boundary (exact integer comparison)', () => {
  it('a margin exactly equal to the threshold is not below it', () => {
    const m = classifyAccount(acct(10_000, 40_000_000), 6000); // $100, $40 -> exactly 60.00%
    expect(m.marginBp).toBe(6000);
    expect(m.status).toBe('ok');
  });
  it('one micro-dollar of extra cost tips it below the threshold, even though basis points still round to 6000', () => {
    const m = classifyAccount(acct(10_000, 40_000_001), 6000);
    expect(m.marginBp).toBe(6000); // rounded display value
    expect(m.status).toBe('below_threshold'); // exact comparison
    expect(m.flagged).toBe(true);
  });
  it('without a configured threshold only negative margins are flagged', () => {
    const m = classifyAccount(acct(10_000, 95_000_000), null); // 5% margin
    expect(m.status).toBe('ok');
    expect(m.flagged).toBe(false);
  });
  it('stays exact for very large amounts (BigInt)', () => {
    // $10,000,000 revenue (1e9 cents = 1e13 micro); margin 99.99% exactly -> not below 99.99%
    const revenueCents = 1_000_000_000;
    const cost = 1_000_000_000; // 0.01% of 1e13 micro = 1e9 micro
    expect(classifyAccount(acct(revenueCents, cost), 9999).status).toBe('ok');
    expect(classifyAccount(acct(revenueCents, cost + 1), 9999).status).toBe('below_threshold');
  });
});

describe('classifyAccount - undefined margins are never shown as 0%', () => {
  it('zero revenue with cost: no_revenue, flagged, margin percentage null, margin = -cost', () => {
    const m = classifyAccount(acct(0, 5_000_000, 'free', { revenueBasis: 'unbilled' }), 6000);
    expect(m.status).toBe('no_revenue');
    expect(m.flagged).toBe(true);
    expect(m.marginBp).toBeNull();
    expect(m.marginMicro).toBe(-5_000_000);
  });
  it('unknown revenue with cost: revenue_unknown, not flagged, margin null', () => {
    const m = classifyAccount(acct(null, 5_000_000, 'q', { revenueBasis: 'unpriced' }), 6000);
    expect(m.status).toBe('revenue_unknown');
    expect(m.flagged).toBe(false);
    expect(m.marginBp).toBeNull();
    expect(m.marginMicro).toBeNull();
  });
  it('no revenue and no cost is no_activity', () => {
    expect(classifyAccount(acct(0, 0), null).status).toBe('no_activity');
    expect(classifyAccount(acct(null, 0), null).status).toBe('no_activity');
  });
  it('revenue with zero cost is no_cost (100%), not flagged, even with a threshold', () => {
    const m = classifyAccount(acct(9900, 0), 9000);
    expect(m.status).toBe('no_cost');
    expect(m.marginBp).toBe(10_000);
    expect(m.flagged).toBe(false);
  });
  it('a net credit (negative cost after corrections) does not crash and gives a margin above 100%', () => {
    const m = classifyAccount(acct(9900, -1_000_000), 6000);
    expect(m.marginMicro).toBe(100_000_000);
    expect(m.status).toBe('ok');
    expect(m.estimatedShareBp).toBeNull();
  });
});

describe('estimated cost tracking', () => {
  it('estimated share = estimated micro / total micro across resources', () => {
    const a: RawAccount = { ...acct(9900, 20_000_000), buckets: buckets({ voice: [10_000_000, 0], llm: [10_000_000, 10_000_000] }) };
    const m = classifyAccount(a, null);
    expect(m.estimatedMicro).toBe(10_000_000);
    expect(m.estimatedShareBp).toBe(5000);
  });
  it('bucketBasis distinguishes none, measured, mixed and estimated', () => {
    expect(bucketBasis({ micro: 0, estimatedMicro: 0 })).toBe('none');
    expect(bucketBasis({ micro: 10, estimatedMicro: 0 })).toBe('measured');
    expect(bucketBasis({ micro: 10, estimatedMicro: 4 })).toBe('mixed');
    expect(bucketBasis({ micro: 10, estimatedMicro: 10 })).toBe('estimated');
    expect(bucketBasis({ micro: -5, estimatedMicro: 0 })).toBe('none');
  });
});

describe('threshold helpers', () => {
  it('thresholdToBp converts percent to basis points and rejects out-of-range input', () => {
    expect(thresholdToBp(60)).toBe(6000);
    expect(thresholdToBp(33.33)).toBe(3333);
    expect(thresholdToBp(0)).toBe(0);
    expect(thresholdToBp(null)).toBeNull();
    expect(thresholdToBp(Number.NaN)).toBeNull();
    expect(thresholdToBp(101)).toBeNull();
    expect(thresholdToBp(-1)).toBeNull();
  });
  it('parseThresholdInput validates the form text', () => {
    expect(parseThresholdInput('')).toEqual({ ok: true, value: null });
    expect(parseThresholdInput(' 60 ')).toEqual({ ok: true, value: 60 });
    expect(parseThresholdInput('60.5')).toEqual({ ok: true, value: 60.5 });
    expect(parseThresholdInput('100')).toEqual({ ok: true, value: 100 });
    for (const bad of ['60.555', '-1', '101', 'abc', '6e1', '1,5']) expect(parseThresholdInput(bad).ok).toBe(false);
  });
});

describe('summarize', () => {
  const rows = [
    classifyAccount(acct(10_000, 40_000_000, 'ok1'), 5000), // 60% ok
    classifyAccount(acct(10_000, 120_000_000, 'neg'), 5000), // -20% negative
    classifyAccount(acct(0, 5_000_000, 'free', { revenueBasis: 'unbilled' }), 5000), // no_revenue
    classifyAccount(acct(null, 7_000_000, 'quoted', { revenueBasis: 'unpriced' }), 5000), // unknown revenue
  ];
  const s = summarize(rows);
  it('counts statuses and flagged accounts', () => {
    expect(s.accounts).toBe(4);
    expect(s.flagged).toBe(2); // negative + no_revenue
    expect(s.byStatus.ok).toBe(1);
    expect(s.byStatus.negative).toBe(1);
    expect(s.byStatus.revenue_unknown).toBe(1);
  });
  it('portfolio margin covers only accounts with a known revenue figure', () => {
    expect(s.knownRevenueAccounts).toBe(3);
    expect(s.revenueCents).toBe(20_000);
    expect(s.costMicroKnownRevenue).toBe(165_000_000); // 40 + 120 + 5
    expect(s.costMicroUnknownRevenue).toBe(7_000_000);
    expect(s.marginBp).toBe(1750); // ($200 - $165) / $200 = 17.5%
  });
});

describe('summarize edge cases', () => {
  it('no account with known revenue: margin is null with a reason', () => {
    const s = summarize([classifyAccount(acct(null, 1_000_000), null)]);
    expect(s.marginBp).toBeNull();
    expect(s.marginReason).toMatch(/known revenue/);
  });
  it('known revenue of zero: margin is null, not 0%', () => {
    const s = summarize([classifyAccount(acct(0, 1_000_000), null)]);
    expect(s.marginBp).toBeNull();
    expect(s.marginReason).toMatch(/zero/);
  });
  it('empty input', () => {
    const s = summarize([]);
    expect(s.accounts).toBe(0);
    expect(s.marginBp).toBeNull();
    expect(s.estimatedShareBp).toBeNull();
  });
});

describe('sortBySeverity', () => {
  it('orders negative (worst first), no_revenue (largest cost first), below_threshold, unknown, ok', () => {
    const rows = [
      classifyAccount(acct(10_000, 40_000_000, 'ok'), 5000),
      classifyAccount(acct(10_000, 70_000_000, 'low'), 5000), // 30% < 50%
      classifyAccount(acct(0, 1_000_000, 'free-small'), 5000),
      classifyAccount(acct(0, 9_000_000, 'free-big'), 5000),
      classifyAccount(acct(10_000, 150_000_000, 'neg-worse'), 5000),
      classifyAccount(acct(10_000, 110_000_000, 'neg'), 5000),
      classifyAccount(acct(null, 2_000_000, 'unk'), 5000),
    ];
    expect(sortBySeverity(rows).map((r) => r.accountId)).toEqual(['neg-worse', 'neg', 'free-big', 'free-small', 'low', 'unk', 'ok']);
  });
});

describe('parseAccountEconomics', () => {
  const row = (over: Record<string, unknown> = {}) => ({
    account_id: 'acc-1', email: 'a@x.test', company_name: 'Acme', plan_tier: 'starter', revenue_cents: 9900, revenue_basis: 'stripe_mrr',
    voice_micro: 1, voice_est_micro: 0, stt_micro: 2, stt_est_micro: 0, tts_micro: 3, tts_est_micro: 0, llm_micro: '4', llm_est_micro: '4',
    sms_micro: 5, sms_est_micro: 5, telephony_micro: 0, telephony_est_micro: 0, other_micro: 0, other_est_micro: 0, total_micro: 15, ledger_events: 9, ...over,
  });
  const report = (accounts: unknown[]) => ({ month: '2026-10-01', partial_month: false, min_gross_margin_pct: '60.00', accounts, accounts_with_activity: accounts.length, truncated: false, ledger_events: 9, unmapped_micro: 0, sources: [] });

  it('parses a valid report including numeric strings and the threshold', () => {
    const r = parseAccountEconomics(report([row()]));
    expect(r?.accounts).toHaveLength(1);
    expect(r?.accounts[0].buckets.llm).toEqual({ micro: 4, estimatedMicro: 4 });
    expect(r?.minGrossMarginPct).toBe(60);
  });
  it('keeps unknown revenue as null, never 0', () => {
    expect(parseAccountEconomics(report([row({ revenue_cents: null, revenue_basis: 'unpriced' })]))?.accounts[0].revenueCents).toBeNull();
  });
  it('drops malformed rows and counts them', () => {
    const r = parseAccountEconomics(report([row(), row({ revenue_basis: 'made_up' }), row({ revenue_cents: -5 }), row({ voice_micro: 'x' }), 'junk']));
    expect(r?.accounts).toHaveLength(1);
    expect(r?.droppedAccounts).toBe(4);
  });
  it('a missing threshold is null; a non-object response is rejected', () => {
    expect(parseAccountEconomics({ ...report([]), min_gross_margin_pct: null })?.minGrossMarginPct).toBeNull();
    expect(parseAccountEconomics(null)).toBeNull();
    expect(parseAccountEconomics({ month: '2026-10-01' })).toBeNull();
  });
});
