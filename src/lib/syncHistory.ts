/** Freshness of a connection against a 24-hour SLA, plus the failure count of the given runs. */
export const SYNC_SLA_MS = 24 * 3_600_000;

export function summarizeRuns(runs: readonly { status: string }[], lastSyncedAt: string | null, now: number) {
  return {
    late: !lastSyncedAt || now - Date.parse(lastSyncedAt) > SYNC_SLA_MS,
    failed: runs.filter((r) => r.status === 'failed').length,
    total: runs.length,
  };
}
