import { supabase } from '@/lib/supabase';

export type UiEvent = 'act_step_viewed' | 'act_step_cta_clicked' | 'act_step_skipped' | 'act_test_call_opened' | 'act_help_requested' | 'act_path_selected' | 'act_demo_opened';

/** Best effort: analytics must never block or break setup. Duplicates are rejected by the daily index. */
export async function track(ownerId: string | undefined, event: UiEvent, step: string): Promise<void> {
  if (!ownerId) return;
  try { await supabase.from('activation_ui_events').insert({ account_owner_id: ownerId, event, step }); } catch { /* ignore */ }
}

/** Records today's view, then reports whether this step has been next on 2+ different days. */
export async function isStuck(ownerId: string, step: string): Promise<boolean> {
  await track(ownerId, 'act_step_viewed', step);
  try {
    const { count, error } = await supabase.from('activation_ui_events')
      .select('id', { count: 'exact', head: true }).eq('account_owner_id', ownerId).eq('event', 'act_step_viewed').eq('step', step);
    return !error && (count ?? 0) >= 2;
  } catch { return false; }
}
