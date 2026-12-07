import { supabase } from '@/lib/supabase';
import {
  parseChangeDetail,
  parseEntitlementLog,
  parsePricingChanges,
  type ChangeStatus,
  type EntitlementLogRow,
  type Grandfathering,
  type PricingChangeRow,
  type PricingItemRow,
} from '@/lib/pricingGovernance';

// Every call goes through a SECURITY DEFINER staff RPC that re-checks staff status on the server.
// No call here touches Stripe: a price change is recorded and approved here, and a human changes Stripe by hand.

type RpcError = { message: string; code?: string };
const fail = (error: RpcError): never => {
  throw Object.assign(new Error(error.message), { code: error.code });
};

export async function fetchGovernanceMe(): Promise<{ isApprover: boolean; userId: string | null }> {
  const { data, error } = await supabase.rpc('staff_pricing_governance_me');
  if (error) fail(error);
  const d = data as { is_approver?: unknown; user_id?: unknown } | null;
  return { isApprover: d?.is_approver === true, userId: typeof d?.user_id === 'string' ? d.user_id : null };
}

export async function fetchChanges(status: ChangeStatus | null, limit = 100): Promise<PricingChangeRow[]> {
  const { data, error } = await supabase.rpc('staff_pricing_changes_list', { p_limit: limit, p_status: status });
  if (error) fail(error);
  return parsePricingChanges(data);
}

export async function fetchChangeDetail(id: string): Promise<{ change: PricingChangeRow; items: PricingItemRow[] }> {
  const { data, error } = await supabase.rpc('staff_pricing_change_detail', { p_id: id });
  if (error) fail(error);
  const parsed = parseChangeDetail(data);
  if (!parsed) throw new Error('not_found');
  return parsed;
}

export interface ProposeInput {
  title: string;
  summary: string;
  effectiveDate: string;
  grandfathering: Grandfathering;
  affectedPlans: string[];
  noticeDays: number | null;
  items: Record<string, unknown>[];
}

export async function proposeWithItems(input: ProposeInput): Promise<{ changeRef: string }> {
  const { data, error } = await supabase.rpc('staff_pricing_change_propose_with_items', {
    p_title: input.title,
    p_summary: input.summary,
    p_effective_date: input.effectiveDate,
    p_grandfathering: input.grandfathering,
    p_affected_plans: input.affectedPlans,
    p_notice_days: input.noticeDays,
    p_items: input.items,
  });
  if (error) fail(error);
  const ref = (data as { change_ref?: unknown } | null)?.change_ref;
  return { changeRef: typeof ref === 'string' ? ref : '' };
}

export async function decideChange(id: string, decision: 'approve' | 'reject', note: string): Promise<void> {
  const { error } = await supabase.rpc('staff_pricing_change_decide', { p_id: id, p_decision: decision, p_note: note.trim() || null });
  if (error) fail(error);
}

export async function setCounselReview(id: string, status: 'not_requested' | 'pending' | 'completed'): Promise<void> {
  const { error } = await supabase.rpc('staff_pricing_change_set_counsel', { p_id: id, p_status: status });
  if (error) fail(error);
}

export async function withdrawChange(id: string, note: string): Promise<void> {
  const { error } = await supabase.rpc('staff_pricing_change_withdraw', { p_id: id, p_note: note });
  if (error) fail(error);
}

export async function fetchEntitlementLog(accountId: string | null, limit = 100): Promise<EntitlementLogRow[]> {
  const { data, error } = await supabase.rpc('staff_entitlement_change_log', { p_account_id: accountId, p_limit: limit, p_before: null });
  if (error) fail(error);
  return parseEntitlementLog(data);
}
