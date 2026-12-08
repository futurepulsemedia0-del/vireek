/*
  # Results Plan — staff economics read model (task 40)

  One staff-only RPC. READ-ONLY: it creates no table and changes no existing object, so RLS is unchanged.
  Reads only results_plan_charges / results_plan_disputes / results_plan_accounts / results_plan_pricing_terms
  (+ profiles.company_name, as rp_staff_overview already does). Cost, margin and the flat-plan counterfactual are
  computed in TypeScript (supabase/functions/_shared/results-plan/economics.ts) so the maths is unit-tested.

  Requires: 20280402000000..20280402000200 results_plan migrations (rp_staff_guard, is_vireek_staff).

  ## Rollback
    DROP FUNCTION IF EXISTS public.rp_staff_economics(text, text);
*/

CREATE OR REPLACE FUNCTION public.rp_staff_economics(p_from text, p_to text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_rows jsonb;
  v_accounts jsonb;
BEGIN
  PERFORM public.rp_staff_guard();
  IF p_from IS NULL OR p_to IS NULL OR p_from !~ '^\d{4}-(0[1-9]|1[0-2])$' OR p_to !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'BAD_MONTH';
  END IF;
  IF p_from > p_to THEN RAISE EXCEPTION 'BAD_RANGE'; END IF;
  IF (substr(p_to, 1, 4)::int * 12 + substr(p_to, 6, 2)::int) - (substr(p_from, 1, 4)::int * 12 + substr(p_from, 6, 2)::int) > 23 THEN
    RAISE EXCEPTION 'RANGE_TOO_LONG';
  END IF;

  -- One row per account x month x outcome (outcome = job_type, lower-cased; NULL/blank = 'unspecified').
  -- Every charge counts as a served job (cost was incurred); only 'posted' charges are standing revenue,
  -- 'credited' charges are shown separately so credits are never subtracted twice.
  SELECT COALESCE(jsonb_agg(to_jsonb(g) ORDER BY g.user_id, g.month, g.outcome), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT c.user_id,
             c.month,
             COALESCE(NULLIF(lower(btrim(c.job_type)), ''), 'unspecified') AS outcome,
             COUNT(*)::int AS jobs_served,
             (COUNT(*) FILTER (WHERE c.status = 'posted'))::int AS jobs_posted,
             (COUNT(*) FILTER (WHERE c.status = 'credited'))::int AS jobs_credited,
             (COUNT(*) FILTER (WHERE c.status = 'voided'))::int AS jobs_voided,
             (COUNT(*) FILTER (WHERE c.status IN ('pending', 'failed')))::int AS jobs_unposted,
             COALESCE(SUM(c.amount_cents) FILTER (WHERE c.status = 'posted'), 0)::bigint AS posted_cents,
             COALESCE(SUM(c.amount_cents) FILTER (WHERE c.status = 'credited'), 0)::bigint AS credited_cents,
             COUNT(d.id)::int AS disputes,
             (COUNT(*) FILTER (WHERE c.bound_by = 'monthly_cap'))::int AS monthly_cap_hits,
             (COUNT(*) FILTER (WHERE c.bound_by = 'flat_plan_cap'))::int AS flat_cap_hits,
             (COUNT(*) FILTER (WHERE c.bound_by = 'guarantee_cap'))::int AS guarantee_cap_hits,
             COALESCE(SUM(c.list_price_cents - c.amount_cents) FILTER (
               WHERE c.bound_by IN ('monthly_cap', 'flat_plan_cap', 'guarantee_cap')
                 AND c.list_price_cents IS NOT NULL AND c.amount_cents IS NOT NULL), 0)::bigint AS waived_cents
        FROM results_plan_charges c
        LEFT JOIN results_plan_disputes d ON d.charge_id = c.id   -- results_plan_disputes.charge_id is UNIQUE: no row fan-out
       WHERE c.month >= p_from AND c.month <= p_to
       GROUP BY c.user_id, c.month, COALESCE(NULLIF(lower(btrim(c.job_type)), ''), 'unspecified')
    ) g;

  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.user_id), '[]'::jsonb) INTO v_accounts
    FROM (
      SELECT a.user_id,
             p.company_name,
             a.status,
             a.opted_in_at,
             a.flat_plan_cents,
             t.currency,
             t.model,
             t.base_fee_cents,
             t.monthly_floor_cents
        FROM results_plan_accounts a
        JOIN profiles p ON p.id = a.user_id
        LEFT JOIN results_plan_pricing_terms t ON t.id = a.terms_id
       WHERE a.opted_in_at IS NOT NULL
          OR EXISTS (SELECT 1 FROM results_plan_charges c WHERE c.user_id = a.user_id AND c.month >= p_from AND c.month <= p_to)
    ) x;

  RETURN jsonb_build_object('accounts', v_accounts, 'rows', v_rows);
END $$;

REVOKE ALL ON FUNCTION public.rp_staff_economics(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rp_staff_economics(text, text) TO authenticated;
