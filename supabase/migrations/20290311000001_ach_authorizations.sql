/*
  # ACH authorization evidence (Reg E / NACHA) for payment plans

  ## What this adds
  - ach_authorizations         one immutable evidence row per consent: exact text shown, version, SHA-256 of the text,
                               timestamp, IP, user agent, schedule snapshot, and (once the customer finishes Stripe
                               Checkout) the bank account + Stripe mandate it was bound to.
  - ach_authorization_events   append-only log (consent, bind, notice copy, revoke).
  - Revocation                 customer link (hashed token), staff-recorded request (phone / email / in person),
                               bank dispute/return, plan canceled/completed. Revoking stops future debits at once.
  - ach_debit_authorized()     the gate chargeInstallment() calls before every off-session bank debit (fail closed).

  ## Security model
  - Clients can only READ, through RLS (account owner / can_view_billing) and COLUMN grants: the revocation token hash
    is never selectable. Every write goes through the RPCs below (service role) or revoke_plan_ach_authorization() (staff).
  - Evidence columns are immutable (trigger); status transitions are one-way; revoked_* / bound_* cannot be rewritten.
  - No DELETE path for clients. TODO(counsel): decide how retention interacts with account-deletion requests.

  ## Requires (already in your project)
  get_account_owner_id(), update_updated_at(), can_manage_payment_plans(), log_plan_event(), notify_plan_owner(),
  payment_plans, payment_plan_installments, bank_payment_methods, bank_payment_attempts (pay_by_bank migration).

  ## Rollback (manual; evidence is destroyed, so export first)
    DROP TRIGGER IF EXISTS trg_ach_auth_on_plan_end ON payment_plans;
    DROP TRIGGER IF EXISTS trg_ach_auth_on_bank_method ON bank_payment_methods;
    DROP TRIGGER IF EXISTS trg_ach_auth_on_bank_attempt ON bank_payment_attempts;
    DROP TABLE IF EXISTS ach_authorization_events, ach_authorizations CASCADE;
    -- then DROP FUNCTION for every public.*ach_authoriz* / public._ach_* function created below.
*/

-- =============================================================
-- 1. RETENTION CONSTANT
-- =============================================================
-- TODO(counsel): confirm the retention period that applies to your ODFI agreement / NACHA Rules (commonly 2 years
-- after the authorization is revoked or terminated). Change ONLY here.
CREATE OR REPLACE FUNCTION public.ach_authorization_retention_days()
RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 730 $$;

-- =============================================================
-- 2. TABLES
-- =============================================================
CREATE TABLE IF NOT EXISTS ach_authorizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  plan_id uuid REFERENCES payment_plans(id) ON DELETE SET NULL,
  installment_id uuid REFERENCES payment_plan_installments(id) ON DELETE SET NULL,
  authorization_type text NOT NULL CHECK (authorization_type IN ('recurring', 'single')),
  customer_name text NOT NULL CHECK (char_length(customer_name) BETWEEN 1 AND 200),
  customer_email text CHECK (customer_email IS NULL OR char_length(customer_email) <= 320),
  customer_phone text CHECK (customer_phone IS NULL OR char_length(customer_phone) <= 40),
  text_version text NOT NULL CHECK (char_length(text_version) BETWEEN 1 AND 64),
  text_body text NOT NULL CHECK (char_length(text_body) BETWEEN 1 AND 20000),
  text_sha256 text NOT NULL CHECK (text_sha256 ~ '^[0-9a-f]{64}$'),
  terms_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (octet_length(terms_snapshot::text) <= 8192),
  consent_method text NOT NULL DEFAULT 'web_checkbox' CHECK (consent_method IN ('web_checkbox')),
  consented_at timestamptz NOT NULL DEFAULT now(),
  consent_ip text CHECK (consent_ip IS NULL OR char_length(consent_ip) <= 64),
  consent_user_agent text CHECK (consent_user_agent IS NULL OR char_length(consent_user_agent) <= 512),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'revoked', 'superseded', 'void')),
  stripe_payment_method_id text CHECK (stripe_payment_method_id IS NULL OR stripe_payment_method_id ~ '^pm_[A-Za-z0-9_]+$'),
  stripe_mandate_id text CHECK (stripe_mandate_id IS NULL OR char_length(stripe_mandate_id) <= 100),
  mandate_acceptance jsonb CHECK (mandate_acceptance IS NULL OR octet_length(mandate_acceptance::text) <= 4096),
  bank_name text CHECK (bank_name IS NULL OR char_length(bank_name) <= 100),
  account_last4 text CHECK (account_last4 IS NULL OR account_last4 ~ '^[0-9]{4}$'),
  bound_at timestamptz,
  copy_sent_at timestamptz,
  copy_channel text CHECK (copy_channel IS NULL OR copy_channel IN ('email', 'sms', 'email_sms')),
  revocation_token_hash text UNIQUE CHECK (revocation_token_hash IS NULL OR revocation_token_hash ~ '^[0-9a-f]{64}$'),
  revoked_at timestamptz,
  revoked_by text CHECK (revoked_by IS NULL OR revoked_by IN ('customer', 'merchant', 'bank', 'system')),
  revocation_channel text CHECK (revocation_channel IS NULL OR revocation_channel IN ('link', 'phone', 'email', 'in_person', 'bank_return', 'dispute', 'other')),
  revocation_reason text CHECK (revocation_reason IS NULL OR char_length(revocation_reason) <= 500),
  revocation_ip text CHECK (revocation_ip IS NULL OR char_length(revocation_ip) <= 64),
  void_reason text CHECK (void_reason IS NULL OR char_length(void_reason) <= 200),
  retain_until date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ach_auth_revoked_has_stamp CHECK (status <> 'revoked' OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL)),
  CONSTRAINT ach_auth_active_is_bound CHECK (status <> 'active' OR (stripe_payment_method_id IS NOT NULL AND bound_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_ach_auth_plan ON ach_authorizations(plan_id, created_at DESC) WHERE plan_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ach_auth_user ON ach_authorizations(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ach_auth_pm ON ach_authorizations(user_id, stripe_payment_method_id)
  WHERE status IN ('pending', 'active') AND stripe_payment_method_id IS NOT NULL;
-- At most one live recurring authorization per plan.
CREATE UNIQUE INDEX IF NOT EXISTS uq_ach_auth_one_active_recurring ON ach_authorizations(plan_id)
  WHERE status = 'active' AND authorization_type = 'recurring' AND plan_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS ach_authorization_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  authorization_id uuid NOT NULL REFERENCES ach_authorizations(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (char_length(type) BETWEEN 1 AND 64),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (octet_length(detail::text) <= 2048),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ach_auth_events ON ach_authorization_events(authorization_id, created_at DESC);

DROP TRIGGER IF EXISTS trigger_ach_auth_updated_at ON ach_authorizations;
CREATE TRIGGER trigger_ach_auth_updated_at BEFORE UPDATE ON ach_authorizations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- =============================================================
-- 3. INTEGRITY GUARD (evidence is immutable, transitions are one-way)
-- =============================================================
CREATE OR REPLACE FUNCTION public._ach_auth_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (NEW.user_id, NEW.authorization_type, NEW.customer_name, NEW.text_version, NEW.text_body, NEW.text_sha256,
      NEW.terms_snapshot, NEW.consent_method, NEW.consented_at, NEW.consent_ip, NEW.consent_user_agent, NEW.created_at)
     IS DISTINCT FROM
     (OLD.user_id, OLD.authorization_type, OLD.customer_name, OLD.text_version, OLD.text_body, OLD.text_sha256,
      OLD.terms_snapshot, OLD.consent_method, OLD.consented_at, OLD.consent_ip, OLD.consent_user_agent, OLD.created_at) THEN
    RAISE EXCEPTION 'ACH authorization evidence is immutable' USING ERRCODE = '42501';
  END IF;
  IF OLD.status IN ('revoked', 'superseded', 'void') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'A % authorization cannot change status', OLD.status USING ERRCODE = '22023';
  END IF;
  IF OLD.status = 'active' AND NEW.status NOT IN ('active', 'revoked', 'superseded') THEN
    RAISE EXCEPTION 'An active authorization can only be revoked or superseded' USING ERRCODE = '22023';
  END IF;
  IF OLD.stripe_payment_method_id IS NOT NULL AND NEW.stripe_payment_method_id IS DISTINCT FROM OLD.stripe_payment_method_id THEN
    RAISE EXCEPTION 'The bound bank account cannot change' USING ERRCODE = '42501';
  END IF;
  IF OLD.revoked_at IS NOT NULL AND (NEW.revoked_at IS DISTINCT FROM OLD.revoked_at OR NEW.revoked_by IS DISTINCT FROM OLD.revoked_by) THEN
    RAISE EXCEPTION 'Revocation details cannot be rewritten' USING ERRCODE = '42501';
  END IF;
  IF NEW.status = 'revoked' AND NEW.retain_until IS NULL THEN
    NEW.retain_until := COALESCE(NEW.revoked_at, now())::date + public.ach_authorization_retention_days();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_ach_auth_guard ON ach_authorizations;
CREATE TRIGGER trg_ach_auth_guard BEFORE UPDATE ON ach_authorizations
  FOR EACH ROW EXECUTE FUNCTION public._ach_auth_guard();

-- =============================================================
-- 4. RLS + COLUMN GRANTS — read-only for clients, token hash hidden
-- =============================================================
ALTER TABLE ach_authorizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE ach_authorization_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_ach_authorizations" ON ach_authorizations;
CREATE POLICY "select_own_ach_authorizations" ON ach_authorizations FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.can_manage_payment_plans());
DROP POLICY IF EXISTS "select_own_ach_authorization_events" ON ach_authorization_events;
CREATE POLICY "select_own_ach_authorization_events" ON ach_authorization_events FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.can_manage_payment_plans());

REVOKE ALL ON ach_authorizations FROM anon, authenticated;
REVOKE ALL ON ach_authorization_events FROM anon, authenticated;
GRANT SELECT (id, user_id, plan_id, installment_id, authorization_type, customer_name, text_version, text_body, text_sha256,
              consent_method, consented_at, consent_ip, consent_user_agent, status, stripe_mandate_id, bank_name, account_last4,
              bound_at, copy_sent_at, copy_channel, revoked_at, revoked_by, revocation_channel, revocation_reason,
              revocation_ip, void_reason, terms_snapshot, mandate_acceptance, retain_until, created_at, updated_at)
  ON ach_authorizations TO authenticated;
GRANT SELECT ON ach_authorization_events TO authenticated;

-- =============================================================
-- 5. INTERNAL: apply a revocation (single source of truth)
-- =============================================================
CREATE OR REPLACE FUNCTION public._ach_apply_revocation(p_auth uuid, p_by text, p_channel text, p_reason text, p_ip text DEFAULT NULL, p_notify boolean DEFAULT true)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_a ach_authorizations%ROWTYPE; v_name text;
BEGIN
  SELECT * INTO v_a FROM ach_authorizations WHERE id = p_auth FOR UPDATE;
  IF NOT FOUND OR v_a.status NOT IN ('pending', 'active') THEN RETURN false; END IF;

  UPDATE ach_authorizations SET status = 'revoked', revoked_at = now(), revoked_by = p_by, revocation_channel = p_channel,
    revocation_reason = left(p_reason, 500), revocation_ip = left(p_ip, 64)
  WHERE id = p_auth;
  INSERT INTO ach_authorization_events (user_id, authorization_id, type, detail)
  VALUES (v_a.user_id, p_auth, 'revoked', jsonb_build_object('by', p_by, 'channel', p_channel));

  IF v_a.authorization_type = 'recurring' AND v_a.plan_id IS NOT NULL AND v_a.stripe_payment_method_id IS NOT NULL THEN
    -- Stop future debits NOW: the charge routines require a saved method on the plan.
    UPDATE payment_plans SET stripe_payment_method_id = NULL, payment_rail = 'card'
    WHERE id = v_a.plan_id AND stripe_payment_method_id = v_a.stripe_payment_method_id;
  END IF;
  IF v_a.stripe_payment_method_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM ach_authorizations o WHERE o.id <> p_auth AND o.user_id = v_a.user_id
      AND o.stripe_payment_method_id = v_a.stripe_payment_method_id AND o.status = 'active'
  ) THEN
    UPDATE bank_payment_methods SET status = 'revoked', status_reason = left(COALESCE(NULLIF(p_reason, ''), 'authorization revoked'), 200)
    WHERE user_id = v_a.user_id AND stripe_payment_method_id = v_a.stripe_payment_method_id AND status = 'active';
  END IF;

  IF v_a.plan_id IS NOT NULL THEN
    PERFORM public.log_plan_event(v_a.plan_id, NULL, 'ach_authorization_revoked', jsonb_build_object('by', p_by, 'channel', p_channel));
    IF p_notify THEN
      SELECT customer_name INTO v_name FROM payment_plans WHERE id = v_a.plan_id;
      PERFORM public.notify_plan_owner(v_a.user_id, v_a.plan_id, 'Bank debit authorization revoked',
        format('%s''s bank debit authorization was revoked (%s). No further bank debits will be attempted; ask for a new payment method.',
               COALESCE(v_name, v_a.customer_name), p_channel));
    END IF;
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public._ach_apply_revocation(uuid, text, text, text, text, boolean) FROM PUBLIC, anon, authenticated;

-- =============================================================
-- 6. SERVICE-ROLE RPCs (payment-plan-pay / payment-plan-webhook / charge routine)
-- =============================================================
-- p = { plan_id, installment_id?, authorization_type, text_version, text_body, text_sha256, terms_snapshot?,
--       consent_ip?, consent_user_agent?, revocation_token_hash }
-- user_id and customer details come from the plan row, never from the caller.
CREATE OR REPLACE FUNCTION public.record_ach_authorization(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_plan payment_plans%ROWTYPE;
  v_inst uuid := NULLIF(p ->> 'installment_id', '')::uuid;
  v_type text := p ->> 'authorization_type';
  v_text text := p ->> 'text_body';
  v_sha text := lower(COALESCE(p ->> 'text_sha256', ''));
  v_ver text := btrim(COALESCE(p ->> 'text_version', ''));
  v_hash text := lower(COALESCE(p ->> 'revocation_token_hash', ''));
  v_existing uuid; v_id uuid;
BEGIN
  SELECT * INTO v_plan FROM payment_plans WHERE id = NULLIF(p ->> 'plan_id', '')::uuid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plan not found' USING ERRCODE = 'P0002'; END IF;
  IF v_plan.status NOT IN ('draft', 'pending_authorization', 'active', 'paused') THEN RAISE EXCEPTION 'Plan is closed' USING ERRCODE = '22023'; END IF;
  IF v_type NOT IN ('recurring', 'single') THEN RAISE EXCEPTION 'Invalid authorization type' USING ERRCODE = '22023'; END IF;
  IF v_text IS NULL OR char_length(v_text) NOT BETWEEN 1 AND 20000 OR v_ver = '' THEN RAISE EXCEPTION 'Authorization text and version are required' USING ERRCODE = '22023'; END IF;
  IF v_sha <> encode(sha256(convert_to(v_text, 'UTF8')), 'hex') THEN RAISE EXCEPTION 'Authorization text hash mismatch' USING ERRCODE = '22023'; END IF;
  IF v_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invalid revocation token hash' USING ERRCODE = '22023'; END IF;
  IF v_inst IS NOT NULL AND NOT EXISTS (SELECT 1 FROM payment_plan_installments WHERE id = v_inst AND plan_id = v_plan.id) THEN
    RAISE EXCEPTION 'Installment does not belong to this plan' USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('ach_auth:' || v_plan.id::text, 0));
  -- Double-click / retried POST within 10 minutes with the identical text = the same consent.
  SELECT id INTO v_existing FROM ach_authorizations
  WHERE plan_id = v_plan.id AND installment_id IS NOT DISTINCT FROM v_inst AND text_sha256 = v_sha AND authorization_type = v_type
    AND status = 'pending' AND created_at > now() - interval '10 minutes'
  ORDER BY created_at DESC LIMIT 1;
  IF FOUND THEN RETURN jsonb_build_object('id', v_existing, 'created', false); END IF;

  INSERT INTO ach_authorizations (
    user_id, plan_id, installment_id, authorization_type, customer_name, customer_email, customer_phone,
    text_version, text_body, text_sha256, terms_snapshot, consent_ip, consent_user_agent, revocation_token_hash
  ) VALUES (
    v_plan.user_id, v_plan.id, v_inst, v_type, v_plan.customer_name, v_plan.customer_email, v_plan.customer_phone,
    v_ver, v_text, v_sha, COALESCE(p -> 'terms_snapshot', '{}'::jsonb), left(NULLIF(btrim(p ->> 'consent_ip'), ''), 64),
    left(NULLIF(btrim(p ->> 'consent_user_agent'), ''), 512), v_hash
  ) RETURNING id INTO v_id;

  INSERT INTO ach_authorization_events (user_id, authorization_id, type, detail)
  VALUES (v_plan.user_id, v_id, 'consent_recorded', jsonb_build_object('version', v_ver, 'type', v_type));
  PERFORM public.log_plan_event(v_plan.id, v_inst, 'ach_authorization_consented', jsonb_build_object('version', v_ver, 'type', v_type));
  RETURN jsonb_build_object('id', v_id, 'created', true);
END $$;
REVOKE ALL ON FUNCTION public.record_ach_authorization(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_ach_authorization(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.mark_ach_authorization_copy_sent(p_id uuid, p_channel text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_channel NOT IN ('email', 'sms', 'email_sms') THEN RAISE EXCEPTION 'Invalid channel' USING ERRCODE = '22023'; END IF;
  UPDATE ach_authorizations SET copy_sent_at = now(), copy_channel = p_channel WHERE id = p_id AND copy_sent_at IS NULL;
  IF FOUND THEN
    INSERT INTO ach_authorization_events (user_id, authorization_id, type, detail)
    SELECT user_id, id, 'copy_sent', jsonb_build_object('channel', p_channel) FROM ach_authorizations WHERE id = p_id;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.mark_ach_authorization_copy_sent(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_ach_authorization_copy_sent(uuid, text) TO service_role;

-- Binds a pending consent to the bank account the customer actually used. Returns:
--   'bound' | 'noop' (already bound to this account) | 'rejected' (revoked / void / superseded) | 'not_found'
CREATE OR REPLACE FUNCTION public.bind_ach_authorization(
  p_authorization_id uuid, p_pm text, p_mandate text, p_acceptance jsonb, p_bank_name text, p_last4 text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_a ach_authorizations%ROWTYPE;
BEGIN
  IF p_pm IS NULL OR p_pm !~ '^pm_[A-Za-z0-9_]+$' THEN RAISE EXCEPTION 'Invalid payment method' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_a FROM ach_authorizations WHERE id = p_authorization_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_a.status = 'active' AND v_a.stripe_payment_method_id = p_pm THEN RETURN 'noop'; END IF;
  IF v_a.status <> 'pending' THEN RETURN 'rejected'; END IF;

  IF v_a.authorization_type = 'recurring' AND v_a.plan_id IS NOT NULL THEN
    UPDATE ach_authorizations SET status = 'superseded'
    WHERE plan_id = v_a.plan_id AND id <> v_a.id AND status = 'active' AND authorization_type = 'recurring';
  END IF;
  UPDATE ach_authorizations SET status = 'active', stripe_payment_method_id = p_pm, stripe_mandate_id = left(p_mandate, 100),
    mandate_acceptance = CASE WHEN p_acceptance IS NULL THEN NULL ELSE p_acceptance END,
    bank_name = left(p_bank_name, 100), account_last4 = CASE WHEN p_last4 ~ '^[0-9]{4}$' THEN p_last4 END, bound_at = now()
  WHERE id = v_a.id;
  INSERT INTO ach_authorization_events (user_id, authorization_id, type, detail)
  VALUES (v_a.user_id, v_a.id, 'bound', jsonb_build_object('mandate', left(p_mandate, 100), 'last4', CASE WHEN p_last4 ~ '^[0-9]{4}$' THEN p_last4 END));
  IF v_a.plan_id IS NOT NULL THEN
    PERFORM public.log_plan_event(v_a.plan_id, v_a.installment_id, 'ach_authorization_bound', jsonb_build_object('last4', CASE WHEN p_last4 ~ '^[0-9]{4}$' THEN p_last4 END));
  END IF;
  RETURN 'bound';
END $$;
REVOKE ALL ON FUNCTION public.bind_ach_authorization(uuid, text, text, jsonb, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bind_ach_authorization(uuid, text, text, jsonb, text, text) TO service_role;

-- The customer chose a card (or abandoned): the consent was never used for a bank debit.
CREATE OR REPLACE FUNCTION public.void_ach_authorization(p_id uuid, p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_a ach_authorizations%ROWTYPE;
BEGIN
  UPDATE ach_authorizations SET status = 'void', void_reason = left(p_reason, 200) WHERE id = p_id AND status = 'pending' RETURNING * INTO v_a;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO ach_authorization_events (user_id, authorization_id, type, detail)
  VALUES (v_a.user_id, v_a.id, 'voided', jsonb_build_object('reason', left(p_reason, 200)));
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.void_ach_authorization(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.void_ach_authorization(uuid, text) TO service_role;

-- Fail-closed gate used before every off-session bank debit.
CREATE OR REPLACE FUNCTION public.ach_debit_authorized(p_plan_id uuid, p_pm text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_pm IS NOT NULL AND EXISTS (
    SELECT 1 FROM ach_authorizations a JOIN payment_plans pl ON pl.id = a.plan_id
    WHERE a.plan_id = p_plan_id AND a.status = 'active' AND a.authorization_type = 'recurring'
      AND a.stripe_payment_method_id = p_pm AND pl.stripe_payment_method_id = p_pm
  );
$$;
REVOKE ALL ON FUNCTION public.ach_debit_authorized(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ach_debit_authorized(uuid, text) TO service_role;

-- Public revocation page: look up by the SHA-256 of the emailed token. Returns only what the page needs.
CREATE OR REPLACE FUNCTION public.get_ach_authorization_for_revocation(p_token_hash text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT jsonb_build_object('status', a.status, 'authorization_type', a.authorization_type, 'customer_name', a.customer_name,
      'bank_name', a.bank_name, 'account_last4', a.account_last4, 'consented_at', a.consented_at, 'revoked_at', a.revoked_at,
      'text_body', a.text_body, 'text_version', a.text_version,
      'merchant_name', COALESCE(NULLIF(btrim(pr.company_name), ''), 'the business'))
    FROM ach_authorizations a JOIN profiles pr ON pr.id = a.user_id
    WHERE a.revocation_token_hash = p_token_hash AND p_token_hash ~ '^[0-9a-f]{64}$'
  ), 'null'::jsonb);
$$;
REVOKE ALL ON FUNCTION public.get_ach_authorization_for_revocation(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_ach_authorization_for_revocation(text) TO service_role;

-- Customer revokes through the link. Returns 'revoked' | 'already' | 'not_found'.
CREATE OR REPLACE FUNCTION public.revoke_ach_authorization_by_token(p_token_hash text, p_ip text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_status text;
BEGIN
  IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN RETURN 'not_found'; END IF;
  SELECT id, status INTO v_id, v_status FROM ach_authorizations WHERE revocation_token_hash = p_token_hash;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_status IN ('revoked', 'superseded', 'void') THEN RETURN 'already'; END IF;
  IF public._ach_apply_revocation(v_id, 'customer', 'link', 'Customer revoked through the authorization link', p_ip, true) THEN RETURN 'revoked'; END IF;
  RETURN 'already';
END $$;
REVOKE ALL ON FUNCTION public.revoke_ach_authorization_by_token(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_ach_authorization_by_token(text, text) TO service_role;

-- Everything the revocation notice needs (plan contact + merchant) without a second round trip.
CREATE OR REPLACE FUNCTION public.get_ach_revocation_contact(p_token_hash text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((
    SELECT jsonb_build_object('user_id', a.user_id, 'customer_name', a.customer_name, 'customer_email', a.customer_email,
      'customer_phone', a.customer_phone, 'account_last4', a.account_last4,
      'merchant_name', COALESCE(NULLIF(btrim(pr.company_name), ''), 'the business'))
    FROM ach_authorizations a JOIN profiles pr ON pr.id = a.user_id
    WHERE a.revocation_token_hash = p_token_hash AND p_token_hash ~ '^[0-9a-f]{64}$'
  ), 'null'::jsonb);
$$;
REVOKE ALL ON FUNCTION public.get_ach_revocation_contact(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_ach_revocation_contact(text) TO service_role;

-- =============================================================
-- 7. STAFF RPC — record a revocation the customer made by phone / email / in person
-- =============================================================
CREATE OR REPLACE FUNCTION public.revoke_plan_ach_authorization(p_plan_id uuid, p_channel text, p_note text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public.get_account_owner_id(); r record; v_n integer := 0;
BEGIN
  IF v_owner IS NULL OR NOT public.can_manage_payment_plans() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501'; END IF;
  IF p_channel NOT IN ('phone', 'email', 'in_person', 'other') THEN RAISE EXCEPTION 'Invalid channel' USING ERRCODE = '22023'; END IF;
  PERFORM 1 FROM payment_plans WHERE id = p_plan_id AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plan not found' USING ERRCODE = 'P0002'; END IF;
  FOR r IN SELECT id FROM ach_authorizations WHERE plan_id = p_plan_id AND user_id = v_owner AND status IN ('pending', 'active') LOOP
    IF public._ach_apply_revocation(r.id, 'merchant', p_channel, COALESCE(NULLIF(btrim(p_note), ''), 'Revocation recorded by staff'), NULL, false) THEN v_n := v_n + 1; END IF;
  END LOOP;
  IF v_n = 0 THEN RAISE EXCEPTION 'No active bank debit authorization on this plan' USING ERRCODE = 'P0002'; END IF;
  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION public.revoke_plan_ach_authorization(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_plan_ach_authorization(uuid, text, text) TO authenticated;

-- =============================================================
-- 8. AUTOMATIC TERMINATION TRIGGERS
-- =============================================================
-- Plan canceled / completed: the authorization ends with it.
CREATE OR REPLACE FUNCTION public._ach_auth_on_plan_end()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM ach_authorizations WHERE plan_id = NEW.id AND status IN ('pending', 'active') LOOP
    PERFORM public._ach_apply_revocation(r.id, 'system', 'other', 'plan_' || NEW.status, NULL, false);
  END LOOP;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_ach_auth_on_plan_end ON payment_plans;
CREATE TRIGGER trg_ach_auth_on_plan_end AFTER UPDATE OF status ON payment_plans
  FOR EACH ROW WHEN (NEW.status IN ('canceled', 'completed') AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public._ach_auth_on_plan_end();

-- A bank account marked revoked / disputed by the pay-by-bank state machine.
CREATE OR REPLACE FUNCTION public._ach_auth_on_bank_method()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM ach_authorizations
           WHERE user_id = NEW.user_id AND stripe_payment_method_id = NEW.stripe_payment_method_id AND status IN ('pending', 'active') LOOP
    PERFORM public._ach_apply_revocation(r.id, 'bank', CASE WHEN NEW.status = 'disputed' THEN 'dispute' ELSE 'bank_return' END,
      COALESCE(NEW.status_reason, 'bank account ' || NEW.status), NULL, true);
  END LOOP;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_ach_auth_on_bank_method ON bank_payment_methods;
CREATE TRIGGER trg_ach_auth_on_bank_method AFTER UPDATE OF status ON bank_payment_methods
  FOR EACH ROW WHEN (NEW.status IN ('revoked', 'disputed') AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public._ach_auth_on_bank_method();

-- A debit disputed by the customer (e.g. "not authorized"): stop recurring debits on that mandate.
-- 'blocked' is deliberately NOT handled: it is reversible and says nothing about the customer's consent.
CREATE OR REPLACE FUNCTION public._ach_auth_on_bank_attempt()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM ach_authorizations
           WHERE user_id = NEW.user_id AND stripe_payment_method_id = NEW.provider_payment_method_id AND status IN ('pending', 'active') LOOP
    PERFORM public._ach_apply_revocation(r.id, 'bank', 'dispute', 'A bank debit on this account was disputed', NULL, true);
  END LOOP;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_ach_auth_on_bank_attempt ON bank_payment_attempts;
CREATE TRIGGER trg_ach_auth_on_bank_attempt AFTER UPDATE OF status ON bank_payment_attempts
  FOR EACH ROW WHEN (NEW.status = 'disputed' AND OLD.status IS DISTINCT FROM NEW.status AND NEW.provider_payment_method_id IS NOT NULL)
  EXECUTE FUNCTION public._ach_auth_on_bank_attempt();

COMMENT ON TABLE public.ach_authorizations IS
  'Reg E / NACHA authorization evidence for recurring ACH debits on payment plans. Immutable evidence columns; service-role writes only.';
