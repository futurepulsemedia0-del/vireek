-- =============================================================================
-- Call Inspector hardening (staff only). Extends 20280402000000_voice_observability.sql; changes no table columns.
--
--   1) call_inspector_policy: singleton settings row = kill switch + transcript switch + step-up switch + per-staff hourly caps.
--   2) inspector_log_access(): SAME signature and return type; now ALSO enforces, in this order:
--        staff check (unchanged) -> kill switch -> step-up (sensitive_read_stepup_ok: recent sign-in, AAL2 when an MFA factor exists)
--        -> per-staff hourly cap (serialized with an advisory lock) -> audit row (now carries the tenant) ->
--        for transcripts: tenant bulk cap (sr_enforce_bulk_limit) + tenant-visible trail row (log_sensitive_read, actor_kind 'staff').
--      Every inspector path (search, view, transcript, replay; browser RPCs and the call-inspector edge function) goes through it,
--      so one function is the single enforcement point. Any failure raises before data is returned.
--
-- Depends on: public.obs_assert_inspector(), public.call_inspector_audit (20280402000000),
--             public.sensitive_read_stepup_ok(), public.sr_enforce_bulk_limit(), public.log_sensitive_read() (20281103000000),
--             public.calls, public.call_traces.
--
-- Error contract (the edge function and the staff page map these):
--   42501 'forbidden' | 42501 'step_up_required' | SR429 'inspector_rate_limited' | 55000 'inspector_disabled' | 22023 invalid input
--
-- Rollback (manual):
--   re-run the CREATE OR REPLACE of inspector_log_access from 20280402000000_voice_observability.sql (section 5), then
--   drop table public.call_inspector_policy;
--   (tenant-trail rows already written to sensitive_read_log are immutable evidence and are intentionally NOT removed)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.call_inspector_policy (
  id                   boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled              boolean NOT NULL DEFAULT true,
  transcripts_enabled  boolean NOT NULL DEFAULT true,
  require_stepup       boolean NOT NULL DEFAULT true,
  searches_per_hour    integer NOT NULL DEFAULT 120 CHECK (searches_per_hour BETWEEN 1 AND 10000),
  views_per_hour       integer NOT NULL DEFAULT 60  CHECK (views_per_hour BETWEEN 1 AND 10000),
  transcripts_per_hour integer NOT NULL DEFAULT 20  CHECK (transcripts_per_hour BETWEEN 1 AND 10000),
  replays_per_hour     integer NOT NULL DEFAULT 60  CHECK (replays_per_hour BETWEEN 1 AND 10000),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.call_inspector_policy (id) VALUES (true) ON CONFLICT DO NOTHING;
ALTER TABLE public.call_inspector_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.call_inspector_policy FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.inspector_log_access(p_action text, p_vapi_call_id text, p_reason text, p_target_user_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid     uuid := public.obs_assert_inspector();
  v_pol     public.call_inspector_policy%ROWTYPE;
  v_reason  text := btrim(coalesce(p_reason, ''));
  v_call    text := left(p_vapi_call_id, 128);
  v_tenant  uuid := p_target_user_id;
  v_limit   integer;
  v_used    bigint;
  v_call_pk uuid;
  v_call_owner uuid;
BEGIN
  IF p_action IS NULL OR p_action NOT IN ('search', 'view', 'transcript', 'replay') THEN
    RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_reason) < 10 THEN
    RAISE EXCEPTION 'a reason of at least 10 characters is required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_pol FROM public.call_inspector_policy WHERE id;
  IF NOT FOUND OR NOT v_pol.enabled OR (p_action = 'transcript' AND NOT v_pol.transcripts_enabled) THEN
    RAISE EXCEPTION 'inspector_disabled' USING ERRCODE = '55000';
  END IF;

  IF v_pol.require_stepup AND NOT coalesce(public.sensitive_read_stepup_ok(), false) THEN
    RAISE EXCEPTION 'step_up_required' USING ERRCODE = '42501';
  END IF;

  -- Serialize per staff member so parallel requests cannot slip past the cap.
  PERFORM pg_advisory_xact_lock(hashtext('call_inspector:' || v_uid::text));
  v_limit := CASE p_action WHEN 'search' THEN v_pol.searches_per_hour WHEN 'view' THEN v_pol.views_per_hour
                           WHEN 'transcript' THEN v_pol.transcripts_per_hour ELSE v_pol.replays_per_hour END;
  SELECT count(*) INTO v_used FROM public.call_inspector_audit a
   WHERE a.actor_id = v_uid AND a.action = p_action AND a.created_at > now() - interval '1 hour';
  IF v_used >= v_limit THEN
    RAISE EXCEPTION 'inspector_rate_limited' USING ERRCODE = 'SR429';
  END IF;

  IF v_tenant IS NULL AND p_action IN ('view', 'replay') AND v_call IS NOT NULL THEN
    SELECT t.user_id INTO v_tenant FROM public.call_traces t WHERE t.vapi_call_id = v_call ORDER BY t.created_at DESC LIMIT 1;
  END IF;

  IF p_action = 'transcript' AND v_call IS NOT NULL THEN
    SELECT c.id, c.user_id INTO v_call_pk, v_call_owner FROM public.calls c WHERE c.vapi_call_id = v_call;
    IF v_call_pk IS NOT NULL THEN
      v_tenant := v_call_owner;
      PERFORM public.sr_enforce_bulk_limit(v_tenant, v_uid, 1);
      PERFORM public.log_sensitive_read(v_tenant, 'staff', v_uid, NULL, 'transcript', 'view', 'staff', 'calls', v_call_pk::text, 1, 'support_ticket', NULL);
    END IF;
  END IF;

  INSERT INTO public.call_inspector_audit (actor_id, action, vapi_call_id, target_user_id, reason)
  VALUES (v_uid, p_action, v_call, v_tenant, left(v_reason, 500));
END;
$$;
REVOKE ALL ON FUNCTION public.inspector_log_access(text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.inspector_log_access(text, text, text, uuid) TO authenticated;
