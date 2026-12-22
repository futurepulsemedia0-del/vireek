/*
  Carrier forwarding wizard hardening (extends 20281101000000_voice_resilience.sql; no table is dropped or renamed).

  1. At most ONE pending test per (account, Vireek number): backfill closes stale/duplicate pending rows, then a partial
     unique index enforces it.
  2. voice_forward_check_start(): atomic hourly cap + single-pending rule + DB-authoritative expiry. Replaces the
     count-then-insert sequence in the edge function (race: parallel requests could exceed the cap).
  3. voice_forward_checks_sweep(): closes pending checks nobody polled. Status 'expired' = inconclusive (never counted
     as a failed or passed test). Internal pg_cron job, no HTTP hop, no secret. SKIP LOCKED makes overlapping runs safe.
  4. voice_audit_event(): service-role write path into the existing append-only audit_log with an EXPLICIT actor
     (log_audit_event() uses auth.uid(), which is NULL for service-role callers).
  5. Kill-switch flag voice_carrier_test_calls (ON by default so current behaviour is unchanged).

  Rollback: supabase/rollback/20290410000001_carrier_forwarding_hardening.rollback.sql
*/

-- 1. backfill, then constraint -------------------------------------------------------------------------------------
UPDATE public.voice_forward_checks
   SET status = 'expired', finished_at = COALESCE(finished_at, now())
 WHERE status = 'pending' AND expires_at < now();

WITH ranked AS (
  SELECT id, row_number() OVER (PARTITION BY user_id, vireek_number ORDER BY started_at DESC, id DESC) AS rn
    FROM public.voice_forward_checks
   WHERE status = 'pending'
)
UPDATE public.voice_forward_checks c
   SET status = 'expired', finished_at = COALESCE(c.finished_at, now())
  FROM ranked r
 WHERE c.id = r.id AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_vfchk_one_pending
  ON public.voice_forward_checks (user_id, vireek_number) WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_vfchk_pending_expiry
  ON public.voice_forward_checks (expires_at) WHERE status = 'pending';

-- 2. atomic start --------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.voice_forward_check_start(
  p_user uuid, p_kind text, p_business text, p_vireek text, p_probe text,
  p_ring integer DEFAULT 20, p_max_per_hour integer DEFAULT 5
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ring integer := LEAST(30, GREATEST(5, COALESCE(p_ring, 20)));
  v_cap  integer := LEAST(20, GREATEST(1, COALESCE(p_max_per_hour, 5)));
  v_id   uuid;
  v_pending uuid;
BEGIN
  IF p_user IS NULL THEN RAISE EXCEPTION 'user required' USING ERRCODE = '22023'; END IF;
  -- Serialise all starts of one account; released at transaction end.
  PERFORM pg_advisory_xact_lock(hashtextextended('voice_forward_check_start:' || p_user::text, 0));

  UPDATE public.voice_forward_checks
     SET status = 'expired', finished_at = COALESCE(finished_at, now())
   WHERE user_id = p_user AND status = 'pending' AND expires_at < now();

  IF (SELECT count(*) FROM public.voice_forward_checks WHERE user_id = p_user AND started_at > now() - interval '1 hour') >= v_cap THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'rate_limited');
  END IF;

  SELECT id INTO v_pending FROM public.voice_forward_checks
   WHERE user_id = p_user AND vireek_number = p_vireek AND status = 'pending' LIMIT 1;
  IF v_pending IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_pending', 'check_id', v_pending);
  END IF;

  INSERT INTO public.voice_forward_checks (user_id, kind, business_number, vireek_number, probe_from, ring_seconds, expires_at)
  VALUES (p_user, p_kind, p_business, p_vireek, p_probe, v_ring, now() + make_interval(secs => v_ring + 35))
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END $$;
REVOKE ALL ON FUNCTION public.voice_forward_check_start(uuid, text, text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.voice_forward_check_start(uuid, text, text, text, text, integer, integer) TO service_role;

-- 3. bounded sweep -------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.voice_forward_checks_sweep(p_limit integer DEFAULT 200)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  WITH due AS (
    SELECT id FROM public.voice_forward_checks
     WHERE status = 'pending' AND expires_at < now() - interval '2 minutes'
     ORDER BY expires_at
     LIMIT LEAST(1000, GREATEST(1, COALESCE(p_limit, 200)))
     FOR UPDATE SKIP LOCKED
  )
  UPDATE public.voice_forward_checks c
     SET status = 'expired', finished_at = COALESCE(c.finished_at, now())
    FROM due WHERE c.id = due.id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.voice_forward_checks_sweep(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.voice_forward_checks_sweep(integer) TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('vireek-voice-forward-sweep', '*/5 * * * *', $c$select public.voice_forward_checks_sweep(200)$c$);
  ELSE
    RAISE NOTICE 'pg_cron not installed: schedule select public.voice_forward_checks_sweep(200) every 5 minutes externally';
  END IF;
END $$;

-- 4. audit write path ----------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.voice_audit_event(p_owner uuid, p_actor uuid, p_action text, p_target_table text DEFAULT NULL, p_target_id text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.audit_log (user_id, actor_id, actor_email, action, target_table, target_id)
  VALUES (p_owner, p_actor, (SELECT email FROM auth.users WHERE id = p_actor), left(p_action, 120), left(p_target_table, 120), left(p_target_id, 200));
END $$;
REVOKE ALL ON FUNCTION public.voice_audit_event(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.voice_audit_event(uuid, uuid, text, text, text) TO service_role;

-- 5. kill-switch flag (ON: current behaviour; turn OFF to stop all outbound wizard test calls) ----------------------
INSERT INTO public.feature_flags (key, name, description, enabled, rollout_pct)
VALUES ('voice_carrier_test_calls', 'Carrier forwarding test calls', 'Kill switch for outbound test calls placed by the carrier forwarding wizard.', true, 100)
ON CONFLICT (key) DO NOTHING;
