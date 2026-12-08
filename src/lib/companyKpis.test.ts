import { describe, expect, it } from 'vitest';
import {
  computeCompanyKpis, computeTrend, computeTrialConversion, fmtMicroUsd, parseKpiCosts, parseKpiEvents,
  type CostSummary, type LedgerEvent,
} from '@/lib/companyKpis';

const E = (account: string, at: string, mrr: number, status: string | null, kind = 'subscription_updated'): LedgerEvent => [account, at, mrr, status, kind];
const AFTER = new Date('2026-12-06T00:00:00Z'); // October 2026 is complete

/** Hand-computed fixture, month 2026-10 (UTC). Amounts in cents. */
const events: LedgerEvent[] = [
  E('A', '2026-08-01T00:00:00Z', 10000, 'active', 'subscription_created'),
  E('B', '2026-08-15T00:00:00Z', 5000, 'active', 'subscription_created'),
  E('B', '2026-10-10T00:00:00Z', 0, 'canceled', 'subscription_deleted'),
  E('C', '2026-09-20T00:00:00Z', 0, 'trialing', 'subscription_created'),
  E('C', '2026-10-05T00:00:00Z', 20000, 'active'),
  E('D', '2026-10-02T00:00:00Z', 0, 'trialing', 'subscription_created'),
  E('D', '2026-10-16T00:00:00Z', 9900, 'active'),
  E('E', '2026-10-03T00:00:00Z', 0, 'trialing', 'subscription_created'),
  E('E', '2026-10-17T00:00:00Z', 0, 'canceled', 'subscription_deleted'),
  E('F', '2026-10-28T00:00:00Z', 0, 'trialing', 'subscription_created'),
  E('G', '2026-07-01T00:00:00Z', 3000, 'active', 'subscription_created'),
  E('G', '2026-07-20T00:00:00Z', 0, 'canceled', 'subscription_deleted'),
  E('H', '2026-08-01T00:00:00Z', 4000, 'active', 'subscription_created'),
  E('H', '2026-10-12T00:00:00Z', 6000, 'active'),
];

const costs = (over: Partial<CostSummary> = {}): CostSummary => ({
  month: '2026-10-01', events: 40, totalMicro: 100_000_000, estimatedMicro: 25_000_000, aiMicro: 8_000_000, aiEstimatedMicro: 8_000_000,
  aiAccounts: 3, unattributedMicro: 0, byResource: [], ...over,
});

describe('computeCompanyKpis - subscription KPIs', () => {
  const k = computeCompanyKpis({ month: '2026-10', events, costs: costs(), now: AFTER });

  it('closing MRR is the sum of every account state at month end', () => {
    expect(k.mrrCents).toEqual({ value: 45900, reason: null }); // A10000 + C20000 + D9900 + H6000
  });
  it('new MRR counts only accounts that were not paying at month start', () => {
    expect(k.newMrrCents.value).toBe(29900); // C 20000 + D 9900
  });
  it('churned MRR is the start MRR of accounts that stopped paying', () => {
    expect(k.churnedMrrCents.value).toBe(5000); // B
  });
  it('logo churn is churned logos / logos paying at month start (basis points)', () => {
    expect(k.logoChurnBp.value).toBe(3333); // 1 of 3 (A, B, H)
  });
  it('active accounts counts paying accounts at month end', () => {
    expect(k.activeAccounts.value).toBe(4);
  });
  it('is not in progress for a closed month, and in progress inside the month', () => {
    expect(k.inProgress).toBe(false);
    expect(computeCompanyKpis({ month: '2026-10', events, costs: null, now: new Date('2026-10-15T00:00:00Z') }).inProgress).toBe(true);
  });
});

describe('trial -> paid conversion', () => {
  const t = computeTrialConversion(events, '2026-10-01T00:00:00Z', '2026-11-01T00:00:00Z');
  it('counts only the first trial that started inside the month', () => {
    expect(t.started).toBe(3); // D, E, F (C started in September)
  });
  it('classifies converted, lost and pending', () => {
    expect([t.converted, t.lost, t.pending]).toEqual([1, 1, 1]);
  });
  it('rate = converted / resolved, pending trials are excluded from the denominator', () => {
    expect(t.rateBp.value).toBe(5000);
  });
  it('is null (not 0) when no trial has resolved yet', () => {
    const only = computeTrialConversion([E('Z', '2026-10-28T00:00:00Z', 0, 'trialing', 'subscription_created')], '2026-10-01T00:00:00Z', '2026-11-01T00:00:00Z');
    expect(only.rateBp.value).toBeNull();
    expect(only.rateBp.reason).toMatch(/not resolved/);
  });
  it('is null with its own reason when no trial started', () => {
    const none = computeTrialConversion([E('A', '2026-08-01T00:00:00Z', 100, 'active')], '2026-10-01T00:00:00Z', '2026-11-01T00:00:00Z');
    expect(none.started).toBe(0);
    expect(none.rateBp.reason).toMatch(/No trials/);
  });
  it('a 0% rate is a real value when every resolved trial was lost', () => {
    const lost = computeTrialConversion(
      [E('Z', '2026-10-02T00:00:00Z', 0, 'trialing', 'subscription_created'), E('Z', '2026-10-16T00:00:00Z', 0, 'canceled', 'subscription_deleted')],
      '2026-10-01T00:00:00Z', '2026-11-01T00:00:00Z');
    expect(lost.rateBp.value).toBe(0);
  });
  it('excludes accounts that were already paying before their first trial', () => {
    const r = computeTrialConversion(
      [E('Z', '2026-06-01T00:00:00Z', 5000, 'active'), E('Z', '2026-10-02T00:00:00Z', 0, 'trialing')], '2026-10-01T00:00:00Z', '2026-11-01T00:00:00Z');
    expect([r.started, r.excludedPriorPaying]).toEqual([0, 1]);
  });
  it('is not confused by out-of-order input', () => {
    const shuffled = [...events].reverse();
    expect(computeTrialConversion(shuffled, '2026-10-01T00:00:00Z', '2026-11-01T00:00:00Z').rateBp.value).toBe(5000);
  });
  it('throws on an invalid period', () => {
    expect(() => computeTrialConversion(events, '2026-11-01T00:00:00Z', '2026-10-01T00:00:00Z')).toThrow();
  });
});

describe('cost-derived KPIs', () => {
  it('AI cost per account = AI micro-USD / active paying accounts', () => {
    const k = computeCompanyKpis({ month: '2026-10', events, costs: costs(), now: AFTER });
    expect(k.aiCostPerAccountMicro.value).toBe(2_000_000); // 8,000,000 / 4 = $2.00
    expect(fmtMicroUsd(k.aiCostPerAccountMicro.value)).toBe('$2.00');
  });
  it('gross margin = (MRR - variable cost) / MRR', () => {
    const k = computeCompanyKpis({ month: '2026-10', events, costs: costs(), now: AFTER });
    expect(k.grossMarginBp.value).toBe(7821); // (459 - 100) / 459
    expect(k.variableCostMicro.value).toBe(100_000_000);
    expect(k.estimatedCostShareBp.value).toBe(2500);
  });
  it('gross margin can be negative', () => {
    const k = computeCompanyKpis({ month: '2026-10', events, costs: costs({ totalMicro: 688_500_000 }), now: AFTER });
    expect(k.grossMarginBp.value).toBe(-5000); // (459 - 688.5) / 459
  });
  it('no cost events -> AI cost and gross margin are null, not 0', () => {
    for (const c of [null, costs({ events: 0, totalMicro: 0, aiMicro: 0, estimatedMicro: 0 })]) {
      const k = computeCompanyKpis({ month: '2026-10', events, costs: c, now: AFTER });
      expect(k.aiCostPerAccountMicro.value).toBeNull();
      expect(k.grossMarginBp.value).toBeNull();
      expect(k.variableCostMicro.value).toBeNull();
      expect(k.aiCostPerAccountMicro.reason).toMatch(/cost ledger/);
    }
  });
  it('cost recorded but no AI cost is a real $0 AI cost', () => {
    const k = computeCompanyKpis({ month: '2026-10', events, costs: costs({ aiMicro: 0 }), now: AFTER });
    expect(k.aiCostPerAccountMicro.value).toBe(0);
  });
  it('zero active accounts -> AI cost per account is null (no division by zero)', () => {
    const dead = [E('A', '2026-08-01T00:00:00Z', 100, 'active'), E('A', '2026-09-10T00:00:00Z', 0, 'canceled', 'subscription_deleted')];
    const k = computeCompanyKpis({ month: '2026-10', events: dead, costs: costs(), now: AFTER });
    expect(k.activeAccounts.value).toBe(0);
    expect(k.aiCostPerAccountMicro.value).toBeNull();
    expect(k.grossMarginBp.value).toBeNull(); // MRR 0 -> margin undefined
    expect(k.grossMarginBp.reason).toMatch(/zero/);
  });
  it('estimated share is null when recorded cost is zero', () => {
    const k = computeCompanyKpis({ month: '2026-10', events, costs: costs({ totalMicro: 0, estimatedMicro: 0, aiMicro: 0 }), now: AFTER });
    expect(k.estimatedCostShareBp.value).toBeNull();
  });
});

describe('coverage and no-data states', () => {
  it('empty ledger: every subscription KPI is null with a reason', () => {
    const k = computeCompanyKpis({ month: '2026-10', events: [], costs: costs(), now: AFTER });
    for (const kpi of [k.mrrCents, k.newMrrCents, k.churnedMrrCents, k.logoChurnBp, k.activeAccounts, k.grossMarginBp]) {
      expect(kpi.value).toBeNull();
      expect(kpi.reason).toBeTruthy();
    }
    expect(k.ledgerOldestAt).toBeNull();
  });
  it('month that ended before the ledger began is null, not 0', () => {
    const k = computeCompanyKpis({ month: '2026-03', events, costs: null, now: AFTER });
    expect(k.mrrCents.value).toBeNull();
    expect(k.mrrCents.reason).toMatch(/before the first/);
  });
  it('ledger starting mid-month keeps MRR but refuses flow KPIs that would be miscounted', () => {
    const k = computeCompanyKpis({ month: '2026-10', events: [E('A', '2026-10-15T00:00:00Z', 5000, 'active')], costs: null, now: AFTER });
    expect(k.mrrCents.value).toBe(5000);
    expect(k.newMrrCents.value).toBeNull();
    expect(k.churnedMrrCents.value).toBeNull();
    expect(k.logoChurnBp.value).toBeNull();
  });
  it('no churn in a fully covered month is a real zero; logo churn is null when nobody paid at month start', () => {
    const k = computeCompanyKpis({
      month: '2026-10',
      events: [E('Y', '2026-08-01T00:00:00Z', 100, 'active'), E('Y', '2026-08-20T00:00:00Z', 0, 'canceled', 'subscription_deleted'), E('X', '2026-10-05T00:00:00Z', 900, 'active')],
      costs: null, now: AFTER,
    });
    expect(k.churnedMrrCents.value).toBe(0);
    expect(k.logoChurnBp.value).toBeNull();
    expect(k.logoChurnBp.reason).toMatch(/start of this month/);
  });
  it('counts invalid ledger rows instead of guessing', () => {
    const k = computeCompanyKpis({ month: '2026-10', events: [...events, E('', '2026-10-05T00:00:00Z', 5, 'active'), E('Q', 'not-a-date', 5, 'active')], costs: null, now: AFTER });
    expect(k.rejectedLedgerRows).toBe(2);
    expect(k.mrrCents.value).toBe(45900);
  });
  it('rejects a malformed month', () => {
    expect(() => computeCompanyKpis({ month: '2026-13', events, costs: null })).toThrow();
  });
});

describe('computeTrend', () => {
  it('returns the requested number of months, oldest first, with the same numbers as the headline', () => {
    const rows = computeTrend(events, '2026-10', 6);
    expect(rows.map((r) => r.month)).toEqual(['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10']);
    expect(rows[5].mrrCents.value).toBe(45900);
    expect(rows[5].churnedMrrCents.value).toBe(5000);
    expect(rows[0].mrrCents.value).toBeNull(); // May ended before the first event (2026-07-01)
  });
});

describe('parsers', () => {
  it('parseKpiEvents keeps valid rows and counts dropped ones', () => {
    const p = parseKpiEvents({ events: [['A', '2026-10-01T00:00:00Z', 100, 'active', 'subscription_created'], ['B', 'bad', 1, null, 'x'], 'junk'], truncated: false, total: 3, cap: 100000 });
    expect(p?.events).toHaveLength(1);
    expect(p?.dropped).toBe(2);
  });
  it('parseKpiEvents surfaces truncation and rejects a non-object', () => {
    expect(parseKpiEvents({ events: [], truncated: true, total: 200000, cap: 100000 })?.truncated).toBe(true);
    expect(parseKpiEvents(null)).toBeNull();
  });
  it('parseKpiCosts parses numeric strings and rejects missing fields', () => {
    const c = parseKpiCosts({ month: '2026-10-01', events: '3', total_micro: '10', estimated_micro: 5, ai_micro: 2, ai_estimated_micro: 1, ai_accounts: 1, unattributed_micro: 0, by_resource: [{ resource_type: 'llm_tokens', cost_micro: 2, estimated_micro: 1, events: 2 }] });
    expect(c?.totalMicro).toBe(10);
    expect(c?.byResource).toHaveLength(1);
    expect(parseKpiCosts({ month: '2026-10-01' })).toBeNull();
  });
  it('fmtMicroUsd renders null as an em dash', () => {
    expect(fmtMicroUsd(null)).toBe('—');
  });
});
