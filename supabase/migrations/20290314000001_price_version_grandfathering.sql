/*
# Price version + grandfathering support (records and guard rails only; NEVER touches Stripe)

## Why
docs/pricing/grandfathering.md. Pricing change control (20290307000000_pricing_changes.sql) records WHAT was decided
and the notice sender (20290303000000_billing_notices.sql) tells customers. Neither records, per customer, WHICH price
terms they signed up under, or until when Vireek has agreed to keep them there. This adds exactly that, and nothing
that moves money.

## Where "subscriptions" live
There is no `subscriptions` table. The subscription of an account is stored on `profiles`
(stripe_subscription_id, plan, minutes_included, subscription_status). price_version is therefore a column of
`profiles`, next to the Stripe subscription id it describes. [VERIFY: confirmed by reading the migrations, not by
running them.]

## What this adds (purely additive, idempotent)
- profiles.price_version          label of the price terms the current subscription was sold under (NULL = no subscription).
- profiles.price_locked_until     LAST day the customer is protected on that version (NULL = no end date configured:
                                  stays on it until Vireek decides otherwise; nothing migrates them).
- profiles.price_version_set_at   when the label was stamped.
- pricing_grandfathering_config   ONE row: current_price_version (stamped on NEW subscriptions) and notice_days.
- trg_profiles_price_version_1_guard   end-user roles (authenticated/anon) cannot write the three columns.
- trg_profiles_price_version_2_stamp   a new Stripe subscription id stamps the CURRENT version (and clears any lock).
- price_version_state() / price_version_notice_deadline()   one definition of the state maths (pure, tested).
- staff_grandfathering_list / _set_lock / _mark_migrated / _set_config   staff-only RPCs, each audited.
- Backfill: every account that already has a stripe_subscription_id gets the current version label (once).

## States (price_version_state)
no_subscription  price_version IS NULL
current          price_version = config.current_price_version
grandfathered    older version, no end date configured (open-ended protection; nothing can migrate it)
locked           older version, today <= price_locked_until
migratable       older version, lock ended. The account is ELIGIBLE for new terms. Nothing changes by itself.

## What this deliberately does NOT do
- No Stripe call of any kind, no change to plan, minutes_included, prices or checkout. Moving a customer to the new
  Stripe price is a manual Stripe action by a person, after the notice. staff_grandfathering_mark_migrated only
  RECORDS that it was done.
- It does not enforce anything at checkout or in the webhook. Existing customers stay on their old terms because their
  Stripe subscription keeps its old Stripe price (docs/pricing-overhaul-release-checklist.md: keep old prices active).
  price_version is the record and the guard rail that makes a deliberate move visible, timed and auditable.

## Security model
- profiles columns: end users cannot write them (guard trigger; same pattern as guard_profile_privileged_columns).
  Existing guard is NOT edited. Service role, SECURITY DEFINER functions and migrations are unaffected.
- pricing_grandfathering_config: RLS on, NO policies, every privilege revoked from anon/authenticated. One row, no delete.
- Staff RPCs re-check _pricing_assert_staff() inside the function (SECURITY DEFINER, fixed search_path).
- staff_grandfathering_set_config needs a pricing_changes record in status approved/effective (two-person rule and
  counsel review for notice are already enforced THERE). It can only RAISE notice_days, never lower it.
- A lock can only be EXTENDED through the RPC. Shortening a promised lock is a decision for the owner and counsel and
  must be done deliberately in the SQL editor. [COUNSEL]
- Audit rows (staff_audit_log) carry ids and counts only: never e-mail addresses, names or amounts of the customers.
- The list RPC returns account ids, plan and dates. No contact data.

## Values that are proposals, not decisions
- 'v1' as the first label: any label works; choose before running (see docs). TODO(owner)
- notice_days = 30: mirrors the minimum already enforced by price_change_notices (pcn_notice_period), itself marked
  for a lawyer to confirm. The floor of 30 here follows that constraint; it is not legal advice. TODO(counsel)
- A lock end date more than 10 years ahead is rejected: typo guard only, not policy.

## Requires
profiles, staff_audit_log, pricing_changes, is_vireek_staff(uuid), _pricing_assert_staff().

## Rollback (manual; run only on purpose, in this order). Lock dates may be promises made to customers: do NOT run
## without the owner's and counsel's sign-off. [COUNSEL]
DROP TRIGGER IF EXISTS trg_profiles_price_version_2_stamp ON public.profiles;
DROP TRIGGER IF EXISTS trg_profiles_price_version_1_guard ON public.profiles;
DROP FUNCTION IF EXISTS public.staff_grandfathering_set_config(text, text, integer);
DROP FUNCTION IF EXISTS public.staff_grandfathering_mark_migrated(uuid, date);
DROP FUNCTION IF EXISTS public.staff_grandfathering_set_lock(text, date, uuid);
DROP FUNCTION IF EXISTS public.staff_grandfathering_list(text, integer, integer);
DROP FUNCTION IF EXISTS public._grandfathering_audit(text, jsonb);
DROP FUNCTION IF EXISTS public.profiles_stamp_price_version();
DROP FUNCTION IF EXISTS public.guard_profile_price_version();
DROP FUNCTION IF EXISTS public.price_version_notice_deadline(date, integer);
DROP FUNCTION IF EXISTS public.price_version_state(text, date, text, date);
DROP TABLE IF EXISTS public.pricing_grandfathering_config;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_price_lock_needs_version,
  DROP CONSTRAINT IF EXISTS profiles_price_version_format,
  DROP COLUMN IF EXISTS price_version_set_at, DROP COLUMN IF EXISTS price_locked_until, DROP COLUMN IF EXISTS price_version;
*/

-- rollback: see the commented block above. It destroys price-lock records (possible customer promises): owner + counsel sign-off first. [COUNSEL]

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NULL
     OR to_regclass('public.staff_audit_log') IS NULL
     OR to_regclass('public.pricing_changes') IS NULL
     OR to_regprocedure('public.is_vireek_staff(uuid)') IS NULL
     OR to_regprocedure('public._pricing_assert_staff()') IS NULL THEN
    RAISE EXCEPTION 'price_version_grandfathering: prerequisites missing (profiles, staff_audit_log, pricing_changes, is_vireek_staff, _pricing_assert_staff)';
  END IF;
END $$;

-- 1. Configuration (one row) --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pricing_grandfathering_config (
  id                    boolean PRIMARY KEY DEFAULT true CHECK (id),
  -- Label stamped on every NEW Stripe subscription. Changes only through staff_grandfathering_set_config.
  current_price_version text NOT NULL DEFAULT 'v1' CHECK (current_price_version ~ '^[a-z0-9][a-z0-9._-]{0,31}$'),
  -- Days of notice Vireek commits to before an account leaves an older version. Floor mirrors price_change_notices. [COUNSEL]
  notice_days           integer NOT NULL DEFAULT 30 CHECK (notice_days BETWEEN 30 AND 365),
  last_change_ref       text CHECK (last_change_ref IS NULL OR last_change_ref ~ '^PC-[0-9]{4}-[0-9]{4}$'),
  -- No FK on purpose: the record must outlive the account.
  updated_by            uuid,
  updated_at            timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.pricing_grandfathering_config (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

COMMENT ON TABLE public.pricing_grandfathering_config IS 'Single-row price_version policy: current label for new subscriptions and notice_days. Staff RPC only; changes need an approved pricing_changes record.';

CREATE OR REPLACE FUNCTION public._pricing_grandfathering_config_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'pricing_grandfathering_config_no_delete' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_pricing_grandfathering_config_no_delete ON public.pricing_grandfathering_config;
CREATE TRIGGER trg_pricing_grandfathering_config_no_delete
  BEFORE DELETE ON public.pricing_grandfathering_config
  FOR EACH ROW EXECUTE FUNCTION public._pricing_grandfathering_config_guard();

DROP TRIGGER IF EXISTS trg_pricing_grandfathering_config_no_truncate ON public.pricing_grandfathering_config;
-- lint:allow-destructive this trigger BLOCKS truncation, it does not perform it
CREATE TRIGGER trg_pricing_grandfathering_config_no_truncate
  BEFORE TRUNCATE ON public.pricing_grandfathering_config
  FOR EACH STATEMENT EXECUTE FUNCTION public._pricing_grandfathering_config_guard();

ALTER TABLE public.pricing_grandfathering_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pricing_grandfathering_config FROM PUBLIC, anon, authenticated;

-- 2. Columns on profiles (the subscription state of the account) ---------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS price_version text,
  ADD COLUMN IF NOT EXISTS price_locked_until date,
  ADD COLUMN IF NOT EXISTS price_version_set_at timestamptz;

-- NOT VALID + VALIDATE keeps the lock short on a large table; both are no-ops on re-run.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_price_version_format' AND conrelid = 'public.profiles'::regclass) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_price_version_format
      CHECK (price_version IS NULL OR price_version ~ '^[a-z0-9][a-z0-9._-]{0,31}$') NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_price_lock_needs_version' AND conrelid = 'public.profiles'::regclass) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_price_lock_needs_version
      CHECK (price_locked_until IS NULL OR price_version IS NOT NULL) NOT VALID;
  END IF;
END $$;
ALTER TABLE public.profiles VALIDATE CONSTRAINT profiles_price_version_format;
ALTER TABLE public.profiles VALIDATE CONSTRAINT profiles_price_lock_needs_version;

COMMENT ON COLUMN public.profiles.price_version IS 'Price terms label the current Stripe subscription was sold under (NULL = no subscription). Not enforced at checkout; Stripe prices are never changed from here.';
COMMENT ON COLUMN public.profiles.price_locked_until IS 'LAST day the account is protected on price_version. NULL = no end date configured (nothing migrates it). Extend-only through staff RPC.';

-- 3. Pure state maths (one definition, used by the RPCs and the tests) ----------------------------------
CREATE OR REPLACE FUNCTION public.price_version_state(
  p_version text, p_locked_until date, p_current text, p_today date
)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_version IS NULL THEN 'no_subscription'
    WHEN p_version = p_current THEN 'current'
    WHEN p_locked_until IS NULL THEN 'grandfathered'
    WHEN p_locked_until >= p_today THEN 'locked'
    ELSE 'migratable'
  END;
$$;

-- Last day a notice can still be sent and be at least p_notice_days before the new terms start (locked_until + 1).
CREATE OR REPLACE FUNCTION public.price_version_notice_deadline(p_locked_until date, p_notice_days integer)
RETURNS date
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE WHEN p_locked_until IS NULL OR p_notice_days IS NULL THEN NULL
              ELSE p_locked_until + 1 - p_notice_days END;
$$;

-- 4. Guard: end-user roles cannot write the columns ------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_profile_price_version()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.price_version := NULL;
    NEW.price_locked_until := NULL;
    NEW.price_version_set_at := NULL;
    RETURN NEW;
  END IF;

  IF NEW.price_version IS DISTINCT FROM OLD.price_version
     OR NEW.price_locked_until IS DISTINCT FROM OLD.price_locked_until
     OR NEW.price_version_set_at IS DISTINCT FROM OLD.price_version_set_at THEN
    RAISE EXCEPTION 'profiles.price_version cannot be changed from the client' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_profile_price_version() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_price_version_1_guard ON public.profiles;
CREATE TRIGGER trg_profiles_price_version_1_guard
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_price_version();

-- 5. Stamp: a NEW Stripe subscription id gets the CURRENT version ----------------------------------------
-- Fires only when stripe_subscription_id is in the SET list. The same subscription id never changes the label, so
-- plan changes, renewals and webhook replays keep the account where it is. A DIFFERENT non-null subscription id
-- (re-subscription after a cancellation) is a new sale at today's terms: restamped and the lock cleared.
CREATE OR REPLACE FUNCTION public.profiles_stamp_price_version()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_current text;
BEGIN
  IF NEW.stripe_subscription_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.price_version IS NULL THEN
      SELECT c.current_price_version INTO v_current FROM public.pricing_grandfathering_config c WHERE c.id;
      NEW.price_version := v_current;
      NEW.price_version_set_at := now();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.price_version IS NULL
     OR (OLD.stripe_subscription_id IS DISTINCT FROM NEW.stripe_subscription_id
         AND NEW.price_version IS NOT DISTINCT FROM OLD.price_version) THEN
    SELECT c.current_price_version INTO v_current FROM public.pricing_grandfathering_config c WHERE c.id;
    NEW.price_version := v_current;
    NEW.price_locked_until := NULL;
    NEW.price_version_set_at := now();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.profiles_stamp_price_version() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_price_version_2_stamp ON public.profiles;
CREATE TRIGGER trg_profiles_price_version_2_stamp
  BEFORE INSERT OR UPDATE OF stripe_subscription_id ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_stamp_price_version();

-- 6. Backfill (once; never overwrites a label) ---------------------------------------------------------------
-- Everyone who already has a subscription is labelled with the CURRENT version: "the terms in force when this was
-- introduced". If your history needs finer labels (legacy prices), set them with the SQL editor BEFORE relying on the
-- state, then re-run is safe because only NULL labels are touched. TODO(owner)
UPDATE public.profiles p
   SET price_version = c.current_price_version,
       price_version_set_at = now()
  FROM public.pricing_grandfathering_config c
 WHERE c.id
   AND p.stripe_subscription_id IS NOT NULL
   AND p.price_version IS NULL;

-- 7. Audit helper (ids and counts only) -----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._grandfathering_audit(p_view text, p_meta jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;
  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
  INSERT INTO public.staff_audit_log (staff_id, staff_email, action, metadata)
  VALUES (auth.uid(), v_email, 'explorer_list',
          coalesce(p_meta, '{}'::jsonb) || jsonb_build_object('view', p_view));
END;
$$;

REVOKE ALL ON FUNCTION public._grandfathering_audit(text, jsonb) FROM PUBLIC, anon, authenticated;

-- 8. Staff RPCs ----------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_grandfathering_list(
  p_state text DEFAULT NULL, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cfg public.pricing_grandfathering_config;
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_rows jsonb;
BEGIN
  PERFORM public._pricing_assert_staff();
  IF p_state IS NOT NULL AND p_state NOT IN ('no_subscription', 'current', 'grandfathered', 'locked', 'migratable') THEN
    RAISE EXCEPTION 'invalid_state' USING ERRCODE = '22023';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 500 OR p_offset IS NULL OR p_offset < 0 THEN
    RAISE EXCEPTION 'invalid_paging' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_cfg FROM public.pricing_grandfathering_config WHERE id;

  SELECT coalesce(jsonb_agg(x.j ORDER BY x.sort_date NULLS LAST, x.id), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT p.id, p.price_locked_until AS sort_date,
             jsonb_build_object(
               'account_id', p.id,
               'plan', p.plan,
               'price_version', p.price_version,
               'price_locked_until', p.price_locked_until,
               'state', public.price_version_state(p.price_version, p.price_locked_until, v_cfg.current_price_version, v_today),
               'notice_deadline', public.price_version_notice_deadline(p.price_locked_until, v_cfg.notice_days)
             ) AS j
        FROM public.profiles p
       WHERE p.price_version IS NOT NULL
         AND (p_state IS NULL
              OR public.price_version_state(p.price_version, p.price_locked_until, v_cfg.current_price_version, v_today) = p_state)
       ORDER BY p.price_locked_until NULLS LAST, p.id
       LIMIT p_limit OFFSET p_offset
    ) x;

  PERFORM public._grandfathering_audit('grandfathering_list', jsonb_build_object('state', p_state, 'limit', p_limit, 'offset', p_offset));
  RETURN jsonb_build_object('current_price_version', v_cfg.current_price_version, 'notice_days', v_cfg.notice_days, 'accounts', v_rows);
END;
$$;

-- Sets (or EXTENDS) the last protected day for one account or for a whole version cohort. Never shortens.
CREATE OR REPLACE FUNCTION public.staff_grandfathering_set_lock(
  p_version text, p_locked_until date, p_user_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cfg public.pricing_grandfathering_config;
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_updated integer;
  v_matched integer;
BEGIN
  PERFORM public._pricing_assert_staff();
  SELECT * INTO v_cfg FROM public.pricing_grandfathering_config WHERE id;

  IF p_version IS NULL OR p_version !~ '^[a-z0-9][a-z0-9._-]{0,31}$' THEN
    RAISE EXCEPTION 'invalid_version' USING ERRCODE = '22023';
  END IF;
  IF p_version = v_cfg.current_price_version THEN
    RAISE EXCEPTION 'version_is_current' USING ERRCODE = '22023';
  END IF;
  IF p_locked_until IS NULL OR p_locked_until > v_today + 3650 THEN
    RAISE EXCEPTION 'invalid_lock_date' USING ERRCODE = '22023';
  END IF;
  -- New terms would start the day after the lock; a notice of notice_days must still be possible from today.
  IF p_locked_until + 1 < v_today + v_cfg.notice_days THEN
    RAISE EXCEPTION 'lock_date_inside_notice_period' USING ERRCODE = '22023';
  END IF;

  SELECT count(*) INTO v_matched FROM public.profiles p
   WHERE p.price_version = p_version AND (p_user_id IS NULL OR p.id = p_user_id);

  WITH locked AS (
    SELECT p.id FROM public.profiles p
     WHERE p.price_version = p_version
       AND (p_user_id IS NULL OR p.id = p_user_id)
       AND (p.price_locked_until IS NULL OR p.price_locked_until < p_locked_until)
     ORDER BY p.id
       FOR UPDATE
  )
  UPDATE public.profiles t
     SET price_locked_until = p_locked_until
    FROM locked
   WHERE t.id = locked.id;
  GET DIAGNOSTICS v_updated = ROW_COUNT;

  PERFORM public._grandfathering_audit('grandfathering_set_lock', jsonb_build_object(
    'version', p_version, 'locked_until', p_locked_until, 'scope', CASE WHEN p_user_id IS NULL THEN 'cohort' ELSE 'account' END,
    'account_id', p_user_id, 'matched', v_matched, 'updated', v_updated));

  RETURN jsonb_build_object('ok', true, 'version', p_version, 'locked_until', p_locked_until,
                            'matched', v_matched, 'updated', v_updated, 'skipped_already_longer', v_matched - v_updated);
END;
$$;

-- RECORDS that a person already moved the account to the new Stripe price. Does not call Stripe or change plan/minutes.
-- The caller attests the date the notice was sent; it must be early enough for the committed notice period.
CREATE OR REPLACE FUNCTION public.staff_grandfathering_mark_migrated(p_user_id uuid, p_notice_sent_on date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cfg public.pricing_grandfathering_config;
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_row public.profiles;
  v_state text;
BEGIN
  PERFORM public._pricing_assert_staff();
  SELECT * INTO v_cfg FROM public.pricing_grandfathering_config WHERE id;

  IF p_user_id IS NULL OR p_notice_sent_on IS NULL OR p_notice_sent_on > v_today OR p_notice_sent_on < DATE '2020-01-01' THEN
    RAISE EXCEPTION 'invalid_arguments' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'account_not_found' USING ERRCODE = 'P0002';
  END IF;

  v_state := public.price_version_state(v_row.price_version, v_row.price_locked_until, v_cfg.current_price_version, v_today);
  IF v_state <> 'migratable' THEN
    RAISE EXCEPTION 'account_not_migratable' USING ERRCODE = '22023', DETAIL = v_state;
  END IF;
  IF p_notice_sent_on > public.price_version_notice_deadline(v_row.price_locked_until, v_cfg.notice_days) THEN
    RAISE EXCEPTION 'notice_too_late' USING ERRCODE = '22023';
  END IF;

  UPDATE public.profiles
     SET price_version = v_cfg.current_price_version,
         price_locked_until = NULL,
         price_version_set_at = now()
   WHERE id = p_user_id;

  PERFORM public._grandfathering_audit('grandfathering_mark_migrated', jsonb_build_object(
    'account_id', p_user_id, 'from_version', v_row.price_version, 'to_version', v_cfg.current_price_version,
    'locked_until', v_row.price_locked_until, 'notice_sent_on', p_notice_sent_on));

  RETURN jsonb_build_object('ok', true, 'account_id', p_user_id, 'price_version', v_cfg.current_price_version);
END;
$$;

-- Changes the policy row. Needs an approved/effective pricing_changes record (two-person rule and counsel review live
-- there). notice_days can only go UP here.
CREATE OR REPLACE FUNCTION public.staff_grandfathering_set_config(
  p_change_ref text, p_current_price_version text DEFAULT NULL, p_notice_days integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cfg public.pricing_grandfathering_config;
BEGIN
  PERFORM public._pricing_assert_staff();

  IF p_change_ref IS NULL OR p_change_ref !~ '^PC-[0-9]{4}-[0-9]{4}$' THEN
    RAISE EXCEPTION 'invalid_change_ref' USING ERRCODE = '22023';
  END IF;
  IF p_current_price_version IS NULL AND p_notice_days IS NULL THEN
    RAISE EXCEPTION 'nothing_to_change' USING ERRCODE = '22023';
  END IF;
  IF p_current_price_version IS NOT NULL AND p_current_price_version !~ '^[a-z0-9][a-z0-9._-]{0,31}$' THEN
    RAISE EXCEPTION 'invalid_version' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.pricing_changes c
                  WHERE c.change_ref = p_change_ref AND c.kind = 'change' AND c.status IN ('approved', 'effective')) THEN
    RAISE EXCEPTION 'change_not_approved' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cfg FROM public.pricing_grandfathering_config WHERE id FOR UPDATE;
  IF p_notice_days IS NOT NULL AND (p_notice_days < v_cfg.notice_days OR p_notice_days > 365) THEN
    RAISE EXCEPTION 'notice_days_can_only_increase' USING ERRCODE = '22023';
  END IF;

  UPDATE public.pricing_grandfathering_config
     SET current_price_version = coalesce(p_current_price_version, current_price_version),
         notice_days = coalesce(p_notice_days, notice_days),
         last_change_ref = p_change_ref,
         updated_by = auth.uid(),
         updated_at = now()
   WHERE id
  RETURNING * INTO v_cfg;

  PERFORM public._grandfathering_audit('grandfathering_set_config', jsonb_build_object(
    'change_ref', p_change_ref, 'current_price_version', v_cfg.current_price_version, 'notice_days', v_cfg.notice_days));

  RETURN jsonb_build_object('ok', true, 'current_price_version', v_cfg.current_price_version, 'notice_days', v_cfg.notice_days);
END;
$$;

-- 9. Privileges -------------------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public._pricing_grandfathering_config_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.price_version_state(text, date, text, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.price_version_notice_deadline(date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.price_version_state(text, date, text, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.price_version_notice_deadline(date, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.staff_grandfathering_list(text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_grandfathering_set_lock(text, date, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_grandfathering_mark_migrated(uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_grandfathering_set_config(text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_grandfathering_list(text, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_grandfathering_set_lock(text, date, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_grandfathering_mark_migrated(uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_grandfathering_set_config(text, text, integer) TO authenticated;
-- Each staff RPC re-checks _pricing_assert_staff() inside; a non-staff caller gets 'forbidden' (42501).
