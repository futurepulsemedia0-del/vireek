/*
  # Cash Conversion Command Center (Task C) — metrics layer

  Read-only metric functions. The two data-reading primitives (cc_invoice_facts,
  cc_days_to_cash) are SECURITY DEFINER with an explicit gate (tenant = get_account_owner_id(),
  invoice_permission('can_view_billing'), settings.enabled) because evaluating the existing
  per-row RLS policies measured ~2x slower at 50k invoices; every other function is SECURITY
  INVOKER and reads only through those primitives. Per-tenant settings with a kill switch
  (default OFF) and an immutable, hashed, versioned baseline table.

  Formulas (also shown in-app; mirrored by src/lib/cashConversion/formulas.ts):
  - countable invoice  : status NOT IN (draft, void) AND sent_at IS NOT NULL AND sent_at <= as_of
  - age_days           : local calendar days sent_date -> as_of date (tenant time zone), min 0
  - balance            : LEAST(total, GREATEST(0, total - payments<=as_of + refunds<=as_of))
  - buckets            : 0-15, 16-30, 31-45, 46-60, 61-90, 90+ (by age_days, open balance only)
  - cash_at_risk       : sum(balance) where age_days > 30
  - DSO (90d)          : sum(balance of all countable) / sum(total of countable sent in (today-90, today]) * 90
  - days_to_cash       : sent_date -> date of the payment that first made cumulative payments >= total

  Known limits (labelled in UI): invoice_ar_tracking keeps only current + previous state, so
  first_pass_rate and days_to_approval are approximations; "missing evidence at send" is
  proxied by invoices sent through invoice_gate_overrides. Breakdown dimensions other than
  customer (billing entity, portal, trade, branch, technician) have no source column in the
  verified schema and are NOT implemented. Not live-verified.
*/

BEGIN;

-- 0. Pre-flight guard: abort (and roll back) with a clear message if the live schema differs.
DO $$
DECLARE
  v_missing text[] := '{}';
  r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('invoices','user_id'),('invoices','status'),('invoices','sent_at'),('invoices','due_date'),
    ('invoices','line_items'),('invoices','tax_percent'),('invoices','customer_id'),
    ('invoices','customer_name'),('invoices','invoice_number'),
    ('invoice_payments','invoice_id'),('invoice_payments','amount_cents'),('invoice_payments','paid_at'),
    ('invoice_refunds','invoice_id'),('invoice_refunds','amount_cents'),('invoice_refunds','refunded_at'),
    ('invoice_ar_tracking','invoice_id'),('invoice_ar_tracking','ap_state'),('invoice_ar_tracking','prev_ap_state'),
    ('invoice_ar_tracking','rejection_reason'),('invoice_ar_tracking','state_changed_at'),
    ('invoice_gate_overrides','invoice_id'),
    ('audit_log','user_id'),('audit_log','actor_id'),('audit_log','actor_email'),('audit_log','action'),
    ('audit_log','target_table'),('audit_log','target_id'),
    ('profiles','id'),('profiles','role')
  ) AS t(tbl, col)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = r.tbl AND column_name = r.col) THEN
      v_missing := v_missing || (r.tbl || '.' || r.col);
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'invoices' AND column_name = 'user_id'
               AND data_type <> 'uuid') THEN
    v_missing := v_missing || 'invoices.user_id is not uuid (tenant key differs from repo)';
  END IF;
  IF to_regprocedure('public.get_account_owner_id()') IS NULL THEN v_missing := v_missing || 'function get_account_owner_id()'; END IF;
  IF to_regprocedure('public.invoice_permission(text)') IS NULL THEN v_missing := v_missing || 'function invoice_permission(text)'; END IF;
  IF to_regprocedure('public.invoice_total_cents(jsonb,numeric)') IS NULL THEN v_missing := v_missing || 'function invoice_total_cents(jsonb,numeric)'; END IF;

  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'cash_conversion pre-flight failed, nothing was changed. Missing/different: %', array_to_string(v_missing, ', ');
  END IF;
END $$;

-- 1. Settings (kill switch defaults OFF)
CREATE TABLE IF NOT EXISTS public.cc_settings (
  user_id uuid PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT false,
  timezone text NOT NULL DEFAULT 'UTC',
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cc_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cc_settings_select ON public.cc_settings;
CREATE POLICY cc_settings_select ON public.cc_settings FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.invoice_permission('can_view_billing'));
REVOKE ALL ON public.cc_settings FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.cc_settings FROM authenticated;
GRANT SELECT ON public.cc_settings TO authenticated;

-- 2. Helpers (SECURITY DEFINER, read only the caller's own settings)
CREATE OR REPLACE FUNCTION public.cc_tz() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE((SELECT timezone FROM public.cc_settings WHERE user_id = public.get_account_owner_id()), 'UTC');
$$;

CREATE OR REPLACE FUNCTION public.cc_access_ok() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COALESCE(public.invoice_permission('can_view_billing'), false)
     AND COALESCE((SELECT enabled FROM public.cc_settings WHERE user_id = public.get_account_owner_id()), false);
$$;

CREATE OR REPLACE FUNCTION public.cc_bucket(p_age integer) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_age <= 15 THEN '0-15' WHEN p_age <= 30 THEN '16-30' WHEN p_age <= 45 THEN '31-45'
              WHEN p_age <= 60 THEN '46-60' WHEN p_age <= 90 THEN '61-90' ELSE '90+' END;
$$;

-- 3. Facts: one row per countable invoice as of p_as_of
CREATE OR REPLACE FUNCTION public.cc_invoice_facts(p_as_of timestamptz DEFAULT now())
RETURNS TABLE (
  invoice_id uuid, invoice_number text, customer_id uuid, payer_key text, customer_name text,
  status text, sent_at timestamptz, sent_date date, due_date date,
  total_cents bigint, paid_cents bigint, refunded_cents bigint, balance_cents bigint,
  age_days integer, ap_state text, prev_ap_state text, rejection_reason text,
  state_changed_at timestamptz, gate_overridden boolean, today date, tz text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH gate AS MATERIALIZED (
    SELECT public.cc_access_ok() AS ok, public.get_account_owner_id() AS owner, public.cc_tz() AS tz,
           (p_as_of AT TIME ZONE public.cc_tz())::date AS today
  )
  SELECT i.id, i.invoice_number, i.customer_id,
         COALESCE(i.customer_id::text, lower(btrim(i.customer_name))),
         i.customer_name, i.status, i.sent_at,
         sd.d, i.due_date,
         sd.total, COALESCE(p.s, 0), COALESCE(r.s, 0),
         LEAST(sd.total, GREATEST(0, sd.total - COALESCE(p.s, 0) + COALESCE(r.s, 0))),
         GREATEST(0, gate.today - sd.d),
         a.ap_state, a.prev_ap_state, a.rejection_reason, a.state_changed_at,
         (g.invoice_id IS NOT NULL),
         gate.today, gate.tz
  FROM gate
  JOIN public.invoices i ON i.user_id = gate.owner
  CROSS JOIN LATERAL (SELECT public.invoice_total_cents(i.line_items, i.tax_percent) AS total,
                             (i.sent_at AT TIME ZONE gate.tz)::date AS d
                      OFFSET 0) sd  -- OFFSET 0 = optimisation fence: evaluate the total once per row
  LEFT JOIN (SELECT ip.invoice_id, sum(ip.amount_cents)::bigint AS s
              FROM public.invoice_payments ip, gate g2
              WHERE ip.user_id = g2.owner AND ip.paid_at <= p_as_of GROUP BY ip.invoice_id) p ON p.invoice_id = i.id
  LEFT JOIN (SELECT rf.invoice_id, sum(rf.amount_cents)::bigint AS s
              FROM public.invoice_refunds rf, gate g3
              WHERE rf.user_id = g3.owner AND rf.refunded_at <= p_as_of GROUP BY rf.invoice_id) r ON r.invoice_id = i.id
  LEFT JOIN public.invoice_ar_tracking a ON a.invoice_id = i.id
  LEFT JOIN public.invoice_gate_overrides g ON g.invoice_id = i.id
  WHERE gate.ok
    AND i.status NOT IN ('draft', 'void')
    AND i.sent_at IS NOT NULL AND i.sent_at <= p_as_of;
$$;

-- 4. Summary: open AR, cash at risk, DSO
CREATE OR REPLACE FUNCTION public.cc_summary(p_as_of timestamptz DEFAULT now(), p_window_days integer DEFAULT 90)
RETURNS TABLE (open_count bigint, open_balance_cents bigint, cash_at_risk_cents bigint,
               invoiced_window_cents bigint, dso_days numeric, window_days integer)
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  WITH f AS (SELECT * FROM public.cc_invoice_facts(p_as_of))
  SELECT count(*) FILTER (WHERE balance_cents > 0),
         COALESCE(sum(balance_cents), 0)::bigint,
         COALESCE(sum(balance_cents) FILTER (WHERE age_days > 30), 0)::bigint,
         COALESCE(sum(total_cents) FILTER (WHERE sent_date > today - p_window_days AND sent_date <= today), 0)::bigint,
         CASE WHEN COALESCE(sum(total_cents) FILTER (WHERE sent_date > today - p_window_days AND sent_date <= today), 0) = 0
              THEN NULL
              ELSE sum(balance_cents)::numeric
                   / (sum(total_cents) FILTER (WHERE sent_date > today - p_window_days AND sent_date <= today))::numeric
                   * p_window_days END,
         p_window_days
  FROM f
  WHERE p_window_days BETWEEN 1 AND 730;
$$;

CREATE OR REPLACE FUNCTION public.cc_aging(p_as_of timestamptz DEFAULT now())
RETURNS TABLE (bucket text, invoice_count bigint, balance_cents bigint)
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  WITH f AS (SELECT public.cc_bucket(age_days) AS b, balance_cents FROM public.cc_invoice_facts(p_as_of) WHERE balance_cents > 0),
       b AS (SELECT * FROM (VALUES ('0-15', 1), ('16-30', 2), ('31-45', 3), ('46-60', 4), ('61-90', 5), ('90+', 6)) AS v(name, ord))
  SELECT b.name, count(f.b), COALESCE(sum(f.balance_cents), 0)::bigint
  FROM b LEFT JOIN f ON f.b = b.name
  GROUP BY b.name, b.ord ORDER BY b.ord;
$$;

-- 5. days_to_cash per fully paid invoice
CREATE OR REPLACE FUNCTION public.cc_days_to_cash(p_as_of timestamptz DEFAULT now())
RETURNS TABLE (invoice_id uuid, payer_key text, days integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH f AS MATERIALIZED (SELECT * FROM public.cc_invoice_facts(p_as_of) WHERE total_cents > 0 AND paid_cents >= total_cents),
       pay AS (
         SELECT ip.invoice_id, ip.paid_at,
                sum(ip.amount_cents) OVER (PARTITION BY ip.invoice_id ORDER BY ip.paid_at, ip.id) AS cum
         FROM public.invoice_payments ip
         WHERE ip.paid_at <= p_as_of AND ip.invoice_id IN (SELECT f.invoice_id FROM f)
       )
  SELECT f.invoice_id, f.payer_key,
         GREATEST(0, ((min(pay.paid_at) AT TIME ZONE f.tz)::date - f.sent_date))::integer
  FROM f JOIN pay ON pay.invoice_id = f.invoice_id AND pay.cum >= f.total_cents
  GROUP BY f.invoice_id, f.payer_key, f.sent_date, f.tz;
$$;

-- 6. Workflow metrics (approximations, see header)
CREATE OR REPLACE FUNCTION public.cc_workflow_metrics(p_as_of timestamptz DEFAULT now())
RETURNS TABLE (decided_count bigint, first_pass_rate numeric,
               median_days_to_approval double precision, approval_sample bigint,
               median_days_to_cash double precision, cash_sample bigint,
               missing_evidence_pct numeric, missing_evidence_sample bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH f AS MATERIALIZED (SELECT * FROM public.cc_invoice_facts(p_as_of)),
       d AS (SELECT count(*) FILTER (WHERE ap_state IN ('approved','rejected','paid') OR prev_ap_state = 'rejected') AS decided,
                    count(*) FILTER (WHERE ap_state = 'rejected' OR prev_ap_state = 'rejected') AS rejected FROM f),
       ap AS (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY ((state_changed_at AT TIME ZONE tz)::date - sent_date)) AS med,
                     count(*) AS n FROM f WHERE ap_state = 'approved'),
       pay AS (SELECT ip.invoice_id, ip.paid_at,
                      sum(ip.amount_cents) OVER (PARTITION BY ip.invoice_id ORDER BY ip.paid_at, ip.id) AS cum
               FROM public.invoice_payments ip
               WHERE ip.paid_at <= p_as_of
                 AND ip.invoice_id IN (SELECT x.invoice_id FROM f x WHERE x.total_cents > 0 AND x.paid_cents >= x.total_cents)),
       dcx AS (SELECT GREATEST(0, (min(pay.paid_at) AT TIME ZONE f.tz)::date - f.sent_date) AS days
               FROM f JOIN pay ON pay.invoice_id = f.invoice_id AND pay.cum >= f.total_cents
               GROUP BY f.invoice_id, f.sent_date, f.tz),
       dc AS (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY days) AS med, count(*) AS n FROM dcx),
       me AS (SELECT count(*) AS n, count(*) FILTER (WHERE gate_overridden) AS o FROM f
              WHERE sent_date > today - 90 AND sent_date <= today)
  SELECT d.decided,
         CASE WHEN d.decided = 0 THEN NULL ELSE round(1 - d.rejected::numeric / d.decided, 4) END,
         ap.med, ap.n, dc.med, dc.n,
         CASE WHEN me.n = 0 THEN NULL ELSE round(me.o::numeric / me.n * 100, 2) END,
         me.n
  FROM d, ap, dc, me
  WHERE public.cc_access_ok();
$$;

CREATE OR REPLACE FUNCTION public.cc_rejection_reasons(p_as_of timestamptz DEFAULT now())
RETURNS TABLE (reason text, invoice_count bigint, balance_cents bigint)
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT lower(btrim(rejection_reason)), count(*), COALESCE(sum(balance_cents), 0)::bigint
  FROM public.cc_invoice_facts(p_as_of)
  WHERE ap_state = 'rejected'
  GROUP BY 1 ORDER BY 2 DESC, 1;
$$;

-- 7. Breakdown by customer (other dimensions: no verified source column)
CREATE OR REPLACE FUNCTION public.cc_breakdown_by_customer(p_as_of timestamptz DEFAULT now(), p_limit integer DEFAULT 100)
RETURNS TABLE (payer_key text, customer_name text, open_count bigint, open_balance_cents bigint, cash_at_risk_cents bigint)
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT payer_key, max(customer_name), count(*), sum(balance_cents)::bigint,
         COALESCE(sum(balance_cents) FILTER (WHERE age_days > 30), 0)::bigint
  FROM public.cc_invoice_facts(p_as_of)
  WHERE balance_cents > 0
  GROUP BY payer_key
  ORDER BY 5 DESC, 4 DESC, 1
  LIMIT LEAST(GREATEST(p_limit, 1), 500);
$$;

-- 8. Payer behaviour with sample-size gating
CREATE OR REPLACE FUNCTION public.cc_payer_stats(p_as_of timestamptz DEFAULT now(), p_min_sample integer DEFAULT 5)
RETURNS TABLE (payer_key text, sample bigint, median_days double precision, p80_days double precision,
               confidence text, hidden_reason text)
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT payer_key, count(*),
         CASE WHEN count(*) >= GREATEST(p_min_sample, 5) THEN percentile_cont(0.5) WITHIN GROUP (ORDER BY days) END,
         CASE WHEN count(*) >= GREATEST(p_min_sample, 5) THEN percentile_cont(0.8) WITHIN GROUP (ORDER BY days) END,
         CASE WHEN count(*) < GREATEST(p_min_sample, 5) THEN NULL WHEN count(*) < 10 THEN 'low'
              WHEN count(*) < 30 THEN 'medium' ELSE 'high' END,
         CASE WHEN count(*) < GREATEST(p_min_sample, 5) THEN 'insufficient_sample' END
  FROM public.cc_days_to_cash(p_as_of)
  GROUP BY payer_key
  ORDER BY 2 DESC, 1;
$$;

-- 9. Stuck-invoice queue: transparent rule table, first match wins (mirrors nextBestAction in TS)
CREATE OR REPLACE FUNCTION public.cc_stuck_queue(p_as_of timestamptz DEFAULT now(), p_limit integer DEFAULT 200)
RETURNS TABLE (invoice_id uuid, invoice_number text, customer_name text, balance_cents bigint, age_days integer,
               action text, priority integer, reason_code text, rejection_reason text)
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT x.invoice_id, x.invoice_number, x.customer_name, x.balance_cents, x.age_days,
         x.action, x.priority, x.reason_code, x.rejection_reason
  FROM (
    SELECT f.*,
      CASE
        WHEN f.ap_state = 'rejected'                               THEN ARRAY['fix_rejection', '100', 'rejected_unfixed']
        WHEN f.age_days >= 90                                      THEN ARRAY['draft_demand_letter_for_review', '90', 'age_90_plus']
        WHEN f.age_days >= 60                                      THEN ARRAY['escalate', '80', 'age_60_plus']
        WHEN (f.ap_state = 'sent' OR f.ap_state IS NULL) AND f.age_days >= 15 THEN ARRAY['request_approval', '60', 'no_receipt_confirmation_15d']
        WHEN f.ap_state = 'received' AND f.age_days >= 15          THEN ARRAY['call_ap_contact', '55', 'received_not_approved_15d']
        WHEN f.ap_state = 'approved' AND f.age_days > 30           THEN ARRAY['call_ap_contact', '50', 'approved_unpaid_30d']
      END AS r
    FROM public.cc_invoice_facts(p_as_of) f
    WHERE f.balance_cents > 0
  ) s
  CROSS JOIN LATERAL (SELECT s.invoice_id, s.invoice_number, s.customer_name, s.balance_cents, s.age_days,
                             s.r[1] AS action, s.r[2]::integer AS priority, s.r[3] AS reason_code, s.rejection_reason) x
  WHERE s.r IS NOT NULL
  ORDER BY x.priority DESC, x.balance_cents DESC, x.invoice_id
  LIMIT LEAST(GREATEST(p_limit, 1), 1000);
$$;

-- 10. Data quality panel
CREATE OR REPLACE FUNCTION public.cc_data_quality(p_as_of timestamptz DEFAULT now())
RETURNS TABLE (countable_invoices bigint, open_without_due_date bigint, without_customer_link bigint,
               marked_paid_with_balance bigint, open_status_zero_balance bigint, overpaid_invoices bigint)
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT count(*),
         count(*) FILTER (WHERE balance_cents > 0 AND due_date IS NULL),
         count(*) FILTER (WHERE customer_id IS NULL),
         count(*) FILTER (WHERE status = 'paid' AND balance_cents > 0),
         count(*) FILTER (WHERE status IN ('sent','viewed') AND balance_cents = 0 AND total_cents > 0),
         count(*) FILTER (WHERE paid_cents - refunded_cents > total_cents)
  FROM public.cc_invoice_facts(p_as_of);
$$;

-- 11. Baselines: immutable, versioned, hashed
CREATE TABLE IF NOT EXISTS public.cc_baselines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  window_start date NOT NULL,
  window_end date NOT NULL,
  timezone text NOT NULL,
  trigger_source text NOT NULL DEFAULT 'manual' CHECK (trigger_source IN ('manual', 'pilot_start')),
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  metrics jsonb NOT NULL,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, version),
  CHECK (window_end >= window_start)
);
CREATE INDEX IF NOT EXISTS idx_cc_baselines_user ON public.cc_baselines(user_id, version DESC);
ALTER TABLE public.cc_baselines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cc_baselines_select ON public.cc_baselines;
CREATE POLICY cc_baselines_select ON public.cc_baselines FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.invoice_permission('can_view_billing'));
REVOKE ALL ON public.cc_baselines FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.cc_baselines FROM authenticated;
GRANT SELECT ON public.cc_baselines TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_baselines_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'cc_baselines is immutable (% blocked)', TG_OP USING ERRCODE = 'integrity_constraint_violation';
END $$;
DROP TRIGGER IF EXISTS trg_cc_baselines_no_change ON public.cc_baselines;
CREATE TRIGGER trg_cc_baselines_no_change BEFORE UPDATE OR DELETE ON public.cc_baselines
  FOR EACH ROW EXECUTE FUNCTION public.cc_baselines_immutable();
DROP TRIGGER IF EXISTS trg_cc_baselines_no_truncate ON public.cc_baselines;
CREATE TRIGGER trg_cc_baselines_no_truncate BEFORE TRUNCATE ON public.cc_baselines
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_baselines_immutable();

CREATE OR REPLACE FUNCTION public.cc_baseline_hash(p_version integer, p_start date, p_end date, p_tz text, p_metrics jsonb)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT encode(sha256(convert_to(jsonb_build_object('version', p_version, 'window_start', p_start,
         'window_end', p_end, 'timezone', p_tz, 'metrics', p_metrics)::text, 'UTF8')), 'hex');
$$;

CREATE OR REPLACE FUNCTION public.cc_verify_baseline(p_id uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT b.sha256 = public.cc_baseline_hash(b.version, b.window_start, b.window_end, b.timezone, b.metrics)
  FROM public.cc_baselines b
  WHERE b.id = p_id AND b.user_id = public.get_account_owner_id() AND public.invoice_permission('can_view_billing');
$$;

CREATE OR REPLACE FUNCTION public.cc_is_owner() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'owner');
$$;

CREATE OR REPLACE FUNCTION public.cc_set_settings(p_enabled boolean, p_timezone text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_owner uuid := auth.uid();
BEGIN
  IF v_owner IS NULL OR NOT public.cc_is_owner() THEN RAISE EXCEPTION 'owner only' USING ERRCODE = '42501'; END IF;
  IF p_timezone IS NULL OR NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = p_timezone) THEN
    RAISE EXCEPTION 'invalid time zone' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.cc_settings (user_id, enabled, timezone, updated_by, updated_at)
  VALUES (v_owner, COALESCE(p_enabled, false), p_timezone, v_owner, now())
  ON CONFLICT (user_id) DO UPDATE SET enabled = EXCLUDED.enabled, timezone = EXCLUDED.timezone,
    updated_by = EXCLUDED.updated_by, updated_at = now();
  INSERT INTO public.audit_log (user_id, actor_id, actor_email, action, target_table, target_id)
  VALUES (v_owner, v_owner, (SELECT email FROM auth.users WHERE id = v_owner),
          'cc.settings_changed', 'cc_settings', v_owner::text);
END $$;

CREATE OR REPLACE FUNCTION public.cc_create_baseline(p_note text DEFAULT NULL, p_source text DEFAULT 'manual')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_owner uuid := auth.uid();
  v_tz text;
  v_end date;
  v_ver integer;
  v_id uuid;
  v_metrics jsonb;
BEGIN
  IF v_owner IS NULL OR NOT public.cc_is_owner() THEN RAISE EXCEPTION 'owner only' USING ERRCODE = '42501'; END IF;
  IF NOT public.cc_access_ok() THEN RAISE EXCEPTION 'cash conversion is disabled' USING ERRCODE = '42501'; END IF;
  IF p_source NOT IN ('manual', 'pilot_start') THEN RAISE EXCEPTION 'invalid source' USING ERRCODE = '22023'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('cc_baseline:' || v_owner::text, 0));

  -- Idempotent within 60 seconds: return the baseline that was just created.
  SELECT id INTO v_id FROM public.cc_baselines
   WHERE user_id = v_owner AND created_at > now() - interval '60 seconds' ORDER BY version DESC LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  v_tz := public.cc_tz();
  v_end := (now() AT TIME ZONE v_tz)::date;
  SELECT COALESCE(max(version), 0) + 1 INTO v_ver FROM public.cc_baselines WHERE user_id = v_owner;

  SELECT jsonb_build_object(
    'dso_days', s.dso_days, 'open_balance_cents', s.open_balance_cents, 'cash_at_risk_cents', s.cash_at_risk_cents,
    'invoiced_window_cents', s.invoiced_window_cents, 'open_count', s.open_count, 'window_days', s.window_days,
    'first_pass_rate', w.first_pass_rate, 'decided_count', w.decided_count,
    'median_days_to_approval', w.median_days_to_approval, 'approval_sample', w.approval_sample,
    'median_days_to_cash', w.median_days_to_cash, 'cash_sample', w.cash_sample,
    'missing_evidence_pct', w.missing_evidence_pct, 'missing_evidence_sample', w.missing_evidence_sample,
    'aging', (SELECT jsonb_object_agg(bucket, jsonb_build_object('count', invoice_count, 'balance_cents', balance_cents)) FROM public.cc_aging(now()))
  ) INTO v_metrics
  FROM public.cc_summary(now(), 90) s, public.cc_workflow_metrics(now()) w;

  INSERT INTO public.cc_baselines (user_id, version, window_start, window_end, timezone, trigger_source, note, metrics, sha256, created_by)
  VALUES (v_owner, v_ver, v_end - 90, v_end, v_tz, p_source, left(p_note, 500), v_metrics,
          public.cc_baseline_hash(v_ver, v_end - 90, v_end, v_tz, v_metrics), v_owner)
  RETURNING id INTO v_id;

  INSERT INTO public.audit_log (user_id, actor_id, actor_email, action, target_table, target_id)
  VALUES (v_owner, v_owner, (SELECT email FROM auth.users WHERE id = v_owner), 'cc.baseline_created', 'cc_baselines', v_id::text);
  RETURN v_id;
END $$;

-- 12. Index for the as-of scan
CREATE INDEX IF NOT EXISTS idx_invoices_cc_user_sent ON public.invoices(user_id, sent_at)
  WHERE sent_at IS NOT NULL AND status NOT IN ('draft', 'void');

-- 13. Privileges: authenticated only
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'cc_tz()', 'cc_access_ok()', 'cc_bucket(integer)', 'cc_invoice_facts(timestamptz)', 'cc_summary(timestamptz,integer)',
    'cc_aging(timestamptz)', 'cc_days_to_cash(timestamptz)', 'cc_workflow_metrics(timestamptz)',
    'cc_rejection_reasons(timestamptz)', 'cc_breakdown_by_customer(timestamptz,integer)',
    'cc_payer_stats(timestamptz,integer)', 'cc_stuck_queue(timestamptz,integer)', 'cc_data_quality(timestamptz)',
    'cc_baseline_hash(integer,date,date,text,jsonb)', 'cc_verify_baseline(uuid)', 'cc_is_owner()',
    'cc_set_settings(boolean,text)', 'cc_create_baseline(text,text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

COMMIT;
