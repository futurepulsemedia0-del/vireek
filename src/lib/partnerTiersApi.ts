import { supabase } from '@/lib/supabase';
import {
  cleanTierError,
  parseDefinitions,
  parseMyTier,
  parseStaffRequests,
  type MyTier,
  type StaffTierRequest,
  type TierConfigStatus,
  type TierDefinition,
  type TierRequestStatus,
} from '@/lib/partnerTiers';
import { parsePayouts, parseStatement, cleanPayoutError, type PartnerStatement, type PayoutRow } from '@/lib/partnerStatement';

export class PartnerTierError extends Error {
  constructor(message: string, readonly forbidden: boolean) {
    super(message);
  }
}

// Every RPC re-checks its own rights in the database (owner / member scope, or is_vireek_staff()); route guards are convenience only.
function fail(error: { message: string; code?: string }): never {
  throw new PartnerTierError(cleanTierError(cleanPayoutError(error.message)), error.code === '42501');
}

/* ------------------------------------------------------------------------------------------------ partner portal */

export async function fetchMyTier(): Promise<MyTier> {
  const { data, error } = await supabase.rpc('partner_my_tier');
  if (error) fail(error);
  return parseMyTier(data);
}

export async function requestTierChange(toTier: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('partner_request_tier_change', { p_to_tier: toTier, p_reason: reason });
  if (error) fail(error);
}

export async function cancelTierChange(requestId: string): Promise<void> {
  const { error } = await supabase.rpc('partner_cancel_tier_change_request', { p_request_id: requestId });
  if (error) fail(error);
}

export async function fetchMyPayouts(): Promise<PayoutRow[]> {
  const { data, error } = await supabase.rpc('partner_my_payouts', { p_limit: 36 });
  if (error) fail(error);
  return parsePayouts(data);
}

export async function fetchMyStatement(payoutId: string): Promise<PartnerStatement> {
  const { data, error } = await supabase.rpc('partner_my_statement', { p_payout_id: payoutId });
  if (error) fail(error);
  const parsed = parseStatement(data);
  if (!parsed) throw new PartnerTierError('The statement could not be read.', false);
  return parsed;
}

/* ------------------------------------------------------------------------------------------------ staff console */

export async function fetchTierRequests(status: TierRequestStatus | null): Promise<StaffTierRequest[]> {
  const { data, error } = await supabase.rpc('staff_partner_tier_requests', { p_status: status, p_limit: 200 });
  if (error) fail(error);
  return parseStaffRequests(data);
}

export async function decideTierRequest(requestId: string, approve: boolean, reason: string): Promise<{ agreementReviewNeeded: boolean }> {
  const { data, error } = await supabase.rpc('staff_decide_partner_tier_change', { p_request_id: requestId, p_approve: approve, p_reason: reason });
  if (error) fail(error);
  const d = (data ?? {}) as { agreement_review_needed?: unknown };
  return { agreementReviewNeeded: d.agreement_review_needed === true };
}

export async function proposeTierChange(partnerId: string, toTier: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('staff_propose_partner_tier_change', { p_partner_id: partnerId, p_to_tier: toTier, p_reason: reason });
  if (error) fail(error);
}

export async function fetchTierDefinitions(): Promise<TierDefinition[]> {
  const { data, error } = await supabase.rpc('staff_partner_tier_definitions');
  if (error) fail(error);
  return parseDefinitions(data);
}

export interface TierDefinitionInput {
  slug: string;
  label: string;
  sortOrder: number;
  active: boolean;
  configStatus: TierConfigStatus;
  minActiveReferrals: number | null;
  minActiveMrrCents: number | null;
  minTenureDays: number | null;
  requiresCertification: boolean;
  requiresActiveAgreement: boolean;
  defaultRevenueSharePct: number | null;
  notes: string;
}

export async function saveTierDefinition(i: TierDefinitionInput): Promise<void> {
  const { error } = await supabase.rpc('staff_upsert_partner_tier_definition', {
    p_slug: i.slug,
    p_label: i.label,
    p_sort_order: i.sortOrder,
    p_active: i.active,
    p_config_status: i.configStatus,
    p_min_active_referrals: i.minActiveReferrals,
    p_min_active_mrr_cents: i.minActiveMrrCents,
    p_min_tenure_days: i.minTenureDays,
    p_requires_certification: i.requiresCertification,
    p_requires_active_agreement: i.requiresActiveAgreement,
    p_default_revenue_share_pct: i.defaultRevenueSharePct,
    p_notes: i.notes,
  });
  if (error) fail(error);
}
