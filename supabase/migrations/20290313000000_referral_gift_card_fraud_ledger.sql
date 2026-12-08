/*
  # Homeowner refer-a-friend: gift-card rewards, fraud limits, booking attribution, homeowner ledger

  Builds on (nothing is replaced, only extended):
    20261011000000 referral_codes / referral_conversions + job-paid trigger
    20261109000000 track_referral_click, portal bundle (customer's own code)
    20261110000000 booking attribution (customers.referred_by_code)
    20270412000000 referral_reward_rules, referral_payouts, leaderboard

  ## Adds
  1. 'gift_card' as a reward type (rules, codes, conversions, payouts). The contractor still hands the card over
     and records it as a payout; no card numbers or vendors are stored.
  2. referral_program_settings: per-account fraud limits (contractor-configured, manager-only writes).
  3. referral_conversions: attributed_job_id (the booking that started the referral) and hold fields.
     A conversion that trips a limit is HELD, never silently dropped: a manager releases or rejects it.
  4. Triggers: a new customer carrying referred_by_code gets a 'pending' conversion at booking time;
     the referred customer's first job is recorded as the attributed job.
  5. record_referral_payouts refuses held / rejected conversions; resolve_referral_hold() is the only way out.
  6. get_customer_referral_ledger(token): what the homeowner sees (own rewards, masked friend names, no fraud detail).

  ## Safety
  - Idempotent: IF NOT EXISTS / OR REPLACE / guarded DO blocks. Safe to run twice.
  - Every new table is scoped by user_id = get_account_owner_id(); writes need identity_is_manager().
  - Held/attribution columns can only be changed by SECURITY DEFINER code (guard trigger, same GUC as payouts).
  - Concurrency: pricing/limit checks take transaction-scoped advisory locks per referral code and per account.

  Rollback: see the comment block at the end of this file.
  Requires: get_account_owner_id(), identity_is_manager(), referral_* tables, customers, jobs, business_profile
*/

-- 1) gift_card reward type ------------------------------------------------------------------------------
DO $$
DECLARE
  t record;
  c record;
BEGIN
  FOR t IN
    SELECT * FROM (VALUES
      ('referral_reward_rules', 'rrr_reward_type_gift_check'),
      ('referral_codes',        'referral_codes_reward_type_gift_check'),
      ('referral_conversions',  'referral_conversions_reward_type_gift_check'),
      ('referral_payouts',      'rp_reward_type_gift_check')
    ) AS v(tbl, new_name)
  LOOP
    -- drop the old 3-value CHECK on reward_type (found by definition, whatever its generated name was)
    FOR c IN
      SELECT con.conname
      FROM pg_constraint con
      WHERE con.conrelid = format('public.%I', t.tbl)::regclass
        AND con.contype = 'c'
        AND pg_get_constraintdef(con.oid) LIKE '%reward_type%'
        AND pg_get_constraintdef(con.oid) LIKE '%''credit''%'
        AND pg_get_constraintdef(con.oid) LIKE '%''cash''%'
        AND pg_get_constraintdef(con.oid) NOT LIKE '%gift_card%'
    LOOP
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', t.tbl, c.conname);
    END LOOP;

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = format('public.%I', t.tbl)::regclass AND conname = t.new_name
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (reward_type IN (''credit'', ''discount'', ''cash'', ''gift_card''))',
        t.tbl, t.new_name
      );
    END IF;
  END LOOP;
END $$;

-- 2) Per-account fraud limits ---------------------------------------------------------------------------
-- The numeric defaults are engineering defaults, not policy: the account owner is expected to review them.
CREATE TABLE IF NOT EXISTS referral_program_settings (
  user_id uuid PRIMARY KEY DEFAULT public.get_account_owner_id() REFERENCES profiles(id) ON DELETE CASCADE,
  fraud_checks_enabled boolean NOT NULL DEFAULT true,
  max_rewards_per_referrer_30d integer NOT NULL DEFAULT 5,
  max_rewards_per_referrer_total integer NOT NULL DEFAULT 50,
  monthly_reward_budget numeric(10,2),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rps_30d_check CHECK (max_rewards_per_referrer_30d BETWEEN 1 AND 1000),
  CONSTRAINT rps_total_check CHECK (max_rewards_per_referrer_total BETWEEN 1 AND 10000),
  CONSTRAINT rps_budget_check CHECK (monthly_reward_budget IS NULL OR (monthly_reward_budget > 0 AND monthly_reward_budget <= 10000000))
);

CREATE OR REPLACE FUNCTION public.referral_settings_touch()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Settings cannot move to another account' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_referral_settings_touch ON referral_program_settings;
CREATE TRIGGER trg_referral_settings_touch
  BEFORE INSERT OR UPDATE ON referral_program_settings
  FOR EACH ROW EXECUTE FUNCTION public.referral_settings_touch();

ALTER TABLE referral_program_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rps_select" ON referral_program_settings;
CREATE POLICY "rps_select" ON referral_program_settings FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id());

DROP POLICY IF EXISTS "rps_insert" ON referral_program_settings;
CREATE POLICY "rps_insert" ON referral_program_settings FOR INSERT TO authenticated
  WITH CHECK (user_id = public.get_account_owner_id() AND public.identity_is_manager());

DROP POLICY IF EXISTS "rps_update" ON referral_program_settings;
CREATE POLICY "rps_update" ON referral_program_settings FOR UPDATE TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.identity_is_manager())
  WITH CHECK (user_id = public.get_account_owner_id() AND public.identity_is_manager());

REVOKE ALL ON referral_program_settings FROM anon;

-- 3) Attribution + hold columns ---------------------------------------------------------------------------
ALTER TABLE referral_conversions
  ADD COLUMN IF NOT EXISTS attributed_job_id uuid REFERENCES jobs(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS attributed_at timestamptz,
  ADD COLUMN IF NOT EXISTS held_at timestamptz,
  ADD COLUMN IF NOT EXISTS hold_reasons text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS hold_resolution text,
  ADD COLUMN IF NOT EXISTS hold_resolved_at timestamptz,
  ADD COLUMN IF NOT EXISTS hold_resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS hold_note text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.referral_conversions'::regclass AND conname = 'rc_hold_resolution_check') THEN
    ALTER TABLE referral_conversions ADD CONSTRAINT rc_hold_resolution_check
      CHECK (hold_resolution IS NULL OR hold_resolution IN ('released', 'rejected'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.referral_conversions'::regclass AND conname = 'rc_hold_note_check') THEN
    ALTER TABLE referral_conversions ADD CONSTRAINT rc_hold_note_check
      CHECK (hold_note IS NULL OR char_length(hold_note) <= 500);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_rc_open_holds ON referral_conversions(user_id) WHERE held_at IS NOT NULL AND hold_resolution IS NULL;
CREATE INDEX IF NOT EXISTS idx_rc_referred_customer ON referral_conversions(user_id, referred_customer_id) WHERE referred_customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_rc_attributed_job ON referral_conversions(attributed_job_id) WHERE attributed_job_id IS NOT NULL;

-- Digits-only phone / lower-cased e-mail, used only for comparisons.
CREATE OR REPLACE FUNCTION public.referral_norm_phone(p text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT NULLIF(right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10), '')
$$;

CREATE OR REPLACE FUNCTION public.referral_norm_email(p text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT NULLIF(lower(btrim(coalesce(p, ''))), '')
$$;

CREATE OR REPLACE FUNCTION public.referral_mask_name(p text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN btrim(coalesce(p, '')) = '' THEN 'A friend'
    WHEN split_part(btrim(p), ' ', 1) = reverse(split_part(reverse(btrim(p)), ' ', 1)) THEN left(split_part(btrim(p), ' ', 1), 40)
    ELSE left(split_part(btrim(p), ' ', 1), 40) || ' ' || left(reverse(split_part(reverse(btrim(p)), ' ', 1)), 1) || '.'
  END
$$;

-- 4) Pricing + guard + fraud limits (same function as before, extended) ---------------------------------------
CREATE OR REPLACE FUNCTION public.referral_conversions_before_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rpc boolean := coalesce(current_setting('vireek.referral_rpc', true), '') = 'on';
  v_rule referral_reward_rules%ROWTYPE;
  v_code referral_codes%ROWTYPE;
  v_set referral_program_settings%ROWTYPE;
  v_prior integer;
  v_amount numeric(10,2);
  v_reasons text[] := '{}';
  v_recent integer;
  v_month_total numeric(12,2);
  v_ref_cust customers%ROWTYPE;
  v_new_cust customers%ROWTYPE;
BEGIN
  -- Guard: reward status, amounts, attribution and hold state change only through definer code.
  IF TG_OP = 'UPDATE' AND NOT v_rpc THEN
    IF (NEW.status IS DISTINCT FROM OLD.status AND (NEW.status = 'rewarded' OR OLD.status = 'rewarded'))
       OR NEW.rewarded_at IS DISTINCT FROM OLD.rewarded_at
       OR (OLD.reward_type IS NOT NULL AND (
            NEW.reward_type IS DISTINCT FROM OLD.reward_type
            OR NEW.reward_value IS DISTINCT FROM OLD.reward_value
            OR NEW.reward_amount IS DISTINCT FROM OLD.reward_amount
            OR NEW.qualifying_amount IS DISTINCT FROM OLD.qualifying_amount
            OR NEW.rule_id IS DISTINCT FROM OLD.rule_id)) THEN
      RAISE EXCEPTION 'Reward status and amounts are managed by the referral payout functions.'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.attributed_job_id IS DISTINCT FROM OLD.attributed_job_id
       OR NEW.attributed_at IS DISTINCT FROM OLD.attributed_at
       OR NEW.held_at IS DISTINCT FROM OLD.held_at
       OR NEW.hold_reasons IS DISTINCT FROM OLD.hold_reasons
       OR NEW.hold_resolution IS DISTINCT FROM OLD.hold_resolution
       OR NEW.hold_resolved_at IS DISTINCT FROM OLD.hold_resolved_at
       OR NEW.hold_resolved_by IS DISTINCT FROM OLD.hold_resolved_by
       OR NEW.hold_note IS DISTINCT FROM OLD.hold_note THEN
      RAISE EXCEPTION 'Attribution and review state are managed by the referral functions.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Price the reward (and run the limits) the moment a referral converts.
  IF NEW.status = 'converted' AND NEW.reward_type IS NULL
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'converted') THEN
    -- Serialise concurrent conversions of the same code and of the same account (limits would race otherwise).
    PERFORM pg_advisory_xact_lock(hashtextextended('referral_code:' || NEW.referral_code_id::text, 0));
    PERFORM pg_advisory_xact_lock(hashtextextended('referral_account:' || NEW.user_id::text, 0));

    SELECT * INTO v_code FROM referral_codes WHERE id = NEW.referral_code_id;

    SELECT COALESCE(sum(invoice_amount), 0) INTO v_amount
    FROM jobs
    WHERE user_id = NEW.user_id AND customer_id = NEW.referred_customer_id AND invoice_status = 'paid';

    SELECT count(*) INTO v_prior
    FROM referral_conversions
    WHERE referral_code_id = NEW.referral_code_id
      AND status IN ('converted', 'rewarded')
      AND id <> NEW.id;

    SELECT * INTO v_rule
    FROM referral_reward_rules
    WHERE user_id = NEW.user_id AND is_active
      AND min_invoice_amount <= v_amount AND min_conversions <= v_prior
    ORDER BY min_conversions DESC, min_invoice_amount DESC, created_at DESC
    LIMIT 1;

    IF FOUND THEN
      NEW.rule_id := v_rule.id;
      NEW.reward_type := v_rule.reward_type;
      NEW.reward_value := v_rule.reward_value;
    ELSIF v_code.reward_value > 0 THEN
      NEW.reward_type := v_code.reward_type;
      NEW.reward_value := v_code.reward_value;
    END IF;

    NEW.qualifying_amount := v_amount;
    IF NEW.reward_type IN ('credit', 'cash', 'gift_card') THEN
      NEW.reward_amount := NEW.reward_value;
    END IF;

    -- Attribution to the booking: the referred customer's earliest job.
    IF NEW.attributed_job_id IS NULL AND NEW.referred_customer_id IS NOT NULL THEN
      SELECT j.id, j.created_at INTO NEW.attributed_job_id, NEW.attributed_at
      FROM jobs j
      WHERE j.user_id = NEW.user_id AND j.customer_id = NEW.referred_customer_id
      ORDER BY j.created_at ASC
      LIMIT 1;
    END IF;

    -- Fraud limits. A trip holds the reward for a manager; it never deletes the referral.
    IF NEW.reward_type IS NOT NULL THEN
      SELECT * INTO v_set FROM referral_program_settings WHERE user_id = NEW.user_id;
      IF NOT FOUND THEN
        v_set.fraud_checks_enabled := true;
        v_set.max_rewards_per_referrer_30d := 5;
        v_set.max_rewards_per_referrer_total := 50;
        v_set.monthly_reward_budget := NULL;
      END IF;

      -- Self-referral is always checked, even when the other limits are switched off.
      SELECT * INTO v_ref_cust FROM customers WHERE id = v_code.customer_id AND user_id = NEW.user_id;
      SELECT * INTO v_new_cust FROM customers WHERE id = NEW.referred_customer_id AND user_id = NEW.user_id;
      IF v_ref_cust.id IS NOT NULL AND v_new_cust.id IS NOT NULL AND (
           v_ref_cust.id = v_new_cust.id
           OR (public.referral_norm_phone(v_ref_cust.phone) IS NOT NULL
               AND public.referral_norm_phone(v_ref_cust.phone) = public.referral_norm_phone(v_new_cust.phone))
           OR (public.referral_norm_email(v_ref_cust.email) IS NOT NULL
               AND public.referral_norm_email(v_ref_cust.email) = public.referral_norm_email(v_new_cust.email))
         ) THEN
        v_reasons := array_append(v_reasons, 'self_referral');
      END IF;

      IF v_set.fraud_checks_enabled THEN
        -- Same person entered twice: another customer with the same phone/e-mail already converted under this code.
        IF v_new_cust.id IS NOT NULL AND EXISTS (
          SELECT 1
          FROM referral_conversions o
          JOIN customers oc ON oc.id = o.referred_customer_id
          WHERE o.referral_code_id = NEW.referral_code_id
            AND o.id <> NEW.id
            AND o.referred_customer_id <> v_new_cust.id
            AND o.status IN ('converted', 'rewarded')
            AND (
              (public.referral_norm_phone(v_new_cust.phone) IS NOT NULL
               AND public.referral_norm_phone(oc.phone) = public.referral_norm_phone(v_new_cust.phone))
              OR (public.referral_norm_email(v_new_cust.email) IS NOT NULL
               AND public.referral_norm_email(oc.email) = public.referral_norm_email(v_new_cust.email))
            )
        ) THEN
          v_reasons := array_append(v_reasons, 'duplicate_contact');
        END IF;

        SELECT count(*) INTO v_recent
        FROM referral_conversions
        WHERE referral_code_id = NEW.referral_code_id
          AND id <> NEW.id
          AND status IN ('converted', 'rewarded')
          AND converted_at >= now() - interval '30 days';
        IF v_recent >= v_set.max_rewards_per_referrer_30d THEN
          v_reasons := array_append(v_reasons, 'referrer_30_day_limit');
        END IF;

        IF v_prior >= v_set.max_rewards_per_referrer_total THEN
          v_reasons := array_append(v_reasons, 'referrer_lifetime_limit');
        END IF;

        IF v_set.monthly_reward_budget IS NOT NULL AND NEW.reward_amount IS NOT NULL THEN
          SELECT COALESCE(sum(reward_amount), 0) INTO v_month_total
          FROM referral_conversions
          WHERE user_id = NEW.user_id
            AND id <> NEW.id
            AND status IN ('converted', 'rewarded')
            AND (hold_resolution IS DISTINCT FROM 'rejected')
            AND converted_at >= date_trunc('month', now());
          IF v_month_total + NEW.reward_amount > v_set.monthly_reward_budget THEN
            v_reasons := array_append(v_reasons, 'monthly_budget');
          END IF;
        END IF;
      END IF;

      IF cardinality(v_reasons) > 0 THEN
        NEW.held_at := now();
        NEW.hold_reasons := v_reasons;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- (the trigger trg_referral_conversions_before_write from 20270412000000 already points at this function name)

-- 5) Booking-time attribution -------------------------------------------------------------------------------
-- A customer created (or tagged) with referred_by_code gets a 'pending' conversion right away, so the referral
-- is visible from the booking, not only after the first invoice is paid. First touch wins: a customer who
-- already has a conversion in this account is never attributed to a second code.
CREATE OR REPLACE FUNCTION public.referral_attribute_customer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code_id uuid;
BEGIN
  IF NEW.referred_by_code IS NULL OR btrim(NEW.referred_by_code) = '' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.referred_by_code IS NOT DISTINCT FROM OLD.referred_by_code THEN
    RETURN NEW;
  END IF;

  SELECT id INTO v_code_id FROM referral_codes WHERE code = NEW.referred_by_code AND user_id = NEW.user_id;
  IF v_code_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF EXISTS (SELECT 1 FROM referral_conversions WHERE user_id = NEW.user_id AND referred_customer_id = NEW.id) THEN
    RETURN NEW;
  END IF;

  INSERT INTO referral_conversions (referral_code_id, user_id, referred_customer_id, status)
  VALUES (v_code_id, NEW.user_id, NEW.id, 'pending')
  ON CONFLICT (referral_code_id, referred_customer_id) WHERE referred_customer_id IS NOT NULL DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_referral_attribute_customer ON customers;
CREATE TRIGGER trg_referral_attribute_customer
  AFTER INSERT OR UPDATE OF referred_by_code ON customers
  FOR EACH ROW EXECUTE FUNCTION public.referral_attribute_customer();

-- The referred customer's first job becomes the attributed booking.
CREATE OR REPLACE FUNCTION public.referral_attribute_job()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev text := coalesce(current_setting('vireek.referral_rpc', true), '');
BEGIN
  IF NEW.customer_id IS NULL THEN
    RETURN NEW;
  END IF;
  PERFORM set_config('vireek.referral_rpc', 'on', true);
  UPDATE referral_conversions
  SET attributed_job_id = NEW.id, attributed_at = now()
  WHERE user_id = NEW.user_id
    AND referred_customer_id = NEW.customer_id
    AND attributed_job_id IS NULL;
  PERFORM set_config('vireek.referral_rpc', v_prev, true);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_referral_attribute_job ON jobs;
CREATE TRIGGER trg_referral_attribute_job
  AFTER INSERT ON jobs
  FOR EACH ROW EXECUTE FUNCTION public.referral_attribute_job();

-- 6) Payouts refuse held / rejected conversions -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_referral_payouts(
  p_conversion_ids uuid[],
  p_method text,
  p_note text DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_count integer;
  v_expected integer;
BEGIN
  IF NOT public.identity_is_manager() THEN
    RAISE EXCEPTION 'Only account managers can record payouts.' USING ERRCODE = '42501';
  END IF;
  IF p_conversion_ids IS NULL OR cardinality(p_conversion_ids) = 0 OR cardinality(p_conversion_ids) > 100 THEN
    RAISE EXCEPTION 'Choose between 1 and 100 referrals.' USING ERRCODE = '22023';
  END IF;
  IF p_method NOT IN ('account_credit', 'cash', 'check', 'bank_transfer', 'gift_card', 'invoice_discount', 'other') THEN
    RAISE EXCEPTION 'Choose a payout method.' USING ERRCODE = '22023';
  END IF;

  SELECT count(DISTINCT x) INTO v_expected FROM unnest(p_conversion_ids) AS x;
  PERFORM set_config('vireek.referral_rpc', 'on', true);

  WITH eligible AS (
    SELECT cv.id, cv.referral_code_id, cv.reward_type, cv.reward_value, cv.reward_amount
    FROM referral_conversions cv
    WHERE cv.id = ANY (p_conversion_ids)
      AND cv.user_id = v_owner
      AND cv.status = 'converted'
      AND cv.reward_type IS NOT NULL
      AND (cv.held_at IS NULL OR cv.hold_resolution = 'released')
    FOR UPDATE
  ), ins AS (
    INSERT INTO referral_payouts (user_id, referral_code_id, conversion_id, reward_type, reward_value, amount, method, note)
    SELECT v_owner, e.referral_code_id, e.id, e.reward_type, e.reward_value, e.reward_amount,
           p_method, NULLIF(btrim(coalesce(p_note, '')), '')
    FROM eligible e
    RETURNING conversion_id
  ), upd AS (
    UPDATE referral_conversions cv
    SET status = 'rewarded', rewarded_at = now()
    FROM ins
    WHERE cv.id = ins.conversion_id
    RETURNING cv.id
  )
  SELECT count(*) INTO v_count FROM upd;

  IF v_count <> v_expected THEN
    RAISE EXCEPTION 'Some of these referrals cannot be paid (already paid, not converted yet, no reward set, or held for review).'
      USING ERRCODE = '22023';
  END IF;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.record_referral_payouts(uuid[], text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_referral_payouts(uuid[], text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.resolve_referral_hold(
  p_conversion_id uuid,
  p_action text,
  p_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_id uuid;
BEGIN
  IF NOT public.identity_is_manager() THEN
    RAISE EXCEPTION 'Only account managers can review held referrals.' USING ERRCODE = '42501';
  END IF;
  IF p_action NOT IN ('release', 'reject') THEN
    RAISE EXCEPTION 'Choose release or reject.' USING ERRCODE = '22023';
  END IF;
  IF p_note IS NOT NULL AND char_length(p_note) > 500 THEN
    RAISE EXCEPTION 'The note can have at most 500 characters.' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('vireek.referral_rpc', 'on', true);

  UPDATE referral_conversions
  SET hold_resolution = CASE p_action WHEN 'release' THEN 'released' ELSE 'rejected' END,
      hold_resolved_at = now(),
      hold_resolved_by = auth.uid(),
      hold_note = NULLIF(btrim(coalesce(p_note, '')), '')
  WHERE id = p_conversion_id
    AND user_id = v_owner
    AND held_at IS NOT NULL
    AND hold_resolution IS NULL
    AND status = 'converted'
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'This referral is not waiting for review (already reviewed, paid, or not found).' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_referral_hold(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_referral_hold(uuid, text, text) TO authenticated;

-- 7) Read model: new columns are appended, existing ones keep their position ------------------------------------
CREATE OR REPLACE VIEW referral_conversion_details WITH (security_invoker = true) AS
SELECT
  cv.id,
  cv.user_id,
  cv.referral_code_id,
  rc.code,
  rc.customer_id AS referrer_customer_id,
  rcust.name AS referrer_name,
  cv.referred_customer_id,
  refd.name AS referred_name,
  cv.status,
  cv.created_at,
  cv.converted_at,
  cv.rewarded_at,
  cv.reward_type,
  cv.reward_value,
  cv.reward_amount,
  cv.qualifying_amount,
  cv.rule_id,
  rp.id AS payout_id,
  rp.method AS payout_method,
  rp.paid_at AS payout_paid_at,
  cv.attributed_job_id,
  cv.held_at,
  cv.hold_reasons,
  cv.hold_resolution,
  cv.hold_note
FROM referral_conversions cv
JOIN referral_codes rc ON rc.id = cv.referral_code_id
LEFT JOIN customers rcust ON rcust.id = rc.customer_id
LEFT JOIN customers refd ON refd.id = cv.referred_customer_id
LEFT JOIN referral_payouts rp ON rp.conversion_id = cv.id AND rp.voided_at IS NULL;

GRANT SELECT ON referral_conversion_details TO authenticated;

-- 8) Homeowner ledger -----------------------------------------------------------------------------------------
-- Authenticated by the customer's portal token (same trust model as get_customer_portal_bundle). Shows only the
-- homeowner's own rewards. Friends are masked ("Sam P."), hold reasons are never exposed.
CREATE OR REPLACE FUNCTION public.get_customer_referral_ledger(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer customers%ROWTYPE;
  v_enabled boolean;
  v_code referral_codes%ROWTYPE;
  v_entries jsonb;
  v_totals jsonb;
BEGIN
  IF p_token IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_customer FROM customers WHERE portal_token = p_token;
  IF v_customer.id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(bp.allow_customer_portal, false) INTO v_enabled
  FROM business_profile bp WHERE bp.user_id = v_customer.user_id;
  IF NOT COALESCE(v_enabled, false) THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_code FROM referral_codes WHERE customer_id = v_customer.id AND user_id = v_customer.user_id LIMIT 1;
  IF v_code.id IS NULL THEN
    RETURN jsonb_build_object('code', NULL, 'entries', '[]'::jsonb, 'totals', jsonb_build_object('paid', 0, 'pending', 0, 'under_review', 0, 'friends', 0));
  END IF;

  SELECT COALESCE(jsonb_agg(s.e ORDER BY s.sort_at DESC), '[]'::jsonb) INTO v_entries
  FROM (
    SELECT
      jsonb_build_object(
        'id', cv.id,
        'friend', public.referral_mask_name(refd.name),
        'state', CASE
          WHEN cv.status = 'rewarded' THEN 'paid'
          WHEN cv.status = 'pending' THEN 'signed_up'
          WHEN cv.held_at IS NOT NULL AND cv.hold_resolution = 'rejected' THEN 'declined'
          WHEN cv.held_at IS NOT NULL AND cv.hold_resolution IS NULL THEN 'under_review'
          WHEN cv.reward_type IS NULL THEN 'signed_up'
          ELSE 'earned' END,
        'reward_type', cv.reward_type,
        'reward_value', cv.reward_value,
        'reward_amount', cv.reward_amount,
        'method', rp.method,
        'date', COALESCE(cv.rewarded_at, cv.converted_at, cv.created_at)
      ) AS e,
      COALESCE(cv.rewarded_at, cv.converted_at, cv.created_at) AS sort_at
    FROM referral_conversions cv
    LEFT JOIN customers refd ON refd.id = cv.referred_customer_id
    LEFT JOIN referral_payouts rp ON rp.conversion_id = cv.id AND rp.voided_at IS NULL
    WHERE cv.referral_code_id = v_code.id AND cv.user_id = v_customer.user_id
    ORDER BY sort_at DESC
    LIMIT 50
  ) s;

  SELECT jsonb_build_object(
    'friends', count(*),
    'paid', COALESCE(sum(cv.reward_amount) FILTER (WHERE cv.status = 'rewarded'), 0),
    'pending', COALESCE(sum(cv.reward_amount) FILTER (
      WHERE cv.status = 'converted' AND (cv.held_at IS NULL OR cv.hold_resolution = 'released')), 0),
    'under_review', count(*) FILTER (WHERE cv.status = 'converted' AND cv.held_at IS NOT NULL AND cv.hold_resolution IS NULL)
  ) INTO v_totals
  FROM referral_conversions cv
  WHERE cv.referral_code_id = v_code.id AND cv.user_id = v_customer.user_id;

  RETURN jsonb_build_object(
    'code', v_code.code,
    'reward_type', v_code.reward_type,
    'reward_value', v_code.reward_value,
    'clicks', v_code.clicks,
    'entries', v_entries,
    'totals', v_totals
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_customer_referral_ledger(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_customer_referral_ledger(uuid) TO anon, authenticated;

/*
  ROLLBACK (manual, in this order; data written by the new columns is lost, rewards already paid are untouched):
    DROP FUNCTION IF EXISTS public.get_customer_referral_ledger(uuid);
    DROP FUNCTION IF EXISTS public.resolve_referral_hold(uuid, text, text);
    DROP TRIGGER IF EXISTS trg_referral_attribute_job ON jobs;
    DROP TRIGGER IF EXISTS trg_referral_attribute_customer ON customers;
    DROP FUNCTION IF EXISTS public.referral_attribute_job();
    DROP FUNCTION IF EXISTS public.referral_attribute_customer();
    -- then re-run 20270412000000_referral_program.sql sections 2-4 to restore the previous function bodies and view,
    -- convert any gift_card rows first (UPDATE ... SET reward_type = 'credit'), then drop the *_gift_check constraints.
    DROP TABLE IF EXISTS referral_program_settings;
*/
