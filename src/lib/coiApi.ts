/** I/O boundary for conflict-of-interest declarations. All writes go through SECURITY DEFINER RPCs. */
import { supabase } from '@/lib/supabase';
import {
  parseDeclaration,
  parseMyStatus,
  sortForReview,
  type CoiDeclaration,
  type CoiDraft,
  type CoiMyStatus,
  type CoiReviewStatus,
} from '@/lib/coi';

export async function fetchMyCoiStatus(): Promise<CoiMyStatus> {
  const { data, error } = await supabase.rpc('coi_my_status');
  if (error) throw error;
  return parseMyStatus(data);
}

/** RLS returns the caller's own rows, or every row for reviewers. */
export async function fetchCoiDeclarations(): Promise<CoiDeclaration[]> {
  const { data, error } = await supabase
    .from('coi_declarations')
    .select('*')
    .order('declared_on', { ascending: false })
    .limit(500);
  if (error) throw error;
  const rows = (data ?? []).map(parseDeclaration).filter((r): r is CoiDeclaration => r !== null);
  return sortForReview(rows);
}

export async function submitCoiDeclaration(d: CoiDraft): Promise<string> {
  const { data, error } = await supabase.rpc('coi_submit_declaration', {
    p_interest_type: d.interestType,
    p_counterparty: d.counterparty.trim(),
    p_description: d.description.trim(),
  });
  if (error) throw error;
  return String(data);
}

export async function submitCoiAttestation(): Promise<string> {
  const { data, error } = await supabase.rpc('coi_submit_attestation');
  if (error) throw error;
  return String(data);
}

export async function withdrawCoiDeclaration(id: string, note?: string): Promise<void> {
  const { error } = await supabase.rpc('coi_withdraw_declaration', { p_id: id, p_note: note?.trim() || null });
  if (error) throw error;
}

export async function reviewCoiDeclaration(id: string, status: CoiReviewStatus, note?: string): Promise<void> {
  const { error } = await supabase.rpc('coi_review_declaration', { p_id: id, p_status: status, p_note: note?.trim() || null });
  if (error) throw error;
}
