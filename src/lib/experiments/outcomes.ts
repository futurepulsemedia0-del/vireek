// Outcome construction for field experiments — PURE.
//
// WHY THIS IS STRICTER THAN jobs.is_rework: the trigger set_job_rework_flag() (20260923000000_rework_intelligence.sql)
// flags ANY later job for the same customer + service_type within 45 days (or in warranty). It cannot tell "same
// problem" from "new work", and it never links beyond ~45 days. Here:
//   * the primary event 'repeat_visit_same_problem' needs positive evidence of the same problem (a dispatcher
//     confirmation, else a matching equipment_id, else a matching site_id when both are known);
//   * a link that is merely the trigger's heuristic is kept as 'repeat_visit_other' (a secondary outcome);
//   * windows longer than the link horizon are NOT evaluable for jobs without a warranty (absence of a link would
//     be structural, not evidence of success);
//   * censored / not-evaluable jobs are NEVER 'none_observed'.

const DAY_MS = 86_400_000;
/** Matches the 45-day freshness rule inside set_job_rework_flag(). */
export const LINK_HORIZON_DAYS = 45;

export type OutcomeEvent = 'repeat_visit_same_problem' | 'repeat_visit_other' | 'none_observed';
export type OutcomeStatus = 'observed' | 'censored' | 'not_evaluable';
export type NotEvaluableReason = 'not_completed' | 'is_rework' | 'window_exceeds_link_horizon' | 'bad_timestamp';

export interface OutcomeJob {
  id: string;
  job_status: string;
  completed_at: string | null;
  is_rework: boolean;
  site_id?: string | null;
  equipment_id?: string | null;
  warranty_expires_at?: string | null;
}
export interface ReworkRow {
  rework_of_job_id: string | null;
  created_at: string;
  site_id?: string | null;
  equipment_id?: string | null;
  /** Explicit human judgement (dispatcher/RCA). true = same problem, false = unrelated. */
  confirmed_same_problem?: boolean | null;
}
export interface OutcomeResult {
  status: OutcomeStatus;
  event: OutcomeEvent | null;
  reason?: NotEvaluableReason;
  /** Latest instant up to which the job could have been observed (completion + W, capped at `now`). */
  observedUntil: string | null;
}

export function isSameProblem(job: OutcomeJob, r: ReworkRow): boolean {
  if (r.confirmed_same_problem === true) return true;
  if (r.confirmed_same_problem === false) return false;
  if (job.equipment_id && r.equipment_id) return job.equipment_id === r.equipment_id;
  if (job.site_id && r.site_id) return job.site_id === r.site_id;
  return false; // no positive evidence -> not counted as the same problem
}

export function classifyOutcome(job: OutcomeJob, reworks: ReworkRow[], windowDays: number, now: Date): OutcomeResult {
  const na = (reason: NotEvaluableReason): OutcomeResult => ({ status: 'not_evaluable', event: null, reason, observedUntil: null });
  if (job.is_rework) return na('is_rework');
  if (job.job_status !== 'completed' || !job.completed_at) return na('not_completed');
  const completed = Date.parse(job.completed_at);
  if (!Number.isFinite(completed)) return na('bad_timestamp');
  const warrantyEnd = job.warranty_expires_at ? Date.parse(job.warranty_expires_at) : NaN;
  const windowEnd = completed + windowDays * DAY_MS;
  const covered = windowDays <= LINK_HORIZON_DAYS || (Number.isFinite(warrantyEnd) && warrantyEnd >= windowEnd);
  if (!covered) return na('window_exceeds_link_horizon');
  const observedUntil = new Date(Math.min(windowEnd, now.getTime())).toISOString();
  if (now.getTime() < windowEnd) return { status: 'censored', event: null, observedUntil };
  let sawOther = false;
  for (const r of reworks) {
    const t = Date.parse(r.created_at);
    if (!Number.isFinite(t) || t < completed || t > windowEnd) continue;
    if (isSameProblem(job, r)) return { status: 'observed', event: 'repeat_visit_same_problem', observedUntil };
    sawOther = true;
  }
  return { status: 'observed', event: sawOther ? 'repeat_visit_other' : 'none_observed', observedUntil };
}

/** 1/0 for the primary analysis; null when the job must be dropped (censored / not evaluable). Never 0 for censored. */
export function primaryEvent(o: OutcomeResult): 0 | 1 | null {
  if (o.status !== 'observed') return null;
  return o.event === 'repeat_visit_same_problem' ? 1 : 0;
}
