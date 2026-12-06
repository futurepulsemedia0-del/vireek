/*
  # Per-account success plan

  ## Why
  docs/customer-success/README.md lists "success metrics have no stored baseline". This adds the
  smallest thing that closes it: a staff-written goal per account, with a baseline, a target and a
  review date, measured against the existing value ledger (`value_events`).

  ## What this adds
  - `success_plans`   one row per GOAL (a plan = the rows of one account). Written by staff only.
  - Staff RPCs        staff_success_plan_list / _measure / _create / _update / _close
  - Internal helpers  _success_plan_assert_account, _success_plan_metric_value

  ## Rules
  - NOTHING is generated. Goal text, baseline and target are always typed by staff. The only
    computed number is the "current value", read live from `value_events`.
  - Metric catalogue is closed (six keys = value type x confidence). Measured and estimated are never
    mixed, same as the Results page. Current value = effective events of the trailing 30 days, with the
    same integrity rules as value_effective_events() (measured supersedes its estimate; the owner's
    newest "not due to Vireek" decision removes an event). It is filtered by user_id here so the
    (user_id, occurred_at) index is used.
  - Baseline, metric and currency are immutable after creation. Closed goals (achieved / missed /
    dropped) are immutable. Rows are never deleted except by the account-erasure cascade.
  - One ACTIVE goal per (account, metric, currency).

  ## Security
  - RLS on, NO policies, all table privileges revoked: nobody (staff included) reads the table
    directly. Access is only through the SECURITY DEFINER RPCs, each of which checks
    is_vireek_staff() through _growth_assert_staff() (which also writes staff_audit_log).
  - Tenants have no access. The table holds internal staff notes.

  ## Requires
  is_vireek_staff(uuid), _growth_assert_staff(text,text) (20281104000000), profiles, value_events,
  value_event_reviews (20271121000000), staff_audit_log.

  ## Rollback (manual, destructive; run only on purpose, in this order)
    DROP FUNCTION IF EXISTS public.staff_success_plan_close(uuid, text, text),
      public.staff_success_plan_update(uuid, text, bigint, date),
      public.staff_success_plan_create(uuid, text, text, text, bigint, bigint, date, text),
      public.staff_success_plan_measure(uuid, text, text), public.staff_success_plan_list(uuid),
      public._success_plan_metric_value(uuid, text, text), public._success_plan_assert_account(uuid);
    DROP TABLE IF EXISTS public.success_plans;  -- then DROP FUNCTION public.success_plans_guard();
*/

-- rollback: see the commented block above.

DO $$
BEGIN
  IF to_regprocedure('public.is_vireek_staff(uuid)') IS NULL
     OR to_regprocedure('public._growth_assert_staff(text,text)') IS NULL
     OR to_regclass('public.profiles') IS NULL
     OR to_regclass('public.value_events') IS NULL
     OR to_regclass('public.value_event_reviews') IS NULL THEN
    RAISE EXCEPTION 'success_plans: prerequisite objects are missing (see the Requires list in this file)';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.success_plans (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id     uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  goal           text NOT NULL CHECK (char_length(btrim(goal)) BETWEEN 3 AND 300),
  metric_key     text NOT NULL CHECK (metric_key IN (
                   'recovered_revenue_measured', 'recovered_revenue_estimated',
                   'saved_minutes_measured', 'saved_minutes_estimated',
                   'avoided_cost_measured', 'avoided_cost_estimated')),
  currency       text CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  baseline_value bigint NOT NULL CHECK (baseline_value >= 0 AND baseline_value <= 100000000000),
  baseline_note  text CHECK (baseline_note IS NULL OR char_length(baseline_note) <= 300),
  target_value   bigint NOT NULL CHECK (target_value > 0 AND target_value <= 100000000000),
  review_date    date NOT NULL,
  status         text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'achieved', 'missed', 'dropped')),
  review_note    text CHECK (review_note IS NULL OR char_length(review_note) <= 500),
  created_by     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  closed_at      timestamptz,
  CONSTRAINT success_plans_target_above_baseline CHECK (target_value > baseline_value),
  CONSTRAINT success_plans_currency_matches_metric CHECK (
    (metric_key LIKE 'saved\_minutes\_%' AND currency IS NULL)
    OR (metric_key NOT LIKE 'saved\_minutes\_%' AND currency IS NOT NULL)),
  CONSTRAINT success_plans_closed_matches_status CHECK ((status = 'active') = (closed_at IS NULL))
);

CREATE INDEX IF NOT EXISTS idx_success_plans_account ON public.success_plans (account_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_success_plans_one_active_metric
  ON public.success_plans (account_id, metric_key, COALESCE(currency, '')) WHERE status = 'active';

CREATE OR REPLACE FUNCTION public.success_plans_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'success_plans cannot be truncated' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    -- Account erasure cascades through the foreign key at trigger depth > 1; nothing else may delete.
    IF pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'success_plans rows cannot be deleted (close the goal instead)' USING ERRCODE = '42501';
  END IF;
  IF OLD.status <> 'active' THEN
    RAISE EXCEPTION 'a closed goal cannot be changed' USING ERRCODE = '42501';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.account_id IS DISTINCT FROM OLD.account_id
     OR NEW.metric_key IS DISTINCT FROM OLD.metric_key OR NEW.currency IS DISTINCT FROM OLD.currency
     OR NEW.baseline_value IS DISTINCT FROM OLD.baseline_value
     OR NEW.baseline_note IS DISTINCT FROM OLD.baseline_note
     OR NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'account, metric, currency and baseline cannot be changed after creation' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  NEW.closed_at := CASE WHEN NEW.status = 'active' THEN NULL ELSE now() END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_success_plans_guard ON public.success_plans;
CREATE TRIGGER trg_success_plans_guard BEFORE UPDATE OR DELETE ON public.success_plans
  FOR EACH ROW EXECUTE FUNCTION public.success_plans_guard();
DROP TRIGGER IF EXISTS trg_success_plans_no_truncate ON public.success_plans;
CREATE TRIGGER trg_success_plans_no_truncate BEFORE TRUNCATE ON public.success_plans
  FOR EACH STATEMENT EXECUTE FUNCTION public.success_plans_guard();

ALTER TABLE public.success_plans ENABLE ROW LEVEL SECURITY;
-- Deliberately no policies: the table is reachable only through the staff RPCs below.
REVOKE ALL ON public.success_plans FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Internal helpers (no client access)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._success_plan_assert_account(p_account uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_account IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = p_account AND p.role = 'owner' AND NOT p.is_staff
  ) THEN
    RAISE EXCEPTION 'invalid_account' USING ERRCODE = '22023';
  END IF;
END $$;

/* Current value of a catalogue metric: trailing 30 days, effective events only. Same integrity rules as
   value_effective_events(), scoped by user_id first. A parity test guards against drift. */
CREATE OR REPLACE FUNCTION public._success_plan_metric_value(p_account uuid, p_metric_key text, p_currency text)
RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_type text;
  v_conf text;
BEGIN
  v_type := CASE
    WHEN p_metric_key LIKE 'recovered\_revenue\_%' THEN 'recovered_revenue'
    WHEN p_metric_key LIKE 'saved\_minutes\_%' THEN 'saved_hours'
    WHEN p_metric_key LIKE 'avoided\_cost\_%' THEN 'avoided_cost'
  END;
  v_conf := CASE WHEN p_metric_key ~ '_measured$' THEN 'measured' WHEN p_metric_key ~ '_estimated$' THEN 'estimated' END;
  IF v_type IS NULL OR v_conf IS NULL THEN
    RAISE EXCEPTION 'unknown_metric' USING ERRCODE = '22023';
  END IF;
  IF (v_type = 'saved_hours') <> (p_currency IS NULL) THEN
    RAISE EXCEPTION 'currency_mismatch' USING ERRCODE = '22023';
  END IF;
  RETURN COALESCE((
    SELECT sum(e.amount)
    FROM public.value_events e
    WHERE e.user_id = p_account
      AND e.occurred_at >= now() - interval '30 days' AND e.occurred_at < now()
      AND e.type = v_type AND e.confidence = v_conf
      AND (v_type = 'saved_hours' OR e.currency = p_currency)
      AND NOT (
        e.confidence = 'estimated'
        AND EXISTS (
          SELECT 1 FROM public.value_events m
          WHERE m.user_id = e.user_id AND m.type = e.type AND m.confidence = 'measured' AND m.supersedes_ref = e.evidence_ref
        )
      )
      AND COALESCE((
        SELECT r.decision FROM public.value_event_reviews r
        WHERE r.value_event_id = e.id ORDER BY r.decided_at DESC, r.id DESC LIMIT 1
      ), 'restored') <> 'not_due_to_vireek'
  ), 0)::bigint;
END $$;

REVOKE ALL ON FUNCTION public._success_plan_assert_account(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._success_plan_metric_value(uuid, text, text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Staff RPCs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_success_plan_list(p_account uuid)
RETURNS TABLE (
  id uuid, goal text, metric_key text, currency text, baseline_value bigint, baseline_note text,
  target_value bigint, review_date date, status text, review_note text, current_value bigint,
  created_at timestamptz, updated_at timestamptz, closed_at timestamptz
) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ -- VOLATILE on purpose: the audit write
BEGIN
  PERFORM public._growth_assert_staff('success_plan', 'read');
  PERFORM public._success_plan_assert_account(p_account);
  RETURN QUERY
  SELECT s.id, s.goal, s.metric_key, s.currency, s.baseline_value, s.baseline_note, s.target_value,
         s.review_date, s.status, s.review_note,
         CASE WHEN s.status = 'active' THEN public._success_plan_metric_value(s.account_id, s.metric_key, s.currency) END,
         s.created_at, s.updated_at, s.closed_at
  FROM public.success_plans s
  WHERE s.account_id = p_account
  ORDER BY (s.status = 'active') DESC, s.review_date ASC, s.created_at DESC
  LIMIT 100;
END $$;

CREATE OR REPLACE FUNCTION public.staff_success_plan_measure(p_account uuid, p_metric_key text, p_currency text DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ -- VOLATILE on purpose: the audit write
BEGIN
  PERFORM public._growth_assert_staff('success_plan', 'read');
  PERFORM public._success_plan_assert_account(p_account);
  RETURN public._success_plan_metric_value(p_account, p_metric_key, NULLIF(upper(btrim(p_currency)), ''));
END $$;

CREATE OR REPLACE FUNCTION public.staff_success_plan_create(
  p_account uuid, p_goal text, p_metric_key text, p_currency text,
  p_baseline bigint, p_target bigint, p_review_date date, p_baseline_note text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid;
  v_ccy text := NULLIF(upper(btrim(p_currency)), '');
BEGIN
  PERFORM public._growth_assert_staff('success_plan', 'write');
  PERFORM public._success_plan_assert_account(p_account);
  IF p_review_date IS NULL OR p_review_date < current_date OR p_review_date > current_date + 730 THEN
    RAISE EXCEPTION 'invalid_review_date' USING ERRCODE = '22023';
  END IF;
  PERFORM public._success_plan_metric_value(p_account, p_metric_key, v_ccy); -- validates key and currency pairing
  INSERT INTO public.success_plans (account_id, goal, metric_key, currency, baseline_value, baseline_note, target_value, review_date, created_by, updated_by)
  VALUES (p_account, btrim(p_goal), p_metric_key, v_ccy, p_baseline, NULLIF(btrim(p_baseline_note), ''), p_target, p_review_date, auth.uid(), auth.uid())
  RETURNING success_plans.id INTO v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.staff_success_plan_update(p_id uuid, p_goal text, p_target bigint, p_review_date date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row public.success_plans%ROWTYPE;
BEGIN
  PERFORM public._growth_assert_staff('success_plan', 'write');
  SELECT * INTO v_row FROM public.success_plans WHERE success_plans.id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_row.status <> 'active' THEN RAISE EXCEPTION 'goal_closed' USING ERRCODE = '42501'; END IF;
  IF p_review_date IS NULL OR p_review_date > current_date + 730
     OR (p_review_date < current_date AND p_review_date IS DISTINCT FROM v_row.review_date) THEN
    RAISE EXCEPTION 'invalid_review_date' USING ERRCODE = '22023';
  END IF;
  UPDATE public.success_plans
     SET goal = btrim(p_goal), target_value = p_target, review_date = p_review_date, updated_by = auth.uid()
   WHERE success_plans.id = p_id;
END $$;

CREATE OR REPLACE FUNCTION public.staff_success_plan_close(p_id uuid, p_status text, p_note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_status text;
BEGIN
  PERFORM public._growth_assert_staff('success_plan', 'write');
  IF p_status NOT IN ('achieved', 'missed', 'dropped') THEN
    RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023';
  END IF;
  SELECT status INTO v_status FROM public.success_plans WHERE success_plans.id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_status <> 'active' THEN RAISE EXCEPTION 'goal_closed' USING ERRCODE = '42501'; END IF;
  UPDATE public.success_plans
     SET status = p_status, review_note = NULLIF(btrim(p_note), ''), updated_by = auth.uid()
   WHERE success_plans.id = p_id;
END $$;

REVOKE ALL ON FUNCTION public.staff_success_plan_list(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_success_plan_measure(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_success_plan_create(uuid, text, text, text, bigint, bigint, date, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_success_plan_update(uuid, text, bigint, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_success_plan_close(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_success_plan_list(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_success_plan_measure(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_success_plan_create(uuid, text, text, text, bigint, bigint, date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_success_plan_update(uuid, text, bigint, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_success_plan_close(uuid, text, text) TO authenticated;
