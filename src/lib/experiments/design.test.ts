import { describe, it, expect } from 'vitest';
import { NOT_ENOUGH_VOLUME, planPower, sequentialInflation, twoProportionN } from './design.ts';

describe('power calculator', () => {
  it('sanity check: 20% baseline, 3-point reduction, 80% power, 5% two-sided alpha needs ~2,600 jobs per arm', () => {
    const { n0 } = twoProportionN(0.2, 0.03, 0.05, 0.8);
    expect(Math.round(n0)).toBeGreaterThanOrEqual(2550);
    expect(Math.round(n0)).toBeLessThanOrEqual(2700);
  });
  it('is monotone: smaller effects and lower alpha need more jobs', () => {
    expect(twoProportionN(0.2, 0.02, 0.05, 0.8).n0).toBeGreaterThan(twoProportionN(0.2, 0.03, 0.05, 0.8).n0);
    expect(twoProportionN(0.2, 0.03, 0.01, 0.8).n0).toBeGreaterThan(twoProportionN(0.2, 0.03, 0.05, 0.8).n0);
  });
  it('rejects impossible inputs instead of guessing', () => {
    expect(() => twoProportionN(0.02, 0.03, 0.05, 0.8)).toThrow();
    expect(() => twoProportionN(1.2, 0.03, 0.05, 0.8)).toThrow();
  });
  it('sequential monitoring inflates the maximum sample size only slightly', () => {
    expect(sequentialInflation(1, 0.05)).toBe(1);
    const f = sequentialInflation(4, 0.05);
    expect(f).toBeGreaterThan(1);
    expect(f).toBeLessThan(1.15);
  });
  it('job-level randomization applies no design effect; cluster randomization does', () => {
    const base = { baselineRate: 0.2, mdeAbs: 0.05, alpha: 0.05, power: 0.8, eligibleJobsPerWeek: 100, icc: 0.05, avgClusterSize: 20 };
    expect(planPower({ ...base, randomization: 'job' }).designEffect).toBe(1);
    const c = planPower({ ...base, randomization: 'cluster' });
    expect(c.designEffect).toBeCloseTo(1 + 19 * 0.05, 12);
    expect(c.perArmControl).toBeGreaterThan(planPower({ ...base, randomization: 'job' }).perArmControl);
  });
  it('says plainly when there is not enough volume', () => {
    const r = planPower({ baselineRate: 0.2, mdeAbs: 0.03, alpha: 0.05, power: 0.8, eligibleJobsPerWeek: 10, maxHorizonWeeks: 52 });
    expect(r.feasible).toBe(false);
    expect(r.message?.startsWith(NOT_ENOUGH_VOLUME)).toBe(true);
  });
  it('is feasible with enough volume and reports weeks', () => {
    const r = planPower({ baselineRate: 0.2, mdeAbs: 0.05, alpha: 0.05, power: 0.8, eligibleJobsPerWeek: 400 });
    expect(r.feasible).toBe(true);
    expect(r.message).toBeNull();
    expect(r.weeks).toBe(Math.ceil(r.totalJobs / 400));
  });
  it('zero volume is infeasible, not a crash', () => {
    expect(planPower({ baselineRate: 0.2, mdeAbs: 0.05, alpha: 0.05, power: 0.8, eligibleJobsPerWeek: 0 }).feasible).toBe(false);
  });
});
