// supabase/functions/_shared/dlp/store.ts
//
// Edge-function side of DLP: load a tenant's policy, record detections in audit_log.
// Both are failure-safe by design:
//   - a failed policy read falls back to the protective defaults (never to "off");
//   - a failed audit write never blocks or breaks the user's request (it is logged server-side).
// Events carry counts by type and, for exports, row + column positions. Never the matched value.

import {
  DEFAULT_POLICY,
  normalizePolicy,
  type DlpOutcome,
  type DlpPolicy,
  type DlpSummary,
  type DlpSurface,
  type DlpType,
} from './policy.ts';

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const POLICY_TTL_MS = 60_000;
const FAILURE_TTL_MS = 5_000;
const CACHE_MAX = 500;
const cache = new Map<string, { policy: DlpPolicy; expires: number }>();

/** Test hook. */
export function clearDlpPolicyCache(): void {
  cache.clear();
}

/**
 * `getDb` is a thunk so a failure while constructing the client (missing env, wrong runtime) is caught here too.
 * No owner id (platform traffic such as the public site assistant) -> defaults.
 * A saved change takes effect within POLICY_TTL_MS in a warm function instance.
 */
export async function loadDlpPolicy(getDb: () => Db, ownerId: string | null | undefined): Promise<DlpPolicy> {
  if (!ownerId) return DEFAULT_POLICY;
  const now = Date.now();
  const hit = cache.get(ownerId);
  if (hit && hit.expires > now) return hit.policy;
  let policy = DEFAULT_POLICY;
  let ttl = FAILURE_TTL_MS;
  try {
    const { data, error } = await getDb().from('dlp_policies').select('policy').eq('user_id', ownerId).maybeSingle();
    if (error) throw error;
    policy = normalizePolicy(data?.policy ?? {});
    ttl = POLICY_TTL_MS;
  } catch (e) {
    console.error('dlp: policy lookup failed, using defaults', e instanceof Error ? e.message : String(e));
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(ownerId, { policy, expires: now + ttl });
  return policy;
}

export interface DlpEventInput {
  ownerId: string;
  surface: DlpSurface;
  outcome: DlpOutcome;
  summary: DlpSummary;
  /** What produced the content: dataset id, task name, report name. */
  source: string;
  targetTable?: string;
  targetId?: string;
  locations?: Array<{ row: number; column: string; type: DlpType }>;
  /** Who triggered it, when known (audit_log.actor_id). */
  actorId?: string | null;
}

export interface DlpAuditRow {
  user_id: string;
  actor_id: string | null;
  actor_email: string | null;
  action: 'dlp_blocked' | 'dlp_masked' | 'dlp_detected';
  target_table: string;
  target_id: string | null;
  metadata: Record<string, unknown>;
}

/** Pure: the audit row for a detection, or null when there was nothing to report. */
export function buildDlpAuditRow(e: DlpEventInput): DlpAuditRow | null {
  if (!e.summary.total) return null;
  const action = e.outcome === 'blocked' ? 'dlp_blocked' : e.outcome === 'masked' ? 'dlp_masked' : 'dlp_detected';
  return {
    user_id: e.ownerId,
    actor_id: e.actorId ?? null,
    actor_email: `dlp:${e.surface}`,
    action,
    target_table: e.targetTable ?? e.surface,
    target_id: e.targetId ?? null,
    metadata: {
      surface: e.surface,
      source: e.source.slice(0, 80),
      outcome: e.outcome,
      total: e.summary.total,
      counts: e.summary.byType,
      ...(e.locations?.length ? { locations: e.locations.slice(0, 50) } : {}),
    },
  };
}

export async function recordDlpEvent(getDb: () => Db, e: DlpEventInput): Promise<void> {
  const row = buildDlpAuditRow(e);
  if (!row) return;
  try {
    const { error } = await getDb().from('audit_log').insert(row);
    if (error) throw error;
  } catch (err) {
    console.error('dlp: audit write failed', err instanceof Error ? err.message : String(err));
  }
}
