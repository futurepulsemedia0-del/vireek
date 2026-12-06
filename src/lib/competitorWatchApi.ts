/**
 * Competitive-intelligence tracker — data access. Staff only: reads and writes are enforced by RLS
 * (is_vireek_staff) and by column-level grants; the fetch itself runs in the competitor-watch-run edge function.
 * Vireek-internal data, so there is no account scoping.
 */
import { supabase } from '@/lib/supabase';
import type { CompetitorWatchRow, RunResult, SnapshotRow, WatchPayload } from '@/lib/competitorWatch';

export type WatchErrorCode = 'forbidden' | 'duplicate' | 'limit' | 'invalid' | 'unknown';

export class CompetitorWatchApiError extends Error {
  constructor(public readonly code: WatchErrorCode) {
    super(code);
    this.name = 'CompetitorWatchApiError';
  }
}

interface PgError { code?: string; message?: string }

const toError = (e: PgError): CompetitorWatchApiError => {
  if (e.code === '42501') return new CompetitorWatchApiError('forbidden');
  if (e.code === '23505') return new CompetitorWatchApiError('duplicate');
  if (e.code === '22023') return new CompetitorWatchApiError(e.message?.includes('limit') ? 'limit' : 'invalid');
  if (e.code === '23514') return new CompetitorWatchApiError('invalid');
  return new CompetitorWatchApiError('unknown');
};

// content_text is never selected: the column is not granted to signed-in users.
const COLUMNS =
  'id, competitor, source_url, source_kind, enabled, last_checked_at, last_status, last_error_code, last_changed_at, change_summary, created_at';

export async function fetchSources(): Promise<CompetitorWatchRow[]> {
  const { data, error } = await supabase.from('competitor_watch').select(COLUMNS).order('competitor', { ascending: true }).limit(200);
  if (error) throw toError(error);
  return (data as unknown as CompetitorWatchRow[]) ?? [];
}

export async function fetchSnapshots(watchId: string, limit = 10): Promise<SnapshotRow[]> {
  const { data, error } = await supabase
    .from('competitor_watch_snapshots')
    .select('id, checked_at, added_count, removed_count, summary, diff')
    .eq('watch_id', watchId)
    .order('checked_at', { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 50));
  if (error) throw toError(error);
  return (data as unknown as SnapshotRow[]) ?? [];
}

export async function createSource(payload: WatchPayload): Promise<void> {
  const { error } = await supabase.from('competitor_watch').insert(payload);
  if (error) throw toError(error);
}

export async function setSourceEnabled(id: string, enabled: boolean): Promise<void> {
  const { data, error } = await supabase.from('competitor_watch').update({ enabled }).eq('id', id).select('id');
  if (error) throw toError(error);
  // RLS filters rows silently: zero rows updated means "not allowed or gone".
  if (!data || data.length === 0) throw new CompetitorWatchApiError('forbidden');
}

export async function deleteSource(id: string): Promise<void> {
  const { data, error } = await supabase.from('competitor_watch').delete().eq('id', id).select('id');
  if (error) throw toError(error);
  if (!data || data.length === 0) throw new CompetitorWatchApiError('forbidden');
}

/** Runs the check through the edge function. No id = every enabled source that is due (max 25). */
export async function runCheck(watchId?: string): Promise<RunResult[]> {
  const { data, error } = await supabase.functions.invoke('competitor-watch-run', { body: watchId ? { watch_id: watchId } : {} });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    throw new CompetitorWatchApiError(status === 403 || status === 401 ? 'forbidden' : 'unknown');
  }
  const body = data as { ok?: boolean; results?: RunResult[] } | null;
  if (!body?.ok || !Array.isArray(body.results)) throw new CompetitorWatchApiError('unknown');
  return body.results;
}
