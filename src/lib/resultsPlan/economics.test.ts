import { describe, expect, it } from 'vitest';
import {
  MIN_SAMPLE_JOBS,
  buildEconomics,
  costCents,
  monthsBetween,
  summarizeEconomics,
  type EconomicsAccountInput,
  type EconomicsRowInput,
} from '../../../supabase/functions/_shared/results-plan/economics';
import type { UnitCostInputs } from '../../../supabase/functions/_shared/results-plan/unitEconomics';

// Round fake numbers on purpose: direct cost per served job = 2*(2*0.10+0.10) + 2*0.05 + 0.30 = $1.00.
const COST: UnitCostInputs = {
  voiceCostPerMin: 0.1, avgCallMinutes: 2, callsPerVerifiedJob: 2, smsPerVerifiedJob: 2, smsCost: 0.05,
  aiTokenCostPerCall: 0.1, opsCostPerJob: 0.3, creditRate: 0, paymentPercentFee: 0.03, paymentFixedFee: 0.3,
};
const NOW = new Date('2026-12-06T00:00:00Z');

const acct = (o: Partial<EconomicsAccountInput> = {}): EconomicsAccountInput => ({
  user_id: 'u1', company_name: 'Acme HVAC', status: 'active', opted_in_at: '2026-11-03T10:00:00+00:00',
  flat_plan_cents: 20000, currency: 'USD', model: 'hybrid', base_fee_cents: 5000, monthly_floor_cents: 0, ...o,
});
const row = (o: Partial<EconomicsRowInput> = {}): EconomicsRowInput => ({
  user_id: 'u1', month: '2026-11', outcome: 'service call', jobs_served: 40, jobs_posted: 36, jobs_credited: 4, jobs_voided: 0, jobs_unposted: 0,
  posted_cents: 36000, credited_cents: 4000, disputes: 3, monthly_cap_hits: 2, flat_cap_hits: 1, guarantee_cap_hits: 0, waived_cents: 1500, ...o,
});
const run = (accounts: EconomicsAccountInput[], rows: EconomicsRowInput[], from = '2026-11', to = '2026-11') =>
  buildEconomics({ accounts, rows, from, to, now: NOW, cost: COST });

describe('costCents', () => {
  it('adds direct cost per served job, % fee on revenue and a fixed fee per posted job', () => {
    expect(costCents(40, 36, 41000, COST)).toBe(4000 + 1230 + 1080);
    expect(costCents(0, 0, 0, COST)).toBe(0);
  });
});

describe('monthsBetween', () => {
  it('is inclusive, crosses years and rejects invalid or reversed ranges', () => {
    expect(monthsBetween('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(monthsBetween('2026-11', '2026-11')).toEqual(['2026-11']);
    expect(monthsBetween('2027-01', '2026-01')).toEqual([]);
    expect(monthsBetween('2026-13', '2026-12')).toEqual([]);
  });
});

describe('account margin maths', () => {
  const [a] = run([acct()], [row()]);

  it('separates gross billed, credits and net revenue, and adds the hybrid base fee', () => {
    expect(a.grossBilledCents).toBe(40000);
    expect(a.creditedCents).toBe(4000);
    expect(a.netRevenueCents).toBe(36000); // credited charges are NOT subtracted twice
    expect(a.fixedRevenueCents).toBe(5000);
    expect(a.totalRevenueCents).toBe(41000);
  });

  it('computes modelled cost, margin, margin % and dispute rate', () => {
    expect(a.estimates).toEqual({ costCents: 6310, marginCents: 34690, marginPct: 84.6, disputeRate: 0.075 });
  });

  it('counts cap and guarantee hits and waived cents', () => {
    expect([a.monthlyCapHits, a.flatCapHits, a.guaranteeCapHits, a.capHits, a.waivedCents]).toEqual([2, 1, 0, 3, 1500]);
  });

  it('returns a null margin % (not NaN) when revenue is zero', () => {
    const [z] = run([acct({ model: 'per_job', base_fee_cents: 0 })], [row({ posted_cents: 0, jobs_posted: 0, credited_cents: 0, jobs_credited: 0 })]);
    expect(z.estimates?.marginPct).toBeNull();
    expect(z.estimates?.marginCents).toBe(-4000);
  });
});

describe('outcome rows', () => {
  it('groups by lower-cased outcome across months, sorted by volume, with fixed fees kept at account level', () => {
    const rows = [
      row({ outcome: 'Install', jobs_served: 10, jobs_posted: 10, jobs_credited: 0, posted_cents: 50000, credited_cents: 0, disputes: 0, monthly_cap_hits: 0, flat_cap_hits: 0, waived_cents: 0 }),
      row({ outcome: 'install', month: '2026-12', jobs_served: 25, jobs_posted: 25, jobs_credited: 0, posted_cents: 125000, credited_cents: 0, disputes: 1, monthly_cap_hits: 0, flat_cap_hits: 0, waived_cents: 0 }),
      row({ outcome: 'service call' }),
    ];
    const [a] = run([acct()], rows, '2026-11', '2026-12');
    expect(a.outcomes.map((o) => o.outcome)).toEqual(['service call', 'install']);
    const install = a.outcomes[1];
    expect(install.jobsServed).toBe(35);
    expect(install.netRevenueCents).toBe(175000);
    expect(install.estimates?.marginCents).toBe(175000 - (3500 + Math.round(175000 * 0.03) + 35 * 30));
    expect(install.estimates?.disputeRate).toBeCloseTo(1 / 35, 10);
    expect(a.fixedRevenueCents).toBe(5000 * 2);
  });
});

describe('pilot sample gate', () => {
  it('withholds margin, rates and the counterfactual below the minimum sample, but keeps the facts', () => {
    const [a] = run([acct()], [row({ jobs_served: MIN_SAMPLE_JOBS - 1 })]);
    expect(a.sufficient).toBe(false);
    expect(a.estimateBlock).toBe('insufficient_sample');
    expect(a.estimates).toBeNull();
    expect(a.counterfactual).toEqual({ available: false, reason: 'insufficient_sample' });
    expect(a.grossBilledCents).toBe(40000);
    expect(a.jobsServed).toBe(MIN_SAMPLE_JOBS - 1);
  });

  it('shows estimates exactly at the minimum', () => {
    const [a] = run([acct()], [row({ jobs_served: MIN_SAMPLE_JOBS })]);
    expect(a.sufficient).toBe(true);
    expect(a.estimates).not.toBeNull();
  });

  it('gates each outcome on its own sample, independent of the account', () => {
    const [a] = run([acct()], [row(), row({ outcome: 'install', jobs_served: 5, jobs_posted: 5, jobs_credited: 0, posted_cents: 5000, credited_cents: 0, disputes: 0 })]);
    expect(a.sufficient).toBe(true);
    expect(a.outcomes.find((o) => o.outcome === 'install')?.estimates).toBeNull();
    expect(a.outcomes.find((o) => o.outcome === 'service call')?.estimates).not.toBeNull();
  });

  it('honours a custom minimum', () => {
    const [a] = buildEconomics({ accounts: [acct()], rows: [row({ jobs_served: 5 })], from: '2026-11', to: '2026-11', now: NOW, cost: COST, minSample: 5 });
    expect(a.sufficient).toBe(true);
  });
});

describe('flat-plan counterfactual', () => {
  it('prices the SAME jobs on the flat plan: same direct cost, flat revenue, one flat invoice per month', () => {
    const [a] = run([acct()], [row()]);
    expect(a.counterfactual).toEqual({
      available: true, flatRevenueCents: 20000, flatCostCents: 4000 + 600 + 30, flatMarginCents: 15370,
      marginDeltaCents: 34690 - 15370, revenueDeltaCents: 41000 - 20000, verdict: 'results_better',
    });
  });

  it('reports flat_better when the flat plan would have earned more', () => {
    const [a] = run([acct({ flat_plan_cents: 90000 })], [row()]);
    const cf = a.counterfactual;
    expect(cf.available && cf.verdict).toBe('flat_better');
    expect(cf.available && cf.marginDeltaCents).toBeLessThan(0);
  });

  it('is even when margins match exactly', () => {
    // With zero payment fees: results = 3000 + 5000 base - 4000 cost = 4000; flat = 8000 - 4000 = 4000.
    const zeroFee: UnitCostInputs = { ...COST, paymentPercentFee: 0, paymentFixedFee: 0 };
    const [a] = buildEconomics({ accounts: [acct({ flat_plan_cents: 8000 })], rows: [row({ posted_cents: 3000, credited_cents: 0, jobs_credited: 0, jobs_posted: 36 })], from: '2026-11', to: '2026-11', now: NOW, cost: zeroFee });
    expect(a.counterfactual.available && a.counterfactual.verdict).toBe('even');
  });

  it('is unavailable without a flat price, without active months and for non-USD accounts', () => {
    expect(run([acct({ flat_plan_cents: null })], [row()])[0].counterfactual).toEqual({ available: false, reason: 'no_flat_price' });
    // Data that predates the opt-in month leaves no active months to compare.
    expect(run([acct({ opted_in_at: '2026-12-01T00:00:00Z' })], [row()])[0].counterfactual).toEqual({ available: false, reason: 'no_active_months' });
    const future = buildEconomics({ accounts: [acct({ opted_in_at: '2026-12-01T00:00:00Z' })], rows: [row({ month: '2026-12' })], from: '2026-12', to: '2027-03', now: NOW, cost: COST });
    expect(future[0].activeMonths).toEqual(['2026-12']); // months after "now" never count
    const [eur] = run([acct({ currency: 'EUR' })], [row()]);
    expect(eur.estimateBlock).toBe('non_usd');
    expect(eur.estimates).toBeNull();
    expect(eur.counterfactual).toEqual({ available: false, reason: 'non_usd' });
  });
});

describe('fixed revenue', () => {
  it('tops up a per-job monthly floor only in months where charges fall short, including empty active months', () => {
    const acc = acct({ model: 'per_job', base_fee_cents: 0, monthly_floor_cents: 3000, opted_in_at: '2026-10-15T00:00:00Z' });
    const rows = [row({ month: '2026-10', posted_cents: 1000, jobs_served: 10, jobs_posted: 10, jobs_credited: 0, credited_cents: 0 }), row({ month: '2026-11', posted_cents: 5000, jobs_served: 30, jobs_posted: 30, jobs_credited: 0, credited_cents: 0 })];
    const [a] = run([acc], rows, '2026-10', '2026-12');
    expect(a.activeMonths).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(a.fixedRevenueCents).toBe(2000 + 0 + 3000);
  });

  it('starts counting at the opt-in month, not the start of the window', () => {
    const [a] = run([acct({ opted_in_at: '2026-12-02T00:00:00Z' })], [row({ month: '2026-12' })], '2026-10', '2026-12');
    expect(a.activeMonths).toEqual(['2026-12']);
    expect(a.fixedRevenueCents).toBe(5000);
  });
});

describe('robustness and summary', () => {
  it('ignores rows outside the window or for unknown accounts, and tolerates junk numbers', () => {
    const rows = [row({ month: '2026-09' }), row({ user_id: 'ghost' }), row({ jobs_served: Number.NaN as unknown as number })];
    const [a] = run([acct()], rows);
    expect(a.jobsServed).toBe(0);
    expect(Number.isFinite(a.totalRevenueCents)).toBe(true);
  });

  it('returns nothing for an invalid window', () => {
    expect(run([acct()], [row()], '2026-12', '2026-11')).toEqual([]);
  });

  it('summarises facts and withholds money totals across mixed currencies', () => {
    const accounts = [acct(), acct({ user_id: 'u2', currency: 'EUR' })];
    const rows = [row(), row({ user_id: 'u2' })];
    const list = run(accounts, rows);
    expect(summarizeEconomics(list.filter((x) => x.userId === 'u1'))).toMatchObject({ currency: 'USD', jobsServed: 40, grossBilledCents: 40000, totalRevenueCents: 41000 });
    const mixed = summarizeEconomics(list);
    expect(mixed.currency).toBeNull();
    expect(mixed.totalRevenueCents).toBe(0);
    expect(mixed.jobsServed).toBe(80);
  });
});
