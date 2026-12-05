// Field-experiment assignment engine — PURE (no I/O). Reuses hashUnit / looksLikeEmergency from the Causal Dispatch
// Loop so both systems draw and detect emergencies the same way.
//
// SAFETY IS OUTSIDE ANY STATISTICAL LOGIC. `hardExclusion()` runs BEFORE flags-as-data, eligibility and the draw, and
// FAILS CLOSED: an unknown safety screen, missing facts or any exception means "not randomized, standard procedure".
//
// Scheme (v1, `exp-1`): independent seeded draw per randomization unit with the FIXED allocation probabilities of the
// experiment. The logged propensity is exactly p_arm. No permuted blocks and no adaptive reallocation: blocks would
// make the true probability depend on concurrent history (not reproducible under retries/concurrency), and adaptive
// reallocation breaks the fixed-probability ITT estimator. Balance is handled by stratified analysis (stratum is
// logged) and by the sample size.

import { hashUnit, looksLikeEmergency } from '../dispatch/exploration.ts';

export const EXPERIMENT_POLICY_VERSION = 'exp-1';

export type SafetyClass = 'randomizable' | 'observe_only' | 'never_randomize';
export type ExperimentStatus = 'draft' | 'shadow' | 'running' | 'paused' | 'stopped' | 'completed';
export type DecisionSource = 'randomized' | 'excluded' | 'override' | 'gate_fallback' | 'shadow';

export type ExclusionReason =
  | 'flag_off' | 'global_kill' | 'account_kill' | 'experiment_kill' | 'not_active'
  | 'no_attestation' | 'invalid_config'
  | 'emergency' | 'vip' | 'sla' | 'safety_reason' | 'safety_text' | 'safety_screen_unavailable' | 'job_facts_missing'
  | 'not_eligible' | 'error';

export interface ArmConfig {
  id: string;
  /** True for the single standard-practice arm. */
  isControl: boolean;
  /** Fixed allocation probability. */
  p: number;
  procedureId: string;
  procedureVersion: number;
  safetyClass: SafetyClass;
  requiredByRegulation: boolean;
  /** Any step legally/manufacturer required that this arm drops. Must be false. */
  omitsRequiredStep: boolean;
}

export interface ExperimentConfig {
  id: string;
  status: ExperimentStatus;
  killSwitch: boolean;
  arms: ArmConfig[];
  eligibility: { serviceTypes: string[] };
  /** Randomize by technician-week instead of by job. */
  clusterByTechnicianWeek: boolean;
  stratifyByTechnician: boolean;
  attestation: { by: string; at: string; textVersion: string } | null;
}

export interface JobFacts {
  jobId: string;
  serviceType: string | null;
  tags: string[];
  /** Free text that may contain hazard words (title/description/notes). Never stored by this module. */
  text?: string | null;
  isEmergency: boolean;
  isVip: boolean;
  slaCritical: boolean;
  /** Reasons from the Remote Resolution safety screen (SafetyReason[]). Any entry => excluded. */
  safetyReasons: string[];
  /** 'ok' = screen ran and found nothing; anything else fails closed. */
  safetyScreen: 'ok' | 'unavailable';
  technicianPseudoId: string | null;
  /** ISO week key, e.g. '2026-W47', for technician-week clustering. */
  isoWeek: string | null;
}

export interface GateFlags { accountEnabled: boolean; globalKill: boolean; accountKill: boolean }

export interface AssignmentDecision {
  /** false => write NOTHING (flag off / global kill): behaviour is byte-identical to a world without the feature. */
  log: boolean;
  source: DecisionSource;
  /** Arm drawn (randomized) or that WOULD have been drawn (shadow). null when excluded. */
  armId: string | null;
  /** Arm whose procedure the technician is shown. null => standard procedure, UI unchanged. Only set when running. */
  presentedArmId: string | null;
  propensity: number | null;
  stratum: string | null;
  seed: string | null;
  exclusionReason: ExclusionReason | null;
  policyVersion: string;
}

// Conservative hazard-word screen — defence in depth on top of the structured safety screen. English only (see docs).
const HAZARD_RE = /\b(gas\s*(leak|smell|odou?r)|smell\s*(of\s*)?gas|carbon\s*monoxide|\bco\s*(alarm|detector)|electrical\s*(fire|hazard|shock)|sparking|arcing|exposed\s*wir|smoke|smoking|burning\s*smell|fire|flood(ing|ed)?|burst\s*pipe|sewage|sewer\s*backup|structural|collaps|asbestos|no\s*heat\s*.*(elderly|infant|baby|vulnerable)|heat\s*stroke|hypotherm)/i;

export function textLooksHazardous(...parts: (string | null | undefined | string[])[]): boolean {
  return parts.some((p) => HAZARD_RE.test(Array.isArray(p) ? p.join(' ') : p ?? ''));
}

/** Returns the first hard-exclusion reason, or null. Pure and total (never throws). */
export function hardExclusion(job: JobFacts | null | undefined): ExclusionReason | null {
  try {
    if (!job || !job.jobId) return 'job_facts_missing';
    if (job.safetyScreen !== 'ok') return 'safety_screen_unavailable';
    if (job.isEmergency || looksLikeEmergency(job.serviceType, job.tags)) return 'emergency';
    if (job.isVip) return 'vip';
    if (job.slaCritical) return 'sla';
    if (job.safetyReasons.length > 0) return 'safety_reason';
    if (textLooksHazardous(job.serviceType, job.tags, job.text)) return 'safety_text';
    return null;
  } catch {
    return 'safety_screen_unavailable';
  }
}

/** Static validation of an experiment config. Returns [] when valid. */
export function validateConfig(c: ExperimentConfig): string[] {
  const errs: string[] = [];
  if (!c.attestation || !c.attestation.by || !c.attestation.at || !c.attestation.textVersion) errs.push('equipoise attestation missing');
  if (c.arms.length < 2 || c.arms.length > 4) errs.push('between 2 and 4 arms required');
  if (c.arms.filter((a) => a.isControl).length !== 1) errs.push('exactly one control arm required');
  if (new Set(c.arms.map((a) => a.id)).size !== c.arms.length) errs.push('duplicate arm ids');
  const sum = c.arms.reduce((s, a) => s + a.p, 0);
  if (!(Math.abs(sum - 1) < 1e-9)) errs.push('allocation must sum to 1');
  for (const a of c.arms) {
    if (!(a.p >= 0.05 && a.p <= 0.95)) errs.push(`arm ${a.id}: p must be in [0.05, 0.95]`);
    if (a.safetyClass === 'never_randomize') errs.push(`arm ${a.id}: procedure class never_randomize`);
    if (!a.isControl && a.safetyClass !== 'randomizable') errs.push(`arm ${a.id}: experimental arms need class randomizable`);
    if (a.requiredByRegulation) errs.push(`arm ${a.id}: procedure is required by regulation / manufacturer and cannot be contrasted`);
    if (a.omitsRequiredStep) errs.push(`arm ${a.id}: omits a required step`);
  }
  if (!c.eligibility.serviceTypes.length) errs.push('eligibility.serviceTypes must be non-empty (no catch-all experiments)');
  return errs;
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

function none(reason: ExclusionReason, log: boolean, source: DecisionSource = 'excluded'): AssignmentDecision {
  return { log, source, armId: null, presentedArmId: null, propensity: null, stratum: null, seed: null, exclusionReason: reason, policyVersion: EXPERIMENT_POLICY_VERSION };
}

/**
 * Decide one job. Order is fixed and deliberate:
 *   1. feature gates (nothing logged when off)   2. hard safety exclusions   3. config validity / attestation
 *   4. eligibility   5. seeded draw.
 * Anything thrown => standard procedure, source 'gate_fallback'.
 */
export function assignExperiment(input: { accountId: string; config: ExperimentConfig; job: JobFacts | null; gates: GateFlags }): AssignmentDecision {
  const { accountId, config, gates } = input;
  try {
    if (gates.globalKill) return none('global_kill', false);
    if (!gates.accountEnabled) return none('flag_off', false);
    if (gates.accountKill) return none('account_kill', false);
    if (config.killSwitch) return none('experiment_kill', true);
    if (config.status !== 'shadow' && config.status !== 'running') return none('not_active', false);

    const hard = hardExclusion(input.job); // BEFORE validation, eligibility and the draw
    if (hard) return none(hard, true);
    const job = input.job!;

    if (!config.attestation) return none('no_attestation', true);
    if (validateConfig(config).length) return none('invalid_config', true);
    if (!job.serviceType || !config.eligibility.serviceTypes.includes(job.serviceType)) return none('not_eligible', true);

    const unit = config.clusterByTechnicianWeek ? `${job.technicianPseudoId ?? 'na'}|${job.isoWeek ?? 'na'}` : job.jobId;
    if (config.clusterByTechnicianWeek && (!job.technicianPseudoId || !job.isoWeek)) return none('job_facts_missing', true);
    const seed = `${accountId}|${config.id}|${unit}|${EXPERIMENT_POLICY_VERSION}`;
    const u = hashUnit(seed);
    const arms = [...config.arms].sort((a, b) => (a.id < b.id ? -1 : 1));
    let acc = 0;
    let chosen = arms[arms.length - 1];
    for (const a of arms) {
      acc += a.p;
      if (u < acc) { chosen = a; break; }
    }
    const stratum = [job.serviceType, config.stratifyByTechnician ? job.technicianPseudoId ?? 'na' : null].filter(Boolean).join('|');
    return {
      log: true,
      source: config.status === 'shadow' ? 'shadow' : 'randomized',
      armId: chosen.id,
      presentedArmId: config.status === 'running' ? chosen.id : null,
      propensity: round6(chosen.p),
      stratum,
      seed,
      exclusionReason: null,
      policyVersion: EXPERIMENT_POLICY_VERSION,
    };
  } catch {
    return none('error', true, 'gate_fallback');
  }
}

/**
 * What the technician/dispatcher view receives. With the feature off, in shadow mode, or for any non-randomized
 * decision the SAME object is returned untouched (reference-identical => byte-identical).
 */
export function applyToJobView<T extends object>(view: T, decision: AssignmentDecision | null, procedureText: (armId: string) => string | null): T | (T & { experimentProcedure: { armId: string; text: string } }) {
  if (!decision || decision.source !== 'randomized' || !decision.presentedArmId) return view;
  const text = procedureText(decision.presentedArmId);
  return text ? { ...view, experimentProcedure: { armId: decision.presentedArmId, text } } : view;
}
