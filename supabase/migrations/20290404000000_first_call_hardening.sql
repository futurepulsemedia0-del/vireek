/*
  # First Call hardening ("Call Sarah now")
  - A browser attempt or a lost provider webhook could leave a session "in flight" forever, blocking every later ring.
  - Dialling is now claimed atomically (no double ring) with per-account and per-destination limits.
  - Schedules the "text me when ready" sweep and expires parked phone numbers after 30 days.

  ## Rollback (re-deploy the previous function first)
    SELECT cron.unschedule('vireek-first-call-sweep');
    DROP FUNCTION IF EXISTS public.first_call_cron_tick(), public.fcs_claim_dial(uuid, text, text, text, timestamptz, int, int, int), public.fcs_expire_stale(uuid);
    DROP INDEX IF EXISTS public.uq_fcs_one_active_phone, public.idx_fcs_dest_dialed;
    CREATE UNIQUE INDEX IF NOT EXISTS uq_fcs_one_active ON public.first_call_sessions (user_id) WHERE status IN ('created','ringing','in_call');
    (the three new columns are harmless and can stay)
*/

ALTER TABLE public.first_call_sessions
  ADD COLUMN IF NOT EXISTS dest_hash text,
  ADD COLUMN IF NOT EXISTS dialed_at timestamptz,
  ADD COLUMN IF NOT EXISTS notify_attempts integer NOT NULL DEFAULT 0;

-- Backfill so attempts already placed keep counting against the limits.
UPDATE public.first_call_sessions SET dialed_at = requested_at
 WHERE dialed_at IS NULL AND channel = 'phone' AND vapi_call_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.fcs_expire_stale(p_owner uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Ring never reported back.
  UPDATE first_call_sessions SET status = 'failed', failure_code = 'provider_error', completed_at = now(), updated_at = now()
   WHERE (p_owner IS NULL OR user_id = p_owner) AND channel = 'phone' AND status IN ('created', 'ringing')
     AND requested_at < now() - interval '5 minutes';
  -- Answered, but the end-of-call event was lost (demo calls are capped at 5 minutes).
  UPDATE first_call_sessions SET status = 'completed', completed_at = now(), updated_at = now()
   WHERE (p_owner IS NULL OR user_id = p_owner) AND status = 'in_call'
     AND coalesce(answered_at, requested_at) < now() - interval '15 minutes';
  -- Browser tab closed before connecting.
  UPDATE first_call_sessions SET status = 'canceled', failure_code = 'canceled', completed_at = now(), updated_at = now()
   WHERE (p_owner IS NULL OR user_id = p_owner) AND channel = 'browser' AND status = 'created'
     AND requested_at < now() - interval '10 minutes';
  -- Data minimisation: a parked number is not kept indefinitely.
  UPDATE first_call_sessions SET status = 'canceled', completed_at = now(), updated_at = now(),
         notify_when_ready = false, notify_phone_e164 = NULL
   WHERE (p_owner IS NULL OR user_id = p_owner) AND status = 'waiting_for_number'
     AND requested_at < now() - interval '30 days';
END $$;

SELECT public.fcs_expire_stale(NULL);

DROP INDEX IF EXISTS public.uq_fcs_one_active;
CREATE UNIQUE INDEX IF NOT EXISTS uq_fcs_one_active_phone
  ON public.first_call_sessions (user_id) WHERE channel = 'phone' AND status IN ('created', 'ringing', 'in_call');
CREATE INDEX IF NOT EXISTS idx_fcs_dest_dialed
  ON public.first_call_sessions (dest_hash, dialed_at) WHERE dest_hash IS NOT NULL;

CREATE OR REPLACE FUNCTION public.fcs_claim_dial(
  p_owner uuid, p_dest_hash text, p_calling_code text, p_last4 text, p_signup_at timestamptz,
  p_per_hour int, p_per_day int, p_per_dest_day int)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  -- Serialise per account, then per destination (fixed order, so no deadlock).
  PERFORM pg_advisory_xact_lock(hashtextextended('fcs:owner:' || p_owner::text, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('fcs:dest:' || p_dest_hash, 0));
  PERFORM public.fcs_expire_stale(p_owner);

  SELECT id INTO v_id FROM first_call_sessions
   WHERE user_id = p_owner AND channel = 'phone' AND status IN ('created', 'ringing', 'in_call');
  IF v_id IS NOT NULL THEN RETURN jsonb_build_object('outcome', 'reused', 'id', v_id); END IF;

  IF (SELECT count(*) FROM first_call_sessions WHERE user_id = p_owner AND dialed_at > now() - interval '1 hour') >= p_per_hour THEN
    RETURN jsonb_build_object('outcome', 'rate_limited', 'retry_after', 3600);
  END IF;
  IF (SELECT count(*) FROM first_call_sessions WHERE user_id = p_owner AND dialed_at > now() - interval '1 day') >= p_per_day
     OR (SELECT count(*) FROM first_call_sessions WHERE dest_hash = p_dest_hash AND dialed_at > now() - interval '1 day') >= p_per_dest_day THEN
    RETURN jsonb_build_object('outcome', 'rate_limited', 'retry_after', 21600);
  END IF;

  INSERT INTO first_call_sessions (user_id, channel, status, phone_calling_code, phone_last4, signup_at, dest_hash, dialed_at)
  VALUES (p_owner, 'phone', 'created', p_calling_code, p_last4, p_signup_at, p_dest_hash, now())
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('outcome', 'claimed', 'id', v_id);
END $$;

CREATE OR REPLACE FUNCTION public.first_call_cron_tick()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_base text := current_setting('app.settings.edge_function_base_url', true);
  v_secret text := current_setting('app.settings.push_dispatch_secret', true);
BEGIN
  IF coalesce(v_base, '') = '' OR coalesce(v_secret, '') = '' THEN RETURN; END IF;
  PERFORM net.http_post(
    url := v_base || '/first-call-start',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-dispatch-secret', v_secret),
    body := '{"action":"sweep"}'::jsonb);
END $$;

REVOKE ALL ON FUNCTION public.fcs_expire_stale(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fcs_claim_dial(uuid, text, text, text, timestamptz, int, int, int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.first_call_cron_tick() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fcs_expire_stale(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fcs_claim_dial(uuid, text, text, text, timestamptz, int, int, int) TO service_role;
GRANT EXECUTE ON FUNCTION public.first_call_cron_tick() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('vireek-first-call-sweep', '*/5 * * * *', $c$select public.first_call_cron_tick()$c$);
  ELSE
    RAISE NOTICE 'pg_cron not installed: call first-call-start {"action":"sweep"} every 5 minutes from your scheduler';
  END IF;
END $$;
