/*
  # Company KPI dashboard data (/staff/company-kpis) - platform staff ONLY

  What already existed (NOT duplicated):
    subscription_mrr_events   append-only Stripe-derived MRR ledger (20290301000100_founder_kpis.sql)
    cost_ledger               append-only variable-cost ledger, integer micro-USD (20281110000000_economics_cost_ledger.sql)
    cogs_assert_staff_month() staff + month guard (20290305000100_cogs_margin_views.sql)

  What this adds: two read-only, staff-only RPCs that hand the raw ingredients to the pure TypeScript engine
  (src/lib/companyKpis.ts). The KPI formulas live in ONE place (TypeScript, unit-tested); SQL only selects.

    staff_company_kpi_events()         every subscription ledger event as compact arrays
                                       [account_key, event_at, mrr_cents, status, kind]; jsonb (a single value is not
                                       cut by the PostgREST max-rows cap). Hard cap 100,000 events: above it the RPC
                                       says truncated=true and the client refuses to compute (no silently wrong KPIs).
    staff_company_kpi_costs(p_month)   one month of cost_ledger aggregates: total, estimated share, AI (llm_tokens),
                                       accounts with AI cost, unattributed cost, per resource type.

  Security: SECURITY DEFINER + is_vireek_staff(auth.uid()) re-checked inside; EXECUTE revoked from PUBLIC/anon.
  Tables are not touched (read only). Idempotent. Requires 20290301000100 and 20290305000100.
  NOT EXECUTED in authoring (no Postgres in the sandbox): run on a staging copy first.
  Rollback: DROP FUNCTION public.staff_company_kpi_events(); DROP FUNCTION public.staff_company_kpi_costs(date);
*/

CREATE OR REPLACE FUNCTION public.staff_company_kpi_events()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cap constant integer := 100000;
  v_total bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'staff only' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_total FROM public.subscription_mrr_events;

  RETURN jsonb_build_object(
    'total', v_total,
    'truncated', v_total > v_cap,
    'cap', v_cap,
    'oldest_at', (SELECT min(event_at) FROM public.subscription_mrr_events),
    'newest_at', (SELECT max(event_at) FROM public.subscription_mrr_events),
    'events', CASE WHEN v_total > v_cap THEN '[]'::jsonb ELSE coalesce((
      SELECT jsonb_agg(jsonb_build_array(e.account_key, e.event_at, e.mrr_cents, e.status, e.kind) ORDER BY e.event_at, e.ord, e.id)
      FROM public.subscription_mrr_events e
    ), '[]'::jsonb) END
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_company_kpi_costs(p_month date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_month date := public.cogs_assert_staff_month(p_month);  -- staff check + month range check
  v_start timestamptz := v_month::timestamptz;
  v_end   timestamptz := (v_month + interval '1 month')::timestamptz;
BEGIN
  RETURN (
    SELECT jsonb_build_object(
      'month', v_month,
      'events', count(*),
      'total_micro', coalesce(sum(l.cost_micro), 0)::bigint,
      'estimated_micro', coalesce(sum(l.cost_micro) FILTER (WHERE l.basis = 'estimated'), 0)::bigint,
      'ai_micro', coalesce(sum(l.cost_micro) FILTER (WHERE l.resource_type = 'llm_tokens'), 0)::bigint,
      'ai_estimated_micro', coalesce(sum(l.cost_micro) FILTER (WHERE l.resource_type = 'llm_tokens' AND l.basis = 'estimated'), 0)::bigint,
      'ai_accounts', count(DISTINCT l.account_id) FILTER (WHERE l.resource_type = 'llm_tokens' AND l.account_id IS NOT NULL),
      'unattributed_micro', coalesce(sum(l.cost_micro) FILTER (WHERE l.account_id IS NULL), 0)::bigint,
      'by_resource', coalesce((
        SELECT jsonb_agg(x ORDER BY x.cost_micro DESC, x.resource_type)
        FROM (
          SELECT r.resource_type,
                 coalesce(sum(r.cost_micro), 0)::bigint AS cost_micro,
                 coalesce(sum(r.cost_micro) FILTER (WHERE r.basis = 'estimated'), 0)::bigint AS estimated_micro,
                 count(*)::bigint AS events
          FROM public.cost_ledger r
          WHERE r.occurred_at >= v_start AND r.occurred_at < v_end
          GROUP BY r.resource_type
        ) x
      ), '[]'::jsonb)
    )
    FROM public.cost_ledger l
    WHERE l.occurred_at >= v_start AND l.occurred_at < v_end
  );
END;
$$;

REVOKE ALL ON FUNCTION public.staff_company_kpi_events() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_company_kpi_costs(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_company_kpi_events() TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_company_kpi_costs(date) TO authenticated;
