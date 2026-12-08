// Enterprise risk register: browser data access. Supabase RLS (staff only) does the scoping.
import { supabase } from '@/lib/supabase';
import { draftToPatch, type Draft, type RiskRow } from '@/lib/enterpriseRisks';

const COLUMNS =
  'id,title,description,category,owner,likelihood,impact,score,mitigation,status,next_review_date,last_reviewed_on,created_at,updated_at,updated_by';

export async function fetchRisks(): Promise<RiskRow[]> {
  const { data, error } = await supabase.from('enterprise_risks').select(COLUMNS).order('next_review_date').limit(5000);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as RiskRow[];
}

/** Inserts (no `id`) or updates (with `id`) one risk. Validate first; the database re-checks every constraint. */
export async function saveRisk(d: Draft): Promise<RiskRow> {
  const patch = draftToPatch(d);
  const q = d.id
    ? supabase.from('enterprise_risks').update(patch).eq('id', d.id)
    : supabase.from('enterprise_risks').insert(patch);
  const { data, error } = await q.select(COLUMNS).single();
  if (error) throw new Error(error.code === '23514' ? 'The database rejected these values. Check the scores, the dates and the mitigation.' : error.message);
  return data as unknown as RiskRow;
}

/** Records a review done today (server date, UTC) and sets the next review date, which must be after today. */
export async function markReviewed(id: string, nextReview: string): Promise<void> {
  const { error } = await supabase.rpc('enterprise_risk_mark_reviewed', { p_id: id, p_next_review: nextReview });
  if (error) {
    throw new Error(
      error.code === '22023' ? 'The next review date must be after today.'
        : error.code === 'P0002' ? 'This risk no longer exists. Reload the page.'
        : error.code === '42501' ? 'Only Vireek staff can record a review.'
        : error.message,
    );
  }
}
