// Estimation & sequential decisions — PURE.
// Sign convention: the event is BAD (repeat visit). effect = rate(treatment) - rate(control); a NEGATIVE effect is a
// benefit. The sequential statistic z is BENEFIT-positive: z = -effect / se.
import { clusterRegression, conditionalPower, normalEquivalent, normalInv, obfBoundaries, holmAdjust, tQuantile, tTwoSidedP } from './stats.ts';

export interface AnalysisRow {
  /** Arm assigned by the randomizer (the ITT grouping). */
  arm: string;
  /** Arm whose procedure was actually performed (differs from `arm` after an override). Defaults to `arm`. */
  received?: string;
  y: 0 | 1;
  /** Pseudonymous technician id (cluster for the robust SE). Never shown in any UI. */
  cluster: string;
  /** Pre-treatment covariates ONLY (e.g. stratum dummies, job-type dummies). */
  covariates?: number[];
}

export interface Effect {
  nControl: number;
  nTreat: number;
  rateControl: number;
  rateTreat: number;
  /** rate(treat) - rate(control). */
  effect: number;
  se: number;
  ci95: [number, number];
  /** Benefit-positive statistic on the NORMAL scale (t statistic with G-1 df mapped to the same tail probability). */
  z: number;
  /** Degrees of freedom used for the t reference distribution (clusters - 1). */
  df: number;
  /** Two-sided t(G-1) p-value for effect != 0 (NOT a sequential decision). */
  p: number;
  clusters: number;
  method: string;
}

function finish(core: { nControl: number; nTreat: number; rateControl: number; rateTreat: number; effect: number; se: number; clusters: number; method: string }): Effect {
  const df = Math.max(1, core.clusters - 1);
  const q = tQuantile(0.975, df);
  const t = core.effect / core.se;
  return { ...core, ci95: [core.effect - q * core.se, core.effect + q * core.se], z: normalEquivalent(-t, df), df, p: tTwoSidedP(t, df) };
}

const split = (rows: AnalysisRow[], control: string, treat: string) =>
  rows.filter((r) => r.arm === control || r.arm === treat);

function summarize(rows: AnalysisRow[], by: (r: AnalysisRow) => string, control: string, treat: string) {
  let nc = 0, nt = 0, yc = 0, yt = 0;
  for (const r of rows) {
    if (by(r) === control) { nc++; yc += r.y; } else if (by(r) === treat) { nt++; yt += r.y; }
  }
  return { nc, nt, rc: nc ? yc / nc : NaN, rt: nt ? yt / nt : NaN };
}

/** Primary: intention-to-treat difference in event proportions, cluster-robust by technician (CR1). */
export function analyzeITT(all: AnalysisRow[], control: string, treat: string, opts: { adjust?: boolean; variance?: 'jackknife' | 'cr1' } = {}): Effect | null {
  const rows = split(all, control, treat);
  const s = summarize(rows, (r) => r.arm, control, treat);
  if (s.nc < 2 || s.nt < 2) return null;
  const adjust = !!opts.adjust && rows.every((r) => r.covariates && r.covariates.length === rows[0].covariates!.length) && (rows[0].covariates?.length ?? 0) > 0;
  if (!adjust) return fastTwoArm(rows, s, control, treat, opts.variance);
  const X = rows.map((r) => [1, r.arm === treat ? 1 : 0, ...(adjust ? r.covariates! : [])]);
  const fit = clusterRegression(X, rows.map((r) => r.y), rows.map((r) => r.cluster));
  if (!fit || !(fit.se[1] > 0)) return null;
  return finish({
    nControl: s.nc, nTreat: s.nt, rateControl: s.rc, rateTreat: s.rt, effect: fit.beta[1], se: fit.se[1], clusters: fit.clusters,
    method: 'ITT, regression-adjusted, CR1 by technician, t(G-1)',
  });
}

/**
 * Saturated two-arm model y ~ 1 + arm from per-technician sums, O(n).
 *  - 'jackknife' (DEFAULT, CR3-type): leave-one-technician-out; SE^2 = (G-1)/G * sum_g (theta_(-g) - mean)^2. Less
 *    optimistic than CR1 with few clusters; combined with t(G-1) inference it was calibrated by simulation (METHOD.md).
 *  - 'cr1': closed form of the Stata CR1 sandwich, G/(G-1)*(n-1)/(n-2)*sum_g (e_gT/nT - e_gC/nC)^2 (identical to
 *    clusterRegression; kept for cross-checking).
 */
function fastTwoArm(rows: AnalysisRow[], s: { nc: number; nt: number; rc: number; rt: number }, control: string, treat: string, variance: 'jackknife' | 'cr1' = 'jackknife'): Effect | null {
  const per = new Map<string, { nc: number; nt: number; yc: number; yt: number }>();
  for (const r of rows) {
    const e = per.get(r.cluster) ?? { nc: 0, nt: 0, yc: 0, yt: 0 };
    if (r.arm === treat) { e.nt++; e.yt += r.y; } else { e.nc++; e.yc += r.y; }
    per.set(r.cluster, e);
  }
  const G = per.size;
  if (G < 2) return null;
  const effect = s.rt - s.rc;
  const n = s.nc + s.nt;
  let se: number;
  if (variance === 'cr1') {
    let ss = 0;
    for (const e of per.values()) ss += ((e.yt - e.nt * s.rt) / s.nt - (e.yc - e.nc * s.rc) / s.nc) ** 2;
    se = Math.sqrt((G / (G - 1)) * ((n - 1) / (n - 2)) * ss);
  } else {
    const YT = s.rt * s.nt, YC = s.rc * s.nc;
    const th: number[] = [];
    for (const e of per.values()) {
      const nt = s.nt - e.nt, nc = s.nc - e.nc;
      if (nt < 1 || nc < 1) return null; // one technician holds a whole arm: no honest leave-one-out
      th.push((YT - e.yt) / nt - (YC - e.yc) / nc);
    }
    const m = th.reduce((x, y) => x + y, 0) / G;
    se = Math.sqrt(((G - 1) / G) * th.reduce((x, y) => x + (y - m) ** 2, 0));
  }
  if (!(se > 0)) return null;
  return finish({ nControl: s.nc, nTreat: s.nt, rateControl: s.rc, rateTreat: s.rt, effect, se, clusters: G, method: variance === 'cr1' ? 'ITT difference, CR1 by technician, t(G-1)' : 'ITT difference, cluster jackknife (CR3) by technician, t(G-1)' });
}

export interface CaceResult extends Effect {
  /** Share of assigned-treatment jobs that received the treatment minus share of control that did (first stage). */
  firstStage: number;
  weakInstrument: boolean;
}

/**
 * SECONDARY (labelled so in every UI): complier average causal effect by IV, assignment as the instrument.
 * Assumes monotonicity and the exclusion restriction (assignment affects outcomes only through the procedure done).
 */
export function analyzeCACE(all: AnalysisRow[], control: string, treat: string): CaceResult | null {
  const rows = split(all, control, treat);
  const s = summarize(rows, (r) => r.arm, control, treat);
  if (s.nc < 2 || s.nt < 2) return null;
  const d = rows.map((r) => ((r.received ?? r.arm) === treat ? 1 : 0));
  const Z = rows.map((r) => [1, r.arm === treat ? 1 : 0]);
  const X = rows.map((_, i) => [1, d[i]]);
  const y = rows.map((r) => r.y);
  const cl = rows.map((r) => r.cluster);
  const first = clusterRegression(Z, d, cl);
  const iv = clusterRegression(X, y, cl, Z);
  if (!first || !iv || !(iv.se[1] > 0)) return null;
  const fsT = first.se[1] > 0 ? first.beta[1] / first.se[1] : first.beta[1] !== 0 ? Infinity : 0;
  return {
    ...finish({ nControl: s.nc, nTreat: s.nt, rateControl: s.rc, rateTreat: s.rt, effect: iv.beta[1], se: iv.se[1], clusters: iv.clusters, method: 'SECONDARY: IV / complier effect (assignment as instrument), CR1, t(G-1)' }),
    firstStage: first.beta[1],
    weakInstrument: !(first.beta[1] >= 0.1) || !(fsT * fsT >= 10),
  };
}

/** Naive per-protocol comparison by procedure actually received. BIASED under non-random overrides; for demonstrations only. */
export function naivePerProtocol(all: AnalysisRow[], control: string, treat: string): { effect: number } | null {
  const s = summarize(all, (r) => r.received ?? r.arm, control, treat);
  return s.nc && s.nt ? { effect: s.rt - s.rc } : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Pre-registered sequential decision rule
// ---------------------------------------------------------------------------------------------------------------

export type DecisionState = 'continue' | 'stop_futility' | 'stop_harm' | 'stop_effect' | 'inconclusive_planned_end';

/** Every threshold here comes from the pre-registration; the library has NO defaults for them. */
export interface DecisionPlan {
  alpha: number;
  power: number;
  /** Planned analysable jobs in the SMALLER arm (already inflated for clustering/sequential/loss). Information t = n/this. */
  plannedPerArm: number;
  /** Stop for futility when conditional power under the planned alternative drops below this (PLACEHOLDER from owner). */
  futilityConditionalPower: number;
  minClusters: number;
  minPerArmAtLook: number;
}

export interface LookSnapshot {
  /** Information fraction in (0,1]; use infoFraction(). */
  t: number;
  z: number;
  clusters: number;
  nMinArm: number;
}

export interface Decision {
  state: DecisionState;
  lookIndex: number;
  boundary: number | null;
  conditionalPower: number | null;
  /** false => this is only an interim estimate and the UI must say "interim, not a decision". */
  isDecision: boolean;
  reasons: string[];
}

export const infoFraction = (nMinArm: number, plan: Pick<DecisionPlan, 'plannedPerArm'>) => Math.min(1, Math.max(0, nMinArm / plan.plannedPerArm));

/**
 * Evaluates the stored sequence of pre-registered looks IN ORDER; the first stopping rule that fires wins, so later
 * peeking can never overturn an earlier decision. `atPlannedEnd` closes the study at the final look.
 */
export function decide(plan: DecisionPlan, looks: LookSnapshot[], atPlannedEnd: boolean): Decision {
  const ts = looks.map((l) => l.t);
  if (looks.length === 0) return { state: 'continue', lookIndex: -1, boundary: null, conditionalPower: null, isDecision: false, reasons: ['no look reached'] };
  const lastT = Math.min(1, ts[ts.length - 1]);
  const bounds = obfBoundaries(ts.map((t) => Math.min(1, t)), plan.alpha);
  const theta = normalInv(1 - plan.alpha / 2) + normalInv(plan.power);
  const cFinal = obfBoundaries([1], plan.alpha)[0];
  for (let k = 0; k < looks.length; k++) {
    const L = looks[k];
    const c = bounds[k];
    const enough = L.clusters >= plan.minClusters && L.nMinArm >= plan.minPerArmAtLook;
    const final = L.t >= 1 || (atPlannedEnd && k === looks.length - 1);
    if (enough && L.z >= c) return { state: 'stop_effect', lookIndex: k, boundary: c, conditionalPower: null, isDecision: true, reasons: [`z ${L.z.toFixed(3)} >= boundary ${c.toFixed(3)}`] };
    if (enough && L.z <= -c) return { state: 'stop_harm', lookIndex: k, boundary: c, conditionalPower: null, isDecision: true, reasons: [`z ${L.z.toFixed(3)} <= -${c.toFixed(3)} (treatment arm worse)`] };
    if (final) {
      const reasons = ['planned end reached without crossing a boundary'];
      if (!enough) reasons.push('minimum clusters / sample per arm not reached');
      return { state: 'inconclusive_planned_end', lookIndex: k, boundary: c, conditionalPower: null, isDecision: true, reasons };
    }
    const cp = conditionalPower(L.z, L.t, cFinal, theta);
    if (enough && cp < plan.futilityConditionalPower) {
      return { state: 'stop_futility', lookIndex: k, boundary: c, conditionalPower: cp, isDecision: true, reasons: [`conditional power ${(cp * 100).toFixed(1)}% < pre-registered floor`] };
    }
  }
  const k = looks.length - 1;
  return { state: 'continue', lookIndex: k, boundary: bounds[k], conditionalPower: conditionalPower(looks[k].z, lastT, cFinal, theta), isDecision: false, reasons: ['no stopping rule met'] };
}

/** Several arms vs one control (each analysed as a two-arm contrast): Holm-adjusted p-values for the family. */
export function adjustArmFamily(pByArm: Record<string, number>): Record<string, number> {
  const keys = Object.keys(pByArm);
  const adj = holmAdjust(keys.map((k) => pByArm[k]));
  return Object.fromEntries(keys.map((k, i) => [k, adj[i]]));
}
