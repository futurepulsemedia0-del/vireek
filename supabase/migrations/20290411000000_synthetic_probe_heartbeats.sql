/*
  # Synthetic probe dead-man switch

  ## Why
  The synthetic probe (20271102000000_synthetic_monitoring_slo.sql) only alerts when it produces
  SLI events. If it stops producing them (cron not scheduled, pg_net / app.settings missing so
  synthetic_cron_tick silently returns, VAPI_PRIVATE_KEY missing, every run ends with status
  'error'), no SLI events exist, slo-evaluate sees no data and nobody is told.

  ## What
  1. public.synthetic_probe_health(): per active target, 'ok' | 'stale' | 'probe_errors'.
       reference = last finished run with status passed/failed (the probe reached a product verdict),
                   or the target's created_at when there is none yet.
       ok            now() <= reference + max(3 x interval_minutes, 20 minutes)
       probe_errors  overdue, but runs were started after the reference (all ended in error / never finished)
       stale         overdue and no run was started at all
  2. Four monitor-only rows (kind 'sql') in the existing job_heartbeats registry. The edge functions
     record beats with job_heartbeat_beat(); the existing job_heartbeat_evaluate() opens/resolves
     alerts and notifies Slack / PagerDuty. Nothing here reaches the public status feed.

  ## Requires
  20271102000000_synthetic_monitoring_slo.sql, 20290306000000_scheduled_edge_jobs_and_heartbeats.sql.

  ## Idempotent. Rollback:
    delete from public.job_heartbeats where job_name in
      ('synthetic-probe-dispatch','synthetic-probe-verify','synthetic-probe-health','slo-evaluate');
    drop function if exists public.synthetic_probe_health();
*/

CREATE OR REPLACE FUNCTION public.synthetic_probe_health()
RETURNS TABLE (target_id uuid, region text, status text, last_verdict_at timestamptz, overdue_after timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT t.id,
         t.region,
         CASE
           WHEN now() <= x.overdue_after THEN 'ok'
           WHEN EXISTS (
             SELECT 1 FROM public.synthetic_probe_runs r
              WHERE r.target_id = t.id AND r.started_at > x.reference
           ) THEN 'probe_errors'
           ELSE 'stale'
         END,
         x.last_verdict_at,
         x.overdue_after
    FROM public.synthetic_probe_targets t
    CROSS JOIN LATERAL (
      SELECT v.last_verdict_at,
             coalesce(v.last_verdict_at, t.created_at) AS reference,
             coalesce(v.last_verdict_at, t.created_at)
               + make_interval(mins => greatest(t.interval_minutes * 3, 20)) AS overdue_after
        FROM (
          SELECT max(r.finished_at) AS last_verdict_at
            FROM public.synthetic_probe_runs r
           WHERE r.target_id = t.id AND r.status IN ('passed', 'failed')
        ) v
    ) x
   WHERE t.active
   ORDER BY t.region, t.id;
$$;
REVOKE ALL ON FUNCTION public.synthetic_probe_health() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.synthetic_probe_health() TO service_role;

-- Monitor-only registry rows: cron_dispatch() only dispatches kind 'edge', so these never trigger a call.
-- The upsert refreshes configuration only; run state (last_*, consecutive_failures, enabled) survives.
INSERT INTO public.job_heartbeats
  (job_name, kind, function_name, expected_interval_seconds, grace_seconds, severity)
VALUES
  ('synthetic-probe-dispatch', 'sql', 'synthetic-probe', 60,  180, 'SEV2'),
  ('synthetic-probe-verify',   'sql', 'synthetic-probe', 60,  180, 'SEV2'),
  ('slo-evaluate',             'sql', 'slo-evaluate',    300, 600, 'SEV2'),
  ('synthetic-probe-health',   'sql', 'synthetic-probe', 300, 600, 'SEV2')
ON CONFLICT (job_name) DO UPDATE SET
  kind = EXCLUDED.kind,
  function_name = EXCLUDED.function_name,
  expected_interval_seconds = EXCLUDED.expected_interval_seconds,
  grace_seconds = EXCLUDED.grace_seconds,
  severity = EXCLUDED.severity;
