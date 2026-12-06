/*
  # 1099 reporting — payee records (W-9 fields), encrypted TINs, yearly aggregation, export audit

  ## Scope (NO filing automation)
  Vireek only prepares data: per-year totals of payments the account made to contractors/vendors/partners, W-9 details and
  TIN collection, an IRS-oriented CSV (built by the tax-1099-actions edge function) and an informational card/bank processing summary.
  Nothing is e-filed or sent to the IRS or to recipients.

  ## Payment sources (cash basis, by payment date)
  - ap_bill_payments (vendor bills)        — method 'card' is EXCLUDED from 1099-NEC/MISC totals (reported by the processor on 1099-K)
  - pay_run_items of paid pay_runs         — only employees with employment_type = '1099'
  - tax_manual_payments                    — partners / outside checks Vireek does not know about

  ## Security
  - TINs live ONLY in tax_payee_tins (AES-256-GCM ciphertext written by the edge function; no RLS policy, no grants for clients).
    tax_payees keeps tin_type + tin_last4 for display. Full TINs leave the database only inside the owner's audited export.
  - Clients are read-only on every table; all writes are RPCs scoped by get_account_owner_id() + can_manage_tax_1099().
  - Every TIN change and export is written to the append-only tax_1099_audit.

  ## Requires (already in your project)
  get_account_owner_id(), update_updated_at(), profiles, team_members, vendors, employees, pay_runs, pay_run_items,
  ap_bills, ap_bill_payments, payment_requests, payment_plans, payment_plan_installments.

  ## Rollback (destroys TIN ciphertext + audit; export first)
    DROP TABLE IF EXISTS tax_1099_audit, tax_manual_payments, tax_payee_tins, tax_1099_settings, tax_payees CASCADE;
    -- then DROP FUNCTION for every public.*tax_1099* / *tax_payee* / *tax_manual* function below.
*/

CREATE OR REPLACE FUNCTION public.can_manage_tax_1099()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM team_members tm
      WHERE tm.member_email = (SELECT email FROM auth.users WHERE id = auth.uid())
        AND tm.account_owner_id = public.get_account_owner_id()
        AND COALESCE((tm.permissions ->> 'can_view_billing')::boolean, false)
    );
$$;
GRANT EXECUTE ON FUNCTION public.can_manage_tax_1099() TO authenticated;

-- TODO(counsel): confirm the reporting threshold for each tax year. Owners can override per year (tax_1099_settings).
CREATE OR REPLACE FUNCTION public.tax_1099_default_threshold(p_year integer)
RETURNS bigint LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN p_year <= 2025 THEN 60000 ELSE 200000 END::bigint $$;

-- =============================================================
-- TABLES
-- =============================================================
CREATE TABLE IF NOT EXISTS tax_payees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('vendor', 'employee', 'manual')),
  vendor_id uuid REFERENCES vendors(id) ON DELETE SET NULL,
  employee_id uuid REFERENCES employees(id) ON DELETE SET NULL,
  legal_name text NOT NULL CHECK (char_length(btrim(legal_name)) BETWEEN 1 AND 200),
  business_name text CHECK (business_name IS NULL OR char_length(business_name) <= 200),
  tax_classification text NOT NULL DEFAULT 'unknown'
    CHECK (tax_classification IN ('unknown', 'individual', 'c_corp', 's_corp', 'partnership', 'trust_estate', 'llc_c', 'llc_s', 'llc_p', 'other')),
  report_1099 text NOT NULL DEFAULT 'auto' CHECK (report_1099 IN ('auto', 'always', 'never')),
  address_line1 text CHECK (address_line1 IS NULL OR char_length(address_line1) <= 200),
  address_line2 text CHECK (address_line2 IS NULL OR char_length(address_line2) <= 200),
  city text CHECK (city IS NULL OR char_length(city) <= 100),
  state text CHECK (state IS NULL OR state ~ '^[A-Z]{2}$'),
  postal_code text CHECK (postal_code IS NULL OR postal_code ~ '^[0-9]{5}(-[0-9]{4})?$'),
  email text CHECK (email IS NULL OR char_length(email) <= 320),
  tin_type text CHECK (tin_type IS NULL OR tin_type IN ('ssn', 'ein')),
  tin_last4 text CHECK (tin_last4 IS NULL OR tin_last4 ~ '^[0-9]{4}$'),
  w9_received_on date,
  backup_withholding boolean NOT NULL DEFAULT false,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_payees_tin_pair CHECK ((tin_type IS NULL) = (tin_last4 IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tax_payees_vendor ON tax_payees(user_id, vendor_id) WHERE vendor_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tax_payees_employee ON tax_payees(user_id, employee_id) WHERE employee_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tax_payees_user ON tax_payees(user_id, legal_name);

-- Ciphertext only. No policies and no client grants: reachable by the service role (edge function) alone.
CREATE TABLE IF NOT EXISTS tax_payee_tins (
  payee_id uuid PRIMARY KEY REFERENCES tax_payees(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  tin_encrypted text NOT NULL CHECK (char_length(tin_encrypted) BETWEEN 20 AND 400),
  key_version text NOT NULL DEFAULT 'v1',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tax_1099_settings (
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  tax_year integer NOT NULL CHECK (tax_year BETWEEN 2020 AND 2100),
  threshold_cents bigint NOT NULL CHECK (threshold_cents BETWEEN 0 AND 100000000),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tax_year)
);

CREATE TABLE IF NOT EXISTS tax_manual_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  payee_id uuid NOT NULL REFERENCES tax_payees(id) ON DELETE CASCADE,
  paid_on date NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0 AND amount_cents <= 100000000000),
  category text NOT NULL DEFAULT 'nonemployee_compensation' CHECK (category IN ('nonemployee_compensation', 'rents', 'other_income')),
  payment_method text NOT NULL DEFAULT 'check' CHECK (payment_method IN ('ach', 'check', 'cash', 'card', 'other')),
  note text CHECK (note IS NULL OR char_length(note) <= 300),
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tax_manual_payments ON tax_manual_payments(user_id, paid_on);

CREATE TABLE IF NOT EXISTS tax_1099_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  actor uuid,
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 64),
  payee_id uuid,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (octet_length(detail::text) <= 2048),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tax_1099_audit ON tax_1099_audit(user_id, created_at DESC);

DROP TRIGGER IF EXISTS trigger_tax_payees_updated_at ON tax_payees;
CREATE TRIGGER trigger_tax_payees_updated_at BEFORE UPDATE ON tax_payees FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- =============================================================
-- RLS — read-only for clients; ciphertext table fully closed
-- =============================================================
ALTER TABLE tax_payees ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_payee_tins ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_1099_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_manual_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE tax_1099_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_tax_payees" ON tax_payees;
CREATE POLICY "select_own_tax_payees" ON tax_payees FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.can_manage_tax_1099());
DROP POLICY IF EXISTS "select_own_tax_1099_settings" ON tax_1099_settings;
CREATE POLICY "select_own_tax_1099_settings" ON tax_1099_settings FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.can_manage_tax_1099());
DROP POLICY IF EXISTS "select_own_tax_manual_payments" ON tax_manual_payments;
CREATE POLICY "select_own_tax_manual_payments" ON tax_manual_payments FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.can_manage_tax_1099());
DROP POLICY IF EXISTS "select_own_tax_1099_audit" ON tax_1099_audit;
CREATE POLICY "select_own_tax_1099_audit" ON tax_1099_audit FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.can_manage_tax_1099());
-- tax_payee_tins: intentionally NO policy.

REVOKE ALL ON tax_payee_tins FROM anon, authenticated;
REVOKE ALL ON tax_payees, tax_1099_settings, tax_manual_payments, tax_1099_audit FROM anon, authenticated;
GRANT SELECT ON tax_payees, tax_1099_settings, tax_manual_payments, tax_1099_audit TO authenticated;
COMMENT ON TABLE public.tax_payee_tins IS 'AES-256-GCM encrypted TINs. Service role only: no RLS policies, no grants for anon/authenticated.';

-- =============================================================
-- INTERNAL
-- =============================================================
CREATE OR REPLACE FUNCTION public._tax_audit(p_owner uuid, p_actor uuid, p_action text, p_payee uuid, p_detail jsonb DEFAULT '{}')
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO tax_1099_audit (user_id, actor, action, payee_id, detail) VALUES (p_owner, p_actor, p_action, p_payee, COALESCE(p_detail, '{}'));
$$;
REVOKE ALL ON FUNCTION public._tax_audit(uuid, uuid, text, uuid, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._tax_assert_access()
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public.get_account_owner_id();
BEGIN
  IF v_owner IS NULL OR NOT public.can_manage_tax_1099() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501'; END IF;
  RETURN v_owner;
END $$;
REVOKE ALL ON FUNCTION public._tax_assert_access() FROM PUBLIC, anon, authenticated;

-- =============================================================
-- STAFF RPCs
-- =============================================================
-- Creates a payee row for every vendor and every 1099 payroll employee that has none. Idempotent.
CREATE OR REPLACE FUNCTION public.sync_tax_payees()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public._tax_assert_access(); v_a integer; v_b integer;
BEGIN
  INSERT INTO tax_payees (user_id, source, vendor_id, legal_name, email, address_line1)
  SELECT v_owner, 'vendor', v.id, left(btrim(v.name), 200), left(v.email, 320), NULL
  FROM vendors v WHERE v.user_id = v_owner AND btrim(COALESCE(v.name, '')) <> ''
  ON CONFLICT (user_id, vendor_id) WHERE vendor_id IS NOT NULL DO NOTHING;
  GET DIAGNOSTICS v_a = ROW_COUNT;
  INSERT INTO tax_payees (user_id, source, employee_id, legal_name, tax_classification)
  SELECT v_owner, 'employee', e.id, left(btrim(e.full_name), 200), 'individual'
  FROM employees e WHERE e.user_id = v_owner AND e.employment_type = '1099' AND btrim(COALESCE(e.full_name, '')) <> ''
  ON CONFLICT (user_id, employee_id) WHERE employee_id IS NOT NULL DO NOTHING;
  GET DIAGNOSTICS v_b = ROW_COUNT;
  RETURN v_a + v_b;
END $$;
GRANT EXECUTE ON FUNCTION public.sync_tax_payees() TO authenticated;

-- p = { legal_name?, business_name?, tax_classification?, report_1099?, address_line1?, address_line2?, city?, state?, postal_code?,
--       email?, w9_received_on?, backup_withholding?, notes? }  (TIN has its own path)
CREATE OR REPLACE FUNCTION public.update_tax_payee(p_id uuid, p jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public._tax_assert_access();
BEGIN
  UPDATE tax_payees SET
    legal_name = COALESCE(NULLIF(btrim(p ->> 'legal_name'), ''), legal_name),
    business_name = CASE WHEN p ? 'business_name' THEN NULLIF(btrim(p ->> 'business_name'), '') ELSE business_name END,
    tax_classification = COALESCE(p ->> 'tax_classification', tax_classification),
    report_1099 = COALESCE(p ->> 'report_1099', report_1099),
    address_line1 = CASE WHEN p ? 'address_line1' THEN NULLIF(btrim(p ->> 'address_line1'), '') ELSE address_line1 END,
    address_line2 = CASE WHEN p ? 'address_line2' THEN NULLIF(btrim(p ->> 'address_line2'), '') ELSE address_line2 END,
    city = CASE WHEN p ? 'city' THEN NULLIF(btrim(p ->> 'city'), '') ELSE city END,
    state = CASE WHEN p ? 'state' THEN NULLIF(upper(btrim(p ->> 'state')), '') ELSE state END,
    postal_code = CASE WHEN p ? 'postal_code' THEN NULLIF(btrim(p ->> 'postal_code'), '') ELSE postal_code END,
    email = CASE WHEN p ? 'email' THEN NULLIF(btrim(p ->> 'email'), '') ELSE email END,
    w9_received_on = CASE WHEN p ? 'w9_received_on' THEN NULLIF(p ->> 'w9_received_on', '')::date ELSE w9_received_on END,
    backup_withholding = COALESCE((p ->> 'backup_withholding')::boolean, backup_withholding),
    notes = CASE WHEN p ? 'notes' THEN NULLIF(btrim(p ->> 'notes'), '') ELSE notes END
  WHERE id = p_id AND user_id = v_owner;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payee not found' USING ERRCODE = 'P0002'; END IF;
  PERFORM public._tax_audit(v_owner, auth.uid(), 'payee_updated', p_id, jsonb_build_object('fields', (SELECT jsonb_agg(k) FROM jsonb_object_keys(p) k)));
END $$;
GRANT EXECUTE ON FUNCTION public.update_tax_payee(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_tax_payee(p jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public._tax_assert_access(); v_id uuid;
BEGIN
  IF NULLIF(btrim(p ->> 'legal_name'), '') IS NULL THEN RAISE EXCEPTION 'Legal name is required' USING ERRCODE = '22023'; END IF;
  INSERT INTO tax_payees (user_id, source, legal_name) VALUES (v_owner, 'manual', left(btrim(p ->> 'legal_name'), 200)) RETURNING id INTO v_id;
  PERFORM public.update_tax_payee(v_id, p - 'legal_name');
  RETURN v_id;
END $$;
GRANT EXECUTE ON FUNCTION public.create_tax_payee(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.clear_tax_payee_tin(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public._tax_assert_access();
BEGIN
  PERFORM 1 FROM tax_payees WHERE id = p_id AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payee not found' USING ERRCODE = 'P0002'; END IF;
  DELETE FROM tax_payee_tins WHERE payee_id = p_id AND user_id = v_owner;
  UPDATE tax_payees SET tin_type = NULL, tin_last4 = NULL WHERE id = p_id;
  PERFORM public._tax_audit(v_owner, auth.uid(), 'tin_cleared', p_id);
END $$;
GRANT EXECUTE ON FUNCTION public.clear_tax_payee_tin(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.add_tax_manual_payment(p_payee uuid, p_paid_on date, p_amount_cents bigint, p_category text, p_method text, p_note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public._tax_assert_access(); v_id uuid;
BEGIN
  IF p_paid_on IS NULL OR p_paid_on > current_date + 1 THEN RAISE EXCEPTION 'Payment date cannot be in the future' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM tax_payees WHERE id = p_payee AND user_id = v_owner) THEN RAISE EXCEPTION 'Payee not found' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO tax_manual_payments (user_id, payee_id, paid_on, amount_cents, category, payment_method, note)
  VALUES (v_owner, p_payee, p_paid_on, p_amount_cents, p_category, p_method, left(NULLIF(btrim(p_note), ''), 300)) RETURNING id INTO v_id;
  PERFORM public._tax_audit(v_owner, auth.uid(), 'manual_payment_added', p_payee, jsonb_build_object('cents', p_amount_cents, 'year', extract(year FROM p_paid_on)));
  RETURN v_id;
END $$;
GRANT EXECUTE ON FUNCTION public.add_tax_manual_payment(uuid, date, bigint, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_tax_manual_payment(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public._tax_assert_access(); v_row tax_manual_payments%ROWTYPE;
BEGIN
  DELETE FROM tax_manual_payments WHERE id = p_id AND user_id = v_owner RETURNING * INTO v_row;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE = 'P0002'; END IF;
  PERFORM public._tax_audit(v_owner, auth.uid(), 'manual_payment_deleted', v_row.payee_id, jsonb_build_object('cents', v_row.amount_cents));
END $$;
GRANT EXECUTE ON FUNCTION public.delete_tax_manual_payment(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_tax_1099_threshold(p_year integer, p_cents bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public._tax_assert_access();
BEGIN
  IF p_year NOT BETWEEN 2020 AND 2100 OR p_cents IS NULL OR p_cents NOT BETWEEN 0 AND 100000000 THEN RAISE EXCEPTION 'Invalid threshold' USING ERRCODE = '22023'; END IF;
  INSERT INTO tax_1099_settings (user_id, tax_year, threshold_cents) VALUES (v_owner, p_year, p_cents)
  ON CONFLICT (user_id, tax_year) DO UPDATE SET threshold_cents = EXCLUDED.threshold_cents, updated_at = now();
  PERFORM public._tax_audit(v_owner, auth.uid(), 'threshold_set', NULL, jsonb_build_object('year', p_year, 'cents', p_cents));
END $$;
GRANT EXECUTE ON FUNCTION public.set_tax_1099_threshold(integer, bigint) TO authenticated;

-- =============================================================
-- REPORT
-- =============================================================
CREATE OR REPLACE FUNCTION public._tax_1099_report(p_owner uuid, p_year integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_threshold bigint; v_from date; v_to date; v_payees jsonb; v_proc jsonb;
BEGIN
  IF p_year IS NULL OR p_year NOT BETWEEN 2020 AND 2100 THEN RAISE EXCEPTION 'Invalid tax year' USING ERRCODE = '22023'; END IF;
  v_from := make_date(p_year, 1, 1); v_to := make_date(p_year + 1, 1, 1);
  v_threshold := COALESCE((SELECT threshold_cents FROM tax_1099_settings WHERE user_id = p_owner AND tax_year = p_year), public.tax_1099_default_threshold(p_year));

  WITH pay AS (
    SELECT tp.id AS payee_id, bp.amount_cents::bigint AS cents, bp.payment_method AS method, 'nonemployee_compensation'::text AS category
    FROM ap_bill_payments bp
    JOIN ap_bills b ON b.id = bp.bill_id AND b.user_id = bp.user_id AND b.status <> 'void'
    JOIN tax_payees tp ON tp.vendor_id = b.vendor_id AND tp.user_id = bp.user_id
    WHERE bp.user_id = p_owner AND bp.payment_date >= v_from AND bp.payment_date < v_to
    UNION ALL
    SELECT tp.id, pri.gross_pay_cents::bigint, CASE pri.payment_method WHEN 'direct_deposit' THEN 'ach' ELSE pri.payment_method END, 'nonemployee_compensation'
    FROM pay_run_items pri
    JOIN pay_runs pr ON pr.id = pri.pay_run_id AND pr.user_id = p_owner AND pr.status = 'paid'
    JOIN employees e ON e.id = pri.employee_id AND e.user_id = p_owner AND e.employment_type = '1099'
    JOIN tax_payees tp ON tp.employee_id = e.id AND tp.user_id = p_owner
    WHERE pr.pay_date >= v_from AND pr.pay_date < v_to
    UNION ALL
    SELECT mp.payee_id, mp.amount_cents, mp.payment_method, mp.category
    FROM tax_manual_payments mp WHERE mp.user_id = p_owner AND mp.paid_on >= v_from AND mp.paid_on < v_to
  ), agg AS (
    SELECT payee_id,
      COALESCE(sum(cents) FILTER (WHERE method <> 'card' AND category = 'nonemployee_compensation'), 0) AS nec_cents,
      COALESCE(sum(cents) FILTER (WHERE method <> 'card' AND category = 'rents'), 0) AS rents_cents,
      COALESCE(sum(cents) FILTER (WHERE method <> 'card' AND category = 'other_income'), 0) AS other_cents,
      COALESCE(sum(cents) FILTER (WHERE method = 'card'), 0) AS card_cents,
      count(*) AS payment_count
    FROM pay GROUP BY payee_id
  ), rpt AS (
    SELECT p.id, p.legal_name, p.business_name, p.source, p.tax_classification, p.report_1099, p.address_line1, p.address_line2, p.city, p.state,
      p.postal_code, p.email, p.tin_type, p.tin_last4, p.w9_received_on, p.backup_withholding,
      a.nec_cents, a.rents_cents, a.other_cents, a.card_cents, a.payment_count,
      (a.nec_cents + a.rents_cents + a.other_cents) AS reportable_cents,
      (p.report_1099 = 'always' OR (p.report_1099 = 'auto' AND p.tax_classification NOT IN ('c_corp', 's_corp', 'llc_c', 'llc_s'))) AS reportable
    FROM agg a JOIN tax_payees p ON p.id = a.payee_id AND p.user_id = p_owner
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', r.id, 'legal_name', r.legal_name, 'business_name', r.business_name, 'source', r.source, 'tax_classification', r.tax_classification,
    'report_1099', r.report_1099, 'address_line1', r.address_line1, 'address_line2', r.address_line2, 'city', r.city, 'state', r.state,
    'postal_code', r.postal_code, 'email', r.email, 'tin_type', r.tin_type, 'tin_last4', r.tin_last4, 'w9_received_on', r.w9_received_on,
    'backup_withholding', r.backup_withholding, 'nec_cents', r.nec_cents, 'rents_cents', r.rents_cents, 'other_cents', r.other_cents,
    'card_cents', r.card_cents, 'payment_count', r.payment_count, 'reportable_cents', r.reportable_cents, 'reportable', r.reportable,
    'needs_filing', (r.reportable AND r.reportable_cents >= v_threshold AND r.reportable_cents > 0),
    'flags', to_jsonb(array_remove(ARRAY[
      CASE WHEN r.tin_last4 IS NULL THEN 'missing_tin' END,
      CASE WHEN r.address_line1 IS NULL OR r.city IS NULL OR r.state IS NULL OR r.postal_code IS NULL THEN 'missing_address' END,
      CASE WHEN r.w9_received_on IS NULL THEN 'no_w9' END,
      CASE WHEN r.tax_classification = 'unknown' THEN 'classification_unknown' END,
      CASE WHEN NOT r.reportable THEN 'exempt_by_classification' END,
      CASE WHEN r.reportable AND r.reportable_cents < v_threshold THEN 'below_threshold' END,
      CASE WHEN r.card_cents > 0 THEN 'card_payments_excluded' END
    ], NULL))
  ) ORDER BY r.reportable_cents DESC, r.legal_name), '[]'::jsonb) INTO v_payees FROM rpt r;

  SELECT jsonb_build_object(
    'card_cents', COALESCE(sum(c) FILTER (WHERE rail = 'card'), 0),
    'bank_cents', COALESCE(sum(c) FILTER (WHERE rail = 'bank'), 0),
    'count', count(*),
    'months', COALESCE((SELECT jsonb_agg(jsonb_build_object('month', m, 'card_cents', cc, 'bank_cents', bc) ORDER BY m) FROM (
        SELECT to_char(t AT TIME ZONE 'UTC', 'MM') AS m, COALESCE(sum(c) FILTER (WHERE rail = 'card'), 0) AS cc, COALESCE(sum(c) FILTER (WHERE rail = 'bank'), 0) AS bc
        FROM (
          SELECT paid_at AS t, round(amount * 100)::bigint AS c, COALESCE(payment_rail, 'card') AS rail FROM payment_requests
            WHERE user_id = p_owner AND status = 'paid' AND paid_at >= v_from AND paid_at < v_to
          UNION ALL
          SELECT i.paid_at, i.paid_cents, COALESCE(pl.payment_rail, 'card') FROM payment_plan_installments i JOIN payment_plans pl ON pl.id = i.plan_id
            WHERE i.user_id = p_owner AND i.status = 'paid' AND i.payment_method = 'stripe' AND i.paid_at >= v_from AND i.paid_at < v_to
        ) x GROUP BY 1) mm), '[]'::jsonb)
  ) INTO v_proc
  FROM (
    SELECT round(amount * 100)::bigint AS c, COALESCE(payment_rail, 'card') AS rail FROM payment_requests
      WHERE user_id = p_owner AND status = 'paid' AND paid_at >= v_from AND paid_at < v_to
    UNION ALL
    SELECT i.paid_cents, COALESCE(pl.payment_rail, 'card') FROM payment_plan_installments i JOIN payment_plans pl ON pl.id = i.plan_id
      WHERE i.user_id = p_owner AND i.status = 'paid' AND i.payment_method = 'stripe' AND i.paid_at >= v_from AND i.paid_at < v_to
  ) y;

  RETURN jsonb_build_object('tax_year', p_year, 'threshold_cents', v_threshold, 'payees', v_payees, 'processing', COALESCE(v_proc, '{}'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public._tax_1099_report(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._tax_1099_report(uuid, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.get_tax_1099_report(p_year integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN public._tax_1099_report(public._tax_assert_access(), p_year);
END $$;
GRANT EXECUTE ON FUNCTION public.get_tax_1099_report(integer) TO authenticated;

-- =============================================================
-- SERVICE-ROLE RPCs (tax-1099-actions edge function)
-- =============================================================
CREATE OR REPLACE FUNCTION public.tax_payee_set_tin(p_owner uuid, p_actor uuid, p_payee uuid, p_enc text, p_type text, p_last4 text, p_key_version text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_type NOT IN ('ssn', 'ein') OR p_last4 !~ '^[0-9]{4}$' THEN RAISE EXCEPTION 'Invalid TIN metadata' USING ERRCODE = '22023'; END IF;
  PERFORM 1 FROM tax_payees WHERE id = p_payee AND user_id = p_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payee not found' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO tax_payee_tins (payee_id, user_id, tin_encrypted, key_version) VALUES (p_payee, p_owner, p_enc, COALESCE(p_key_version, 'v1'))
  ON CONFLICT (payee_id) DO UPDATE SET tin_encrypted = EXCLUDED.tin_encrypted, key_version = EXCLUDED.key_version, updated_at = now();
  UPDATE tax_payees SET tin_type = p_type, tin_last4 = p_last4 WHERE id = p_payee;
  PERFORM public._tax_audit(p_owner, p_actor, 'tin_set', p_payee, jsonb_build_object('type', p_type, 'last4', p_last4));
END $$;
REVOKE ALL ON FUNCTION public.tax_payee_set_tin(uuid, uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tax_payee_set_tin(uuid, uuid, uuid, text, text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.tax_1099_record_export(p_owner uuid, p_actor uuid, p_year integer, p_rows integer, p_full_tin boolean, p_sha256 text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT public._tax_audit(p_owner, p_actor, CASE WHEN p_full_tin THEN 'export_full_tin' ELSE 'export_masked' END, NULL,
    jsonb_build_object('year', p_year, 'rows', p_rows, 'sha256', p_sha256));
$$;
REVOKE ALL ON FUNCTION public.tax_1099_record_export(uuid, uuid, integer, integer, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tax_1099_record_export(uuid, uuid, integer, integer, boolean, text) TO service_role;

-- Staff RPCs must not be callable anonymously (they also self-check, this is defence in depth).
REVOKE EXECUTE ON FUNCTION public.sync_tax_payees() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.update_tax_payee(uuid, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.create_tax_payee(jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.clear_tax_payee_tin(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.add_tax_manual_payment(uuid, date, bigint, text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.delete_tax_manual_payment(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_tax_1099_threshold(integer, bigint) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_tax_1099_report(integer) FROM PUBLIC, anon;
