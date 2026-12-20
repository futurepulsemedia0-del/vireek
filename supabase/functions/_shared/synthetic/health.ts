/**
 * Synthetic probe health summary: pure logic (no I/O, no Deno APIs).
 * Input rows come from the DB function public.synthetic_probe_health().
 */

export type ProbeHealthStatus = 'ok' | 'stale' | 'probe_errors';

export interface ProbeHealthRow {
  target_id: string;
  region: string;
  status: string;
}

export interface ProbeHealthSummary {
  ok: boolean;
  /** At most 300 characters (job_heartbeats.last_error limit). Regions and statuses only, never numbers or labels. */
  detail: string | null;
}

const KNOWN: ReadonlySet<string> = new Set(['ok', 'stale', 'probe_errors']);
const MAX_LISTED = 5;
const MAX_DETAIL = 300;

/** `paused` is true while SYNTHETIC_PROBE_ENABLED=false: a deliberate stop must not page anyone. */
export function summarizeProbeHealth(rows: ProbeHealthRow[] | null | undefined, paused: boolean): ProbeHealthSummary {
  if (paused) return { ok: true, detail: null };
  const bad = (rows ?? []).filter((r) => r.status !== 'ok');
  if (bad.length === 0) return { ok: true, detail: null };
  const listed = bad.slice(0, MAX_LISTED).map((r) => {
    const status = KNOWN.has(r.status) ? r.status : 'unknown';
    const region = /^[a-z0-9-]{2,32}$/.test(r.region) ? r.region : 'region';
    return `${region}:${status}`;
  });
  const more = bad.length > MAX_LISTED ? ` +${bad.length - MAX_LISTED} more` : '';
  return { ok: false, detail: `${bad.length} probe target(s) not healthy: ${listed.join(', ')}${more}`.slice(0, MAX_DETAIL) };
}

export function isProbePaused(envValue: string | null | undefined): boolean {
  return (envValue ?? '').trim().toLowerCase() === 'false';
}
