/**
 * Call-routing runtime: version history, rollback and shadow/live statistics.
 * Pure helpers (`deriveRuntimeMode`, `summarizeDecisions`, `mapRoutingError`) are unit-tested; the rest is thin Supabase I/O.
 * Writes only ever go through the SECURITY DEFINER RPCs (call_routing_publish / call_routing_rollback);
 * RLS and the RPCs enforce tenant scope and the can_manage_numbers permission again on the server.
 */
import { supabase } from '@/lib/supabase';

export type RuntimeMode = 'off' | 'shadow' | 'live';

/** `call_routing_live` only counts when `call_routing_runtime` is also on (same rule as the edge runtime). */
export function deriveRuntimeMode(runtimeOn: boolean, liveOn: boolean): RuntimeMode {
  if (!runtimeOn) return 'off';
  return liveOn ? 'live' : 'shadow';
}

export interface VersionRow {
  version: number;
  action: 'publish' | 'rollback';
  rolledBackFrom: number | null;
  createdAt: string;
}

export const HISTORY_LIMIT = 20;
export const STATS_WINDOW_DAYS = 7;
export const STATS_ROW_CAP = 2000;

export async function fetchVersions(accountOwnerId: string): Promise<VersionRow[]> {
  const { data, error } = await supabase
    .from('call_routing_versions')
    .select('version, action, rolled_back_from, created_at')
    .eq('account_owner_id', accountOwnerId)
    .order('version', { ascending: false })
    .limit(HISTORY_LIMIT);
  if (error) throw error;
  return ((data ?? []) as { version: number; action: string; rolled_back_from: number | null; created_at: string }[]).map((r) => ({
    version: r.version,
    action: r.action === 'rollback' ? 'rollback' : 'publish',
    rolledBackFrom: r.rolled_back_from ?? null,
    createdAt: r.created_at,
  }));
}

export interface DecisionStats {
  total: number;
  /** 0-100, integer; null when there is nothing to compare. */
  agreePercent: number | null;
  errors: number;
}

export function summarizeDecisions(rows: { agrees: boolean | null; error_code: string | null }[]): DecisionStats {
  const total = rows.length;
  if (total === 0) return { total: 0, agreePercent: null, errors: 0 };
  const errors = rows.filter((r) => !!r.error_code).length;
  const comparable = rows.filter((r) => !r.error_code);
  const agree = comparable.filter((r) => r.agrees === true).length;
  return { total, agreePercent: comparable.length === 0 ? null : Math.round((agree / comparable.length) * 100), errors };
}

export async function fetchDecisionStats(accountOwnerId: string, now: Date = new Date()): Promise<DecisionStats> {
  const since = new Date(now.getTime() - STATS_WINDOW_DAYS * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from('call_routing_decisions')
    .select('agrees, error_code')
    .eq('account_owner_id', accountOwnerId)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(STATS_ROW_CAP);
  if (error) throw error;
  return summarizeDecisions((data ?? []) as { agrees: boolean | null; error_code: string | null }[]);
}

export type RoutingErrorKind = 'conflict' | 'invalid' | 'forbidden' | 'unknown';

/** Maps the SQLSTATE the RPCs raise (40001 conflict, 22023 invalid, 42501/28000 not allowed) to a UI message key. */
export function mapRoutingError(err: unknown): RoutingErrorKind {
  const code = typeof err === 'object' && err !== null ? String((err as { code?: unknown }).code ?? '') : '';
  if (code === '40001') return 'conflict';
  if (code === '22023') return 'invalid';
  if (code === '42501' || code === '28000') return 'forbidden';
  return 'unknown';
}

export class RoutingRollbackError extends Error {
  readonly kind: RoutingErrorKind;
  constructor(kind: RoutingErrorKind) {
    super(`rollback_${kind}`);
    this.name = 'RoutingRollbackError';
    this.kind = kind;
  }
}

/** Re-publishes an earlier version as a NEW version (history is never rewritten). */
export async function rollbackRouting(targetVersion: number, currentVersion: number): Promise<void> {
  const { error } = await supabase.rpc('call_routing_rollback', { p_target_version: targetVersion, p_expected_version: currentVersion });
  if (error) throw new RoutingRollbackError(mapRoutingError(error));
}
