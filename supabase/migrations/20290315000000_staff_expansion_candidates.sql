/*
  # Staff "expansion candidates" (read-only query)

  Playbook: docs/customer-success/expansion.md. Purely additive and idempotent: ONE function, no table, no column,
  no trigger, no data written (apart from the audit row every staff read already produces).

  ## What it returns
  Paying owner accounts that are close to, or over, a plan limit, from tables that already exist:
    - minutes : profiles.minutes_used_this_month / profiles.minutes_included   (meter: 20260927000000_call_usage_metering)
    - seats / locations / phoneNumbers : plan_usage() / plan_effective_limit()  (20290303000000_plan_entitlements)
  plus calls in the last 30 days (calls.call_datetime) as context. A dimension with no fixed limit (NULL, e.g. enterprise)
  is never a signal. The default threshold 80% is the same one the owner alert uses (docs/USAGE_ALERTS.md: minutes_80).

  ## Scope rules (so staff are not pointed at the wrong accounts)
  - owners only, status 'active', subscription not canceled, NO open dunning (dunning_stage = 0): billing problems go to churn-save, not expansion.
  - effective tier <> 'free': free / trial accounts are a conversion question, not an expansion one.

  ## Security
  - SECURITY DEFINER, search_path pinned, is_vireek_staff() via _growth_assert_staff() (which writes the staff_audit_log row;
    reads are audited at most once a minute per view). EXECUTE revoked from PUBLIC/anon, granted to authenticated.
  - Cross-tenant by design (staff only). Returns company_name and counts only: no email, phone, transcript or address.

  ## Requires
  is_vireek_staff(uuid), _growth_assert_staff(text,text), plan_effective_tier(uuid), plan_effective_limit(uuid,text),
  plan_usage(uuid,text), profiles (role, status, subscription_status, dunning_stage, minutes_used_this_month,
  minutes_included, company_name, created_at), calls (user_id, call_datetime).

  ## Rollback
    DROP FUNCTION IF EXISTS public.staff_expansion_candidates(integer, integer);
*/

-- rollback: DROP FUNCTION IF EXISTS public.staff_expansion_candidates(integer, integer);  (read-only function, nothing else to undo)

DO $$
BEGIN
  IF to_regprocedure('public.is_vireek_staff(uuid)') IS NULL
     OR to_regprocedure('public._growth_assert_staff(text,text)') IS NULL
     OR to_regprocedure('public.plan_effective_tier(uuid)') IS NULL
     OR to_regprocedure('public.plan_effective_limit(uuid,text)') IS NULL
     OR to_regprocedure('public.plan_usage(uuid,text)') IS NULL
     OR to_regclass('public.profiles') IS NULL
     OR to_regclass('public.calls') IS NULL THEN
    RAISE EXCEPTION 'staff_expansion_candidates: prerequisites missing (staff helpers, plan entitlements, profiles, calls)';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.staff_expansion_candidates(p_threshold_pct integer DEFAULT 80, p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
BEGIN
  PERFORM public._growth_assert_staff('expansion_candidates');
  IF p_threshold_pct IS NULL OR p_threshold_pct < 50 OR p_threshold_pct > 200 THEN
    RAISE EXCEPTION 'invalid_threshold' USING ERRCODE = '22023';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 200 THEN
    RAISE EXCEPTION 'invalid_limit' USING ERRCODE = '22023';
  END IF;

  WITH owners AS (
    SELECT p.id, p.company_name, p.created_at, p.minutes_used_this_month, p.minutes_included,
           public.plan_effective_tier(p.id) AS tier
      FROM public.profiles p
     WHERE p.role = 'owner'
       AND p.status = 'active'
       AND p.subscription_status IS DISTINCT FROM 'canceled'
       AND coalesce(p.dunning_stage, 0) = 0
  ), paid AS (
    SELECT * FROM owners WHERE tier <> 'free'
  ), dims AS (
    SELECT o.id, 'minutes'::text AS key, o.minutes_used_this_month::numeric AS used, o.minutes_included::numeric AS lim
      FROM paid o
    UNION ALL
    SELECT o.id, k.key, public.plan_usage(o.id, k.key)::numeric, public.plan_effective_limit(o.id, k.key)::numeric
      FROM paid o CROSS JOIN (VALUES ('seats'), ('locations'), ('phoneNumbers')) AS k(key)
  ), scored AS (
    SELECT d.id, d.key, coalesce(d.used, 0) AS used, d.lim,
           round(100 * coalesce(d.used, 0) / d.lim)::integer AS pct
      FROM dims d
     WHERE d.lim IS NOT NULL AND d.lim > 0
  ), flagged AS (
    SELECT s.id,
           max(s.pct) AS top_pct,
           jsonb_agg(jsonb_build_object('key', s.key, 'used', s.used, 'limit', s.lim, 'pct', s.pct) ORDER BY s.pct DESC, s.key) AS dimensions
      FROM scored s
     GROUP BY s.id
    HAVING max(s.pct) >= p_threshold_pct
  ), top AS (
    SELECT f.*, o.company_name, o.created_at, o.tier,
           (SELECT count(*) FROM public.calls c WHERE c.user_id = f.id AND c.call_datetime >= now() - interval '30 days') AS calls_30d
      FROM flagged f JOIN paid o ON o.id = f.id
     ORDER BY f.top_pct DESC, o.created_at
     LIMIT p_limit
  )
  SELECT jsonb_build_object(
    'generated_at', now(),
    'threshold_pct', p_threshold_pct,
    'scanned', (SELECT count(*) FROM paid),
    'matched', (SELECT count(*) FROM flagged),
    'candidates', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'account_id', t.id, 'company_name', t.company_name, 'tier', t.tier, 'signup_at', t.created_at,
        'top_pct', t.top_pct, 'calls_30d', t.calls_30d, 'dimensions', t.dimensions) ORDER BY t.top_pct DESC, t.created_at) FROM top t), '[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END $$;

REVOKE ALL ON FUNCTION public.staff_expansion_candidates(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_expansion_candidates(integer, integer) TO authenticated;
