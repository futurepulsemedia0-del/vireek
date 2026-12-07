/*
# Account churn-risk forecast (rules-v1, NOT validated)

## Why
Staff need a stored, explainable churn score per account with a history, computed weekly from three signals:
usage decline, payment failures and support volume. The existing at-risk view (computeSuccessRisk) is computed in
the browser and never stored (docs/customer-success/README.md, gap 2). This adds the stored snapshot only; it does
not change that view.

## What this adds (purely additive; no existing table or function is changed)
- account_churn_risk                 one row per account per week (week_start = Monday, UTC): score, band, reasons, signals, model_version.
- churn_risk_collect_signals(int)    service_role only: raw signals for every owner account.
- churn_risk_upsert(date, jsonb)     service_role only: idempotent weekly write (max 500 rows per call), prunes snapshots older than 26 weeks.
- staff_list_churn_risk(int, text)   staff only: latest snapshot per account, highest score first.
- dispatch_churn_risk_weekly()       called by pg_cron every Monday 04:00 UTC; posts to the churn-risk-weekly edge function.

Scoring lives in TypeScript (supabase/functions/_shared/churn-risk/scoring.ts) so it is unit-tested; SQL only collects and stores.

## Signals (all counted per owner account)
- calls: calls.user_id, calls.call_datetime (30 days vs the 30 days before).
- payment failures: profiles.subscription_status / dunning_stage / payment_failed_at, plus billing_events rows of type
  'invoice.payment_failed' whose Stripe customer matches profiles.stripe_customer_id (billing_events.user_id is NOT
  filled by the webhook, so it is not used) in the last 90 days.
- support volume: support_conversations (kind = 'ticket') by account_owner_id in the last 30 days.

## Safety
- RLS on, NO policies, every table privilege revoked from anon/authenticated: reachable only through the functions.
- Collect/upsert are granted to service_role only. Staff read goes through is_vireek_staff().
- Scores are internal. Nothing here is shown to tenants or sent to anyone.

## Requires
is_vireek_staff(uuid), profiles, calls, billing_events, support_conversations (kind, account_owner_id) and, for scheduling,
pg_cron + pg_net with app.settings.edge_function_base_url and app.settings.churn_risk_cron_secret.

## Rollback (manual, destructive; run only on purpose)
SELECT cron.unschedule('vireek-churn-risk-weekly');   -- only if pg_cron is installed
DROP FUNCTION public.dispatch_churn_risk_weekly();
DROP FUNCTION public.staff_list_churn_risk(integer, text);
DROP FUNCTION public.churn_risk_upsert(date, jsonb);
DROP FUNCTION public.churn_risk_collect_signals(integer);
DROP TABLE public.account_churn_risk;
*/

-- rollback: see the commented block above (unschedule the cron job, drop the 4 functions, then the table).

DO $$
BEGIN
  IF to_regprocedure('public.is_vireek_staff(uuid)') IS NULL
     OR to_regclass('public.profiles') IS NULL
     OR to_regclass('public.calls') IS NULL
     OR to_regclass('public.billing_events') IS NULL
     OR to_regclass('public.support_conversations') IS NULL THEN
    RAISE EXCEPTION 'account_churn_risk: prerequisites missing (is_vireek_staff, profiles, calls, billing_events, support_conversations)';
  END IF;
END $$;

-- 1. Table ---------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.account_churn_risk (
  account_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  score smallint CHECK (score IS NULL OR score BETWEEN 0 AND 100),
  band text NOT NULL CHECK (band IN ('high', 'medium', 'low', 'insufficient_data')),
  reasons jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(reasons) = 'array' AND pg_column_size(reasons) <= 4096),
  signals jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(signals) = 'object' AND pg_column_size(signals) <= 2048),
  model_version text NOT NULL CHECK (char_length(model_version) BETWEEN 1 AND 40),
  computed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, week_start),
  CHECK ((band = 'insufficient_data') = (score IS NULL))
);

CREATE INDEX IF NOT EXISTS idx_account_churn_risk_week_score
  ON public.account_churn_risk (week_start DESC, score DESC NULLS LAST);

ALTER TABLE public.account_churn_risk ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_churn_risk FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.account_churn_risk IS 'Weekly churn-risk snapshot per account (rules-v1, not validated). Staff only, via staff_list_churn_risk(). Never shown to tenants.';

-- 2. Collect signals (service role) ----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.churn_risk_collect_signals(p_limit integer DEFAULT 5000)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'account_id', s.account_id,
             'account_age_days', s.account_age_days,
             'subscription_status', s.subscription_status,
             'dunning_stage', s.dunning_stage,
             'payment_failures_90d', s.payment_failures_90d,
             'calls_30d', s.calls_30d,
             'calls_prev_30d', s.calls_prev_30d,
             'tickets_30d', s.tickets_30d
           ) ORDER BY s.account_id)
    FROM (
      WITH c AS (
        SELECT cl.user_id,
               count(*) FILTER (WHERE cl.call_datetime >= now() - interval '30 days') AS c30,
               count(*) FILTER (WHERE cl.call_datetime < now() - interval '30 days') AS cprev
        FROM public.calls cl
        WHERE cl.call_datetime >= now() - interval '60 days'
        GROUP BY cl.user_id
      ),
      t AS (
        SELECT sc.account_owner_id AS owner_id, count(*) AS t30
        FROM public.support_conversations sc
        WHERE sc.kind = 'ticket' AND sc.account_owner_id IS NOT NULL AND sc.created_at >= now() - interval '30 days'
        GROUP BY sc.account_owner_id
      ),
      f AS (
        SELECT be.payload #>> '{data,object,customer}' AS stripe_customer, count(*) AS n
        FROM public.billing_events be
        WHERE be.event_type = 'invoice.payment_failed' AND be.created_at >= now() - interval '90 days'
        GROUP BY be.payload #>> '{data,object,customer}'
      )
      SELECT p.id AS account_id,
             greatest(0, floor(extract(epoch FROM (now() - p.created_at)) / 86400))::integer AS account_age_days,
             p.subscription_status::text AS subscription_status,
             coalesce(p.dunning_stage, 0)::integer AS dunning_stage,
             greatest(
               coalesce(f.n, 0),
               CASE WHEN p.payment_failed_at IS NOT NULL AND p.payment_failed_at >= now() - interval '90 days' THEN 1 ELSE 0 END
             )::integer AS payment_failures_90d,
             coalesce(c.c30, 0)::integer AS calls_30d,
             coalesce(c.cprev, 0)::integer AS calls_prev_30d,
             coalesce(t.t30, 0)::integer AS tickets_30d
      FROM public.profiles p
      LEFT JOIN c ON c.user_id = p.id
      LEFT JOIN t ON t.owner_id = p.id
      LEFT JOIN f ON f.stripe_customer IS NOT NULL AND f.stripe_customer = p.stripe_customer_id
      WHERE p.role = 'owner' AND p.status IS DISTINCT FROM 'canceled'
      ORDER BY p.id
      LIMIT least(greatest(coalesce(p_limit, 5000), 1), 20000)
    ) s
  ), '[]'::jsonb);
END;
$$;

-- 3. Weekly write (service role) -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.churn_risk_upsert(p_week date, p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item jsonb;
  v_account uuid;
  v_score integer;
  v_band text;
  v_reasons jsonb;
  v_signals jsonb;
  v_model text;
  v_written integer := 0;
  v_skipped integer := 0;
BEGIN
  IF p_week IS NULL OR extract(isodow FROM p_week) <> 1
     OR p_week > (now() AT TIME ZONE 'UTC')::date
     OR p_week < (now() AT TIME ZONE 'UTC')::date - 14 THEN
    RAISE EXCEPTION 'invalid_week' USING ERRCODE = '22023';
  END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 500 THEN
    RAISE EXCEPTION 'invalid_rows' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT e.value FROM jsonb_array_elements(p_rows) AS e LOOP
    BEGIN
      IF jsonb_typeof(v_item) <> 'object' THEN
        RAISE EXCEPTION 'skip';
      END IF;
      v_account := (v_item ->> 'account_id')::uuid;
      v_band := v_item ->> 'band';
      IF v_band IS NULL OR v_band NOT IN ('high', 'medium', 'low', 'insufficient_data') THEN
        RAISE EXCEPTION 'skip';
      END IF;
      v_score := CASE WHEN v_item ->> 'score' IS NULL THEN NULL
                      ELSE least(greatest((v_item ->> 'score')::integer, 0), 100) END;
      v_reasons := CASE WHEN jsonb_typeof(v_item -> 'reasons') = 'array' THEN v_item -> 'reasons' ELSE '[]'::jsonb END;
      v_signals := CASE WHEN jsonb_typeof(v_item -> 'signals') = 'object' THEN v_item -> 'signals' ELSE '{}'::jsonb END;
      v_model := left(btrim(coalesce(v_item ->> 'model_version', '')), 40);
      IF v_model = '' THEN
        RAISE EXCEPTION 'skip';
      END IF;

      IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_account AND p.role = 'owner') THEN
        RAISE EXCEPTION 'skip';
      END IF;

      INSERT INTO public.account_churn_risk (account_id, week_start, score, band, reasons, signals, model_version, computed_at)
      VALUES (v_account, p_week, v_score, v_band, v_reasons, v_signals, v_model, now())
      ON CONFLICT (account_id, week_start) DO UPDATE
        SET score = EXCLUDED.score,
            band = EXCLUDED.band,
            reasons = EXCLUDED.reasons,
            signals = EXCLUDED.signals,
            model_version = EXCLUDED.model_version,
            computed_at = EXCLUDED.computed_at;
      v_written := v_written + 1;
    EXCEPTION WHEN OTHERS THEN
      v_skipped := v_skipped + 1;
    END;
  END LOOP;

  DELETE FROM public.account_churn_risk WHERE week_start < p_week - 182;

  RETURN jsonb_build_object('ok', true, 'written', v_written, 'skipped', v_skipped);
END;
$$;

-- 4. Staff list ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_list_churn_risk(p_limit integer DEFAULT 200, p_band text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 200), 1), 500);
  v_week date;
  v_at timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_band IS NOT NULL AND p_band NOT IN ('high', 'medium', 'low', 'insufficient_data') THEN
    RAISE EXCEPTION 'invalid_band' USING ERRCODE = '22023';
  END IF;

  SELECT max(r.week_start), max(r.computed_at) INTO v_week, v_at FROM public.account_churn_risk r;
  IF v_week IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'week_start', NULL, 'computed_at', NULL, 'rows', '[]'::jsonb);
  END IF;

  RETURN jsonb_build_object('ok', true, 'week_start', v_week, 'computed_at', v_at, 'rows', coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'account_id', x.account_id,
             'company_name', x.company_name,
             'email', x.email,
             'plan', x.plan,
             'score', x.score,
             'band', x.band,
             'reasons', x.reasons,
             'model_version', x.model_version,
             'week_start', x.week_start
           ) ORDER BY x.score DESC NULLS LAST, x.account_id)
    FROM (
      SELECT r.account_id, p.company_name::text AS company_name, p.email::text AS email, p.plan::text AS plan,
             r.score, r.band, r.reasons, r.model_version, r.week_start
      FROM public.account_churn_risk r
      JOIN public.profiles p ON p.id = r.account_id
      WHERE r.week_start = v_week
        AND p.status IS DISTINCT FROM 'canceled'
        AND (p_band IS NULL OR r.band = p_band)
      ORDER BY r.score DESC NULLS LAST, r.account_id
      LIMIT v_limit
    ) x
  ), '[]'::jsonb));
END;
$$;

-- 5. Weekly schedule (optional extensions; same pattern as dispatch_warranty_detection) ---------
CREATE OR REPLACE FUNCTION public.dispatch_churn_risk_weekly()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_base_url text := current_setting('app.settings.edge_function_base_url', true);
  v_secret text := current_setting('app.settings.churn_risk_cron_secret', true);
BEGIN
  IF v_base_url IS NULL OR v_base_url = '' OR v_secret IS NULL OR v_secret = '' THEN
    RAISE WARNING 'churn risk not dispatched: app.settings.edge_function_base_url / churn_risk_cron_secret not set';
    RETURN;
  END IF;
  PERFORM net.http_post(
    url := v_base_url || '/churn-risk-weekly',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-churn-secret', v_secret),
    body := '{}'::jsonb
  );
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    PERFORM cron.schedule('vireek-churn-risk-weekly', '0 4 * * 1', 'select public.dispatch_churn_risk_weekly()');
  ELSE
    RAISE NOTICE 'pg_cron/pg_net not enabled: call the churn-risk-weekly edge function every Monday from an external scheduler.';
  END IF;
END $$;

-- 6. Grants ----------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.churn_risk_collect_signals(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.churn_risk_upsert(date, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispatch_churn_risk_weekly() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_list_churn_risk(integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.churn_risk_collect_signals(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.churn_risk_upsert(date, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.staff_list_churn_risk(integer, text) TO authenticated;
