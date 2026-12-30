import { supabase } from '@/lib/supabase';
import { GOVERNABLE_DATASETS, type DeletionRequest, type RetentionPolicy } from '@/lib/dataGovernance';

export type DatasetId = (typeof GOVERNABLE_DATASETS)[number]['id'];

/** Datasets the sweep job can anonymize. Every other dataset is deleted (see data-retention-sweep). */
export const ANONYMIZABLE: ReadonlySet<string> = new Set(['leads', 'calls']);
export const URGENT_DAYS = 3;
export const STEP_DAYS = 30;
export const MAX_DAYS = 36500;

export interface Draft {
  days: number | null;
  auto: boolean;
  anonymize: boolean;
  hold: boolean;
  reason: string;
}

export function toDraft(p?: RetentionPolicy): Draft {
  return {
    days: p?.retention_days ?? null,
    auto: p?.auto_delete_enabled ?? false,
    anonymize: p?.anonymize_instead_of_delete ?? true,
    hold: p?.legal_hold ?? false,
    reason: p?.legal_hold_reason ?? '',
  };
}

export function normalizeDays(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return Math.min(MAX_DAYS, Math.max(1, Math.round(value)));
}

export function isChanged(a: Draft, b: Draft): boolean {
  return a.days !== b.days || a.auto !== b.auto || a.anonymize !== b.anonymize || a.hold !== b.hold || a.reason !== b.reason;
}

/** True when the sweep job would act on this policy. */
export function isEnforced(d: Draft): boolean {
  return d.auto && !d.hold && d.days !== null;
}

/** True when saving `next` can make the sweep remove more data than `prev` did. */
export function isDestructive(dataset: string, prev: Draft, next: Draft): boolean {
  if (!isEnforced(next)) return false;
  if (!isEnforced(prev)) return true;
  const lostAnonymize = ANONYMIZABLE.has(dataset) && prev.anonymize && !next.anonymize;
  return (next.days as number) < (prev.days as number) || lostAnonymize;
}

export function toPatch(d: Draft) {
  return {
    retention_days: d.days,
    auto_delete_enabled: d.auto,
    anonymize_instead_of_delete: d.anonymize,
    legal_hold: d.hold,
    legal_hold_reason: d.hold ? d.reason.trim() || null : null,
  };
}

/** Live row count for one dataset; with `olderThanDays`, only rows the sweep would reach. */
export async function countRecords(dataset: DatasetId, ownerId: string, olderThanDays?: number): Promise<number> {
  let query = supabase.from(dataset).select('*', { count: 'exact', head: true }).eq('user_id', ownerId);
  if (olderThanDays !== undefined) {
    query = query.lt('created_at', new Date(Date.now() - olderThanDays * 86_400_000).toISOString());
  }
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

export function daysUntil(iso: string, now: number = Date.now()): number {
  const ms = new Date(iso).getTime() - now;
  return Number.isNaN(ms) ? 0 : Math.max(0, Math.ceil(ms / 86_400_000));
}

const OPEN: ReadonlySet<DeletionRequest['status']> = new Set(['grace_period', 'processing', 'blocked_legal_hold']);

export function isOpenRequest(r: DeletionRequest): boolean {
  return OPEN.has(r.status);
}

/** Open requests first (nearest execution date on top), then history (newest first). */
export function sortRequests(list: readonly DeletionRequest[]): DeletionRequest[] {
  return [...list].sort((a, b) => {
    const open = Number(isOpenRequest(b)) - Number(isOpenRequest(a));
    if (open) return open;
    return isOpenRequest(a) ? a.scheduled_for.localeCompare(b.scheduled_for) : b.created_at.localeCompare(a.created_at);
  });
}
