/**
 * ACH authorization evidence (Reg E / NACHA) — client types, labels and API for the payment-plan detail panel.
 * Reads go through RLS (+ column grants: the revocation token hash is never selectable, so NEVER select('*') here).
 * The only write is the staff RPC revoke_plan_ach_authorization(); consent itself is captured on the public pay page.
 */
import { supabase } from '@/lib/supabase';

export type AchAuthStatus = 'pending' | 'active' | 'revoked' | 'superseded' | 'void';
export type StaffRevocationChannel = 'phone' | 'email' | 'in_person' | 'other';

export interface AchAuthorizationRow {
  id: string;
  authorization_type: 'recurring' | 'single';
  status: AchAuthStatus;
  text_version: string;
  text_body: string;
  text_sha256: string;
  consented_at: string;
  consent_ip: string | null;
  consent_user_agent: string | null;
  bank_name: string | null;
  account_last4: string | null;
  stripe_mandate_id: string | null;
  bound_at: string | null;
  copy_sent_at: string | null;
  copy_channel: 'email' | 'sms' | 'email_sms' | null;
  revoked_at: string | null;
  revoked_by: 'customer' | 'merchant' | 'bank' | 'system' | null;
  revocation_channel: string | null;
  revocation_reason: string | null;
  created_at: string;
}

export const ACH_AUTH_COLUMNS =
  'id, authorization_type, status, text_version, text_body, text_sha256, consented_at, consent_ip, consent_user_agent, bank_name, account_last4, stripe_mandate_id, bound_at, copy_sent_at, copy_channel, revoked_at, revoked_by, revocation_channel, revocation_reason, created_at';

export const ACH_STATUS_META: Record<AchAuthStatus, { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = {
  pending: { label: 'Consent given, bank not linked', tone: 'warning' },
  active: { label: 'Active', tone: 'success' },
  revoked: { label: 'Revoked', tone: 'danger' },
  superseded: { label: 'Replaced by a newer authorization', tone: 'neutral' },
  void: { label: 'Not used', tone: 'neutral' },
};

export const REVOKED_BY_LABEL: Record<NonNullable<AchAuthorizationRow['revoked_by']>, string> = {
  customer: 'the customer (link)', merchant: 'staff, on the customer’s request', bank: 'the bank / a dispute', system: 'the system (plan ended)',
};

export const STAFF_CHANNELS: { value: StaffRevocationChannel; label: string }[] = [
  { value: 'phone', label: 'By phone' }, { value: 'email', label: 'By email' }, { value: 'in_person', label: 'In person' }, { value: 'other', label: 'Other' },
];

/** The authorization that currently governs debits: the active one, else the newest row. */
export function currentAuthorization(rows: AchAuthorizationRow[]): AchAuthorizationRow | null {
  if (rows.length === 0) return null;
  return rows.find((r) => r.status === 'active') ?? [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
}

/** Warns staff when a live bank authorization has no delivered copy (Reg E expects the customer to receive one). */
export function copyWarning(r: AchAuthorizationRow | null): string | null {
  if (!r || (r.status !== 'active' && r.status !== 'pending')) return null;
  return r.copy_sent_at ? null : 'No copy of this authorization reached the customer. Resend the plan link so they can view it.';
}

export async function fetchAchAuthorizations(ownerId: string, planId: string): Promise<AchAuthorizationRow[]> {
  const { data, error } = await supabase
    .from('ach_authorizations')
    .select(ACH_AUTH_COLUMNS)
    .eq('user_id', ownerId)
    .eq('plan_id', planId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return (data ?? []) as AchAuthorizationRow[];
}

export async function revokePlanAchAuthorization(planId: string, channel: StaffRevocationChannel, note: string): Promise<number> {
  const { data, error } = await supabase.rpc('revoke_plan_ach_authorization', { p_plan_id: planId, p_channel: channel, p_note: note.trim() || null });
  if (error) throw new Error(error.message || 'Could not revoke the authorization.');
  return Number(data ?? 0);
}
