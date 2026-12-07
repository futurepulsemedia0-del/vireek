/*
  # Pricing governance (task 32) - structured old/new log, entitlement change log, staff history

  EXTENDS 20290307000000_pricing_changes.sql. That migration already provides the append-only
  pricing_changes record, the approver allow-list and the two-person rule (approver <> requester, enforced by a
  CHECK and by the RPC). Nothing of it is duplicated or loosened here. This migration closes four gaps:

    1. pricing_change_items       STRUCTURED "what changed" per proposal: plan, field, OLD value, NEW value, reason.
                                  pricing_changes only holds free text; this makes old/new queryable and auditable.
                                  Append-only. Rows can only be added while the parent change is 'proposed'
                                  (the parent row is locked FOR SHARE, so an item can never slip in during approval).
    2. staff_pricing_change_decide  re-created: a kind='change' proposal can no longer be APPROVED without at least
                                  one item. Every other rule of the original function is unchanged and keeps its order.
    3. entitlement_change_log     append-only log of every change to a single account's plan / limits
                                  (profiles.plan, plan_tier_override, custom_limits, extra_*, minutes_included):
                                  who (staff / service / database), old, new, optional reason and PC reference.
                                  Written by a trigger, so a change made by any path is recorded.
    4. Staff read RPCs            detail of one proposal with its items, the per-account change log, and
                                  "am I an approver" for the UI. Every read re-checks staff and is audited.

  STRIPE: nothing in this migration (or in the UI that uses it) creates or edits a Stripe object. An item may carry
  an optional stripe_price_id as a NOTE of which Stripe price a human will change by hand. It is never called.

  WHAT IS NOT LOGGED HERE (and why)
    - The code constants (PLAN_LIMITS in entitlements.ts, prices in src/lib/pricing.ts): guarded by the CI ledger
      docs/pricing/pricing-changes.json + scripts/pricing/pricing-change-check.mjs. A proposal with items is the
      DATABASE record that matches such a pull request.
    - The initial plan given at signup (INSERT): only changes are logged.
    - stripe_subscription_id changes: that is subscription identity, not a plan/limit decision.

  RETENTION [COUNSEL]: both new tables are audit evidence and are append-only. They intentionally have NO column named
  user_id, so erase_user_rows() does not try (and fail) to delete from them on account erasure. account_id is a plain
  uuid without a foreign key, so the history survives account deletion. Whether and how long it may be kept after
  erasure is a retention decision for counsel (see docs/pricing/change-control.md, section 7).

  SECURITY: RLS on, no policies, every privilege revoked from anon and authenticated. The only read/write paths are the
  SECURITY DEFINER functions below, each of which re-checks is_vireek_staff() inside the function.

  Optional context for changes made in the SQL editor / by a service script (read by the trigger):
      SET LOCAL app.change_reason = 'why';            -- max 500 characters
      SET LOCAL app.pricing_change_ref = 'PC-2026-0007';

  Idempotent: safe to run twice. Run AFTER 20290307000000_pricing_changes.sql and 20290303000000_plan_entitlements.sql.

  ROLLBACK (manual; destroys audit history - export first)
    DROP TRIGGER IF EXISTS trg_entitlement_log_profile ON public.profiles;
    DROP FUNCTION IF EXISTS public.staff_pricing_governance_me();
    DROP FUNCTION IF EXISTS public.staff_entitlement_change_log(uuid, integer, timestamptz);
    DROP FUNCTION IF EXISTS public.staff_pricing_change_detail(uuid);
    DROP FUNCTION IF EXISTS public.staff_pricing_change_propose_with_items(text, text, date, text, text[], integer, jsonb);
    DROP FUNCTION IF EXISTS public.staff_pricing_change_add_item(uuid, text, text, text, jsonb, jsonb, text, text, text, text);
    DROP FUNCTION IF EXISTS public._pricing_insert_item(uuid, jsonb);
    DROP FUNCTION IF EXISTS public._entitlement_log_profile_change();
    DROP TABLE IF EXISTS public.entitlement_change_log;
    DROP TABLE IF EXISTS public.pricing_change_items;
    DROP FUNCTION IF EXISTS public._entitlement_log_guard();
    DROP FUNCTION IF EXISTS public._pricing_change_items_guard();
    then re-run 20290307000000_pricing_changes.sql to restore the original staff_pricing_change_decide().
*/

-- rollback: manual, destroys audit history - export first. The exact DROP statements are in the ROLLBACK block of the header comment above.

-- =============================================================
-- 1. Structured items (old -> new) belonging to a proposal
-- =============================================================
CREATE TABLE IF NOT EXISTS public.pricing_change_items (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  change_id       uuid NOT NULL REFERENCES public.pricing_changes (id) ON DELETE RESTRICT,
  subject_kind    text NOT NULL CHECK (subject_kind IN ('plan_price', 'add_on_price', 'plan_limit', 'plan_allowance', 'plan_feature', 'other')),
  plan_id         text CHECK (plan_id IS NULL OR plan_id IN ('free', 'starter', 'professional', 'business', 'enterprise', 'all')),
  field_key       text NOT NULL CHECK (field_key ~ '^[A-Za-z][A-Za-z0-9_.:-]{0,63}$'),
  -- Scalars only. JSON null means "unlimited / none". Money is an integer in minor units (cents).
  old_value       jsonb NOT NULL CHECK (jsonb_typeof(old_value) IN ('number', 'string', 'boolean', 'null') AND octet_length(old_value::text) <= 500),
  new_value       jsonb NOT NULL CHECK (jsonb_typeof(new_value) IN ('number', 'string', 'boolean', 'null') AND octet_length(new_value::text) <= 500),
  unit            text CHECK (unit IS NULL OR unit IN ('minor_units', 'count', 'minutes', 'days', 'boolean', 'text')),
  currency        text CHECK (currency IS NULL OR currency ~ '^[a-z]{3}$'),
  reason          text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 10 AND 1000),
  stripe_price_id text CHECK (stripe_price_id IS NULL OR stripe_price_id ~ '^price_[A-Za-z0-9]{6,64}$'),
  created_by      uuid NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pricing_items_changed CHECK (old_value IS DISTINCT FROM new_value),
  CONSTRAINT pricing_items_price_shape CHECK (
    subject_kind NOT IN ('plan_price', 'add_on_price')
    OR (unit = 'minor_units' AND currency IS NOT NULL
        AND jsonb_typeof(old_value) = 'number' AND jsonb_typeof(new_value) = 'number'
        AND old_value::text ~ '^[0-9]+$' AND new_value::text ~ '^[0-9]+$')
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS pricing_change_items_unique_field
  ON public.pricing_change_items (change_id, subject_kind, coalesce(plan_id, ''), field_key);
CREATE INDEX IF NOT EXISTS pricing_change_items_change_idx ON public.pricing_change_items (change_id);

ALTER TABLE public.pricing_change_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pricing_change_items FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._pricing_change_items_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_status text;
  v_n integer;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION 'pricing_change_items_append_only' USING ERRCODE = '42501';
  END IF;
  -- FOR SHARE conflicts with the FOR UPDATE that staff_pricing_change_decide() takes: an item can be added
  -- before approval or not at all, never in between.
  SELECT c.status INTO v_status FROM public.pricing_changes c WHERE c.id = NEW.change_id FOR SHARE;
  IF v_status IS DISTINCT FROM 'proposed' THEN
    RAISE EXCEPTION 'pricing_change_items_frozen' USING ERRCODE = '42501';
  END IF;
  SELECT count(*) INTO v_n FROM public.pricing_change_items i WHERE i.change_id = NEW.change_id;
  IF v_n >= 50 THEN
    RAISE EXCEPTION 'too_many_items' USING ERRCODE = '54000';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_pricing_change_items_insert ON public.pricing_change_items;
CREATE TRIGGER trg_pricing_change_items_insert
  BEFORE INSERT ON public.pricing_change_items
  FOR EACH ROW EXECUTE FUNCTION public._pricing_change_items_guard();

DROP TRIGGER IF EXISTS trg_pricing_change_items_guard_row ON public.pricing_change_items;
CREATE TRIGGER trg_pricing_change_items_guard_row
  BEFORE UPDATE OR DELETE ON public.pricing_change_items
  FOR EACH ROW EXECUTE FUNCTION public._pricing_change_items_guard();

DROP TRIGGER IF EXISTS trg_pricing_change_items_guard_stmt ON public.pricing_change_items;
-- lint:allow-destructive this trigger BLOCKS truncation, it does not perform it
CREATE TRIGGER trg_pricing_change_items_guard_stmt
  BEFORE TRUNCATE ON public.pricing_change_items
  FOR EACH STATEMENT EXECUTE FUNCTION public._pricing_change_items_guard();

-- =============================================================
-- 2. Per-account entitlement change log (trigger-written)
-- =============================================================
CREATE TABLE IF NOT EXISTS public.entitlement_change_log (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id         uuid NOT NULL,   -- profiles.id of the account owner. No FK on purpose: history outlives the account.
  field_key          text NOT NULL CHECK (field_key IN ('plan', 'plan_tier_override', 'custom_limits', 'extra_users', 'extra_locations',
                                                        'extra_numbers', 'extra_concurrent', 'minutes_included')),
  old_value          jsonb,           -- SQL NULL = the column was NULL
  new_value          jsonb,
  actor_id           uuid,            -- auth.uid() when the change came through a signed-in session
  actor_kind         text NOT NULL CHECK (actor_kind IN ('staff', 'customer', 'service', 'database')),
  reason             text CHECK (reason IS NULL OR char_length(reason) <= 500),
  pricing_change_ref text CHECK (pricing_change_ref IS NULL OR pricing_change_ref ~ '^PC-[0-9]{4}-[0-9]{4}$'),
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT entitlement_log_changed CHECK (old_value IS DISTINCT FROM new_value)
);
CREATE INDEX IF NOT EXISTS entitlement_change_log_account_idx ON public.entitlement_change_log (account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS entitlement_change_log_created_idx ON public.entitlement_change_log (created_at DESC);

ALTER TABLE public.entitlement_change_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.entitlement_change_log FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._entitlement_log_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'entitlement_change_log_append_only' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_entitlement_log_guard_row ON public.entitlement_change_log;
CREATE TRIGGER trg_entitlement_log_guard_row
  BEFORE UPDATE OR DELETE ON public.entitlement_change_log
  FOR EACH ROW EXECUTE FUNCTION public._entitlement_log_guard();

DROP TRIGGER IF EXISTS trg_entitlement_log_guard_stmt ON public.entitlement_change_log;
-- lint:allow-destructive this trigger BLOCKS truncation, it does not perform it
CREATE TRIGGER trg_entitlement_log_guard_stmt
  BEFORE TRUNCATE ON public.entitlement_change_log
  FOR EACH STATEMENT EXECUTE FUNCTION public._entitlement_log_guard();

CREATE OR REPLACE FUNCTION public._entitlement_log_profile_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_kind text;
  v_reason text := nullif(left(btrim(coalesce(current_setting('app.change_reason', true), '')), 500), '');
  v_ref text := nullif(btrim(coalesce(current_setting('app.pricing_change_ref', true), '')), '');
BEGIN
  IF v_uid IS NOT NULL THEN
    v_kind := CASE WHEN public.is_vireek_staff(v_uid) THEN 'staff' ELSE 'customer' END;
  ELSIF coalesce(auth.role(), '') = 'service_role' THEN
    v_kind := 'service';
  ELSE
    v_kind := 'database';
  END IF;
  IF v_ref IS NOT NULL AND v_ref !~ '^PC-[0-9]{4}-[0-9]{4}$' THEN v_ref := NULL; END IF;

  INSERT INTO public.entitlement_change_log (account_id, field_key, old_value, new_value, actor_id, actor_kind, reason, pricing_change_ref)
  SELECT NEW.id, f.k, f.o, f.n, v_uid, v_kind, v_reason, v_ref
    FROM (VALUES
      ('plan',               to_jsonb(OLD.plan),               to_jsonb(NEW.plan)),
      ('plan_tier_override', to_jsonb(OLD.plan_tier_override), to_jsonb(NEW.plan_tier_override)),
      ('custom_limits',      OLD.custom_limits,                NEW.custom_limits),
      ('extra_users',        to_jsonb(OLD.extra_users),        to_jsonb(NEW.extra_users)),
      ('extra_locations',    to_jsonb(OLD.extra_locations),    to_jsonb(NEW.extra_locations)),
      ('extra_numbers',      to_jsonb(OLD.extra_numbers),      to_jsonb(NEW.extra_numbers)),
      ('extra_concurrent',   to_jsonb(OLD.extra_concurrent),   to_jsonb(NEW.extra_concurrent)),
      ('minutes_included',   to_jsonb(OLD.minutes_included),   to_jsonb(NEW.minutes_included))
    ) AS f(k, o, n)
   WHERE f.o IS DISTINCT FROM f.n;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public._entitlement_log_profile_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_entitlement_log_profile ON public.profiles;
CREATE TRIGGER trg_entitlement_log_profile
  AFTER UPDATE OF plan, plan_tier_override, custom_limits, extra_users, extra_locations, extra_numbers, extra_concurrent, minutes_included
  ON public.profiles
  FOR EACH ROW
  WHEN (OLD.plan IS DISTINCT FROM NEW.plan
     OR OLD.plan_tier_override IS DISTINCT FROM NEW.plan_tier_override
     OR OLD.custom_limits IS DISTINCT FROM NEW.custom_limits
     OR OLD.extra_users IS DISTINCT FROM NEW.extra_users
     OR OLD.extra_locations IS DISTINCT FROM NEW.extra_locations
     OR OLD.extra_numbers IS DISTINCT FROM NEW.extra_numbers
     OR OLD.extra_concurrent IS DISTINCT FROM NEW.extra_concurrent
     OR OLD.minutes_included IS DISTINCT FROM NEW.minutes_included)
  EXECUTE FUNCTION public._entitlement_log_profile_change();

-- =============================================================
-- 3. Writing items (staff RPCs; requester only)
-- =============================================================
CREATE OR REPLACE FUNCTION public._pricing_insert_item(p_change_id uuid, p_item jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_item IS NULL OR jsonb_typeof(p_item) <> 'object' THEN
    RAISE EXCEPTION 'invalid_item' USING ERRCODE = '22023';
  END IF;
  IF NOT jsonb_exists(p_item, 'old') OR NOT jsonb_exists(p_item, 'new') THEN
    RAISE EXCEPTION 'invalid_item' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.pricing_change_items (
    change_id, subject_kind, plan_id, field_key, old_value, new_value, unit, currency, reason, stripe_price_id, created_by
  ) VALUES (
    p_change_id,
    p_item ->> 'subject_kind',
    nullif(btrim(coalesce(p_item ->> 'plan_id', '')), ''),
    btrim(coalesce(p_item ->> 'field_key', '')),
    p_item -> 'old',
    p_item -> 'new',
    nullif(btrim(coalesce(p_item ->> 'unit', '')), ''),
    nullif(lower(btrim(coalesce(p_item ->> 'currency', ''))), ''),
    btrim(coalesce(p_item ->> 'reason', '')),
    nullif(btrim(coalesce(p_item ->> 'stripe_price_id', '')), ''),
    auth.uid()
  ) RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public._pricing_insert_item(uuid, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.staff_pricing_change_add_item(
  p_change_id uuid,
  p_subject_kind text,
  p_plan_id text,
  p_field_key text,
  p_old jsonb,
  p_new jsonb,
  p_reason text,
  p_unit text DEFAULT NULL,
  p_currency text DEFAULT NULL,
  p_stripe_price_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.pricing_changes%ROWTYPE;
  v_id uuid;
BEGIN
  PERFORM public._pricing_assert_staff();
  SELECT * INTO v_row FROM public.pricing_changes WHERE id = p_change_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_row.requested_by <> auth.uid() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF v_row.status <> 'proposed' THEN RAISE EXCEPTION 'not_proposed' USING ERRCODE = '22023'; END IF;
  v_id := public._pricing_insert_item(p_change_id, jsonb_build_object(
    'subject_kind', p_subject_kind, 'plan_id', p_plan_id, 'field_key', p_field_key,
    'old', p_old, 'new', p_new, 'reason', p_reason, 'unit', p_unit, 'currency', p_currency,
    'stripe_price_id', p_stripe_price_id));
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_pricing_change_propose_with_items(
  p_title text,
  p_summary text,
  p_effective_date date,
  p_grandfathering text,
  p_affected_plans text[],
  p_notice_days integer,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_res jsonb;
  v_id uuid;
  v_item jsonb;
  v_n integer;
BEGIN
  PERFORM public._pricing_assert_staff();
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'items_required' USING ERRCODE = '22023';
  END IF;
  v_n := jsonb_array_length(p_items);
  IF v_n < 1 THEN RAISE EXCEPTION 'items_required' USING ERRCODE = '22023'; END IF;
  IF v_n > 50 THEN RAISE EXCEPTION 'too_many_items' USING ERRCODE = '54000'; END IF;

  -- Whole call is one transaction: a bad item rolls the proposal back too.
  v_res := public.staff_pricing_change_propose(p_title, p_summary, p_effective_date, p_grandfathering,
                                               coalesce(p_affected_plans, '{}'), p_notice_days, 'change');
  v_id := (v_res ->> 'id')::uuid;
  FOR v_item IN SELECT e.value FROM jsonb_array_elements(p_items) AS e LOOP
    PERFORM public._pricing_insert_item(v_id, v_item);
  END LOOP;
  RETURN v_res || jsonb_build_object('items', v_n);
END;
$$;

-- =============================================================
-- 4. Approval now needs the structured record (everything else identical to 20290307000000)
-- =============================================================
CREATE OR REPLACE FUNCTION public.staff_pricing_change_decide(p_id uuid, p_decision text, p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_row public.pricing_changes%ROWTYPE;
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
BEGIN
  PERFORM public._pricing_assert_staff();
  IF NOT public._pricing_is_approver(v_uid) THEN RAISE EXCEPTION 'not_an_approver' USING ERRCODE = '42501'; END IF;
  IF p_decision NOT IN ('approve', 'reject') THEN RAISE EXCEPTION 'invalid_decision' USING ERRCODE = '22023'; END IF;

  SELECT * INTO v_row FROM public.pricing_changes WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_row.status <> 'proposed' THEN RAISE EXCEPTION 'not_proposed' USING ERRCODE = '22023'; END IF;
  IF v_row.requested_by = v_uid THEN RAISE EXCEPTION 'two_person_rule' USING ERRCODE = '42501'; END IF;

  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = v_uid;

  IF p_decision = 'reject' THEN
    IF v_note IS NULL THEN RAISE EXCEPTION 'note_required' USING ERRCODE = '22023'; END IF;
    UPDATE public.pricing_changes SET status = 'rejected', decision_note = v_note WHERE id = p_id;
    RETURN jsonb_build_object('ok', true, 'status', 'rejected');
  END IF;

  IF v_row.kind = 'change' AND v_row.effective_date < v_today THEN
    RAISE EXCEPTION 'effective_date_in_past' USING ERRCODE = '22023';
  END IF;
  IF v_row.notice_required THEN
    IF v_row.counsel_review <> 'completed' THEN RAISE EXCEPTION 'counsel_review_required' USING ERRCODE = '22023'; END IF;
    IF v_row.effective_date < v_today + v_row.notice_days THEN RAISE EXCEPTION 'notice_period_too_short' USING ERRCODE = '22023'; END IF;
  END IF;
  -- NEW: the approver signs off on a concrete old -> new list, not on prose alone.
  IF v_row.kind = 'change' AND NOT EXISTS (SELECT 1 FROM public.pricing_change_items i WHERE i.change_id = p_id) THEN
    RAISE EXCEPTION 'items_required' USING ERRCODE = '22023';
  END IF;

  UPDATE public.pricing_changes
     SET status = 'approved', approved_by = v_uid, approved_by_email = v_email, approved_at = now(), decision_note = v_note
   WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'status', 'approved');
END;
$$;

-- =============================================================
-- 5. Staff read RPCs (history for the staff UI)
-- =============================================================
CREATE OR REPLACE FUNCTION public.staff_pricing_governance_me()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public._pricing_assert_staff();
  RETURN jsonb_build_object('user_id', auth.uid(), 'is_approver', public._pricing_is_approver(auth.uid()));
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_pricing_change_detail(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_change jsonb;
  v_items jsonb;
BEGIN
  PERFORM public._feedback_assert_staff('pricing_change_detail');
  SELECT to_jsonb(c) INTO v_change FROM (
    SELECT id, change_ref, kind, title, summary, affected_plans, grandfathering, notice_required, notice_days,
           counsel_review, effective_date, status, requested_by_email, requested_at, approved_by_email, approved_at,
           decision_note, git_commit, effective_marked_at, created_at
      FROM public.pricing_changes WHERE id = p_id
  ) c;
  IF v_change IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.subject_kind, t.plan_id NULLS FIRST, t.field_key), '[]'::jsonb) INTO v_items FROM (
    SELECT i.id, i.subject_kind, i.plan_id, i.field_key, i.old_value, i.new_value, i.unit, i.currency, i.reason,
           i.stripe_price_id, u.email AS created_by_email, i.created_at
      FROM public.pricing_change_items i
      LEFT JOIN auth.users u ON u.id = i.created_by
     WHERE i.change_id = p_id
  ) t;
  RETURN jsonb_build_object('change', v_change, 'items', v_items);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_entitlement_change_log(
  p_account_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 100,
  p_before timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 500);
  v_out jsonb;
BEGIN
  PERFORM public._feedback_assert_staff('entitlement_change_log');
  SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC, t.id DESC), '[]'::jsonb) INTO v_out FROM (
    SELECT l.id, l.account_id, l.field_key, l.old_value, l.new_value, l.actor_kind, u.email AS actor_email,
           l.reason, l.pricing_change_ref, l.created_at
      FROM public.entitlement_change_log l
      LEFT JOIN auth.users u ON u.id = l.actor_id
     WHERE (p_account_id IS NULL OR l.account_id = p_account_id)
       AND (p_before IS NULL OR l.created_at < p_before)
     ORDER BY l.created_at DESC, l.id DESC
     LIMIT v_limit
  ) t;
  RETURN v_out;
END;
$$;

-- =============================================================
-- 6. Privileges
-- =============================================================
REVOKE ALL ON FUNCTION public._pricing_change_items_guard(), public._entitlement_log_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION
  public.staff_pricing_change_add_item(uuid, text, text, text, jsonb, jsonb, text, text, text, text),
  public.staff_pricing_change_propose_with_items(text, text, date, text, text[], integer, jsonb),
  public.staff_pricing_change_detail(uuid),
  public.staff_entitlement_change_log(uuid, integer, timestamptz),
  public.staff_pricing_governance_me()
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  public.staff_pricing_change_add_item(uuid, text, text, text, jsonb, jsonb, text, text, text, text),
  public.staff_pricing_change_propose_with_items(text, text, date, text, text[], integer, jsonb),
  public.staff_pricing_change_detail(uuid),
  public.staff_entitlement_change_log(uuid, integer, timestamptz),
  public.staff_pricing_governance_me()
TO authenticated;
