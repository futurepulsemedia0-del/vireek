// Safety management core (meetings, JHA, OSHA 300). Pure + typed: no I/O, no React.
// SQL twin: supabase/migrations/20290313000000_safety_management_core.sql (_jha_items_problem, safety_risk_rank, osha CHECKs).
// OSHA export helpers are deliberately generic (Osha300Row in, CSV/totals out) so item 109 can reuse them unchanged.
import { csvCell } from '@/lib/safety/core';

export type RiskLevel = 'low' | 'medium' | 'high' | 'extreme';
export type ControlType = 'elimination' | 'substitution' | 'engineering' | 'administrative' | 'ppe';
export const RISK_LEVELS: RiskLevel[] = ['low', 'medium', 'high', 'extreme'];
export const CONTROL_TYPES: ControlType[] = ['elimination', 'substitution', 'engineering', 'administrative', 'ppe'];
export const RISK_RANK: Record<RiskLevel, number> = { low: 1, medium: 2, high: 3, extreme: 4 };

export interface JhaItemInput {
  step?: string;
  hazard: string;
  risk_before: RiskLevel;
  control: string;
  control_type: ControlType;
  risk_after: RiskLevel;
}
export interface JhaInput { task_description: string; ppe_required: string[]; emergency_plan?: string; items: JhaItemInput[] }

export const JHA_LIMITS = { task: [5, 1000], hazard: [3, 500], control: [3, 500], step: 300, items: 50, ppeItems: 20, ppeLen: 60, plan: 1000 } as const;

const len = (s: string | undefined | null) => (s ?? '').trim().length;

/** First problem found, or null. Same rules as jha_save / _jha_items_problem. */
export function validateJha(j: JhaInput): string | null {
  if (len(j.task_description) < JHA_LIMITS.task[0] || len(j.task_description) > JHA_LIMITS.task[1]) return 'task_length';
  if (len(j.emergency_plan) > JHA_LIMITS.plan) return 'plan_length';
  if (j.ppe_required.length > JHA_LIMITS.ppeItems || j.ppe_required.some((p) => len(p) < 1 || len(p) > JHA_LIMITS.ppeLen)) return 'ppe_invalid';
  if (j.items.length > JHA_LIMITS.items) return 'too_many_items';
  for (let i = 0; i < j.items.length; i++) {
    const it = j.items[i];
    const n = i + 1;
    if (len(it.hazard) < JHA_LIMITS.hazard[0] || len(it.hazard) > JHA_LIMITS.hazard[1]) return `item_${n}_hazard`;
    if (len(it.control) < JHA_LIMITS.control[0] || len(it.control) > JHA_LIMITS.control[1]) return `item_${n}_control`;
    if (!CONTROL_TYPES.includes(it.control_type)) return `item_${n}_control_type`;
    if (!RISK_LEVELS.includes(it.risk_before)) return `item_${n}_risk_before`;
    if (!RISK_LEVELS.includes(it.risk_after)) return `item_${n}_risk_after`;
    if (RISK_RANK[it.risk_after] > RISK_RANK[it.risk_before]) return `item_${n}_residual_higher`;
    if ((it.step ?? '').length > JHA_LIMITS.step) return `item_${n}_step`;
  }
  return null;
}

export type SignReadiness = { ok: true; needsReview: boolean } | { ok: false; reason: 'no_items' | 'extreme_residual' | 'invalid'; detail?: string };

/** Mirror of jha_sign: >=1 valid item; residual extreme blocks signing; residual high is signed but flagged for review. */
export function signReadiness(j: JhaInput): SignReadiness {
  const problem = validateJha(j);
  if (problem) return { ok: false, reason: 'invalid', detail: problem };
  if (j.items.length === 0) return { ok: false, reason: 'no_items' };
  const worst = Math.max(...j.items.map((i) => RISK_RANK[i.risk_after]));
  if (worst >= RISK_RANK.extreme) return { ok: false, reason: 'extreme_residual' };
  return { ok: true, needsReview: worst >= RISK_RANK.high };
}

/* ---------------------------- OSHA 300 ---------------------------- */

export type OshaOutcome = 'death' | 'days_away' | 'job_transfer_restriction' | 'other_recordable';
export type OshaInjuryType = 'injury' | 'skin_disorder' | 'respiratory' | 'poisoning' | 'hearing_loss' | 'other_illness';
export const OSHA_OUTCOMES: OshaOutcome[] = ['death', 'days_away', 'job_transfer_restriction', 'other_recordable'];
export const OSHA_INJURY_TYPES: OshaInjuryType[] = ['injury', 'skin_disorder', 'respiratory', 'poisoning', 'hearing_loss', 'other_illness'];
/** [VERIFY] the 180-day counting limit per column against 29 CFR 1904.7(b)(3)(vii) before relying on it. */
export const OSHA_DAY_CAP = 180;
export const PRIVACY_CASE_NAME = 'Privacy Case';

export interface Osha300Row {
  case_number: number;
  employee_name: string | null;
  job_title: string | null;
  occurred_on: string; // YYYY-MM-DD in the account timezone
  event_location: string | null;
  injury_description: string | null;
  outcome: OshaOutcome | null;
  days_away: number;
  days_restricted: number;
  injury_type: OshaInjuryType | null;
  privacy_case: boolean;
}

export interface OshaRecordInput {
  determination: 'pending' | 'recordable' | 'not_recordable';
  outcome: OshaOutcome | null;
  injury_type: OshaInjuryType | null;
  employee_name: string | null;
  days_away: number;
  days_restricted: number;
}

/** Mirror of safety_osha_set_record's checks for a recordable case. Returns a problem code or null. */
export function validateOshaRecord(r: OshaRecordInput): string | null {
  if (r.days_away < 0 || r.days_restricted < 0 || !Number.isInteger(r.days_away) || !Number.isInteger(r.days_restricted)) return 'days_invalid';
  if (r.determination !== 'recordable') return null;
  if (!r.outcome || !r.injury_type || !(r.employee_name ?? '').trim()) return 'recordable_incomplete';
  if (r.outcome === 'days_away' && r.days_away < 1) return 'days_away_needed';
  if (r.outcome === 'job_transfer_restriction' && r.days_restricted < 1) return 'days_restricted_needed';
  return null;
}

export const capDays = (n: number): number => Math.min(OSHA_DAY_CAP, Math.max(0, Math.trunc(n || 0)));

const CSV_HEADER = [
  'Case no. (A)', 'Employee name (B)', 'Job title (C)', 'Date of injury or onset (D)', 'Where the event occurred (E)',
  'Describe injury or illness (F)', 'Death (G)', 'Days away from work (H)', 'Job transfer or restriction (I)', 'Other recordable (J)',
  'Days away (K)', 'Days on transfer or restriction (L)', 'Injury (M1)', 'Skin disorder (M2)', 'Respiratory condition (M3)',
  'Poisoning (M4)', 'Hearing loss (M5)', 'All other illnesses (M6)',
];
const mark = (b: boolean) => (b ? 'X' : '');

/** Defence in depth: the RPC already masks, but an export must never leak a privacy case even if a caller passes raw rows. */
function masked(r: Osha300Row): Osha300Row {
  return r.privacy_case ? { ...r, employee_name: PRIVACY_CASE_NAME, job_title: null, injury_description: null } : r;
}

export function osha300CsvRow(row: Osha300Row): string[] {
  const r = masked(row);
  return [
    String(r.case_number), r.employee_name ?? '', r.job_title ?? '', r.occurred_on, r.event_location ?? '', r.injury_description ?? '',
    mark(r.outcome === 'death'), mark(r.outcome === 'days_away'), mark(r.outcome === 'job_transfer_restriction'), mark(r.outcome === 'other_recordable'),
    r.outcome === 'days_away' || r.days_away > 0 ? String(capDays(r.days_away)) : '',
    r.outcome === 'job_transfer_restriction' || r.days_restricted > 0 ? String(capDays(r.days_restricted)) : '',
    ...OSHA_INJURY_TYPES.map((t) => mark(r.injury_type === t)),
  ];
}

/** CSV with a UTF-8 BOM-free body and CRLF line ends. Cells go through csvCell (formula-injection safe). */
export function buildOsha300Csv(rows: Osha300Row[]): string {
  const lines = [CSV_HEADER, ...rows.map(osha300CsvRow)].map((cells) => cells.map(csvCell).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

export interface Osha300Totals {
  cases: number; deaths: number; daysAwayCases: number; restrictedCases: number; otherCases: number;
  daysAway: number; daysRestricted: number; byType: Record<OshaInjuryType, number>;
}
/** Column totals for the 300A summary inputs. Hours worked and average headcount are NOT stored here: TODO(owner). */
export function osha300Totals(rows: Osha300Row[]): Osha300Totals {
  const t: Osha300Totals = {
    cases: rows.length, deaths: 0, daysAwayCases: 0, restrictedCases: 0, otherCases: 0, daysAway: 0, daysRestricted: 0,
    byType: { injury: 0, skin_disorder: 0, respiratory: 0, poisoning: 0, hearing_loss: 0, other_illness: 0 },
  };
  for (const r of rows) {
    if (r.outcome === 'death') t.deaths++;
    else if (r.outcome === 'days_away') t.daysAwayCases++;
    else if (r.outcome === 'job_transfer_restriction') t.restrictedCases++;
    else if (r.outcome === 'other_recordable') t.otherCases++;
    t.daysAway += capDays(r.days_away);
    t.daysRestricted += capDays(r.days_restricted);
    if (r.injury_type) t.byType[r.injury_type]++;
  }
  return t;
}

/** Incident rate per 200,000 hours (100 full-time workers). Null when hours are missing or not positive: never guessed. */
export function incidentRate(recordableCases: number, hoursWorked: number | null | undefined): number | null {
  if (hoursWorked == null || !Number.isFinite(hoursWorked) || hoursWorked <= 0) return null;
  return Math.round(((recordableCases * 200000) / hoursWorked) * 100) / 100;
}

/* ---------------------------- staff report ---------------------------- */

export interface StaffReport {
  from: string; to: string;
  meetings: { total: number; closed: number; attendee_rows: number; signed_rows: number };
  jobs: { completed: number; completed_with_signed_jha: number };
  jha: { signed: number; drafts: number; needs_review: number };
  incidents: { total: number; open: number; by_category: Record<string, number> };
  osha: { recordable: number; pending: number; days_away: number; days_restricted: number };
  injury_incidents_without_osha_decision: number;
}
/** Percentage 0..100 (one decimal) or null when there is nothing to divide by. */
export function pct(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
}
export const jhaCoverage = (r: StaffReport) => pct(r.jobs.completed_with_signed_jha, r.jobs.completed);
export const meetingAttendance = (r: StaffReport) => pct(r.meetings.signed_rows, r.meetings.attendee_rows);

export function downloadName(kind: 'osha300', year: number): string {
  return `${kind}-${Math.trunc(year)}.csv`;
}
