/*
  # Homeowner PWA: web push for "your technician is on the way"

  Homeowners have no account: the per-job secret `jobs.reschedule_token` is their credential (same model as
  get_job_tracking). This migration adds:
    1. homeowner_push_subscriptions  - one row per browser push endpoint, bound to ONE job.
       RLS enabled with NO policies and all table grants revoked: only the SECURITY DEFINER functions below and the
       service role (edge function send-homeowner-push) can touch it. Push endpoints are never readable by anon/authenticated.
    2. homeowner_push_subscribe / homeowner_push_unsubscribe - token-gated RPCs (anon + authenticated).
       Respect business_profile.allow_live_tracking (same opt-in as the tracking page); max 5 active devices per job;
       closed jobs refuse new subscriptions; unknown / disabled tokens get one generic answer (no token oracle).
    3. dispatch_homeowner_push trigger on jobs - posts {job_id, kind} to the send-homeowner-push edge function when
       job_status or eta_minutes changes AND an active subscription exists. It never blocks or fails a job update.

  Idempotent: safe to run more than once. Rollback: see the bottom of this file.
  Required config (already used by the staff push trigger): app.settings.edge_function_base_url, app.settings.push_dispatch_secret.
*/

CREATE TABLE IF NOT EXISTS public.homeowner_push_subscriptions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id           uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  account_owner_id uuid NOT NULL,
  endpoint         text NOT NULL,
  p256dh           text NOT NULL,
  auth_key         text NOT NULL,
  user_agent       text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  last_notified_at timestamptz,
  last_kind        text,
  revoked_at       timestamptz,
  CONSTRAINT homeowner_push_endpoint_len CHECK (char_length(endpoint) BETWEEN 20 AND 2048),
  CONSTRAINT homeowner_push_endpoint_https CHECK (endpoint LIKE 'https://%'),
  CONSTRAINT homeowner_push_p256dh_len CHECK (char_length(p256dh) BETWEEN 20 AND 256),
  CONSTRAINT homeowner_push_auth_len CHECK (char_length(auth_key) BETWEEN 8 AND 128),
  CONSTRAINT homeowner_push_ua_len CHECK (user_agent IS NULL OR char_length(user_agent) <= 300)
);

CREATE UNIQUE INDEX IF NOT EXISTS homeowner_push_subscriptions_endpoint_key
  ON public.homeowner_push_subscriptions (endpoint);
CREATE INDEX IF NOT EXISTS homeowner_push_subscriptions_job_active_idx
  ON public.homeowner_push_subscriptions (job_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS homeowner_push_subscriptions_owner_idx
  ON public.homeowner_push_subscriptions (account_owner_id);

ALTER TABLE public.homeowner_push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.homeowner_push_subscriptions FROM PUBLIC, anon, authenticated;
-- Deliberately NO policies: direct client access is denied. The service role bypasses RLS.

CREATE OR REPLACE FUNCTION public.homeowner_push_subscribe(
  p_token      uuid,
  p_endpoint   text,
  p_p256dh     text,
  p_auth       text,
  p_user_agent text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job     jobs%ROWTYPE;
  v_enabled boolean;
  v_active  integer;
BEGIN
  IF p_token IS NULL
     OR p_endpoint IS NULL OR char_length(p_endpoint) NOT BETWEEN 20 AND 2048 OR p_endpoint NOT LIKE 'https://%'
     OR p_p256dh IS NULL OR char_length(p_p256dh) NOT BETWEEN 20 AND 256
     OR p_auth IS NULL OR char_length(p_auth) NOT BETWEEN 8 AND 128 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;

  SELECT * INTO v_job FROM jobs WHERE reschedule_token = p_token;
  IF v_job.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_available');
  END IF;

  SELECT COALESCE(bp.allow_live_tracking, false) INTO v_enabled
  FROM profiles p LEFT JOIN business_profile bp ON bp.user_id = p.id
  WHERE p.id = v_job.user_id;
  IF NOT COALESCE(v_enabled, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_available');
  END IF;

  IF v_job.job_status IN ('completed', 'cancelled', 'no_show') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'job_closed');
  END IF;

  SELECT count(*) INTO v_active
  FROM homeowner_push_subscriptions
  WHERE job_id = v_job.id AND revoked_at IS NULL AND endpoint <> p_endpoint;
  IF v_active >= 5 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'too_many_devices');
  END IF;

  -- One device follows one job at a time: re-subscribing the same endpoint re-binds it to this job.
  INSERT INTO homeowner_push_subscriptions (job_id, account_owner_id, endpoint, p256dh, auth_key, user_agent)
  VALUES (v_job.id, v_job.user_id, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  ON CONFLICT (endpoint) DO UPDATE
    SET job_id = EXCLUDED.job_id,
        account_owner_id = EXCLUDED.account_owner_id,
        p256dh = EXCLUDED.p256dh,
        auth_key = EXCLUDED.auth_key,
        user_agent = EXCLUDED.user_agent,
        revoked_at = NULL,
        last_notified_at = NULL,
        last_kind = NULL;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.homeowner_push_unsubscribe(p_token uuid, p_endpoint text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Always answers ok: never reveals whether the token or endpoint existed.
  IF p_token IS NOT NULL AND p_endpoint IS NOT NULL THEN
    UPDATE homeowner_push_subscriptions s
       SET revoked_at = now()
      FROM jobs j
     WHERE s.endpoint = p_endpoint AND s.job_id = j.id AND j.reschedule_token = p_token AND s.revoked_at IS NULL;
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.homeowner_push_subscribe(uuid, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.homeowner_push_unsubscribe(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.homeowner_push_subscribe(uuid, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.homeowner_push_unsubscribe(uuid, text) TO anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Trigger: tell the edge function when the homeowner-visible state of a job changed.
-- ---------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dispatch_homeowner_push()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_base_url text;
  v_secret   text;
  v_kind     text;
BEGIN
  v_kind := CASE WHEN NEW.job_status IS DISTINCT FROM OLD.job_status THEN 'status' ELSE 'eta' END;

  IF NOT EXISTS (
    SELECT 1 FROM homeowner_push_subscriptions WHERE job_id = NEW.id AND revoked_at IS NULL
  ) THEN
    RETURN NEW;
  END IF;

  BEGIN
    v_base_url := current_setting('app.settings.edge_function_base_url', true);
    v_secret   := current_setting('app.settings.push_dispatch_secret', true);
    IF v_base_url IS NULL OR v_base_url = '' OR v_secret IS NULL OR v_secret = '' THEN
      RETURN NEW;
    END IF;

    PERFORM net.http_post(
      url     := v_base_url || '/send-homeowner-push',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-dispatch-secret', v_secret),
      body    := jsonb_build_object('job_id', NEW.id, 'kind', v_kind)
    );
  EXCEPTION WHEN OTHERS THEN
    -- A push problem must never fail or slow down the technician's job update.
    RAISE WARNING 'dispatch_homeowner_push failed: %', SQLSTATE;
  END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_dispatch_homeowner_push ON public.jobs;
CREATE TRIGGER trigger_dispatch_homeowner_push
  AFTER UPDATE OF job_status, eta_minutes ON public.jobs
  FOR EACH ROW
  WHEN (OLD.job_status IS DISTINCT FROM NEW.job_status OR OLD.eta_minutes IS DISTINCT FROM NEW.eta_minutes)
  EXECUTE FUNCTION public.dispatch_homeowner_push();

/* ROLLBACK (manual, data loss: deletes every homeowner push subscription):
   DROP TRIGGER IF EXISTS trigger_dispatch_homeowner_push ON public.jobs;
   DROP FUNCTION IF EXISTS public.dispatch_homeowner_push();
   DROP FUNCTION IF EXISTS public.homeowner_push_subscribe(uuid, text, text, text, text);
   DROP FUNCTION IF EXISTS public.homeowner_push_unsubscribe(uuid, text);
   DROP TABLE IF EXISTS public.homeowner_push_subscriptions;
*/
