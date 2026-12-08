/*
  # Account segmentation (platform staff ONLY, read-only, additive)

  Segments every eligible account on four dimensions and lets staff count accounts per segment. Definitions, caveats
  and the open decisions live in docs/strategy/segmentation.md. No cut-off, threshold or target is invented here:
  the call-volume bands are supplied by the caller of the RPC (see p_calls_low / p_calls_high) and are NOT defaulted.

    trade        business_profile.primary_industry, else signup_qualification.trade        (self-reported)
    size         business_profile.team_size,        else signup_qualification.team_size    (self-reported)
    tech_stack   business_profile.scheduling_tool                                          (self-reported)
    call volume  handled calls in the last 30 days, counted with north_star_calls_v       (observed)

  Also exposed per account, NOT used to cut segments: integrations_n (connected providers, lower bound; reused from
  moat_integrations_v) and technicians_n (active team members with role 'technician'; used only as a cross-check on
  self-reported size).

  Objects
       segment_accounts_v            one row per eligible account (not platform staff, not a synthetic probe tenant)
       staff_segment_counts(int, int, boolean)   staff-only SECURITY DEFINER RPC -> jsonb of aggregates
                                                 (no account ids, names, e-mails or free text)

  Tenant boundary: the view reads across ALL tenants, so every client privilege on it is revoked (views run with the
  owner's rights and would bypass RLS). It is reachable only through the RPC, which re-checks is_vireek_staff(auth.uid()).
  Same pattern as 20290311000000_moat_metrics.sql and 20290305000000_north_star_metric_tree.sql.

  Reuses (does not duplicate): moat_accounts_v and moat_integrations_v (20290311000000_moat_metrics.sql),
  north_star_calls_v (20290305000000_north_star_metric_tree.sql).

  Requires (all created by earlier migrations): profiles(status), business_profile(user_id, primary_industry, team_size,
  scheduling_tool), signup_qualification(user_id, trade, team_size), team_members(account_owner_id, role, invite_status),
  is_vireek_staff(uuid), moat_accounts_v, moat_integrations_v, north_star_calls_v.

  Performance: NOT MEASURED (no database was available when this was written). The view aggregates north_star_calls_v
  (a join of calls and profiles) over a 30-day window and team_members across all tenants. If the RPC is slow on
  production data, check the plan with EXPLAIN (ANALYZE, BUFFERS) and consider materialising the view on a schedule.

  ROLLBACK (derived view and function only, no data is stored):
    DROP FUNCTION IF EXISTS public.staff_segment_counts(integer, integer, boolean);
    DROP VIEW IF EXISTS public.segment_accounts_v;
*/
-- rollback: drop the RPC, then the view (see the ROLLBACK block above); no data is stored, so nothing is lost.

-- =============================================================
-- One row per eligible account
--   Unrecognised values are kept visible instead of being folded into "other": a NULL or empty answer is 'unknown', an
--   answer outside the known option list is 'unrecognised' (business_profile columns are free text, so drift is possible).
--   'other' only ever means the customer chose "other" / "something else" themselves.
-- =============================================================
CREATE OR REPLACE VIEW public.segment_accounts_v AS
WITH calls30 AS (
  SELECT user_id, count(*)::integer AS n
    FROM public.north_star_calls_v
   WHERE call_datetime >= now() - interval '30 days'
     AND call_datetime <= now()
   GROUP BY user_id
), techs AS (
  SELECT account_owner_id AS user_id, count(*)::integer AS n
    FROM public.team_members
   WHERE role = 'technician' AND invite_status = 'active'
   GROUP BY account_owner_id
), raw AS (
  SELECT
    a.user_id,
    a.profile_status,
    a.account_created_at,
    NULLIF(btrim(bp.primary_industry), '')  AS bp_trade,
    NULLIF(btrim(bp.team_size), '')         AS bp_size,
    NULLIF(btrim(bp.scheduling_tool), '')   AS bp_stack,
    sq.trade                                AS sq_trade,
    sq.team_size                            AS sq_size
  FROM public.moat_accounts_v a
  LEFT JOIN public.business_profile     bp ON bp.user_id = a.user_id
  LEFT JOIN public.signup_qualification sq ON sq.user_id = a.user_id
), picked AS (
  SELECT r.*,
         COALESCE(r.bp_trade, r.sq_trade) AS trade_raw,
         COALESCE(r.bp_size,  r.sq_size)  AS size_raw,
         r.bp_stack                       AS stack_raw
    FROM raw r
)
SELECT
  p.user_id,
  p.profile_status,
  p.account_created_at,
  CASE WHEN p.trade_raw IS NULL THEN 'unknown'
       WHEN p.trade_raw IN ('hvac', 'plumbing', 'electrical', 'roofing', 'general_home_services', 'other') THEN p.trade_raw
       ELSE 'unrecognised' END                                                            AS trade,
  CASE WHEN p.bp_trade IS NOT NULL THEN 'business_profile'
       WHEN p.sq_trade IS NOT NULL THEN 'signup_qualification' END                        AS trade_source,
  CASE WHEN p.size_raw IS NULL THEN 'unknown'
       WHEN p.size_raw IN ('solo', '2-5', '6-15', '16+') THEN p.size_raw
       ELSE 'unrecognised' END                                                            AS size,
  CASE WHEN p.bp_size IS NOT NULL THEN 'business_profile'
       WHEN p.sq_size IS NOT NULL THEN 'signup_qualification' END                         AS size_source,
  CASE WHEN p.stack_raw IS NULL THEN 'unknown'
       WHEN p.stack_raw IN ('service_titan', 'housecall_pro', 'jobber', 'other', 'none') THEN p.stack_raw
       ELSE 'unrecognised' END                                                            AS tech_stack,
  COALESCE(c.n, 0)                                                                        AS calls_30d,
  COALESCE(i.integrations_n, 0)                                                           AS integrations_n,
  COALESCE(t.n, 0)                                                                        AS technicians_n
FROM picked p
LEFT JOIN calls30 c                       ON c.user_id = p.user_id
LEFT JOIN techs   t                       ON t.user_id = p.user_id
LEFT JOIN public.moat_integrations_v i    ON i.user_id = p.user_id;

COMMENT ON VIEW public.segment_accounts_v IS 'Segmentation: one row per eligible account (trade, size, tech stack, handled calls in the last 30 days). Cross-tenant, staff RPC only. See docs/strategy/segmentation.md.';

-- Cross-tenant view: not readable by clients. Only the staff RPC below reads it.
REVOKE ALL ON public.segment_accounts_v FROM PUBLIC, anon, authenticated;

-- =============================================================
-- Staff-only read API (aggregates only)
--   p_calls_low / p_calls_high: upper bounds (handled calls per 30 days) of the 'low' and 'mid' bands. 'none' is 0 calls,
--                  'low' is 1..p_calls_low, 'mid' is p_calls_low+1..p_calls_high, 'high' is above p_calls_high. Pass both or
--                  neither. With neither, call_band is 'unbanded' and the call-volume distribution is returned so the
--                  cut-offs can be chosen from real data. There is deliberately no default cut-off.
--   p_active_only: restrict to profiles whose status is 'active' (the column default).
-- =============================================================
CREATE OR REPLACE FUNCTION public.staff_segment_counts(
  p_calls_low   integer DEFAULT NULL,
  p_calls_high  integer DEFAULT NULL,
  p_active_only boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_out jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF (p_calls_low IS NULL) <> (p_calls_high IS NULL) THEN
    RAISE EXCEPTION 'pass both p_calls_low and p_calls_high, or neither' USING ERRCODE = '22023';
  END IF;
  IF p_calls_low IS NOT NULL AND (p_calls_low < 1 OR p_calls_high <= p_calls_low OR p_calls_high > 1000000) THEN
    RAISE EXCEPTION 'require 1 <= p_calls_low < p_calls_high <= 1000000' USING ERRCODE = '22023';
  END IF;
  p_active_only := COALESCE(p_active_only, true);

  WITH base AS (
    SELECT s.*,
           CASE WHEN p_calls_low IS NULL      THEN 'unbanded'
                WHEN s.calls_30d = 0          THEN 'none'
                WHEN s.calls_30d <= p_calls_low  THEN 'low'
                WHEN s.calls_30d <= p_calls_high THEN 'mid'
                ELSE 'high' END AS call_band
      FROM public.segment_accounts_v s
     WHERE NOT p_active_only OR s.profile_status = 'active'
  ), seg AS (
    SELECT trade, size, tech_stack, call_band, count(*)::integer AS n
      FROM base
     GROUP BY trade, size, tech_stack, call_band
  )
  SELECT jsonb_build_object(
    'generated_at',       now(),
    'definition_version', 1,
    'active_only',        p_active_only,
    'calls_window_days',  30,
    'call_band_bounds',   CASE WHEN p_calls_low IS NULL THEN NULL
                               ELSE jsonb_build_object('low_max', p_calls_low, 'mid_max', p_calls_high) END,
    'accounts_n',         (SELECT count(*) FROM base),
    'segments', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                   'trade', trade, 'size', size, 'tech_stack', tech_stack, 'call_band', call_band, 'accounts_n', n)
                 ORDER BY n DESC, trade, size, tech_stack, call_band), '[]'::jsonb) FROM seg),
    'by_trade',      (SELECT COALESCE(jsonb_object_agg(k, n), '{}'::jsonb) FROM (SELECT trade      AS k, count(*) AS n FROM base GROUP BY trade)      x),
    'by_size',       (SELECT COALESCE(jsonb_object_agg(k, n), '{}'::jsonb) FROM (SELECT size       AS k, count(*) AS n FROM base GROUP BY size)       x),
    'by_tech_stack', (SELECT COALESCE(jsonb_object_agg(k, n), '{}'::jsonb) FROM (SELECT tech_stack AS k, count(*) AS n FROM base GROUP BY tech_stack) x),
    'by_call_band',  (SELECT COALESCE(jsonb_object_agg(k, n), '{}'::jsonb) FROM (SELECT call_band  AS k, count(*) AS n FROM base GROUP BY call_band)  x),
    'calls_30d_distribution', (SELECT jsonb_build_object(
                   'accounts_with_calls_n', count(*) FILTER (WHERE calls_30d > 0),
                   'p25', percentile_cont(0.25) WITHIN GROUP (ORDER BY calls_30d),
                   'p50', percentile_cont(0.50) WITHIN GROUP (ORDER BY calls_30d),
                   'p75', percentile_cont(0.75) WITHIN GROUP (ORDER BY calls_30d),
                   'p90', percentile_cont(0.90) WITHIN GROUP (ORDER BY calls_30d),
                   'max', max(calls_30d)) FROM base),
    'data_quality', (SELECT jsonb_build_object(
                   'trade_unknown_n',        count(*) FILTER (WHERE trade = 'unknown'),
                   'trade_unrecognised_n',   count(*) FILTER (WHERE trade = 'unrecognised'),
                   'size_unknown_n',         count(*) FILTER (WHERE size = 'unknown'),
                   'size_unrecognised_n',    count(*) FILTER (WHERE size = 'unrecognised'),
                   'stack_unknown_n',        count(*) FILTER (WHERE tech_stack = 'unknown'),
                   'stack_unrecognised_n',   count(*) FILTER (WHERE tech_stack = 'unrecognised'),
                   'trade_from_signup_n',    count(*) FILTER (WHERE trade_source = 'signup_qualification'),
                   'size_from_signup_n',     count(*) FILTER (WHERE size_source  = 'signup_qualification'),
                   -- Observed active technicians exceed what the self-reported size band allows. Band ceilings come from
                   -- the option labels themselves (solo = 1 person, 2-5, 6-15); '16+' has no ceiling.
                   'size_below_observed_technicians_n', count(*) FILTER (WHERE
                        (size = 'solo' AND technicians_n > 1)
                     OR (size = '2-5'  AND technicians_n > 5)
                     OR (size = '6-15' AND technicians_n > 15)),
                   'accounts_with_integration_n', count(*) FILTER (WHERE integrations_n > 0)) FROM base)
  )
  INTO v_out;

  RETURN v_out;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_segment_counts(integer, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_segment_counts(integer, integer, boolean) TO authenticated;
