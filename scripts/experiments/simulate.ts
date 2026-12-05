// Ground-truth simulation harness for field experiments. Seeded, no network, no clock.
// Usage:  node --experimental-strip-types scripts/experiments/simulate.ts [seeds=1000]
//
// Data-generating process: technicians with random effects (clustering), heterogeneous job difficulty x, a treatment
// effect on the logit scale, NON-RANDOM overrides (harder jobs are overridden more often => naive per-protocol is
// confounded), non-informative drop-out, and right-censoring of the most recent jobs at every look.
// Assignment goes through the REAL assignExperiment() engine; analysis through the REAL estimators and decide().
import { assignExperiment, type ExperimentConfig, type JobFacts } from '../../supabase/functions/_shared/experiments/assign.ts';
import { analyzeCACE, analyzeITT, decide, infoFraction, naivePerProtocol, type AnalysisRow, type DecisionPlan, type LookSnapshot } from '../../src/lib/experiments/analysis.ts';
import { planPower } from '../../src/lib/experiments/design.ts';

export function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const sigmoid = (v: number) => 1 / (1 + Math.exp(-v));
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

export interface Scenario {
  technicians: number;
  /** Latent-scale SD of the technician effect. */
  sdTech: number;
  gammaDifficulty: number;
  overrideIntercept: number;
  overrideSlope: number;
  dropout: number;
  /** Share of the study's jobs that is too recent to have an observed outcome at any analysis. */
  censorLag: number;
  baseline: number; // target marginal control rate
  mdeAbs: number; // target ITT absolute reduction under the alternative
  alpha: number;
  power: number;
  looks: number[];
  futilityFloor: number;
}

export const DEFAULT_SCENARIO: Scenario = {
  technicians: 30, sdTech: 0.45, gammaDifficulty: 0.8, overrideIntercept: -1.4, overrideSlope: 0.9,
  dropout: 0.03, censorLag: 0.04, baseline: 0.2, mdeAbs: 0.05, alpha: 0.05, power: 0.8,
  looks: [0.25, 0.5, 0.75, 1], futilityFloor: 0,
};

/** Common-random-number population used to calibrate parameters and compute TRUE estimands analytically. */
function population(s: Scenario, M = 120_000) {
  const r = mulberry32(777);
  // Many pseudo-technicians => the truth is the EXPECTATION over random technician effects (what every seed samples from).
  const K = 3000;
  const tech = Array.from({ length: K }, () => s.sdTech * normal(r));
  const x: number[] = [], u: number[] = [];
  for (let i = 0; i < M; i++) { x.push(normal(r)); u.push(tech[Math.floor(r() * K)]); }
  return { x, u, M };
}

export interface Truth { b0: number; tau: number; itt: number; cace: number; icc: number; controlRate: number }

export function calibrate(s: Scenario, targetItt: number): Truth {
  const pop = population(s, 400_000);
  const q = pop.x.map((x) => sigmoid(s.overrideIntercept + s.overrideSlope * x));
  const meanP = (b0: number, tau: number, treated: 0 | 1) => {
    let t = 0;
    for (let i = 0; i < pop.M; i++) t += sigmoid(b0 + pop.u[i] + s.gammaDifficulty * pop.x[i] + (treated ? tau : 0));
    return t / pop.M;
  };
  let lo = -5, hi = 1;
  for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (meanP(mid, 0, 0) > s.baseline) hi = mid; else lo = mid; }
  const b0 = (lo + hi) / 2;
  const itt = (tau: number) => {
    let t = 0;
    for (let i = 0; i < pop.M; i++) {
      const p0 = sigmoid(b0 + pop.u[i] + s.gammaDifficulty * pop.x[i]);
      const p1 = sigmoid(b0 + pop.u[i] + s.gammaDifficulty * pop.x[i] + tau);
      t += (1 - q[i]) * (p1 - p0);
    }
    return t / pop.M;
  };
  let tau = 0;
  if (targetItt !== 0) {
    let a = -3, b = 0;
    for (let k = 0; k < 60; k++) { const mid = (a + b) / 2; if (itt(mid) > targetItt) b = mid; else a = mid; }
    tau = (a + b) / 2;
  }
  let num = 0, den = 0;
  for (let i = 0; i < pop.M; i++) {
    const p0 = sigmoid(b0 + pop.u[i] + s.gammaDifficulty * pop.x[i]);
    const p1 = sigmoid(b0 + pop.u[i] + s.gammaDifficulty * pop.x[i] + tau);
    num += (1 - q[i]) * (p1 - p0); den += 1 - q[i];
  }
  const pbar = meanP(b0, 0, 0);
  const byTech = new Map<number, { s: number; n: number }>();
  for (let i = 0; i < pop.M; i++) { const key = pop.u[i]; const e = byTech.get(key) ?? { s: 0, n: 0 }; e.s += sigmoid(b0 + key + s.gammaDifficulty * pop.x[i]); e.n++; byTech.set(key, e); }
  let varB = 0; for (const e of byTech.values()) varB += (e.n / pop.M) * (e.s / e.n - pbar) ** 2;
  return { b0, tau, itt: itt(tau), cace: num / den, icc: varB / (pbar * (1 - pbar)), controlRate: pbar };
}

const CFG = (): ExperimentConfig => ({
  id: 'exp-sim', status: 'running', killSwitch: false, clusterByTechnicianWeek: false, stratifyByTechnician: false,
  eligibility: { serviceTypes: ['hvac_repair'] },
  attestation: { by: 'sim', at: '2026-01-01T00:00:00Z', textVersion: 'v1' },
  arms: [
    { id: 'control', isControl: true, p: 0.5, procedureId: 'std', procedureVersion: 1, safetyClass: 'randomizable', requiredByRegulation: false, omitsRequiredStep: false },
    { id: 'treat', isControl: false, p: 0.5, procedureId: 'alt', procedureVersion: 1, safetyClass: 'randomizable', requiredByRegulation: false, omitsRequiredStep: false },
  ],
});

const jobFacts = (i: number, tech: string): JobFacts => ({
  jobId: `j${i}`, serviceType: 'hvac_repair', tags: [], text: null, isEmergency: false, isVip: false, slaCritical: false,
  safetyReasons: [], safetyScreen: 'ok', technicianPseudoId: tech, isoWeek: null,
});

export interface SeedResult {
  decision: string; lookIndex: number; final: ReturnType<typeof analyzeITT>; cace: ReturnType<typeof analyzeCACE>;
  naive: number | null; controlRateProper: number; controlRateCensoredAsSuccess: number; nTotal: number;
}

export function planFor(s: Scenario, truth: Truth) {
  const avgCluster = 1; // refined below per call
  return { avgCluster, truth };
}

export function runSeed(seed: number, s: Scenario, truth: Truth, nTotal: number, plan: DecisionPlan): SeedResult {
  const r = mulberry32(seed * 7919 + 13);
  const u = Array.from({ length: s.technicians }, () => s.sdTech * normal(r));
  const cfg = CFG();
  const account = `acct-${seed}`;
  type Row = AnalysisRow & { mature: boolean; idx: number };
  const rows: Row[] = [];
  const lag = Math.ceil(s.censorLag * nTotal);
  for (let i = 0; i < nTotal; i++) {
    const t = Math.floor(r() * s.technicians);
    const x = normal(r);
    const wouldOverride = r() < sigmoid(s.overrideIntercept + s.overrideSlope * x);
    const dec = assignExperiment({ accountId: account, config: cfg, job: jobFacts(i, `t${t}`), gates: { accountEnabled: true, globalKill: false, accountKill: false } });
    if (dec.source !== 'randomized' || !dec.armId) throw new Error('simulation: engine refused a safe job');
    const received = dec.armId === 'treat' && !wouldOverride ? 'treat' : 'control';
    const p = sigmoid(truth.b0 + u[t] + s.gammaDifficulty * x + (received === 'treat' ? truth.tau : 0));
    const y: 0 | 1 = r() < p ? 1 : 0;
    const dropped = r() < s.dropout;
    if (dropped) continue;
    rows.push({ arm: dec.armId, received, y, cluster: `t${t}`, covariates: [], mature: i < nTotal - lag, idx: i });
  }
  const snapshots: LookSnapshot[] = [];
  let finalEffect: ReturnType<typeof analyzeITT> = null;
  let result: ReturnType<typeof decide> | null = null;
  for (let k = 0; k < s.looks.length; k++) {
    const cutoff = Math.ceil(s.looks[k] * nTotal);
    const matureRows = rows.filter((x) => x.idx < cutoff && x.mature); // censored jobs are DROPPED, never counted as success
    const eff = analyzeITT(matureRows, 'control', 'treat');
    if (!eff) continue;
    finalEffect = eff;
    snapshots.push({ t: infoFraction(Math.min(eff.nControl, eff.nTreat), plan), z: eff.z, clusters: eff.clusters, nMinArm: Math.min(eff.nControl, eff.nTreat) });
    result = decide(plan, snapshots, k === s.looks.length - 1);
    if (result.isDecision) break;
  }
  const all = rows.filter((x) => x.mature);
  const proper = all.filter((x) => x.arm === 'control');
  const properRate = proper.reduce((a, b) => a + b.y, 0) / proper.length;
  const ctrlAll = rows.filter((x) => x.arm === 'control');
  const censoredAsSuccess = ctrlAll.reduce((a, b) => a + (b.mature ? b.y : 0), 0) / ctrlAll.length;
  return {
    decision: result?.state ?? 'continue', lookIndex: result?.lookIndex ?? -1,
    final: analyzeITT(all, 'control', 'treat'), cace: analyzeCACE(all, 'control', 'treat'),
    naive: naivePerProtocol(all, 'control', 'treat')?.effect ?? null, controlRateProper: properRate, controlRateCensoredAsSuccess: censoredAsSuccess, nTotal,
  };
}

export interface ScenarioReport {
  seeds: number; truth: Truth; nTotal: number; plannedPerArm: number;
  rejectRate: number; effectRate: number; harmRate: number; futilityRate: number; inconclusiveRate: number;
  coverage: number; meanItt: number; meanNaive: number; meanCace: number; meanProperControl: number; meanCensoredAsSuccessControl: number;
}

export function runScenario(seeds: number, s: Scenario, targetItt: number): ScenarioReport {
  const truth = calibrate(s, targetItt);
  const alt = calibrate(s, -Math.abs(s.mdeAbs)); // sample size is always planned for the MDE
  const lossShare = s.dropout + s.censorLag;
  const pw2 = planPower({ baselineRate: s.baseline, mdeAbs: s.mdeAbs, alpha: s.alpha, power: s.power, randomization: 'job', eligibleJobsPerWeek: 1, lossShare, looks: s.looks.length });
  const nTotal = pw2.totalJobs;
  const plannedPerArm = Math.floor((nTotal / 2) * (1 - lossShare));
  const plan: DecisionPlan = { alpha: s.alpha, power: s.power, plannedPerArm, futilityConditionalPower: s.futilityFloor, minClusters: 10, minPerArmAtLook: 100 };
  const c = { effect: 0, harm: 0, fut: 0, inc: 0, cover: 0, covN: 0, itt: 0, naive: 0, cace: 0, pc: 0, pcs: 0, n: 0 };
  for (let seed = 1; seed <= seeds; seed++) {
    const o = runSeed(seed, s, truth, nTotal, plan);
    if (o.decision === 'stop_effect') c.effect++; else if (o.decision === 'stop_harm') c.harm++; else if (o.decision === 'stop_futility') c.fut++; else if (o.decision === 'inconclusive_planned_end') c.inc++;
    if (o.final) { c.covN++; if (o.final.ci95[0] <= truth.itt && truth.itt <= o.final.ci95[1]) c.cover++; c.itt += o.final.effect; }
    if (o.naive != null) c.naive += o.naive;
    if (o.cace) c.cace += o.cace.effect;
    c.pc += o.controlRateProper; c.pcs += o.controlRateCensoredAsSuccess; c.n++;
  }
  return {
    seeds, truth, nTotal, plannedPerArm,
    rejectRate: (c.effect + c.harm) / seeds, effectRate: c.effect / seeds, harmRate: c.harm / seeds, futilityRate: c.fut / seeds, inconclusiveRate: c.inc / seeds,
    coverage: c.cover / c.covN, meanItt: c.itt / c.covN, meanNaive: c.naive / c.n, meanCace: c.cace / c.n, meanProperControl: c.pc / c.n, meanCensoredAsSuccessControl: c.pcs / c.n,
  };
}

// CLI:  simulate.ts [seeds=1000] [null|alt|both=both]
const isMain = typeof process !== 'undefined' && process.argv[1]?.endsWith('simulate.ts');
if (isMain) {
  const seeds = Number(process.argv[2] ?? 1000);
  const which = process.argv[3] ?? 'both';
  const t0 = Date.now();
  const out: Record<string, unknown> = { seeds };
  if (which !== 'alt') out.null = runScenario(seeds, DEFAULT_SCENARIO, 0);
  if (which !== 'null') out.alternative = runScenario(seeds, DEFAULT_SCENARIO, -DEFAULT_SCENARIO.mdeAbs);
  out.seconds = (Date.now() - t0) / 1000;
  console.log(JSON.stringify(out, null, 2));
}
