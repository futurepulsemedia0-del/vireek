import { describe, it, expect } from 'vitest';
import { clusterRegression, conditionalPower, erfc, holmAdjust, invert, normalCdf, normalEquivalent, normalInv, obfBoundaries, obfSpent, randomEffects, tCdf, tQuantile, tTwoSidedP } from './stats.ts';

describe('normal distribution', () => {
  it('matches known values', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 12);
    expect(normalCdf(1.959963984540054)).toBeCloseTo(0.975, 12);
    expect(normalInv(0.975)).toBeCloseTo(1.959963984540054, 10);
    expect(normalInv(0.8)).toBeCloseTo(0.8416212335729143, 10);
    expect(normalCdf(-5)).toBeCloseTo(2.866515718791939e-7, 15);
  });
  it('inverse is the inverse, including the tails', () => {
    for (const p of [1e-9, 1e-4, 0.01, 0.3, 0.5, 0.9, 0.999999]) expect(normalCdf(normalInv(p))).toBeCloseTo(p, 10);
  });
  it('erfc is continuous across the series/continued-fraction switch', () => {
    expect(Math.abs(erfc(2.4999999) - erfc(2.5000001))).toBeLessThan(1e-9);
  });
});

describe('group-sequential boundaries (Lan–DeMets O\'Brien–Fleming-type spending)', () => {
  it('a single look is the fixed-sample critical value', () => {
    expect(obfBoundaries([1], 0.05)[0]).toBeCloseTo(1.959963985, 6);
  });
  it('the first boundary equals z_{alpha/2}/sqrt(t) by construction of the spending function', () => {
    const c = obfBoundaries([0.25, 0.5, 0.75, 1], 0.05);
    expect(c[0]).toBeCloseTo(1.959963985 / 0.5, 5);
  });
  it('boundaries decrease and the final one is only slightly above the fixed-sample value', () => {
    const c = obfBoundaries([0.25, 0.5, 0.75, 1], 0.05);
    for (let k = 1; k < c.length; k++) expect(c[k]).toBeLessThan(c[k - 1]);
    expect(c[3]).toBeGreaterThan(1.96);
    expect(c[3]).toBeLessThan(2.1);
  });
  it('spends exactly alpha in total and is monotone', () => {
    expect(obfSpent(1, 0.05)).toBe(0.05);
    expect(obfSpent(0.5, 0.05)).toBeLessThan(obfSpent(0.75, 0.05));
  });
  it('overall type-I error of the boundaries is alpha (independent Monte Carlo, canonical joint law)', () => {
    let s = 987654321;
    const u = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s + 0.5) / 4294967296; };
    const nrm = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
    const ts = [0.3, 0.55, 0.9, 1];
    const c = obfBoundaries(ts, 0.05);
    let rej = 0; const N = 120000;
    for (let i = 0; i < N; i++) {
      let S = 0, prev = 0;
      for (let k = 0; k < ts.length; k++) { S += Math.sqrt(ts[k] - prev) * nrm(); prev = ts[k]; if (Math.abs(S / Math.sqrt(ts[k])) >= c[k]) { rej++; break; } }
    }
    expect(Math.abs(rej / N - 0.05)).toBeLessThan(0.004);
  });
  it('conditional power is 1/0 at the end and increases with the current Z', () => {
    expect(conditionalPower(2.5, 1, 2.04, 2.8)).toBe(1);
    expect(conditionalPower(1.0, 1, 2.04, 2.8)).toBe(0);
    expect(conditionalPower(0.5, 0.5, 2.04, 2.8)).toBeLessThan(conditionalPower(1.5, 0.5, 2.04, 2.8));
  });
});

describe('multiplicity and meta-analysis', () => {
  it('Holm step-down known answer', () => {
    expect(holmAdjust([0.01, 0.04, 0.03])).toEqual([0.03, 0.06, 0.06]);
    expect(holmAdjust([0.5])).toEqual([0.5]);
  });
  it('random effects: identical studies give tau2 = 0 and the common estimate', () => {
    const r = randomEffects([{ est: -0.04, se: 0.01 }, { est: -0.04, se: 0.01 }, { est: -0.04, se: 0.01 }])!;
    expect(r.tau2).toBe(0);
    expect(r.pooled).toBeCloseTo(-0.04, 12);
    expect(r.i2).toBe(0);
  });
  it('random effects: heterogeneity gives tau2 > 0 and a wider interval than fixed effect', () => {
    const r = randomEffects([{ est: -0.1, se: 0.02 }, { est: 0.02, se: 0.02 }, { est: -0.05, se: 0.02 }, { est: 0.05, se: 0.02 }])!;
    expect(r.tau2).toBeGreaterThan(0);
    expect(r.i2).toBeGreaterThan(0.5);
    expect(r.ci[1] - r.ci[0]).toBeGreaterThan(2 * 1.96 * 0.01);
  });
  it('random effects refuses degenerate input', () => {
    expect(randomEffects([{ est: 1, se: 0.1 }])).toBeNull();
    expect(randomEffects([{ est: 1, se: 0 }, { est: 1, se: 1 }])).toBeNull();
  });
});

describe('linear algebra / cluster regression', () => {
  it('inverts a matrix and rejects a singular one', () => {
    const inv = invert([[2, 0], [0, 4]])!;
    expect(inv[0][0]).toBeCloseTo(0.5, 12);
    expect(invert([[1, 2], [2, 4]])).toBeNull();
  });
  it('OLS recovers a known line exactly and needs >= 2 clusters', () => {
    const X = [[1, 0], [1, 1], [1, 2], [1, 3]];
    const y = [1, 3, 5, 7];
    const fit = clusterRegression(X, y, ['a', 'a', 'b', 'b'])!;
    expect(fit.beta[0]).toBeCloseTo(1, 10);
    expect(fit.beta[1]).toBeCloseTo(2, 10);
    expect(clusterRegression(X, y, ['a', 'a', 'a', 'a'])).toBeNull();
  });
});

describe('Student t', () => {
  it('matches textbook critical values', () => {
    expect(tQuantile(0.975, 29)).toBeCloseTo(2.045230, 4);
    expect(tQuantile(0.975, 10)).toBeCloseTo(2.228139, 4);
    expect(tQuantile(0.975, 1)).toBeCloseTo(12.7062, 3);
    expect(tQuantile(0.975, 1e4)).toBeCloseTo(1.96, 2);
  });
  it('cdf/p-value are consistent and symmetric', () => {
    expect(tCdf(0, 7)).toBeCloseTo(0.5, 12);
    expect(tTwoSidedP(2.228139, 10)).toBeCloseTo(0.05, 5);
    expect(tCdf(-1.3, 12) + tCdf(1.3, 12)).toBeCloseTo(1, 12);
  });
  it('normalEquivalent keeps the tail probability and is more demanding than z for small G', () => {
    expect(normalEquivalent(2.045230, 29)).toBeCloseTo(1.959964, 3);
    expect(normalEquivalent(2.5, 10)).toBeLessThan(2.5);
    expect(normalEquivalent(-2.5, 10)).toBeGreaterThan(-2.5);
    expect(normalEquivalent(0, 5)).toBeCloseTo(0, 12);
  });
});
