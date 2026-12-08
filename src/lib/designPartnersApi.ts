// Supabase access for the design-partner programme. Every function throws an Error with a message that is safe
// to show. All of it is staff-only and enforced server-side (RLS + is_vireek_staff in every RPC); the UI gate
// (StaffRoute) is convenience. Rules live in supabase/migrations/20290312000101_design_partners.sql.
import { supabase } from '@/lib/supabase';
import {
  describeDesignPartnerError, toAuditEntry, toDesignPartner, toGrantableFlag, toPartnerFlag,
  type DesignPartner, type DesignPartnerAuditEntry, type DesignPartnerPayload, type GrantableFlag, type PartnerFlag,
} from '@/lib/designPartners';

interface DbError { message?: string; code?: string }

function fail(error: DbError | null | undefined, fallback: string): never {
  throw new Error(describeDesignPartnerError(error, fallback));
}

const PARTNER_COLS = 'id';

export async function listPartners(): Promise<DesignPartner[]> {
  const { data, error } = await supabase.rpc('staff_list_design_partners');
  if (error) fail(error, 'Could not load design partners.');
  return ((data ?? []) as Record<string, unknown>[]).map(toDesignPartner);
}

export async function createPartner(p: DesignPartnerPayload): Promise<void> {
  const { error } = await supabase.from('design_partners').insert(p).select(PARTNER_COLS).single();
  if (error) fail(error, 'Could not register the partner.');
}

/**
 * Once an account is linked it can never change (the database refuses), so the account is only sent while the
 * partner is still unlinked. Dates the programme owns (started_on / ended_on) are never sent: the server sets them.
 */
export async function updatePartner(id: string, p: DesignPartnerPayload, alreadyLinked: boolean): Promise<void> {
  const { tenant_id, ...rest } = p;
  const patch = alreadyLinked ? rest : { ...rest, tenant_id };
  const { error } = await supabase.from('design_partners').update(patch).eq('id', id).select(PARTNER_COLS).single();
  if (error) fail(error, 'Could not save the changes.');
}

export async function deletePartner(id: string): Promise<void> {
  const { error } = await supabase.from('design_partners').delete().eq('id', id);
  if (error) fail(error, 'Could not delete the partner.');
}

export async function listPartnerFlags(partnerId: string): Promise<PartnerFlag[]> {
  const { data, error } = await supabase.rpc('staff_list_design_partner_flags', { p_partner_id: partnerId });
  if (error) fail(error, 'Could not load the partner’s flags.');
  return ((data ?? []) as Record<string, unknown>[]).map(toPartnerFlag);
}

/** Every flag, so staff can pick one. High/critical ones are shown but the picker disables them (and SQL refuses). */
export async function listGrantableFlags(): Promise<GrantableFlag[]> {
  const { data, error } = await supabase.from('feature_flags').select('id, key, name, enabled, risk').order('key');
  if (error) fail(error, 'Could not load feature flags.');
  return ((data ?? []) as Record<string, unknown>[]).map(toGrantableFlag);
}

export async function grantFlag(partnerId: string, flagId: string): Promise<void> {
  const { error } = await supabase.rpc('staff_grant_design_partner_flag', { p_partner_id: partnerId, p_flag_id: flagId });
  if (error) fail(error, 'Could not grant the flag.');
}

/** Resolves true when an override was removed, false when only the grant record was released. */
export async function revokeFlag(partnerId: string, flagId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('staff_revoke_design_partner_flag', { p_partner_id: partnerId, p_flag_id: flagId });
  if (error) fail(error, 'Could not revoke the flag.');
  return data === true;
}

export async function listPartnerAudit(partnerId: string): Promise<DesignPartnerAuditEntry[]> {
  const { data, error } = await supabase.rpc('staff_list_design_partner_audit', { p_partner_id: partnerId });
  if (error) fail(error, 'Could not load history.');
  return ((data ?? []) as Record<string, unknown>[]).map(toAuditEntry);
}
