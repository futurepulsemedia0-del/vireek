/*
  # MFA policy: required roles flag, grace setting, audited break-glass for staff

  Builds on 20290304000100_mfa_enforcement.sql (purely additive; mfa_enforcement_state() keeps its
  signature and every key it returned before, so older clients keep working).

  ## What changes
  - mfa_enforcement_policy.mfa_required_roles   text[]  default {owner,admin,staff}.
      Roles listed here must use MFA. Roles NOT listed stay user-opt-in. A CHECK keeps owner, admin and
      staff in the list permanently, so the policy can only widen, never silently drop them.
  - mfa_enforcement_policy.break_glass_max_minutes  hard cap for one break-glass grant (default 240).
  - mfa_audit_events   append-only evidence: break_glass_granted / break_glass_revoked / policy_changed.
      No FKs to auth.users on purpose (an append-only table cannot SET NULL on user deletion).
  - mfa_enforcement_state()  now reads the roles list from the policy and reports break-glass.
  - mfa_break_glass_grant / mfa_break_glass_revoke / mfa_policy_update / mfa_policy_get  (staff RPCs).

  ## Break-glass (the ONLY way a staff member is exempt from the enrolment block)
  - Granted by a DIFFERENT staff member who is signed in at AAL2 (two-person rule, never self-grant).
  - Reason 15-500 chars, duration 5..break_glass_max_minutes, one active grant per person,
    at most 3 grants per person per 24h, auto-expires, revocable at any time.
  - Exempts ONLY the enrolment redirect. It never lowers an AAL2 check on a server path
    (staff-impersonate, pay-transfer, ...), and a staff member who HAS a factor is still stepped up.
  - If no staff member can reach AAL2 at all, an operator can insert the grant row from the SQL editor
    (actor_id may be NULL there). See docs/security/mfa-enforcement.md.

  ## Turn on / off  (unchanged: operator, SQL editor or the /staff/mfa-policy page)
    update public.mfa_enforcement_policy set enforce_from = now();
    update public.mfa_enforcement_policy set enforce_from = null;

  ## ROLLBACK (manual; the audit table is evidence, drop it only on purpose)
    -- restore the previous function body from 20290304000100_mfa_enforcement.sql, then:
    DROP FUNCTION IF EXISTS public.mfa_policy_get();
    DROP FUNCTION IF EXISTS public.mfa_policy_update(jsonb, text);
    DROP FUNCTION IF EXISTS public.mfa_break_glass_revoke(uuid, text);
    DROP FUNCTION IF EXISTS public.mfa_break_glass_grant(uuid, text, integer);
    DROP TABLE IF EXISTS public.mfa_audit_events;
    ALTER TABLE public.mfa_enforcement_policy
      DROP CONSTRAINT IF EXISTS mfa_required_roles_valid,
      DROP CONSTRAINT IF EXISTS mfa_break_glass_max_minutes_range,
      DROP COLUMN IF EXISTS mfa_required_roles,
      DROP COLUMN IF EXISTS break_glass_max_minutes;
*/

DO $$
BEGIN
  IF to_regclass('public.mfa_enforcement_policy') IS NULL
     OR to_regclass('public.staff_audit_log') IS NULL
     OR to_regclass('public.team_members') IS NULL
     OR to_regclass('public.profiles') IS NULL
     OR to_regprocedure('public.is_vireek_staff(uuid)') IS NULL THEN
    RAISE EXCEPTION 'mfa_policy_roles_break_glass: prerequisites missing (mfa_enforcement_policy, staff_audit_log, team_members, profiles, is_vireek_staff)';
  END IF;
END $$;

-- 1. Policy columns ------------------------------------------------------------------------------
ALTER TABLE public.mfa_enforcement_policy
  ADD COLUMN IF NOT EXISTS mfa_required_roles text[] NOT NULL DEFAULT ARRAY['owner', 'admin', 'staff']::text[],
  ADD COLUMN IF NOT EXISTS break_glass_max_minutes integer NOT NULL DEFAULT 240;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mfa_required_roles_valid'
                   AND conrelid = 'public.mfa_enforcement_policy'::regclass) THEN
    ALTER TABLE public.mfa_enforcement_policy ADD CONSTRAINT mfa_required_roles_valid CHECK (
      mfa_required_roles <@ ARRAY['owner', 'admin', 'technician', 'member', 'staff']::text[]
      AND mfa_required_roles @> ARRAY['owner', 'admin', 'staff']::text[]
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mfa_break_glass_max_minutes_range'
                   AND conrelid = 'public.mfa_enforcement_policy'::regclass) THEN
    ALTER TABLE public.mfa_enforcement_policy ADD CONSTRAINT mfa_break_glass_max_minutes_range
      CHECK (break_glass_max_minutes BETWEEN 5 AND 1440);
  END IF;
END $$;

COMMENT ON COLUMN public.mfa_enforcement_policy.mfa_required_roles IS
  'Roles that must use MFA once enforcement is active. Others stay opt-in. owner/admin/staff can never be removed.';

-- 2. Append-only evidence ------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mfa_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event text NOT NULL CHECK (event IN ('break_glass_granted', 'break_glass_revoked', 'policy_changed')),
  actor_id uuid,
  actor_email text,
  subject_user_id uuid,
  subject_email text,
  grant_id uuid REFERENCES public.mfa_audit_events(id),
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 15 AND 500),
  expires_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mfa_audit_events_shape CHECK (
    (event = 'break_glass_granted'
       AND subject_user_id IS NOT NULL AND expires_at IS NOT NULL AND grant_id IS NULL
       AND (actor_id IS NULL OR actor_id <> subject_user_id))
    OR (event = 'break_glass_revoked' AND grant_id IS NOT NULL AND subject_user_id IS NOT NULL)
    OR (event = 'policy_changed' AND grant_id IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_mfa_audit_one_revoke
  ON public.mfa_audit_events (grant_id) WHERE event = 'break_glass_revoked';
CREATE INDEX IF NOT EXISTS idx_mfa_audit_active_lookup
  ON public.mfa_audit_events (subject_user_id, expires_at DESC) WHERE event = 'break_glass_granted';
CREATE INDEX IF NOT EXISTS idx_mfa_audit_created ON public.mfa_audit_events (created_at DESC);

CREATE OR REPLACE FUNCTION public.mfa_audit_events_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'mfa_audit_events is append-only' USING ERRCODE = 'insufficient_privilege';
END;
$$;

DROP TRIGGER IF EXISTS trg_mfa_audit_events_immutable ON public.mfa_audit_events;
CREATE TRIGGER trg_mfa_audit_events_immutable
  BEFORE UPDATE OR DELETE ON public.mfa_audit_events
  FOR EACH ROW EXECUTE FUNCTION public.mfa_audit_events_immutable();

DROP TRIGGER IF EXISTS trg_mfa_audit_events_no_truncate ON public.mfa_audit_events;
CREATE TRIGGER trg_mfa_audit_events_no_truncate
  BEFORE TRUNCATE ON public.mfa_audit_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.mfa_audit_events_immutable();

ALTER TABLE public.mfa_audit_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mfa_audit_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.mfa_audit_events TO authenticated;
REVOKE ALL ON FUNCTION public.mfa_audit_events_immutable() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS mfa_audit_events_staff_select ON public.mfa_audit_events;
CREATE POLICY mfa_audit_events_staff_select ON public.mfa_audit_events
  FOR SELECT TO authenticated
  USING (public.is_vireek_staff((SELECT auth.uid())));
-- Deliberately no INSERT/UPDATE/DELETE policy: rows are written only by the SECURITY DEFINER functions below.

COMMENT ON TABLE public.mfa_audit_events IS
  'Append-only MFA policy / break-glass evidence. Staff read-only; written by SECURITY DEFINER functions only.';

-- 3. Enforcement state (same signature, same keys, plus required_roles + break-glass) --------------
CREATE OR REPLACE FUNCTION public.mfa_enforcement_state()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pol public.mfa_enforcement_policy%ROWTYPE;
  v_roles text[];
  v_staff boolean;
  v_profile_role text;
  v_has_tm boolean;
  v_tm_role text;
  v_eff_role text;
  v_required boolean;
  v_enrolled boolean;
  v_created timestamptz;
  v_active boolean;
  v_grace_ends timestamptz;
  v_days integer;
  v_bg_expires timestamptz;
  v_bg boolean;
  v_enforced boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('required', false, 'enrolled', false, 'aal', 'aal1',
                              'policy_active', false, 'enforced', false, 'grace_ends_at', NULL, 'days_left', NULL,
                              'required_roles', to_jsonb(ARRAY['owner', 'admin', 'staff']::text[]),
                              'break_glass_active', false, 'break_glass_expires_at', NULL);
  END IF;

  SELECT * INTO v_pol FROM public.mfa_enforcement_policy LIMIT 1;
  v_roles := COALESCE(v_pol.mfa_required_roles, ARRAY['owner', 'admin', 'staff']::text[]);

  SELECT COALESCE(p.is_staff, false), p.role INTO v_staff, v_profile_role FROM public.profiles p WHERE p.id = v_uid;
  SELECT true, t.role INTO v_has_tm, v_tm_role FROM public.team_members t WHERE t.user_id = v_uid ORDER BY t.created_at LIMIT 1;

  v_eff_role := CASE WHEN COALESCE(v_has_tm, false) THEN COALESCE(v_tm_role, '') ELSE COALESCE(v_profile_role, 'owner') END;
  v_required := (COALESCE(v_staff, false) AND 'staff' = ANY (v_roles))
                OR (v_eff_role <> 'staff' AND v_eff_role = ANY (v_roles));

  v_enrolled := EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = v_uid AND f.status = 'verified');
  SELECT u.created_at INTO v_created FROM auth.users u WHERE u.id = v_uid;

  v_active := v_pol.enforce_from IS NOT NULL AND v_pol.enforce_from <= now();
  IF v_pol.enforce_from IS NOT NULL THEN
    v_grace_ends := GREATEST(v_pol.enforce_from, COALESCE(v_created, v_pol.enforce_from))
      + make_interval(days => CASE WHEN COALESCE(v_staff, false) THEN v_pol.staff_grace_days ELSE v_pol.grace_days END);
    v_days := GREATEST(0, CEIL(EXTRACT(EPOCH FROM (v_grace_ends - now())) / 86400.0))::integer;
  END IF;

  -- Break-glass applies to staff only: a granted, unexpired, unrevoked grant.
  SELECT g.expires_at INTO v_bg_expires
    FROM public.mfa_audit_events g
   WHERE g.event = 'break_glass_granted'
     AND g.subject_user_id = v_uid
     AND g.expires_at > now()
     AND NOT EXISTS (SELECT 1 FROM public.mfa_audit_events r WHERE r.event = 'break_glass_revoked' AND r.grant_id = g.id)
   ORDER BY g.expires_at DESC
   LIMIT 1;
  v_bg := COALESCE(v_staff, false) AND v_bg_expires IS NOT NULL;

  v_enforced := COALESCE(v_required AND v_active AND NOT v_enrolled AND now() >= v_grace_ends AND NOT v_bg, false);

  RETURN jsonb_build_object(
    'required', v_required,
    'enrolled', v_enrolled,
    'aal', COALESCE(auth.jwt() ->> 'aal', 'aal1'),
    'policy_active', v_active,
    'enforced', v_enforced,
    'grace_ends_at', v_grace_ends,
    'days_left', v_days,
    'required_roles', to_jsonb(v_roles),
    'break_glass_active', v_bg,
    'break_glass_expires_at', CASE WHEN v_bg THEN v_bg_expires ELSE NULL END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.mfa_enforcement_state() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mfa_enforcement_state() TO authenticated;
COMMENT ON FUNCTION public.mfa_enforcement_state() IS
  'Caller-only MFA enforcement state (required/enrolled/grace/break-glass). SECURITY DEFINER, reads only auth.uid() data.';

-- 4. Break-glass: grant ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mfa_break_glass_grant(p_subject uuid, p_reason text, p_minutes integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_email text;
  v_subject_email text;
  v_reason text := btrim(COALESCE(p_reason, ''));
  v_max integer;
  v_id uuid;
  v_expires timestamptz;
BEGIN
  IF v_actor IS NULL OR NOT public.is_vireek_staff(v_actor) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(auth.jwt() ->> 'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'aal2_required' USING ERRCODE = '42501';
  END IF;
  IF p_subject IS NULL OR p_subject = v_actor THEN
    RAISE EXCEPTION 'self_grant_not_allowed' USING ERRCODE = '22023';
  END IF;
  IF NOT public.is_vireek_staff(p_subject) THEN
    RAISE EXCEPTION 'subject_not_staff' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_reason) < 15 OR char_length(v_reason) > 500 THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE((SELECT break_glass_max_minutes FROM public.mfa_enforcement_policy LIMIT 1), 240) INTO v_max;
  IF p_minutes IS NULL OR p_minutes < 5 OR p_minutes > v_max THEN
    RAISE EXCEPTION 'invalid_duration' USING ERRCODE = '22023';
  END IF;

  -- Serialise concurrent grants for the same person (no double grant, no race on the daily cap).
  PERFORM pg_advisory_xact_lock(hashtextextended('mfa_break_glass:' || p_subject::text, 0));

  IF EXISTS (
    SELECT 1 FROM public.mfa_audit_events g
     WHERE g.event = 'break_glass_granted' AND g.subject_user_id = p_subject AND g.expires_at > now()
       AND NOT EXISTS (SELECT 1 FROM public.mfa_audit_events r WHERE r.event = 'break_glass_revoked' AND r.grant_id = g.id)
  ) THEN
    RAISE EXCEPTION 'already_active' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.mfa_audit_events g
       WHERE g.event = 'break_glass_granted' AND g.subject_user_id = p_subject
         AND g.created_at > now() - interval '24 hours') >= 3 THEN
    RAISE EXCEPTION 'too_many_grants' USING ERRCODE = '22023';
  END IF;

  SELECT u.email INTO v_actor_email FROM auth.users u WHERE u.id = v_actor;
  SELECT u.email INTO v_subject_email FROM auth.users u WHERE u.id = p_subject;
  v_expires := now() + make_interval(mins => p_minutes);

  INSERT INTO public.mfa_audit_events (event, actor_id, actor_email, subject_user_id, subject_email, reason, expires_at, metadata)
  VALUES ('break_glass_granted', v_actor, v_actor_email, p_subject, v_subject_email, v_reason, v_expires,
          jsonb_build_object('minutes', p_minutes, 'source', 'rpc'))
  RETURNING id INTO v_id;

  INSERT INTO public.staff_audit_log (staff_id, staff_email, action, target_account_id, reason, metadata)
  VALUES (v_actor, v_actor_email, 'explorer_list', p_subject, v_reason,
          jsonb_build_object('view', 'mfa_break_glass_granted', 'grant_id', v_id, 'minutes', p_minutes));

  RETURN jsonb_build_object('grant_id', v_id, 'subject_user_id', p_subject, 'expires_at', v_expires);
END;
$$;

-- 5. Break-glass: revoke -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mfa_break_glass_revoke(p_grant_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_email text;
  v_reason text := btrim(COALESCE(p_reason, ''));
  g public.mfa_audit_events%ROWTYPE;
  v_id uuid;
BEGIN
  IF v_actor IS NULL OR NOT public.is_vireek_staff(v_actor) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(auth.jwt() ->> 'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'aal2_required' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_reason) < 15 OR char_length(v_reason) > 500 THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO g FROM public.mfa_audit_events WHERE id = p_grant_id AND event = 'break_glass_granted';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'grant_not_found' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('mfa_break_glass:' || g.subject_user_id::text, 0));
  IF g.expires_at <= now()
     OR EXISTS (SELECT 1 FROM public.mfa_audit_events r WHERE r.event = 'break_glass_revoked' AND r.grant_id = g.id) THEN
    RAISE EXCEPTION 'not_active' USING ERRCODE = '22023';
  END IF;

  SELECT u.email INTO v_actor_email FROM auth.users u WHERE u.id = v_actor;
  INSERT INTO public.mfa_audit_events (event, actor_id, actor_email, subject_user_id, subject_email, grant_id, reason, metadata)
  VALUES ('break_glass_revoked', v_actor, v_actor_email, g.subject_user_id, g.subject_email, g.id, v_reason,
          jsonb_build_object('source', 'rpc'))
  RETURNING id INTO v_id;

  INSERT INTO public.staff_audit_log (staff_id, staff_email, action, target_account_id, reason, metadata)
  VALUES (v_actor, v_actor_email, 'explorer_list', g.subject_user_id, v_reason,
          jsonb_build_object('view', 'mfa_break_glass_revoked', 'grant_id', g.id));

  RETURN jsonb_build_object('revoked', true, 'grant_id', g.id);
END;
$$;

-- 6. Policy: read + audited update --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mfa_policy_get()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_pol public.mfa_enforcement_policy%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_pol FROM public.mfa_enforcement_policy LIMIT 1;
  RETURN jsonb_build_object(
    'enforce_from', v_pol.enforce_from,
    'grace_days', v_pol.grace_days,
    'staff_grace_days', v_pol.staff_grace_days,
    'mfa_required_roles', to_jsonb(COALESCE(v_pol.mfa_required_roles, ARRAY['owner', 'admin', 'staff']::text[])),
    'break_glass_max_minutes', v_pol.break_glass_max_minutes,
    'updated_at', v_pol.updated_at,
    'staff', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', p.id, 'email', u.email) ORDER BY u.email)
        FROM public.profiles p JOIN auth.users u ON u.id = p.id
       WHERE COALESCE(p.is_staff, false)
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.mfa_policy_update(p_patch jsonb, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_email text;
  v_reason text := btrim(COALESCE(p_reason, ''));
  v_key text;
  v_allowed constant text[] := ARRAY['enforce_from', 'grace_days', 'staff_grace_days', 'mfa_required_roles', 'break_glass_max_minutes'];
  v_before jsonb;
  v_after jsonb;
BEGIN
  IF v_actor IS NULL OR NOT public.is_vireek_staff(v_actor) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(auth.jwt() ->> 'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'aal2_required' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_reason) < 15 OR char_length(v_reason) > 500 THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;
  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' OR p_patch = '{}'::jsonb THEN
    RAISE EXCEPTION 'empty_patch' USING ERRCODE = '22023';
  END IF;
  FOR v_key IN SELECT jsonb_object_keys(p_patch) LOOP
    IF v_key <> ALL (v_allowed) THEN
      RAISE EXCEPTION 'unknown_field' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  SELECT jsonb_build_object('enforce_from', enforce_from, 'grace_days', grace_days, 'staff_grace_days', staff_grace_days,
                            'mfa_required_roles', to_jsonb(mfa_required_roles), 'break_glass_max_minutes', break_glass_max_minutes)
    INTO v_before FROM public.mfa_enforcement_policy LIMIT 1;

  BEGIN
    UPDATE public.mfa_enforcement_policy SET
      enforce_from = CASE WHEN p_patch ? 'enforce_from' THEN NULLIF(p_patch ->> 'enforce_from', '')::timestamptz ELSE enforce_from END,
      grace_days = CASE WHEN p_patch ? 'grace_days' THEN (p_patch ->> 'grace_days')::integer ELSE grace_days END,
      staff_grace_days = CASE WHEN p_patch ? 'staff_grace_days' THEN (p_patch ->> 'staff_grace_days')::integer ELSE staff_grace_days END,
      break_glass_max_minutes = CASE WHEN p_patch ? 'break_glass_max_minutes' THEN (p_patch ->> 'break_glass_max_minutes')::integer ELSE break_glass_max_minutes END,
      mfa_required_roles = CASE WHEN p_patch ? 'mfa_required_roles'
        THEN ARRAY(SELECT DISTINCT r FROM jsonb_array_elements_text(p_patch -> 'mfa_required_roles') AS r ORDER BY r)
        ELSE mfa_required_roles END,
      updated_at = now();
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'invalid_value' USING ERRCODE = '22023';
  END;

  SELECT jsonb_build_object('enforce_from', enforce_from, 'grace_days', grace_days, 'staff_grace_days', staff_grace_days,
                            'mfa_required_roles', to_jsonb(mfa_required_roles), 'break_glass_max_minutes', break_glass_max_minutes)
    INTO v_after FROM public.mfa_enforcement_policy LIMIT 1;

  SELECT u.email INTO v_actor_email FROM auth.users u WHERE u.id = v_actor;
  INSERT INTO public.mfa_audit_events (event, actor_id, actor_email, reason, metadata)
  VALUES ('policy_changed', v_actor, v_actor_email, v_reason, jsonb_build_object('before', v_before, 'after', v_after));
  INSERT INTO public.staff_audit_log (staff_id, staff_email, action, reason, metadata)
  VALUES (v_actor, v_actor_email, 'explorer_list', v_reason, jsonb_build_object('view', 'mfa_policy_changed'));

  RETURN v_after;
END;
$$;

REVOKE ALL ON FUNCTION public.mfa_break_glass_grant(uuid, text, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mfa_break_glass_revoke(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mfa_policy_get() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mfa_policy_update(jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mfa_break_glass_grant(uuid, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mfa_break_glass_revoke(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mfa_policy_get() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mfa_policy_update(jsonb, text) TO authenticated;
