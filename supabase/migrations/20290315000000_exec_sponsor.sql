/*
# Executive sponsor per account (staff-only) + quarterly touchpoint reminders

## Why
The executive sponsor program (docs/cs/executive-sponsor-program.md) assigns a named Vireek executive to selected
accounts and expects a touchpoint at least once per quarter. `profiles` is readable by the tenant, so internal
relationship notes must NOT live there. Same reasoning as staff_cs_tasks (20290304000000_staff_cs_tasks.sql):
a separate staff-only table, reachable only through SECURITY DEFINER functions.

## What this adds (purely additive; no existing table or function is changed)
- staff_account_sponsors          one row per account: sponsor name, role, last touch (time + short note).
- staff_set_exec_sponsor(...)     assign / replace the sponsor. Replacing the person resets last touch.
- staff_clear_exec_sponsor(uuid)  remove the sponsor.
- staff_log_exec_touch(...)       record a touchpoint.
- staff_get_exec_sponsor(uuid)    one account (for the account detail panel).
- staff_list_exec_sponsors()      all sponsored, non-canceled accounts with next_due_at (reminder source).

## Reminder rule
next_due_at = coalesce(last_touch_at, assigned_at) + 90 days (_exec_sponsor_cadence_days()).
The UI derives overdue / due soon / ok from next_due_at. Reminders are an in-app list for staff; nothing is
sent to anyone. 90 days is a proposal (TODO(owner): confirm cadence).

## Safety
- RLS on, NO policies, all table privileges revoked from anon/authenticated.
- Every function checks is_vireek_staff(auth.uid()); writes are audited in staff_audit_log
  (existing action 'explorer_list', metadata.view = 'exec_sponsor_*'), as staff_cs_tasks does.
- The sponsor is free text (name + role): sponsors are not required to be app users.

## Requires
is_vireek_staff(uuid), staff_audit_log (staff_id, staff_email, action, target_account_id, metadata), profiles(id, role, status, company_name, email).

## Rollback (manual, destructive; run only on purpose)
DROP FUNCTION public.staff_list_exec_sponsors();
DROP FUNCTION public.staff_get_exec_sponsor(uuid);
DROP FUNCTION public.staff_log_exec_touch(uuid, text, timestamptz);
DROP FUNCTION public.staff_clear_exec_sponsor(uuid);
DROP FUNCTION public.staff_set_exec_sponsor(uuid, text, text);
DROP FUNCTION public._exec_sponsor_cadence_days();
DROP TABLE public.staff_account_sponsors;
*/

-- rollback: see the commented block above (drop the 5 staff_* functions, the cadence helper, then the table).

DO $$
BEGIN
  IF to_regprocedure('public.is_vireek_staff(uuid)') IS NULL
     OR to_regclass('public.staff_audit_log') IS NULL
     OR to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'exec_sponsor: prerequisites missing (is_vireek_staff, staff_audit_log, profiles)';
  END IF;
END $$;

-- 1. Table ---------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff_account_sponsors (
  account_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  sponsor_name text NOT NULL CHECK (char_length(btrim(sponsor_name)) BETWEEN 1 AND 120),
  sponsor_role text NOT NULL CHECK (char_length(btrim(sponsor_role)) BETWEEN 1 AND 120),
  last_touch_at timestamptz,
  last_touch_note text CHECK (last_touch_note IS NULL OR char_length(last_touch_note) <= 500),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.staff_account_sponsors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_account_sponsors FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.staff_account_sponsors IS 'Executive sponsor per account. Staff only, via staff_*_exec_* functions. Never shown to tenants.';

-- 2. Cadence (single place for the number; src/lib/execSponsor.ts mirrors it, a test keeps them equal) --
CREATE OR REPLACE FUNCTION public._exec_sponsor_cadence_days()
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$ SELECT 90 $$;

-- 3. Set / replace --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_set_exec_sponsor(p_account uuid, p_name text, p_role text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := btrim(coalesce(p_name, ''));
  v_role text := btrim(coalesce(p_role, ''));
  v_email text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_account IS NULL OR char_length(v_name) NOT BETWEEN 1 AND 120 OR char_length(v_role) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_account AND p.role = 'owner') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'account_not_found');
  END IF;

  INSERT INTO public.staff_account_sponsors AS s (account_id, sponsor_name, sponsor_role, updated_by)
  VALUES (p_account, v_name, v_role, auth.uid())
  ON CONFLICT (account_id) DO UPDATE
    SET sponsor_role = EXCLUDED.sponsor_role,
        -- a different person has not touched the account yet: restart the clock from now
        last_touch_at = CASE WHEN lower(s.sponsor_name) = lower(EXCLUDED.sponsor_name) THEN s.last_touch_at ELSE NULL END,
        last_touch_note = CASE WHEN lower(s.sponsor_name) = lower(EXCLUDED.sponsor_name) THEN s.last_touch_note ELSE NULL END,
        assigned_at = CASE WHEN lower(s.sponsor_name) = lower(EXCLUDED.sponsor_name) THEN s.assigned_at ELSE now() END,
        sponsor_name = EXCLUDED.sponsor_name,
        updated_at = now(),
        updated_by = auth.uid();

  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
  INSERT INTO public.staff_audit_log (staff_id, staff_email, action, target_account_id, metadata)
  VALUES (auth.uid(), v_email, 'explorer_list', p_account, jsonb_build_object('view', 'exec_sponsor_set'));

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 4. Clear ----------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_clear_exec_sponsor(p_account uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted integer;
  v_email text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_account IS NULL THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.staff_account_sponsors s WHERE s.account_id = p_account;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  IF v_deleted = 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_sponsor');
  END IF;

  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
  INSERT INTO public.staff_audit_log (staff_id, staff_email, action, target_account_id, metadata)
  VALUES (auth.uid(), v_email, 'explorer_list', p_account, jsonb_build_object('view', 'exec_sponsor_clear'));

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 5. Log a touchpoint -----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_log_exec_touch(
  p_account uuid,
  p_note text DEFAULT NULL,
  p_touched_at timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
  v_at timestamptz := coalesce(p_touched_at, now());
  v_hit uuid;
  v_email text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_account IS NULL OR v_at > now() + interval '5 minutes' OR v_at < now() - interval '400 days' THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE = '22023';
  END IF;

  UPDATE public.staff_account_sponsors s
     SET last_touch_at = v_at,
         last_touch_note = v_note,
         updated_at = now(),
         updated_by = auth.uid()
   WHERE s.account_id = p_account
  RETURNING s.account_id INTO v_hit;

  IF v_hit IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_sponsor');
  END IF;

  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
  INSERT INTO public.staff_audit_log (staff_id, staff_email, action, target_account_id, metadata)
  VALUES (auth.uid(), v_email, 'explorer_list', p_account, jsonb_build_object('view', 'exec_sponsor_touch'));

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 6. Read one -------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_get_exec_sponsor(p_account uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_account IS NULL THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object('ok', true, 'cadence_days', public._exec_sponsor_cadence_days(), 'sponsor', (
    SELECT jsonb_build_object(
             'account_id', s.account_id,
             'sponsor_name', s.sponsor_name,
             'sponsor_role', s.sponsor_role,
             'last_touch_at', s.last_touch_at,
             'last_touch_note', s.last_touch_note,
             'assigned_at', s.assigned_at,
             'next_due_at', coalesce(s.last_touch_at, s.assigned_at) + make_interval(days => public._exec_sponsor_cadence_days())
           )
    FROM public.staff_account_sponsors s
    WHERE s.account_id = p_account
  ));
END;
$$;

-- 7. List (reminder source) -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_list_exec_sponsors()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object('ok', true, 'cadence_days', public._exec_sponsor_cadence_days(), 'sponsors', coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'account_id', r.account_id,
             'company_name', r.company_name,
             'email', r.email,
             'sponsor_name', r.sponsor_name,
             'sponsor_role', r.sponsor_role,
             'last_touch_at', r.last_touch_at,
             'assigned_at', r.assigned_at,
             'next_due_at', r.next_due_at
           ) ORDER BY r.next_due_at, r.account_id)
    FROM (
      SELECT s.account_id, p.company_name::text AS company_name, p.email::text AS email,
             s.sponsor_name, s.sponsor_role, s.last_touch_at, s.assigned_at,
             coalesce(s.last_touch_at, s.assigned_at) + make_interval(days => public._exec_sponsor_cadence_days()) AS next_due_at
      FROM public.staff_account_sponsors s
      JOIN public.profiles p ON p.id = s.account_id
      WHERE p.status IS DISTINCT FROM 'canceled'
      ORDER BY next_due_at, s.account_id
      LIMIT 500
    ) r
  ), '[]'::jsonb));
END;
$$;

-- 8. Grants ---------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._exec_sponsor_cadence_days() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_set_exec_sponsor(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_clear_exec_sponsor(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_log_exec_touch(uuid, text, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_get_exec_sponsor(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_list_exec_sponsors() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_set_exec_sponsor(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_clear_exec_sponsor(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_log_exec_touch(uuid, text, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_get_exec_sponsor(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_list_exec_sponsors() TO authenticated;
