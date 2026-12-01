// Telecom provider register: browser data access. Supabase RLS (staff only) does the scoping.
import { supabase } from '@/lib/supabase';
import { draftToPatch, type Draft, type ProviderRow } from '@/lib/telecomProviders';

const COLUMNS =
  'id,provider_name,used_for,rmd_number,rmd_status,rmd_verified_on,rmd_evidence_ref,attestation_level,attestation_checked_on,' +
  'attestation_evidence_ref,reverify_days,contract_ref,owner,notes,updated_at,updated_by';

export async function fetchProviders(): Promise<ProviderRow[]> {
  const { data, error } = await supabase.from('telecom_provider_register').select(COLUMNS).order('provider_name');
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as ProviderRow[];
}

/** Updates one provider. Validate first; the database re-checks every constraint. */
export async function saveProvider(d: Draft): Promise<ProviderRow> {
  const { data, error } = await supabase.from('telecom_provider_register').update(draftToPatch(d)).eq('id', d.id).select(COLUMNS).single();
  if (error) throw new Error(error.code === '23505' ? 'A provider with this name already exists.' : error.message);
  return data as unknown as ProviderRow;
}

/** Adds a provider with all RMD and attestation fields at their "not checked / unknown" defaults. */
export async function addProvider(name: string, usedFor: string | null): Promise<ProviderRow> {
  const { data, error } = await supabase
    .from('telecom_provider_register')
    .insert({ provider_name: name.trim(), used_for: usedFor && usedFor.trim() !== '' ? usedFor.trim() : null })
    .select(COLUMNS)
    .single();
  if (error) throw new Error(error.code === '23505' ? 'A provider with this name already exists.' : error.message);
  return data as unknown as ProviderRow;
}
