/*
  # Training-data pledge: per-account allow_model_improvement (item 126)

  ## Why
  Vireek promises that an account's calls, transcripts and outcomes are NOT used to improve anything that serves other
  accounts or Vireek's own models, priors, prompts or benchmarks unless the account owner switches that on. The switch is
  OFF by default and every cross-account learning pipeline must check it. See docs/compliance/model-improvement-pledge.md.

  ## What this adds
  1. model_improvement_settings (one row per account owner; no row = OFF) + append-only model_improvement_events.
  2. get_model_improvement_setting() (any member of the account may read) and set_allow_model_improvement(boolean) (owner only).
  3. model_improvement_allowed(uuid)  fail-closed predicate (service role / SECURITY DEFINER code only).
  4. cross_tenant_flows.requires_model_improvement (default true) and xtl_contributors() re-created with the gate, which
     covers all ten flows registered by 20290305000000_cross_tenant_consent_enforcement.sql in one place.
  5. Four pipelines that bypass that gate, re-created with ONLY the predicate added:
       get_voice_pooled_prior, build_outcome_aggregates, outcome_dataset_v1 (view), sde_refresh_exchange (patched in place).

  ## Behaviour change (intentional, read before deploying)
  The switch is a NECESSARY condition on top of each existing consent (SDE domain consent, share_cross_tenant,
  pooled_priors_opt_in). With the default OFF, every account drops out of cross-account cohorts, priors and datasets at the next
  build (voice priors and the outcome dataset: immediately). Until >= 5 (voice: 10) accounts turn it on, k-anonymity suppresses
  the output. A flow that product/counsel decide is a plain statistic and not "learning" can be exempted without a deploy:
      UPDATE public.cross_tenant_flows SET requires_model_improvement = false WHERE flow_key = '...';   -- TODO(counsel)

  ## Not changed
  Features that use an account's own data to serve that same account (own-account pipelines) and the separate explicit
  programs (Failure Atlas, Evidence Marketplace, State of Calls) -- see the register for the reasoning and open decisions.

  ## Safety
  Idempotent. No DROP of data, no policy loosened. sde_refresh_exchange is patched through pg_get_functiondef: the migration
  aborts (changing nothing) if the expected statement is not found exactly once; a second run is a no-op.

  ## Rollback
  Re-apply the original definitions named above (20290102000000, 20290305000000, 20270215000000); the objects from sections 1-3
  can stay unused. Do not drop model_improvement_allowed() before restoring them.
*/

-- 1) storage -----------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.model_improvement_settings (
  user_id uuid PRIMARY KEY,
  allow_model_improvement boolean NOT NULL DEFAULT false,
  pledge_version text,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.model_improvement_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  actor uuid,
  previous_value boolean,
  new_value boolean NOT NULL,
  pledge_version text,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_model_improvement_events_user ON public.model_improvement_events (user_id, at DESC);

CREATE OR REPLACE FUNCTION public.model_improvement_events_append_only()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'model_improvement_events is append-only';
END;
$$;
DROP TRIGGER IF EXISTS trg_model_improvement_events_append_only ON public.model_improvement_events;
CREATE TRIGGER trg_model_improvement_events_append_only
  BEFORE UPDATE OR DELETE ON public.model_improvement_events
  FOR EACH ROW EXECUTE FUNCTION public.model_improvement_events_append_only();

ALTER TABLE public.model_improvement_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_improvement_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.model_improvement_settings, public.model_improvement_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.model_improvement_settings, public.model_improvement_events TO authenticated;
GRANT ALL ON public.model_improvement_settings, public.model_improvement_events TO service_role;
DROP POLICY IF EXISTS "select_own_model_improvement_settings" ON public.model_improvement_settings;
CREATE POLICY "select_own_model_improvement_settings" ON public.model_improvement_settings
  FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());
DROP POLICY IF EXISTS "select_own_model_improvement_events" ON public.model_improvement_events;
CREATE POLICY "select_own_model_improvement_events" ON public.model_improvement_events
  FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());
-- No client write policy: only the RPC below writes.

-- 2) RPCs --------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_model_improvement_setting()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'allow_model_improvement', coalesce((SELECT s.allow_model_improvement FROM public.model_improvement_settings s WHERE s.user_id = public.get_account_owner_id()), false),
    'updated_at', (SELECT s.updated_at FROM public.model_improvement_settings s WHERE s.user_id = public.get_account_owner_id()),
    'is_owner', public.get_account_owner_id() IS NOT DISTINCT FROM auth.uid()
  )
  WHERE auth.uid() IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION public.set_allow_model_improvement(p_allow boolean, p_pledge_version text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev boolean;
  v_row public.model_improvement_settings;
BEGIN
  IF auth.uid() IS NULL OR public.get_account_owner_id() IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Only the account owner can change this setting.' USING ERRCODE = '42501';
  END IF;
  IF p_allow IS NULL THEN
    RAISE EXCEPTION 'INVALID_INPUT: p_allow is required';
  END IF;
  SELECT allow_model_improvement INTO v_prev FROM public.model_improvement_settings WHERE user_id = auth.uid() FOR UPDATE;
  INSERT INTO public.model_improvement_settings (user_id, allow_model_improvement, pledge_version, updated_by, updated_at)
  VALUES (auth.uid(), p_allow, left(p_pledge_version, 40), auth.uid(), now())
  ON CONFLICT (user_id) DO UPDATE
    SET allow_model_improvement = EXCLUDED.allow_model_improvement, pledge_version = EXCLUDED.pledge_version,
        updated_by = EXCLUDED.updated_by, updated_at = now()
  RETURNING * INTO v_row;
  IF v_prev IS DISTINCT FROM p_allow THEN
    INSERT INTO public.model_improvement_events (user_id, actor, previous_value, new_value, pledge_version)
    VALUES (auth.uid(), auth.uid(), v_prev, p_allow, left(p_pledge_version, 40));
  END IF;
  RETURN jsonb_build_object('allow_model_improvement', v_row.allow_model_improvement, 'updated_at', v_row.updated_at, 'is_owner', true);
END;
$$;

REVOKE ALL ON FUNCTION public.get_model_improvement_setting() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_allow_model_improvement(boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_model_improvement_setting() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_allow_model_improvement(boolean, text) TO authenticated, service_role;

-- 3) the gate ----------------------------------------------------------------------------------------------------
-- Fail closed: unknown account, missing row, NULL or false => false.
CREATE OR REPLACE FUNCTION public.model_improvement_allowed(p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_user IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.model_improvement_settings s WHERE s.user_id = p_user AND s.allow_model_improvement IS TRUE
  );
$$;
REVOKE ALL ON FUNCTION public.model_improvement_allowed(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.model_improvement_allowed(uuid) TO service_role;

-- 4) central cross-tenant gate ---------------------------------------------------------------------------------
ALTER TABLE public.cross_tenant_flows ADD COLUMN IF NOT EXISTS requires_model_improvement boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.xtl_contributors(p_flow text)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.user_id
  FROM public.cross_tenant_flows f
  JOIN public.sde_consents c ON c.domain = f.sde_domain AND c.status = 'granted'
  WHERE f.flow_key = p_flow AND f.sde_domain IS NOT NULL
    AND (NOT f.requires_model_improvement OR public.model_improvement_allowed(c.user_id));
$$;

-- 5a) voice pooled priors (read side: a contribution counts only while its contributor still allows model improvement) -----
CREATE OR REPLACE FUNCTION public.get_voice_pooled_prior(p_scenario text, p_metric text)
RETURNS TABLE (successes bigint, trials bigint, accounts bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH me AS (SELECT public.get_account_owner_id() AS uid),
  opted AS (SELECT 1 FROM public.voice_autopilot_settings s, me WHERE s.user_id = me.uid AND s.pooled_priors_opt_in),
  agg AS (
    SELECT coalesce(sum(c.successes),0)::bigint AS s, coalesce(sum(c.trials),0)::bigint AS t, count(DISTINCT c.user_id)::bigint AS a
    FROM public.voice_prior_contributions c
    JOIN public.voice_autopilot_settings cs ON cs.user_id = c.user_id AND cs.pooled_priors_opt_in
    CROSS JOIN me
    WHERE c.scenario = p_scenario AND c.metric = p_metric AND c.user_id <> me.uid
      AND public.model_improvement_allowed(c.user_id)
  )
  SELECT agg.s, agg.t, agg.a FROM agg WHERE EXISTS (SELECT 1 FROM opted) AND agg.a >= 10;
$$;

-- 5b) outcome learning aggregates + dataset ----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.build_outcome_aggregates(
  p_min_tenants integer DEFAULT 5, p_max_share numeric DEFAULT 0.5, p_min_n integer DEFAULT 30)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_t integer := GREATEST(COALESCE(p_min_tenants, 5), 5);      -- floors can only be raised
  v_s numeric := LEAST(COALESCE(p_max_share, 0.5), 0.5);
  v_n integer := GREATEST(COALESCE(p_min_n, 30), 30);
  v_salt text; r record; v_id uuid; v_made integer := 0;
BEGIN
  SELECT salt INTO v_salt FROM outcome_privacy_salt WHERE id = 1;
  FOR r IN
    WITH per_tenant AS (
      SELECT o.action_slug || '|' || o.attribution_rule AS signal_key, o.user_id,
             count(*) AS n, count(*) FILTER (WHERE o.outcome = 'success') AS k
      FROM agent_action_outcomes o
      JOIN outcome_learning_settings s ON s.user_id = o.user_id AND s.capture_enabled AND s.share_cross_tenant
        AND public.model_improvement_allowed(s.user_id)
      WHERE o.attribution_rule IS NOT NULL AND NOT o.excluded_from_learning
        AND o.outcome <> 'unknown' AND NOT o.attribution_conflict
        AND o.action_slug ~ '^[a-z0-9_]{1,64}$' AND o.attribution_rule ~ '^[a-z0-9_]{1,64}$'
      GROUP BY 1, 2
    )
    SELECT signal_key, count(*)::integer AS tenants, sum(n)::integer AS n, sum(k)::integer AS k,
           (max(n)::numeric / sum(n)) AS max_share
    FROM per_tenant GROUP BY signal_key
    HAVING count(*) >= v_t AND sum(n) >= v_n AND max(n)::numeric / sum(n) <= v_s
  LOOP
    v_id := NULL;
    INSERT INTO outcome_cross_tenant_aggregates (signal_key, tenant_count, sample_n, success_n, success_rate, max_tenant_share)
    VALUES (r.signal_key, r.tenants, r.n, r.k, round(r.k::numeric / r.n, 4), round(r.max_share, 4))
    ON CONFLICT (signal_key, computed_on) DO NOTHING
    RETURNING id INTO v_id;
    IF v_id IS NOT NULL THEN
      INSERT INTO outcome_aggregate_contributions (aggregate_id, tenant_ref, sample_n)
      SELECT v_id, encode(sha256(convert_to(v_salt || ':' || o.user_id::text, 'UTF8')), 'hex'), count(*)::integer
      FROM agent_action_outcomes o
      JOIN outcome_learning_settings s ON s.user_id = o.user_id AND s.capture_enabled AND s.share_cross_tenant
        AND public.model_improvement_allowed(s.user_id)
      WHERE o.action_slug || '|' || o.attribution_rule = r.signal_key AND NOT o.excluded_from_learning
        AND o.outcome <> 'unknown' AND NOT o.attribution_conflict
      GROUP BY o.user_id;
      v_made := v_made + 1;
    END IF;
  END LOOP;
  RETURN v_made;
END; $$;

CREATE OR REPLACE VIEW public.outcome_dataset_v1 AS
SELECT
  'outcome_dataset.v1'::text AS schema_version,
  encode(sha256(convert_to((SELECT salt FROM outcome_privacy_salt WHERE id = 1) || ':' || o.user_id::text, 'UTF8')), 'hex') AS tenant_ref,
  o.action_slug, o.attribution_rule, o.attribution_version, o.outcome,
  o.financial_outcome_cents, o.confidence, o.measurement_window_hours, o.dq_flags, o.observed_at,
  NOT o.excluded_from_learning AS learnable,
  o.attribution_conflict,
  o.recorded_by,
  true AS consent_cross_tenant
FROM agent_action_outcomes o
JOIN outcome_learning_settings s ON s.user_id = o.user_id AND s.capture_enabled AND s.share_cross_tenant
  AND public.model_improvement_allowed(s.user_id)
WHERE o.attribution_rule IS NOT NULL;

-- 5c) Service Data Exchange refresh: add the predicate to the single consenting-accounts INSERT --------------------
DO $patch$
DECLARE
  v_oid oid;
  v_def text;
  v_old constant text := E'  FROM sde_consents c\n  WHERE c.status = \'granted\';';
  v_new constant text := E'  FROM sde_consents c\n  WHERE c.status = \'granted\'\n    AND public.model_improvement_allowed(c.user_id);';
BEGIN
  SELECT p.oid INTO v_oid
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'sde_refresh_exchange' AND pg_get_function_identity_arguments(p.oid) = '';
  IF v_oid IS NULL THEN
    RAISE EXCEPTION 'sde_refresh_exchange() not found; apply 20270215000000_service_data_exchange.sql first';
  END IF;
  v_def := pg_get_functiondef(v_oid);
  IF position('model_improvement_allowed' IN v_def) > 0 THEN
    RETURN; -- already patched
  END IF;
  IF (length(v_def) - length(replace(v_def, v_old, ''))) <> length(v_old) THEN
    RAISE EXCEPTION 'sde_refresh_exchange(): expected consent statement not found exactly once; patch aborted, nothing changed';
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END
$patch$;
