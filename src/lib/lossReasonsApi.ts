import { supabase } from '@/lib/supabase';

export const LOSS_ROW_LIMIT = 500;

/** RLS scopes the rows: an advisor sees their own presentations, a manager sees the account's. */
export async function fetchLostPresentations(): Promise<{ lost_reason: string | null }[]> {
  const { data, error } = await supabase
    .from('sales_presentations')
    .select('lost_reason')
    .eq('status', 'lost')
    .order('closed_at', { ascending: false })
    .limit(LOSS_ROW_LIMIT);
  if (error) throw new Error(error.message);
  return (data ?? []) as { lost_reason: string | null }[];
}
