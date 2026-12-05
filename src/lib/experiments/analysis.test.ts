import { describe, it, expect } from 'vitest';
import { adjustArmFamily, analyzeCACE, analyzeITT, decide, infoFraction, naivePerProtocol, type AnalysisRow, type DecisionPlan, type LookSnapshot } from './analysis.ts';
import { clusterRegression } from './stats.ts';

function rng(seed: number) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const mk = (arm: string, y: 0 | 1, cluster: string, extra: Partial<AnalysisRow> = {}): AnalysisRow => ({ arm, y, cluster, ...extra });

describe('analyzeITT', () => {
  it('known answer: difference in proportions on a hand-computable table', () => {
    const rows: AnalysisRow[] = [];
    for (let i = 0; i < 100; i++) rows.push(mk('control', i % 10 < 3 ? 1 : 0, `t${i % 7}`));
    for (let i = 0; i < 100; i++) rows.push(mk('treat', i % 5 === 0 ? 1 : 0, `t${i % 7}`));
    const e = analyzeITT(rows, 'control', 'treat')!;
    expect(e.rateControl).toBeCloseTo(0.3, 12);
    expect(e.rateTreat).toBeCloseTo(0.2, 12);
    expect(e.effect).toBeCloseTo(-0.1, 12);
    expect(e.z).toBeGreaterThan(0); // benefit-positive
    expect(e.ci95[0]).toBeLessThan(e.effect);
    expect(e.ci95[1]).toBeGreaterThan(e.effect);
  });
  it('closed-form CR1 equals the general sandwich regression', () => {
    const r = rng(5); const rows: AnalysisRow[] = [];
    for (let i = 0; i < 400; i++) { const c = `t${Math.floor(r() * 12)}`; const arm = r() < 0.5 ? 'control' : 'treat'; rows.push(mk(arm, r() < (arm === 'control' ? 0.3 : 0.22) + (c.length % 3) * 0.02 ? 1 : 0, c)); }
    const fast = analyzeITT(rows, 'control', 'treat', { variance: 'cr1' })!;
    const fit = clusterRegression(rows.map((x) => [1, x.arm === 'treat' ? 1 : 0]), rows.map((x) => x.y), rows.map((x) => x.cluster))!;
    expect(fast.effect).toBeCloseTo(fit.beta[1], 12);
    expect(fast.se).toBeCloseTo(fit.se[1], 12);
  });
  it('the default jackknife SE is within ~20% of CR1, and inference uses t(G-1)', () => {
    const r = rng(21); const rows: AnalysisRow[] = [];
    for (let i = 0; i < 600; i++) rows.push(mk(r() < 0.5 ? 'control' : 'treat', r() < 0.25 ? 1 : 0, `t${Math.floor(r() * 12)}`));
    const jk = analyzeITT(rows, 'control', 'treat')!, cr = analyzeITT(rows, 'control', 'treat', { variance: 'cr1' })!;
    expect(jk.effect).toBeCloseTo(cr.effect, 12);
    expect(jk.se / cr.se).toBeGreaterThan(0.85);
    expect(jk.se / cr.se).toBeLessThan(1.25);
    expect(jk.df).toBe(jk.clusters - 1);
    expect(jk.ci95[1] - jk.ci95[0]).toBeGreaterThan(2 * 1.96 * jk.se); // t quantile > normal quantile
    expect(jk.method).toContain('jackknife');
  });
  it('regression adjustment on a pre-treatment covariate keeps the estimate close and uses the adjusted path', () => {
    const r = rng(9); const rows: AnalysisRow[] = [];
    for (let i = 0; i < 2000; i++) { const x = r() < 0.5 ? 1 : 0; const arm = r() < 0.5 ? 'control' : 'treat'; const p = 0.15 + 0.2 * x - (arm === 'treat' ? 0.05 : 0); rows.push(mk(arm, r() < p ? 1 : 0, `t${Math.floor(r() * 20)}`, { covariates: [x] })); }
    const a = analyzeITT(rows, 'control', 'treat', { adjust: true })!;
    const u = analyzeITT(rows, 'control', 'treat')!;
    expect(a.method).toContain('adjusted');
    expect(Math.abs(a.effect - u.effect)).toBeLessThan(0.03);
    expect(a.se).toBeLessThan(u.se * 1.02); // adjusting for a strong covariate does not hurt precision
  });
  it('returns null when the data carry no variance information (identical clusters) instead of a zero-width interval', () => {
    const rows: AnalysisRow[] = [];
    for (let i = 0; i < 100; i++) rows.push(mk('control', i % 10 < 3 ? 1 : 0, `t${Math.floor(i / 10)}`)); // every technician: 3 of 10
    for (let i = 0; i < 100; i++) rows.push(mk('treat', i % 5 === 0 ? 1 : 0, `t${Math.floor(i / 10)}`)); // every technician: 2 of 10
    expect(analyzeITT(rows, 'control', 'treat')).toBeNull();
  });
  it('returns null (no estimate) instead of inventing one for degenerate data', () => {
    expect(analyzeITT([mk('control', 1, 'a'), mk('treat', 0, 'a')], 'control', 'treat')).toBeNull();
    expect(analyzeITT([mk('control', 1, 'a'), mk('control', 0, 'a'), mk('treat', 0, 'a'), mk('treat', 1, 'a')], 'control', 'treat')).toBeNull(); // one cluster
  });
  it('ignores arms that are not part of the contrast', () => {
    const rows = [...Array.from({ length: 40 }, (_, i) => mk('control', i < 10 ? 1 : 0, `t${i % 5}`)), ...Array.from({ length: 40 }, (_, i) => mk('treat', i < 8 ? 1 : 0, `t${i % 5}`)), ...Array.from({ length: 40 }, () => mk('other', 1, 't1'))];
    expect(analyzeITT(rows, 'control', 'treat')!.nControl).toBe(40);
  });
});

describe('compliance-aware secondary analysis', () => {
  it('equals ITT when everyone complies', () => {
    const r = rng(3); const rows: AnalysisRow[] = [];
    for (let i = 0; i < 1000; i++) { const arm = r() < 0.5 ? 'control' : 'treat'; rows.push(mk(arm, r() < (arm === 'control' ? 0.3 : 0.2) ? 1 : 0, `t${i % 15}`)); }
    const itt = analyzeITT(rows, 'control', 'treat')!, cace = analyzeCACE(rows, 'control', 'treat')!;
    expect(cace.effect).toBeCloseTo(itt.effect, 9);
    expect(cace.firstStage).toBeCloseTo(1, 9);
    expect(cace.method.startsWith('SECONDARY')).toBe(true);
  });
  it('rescales the ITT by the first stage (Wald) and flags a weak instrument', () => {
    const rows: AnalysisRow[] = [];
    for (let i = 0; i < 400; i++) rows.push(mk('control', i < 120 ? 1 : 0, `t${i % 10}`));
    for (let i = 0; i < 400; i++) rows.push(mk('treat', i < 80 ? 1 : 0, `t${i % 10}`, { received: Math.floor(i / 10) % 2 === 0 ? 'treat' : 'control' })); // compliance spread INSIDE every technician // 50% comply
    const c = analyzeCACE(rows, 'control', 'treat')!;
    expect(c.firstStage).toBeCloseTo(0.5, 9);
    expect(c.effect).toBeCloseTo(-0.1 / 0.5, 9); // ITT = 0.20 - 0.30 = -0.10; first stage 0.5
    expect(c.weakInstrument).toBe(false);
    const weak = rows.map((x, i) => (x.arm === 'treat' ? { ...x, received: i % 20 === 0 ? 'treat' : 'control' } : x));
    expect(analyzeCACE(weak, 'control', 'treat')!.weakInstrument).toBe(true);
  });
  it('a naive per-protocol comparison is biased when overrides depend on difficulty; ITT is not', () => {
    const r = rng(11); const rows: AnalysisRow[] = [];
    for (let i = 0; i < 60000; i++) {
      const hard = r() < 0.5; const arm = r() < 0.5 ? 'control' : 'treat';
      const override = arm === 'treat' && r() < (hard ? 0.6 : 0.1);
      const received = arm === 'treat' && !override ? 'treat' : 'control';
      const p = (hard ? 0.35 : 0.1) - (received === 'treat' ? 0 : 0); // NULL effect: procedure does nothing
      rows.push(mk(arm, r() < p ? 1 : 0, `t${i % 30}`, { received }));
    }
    expect(Math.abs(analyzeITT(rows, 'control', 'treat')!.effect)).toBeLessThan(0.01);
    expect(naivePerProtocol(rows, 'control', 'treat')!.effect).toBeLessThan(-0.03);
  });
});

const PLAN: DecisionPlan = { alpha: 0.05, power: 0.8, plannedPerArm: 1000, futilityConditionalPower: 0.1, minClusters: 10, minPerArmAtLook: 100 };
const look = (t: number, z: number, o: Partial<LookSnapshot> = {}): LookSnapshot => ({ t, z, clusters: 30, nMinArm: Math.round(t * 1000), ...o });

describe('decide (pre-registered sequential rule)', () => {
  it('no looks => continue and NOT a decision', () => {
    const d = decide(PLAN, [], false);
    expect(d.state).toBe('continue');
    expect(d.isDecision).toBe(false);
  });
  it('an unremarkable interim stays "continue" and is not a decision', () => {
    const d = decide(PLAN, [look(0.25, 0.4), look(0.5, 0.9)], false);
    expect(d.state).toBe('continue');
    expect(d.isDecision).toBe(false);
  });
  it('a non-significant result at the planned end is INCONCLUSIVE, never a recommendation', () => {
    const d = decide(PLAN, [look(0.25, 0.2), look(0.5, 0.8), look(0.75, 1.1), look(1, 1.5)], true);
    expect(d.state).toBe('inconclusive_planned_end');
    expect(d.isDecision).toBe(true);
  });
  it('crossing the early boundary stops for effect; the same Z early is stricter than at the end', () => {
    expect(decide(PLAN, [look(0.25, 2.5)], false).state).toBe('continue'); // 2.5 < 3.92 at t = .25
    expect(decide(PLAN, [look(0.25, 4.2)], false).state).toBe('stop_effect');
    expect(decide(PLAN, [look(0.25, 0.2), look(0.5, 0.8), look(0.75, 1.1), look(1, 2.2)], true).state).toBe('stop_effect');
  });
  it('a strongly negative Z stops for harm', () => {
    expect(decide(PLAN, [look(0.5, -3.5)], false).state).toBe('stop_harm');
  });
  it('futility fires only when conditional power is below the pre-registered floor', () => {
    const d = decide(PLAN, [look(0.5, -0.6)], false);
    expect(d.state).toBe('stop_futility');
    expect(d.conditionalPower!).toBeLessThan(PLAN.futilityConditionalPower);
    expect(decide({ ...PLAN, futilityConditionalPower: 0 }, [look(0.5, -0.6)], false).state).toBe('continue');
  });
  it('the first stopping rule wins: later data cannot overturn an earlier decision', () => {
    const d = decide(PLAN, [look(0.25, 4.5), look(0.5, -3)], false);
    expect(d.state).toBe('stop_effect');
    expect(d.lookIndex).toBe(0);
  });
  it('too few clusters or too small a sample can never produce an effect/harm/futility call', () => {
    expect(decide(PLAN, [look(0.25, 5, { clusters: 3 })], false).state).toBe('continue');
    expect(decide(PLAN, [look(0.25, 5, { nMinArm: 20 })], false).state).toBe('continue');
    const end = decide(PLAN, [look(1, 5, { clusters: 3 })], true);
    expect(end.state).toBe('inconclusive_planned_end');
    expect(end.reasons.join(' ')).toContain('minimum');
  });
  it('infoFraction is clamped to [0,1]', () => {
    expect(infoFraction(5000, PLAN)).toBe(1);
    expect(infoFraction(-1, PLAN)).toBe(0);
  });
});

describe('multiple arms', () => {
  it('Holm-adjusts the family of arm-vs-control p-values', () => {
    expect(adjustArmFamily({ a: 0.01, b: 0.04, c: 0.03 })).toEqual({ a: 0.03, b: 0.06, c: 0.06 });
  });
});
