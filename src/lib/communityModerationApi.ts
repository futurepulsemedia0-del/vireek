import { supabase } from '@/lib/supabase';

// ============================================================
// MODERATION API (report abuse + staff queue) — see docs/community/community-program.md
// All writes go through SECURITY DEFINER RPCs; staff RPCs re-check profiles.is_staff on the server.
// ============================================================

export type CommunityTargetType = 'thread' | 'reply';
export type CommunityReportStatus = 'open' | 'actioned' | 'dismissed';

export interface ModerationQueueItem {
  id: string;
  target_type: CommunityTargetType;
  target_id: string;
  thread_id: string;
  reason: 'spam' | 'harassment' | 'off_topic' | 'sensitive_data' | 'other';
  details: string | null;
  status: CommunityReportStatus;
  created_at: string;
  resolved_at: string | null;
  resolution_note: string | null;
  open_reports_on_target: number;
  thread_title: string | null;
  excerpt: string | null;
  author_name: string | null;
  is_hidden: boolean;
}

export interface ModerationMetrics {
  days: number;
  open_reports: number;
  oldest_open_hours: number | null;
  reports_in_window: number;
  actioned_in_window: number;
  dismissed_in_window: number;
  median_hours_to_resolve: number | null;
  hidden_items: number;
  posts_in_window: number;
}

/** UI hint only — the RPCs enforce staff access server-side. */
export async function fetchIsCommunityModerator(userId: string): Promise<boolean> {
  const { data, error } = await supabase.from('profiles').select('is_staff').eq('id', userId).maybeSingle();
  if (error) return false;
  return Boolean((data as { is_staff?: boolean } | null)?.is_staff);
}

export async function reportCommunityContent(input: {
  targetType: CommunityTargetType;
  targetId: string;
  reason: string;
  details?: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('report_community_content', {
    p_target_type: input.targetType,
    p_target_id: input.targetId,
    p_reason: input.reason,
    p_details: input.details?.trim() ? input.details.trim() : null,
  });
  if (error) throw error;
  return data as string;
}

export async function fetchModerationQueue(status: CommunityReportStatus = 'open', limit = 50): Promise<ModerationQueueItem[]> {
  const { data, error } = await supabase.rpc('community_moderation_queue', { p_status: status, p_limit: limit });
  if (error) throw error;
  return (data as ModerationQueueItem[] | null) ?? [];
}

export async function resolveCommunityReport(input: {
  reportId: string;
  resolution: 'actioned' | 'dismissed';
  hide?: boolean;
  note?: string;
}): Promise<void> {
  const { error } = await supabase.rpc('resolve_community_report', {
    p_report_id: input.reportId,
    p_resolution: input.resolution,
    p_hide: Boolean(input.hide),
    p_note: input.note?.trim() ? input.note.trim() : null,
  });
  if (error) throw error;
}

export async function setCommunityContentHidden(
  targetType: CommunityTargetType,
  targetId: string,
  hidden: boolean,
  reason?: string,
): Promise<void> {
  const { error } = await supabase.rpc('set_community_content_hidden', {
    p_target_type: targetType,
    p_target_id: targetId,
    p_hidden: hidden,
    p_reason: reason?.trim() ? reason.trim() : null,
  });
  if (error) throw error;
}

export async function fetchModerationMetrics(days = 30): Promise<ModerationMetrics> {
  const { data, error } = await supabase.rpc('community_moderation_metrics', { p_days: days });
  if (error) throw error;
  return data as ModerationMetrics;
}
