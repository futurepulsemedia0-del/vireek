// Supabase access for the privacy consent evidence ledger. Tenant scoping and permission are enforced in SQL
// (migration 20290312000000_privacy_consent_evidence.sql). Errors thrown here are safe to show.
import { supabase } from '@/lib/supabase';
import { validateEvidenceInput, type ConsentEvidenceInput } from '@/lib/compliance/consentEvidence';

export async function recordPrivacyConsentEvent(input: ConsentEvidenceInput, occurredAt?: string): Promise<string> {
  const issues = validateEvidenceInput(input);
  if (issues.length > 0) throw new Error(issues[0].message);
  const { data, error } = await supabase.rpc('privacy_record_consent_event', {
    p_regime: input.regime, p_event_type: input.eventType, p_basis: input.basis, p_channel: input.channel,
    p_purpose: input.purpose, p_collected_via: input.collectedVia,
    p_customer_id: input.customerId ?? null, p_email: input.email ?? null, p_phone: input.phone ?? null,
    p_notice_version: input.noticeVersion ?? null, p_notice_hash: input.noticeHash ?? null, p_language: input.language ?? null,
    p_separate_request: input.separateRequest ?? null, p_opt_out_offered: input.optOutOffered ?? null,
    p_idempotency_key: input.idempotencyKey ?? null, p_occurred_at: occurredAt ?? null,
  });
  if (error) {
    if (error.code === '42501') throw new Error('You need the compliance permission to record consent.');
    if (error.code === 'P0002' || error.code === '22023') throw new Error(error.message || 'Invalid consent record.');
    throw new Error('Could not record consent.');
  }
  return data as string;
}
