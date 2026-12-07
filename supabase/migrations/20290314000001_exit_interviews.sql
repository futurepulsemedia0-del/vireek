/*
# Exit interviews: aggregate themes only (flag-gated, staff-only, optional)

## Why
docs/hr/exit-interview.md describes the interview. Vireek stores ONLY the coded outcome so leaders can see
recurring reasons for leaving without a record that points at a person.

## What this adds (purely additive)
- feature flag `hr_exit_interviews`   default OFF. Master `enabled` switch is the only gate. Every RPC returns
                                      {ok:false, reason:'flag_off'} while it is off and writes nothing.
- exit_interviews                     one row per completed interview: calendar quarter, coarse role family,
                                      tenure band, departure type, 1-5 theme codes. NOTHING else.
- staff_record_exit_interview(...)    insert one coded outcome.
- staff_exit_interview_summary(int)   theme counts over COMPLETED quarters, suppressed below a minimum cohort.

## Deliberately NOT stored
No name, email, user id, staff id, free text, notes, quote, exact date, manager, team, salary or location.
Rows carry no created_at/updated_at: a precise timestamp next to the staff audit trail would let a reader
match a row to a person. The only time field is the quarter.

## Safety
- RLS is on with NO policies and every table privilege is revoked from anon/authenticated: the table is
  reachable only through the SECURITY DEFINER functions below, which check is_vireek_staff().
- No list, read-one, update or delete RPC exists, so no client can fetch or edit an individual row.
  Corrections are a manual, owner-approved database operation (see docs/hr/exit-interview.md section 7).
- Summary rules: completed quarters only (the quarter in progress is never included), no breakdown by role,
  tenure or departure type, no counts at all when fewer than the minimum cohort, and a theme count is shown
  only when it reaches the minimum. The minimum (5) matches v_min_cohort_size in
  20260923000000_cross_tenant_benchmarking.sql. TODO(owner): confirm 5 is right for Vireek's headcount.
- Audit: a staff_audit_log row (existing action 'explorer_list', metadata.view = 'exit_interview_record' or
  'exit_interview_summary') is written. It never contains themes, role, tenure or period.
- Vocabulary lives in the table CHECK constraints. Changing a theme code or role family needs a new migration
  that drops and re-adds the constraint, and an edit of docs/hr/exit-interview.md (a test keeps them in sync).

## Requires
is_vireek_staff(uuid), feature_flags (with kind, risk), staff_audit_log.

## Rollback (manual, destructive; run only on purpose)
DROP FUNCTION public.staff_exit_interview_summary(integer);
DROP FUNCTION public.staff_record_exit_interview(date, text, text, text, text[]);
DROP TABLE public.exit_interviews;
DELETE FROM public.feature_flags WHERE key = 'hr_exit_interviews';
*/

-- rollback: see the commented block above (drop the 2 functions, then exit_interviews, then delete the hr_exit_interviews flag row). Safe once the flag is off; the data is internal aggregate-only.

DO $$
BEGIN
  IF to_regprocedure('public.is_vireek_staff(uuid)') IS NULL
     OR to_regclass('public.feature_flags') IS NULL
     OR to_regclass('public.staff_audit_log') IS NULL THEN
    RAISE EXCEPTION 'exit_interviews: prerequisites missing (is_vireek_staff, feature_flags, staff_audit_log)';
  END IF;
END $$;

-- 1. Flag (default OFF) --------------------------------------------------------------
INSERT INTO public.feature_flags (key, name, description, enabled, rollout_pct, kind, risk)
VALUES ('hr_exit_interviews', 'HR exit interview themes',
        'Lets staff record coded exit-interview themes (no names, no free text) and read minimum-cohort aggregates. Master switch only (staff internal). Owner: not yet assigned (see docs/OWNERS.md).',
        false, 0, 'ops', 'low')
ON CONFLICT (key) DO NOTHING;

-- 2. Table ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.exit_interviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_start date NOT NULL
    CHECK (period_start = date_trunc('quarter', period_start::timestamp)::date),
  role_family text NOT NULL
    CHECK (role_family IN ('engineering', 'product_design', 'support_success', 'sales_marketing', 'operations_admin', 'leadership', 'other')),
  tenure_band text NOT NULL
    CHECK (tenure_band IN ('under_1y', '1_to_3y', 'over_3y')),
  departure_type text NOT NULL
    CHECK (departure_type IN ('voluntary', 'other')),
  themes text[] NOT NULL
    CHECK (
      cardinality(themes) BETWEEN 1 AND 5
      AND themes <@ ARRAY[
        'compensation_benefits', 'career_growth', 'management_leadership', 'workload_wellbeing',
        'role_clarity_scope', 'culture_inclusion', 'remote_flexibility', 'tools_process',
        'mission_strategy', 'personal_external'
      ]::text[]
    )
);

CREATE INDEX IF NOT EXISTS idx_exit_interviews_period ON public.exit_interviews (period_start);

ALTER TABLE public.exit_interviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.exit_interviews FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.exit_interviews IS 'Coded exit-interview outcomes, aggregate use only. No person identifiers, no free text, no timestamps. Staff only, via staff_*_exit_interview* functions.';

-- 3. Record --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_record_exit_interview(
  p_period date,
  p_role_family text,
  p_tenure_band text,
  p_departure_type text,
  p_themes text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_on boolean;
  v_email text;
  v_cur date := date_trunc('quarter', now() AT TIME ZONE 'UTC')::date;
  v_themes text[];
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT f.enabled INTO v_on FROM public.feature_flags f WHERE f.key = 'hr_exit_interviews';
  IF v_on IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'flag_off');
  END IF;

  IF p_period IS NULL OR p_period > v_cur THEN
    RAISE EXCEPTION 'invalid_period' USING ERRCODE = '22023';
  END IF;
  IF p_themes IS NULL THEN
    RAISE EXCEPTION 'invalid_themes' USING ERRCODE = '22023';
  END IF;

  -- One theme counts once per interview; stored sorted so equal inputs give equal rows.
  v_themes := ARRAY(SELECT DISTINCT t FROM unnest(p_themes) AS t ORDER BY t);

  -- Remaining validation (quarter start, enums, 1-5 known theme codes) is the table's CHECK constraints (23514).
  INSERT INTO public.exit_interviews (period_start, role_family, tenure_band, departure_type, themes)
  VALUES (p_period, p_role_family, p_tenure_band, p_departure_type, v_themes);

  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
  INSERT INTO public.staff_audit_log (staff_id, staff_email, action, metadata)
  VALUES (auth.uid(), v_email, 'explorer_list', jsonb_build_object('view', 'exit_interview_record'));

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 4. Summary -------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_exit_interview_summary(p_quarters integer DEFAULT 4)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_min CONSTANT integer := 5;
  v_on boolean;
  v_email text;
  v_cur date := date_trunc('quarter', now() AT TIME ZONE 'UTC')::date;
  v_from date;
  v_n integer;
  v_themes jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_quarters IS NULL OR p_quarters < 1 OR p_quarters > 8 THEN
    RAISE EXCEPTION 'invalid_quarters' USING ERRCODE = '22023';
  END IF;

  SELECT f.enabled INTO v_on FROM public.feature_flags f WHERE f.key = 'hr_exit_interviews';
  IF v_on IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'flag_off');
  END IF;

  v_from := (v_cur - make_interval(months => p_quarters * 3))::date;

  SELECT count(*)::integer INTO v_n
    FROM public.exit_interviews e
   WHERE e.period_start >= v_from AND e.period_start < v_cur;

  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
  INSERT INTO public.staff_audit_log (staff_id, staff_email, action, metadata)
  VALUES (auth.uid(), v_email, 'explorer_list', jsonb_build_object('view', 'exit_interview_summary'));

  -- Below the minimum cohort nothing is revealed, not even how many interviews exist.
  IF v_n < v_min THEN
    RETURN jsonb_build_object('ok', true, 'suppressed', true, 'min_cohort', v_min,
                              'window_from', v_from, 'window_to', v_cur);
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('theme', s.theme, 'interviews', s.c) ORDER BY s.c DESC, s.theme), '[]'::jsonb)
    INTO v_themes
    FROM (
      SELECT u.theme, count(*)::integer AS c
        FROM public.exit_interviews e
       CROSS JOIN LATERAL unnest(e.themes) AS u(theme)
       WHERE e.period_start >= v_from AND e.period_start < v_cur
       GROUP BY u.theme
      HAVING count(*) >= v_min
    ) s;

  RETURN jsonb_build_object('ok', true, 'suppressed', false, 'min_cohort', v_min,
                            'window_from', v_from, 'window_to', v_cur,
                            'interviews', v_n, 'themes', v_themes);
END;
$$;

-- 5. Grants --------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.staff_record_exit_interview(date, text, text, text, text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_exit_interview_summary(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_record_exit_interview(date, text, text, text, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_exit_interview_summary(integer) TO authenticated;
