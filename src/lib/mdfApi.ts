import { supabase } from '@/lib/supabase';
import { normalizeRequest, type MdfRequest } from '@/lib/mdf';

/**
 * Data access for /staff/mdf. Reads rely on the staff-only SELECT policies; every write is a SECURITY DEFINER RPC that
 * re-checks staff status. Schema + rules: supabase/migrations/20290312000101_mdf_requests.sql.
 */

export interface MdfBudget { period_start: string; budget_cents: number; per_request_cap_cents: number | null; note: string | null }
export interface MdfEvent { id: number; action: string; from_status: string | null; to_status: string | null; actor_id: string | null; note: string | null; at: string }
export interface MdfReport {
  period_start: string;
  budget_cents: number | null;
  per_request_cap_cents: number | null;
  committed_cents: number;
  by_partner: Array<{ partner_id: string; company: string; requests: number; committed_cents: number; reimbursed_cents: number }>;
}

const REQUEST_COLUMNS =
  'id, request_ref, partner_id, partner_company_name, submitted_by, activity_type, title, description, planned_start, planned_end, period_start, estimated_cost_cents, requested_cents, status, approved_cents, approved_at, decision_note, proof_summary, proof_urls, actual_cost_cents, proof_submitted_at, verified_cents, proof_note, payment_reference, reimbursed_at, cancel_reason, created_at';

const num = (v: unknown): number => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
};

export async function fetchRequests(periodStart: string): Promise<MdfRequest[]> {
  const { data, error } = await supabase
    .from('mdf_requests')
    .select(REQUEST_COLUMNS)
    .eq('period_start', periodStart)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  return (Array.isArray(data) ? data : []).flatMap((row) => {
    const r = normalizeRequest(row);
    return r ? [r] : [];
  });
}

export async function fetchBudget(periodStart: string): Promise<MdfBudget | null> {
  const { data, error } = await supabase
    .from('mdf_budget_periods')
    .select('period_start, budget_cents, per_request_cap_cents, note')
    .eq('period_start', periodStart)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const d = data as Record<string, unknown>;
  return {
    period_start: String(d.period_start),
    budget_cents: num(d.budget_cents),
    per_request_cap_cents: d.per_request_cap_cents == null ? null : num(d.per_request_cap_cents),
    note: typeof d.note === 'string' ? d.note : null,
  };
}

export async function fetchEvents(requestId: string): Promise<MdfEvent[]> {
  const { data, error } = await supabase
    .from('mdf_events')
    .select('id, action, from_status, to_status, actor_id, note, at')
    .eq('request_id', requestId)
    .order('at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as MdfEvent[]) : [];
}

export async function fetchReport(periodStart: string): Promise<MdfReport> {
  const { data, error } = await supabase.rpc('staff_mdf_report', { p_period_start: periodStart });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Record<string, unknown>;
  const partners = Array.isArray(d.by_partner) ? (d.by_partner as Array<Record<string, unknown>>) : [];
  return {
    period_start: String(d.period_start ?? periodStart),
    budget_cents: d.budget_cents == null ? null : num(d.budget_cents),
    per_request_cap_cents: d.per_request_cap_cents == null ? null : num(d.per_request_cap_cents),
    committed_cents: num(d.committed_cents),
    by_partner: partners.map((p) => ({
      partner_id: String(p.partner_id ?? ''),
      company: String(p.company ?? ''),
      requests: num(p.requests),
      committed_cents: num(p.committed_cents),
      reimbursed_cents: num(p.reimbursed_cents),
    })),
  };
}

async function call(name: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
}

export const setBudget = (periodStart: string, budgetCents: number, perRequestCapCents: number | null, note: string | null) =>
  call('staff_mdf_set_budget', { p_period_start: periodStart, p_budget_cents: budgetCents, p_per_request_cap_cents: perRequestCapCents, p_note: note });

export const approveRequest = (id: string, approvedCents: number, note: string | null) =>
  call('staff_mdf_decide', { p_id: id, p_decision: 'approve', p_approved_cents: approvedCents, p_note: note });

export const rejectRequest = (id: string, note: string) => call('staff_mdf_decide', { p_id: id, p_decision: 'reject', p_approved_cents: null, p_note: note });

export const verifyProof = (id: string, verifiedCents: number, note: string | null) =>
  call('staff_mdf_review_proof', { p_id: id, p_decision: 'verify', p_verified_cents: verifiedCents, p_note: note });

export const rejectProof = (id: string, note: string) => call('staff_mdf_review_proof', { p_id: id, p_decision: 'reject', p_verified_cents: null, p_note: note });

export const markReimbursed = (id: string, paymentReference: string, note: string | null) =>
  call('staff_mdf_mark_reimbursed', { p_id: id, p_payment_reference: paymentReference, p_note: note });

export const cancelRequest = (id: string, reason: string) => call('staff_mdf_cancel', { p_id: id, p_reason: reason });

// Partner-side RPCs (no screen is built yet; kept here so the contract is typed and testable).
export const partnerSubmitRequest = (a: {
  activityType: string; title: string; description: string; plannedStart: string; plannedEnd: string; estimatedCostCents: number; requestedCents: number;
}) =>
  call('partner_submit_mdf_request', {
    p_activity_type: a.activityType, p_title: a.title, p_description: a.description, p_planned_start: a.plannedStart,
    p_planned_end: a.plannedEnd, p_estimated_cost_cents: a.estimatedCostCents, p_requested_cents: a.requestedCents,
  });

export const partnerSubmitProof = (a: { id: string; summary: string; urls: string[]; actualCostCents: number; results?: Record<string, number> }) =>
  call('partner_submit_mdf_proof', { p_id: a.id, p_summary: a.summary, p_urls: a.urls, p_actual_cost_cents: a.actualCostCents, p_results: a.results ?? {} });

export const partnerWithdrawRequest = (id: string, note: string | null) => call('partner_withdraw_mdf_request', { p_id: id, p_note: note });
