// Thin client for the safety management RPCs. The database is the authority (RLS + SECURITY DEFINER checks);
// nothing here decides who may do what. Pure decision logic lives in ./core.ts.
import { supabase } from '@/lib/supabase';
import type { JhaInput, Osha300Row, OshaInjuryType, OshaOutcome, StaffReport, RiskLevel, ControlType } from './core';

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

/* ------------------------------ meetings ------------------------------ */

export type MeetingType = 'toolbox_talk' | 'safety_meeting' | 'training' | 'stand_down';
export interface SafetyMeeting {
  id: string; meeting_type: MeetingType; title: string; notes: string | null; held_at: string;
  job_id: string | null; led_by_name: string | null; status: 'open' | 'closed'; closed_at: string | null;
}
export interface MeetingAttendee { id: string; meeting_id: string; team_member_id: string | null; member_name: string; signed_at: string | null }

const MEETING_COLS = 'id, meeting_type, title, notes, held_at, job_id, led_by_name, status, closed_at';

export async function listMeetings(opts: { status?: 'open' | 'closed'; limit?: number } = {}): Promise<SafetyMeeting[]> {
  let q = supabase.from('safety_meetings').select(MEETING_COLS).order('held_at', { ascending: false }).limit(Math.min(opts.limit ?? 50, 200));
  if (opts.status) q = q.eq('status', opts.status);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as SafetyMeeting[];
}

/** RLS limits a technician to their own row and a manager to all rows. */
export async function listAttendance(meetingIds: string[]): Promise<MeetingAttendee[]> {
  if (!meetingIds.length) return [];
  const { data, error } = await supabase.from('safety_meeting_attendees').select('id, meeting_id, team_member_id, member_name, signed_at').in('meeting_id', meetingIds.slice(0, 200));
  if (error) throw new Error(error.message);
  return (data ?? []) as MeetingAttendee[];
}

export const createMeeting = (m: { title: string; meetingType?: MeetingType; notes?: string; heldAt?: string; jobId?: string | null }) =>
  rpc<{ success: boolean; id: string }>('safety_meeting_create', {
    p: { title: m.title, meeting_type: m.meetingType ?? 'toolbox_talk', notes: m.notes ?? null, held_at: m.heldAt ?? null, job_id: m.jobId ?? null },
  });
export const addMeetingAttendee = (meetingId: string, memberId: string) => rpc<{ success: boolean }>('safety_meeting_add_attendee', { p_meeting: meetingId, p_member: memberId });
export const signInToMeeting = (meetingId: string) => rpc<{ success: boolean; signed_at: string }>('safety_meeting_sign_in', { p_meeting: meetingId });
export const closeMeeting = (meetingId: string) => rpc<{ success: boolean; already_closed: boolean }>('safety_meeting_close', { p_meeting: meetingId });

/* -------------------------------- JHA -------------------------------- */

export type JhaStatus = 'draft' | 'signed' | 'superseded';
export interface JhaRow {
  id: string; job_id: string | null; site_address: string | null; revision: number; status: JhaStatus; task_description: string;
  ppe_required: string[]; emergency_plan: string | null; needs_review: boolean; reviewed_at: string | null; signed_at: string | null; created_at: string;
}
export interface JhaItemRow { id: string; position: number; step: string | null; hazard: string; risk_before: RiskLevel; control: string; control_type: ControlType; risk_after: RiskLevel }
export interface JhaSignoff { id: string; signer_name: string; signer_role: 'author' | 'crew' | 'reviewer'; signed_at: string }
export interface JhaFull { jha: JhaRow; items: JhaItemRow[]; signoffs: JhaSignoff[] }

const JHA_COLS = 'id, job_id, site_address, revision, status, task_description, ppe_required, emergency_plan, needs_review, reviewed_at, signed_at, created_at';

/** The open draft if there is one, else the newest signed revision, else null. */
export async function getCurrentJha(jobId: string): Promise<JhaFull | null> {
  const { data, error } = await supabase.from('job_hazard_analyses').select(JHA_COLS).eq('job_id', jobId).neq('status', 'superseded').order('revision', { ascending: false }).limit(2);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as JhaRow[];
  const jha = rows.find((r) => r.status === 'draft') ?? rows[0];
  if (!jha) return null;
  const [items, signoffs] = await Promise.all([
    supabase.from('job_hazard_analysis_items').select('id, position, step, hazard, risk_before, control, control_type, risk_after').eq('jha_id', jha.id).order('position'),
    supabase.from('job_hazard_analysis_signoffs').select('id, signer_name, signer_role, signed_at').eq('jha_id', jha.id).order('signed_at'),
  ]);
  if (items.error) throw new Error(items.error.message);
  if (signoffs.error) throw new Error(signoffs.error.message);
  return { jha, items: (items.data ?? []) as JhaItemRow[], signoffs: (signoffs.data ?? []) as JhaSignoff[] };
}

export async function listJhas(opts: { needsReview?: boolean; limit?: number } = {}): Promise<JhaRow[]> {
  let q = supabase.from('job_hazard_analyses').select(JHA_COLS).neq('status', 'superseded').order('created_at', { ascending: false }).limit(Math.min(opts.limit ?? 50, 200));
  if (opts.needsReview) q = q.eq('status', 'signed').eq('needs_review', true).is('reviewed_at', null);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as JhaRow[];
}

export const saveJha = (jobId: string, j: JhaInput) =>
  rpc<{ success: boolean; id: string; revision: number }>('jha_save', {
    p: { job_id: jobId, task_description: j.task_description, ppe_required: j.ppe_required, emergency_plan: j.emergency_plan ?? null, items: j.items },
  });
export const signJha = (id: string) => rpc<{ success: boolean; already_signed: boolean; needs_review: boolean }>('jha_sign', { p_id: id });
export const acknowledgeJha = (id: string) => rpc<{ success: boolean }>('jha_acknowledge', { p_id: id });
export const reviewJha = (id: string, note?: string) => rpc<{ success: boolean; already_reviewed: boolean }>('jha_review', { p_id: id, p_note: note ?? null });
export const reviseJha = (id: string) => rpc<{ success: boolean; id: string; existing: boolean }>('jha_revise', { p_id: id });

/* -------------------------------- OSHA -------------------------------- */

export interface OshaRecordRow {
  incident_id: string; employee_member_id: string | null; employee_name: string | null; job_title: string | null; event_location: string | null;
  injury_description: string | null; determination: 'pending' | 'recordable' | 'not_recordable'; outcome: OshaOutcome | null; injury_type: OshaInjuryType | null;
  days_away: number; days_restricted: number; privacy_case: boolean;
}
export async function listOshaRecords(incidentIds: string[]): Promise<OshaRecordRow[]> {
  if (!incidentIds.length) return [];
  const { data, error } = await supabase.from('safety_incident_osha_records')
    .select('incident_id, employee_member_id, employee_name, job_title, event_location, injury_description, determination, outcome, injury_type, days_away, days_restricted, privacy_case')
    .in('incident_id', incidentIds.slice(0, 200));
  if (error) throw new Error(error.message);
  return (data ?? []) as OshaRecordRow[];
}
export const setOshaRecord = (r: Partial<OshaRecordRow> & { incident_id: string; determination: OshaRecordRow['determination'] }) => rpc<{ success: boolean }>('safety_osha_set_record', { p: r });
export const fetchOsha300 = (year: number) => rpc<{ year: number; timezone: string; rows: Osha300Row[] }>('safety_osha300_rows', { p_year: year });

/* ------------------------------ staff report ------------------------------ */

export const fetchStaffReport = (from: string, to: string) => rpc<StaffReport>('safety_staff_report', { p_from: from, p_to: to });

/** Triggers a browser download of a CSV. BOM so Excel reads UTF-8 names correctly. */
export function downloadCsv(filename: string, csv: string): void {
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
