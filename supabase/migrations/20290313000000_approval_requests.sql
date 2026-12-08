/*
  # Dual approval ("four eyes") for sensitive STAFF operations

  Sensitive operations done by Vireek staff (data exports, erasure, plan overrides, provider key changes, staff
  impersonation) need a SECOND staff member to approve them first. One generic table, one decision RPC, one
  single-use "consume" RPC that the operation itself calls.

  ## Objects
    approval_policies    one row per action: `enforced` switch (default OFF everywhere) and request lifetime (ttl)
    approval_requests    the request: what (action + target + params hash), why, who asked, who decided, expiry, status
    approval_events      append-only audit trail (requested / approved / rejected / cancelled / consumed / expired /
                         denied / policy_changed)

  ## Guarantees enforced in the database (not only in the app)
    1. requester <> approver:  CHECK (decided_by <> requested_by) AND the decide RPC raises 42501 self_approval_forbidden.
    2. The approver must be staff (is_vireek_staff) -- also re-checked by a trigger, so a direct service-role UPDATE
       cannot approve with a non-staff id.
    3. Approval is bound to the exact operation: action + target_type + target_id + sha256(params). Change any
       parameter and the approval no longer matches.
    4. Single use: approval_consume() flips approved -> consumed atomically (FOR UPDATE SKIP LOCKED); a second call
       finds nothing.
    5. Only the REQUESTER can consume (an approval authorises that person to run that operation, not anyone else).
    6. Expiry: every request has expires_at. Expired requests can be neither decided nor consumed.
    7. Core columns are immutable; status moves only along pending -> approved|rejected|cancelled|expired,
       approved -> consumed|cancelled|expired. Requests cannot be deleted. Events are append-only.
    8. All mutating functions are service_role only. Staff read the tables through RLS (is_vireek_staff).

  ## Enforcement switch
    approval_policies.enforced is FALSE for every action after this migration, so nothing changes until Vireek turns
    an action on:   UPDATE public.approval_policies SET enforced = true WHERE action = 'impersonation_grant';
    (switching it is audited as `policy_changed`).

  ## Wired in this change
    plan_override        -> trigger on account_module_entitlements (staff writing source = 'override', state <> 'off')
    impersonation_grant  -> supabase/functions/staff-impersonate (calls requireApproval)
    account_erasure      -> supabase/functions/dsar-non-customer (kind = delete)
    NOT wired yet (follow-ups): data_export, provider_key_change -- see docs/security/dual-approval.md

  Requires: public.is_vireek_staff(uuid) (20260913020000). Idempotent. Not rolled back automatically; see the end.
*/

-- 1. Policies -------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.approval_policies (
  action      text PRIMARY KEY,
  enforced    boolean NOT NULL DEFAULT false,
  ttl_minutes integer NOT NULL DEFAULT 1440,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT approval_policies_action_check
    CHECK (action IN ('data_export', 'account_erasure', 'plan_override', 'provider_key_change', 'impersonation_grant')),
  CONSTRAINT approval_policies_ttl_check CHECK (ttl_minutes BETWEEN 5 AND 10080)
);

-- Defaults only; review them (ttl is how long a request stays valid, from the moment it is created).
INSERT INTO public.approval_policies (action, enforced, ttl_minutes) VALUES
  ('data_export',          false, 1440),
  ('account_erasure',      false, 1440),
  ('plan_override',        false, 1440),
  ('provider_key_change',  false, 1440),
  ('impersonation_grant',  false, 60)
ON CONFLICT (action) DO NOTHING;

-- 2. Requests -------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.approval_requests (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action       text NOT NULL REFERENCES public.approval_policies (action),
  target_type  text NOT NULL,
  target_id    text NOT NULL,
  params       jsonb NOT NULL DEFAULT '{}'::jsonb,
  params_hash  text NOT NULL,
  reason       text NOT NULL,
  status       text NOT NULL DEFAULT 'pending',
  requested_by uuid NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  decided_by   uuid,
  decided_at   timestamptz,
  decision_note text,
  consumed_by  uuid,
  consumed_at  timestamptz,
  CONSTRAINT ar_target_type_check CHECK (target_type ~ '^[a-z][a-z0-9_]{1,39}$'),
  CONSTRAINT ar_target_id_check   CHECK (char_length(target_id) BETWEEN 1 AND 120),
  CONSTRAINT ar_params_check      CHECK (jsonb_typeof(params) = 'object' AND pg_column_size(params) <= 4096),
  CONSTRAINT ar_hash_check        CHECK (params_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT ar_reason_check      CHECK (char_length(btrim(reason)) BETWEEN 15 AND 500),
  CONSTRAINT ar_note_check        CHECK (decision_note IS NULL OR char_length(decision_note) <= 500),
  CONSTRAINT ar_status_check
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'expired', 'consumed')),
  CONSTRAINT ar_expiry_check      CHECK (expires_at > requested_at),
  -- Four eyes, in the data itself.
  CONSTRAINT ar_four_eyes         CHECK (decided_by IS NULL OR decided_by <> requested_by),
  CONSTRAINT ar_decided_consistency
    CHECK ((status NOT IN ('approved', 'rejected', 'consumed') OR (decided_by IS NOT NULL AND decided_at IS NOT NULL))
       AND (status <> 'pending' OR decided_by IS NULL)),
  CONSTRAINT ar_consumed_consistency
    CHECK ((status = 'consumed') = (consumed_at IS NOT NULL AND consumed_by IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_ar_status_created ON public.approval_requests (status, requested_at DESC);
CREATE INDEX IF NOT EXISTS idx_ar_lookup
  ON public.approval_requests (requested_by, action, target_type, target_id, params_hash, requested_at DESC);
-- One open request per requester and exact operation (a repeat returns the existing one).
CREATE UNIQUE INDEX IF NOT EXISTS uq_ar_open_request
  ON public.approval_requests (requested_by, action, target_type, target_id, params_hash)
  WHERE status IN ('pending', 'approved');

-- 3. Events (append-only) -------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.approval_events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id uuid REFERENCES public.approval_requests (id) ON DELETE RESTRICT,
  action     text NOT NULL,
  event      text NOT NULL,
  actor_id   uuid,
  detail     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ae_event_check
    CHECK (event IN ('requested', 'approved', 'rejected', 'cancelled', 'consumed', 'expired', 'denied', 'policy_changed')),
  CONSTRAINT ae_detail_check CHECK (jsonb_typeof(detail) = 'object' AND pg_column_size(detail) <= 4096)
);
CREATE INDEX IF NOT EXISTS idx_ae_request ON public.approval_events (request_id, id);
CREATE INDEX IF NOT EXISTS idx_ae_created ON public.approval_events (created_at DESC);

CREATE OR REPLACE FUNCTION public.approval_events_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'approval_events is append-only' USING ERRCODE = '42501';
END;
$$;
DROP TRIGGER IF EXISTS trg_approval_events_immutable ON public.approval_events;
CREATE TRIGGER trg_approval_events_immutable
  BEFORE UPDATE OR DELETE ON public.approval_events
  FOR EACH ROW EXECUTE FUNCTION public.approval_events_immutable();

-- 4. Row guard: immutable core + legal status transitions + approver must be staff ------------------------------
CREATE OR REPLACE FUNCTION public.approval_requests_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'approval_requests cannot be deleted' USING ERRCODE = '42501';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.action IS DISTINCT FROM OLD.action
     OR NEW.target_type IS DISTINCT FROM OLD.target_type OR NEW.target_id IS DISTINCT FROM OLD.target_id
     OR NEW.params IS DISTINCT FROM OLD.params OR NEW.params_hash IS DISTINCT FROM OLD.params_hash
     OR NEW.reason IS DISTINCT FROM OLD.reason OR NEW.requested_by IS DISTINCT FROM OLD.requested_by
     OR NEW.requested_at IS DISTINCT FROM OLD.requested_at OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
    RAISE EXCEPTION 'approval: request is immutable' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
         (OLD.status = 'pending'  AND NEW.status IN ('approved', 'rejected', 'cancelled', 'expired'))
      OR (OLD.status = 'approved' AND NEW.status IN ('consumed', 'cancelled', 'expired'))
    ) THEN
      RAISE EXCEPTION 'approval: illegal status change % -> %', OLD.status, NEW.status USING ERRCODE = 'P0001';
    END IF;
  ELSIF NEW.decided_by IS DISTINCT FROM OLD.decided_by OR NEW.decided_at IS DISTINCT FROM OLD.decided_at
        OR NEW.consumed_by IS DISTINCT FROM OLD.consumed_by OR NEW.consumed_at IS DISTINCT FROM OLD.consumed_at THEN
    RAISE EXCEPTION 'approval: decision fields can only change together with the status' USING ERRCODE = 'P0001';
  END IF;

  IF NEW.status IN ('approved', 'rejected') AND OLD.status = 'pending' THEN
    IF NEW.decided_by IS NULL OR NEW.decided_by = NEW.requested_by THEN
      RAISE EXCEPTION 'approval: self_approval_forbidden' USING ERRCODE = '42501';
    END IF;
    IF NOT public.is_vireek_staff(NEW.decided_by) THEN
      RAISE EXCEPTION 'approval: approver must be staff' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_approval_requests_guard ON public.approval_requests;
CREATE TRIGGER trg_approval_requests_guard
  BEFORE UPDATE OR DELETE ON public.approval_requests
  FOR EACH ROW EXECUTE FUNCTION public.approval_requests_guard();

-- 5. RLS: staff can read; nobody writes through the API ----------------------------------------------------------
ALTER TABLE public.approval_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_events   ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS approval_policies_staff_select ON public.approval_policies;
CREATE POLICY approval_policies_staff_select ON public.approval_policies FOR SELECT TO authenticated
  USING ((SELECT public.is_vireek_staff((SELECT auth.uid()))));

DROP POLICY IF EXISTS approval_requests_staff_select ON public.approval_requests;
CREATE POLICY approval_requests_staff_select ON public.approval_requests FOR SELECT TO authenticated
  USING ((SELECT public.is_vireek_staff((SELECT auth.uid()))));

DROP POLICY IF EXISTS approval_events_staff_select ON public.approval_events;
CREATE POLICY approval_events_staff_select ON public.approval_events FOR SELECT TO authenticated
  USING ((SELECT public.is_vireek_staff((SELECT auth.uid()))));

REVOKE ALL ON public.approval_policies, public.approval_requests, public.approval_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.approval_policies, public.approval_requests, public.approval_events TO authenticated;

-- 6. Internal helpers ------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approval_params_hash(p_params jsonb)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT encode(sha256(convert_to(COALESCE(p_params, '{}'::jsonb)::text, 'UTF8')), 'hex');
$$;

CREATE OR REPLACE FUNCTION public.approval_log(
  p_request uuid, p_action text, p_event text, p_actor uuid, p_detail jsonb DEFAULT '{}'::jsonb
) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  INSERT INTO public.approval_events (request_id, action, event, actor_id, detail)
  VALUES (p_request, p_action, p_event, p_actor, COALESCE(p_detail, '{}'::jsonb));
$$;

-- Fail closed: an action that has no policy row counts as enforced.
CREATE OR REPLACE FUNCTION public.approval_enforced(p_action text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE((SELECT p.enforced FROM public.approval_policies p WHERE p.action = p_action), true);
$$;

-- Switching enforcement is itself a sensitive change: always leave a trace.
CREATE OR REPLACE FUNCTION public.approval_policies_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.enforced IS DISTINCT FROM OLD.enforced OR NEW.ttl_minutes IS DISTINCT FROM OLD.ttl_minutes THEN
    NEW.updated_at := now();
    PERFORM public.approval_log(NULL, NEW.action, 'policy_changed', auth.uid(),
      jsonb_build_object('old_enforced', OLD.enforced, 'new_enforced', NEW.enforced,
                         'old_ttl_minutes', OLD.ttl_minutes, 'new_ttl_minutes', NEW.ttl_minutes));
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_approval_policies_audit ON public.approval_policies;
CREATE TRIGGER trg_approval_policies_audit
  BEFORE UPDATE ON public.approval_policies
  FOR EACH ROW EXECUTE FUNCTION public.approval_policies_audit();

-- 7. Create ----------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approval_request_create(
  p_actor uuid, p_action text, p_target_type text, p_target_id text, p_params jsonb, p_reason text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_ttl    integer;
  v_hash   text;
  v_id     uuid;
  v_reason text := btrim(COALESCE(p_reason, ''));
  v_params jsonb := COALESCE(p_params, '{}'::jsonb);
BEGIN
  IF p_actor IS NULL OR NOT public.is_vireek_staff(p_actor) THEN
    RAISE EXCEPTION 'approval: staff_only' USING ERRCODE = '42501';
  END IF;
  SELECT ttl_minutes INTO v_ttl FROM public.approval_policies WHERE action = p_action;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'approval: unknown_action' USING ERRCODE = '22023';
  END IF;
  IF p_target_type IS NULL OR p_target_type !~ '^[a-z][a-z0-9_]{1,39}$'
     OR p_target_id IS NULL OR char_length(p_target_id) NOT BETWEEN 1 AND 120
     OR jsonb_typeof(v_params) <> 'object' OR pg_column_size(v_params) > 4096
     OR char_length(v_reason) NOT BETWEEN 15 AND 500 THEN
    RAISE EXCEPTION 'approval: invalid_request (reason needs 15 to 500 characters)' USING ERRCODE = '22023';
  END IF;

  v_hash := public.approval_params_hash(v_params);

  -- Retire stale rows for exactly this operation so the open-request index does not block a fresh one.
  WITH x AS (
    UPDATE public.approval_requests r SET status = 'expired'
     WHERE r.requested_by = p_actor AND r.action = p_action AND r.target_type = p_target_type
       AND r.target_id = p_target_id AND r.params_hash = v_hash
       AND r.status IN ('pending', 'approved') AND r.expires_at <= now()
    RETURNING r.id, r.action)
  INSERT INTO public.approval_events (request_id, action, event, actor_id)
  SELECT x.id, x.action, 'expired', NULL FROM x;

  INSERT INTO public.approval_requests
    (action, target_type, target_id, params, params_hash, reason, requested_by, expires_at)
  VALUES
    (p_action, p_target_type, p_target_id, v_params, v_hash, v_reason, p_actor, now() + make_interval(mins => v_ttl))
  ON CONFLICT (requested_by, action, target_type, target_id, params_hash)
    WHERE status IN ('pending', 'approved') DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT r.id INTO v_id FROM public.approval_requests r
     WHERE r.requested_by = p_actor AND r.action = p_action AND r.target_type = p_target_type
       AND r.target_id = p_target_id AND r.params_hash = v_hash AND r.status IN ('pending', 'approved')
     ORDER BY r.requested_at DESC LIMIT 1;
    RETURN v_id;
  END IF;

  PERFORM public.approval_log(v_id, p_action, 'requested', p_actor,
    jsonb_build_object('target_type', p_target_type, 'target_id', p_target_id, 'params_hash', v_hash));
  RETURN v_id;
END;
$$;

-- 8. Decide (approve / reject). Returns the resulting status. -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approval_request_decide(
  p_actor uuid, p_id uuid, p_approve boolean, p_note text DEFAULT NULL
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  r   public.approval_requests%ROWTYPE;
  v_s text;
BEGIN
  IF p_actor IS NULL OR NOT public.is_vireek_staff(p_actor) THEN
    RAISE EXCEPTION 'approval: staff_only' USING ERRCODE = '42501';
  END IF;
  IF p_approve IS NULL OR (p_note IS NOT NULL AND char_length(p_note) > 500) THEN
    RAISE EXCEPTION 'approval: invalid_decision' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO r FROM public.approval_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'approval: not_found' USING ERRCODE = 'P0002';
  END IF;
  IF r.requested_by = p_actor THEN
    RAISE EXCEPTION 'approval: self_approval_forbidden' USING ERRCODE = '42501';
  END IF;
  IF r.status <> 'pending' THEN
    RAISE EXCEPTION 'approval: not_pending (status is %)', r.status USING ERRCODE = 'P0001';
  END IF;
  IF r.expires_at <= now() THEN
    UPDATE public.approval_requests SET status = 'expired' WHERE id = r.id;
    PERFORM public.approval_log(r.id, r.action, 'expired', p_actor);
    RETURN 'expired';
  END IF;

  v_s := CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END;
  UPDATE public.approval_requests
     SET status = v_s, decided_by = p_actor, decided_at = now(), decision_note = NULLIF(btrim(p_note), '')
   WHERE id = r.id;
  PERFORM public.approval_log(r.id, r.action, v_s, p_actor);
  RETURN v_s;
END;
$$;

-- 9. Cancel (requester only) ---------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.approval_request_cancel(p_actor uuid, p_id uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r public.approval_requests%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.approval_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'approval: not_found' USING ERRCODE = 'P0002';
  END IF;
  IF p_actor IS NULL OR r.requested_by <> p_actor THEN
    RAISE EXCEPTION 'approval: only the requester can cancel' USING ERRCODE = '42501';
  END IF;
  IF r.status NOT IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'approval: not_cancellable (status is %)', r.status USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.approval_requests SET status = 'cancelled' WHERE id = r.id;
  PERFORM public.approval_log(r.id, r.action, 'cancelled', p_actor);
  RETURN 'cancelled';
END;
$$;

-- 10. Consume (the operation itself calls this; single use; requester only) -------------------------------------------
-- Never raises for a missing approval: it answers {ok:false, code}. Callers decide how to refuse.
CREATE OR REPLACE FUNCTION public.approval_consume(
  p_actor uuid, p_action text, p_target_type text, p_target_id text, p_params jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_hash text := public.approval_params_hash(p_params);
  v_id   uuid;
  l      public.approval_requests%ROWTYPE;
  v_code text;
BEGIN
  IF p_actor IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'approval_required');
  END IF;

  UPDATE public.approval_requests r
     SET status = 'consumed', consumed_by = p_actor, consumed_at = now()
   WHERE r.id = (
     SELECT c.id FROM public.approval_requests c
      WHERE c.requested_by = p_actor AND c.action = p_action AND c.target_type = p_target_type
        AND c.target_id = p_target_id AND c.params_hash = v_hash
        AND c.status = 'approved' AND c.expires_at > now()
        AND c.decided_by IS DISTINCT FROM p_actor
      ORDER BY c.decided_at
      LIMIT 1
      FOR UPDATE SKIP LOCKED)
  RETURNING r.id INTO v_id;

  IF v_id IS NOT NULL THEN
    PERFORM public.approval_log(v_id, p_action, 'consumed', p_actor);
    RETURN jsonb_build_object('ok', true, 'id', v_id);
  END IF;

  SELECT * INTO l FROM public.approval_requests c
   WHERE c.requested_by = p_actor AND c.action = p_action AND c.target_type = p_target_type
     AND c.target_id = p_target_id AND c.params_hash = v_hash
   ORDER BY c.requested_at DESC LIMIT 1;

  v_code := CASE
    WHEN NOT FOUND THEN 'approval_required'
    WHEN l.status = 'pending'  AND l.expires_at > now()  THEN 'approval_pending'
    WHEN l.status IN ('pending', 'approved') THEN 'approval_expired'
    WHEN l.status = 'expired'  THEN 'approval_expired'
    WHEN l.status = 'rejected' THEN 'approval_rejected'
    WHEN l.status = 'consumed' THEN 'approval_used'
    ELSE 'approval_required'
  END;
  RETURN jsonb_build_object('ok', false, 'code', v_code);
END;
$$;

-- A refused attempt rolls back inside its own transaction, so the caller records it separately.
-- p_action may be NULL when p_request is given (the action is then read from the request).
CREATE OR REPLACE FUNCTION public.approval_record_denial(p_actor uuid, p_request uuid, p_action text, p_code text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_action text := p_action;
BEGIN
  IF v_action IS NULL AND p_request IS NOT NULL THEN
    SELECT r.action INTO v_action FROM public.approval_requests r WHERE r.id = p_request;
  END IF;
  IF v_action IS NULL OR char_length(v_action) > 40 OR p_code IS NULL OR char_length(p_code) > 60 THEN
    RAISE EXCEPTION 'approval: invalid_denial' USING ERRCODE = '22023';
  END IF;
  PERFORM public.approval_log(p_request, v_action, 'denied', p_actor, jsonb_build_object('code', p_code));
END;
$$;

CREATE OR REPLACE FUNCTION public.approval_sweep_expired()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_n integer;
BEGIN
  WITH x AS (
    UPDATE public.approval_requests r SET status = 'expired'
     WHERE r.status IN ('pending', 'approved') AND r.expires_at <= now()
    RETURNING r.id, r.action)
  INSERT INTO public.approval_events (request_id, action, event, actor_id)
  SELECT x.id, x.action, 'expired', NULL FROM x;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

-- 11. Plan override gate (DB level: covers every path a staff JWT can take, incl. staff_set_entitlement) ---------------
-- AFTER (not BEFORE) on purpose: INSERT .. ON CONFLICT DO UPDATE fires BEFORE INSERT for the proposed row even when the
-- statement ends up as an UPDATE, which would consume the single-use approval twice. AFTER triggers fire once, for the
-- change that actually happened, and raising here rolls the whole statement back.
CREATE OR REPLACE FUNCTION public.approval_guard_plan_override()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_params jsonb;
  v_res    jsonb;
BEGIN
  -- Not enforced, or not a signed-in staff member (system paths, plan seeding, service role): nothing to gate.
  IF NOT public.approval_enforced('plan_override') THEN RETURN NEW; END IF;
  IF v_uid IS NULL OR NOT public.is_vireek_staff(v_uid) THEN RETURN NEW; END IF;
  -- Only GRANTS made as an override are gated; revoking access never needs a second person.
  IF NEW.source <> 'override' OR NEW.state = 'off' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.state IS NOT DISTINCT FROM OLD.state AND NEW.source IS NOT DISTINCT FROM OLD.source
     AND NEW.expires_at IS NOT DISTINCT FROM OLD.expires_at THEN
    RETURN NEW;
  END IF;

  v_params := jsonb_build_object(
    'module', NEW.module_id,
    'state', NEW.state,
    'source', NEW.source,
    'expires_on', CASE WHEN NEW.expires_at IS NULL THEN NULL
                       ELSE to_char(NEW.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') END);
  v_res := public.approval_consume(v_uid, 'plan_override', 'account', NEW.tenant_id::text, v_params);
  IF COALESCE((v_res ->> 'ok')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'approval_required: a second staff member must approve this plan override first (%)', v_res ->> 'code'
      USING ERRCODE = '42501', DETAIL = format('action=plan_override target=account:%s params=%s', NEW.tenant_id, v_params);
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.account_module_entitlements') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_approval_plan_override ON public.account_module_entitlements;
    CREATE TRIGGER trg_approval_plan_override
      AFTER INSERT OR UPDATE ON public.account_module_entitlements
      FOR EACH ROW EXECUTE FUNCTION public.approval_guard_plan_override();
  END IF;
END $$;

-- 12. Privileges ---------------------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.approval_events_immutable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approval_requests_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approval_policies_audit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approval_guard_plan_override() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approval_params_hash(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approval_log(uuid, text, text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approval_enforced(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approval_request_create(uuid, text, text, text, jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approval_request_decide(uuid, uuid, boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approval_request_cancel(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approval_consume(uuid, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approval_record_denial(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approval_sweep_expired() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.approval_enforced(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.approval_request_create(uuid, text, text, text, jsonb, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.approval_request_decide(uuid, uuid, boolean, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.approval_request_cancel(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.approval_consume(uuid, text, text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.approval_record_denial(uuid, uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.approval_sweep_expired() TO service_role;

-- Rollback (review first; keeps history): DROP TRIGGER IF EXISTS trg_approval_plan_override ON public.account_module_entitlements;
-- then UPDATE public.approval_policies SET enforced = false;  The tables can stay (nothing reads them when nothing is enforced).
