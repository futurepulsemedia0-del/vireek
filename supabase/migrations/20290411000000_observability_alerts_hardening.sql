/*
  # Observability alerts: single-flight lease, job heartbeat, heartbeat-aware schedule

  ## Why
  1. Two overlapping runs of the `observability-alerts` edge function read the same alert state and would notify twice.
     `observability_alert_lease` + `obs_alert_lease_acquire/release` give the function a short lease (the function
     fails OPEN if the lease RPC is unavailable, so a lock problem can never silence alerts).
  2. The alerter itself was not watched: `synthetic_cron_tick` is fire-and-forget, so a 401/500 from the function was
     invisible. The job is now registered in `public.job_heartbeats` (same registry as c2c-sweep etc.) and scheduled
     through `public.cron_dispatch`, which records the real HTTP result; `job_heartbeat_evaluate()` alerts on a missed
     window or repeated failures.

  ## Depends on (must already exist)
  20271102000000_synthetic_monitoring_slo.sql   public.synthetic_is_operator()
  20280402000000_voice_observability.sql         cron job 'vireek-obs-alerts', public.observability_alert_*
  20290306000000_scheduled_edge_jobs_and_heartbeats.sql   public.job_heartbeats, public.cron_dispatch()

  ## Secrets
  Uses the already provisioned `push_dispatch_secret` (== PUSH_DISPATCH_SECRET) and `edge_function_base_url`.
  If one is missing, cron_dispatch records `secret_not_configured:<name>` in job_heartbeats instead of doing nothing.

  ## Idempotent: tables IF NOT EXISTS, functions OR REPLACE, registry row upserted, cron job unscheduled-then-scheduled.

  ## Rollback
    select cron.unschedule('vireek-obs-alerts');
    select cron.schedule('vireek-obs-alerts', '0-58/2 * * * *', $$select public.synthetic_cron_tick('observability-alerts', '{}'::jsonb)$$);
    delete from public.job_heartbeats where job_name = 'observability-alerts';
    drop function if exists public.obs_alert_lease_acquire(text, text, integer), public.obs_alert_lease_release(text, text);
    drop table if exists public.observability_alert_lease;
*/

-- 1) Lease ---------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.observability_alert_lease (
  name       text PRIMARY KEY CHECK (name ~ '^[a-z0-9][a-z0-9_-]{0,62}$'),
  holder     text NOT NULL CHECK (char_length(holder) BETWEEN 1 AND 100),
  expires_at timestamptz NOT NULL
);
ALTER TABLE public.observability_alert_lease ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.observability_alert_lease FROM PUBLIC, anon, authenticated;

-- Returns true when the caller now holds the lease (free, expired, or already its own).
CREATE OR REPLACE FUNCTION public.obs_alert_lease_acquire(p_name text, p_holder text, p_ttl_seconds integer DEFAULT 110)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rows integer;
BEGIN
  IF NOT public.synthetic_is_operator() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.observability_alert_lease AS l (name, holder, expires_at)
  VALUES (p_name, p_holder, now() + make_interval(secs => greatest(10, least(coalesce(p_ttl_seconds, 110), 600))))
  ON CONFLICT (name) DO UPDATE
     SET holder = EXCLUDED.holder, expires_at = EXCLUDED.expires_at
   WHERE l.expires_at <= now() OR l.holder = EXCLUDED.holder;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows > 0;
END;
$$;
REVOKE ALL ON FUNCTION public.obs_alert_lease_acquire(text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.obs_alert_lease_acquire(text, text, integer) TO service_role;

-- Releases only the caller's own lease (a late release after expiry must not free someone else's).
CREATE OR REPLACE FUNCTION public.obs_alert_lease_release(p_name text, p_holder text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.synthetic_is_operator() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  UPDATE public.observability_alert_lease SET expires_at = now() WHERE name = p_name AND holder = p_holder;
END;
$$;
REVOKE ALL ON FUNCTION public.obs_alert_lease_release(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.obs_alert_lease_release(text, text) TO service_role;

-- 2) Heartbeat registry (every 2 min; 6 min grace = three missed ticks) ---------------------------
INSERT INTO public.job_heartbeats
  (job_name, kind, function_name, expected_interval_seconds, grace_seconds, timeout_ms, auth_header, secret_name, severity)
VALUES
  ('observability-alerts', 'edge', 'observability-alerts', 120, 360, 30000, 'x-push-dispatch-secret', 'push_dispatch_secret', 'SEV2')
ON CONFLICT (job_name) DO UPDATE SET
  kind = EXCLUDED.kind,
  function_name = EXCLUDED.function_name,
  expected_interval_seconds = EXCLUDED.expected_interval_seconds,
  grace_seconds = EXCLUDED.grace_seconds,
  timeout_ms = EXCLUDED.timeout_ms,
  auth_header = EXCLUDED.auth_header,
  secret_name = EXCLUDED.secret_name,
  severity = EXCLUDED.severity;

-- 3) Schedule through cron_dispatch (records the real HTTP result). Same job name, same cadence. ---
DO $$
BEGIN
  IF NOT (EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
          AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')) THEN
    RAISE NOTICE 'pg_cron and/or pg_net not installed: observability-alerts registered in job_heartbeats but NOT rescheduled';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'vireek-obs-alerts') THEN
    PERFORM cron.unschedule('vireek-obs-alerts');
  END IF;
  PERFORM cron.schedule('vireek-obs-alerts', '*/2 * * * *', $c$select public.cron_dispatch('observability-alerts')$c$);
END;
$$;
