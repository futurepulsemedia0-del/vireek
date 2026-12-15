-- =============================================================
-- Customer lookup — normalized phone matching in ONE round trip
--
-- Used by the voice tool `lookup_customer` (supabase/functions/_shared/customer-lookup).
-- Before: exact-string phone matching on free-text columns, 6-7 sequential queries.
-- After : indexes on public.dup_norm_phone(<phone column>) + one tenant-scoped RPC that returns
--         customers, calls, jobs, memberships, equipment, the tenant's offerable plan and the
--         business time zone as a single jsonb document.
--
-- Safety
--   * SECURITY INVOKER: no privilege elevation. EXECUTE is revoked from PUBLIC/anon/authenticated and
--     left to service_role (the webhook), same posture as identity_lookup().
--   * Every table read is filtered by user_id = p_owner; soft-deleted (deleted_at) and merged
--     customers are excluded; p_customer_id is honoured only if it is a live customer of p_owner.
--   * Records are bound to p_customer_id only when the caller passes one (identity band "high");
--     a phone-only match never pulls records of other phone numbers.
--   * Matching key = dup_norm_phone (last 10 digits). Numbers from different countries that share
--     the same last 10 digits would collide; identity resolution already accepts the same trade-off.
--
-- Depends on: dup_norm_phone (20270403000000), customers.merged_into_id / jobs.deleted_at /
--             customers.deleted_at (20270402000000, 20270403000000), calls.customer_id /
--             calls.caller_phone (20271102000000), memberships, membership_plans, equipment,
--             business_profile.timezone (20270410000000).
--
-- Deploy order: migration first, then the edge function. The edge function falls back to the
-- legacy per-table queries if this RPC is missing or fails, so either order is safe.
--
-- Rollback:
--   DROP FUNCTION IF EXISTS public.customer_lookup_records(uuid, text, uuid);
--   DROP INDEX IF EXISTS public.idx_jobs_lookup_phone_norm, public.idx_calls_lookup_phone_norm,
--     public.idx_customers_lookup_phone_norm, public.idx_memberships_lookup_phone_norm;
-- =============================================================

-- NOTE: the partial-index predicates (IS NOT NULL, deleted_at IS NULL) are repeated verbatim in the function's
-- WHERE clauses; without them the planner cannot prove the partial index applies and falls back to a seq scan.
-- Indexes (plain CREATE INDEX: Supabase runs migrations in a transaction, so CONCURRENTLY is not
-- possible; tables are indexed per tenant, so lock time scales with the largest tenant's table).
CREATE INDEX IF NOT EXISTS idx_jobs_lookup_phone_norm
  ON public.jobs (user_id, public.dup_norm_phone(customer_phone), scheduled_datetime DESC NULLS LAST)
  WHERE customer_phone IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_calls_lookup_phone_norm
  ON public.calls (user_id, public.dup_norm_phone(caller_phone), call_datetime DESC NULLS LAST)
  WHERE caller_phone IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_customers_lookup_phone_norm
  ON public.customers (user_id, public.dup_norm_phone(phone))
  WHERE phone IS NOT NULL AND deleted_at IS NULL AND merged_into_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_memberships_lookup_phone_norm
  ON public.memberships (user_id, public.dup_norm_phone(customer_phone), created_at DESC)
  WHERE customer_phone IS NOT NULL;

CREATE OR REPLACE FUNCTION public.customer_lookup_records(
  p_owner       uuid,
  p_phone       text,
  p_customer_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_norm     text := public.dup_norm_phone(p_phone);
  v_ident    uuid;
  v_phone_ids uuid[] := ARRAY[]::uuid[];
  v_resolved uuid;
  v_calls    jsonb := '[]'::jsonb;
  v_jobs     jsonb := '[]'::jsonb;
  v_mem      jsonb := '[]'::jsonb;
  v_eq       jsonb := '[]'::jsonb;
  v_plan     text;
  v_tz       text;
BEGIN
  IF p_owner IS NULL OR (v_norm IS NULL AND p_customer_id IS NULL) THEN
    RETURN jsonb_build_object('customers', '[]'::jsonb, 'calls', v_calls, 'jobs', v_jobs,
                              'memberships', v_mem, 'equipment', v_eq, 'plan_name', NULL, 'timezone', NULL);
  END IF;

  -- p_customer_id is trusted only if it is a live customer of this tenant.
  IF p_customer_id IS NOT NULL THEN
    SELECT c.id INTO v_ident FROM public.customers c
     WHERE c.id = p_customer_id AND c.user_id = p_owner AND c.deleted_at IS NULL AND c.merged_into_id IS NULL;
  END IF;

  IF v_norm IS NOT NULL THEN
    SELECT COALESCE(array_agg(x.id), ARRAY[]::uuid[]) INTO v_phone_ids FROM (
      SELECT c.id FROM public.customers c
       WHERE c.user_id = p_owner AND c.phone IS NOT NULL AND public.dup_norm_phone(c.phone) = v_norm
         AND c.deleted_at IS NULL AND c.merged_into_id IS NULL
       LIMIT 2
    ) x;
  END IF;

  v_resolved := COALESCE(v_ident, CASE WHEN cardinality(v_phone_ids) = 1 THEN v_phone_ids[1] END);

  -- calls: by phone, plus by identity when bound; newest first, nulls last.
  SELECT COALESCE(jsonb_agg(to_jsonb(u) ORDER BY u.call_datetime DESC NULLS LAST), '[]'::jsonb) INTO v_calls FROM (
    SELECT * FROM (
      (SELECT c.id, c.caller_name, c.summary, c.call_datetime, c.status FROM public.calls c
        WHERE v_norm IS NOT NULL AND c.user_id = p_owner AND c.caller_phone IS NOT NULL
          AND public.dup_norm_phone(c.caller_phone) = v_norm
        ORDER BY c.call_datetime DESC NULLS LAST LIMIT 3)
      UNION
      (SELECT c.id, c.caller_name, c.summary, c.call_datetime, c.status FROM public.calls c
        WHERE v_ident IS NOT NULL AND c.user_id = p_owner AND c.customer_id = v_ident
        ORDER BY c.call_datetime DESC NULLS LAST LIMIT 3)
    ) m ORDER BY m.call_datetime DESC NULLS LAST LIMIT 3
  ) u;

  SELECT COALESCE(jsonb_agg(to_jsonb(u) ORDER BY u.scheduled_datetime DESC NULLS LAST), '[]'::jsonb) INTO v_jobs FROM (
    SELECT * FROM (
      (SELECT j.id, j.customer_name, j.service_type, j.job_status, j.scheduled_datetime, j.warranty_expires_at,
              j.warranty_notes, j.customer_type, j.sla_response_hours, j.contract_reference
         FROM public.jobs j
        WHERE v_norm IS NOT NULL AND j.user_id = p_owner AND j.deleted_at IS NULL AND j.customer_phone IS NOT NULL
          AND public.dup_norm_phone(j.customer_phone) = v_norm
        ORDER BY j.scheduled_datetime DESC NULLS LAST LIMIT 10)
      UNION
      (SELECT j.id, j.customer_name, j.service_type, j.job_status, j.scheduled_datetime, j.warranty_expires_at,
              j.warranty_notes, j.customer_type, j.sla_response_hours, j.contract_reference
         FROM public.jobs j
        WHERE v_ident IS NOT NULL AND j.user_id = p_owner AND j.deleted_at IS NULL AND j.customer_id = v_ident
        ORDER BY j.scheduled_datetime DESC NULLS LAST LIMIT 10)
    ) m ORDER BY m.scheduled_datetime DESC NULLS LAST LIMIT 20
  ) u;

  IF v_norm IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('status', m.status, 'plan_name', p.name) ORDER BY m.created_at DESC), '[]'::jsonb)
      INTO v_mem FROM (
        SELECT ms.status, ms.plan_id, ms.created_at FROM public.memberships ms
         WHERE ms.user_id = p_owner AND ms.customer_phone IS NOT NULL AND public.dup_norm_phone(ms.customer_phone) = v_norm
         ORDER BY ms.created_at DESC LIMIT 5
      ) m LEFT JOIN public.membership_plans p ON p.id = m.plan_id AND p.user_id = p_owner;
  END IF;

  IF v_resolved IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY e.created_at DESC), '[]'::jsonb) INTO v_eq FROM (
      SELECT q.equipment_type, q.make, q.model, q.install_date, q.warranty_expires_at, q.warranty_notes, q.created_at
        FROM public.equipment q
       WHERE q.user_id = p_owner AND q.customer_id = v_resolved AND q.status = 'active'
       ORDER BY q.created_at DESC LIMIT 5
    ) e;
  END IF;

  SELECT mp.name INTO v_plan FROM public.membership_plans mp
   WHERE mp.user_id = p_owner AND mp.active ORDER BY mp.created_at LIMIT 1;

  SELECT NULLIF(bp.timezone, '') INTO v_tz FROM public.business_profile bp WHERE bp.user_id = p_owner LIMIT 1;

  RETURN jsonb_build_object(
    'customers', to_jsonb(v_phone_ids), 'calls', v_calls, 'jobs', v_jobs, 'memberships', v_mem,
    'equipment', v_eq, 'plan_name', v_plan, 'timezone', v_tz);
END;
$$;

REVOKE ALL ON FUNCTION public.customer_lookup_records(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.customer_lookup_records(uuid, text, uuid) TO service_role;
  END IF;
END $$;

COMMENT ON FUNCTION public.customer_lookup_records(uuid, text, uuid) IS
  'Voice lookup_customer: tenant-scoped, normalized-phone records document (customers, calls, jobs, memberships, equipment, plan, timezone). service_role only.';
