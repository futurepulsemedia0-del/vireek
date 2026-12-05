import { supabase } from '@/lib/supabase';
import { normalizeDrugScreening, type DrugScreening, type DrugScreeningStatus } from '@/lib/drugScreening';

/**
 * Data access for the optional drug-screening step. OWNER ONLY: the RPCs check profiles.role = 'owner' and the
 * application's account_owner_id, and clients have no table write privileges.
 * Schema + rules: supabase/migrations/20290312000100_talent_drug_screening.sql.
 */

export async function getDrugScreening(applicationId: string): Promise<DrugScreening> {
  const { data, error } = await supabase.rpc('talent_get_drug_screening', { p_application_id: applicationId });
  if (error) throw error;
  const row = normalizeDrugScreening(data);
  if (!row) throw new Error('Unexpected response while loading the screening status.');
  return row;
}

export async function setDrugScreening(
  applicationId: string,
  status: DrugScreeningStatus,
  consentOn: string,
  consentFormRef: string,
): Promise<DrugScreening> {
  const { data, error } = await supabase.rpc('talent_set_drug_screening', {
    p_application_id: applicationId,
    p_status: status,
    p_consent_on: consentOn.trim() === '' ? null : consentOn.trim(),
    p_consent_form_ref: consentFormRef.trim() === '' ? null : consentFormRef.trim(),
  });
  if (error) throw error;
  const row = normalizeDrugScreening(data);
  if (!row) throw new Error('Unexpected response while saving the screening status.');
  return row;
}
