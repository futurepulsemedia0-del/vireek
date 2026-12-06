/**
 * Competitive-intelligence tracker — pure types, vocabulary and validation (no I/O).
 * Mirrors the CHECK constraints in supabase/migrations/20290315000000_competitor_watch.sql; the database is the
 * trust boundary and the edge function re-validates every URL (SSRF) at fetch time. This file only gives fast,
 * translatable feedback in the staff form.
 */

export const SOURCE_KINDS = ['pricing', 'changelog', 'other'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const WATCH_STATUSES = ['first_snapshot', 'unchanged', 'changed', 'blocked_robots', 'failed'] as const;
export type WatchStatus = (typeof WATCH_STATUSES)[number];

export const LIMITS = { competitor: 120, url: 2000, minUrl: 12, maxSources: 100 } as const;

/** A source not checked for this long is shown as stale (nothing runs on a timer: staff press "Check"). */
export const STALE_AFTER_DAYS = 30;

export interface CompetitorWatchRow {
  id: string;
  competitor: string;
  source_url: string;
  source_kind: SourceKind;
  enabled: boolean;
  last_checked_at: string | null;
  last_status: WatchStatus | null;
  last_error_code: string | null;
  last_changed_at: string | null;
  change_summary: string | null;
  created_at: string;
}

export interface SnapshotRow {
  id: string;
  checked_at: string;
  added_count: number;
  removed_count: number;
  summary: string;
  diff: { added?: string[]; removed?: string[]; truncated?: boolean } | null;
}

export interface WatchDraft {
  competitor: string;
  sourceUrl: string;
  sourceKind: SourceKind;
}

export type DraftErrorKey = 'competitorRequired' | 'competitorTooLong' | 'urlRequired' | 'urlInvalid' | 'urlNotHttps' | 'urlCredentials' | 'urlTooLong';
export type DraftErrors = Partial<Record<keyof WatchDraft, DraftErrorKey>>;

export interface WatchPayload {
  competitor: string;
  source_url: string;
  source_kind: SourceKind;
}

export const emptyDraft = (): WatchDraft => ({ competitor: '', sourceUrl: '', sourceKind: 'pricing' });

export function validateDraft(d: WatchDraft): { ok: true; payload: WatchPayload } | { ok: false; errors: DraftErrors } {
  const errors: DraftErrors = {};
  const competitor = d.competitor.trim();
  const raw = d.sourceUrl.trim();

  if (!competitor) errors.competitor = 'competitorRequired';
  else if (competitor.length > LIMITS.competitor) errors.competitor = 'competitorTooLong';

  if (!raw) errors.sourceUrl = 'urlRequired';
  else if (raw.length > LIMITS.url) errors.sourceUrl = 'urlTooLong';
  else {
    let u: URL | null = null;
    try {
      u = new URL(raw);
    } catch {
      errors.sourceUrl = 'urlInvalid';
    }
    if (u) {
      if (u.protocol !== 'https:') errors.sourceUrl = 'urlNotHttps';
      else if (u.username || u.password) errors.sourceUrl = 'urlCredentials';
      else if (raw.length < LIMITS.minUrl || /\s/.test(raw)) errors.sourceUrl = 'urlInvalid';
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  // Store the URL as typed (trimmed): the unique index and the "immutable URL" rule work on exactly this text.
  return { ok: true, payload: { competitor, source_url: raw, source_kind: d.sourceKind } };
}

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** `now` is injected so the function stays pure and testable. */
export function isStale(lastCheckedAt: string | null, now: Date): boolean {
  if (!lastCheckedAt) return false; // never checked is "pending", not "stale"
  const t = Date.parse(lastCheckedAt);
  return Number.isFinite(t) && now.getTime() - t > STALE_AFTER_DAYS * 86_400_000;
}

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
export function statusTone(s: WatchStatus | null): StatusTone {
  switch (s) {
    case 'changed': return 'warning';
    case 'unchanged': return 'success';
    case 'first_snapshot': return 'info';
    case 'blocked_robots': return 'danger';
    case 'failed': return 'danger';
    default: return 'neutral';
  }
}

/** Rows that changed most recently first; never-checked rows last; ties by competitor name. */
export function sortSources(rows: readonly CompetitorWatchRow[]): CompetitorWatchRow[] {
  const ts = (r: CompetitorWatchRow) => (r.last_changed_at ? Date.parse(r.last_changed_at) : -1);
  return [...rows].sort((a, b) => ts(b) - ts(a) || a.competitor.localeCompare(b.competitor) || a.source_url.localeCompare(b.source_url));
}

/** Result shape returned by the competitor-watch-run edge function. */
export interface RunResult {
  id: string;
  competitor: string;
  status: WatchStatus | 'skipped_recent' | 'skipped_busy';
  code?: string;
  summary?: string;
}

export function summarizeRun(results: readonly RunResult[]): { checked: number; changed: number; problems: number; skipped: number } {
  let checked = 0, changed = 0, problems = 0, skipped = 0;
  for (const r of results) {
    if (r.status === 'skipped_recent' || r.status === 'skipped_busy') skipped++;
    else {
      checked++;
      if (r.status === 'changed') changed++;
      if (r.status === 'failed' || r.status === 'blocked_robots') problems++;
    }
  }
  return { checked, changed, problems, skipped };
}
