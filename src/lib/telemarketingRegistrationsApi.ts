// Telemarketing registration tracker: browser data access. Supabase RLS (staff only) does the scoping.
import { supabase } from '@/lib/supabase';
import { draftToPatch, type Draft, type RegistrationRow } from '@/lib/telemarketingRegistrations';

const COLUMNS =
  'id,state_code,requirement,responsible_party,status,registration_number,effective_on,expires_on,bond_amount_cents,' +
  'bond_expires_on,reminder_days,owner,legal_basis,counsel_reviewed_on,notes,updated_at,updated_by';

export async function fetchRegistrations(): Promise<RegistrationRow[]> {
  const { data, error } = await supabase.from('telemarketing_registrations').select(COLUMNS).order('state_code');
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as RegistrationRow[];
}

/** Saves one state row. Validate the draft first; the database re-checks every constraint. */
export async function saveRegistration(d: Draft): Promise<RegistrationRow> {
  const { data, error } = await supabase
    .from('telemarketing_registrations')
    .update(draftToPatch(d))
    .eq('id', d.id)
    .select(COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return data as unknown as RegistrationRow;
}
