// Ground-truth simulation tests (>= 1000 seeds). Heavy (~3.5 min null, ~2 min alt): set EXPERIMENT_SIM_SEEDS to shorten locally,
// EXPERIMENT_SIM_PART=null|alt|futility to run one scenario. Failures here are FINDINGS about the method — do not loosen bands to pass.
import { describe, it, expect } from 'vitest';
import { DEFAULT_SCENARIO, runScenario, type ScenarioReport } from '../../../scripts/experiments/simulate.ts';

const env = typeof process !== 'undefined' ? process.env : ({} as Record<string, string | undefined>);
const SEEDS = Number(env.EXPERIMENT_SIM_SEEDS ?? 1000);
const PART = env.EXPERIMENT_SIM_PART ?? 'all';
const want = (p: string) => PART === 'all' || PART === p;
const T = 1_800_000;

let nul: ScenarioReport | undefined;
let alt: ScenarioReport | undefined;

describe(`simulation (${SEEDS} seeds)`, () => {
  if (want('null')) {
    it('NULL: the sequential rule\'s false-positive rate stays near the nominal 5% (any of 4 looks, both directions)', () => {
      nul = runScenario(SEEDS, DEFAULT_SCENARIO, 0);
      expect(nul.rejectRate).toBeGreaterThan(0.03);
      expect(nul.rejectRate).toBeLessThan(0.075);
    }, T);
    it('NULL: the ITT estimate is unbiased and the 95% interval covers the truth within the acceptable band', () => {
      nul ??= runScenario(SEEDS, DEFAULT_SCENARIO, 0);
      expect(Math.abs(nul.meanItt - nul.truth.itt)).toBeLessThan(0.003);
      expect(nul.coverage).toBeGreaterThan(0.925);
      expect(nul.coverage).toBeLessThan(0.975);
    }, T);
    it('NULL: a naive per-protocol comparison is biased (spurious benefit) while ITT is not', () => {
      nul ??= runScenario(SEEDS, DEFAULT_SCENARIO, 0);
      expect(nul.meanNaive).toBeLessThan(-0.02);
      expect(Math.abs(nul.meanItt)).toBeLessThan(0.003);
    }, T);
    it('NULL: censored jobs never inflate success (dropping them recovers the true control rate; counting them as success does not)', () => {
      nul ??= runScenario(SEEDS, DEFAULT_SCENARIO, 0);
      expect(Math.abs(nul.meanProperControl - nul.truth.controlRate)).toBeLessThan(0.004);
      expect(nul.meanCensoredAsSuccessControl).toBeLessThan(nul.meanProperControl - 0.005);
    }, T);
    it('NULL: the platform ends as "inconclusive at planned end" in the large majority of runs', () => {
      nul ??= runScenario(SEEDS, DEFAULT_SCENARIO, 0);
      expect(nul.inconclusiveRate).toBeGreaterThan(0.9);
    }, T);
  }
  if (want('alt')) {
    it('ALTERNATIVE: power is near the planned 80%', () => {
      alt = runScenario(SEEDS, DEFAULT_SCENARIO, -DEFAULT_SCENARIO.mdeAbs);
      expect(alt.effectRate).toBeGreaterThan(0.72);
      expect(alt.effectRate).toBeLessThan(0.86);
      expect(alt.harmRate).toBe(0);
    }, T);
    it('ALTERNATIVE: ITT recovers the true (compliance-diluted) effect; per-protocol is badly biased; CACE recovers the complier effect', () => {
      alt ??= runScenario(SEEDS, DEFAULT_SCENARIO, -DEFAULT_SCENARIO.mdeAbs);
      expect(Math.abs(alt.meanItt - alt.truth.itt)).toBeLessThan(0.003);
      expect(Math.abs(alt.meanNaive - alt.truth.itt)).toBeGreaterThan(0.03);
      expect(Math.abs(alt.meanCace - alt.truth.cace)).toBeLessThan(0.006);
      expect(alt.coverage).toBeGreaterThan(0.925);
      expect(alt.coverage).toBeLessThan(0.975);
    }, T);
  }
  if (want('futility')) {
    it('NULL with a futility floor: non-binding futility stops some runs and does not inflate type-I error', () => {
      const r = runScenario(Math.min(SEEDS, 400), { ...DEFAULT_SCENARIO, futilityFloor: 0.1 }, 0);
      expect(r.futilityRate).toBeGreaterThan(0.02);
      expect(r.rejectRate).toBeLessThan(0.08);
    }, T);
  }
});
