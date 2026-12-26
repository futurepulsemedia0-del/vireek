/*
  # Additional industries (23)

  Widens three value lists. No table, column, grant or RLS policy changes, no data is modified.
  Idempotent: safe to run more than once.

  Rollback: only possible while no row uses a new value. Re-run the previous definitions from
  20290306000000 (constraint), 20290315000000 (view) and 20271201000000 (talent_trades()).
*/

ALTER TABLE public.signup_qualification DROP CONSTRAINT IF EXISTS signup_qualification_trade_check;
ALTER TABLE public.signup_qualification ADD CONSTRAINT signup_qualification_trade_check
  CHECK (trade IN ('hvac','plumbing','electrical','roofing','septic','tree_care','property_maintenance','water_treatment','windows_glass','security_alarm','towing_roadside','remodeling','snow_removal','fire_protection','chimney','insulation','exterior_cleaning','fencing_deck','junk_removal','moving','concrete_masonry','siding','drywall_tile','paving','excavation','irrigation','elevator','general_home_services','other'));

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
       WHEN p.trade_raw IN ('hvac', 'plumbing', 'electrical', 'roofing', 'septic', 'tree_care', 'property_maintenance', 'water_treatment', 'windows_glass', 'security_alarm', 'towing_roadside', 'remodeling', 'snow_removal', 'fire_protection', 'chimney', 'insulation', 'exterior_cleaning', 'fencing_deck', 'junk_removal', 'moving', 'concrete_masonry', 'siding', 'drywall_tile', 'paving', 'excavation', 'irrigation', 'elevator', 'general_home_services', 'other') THEN p.trade_raw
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

REVOKE ALL ON public.segment_accounts_v FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.talent_trades()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT ARRAY['hvac','plumbing','electrical','roofing','restoration','locksmith','appliance_repair','garage_door','pest_control','landscaping','solar','general_handyman','painting','flooring','carpentry','welding','septic','tree_care','property_maintenance','water_treatment','windows_glass','security_alarm','towing_roadside','remodeling','snow_removal','fire_protection','chimney','insulation','exterior_cleaning','fencing_deck','junk_removal','moving','concrete_masonry','siding','drywall_tile','paving','excavation','irrigation','elevator']::text[];
$$;
