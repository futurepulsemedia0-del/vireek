/*
  # Cash Conversion Command Center (Task C) — drill-down, saved views, digest

  Depends on 20290312000000_cash_conversion_command_center.sql (aborts cleanly if missing).
  - cc_invoice_list      : the invoices behind every number (drill-down / CSV source)
  - cc_saved_views       : per-tenant saved filter sets (max 50)
  - cc_digest_*          : weekly owner digest recipients (unsubscribe token), idempotent send log,
                           service-role-only payload builder. Digest is OFF by default.
  Read-only toward invoices. No share links in this migration ([COUNSEL] decision pending).
  Not live-verified.
*/
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.cc_settings') IS NULL
     OR to_regprocedure('public.cc_invoice_facts(timestamptz)') IS NULL
     OR to_regprocedure('public.cc_summary(timestamptz,integer)') IS NULL
     OR to_regprocedure('public.cc_stuck_queue(timestamptz,integer)') IS NULL
     OR to_regprocedure('public.cc_is_owner()') IS NULL THEN
    RAISE EXCEPTION 'cash_conversion extras pre-flight failed: apply 20290312000000_cash_conversion_command_center.sql first. Nothing was changed.';
  END IF;
END $$;

ALTER TABLE public.cc_settings ADD COLUMN IF NOT EXISTS digest_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.cc_settings ADD COLUMN IF NOT EXISTS digest_lang text NOT NULL DEFAULT 'en';
DO $$ BEGIN
  ALTER TABLE public.cc_settings ADD CONSTRAINT cc_settings_digest_lang_chk CHECK (digest_lang IN ('en', 'fa'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. Drill-down list (same filters the UI and CSV export use)
CREATE OR REPLACE FUNCTION public.cc_invoice_list(
  p_as_of timestamptz DEFAULT now(), p_bucket text DEFAULT NULL, p_payer_key text DEFAULT NULL,
  p_at_risk_only boolean DEFAULT false, p_open_only boolean DEFAULT true,
  p_limit integer DEFAULT 500, p_offset integer DEFAULT 0
)
RETURNS TABLE (invoice_id uuid, invoice_number text, customer_name text, payer_key text, sent_date date, due_date date,
               total_cents bigint, paid_cents bigint, refunded_cents bigint, balance_cents bigint, age_days integer,
               bucket text, ap_state text, rejection_reason text, total_rows bigint)
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  WITH f AS (
    SELECT x.*, public.cc_bucket(x.age_days) AS b
    FROM public.cc_invoice_facts(p_as_of) x
    WHERE (NOT p_open_only OR x.balance_cents > 0)
      AND (NOT p_at_risk_only OR (x.balance_cents > 0 AND x.age_days > 30))
      AND (p_payer_key IS NULL OR x.payer_key = p_payer_key)
  )
  SELECT f.invoice_id, f.invoice_number, f.customer_name, f.payer_key, f.sent_date, f.due_date,
         f.total_cents, f.paid_cents, f.refunded_cents, f.balance_cents, f.age_days, f.b,
         f.ap_state, f.rejection_reason, count(*) OVER ()
  FROM f
  WHERE (p_bucket IS NULL OR f.b = p_bucket)
  ORDER BY f.balance_cents DESC, f.age_days DESC, f.invoice_id
  LIMIT LEAST(GREATEST(p_limit, 1), 2000) OFFSET GREATEST(p_offset, 0);
$$;

-- 2. Saved views
CREATE TABLE IF NOT EXISTS public.cc_saved_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  filters jsonb NOT NULL CHECK (jsonb_typeof(filters) = 'object' AND pg_column_size(filters) <= 4096),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);
ALTER TABLE public.cc_saved_views ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cc_saved_views_select ON public.cc_saved_views;
CREATE POLICY cc_saved_views_select ON public.cc_saved_views FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.invoice_permission('can_view_billing'));
REVOKE ALL ON public.cc_saved_views FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.cc_saved_views FROM authenticated;
GRANT SELECT ON public.cc_saved_views TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_save_view(p_name text, p_filters jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_owner uuid := public.get_account_owner_id(); v_id uuid;
BEGIN
  IF v_owner IS NULL OR NOT public.cc_access_ok() THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  IF (SELECT count(*) FROM public.cc_saved_views WHERE user_id = v_owner) >= 50
     AND NOT EXISTS (SELECT 1 FROM public.cc_saved_views WHERE user_id = v_owner AND name = btrim(p_name)) THEN
    RAISE EXCEPTION 'saved view limit reached' USING ERRCODE = '54000';
  END IF;
  INSERT INTO public.cc_saved_views (user_id, name, filters, created_by)
  VALUES (v_owner, btrim(p_name), COALESCE(p_filters, '{}'::jsonb), auth.uid())
  ON CONFLICT (user_id, name) DO UPDATE SET filters = EXCLUDED.filters
  RETURNING id INTO v_id;
  INSERT INTO public.audit_log (user_id, actor_id, actor_email, action, target_table, target_id)
  VALUES (v_owner, auth.uid(), (SELECT email FROM auth.users WHERE id = auth.uid()), 'cc.view_saved', 'cc_saved_views', v_id::text);
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.cc_delete_view(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_owner uuid := public.get_account_owner_id(); v_n integer;
BEGIN
  IF v_owner IS NULL OR NOT public.cc_access_ok() THEN RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.cc_saved_views WHERE id = p_id AND user_id = v_owner;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n > 0 THEN
    INSERT INTO public.audit_log (user_id, actor_id, actor_email, action, target_table, target_id)
    VALUES (v_owner, auth.uid(), (SELECT email FROM auth.users WHERE id = auth.uid()), 'cc.view_deleted', 'cc_saved_views', p_id::text);
  END IF;
  RETURN v_n > 0;
END $$;

-- 3. Digest recipients, send log
CREATE TABLE IF NOT EXISTS public.cc_digest_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  email text NOT NULL CHECK (char_length(email) <= 254 AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  unsubscribe_token uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  unsubscribed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cc_digest_recipient ON public.cc_digest_recipients (user_id, lower(email));
ALTER TABLE public.cc_digest_recipients ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cc_digest_recipients_select ON public.cc_digest_recipients;
CREATE POLICY cc_digest_recipients_select ON public.cc_digest_recipients FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.cc_is_owner());
REVOKE ALL ON public.cc_digest_recipients FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.cc_digest_recipients FROM authenticated;
GRANT SELECT (id, user_id, email, unsubscribed_at, created_at) ON public.cc_digest_recipients TO authenticated;

CREATE TABLE IF NOT EXISTS public.cc_digest_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  recipient_email text NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed', 'sent', 'failed')),
  error text CHECK (error IS NULL OR char_length(error) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_cc_digest_log_user ON public.cc_digest_log (user_id, created_at DESC);
ALTER TABLE public.cc_digest_log ENABLE ROW LEVEL SECURITY;  -- no policies: service role only
REVOKE ALL ON public.cc_digest_log FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_set_digest(p_enabled boolean, p_emails text[], p_lang text DEFAULT 'en') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_owner uuid := auth.uid(); v_list text[];
BEGIN
  IF v_owner IS NULL OR NOT public.cc_is_owner() THEN RAISE EXCEPTION 'owner only' USING ERRCODE = '42501'; END IF;
  IF p_lang NOT IN ('en', 'fa') THEN RAISE EXCEPTION 'invalid language' USING ERRCODE = '22023'; END IF;
  SELECT COALESCE(array_agg(DISTINCT lower(btrim(e))), '{}') INTO v_list FROM unnest(COALESCE(p_emails, '{}')) e WHERE btrim(e) <> '';
  IF cardinality(v_list) > 10 THEN RAISE EXCEPTION 'at most 10 recipients' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_list) e WHERE e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR char_length(e) > 254) THEN
    RAISE EXCEPTION 'invalid email address' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.cc_settings (user_id, digest_enabled, digest_lang, updated_by)
  VALUES (v_owner, COALESCE(p_enabled, false), p_lang, v_owner)
  ON CONFLICT (user_id) DO UPDATE SET digest_enabled = EXCLUDED.digest_enabled, digest_lang = EXCLUDED.digest_lang,
    updated_by = EXCLUDED.updated_by, updated_at = now();

  -- Unsubscribed rows are kept (a recipient's opt-out is never overridden by the owner).
  DELETE FROM public.cc_digest_recipients
   WHERE user_id = v_owner AND unsubscribed_at IS NULL AND lower(email) <> ALL (v_list);
  INSERT INTO public.cc_digest_recipients (user_id, email)
  SELECT v_owner, e FROM unnest(v_list) e ON CONFLICT (user_id, lower(email)) DO NOTHING;

  INSERT INTO public.audit_log (user_id, actor_id, actor_email, action, target_table, target_id)
  VALUES (v_owner, v_owner, (SELECT email FROM auth.users WHERE id = v_owner), 'cc.digest_configured', 'cc_settings', v_owner::text);
END $$;

-- 4. Service-role-only helpers for the digest edge function
CREATE OR REPLACE FUNCTION public.cc_digest_targets()
RETURNS TABLE (user_id uuid, email text, unsubscribe_token uuid, lang text, timezone text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT s.user_id, r.email, r.unsubscribe_token, s.digest_lang, s.timezone
  FROM public.cc_settings s JOIN public.cc_digest_recipients r ON r.user_id = s.user_id
  WHERE s.enabled AND s.digest_enabled AND r.unsubscribed_at IS NULL
  ORDER BY s.user_id, r.email;
$$;

CREATE OR REPLACE FUNCTION public.cc_digest_unsubscribe(p_token uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_n integer;
BEGIN
  UPDATE public.cc_digest_recipients SET unsubscribed_at = now() WHERE unsubscribe_token = p_token AND unsubscribed_at IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n > 0;
END $$;

CREATE OR REPLACE FUNCTION public.cc_digest_payload(p_owner uuid, p_as_of timestamptz DEFAULT now()) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v jsonb;
BEGIN
  -- Impersonate the owner for this transaction only so the gated cc_* functions evaluate for that tenant.
  PERFORM set_config('request.jwt.claim.sub', p_owner::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_owner, 'role', 'authenticated')::text, true);
  IF NOT public.cc_access_ok() THEN RETURN NULL; END IF;
  SELECT jsonb_build_object(
    'as_of', p_as_of, 'timezone', public.cc_tz(),
    'open_count', s.open_count, 'open_balance_cents', s.open_balance_cents,
    'cash_at_risk_cents', s.cash_at_risk_cents, 'dso_days', s.dso_days,
    'open_without_due_date', (SELECT open_without_due_date FROM public.cc_data_quality(p_as_of)),
    'actions', COALESCE((SELECT jsonb_agg(jsonb_build_object('invoice_number', q.invoice_number, 'customer_name', q.customer_name,
        'balance_cents', q.balance_cents, 'age_days', q.age_days, 'action', q.action, 'reason_code', q.reason_code))
        FROM public.cc_stuck_queue(p_as_of, 3) q), '[]'::jsonb)
  ) INTO v FROM public.cc_summary(p_as_of, 90) s;
  RETURN v;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['cc_invoice_list(timestamptz,text,text,boolean,boolean,integer,integer)', 'cc_save_view(text,jsonb)',
                           'cc_delete_view(uuid)', 'cc_set_digest(boolean,text[],text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['cc_digest_targets()', 'cc_digest_unsubscribe(uuid)', 'cc_digest_payload(uuid,timestamptz)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

COMMIT;
