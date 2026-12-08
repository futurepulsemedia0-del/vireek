// Contract-commitments register: browser data access. Supabase RLS (staff only) does the scoping.
import { supabase } from '@/lib/supabase';
import { draftToPatch, type CommitmentPatch, type CommitmentRow, type Draft } from '@/lib/contractCommitments';

const COLUMNS =
  'id,customer_name,contract_ref,sla_summary,dpa_version,residency_region,renewal_date,notice_period_days,auto_renews,status,notes,created_at,updated_at,updated_by';
const DUPLICATE = 'A commitment for this customer and contract reference already exists.';

export async function fetchCommitments(): Promise<CommitmentRow[]> {
  const { data, error } = await supabase.from('contract_commitments').select(COLUMNS).order('customer_name').limit(5000);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as CommitmentRow[];
}

/** Inserts (no `id`) or updates (with `id`) one commitment. Validate first; the database re-checks every constraint. */
export async function saveCommitment(d: Draft): Promise<CommitmentRow> {
  const patch = draftToPatch(d);
  const q = d.id
    ? supabase.from('contract_commitments').update(patch).eq('id', d.id)
    : supabase.from('contract_commitments').insert(patch);
  const { data, error } = await q.select(COLUMNS).single();
  if (error) throw new Error(error.code === '23505' ? DUPLICATE : error.message);
  return data as unknown as CommitmentRow;
}

export interface ImportSummary { inserted: number; updated: number }

/** All-or-nothing import through the staff-checked RPC. A bad row aborts everything and the message names the row. */
export async function importCommitments(rows: readonly CommitmentPatch[]): Promise<ImportSummary> {
  const { data, error } = await supabase.rpc('contract_commitments_import', { p_rows: rows });
  if (error) throw new Error(error.code === '42501' ? 'Only Vireek staff can import.' : error.message);
  const d = (data ?? {}) as Partial<ImportSummary>;
  return { inserted: Number(d.inserted ?? 0), updated: Number(d.updated ?? 0) };
}
