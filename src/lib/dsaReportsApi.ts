// Data access for DSA notices. Every call is an RPC; the tables have no client grants (see the migration).
import { supabase } from '@/lib/supabase';
import {
  classifyError, parseStaffDetail, parseStaffList, parseSubmitResult,
  type Decision, type Ground, type ReportErrorKind, type ReportInput, type StaffDetail, type StaffRow, type SubmitResult, type TargetType,
} from '@/lib/dsaReports';

export class DsaError extends Error {
  constructor(public kind: ReportErrorKind) { super(`dsa:${kind}`); }
}

function fail(error: { message?: string }): never {
  throw new DsaError(classifyError(error));
}

export async function submitReport(target: { type: TargetType; ref: string; url: string }, input: ReportInput): Promise<SubmitResult> {
  const { data, error } = await supabase.rpc('dsa_submit_report', {
    p_target_type: target.type, p_target_ref: target.ref, p_url: target.url, p_reason: input.reason,
    p_explanation: input.explanation.trim(), p_name: input.name.trim() || null, p_email: input.email.trim() || null, p_bona_fide: input.bonaFide,
  });
  if (error) fail(error);
  const parsed = parseSubmitResult(data);
  if (!parsed) throw new DsaError('generic');
  return parsed;
}

export async function listStaffReports(scope: 'active' | 'closed' | 'all' = 'active'): Promise<StaffRow[]> {
  const { data, error } = await supabase.rpc('dsa_staff_list', { p_scope: scope, p_limit: 100 });
  if (error) fail(error);
  return parseStaffList(data);
}

export async function getStaffReport(id: string): Promise<StaffDetail> {
  const { data, error } = await supabase.rpc('dsa_staff_get', { p_id: id });
  if (error) fail(error);
  const parsed = parseStaffDetail(data);
  if (!parsed) throw new DsaError('generic');
  return parsed;
}

export async function claimStaffReport(id: string): Promise<void> {
  const { error } = await supabase.rpc('dsa_staff_claim', { p_id: id });
  if (error) fail(error);
}

export async function decideStaffReport(id: string, decision: Decision, ground: Ground, reason: string, note: string): Promise<void> {
  const { error } = await supabase.rpc('dsa_staff_decide', { p_id: id, p_decision: decision, p_ground: ground, p_reason_code: reason, p_note: note.trim() });
  if (error) fail(error);
}
