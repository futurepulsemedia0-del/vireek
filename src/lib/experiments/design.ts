// Power & feasibility — PURE. Baseline rates must come from the tenant's own history (never marketing numbers).
import { normalInv, obfBoundaries } from './stats.ts';

export interface PowerInput {
  /** Baseline event rate in the control arm, in (0,1). */
  baselineRate: number;
  /** Minimum detectable ABSOLUTE reduction (e.g. 0.03). */
  mdeAbs: number;
  alpha: number; // two-sided
  power: number;
  /** Share of eligible jobs allocated to the treatment arm, in (0,1). 0.5 = equal allocation. */
  treatShare?: number;
  /**
   * 'job' (default): jobs are randomized individually, so arms are balanced WITHIN each technician and between-technician
   * variance cancels from the contrast; no design effect is applied (checked by simulation, see METHOD.md).
   * 'cluster': whole technician-weeks are randomized; the design effect 1+(m-1)*icc applies.
   */
  randomization?: 'job' | 'cluster';
  /** Intra-technician correlation of the outcome (only used when randomization = 'cluster'). */
  icc?: number;
  /** Average number of enrolled jobs per technician per arm over the whole study (cluster size m). */
  avgClusterSize?: number;
  /** Jobs that are eligible AND not hard-excluded per week. */
  eligibleJobsPerWeek: number;
  /** Share of eligible jobs lost to overrides/exclusions/censoring that will NOT be analysable (0..1). */
  lossShare?: number;
  /** Number of pre-registered looks (1 = fixed design). Inflates N by the O'Brien–Fleming-type factor. */
  looks?: number;
  /** Reasonable horizon in weeks beyond which the UI says "not enough volume". */
  maxHorizonWeeks?: number;
}

export interface PowerResult {
  perArmControl: number;
  perArmTreat: number;
  totalJobs: number;
  designEffect: number;
  sequentialInflation: number;
  weeks: number;
  feasible: boolean;
  message: string | null;
}

export const NOT_ENOUGH_VOLUME = 'Not enough volume to learn this reliably';

/** Classic two-proportion sample size (unpooled variance), control arm n0 with n1 = ratio * n0. */
export function twoProportionN(p0: number, mdeAbs: number, alpha: number, power: number, ratio = 1): { n0: number; n1: number } {
  const p1 = p0 - mdeAbs;
  if (!(p0 > 0 && p0 < 1) || !(p1 > 0 && p1 < 1) || !(mdeAbs > 0)) throw new RangeError('baselineRate and mdeAbs must give rates inside (0,1)');
  const za = normalInv(1 - alpha / 2);
  const zb = normalInv(power);
  const n0 = ((za + zb) ** 2 * (p0 * (1 - p0) + (p1 * (1 - p1)) / ratio)) / (mdeAbs * mdeAbs);
  return { n0, n1: n0 * ratio };
}

/** Inflation of the maximum sample size needed by equally-spaced OBF-spending looks, vs a fixed design. */
export function sequentialInflation(looks: number, alpha: number): number {
  if (looks <= 1) return 1;
  const ts = Array.from({ length: looks }, (_, i) => (i + 1) / looks);
  const cK = obfBoundaries(ts, alpha).at(-1)!;
  // First-order: the final look must reach a slightly larger Z; (cK / z_{alpha/2})^2 is the standard approximation.
  return (cK / normalInv(1 - alpha / 2)) ** 2;
}

export function planPower(input: PowerInput): PowerResult {
  const share = input.treatShare ?? 0.5;
  if (!(share > 0 && share < 1)) throw new RangeError('treatShare must be in (0,1)');
  const ratio = share / (1 - share);
  const { n0 } = twoProportionN(input.baselineRate, input.mdeAbs, input.alpha, input.power, ratio);
  const m = Math.max(1, input.avgClusterSize ?? 1);
  const deff = input.randomization === 'cluster' ? 1 + (m - 1) * Math.max(0, input.icc ?? 0) : 1;
  const seq = sequentialInflation(input.looks ?? 1, input.alpha);
  const loss = Math.min(0.95, Math.max(0, input.lossShare ?? 0));
  const adj = (deff * seq) / (1 - loss);
  const perArmControl = Math.ceil(n0 * adj);
  const perArmTreat = Math.ceil(n0 * ratio * adj);
  const totalJobs = perArmControl + perArmTreat;
  const weeks = input.eligibleJobsPerWeek > 0 ? Math.ceil(totalJobs / input.eligibleJobsPerWeek) : Infinity;
  const horizon = input.maxHorizonWeeks ?? 52;
  const feasible = Number.isFinite(weeks) && weeks <= horizon;
  return {
    perArmControl,
    perArmTreat,
    totalJobs,
    designEffect: deff,
    sequentialInflation: seq,
    weeks,
    feasible,
    message: feasible ? null : `${NOT_ENOUGH_VOLUME}. Consider not running it, or joining a pooled experiment.`,
  };
}
