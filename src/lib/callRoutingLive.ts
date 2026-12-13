import { supabase } from '@/lib/supabase';
import { parseLiveMode, type DecisionRow, type LiveMode } from '@/lib/callRoutingLiveSummary';

export const DECISIONS_PAGE_SIZE = 25;

/** All queries are scoped by the ACCOUNT OWNER id; RLS enforces the same scope and the manager permission again. */
export async function fetchLiveMode(accountOwnerId: string): Promise<LiveMode> {
  const { data, error } = await supabase
    .from('call_routing_configs')
    .select('live_mode')
    .eq('account_owner_id', accountOwnerId)
    .maybeSingle();
  if (error) throw error;
  return parseLiveMode((data as { live_mode?: unknown } | null)?.live_mode);
}

export async function updateLiveMode(accountOwnerId: string, userId: string, mode: LiveMode): Promise<LiveMode> {
  const { data, error } = await supabase
    .from('call_routing_configs')
    .update({ live_mode: mode, updated_by: userId })
    .eq('account_owner_id', accountOwnerId)
    .select('live_mode');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('no_routing_row');
  return parseLiveMode((data[0] as { live_mode?: unknown }).live_mode);
}

export async function fetchRecentDecisions(accountOwnerId: string, limit = DECISIONS_PAGE_SIZE): Promise<DecisionRow[]> {
  const { data, error } = await supabase
    .from('call_routing_decisions')
    .select('id, vapi_call_id, mode, config_version, matched_rule_id, matched_rule_kind, language_key, chosen_kind, applied_source, differs_from_legacy, emergency, human_requested, created_at')
    .eq('account_owner_id', accountOwnerId)
    .order('created_at', { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 100));
  if (error) throw error;
  return (data ?? []) as DecisionRow[];
}
