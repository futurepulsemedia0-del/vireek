/*
  Sidecar Mode (Task D): use Vireek's cash-conversion features WITHOUT replacing the incumbent system,
  plus an anti-lock-in full export.

  STATUS: written against the uploaded zip + the live table list you pasted. NOT RUN. No Postgres was available
  while writing this, so syntax and behaviour are NOT verified by execution. The guard block below aborts the
  whole transaction (nothing is changed) if the live schema differs from what this file assumes.
  Run the read-only pre-flight queries A and B first, and run this inside a transaction (the file does).

  Tenancy: every table uses `user_id uuid NOT NULL DEFAULT public.get_account_owner_id()` (account-owner id),
  the repo-wide convention. If pre-flight A shows business_id TEXT on external_invoices, STOP: the guard will
  already have refused to run.

  Security model
    * RLS enabled on every new table. SELECT only, for authenticated users who pass can_run_data_imports().
    * No INSERT/UPDATE/DELETE policy and no grant for authenticated/anon. All writes go through the
      `sidecar-api` / `sidecar-full-export` edge functions (service role), which re-check permission, the
      feature flag and the kill switch, and write an audit event.
    * The two write RPCs are SECURITY DEFINER, callable by service_role only, and take the owner id explicitly.
    * Feature flag `sidecar_mode` and kill switch `sidecar_kill_switch` both default OFF.
    * Audit table is append-only (trigger blocks UPDATE/DELETE).

  Rollback: supabase/rollbacks/20290401000000_sidecar_mode_rollback.sql
*/

BEGIN;

-- 0. Guard: refuse to run against a schema we have not confirmed ---------------------------------------
DO $$
DECLARE t text; v_missing text[] := ARRAY[]::text[]; v_type text;
BEGIN
  FOREACH t IN ARRAY ARRAY['profiles','feature_flags','feature_flag_overrides','customers','jobs',
                           'external_invoices','external_invoice_lines','external_payments','export_jobs','ar_invoices'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN v_missing := v_missing || t; END IF;
  END LOOP;
  IF array_length(v_missing, 1) IS NOT NULL THEN
    RAISE EXCEPTION 'sidecar: missing prerequisite tables: % (run pre-flight A/B and send the output)', array_to_string(v_missing, ', ');
  END IF;
  IF to_regprocedure('public.get_account_owner_id()') IS NULL
     OR to_regprocedure('public.can_run_data_imports()') IS NULL
     OR to_regprocedure('public.can_export_data()') IS NULL
     OR to_regprocedure('public.external_ledger_guard()') IS NULL
     OR to_regprocedure('public.feature_flag_is_on(boolean,integer,text,uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'sidecar: prerequisite functions missing (get_account_owner_id, can_run_data_imports, can_export_data, external_ledger_guard, feature_flag_is_on)';
  END IF;
  FOREACH t IN ARRAY ARRAY['external_invoices','external_payments','customers','export_jobs'] LOOP
    SELECT data_type INTO v_type FROM information_schema.columns
     WHERE table_schema='public' AND table_name=t AND column_name = CASE WHEN t='customers' THEN 'id' ELSE 'user_id' END;
    IF v_type IS DISTINCT FROM 'uuid' THEN
      RAISE EXCEPTION 'sidecar: %.% is % (expected uuid). The live schema differs from the zip: run pre-flight A/B first.', t, CASE WHEN t='customers' THEN 'id' ELSE 'user_id' END, coalesce(v_type, 'missing');
    END IF;
  END LOOP;
END $$;

-- 1. Feature flag + kill switch (both OFF) ---------------------------------------------------------------
INSERT INTO feature_flags (key, name, description, enabled, rollout_pct)
VALUES ('sidecar_mode', 'Sidecar mode (keep your system, add ours)',
        'Read-only import of an incumbent system''s invoices/payments/customers/jobs with advisory Approval-to-Cash, reconciliation and a parallel-run report. Entitlement: enabled + rollout 0 + per-tenant override on.', false, 0)
ON CONFLICT (key) DO NOTHING;
INSERT INTO feature_flags (key, name, description, enabled, rollout_pct)
VALUES ('sidecar_kill_switch', 'Sidecar kill switch',
        'Emergency stop. When ENABLED, every Sidecar write path refuses to run for every tenant. Leave OFF in normal operation.', false, 0)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.sidecar_enabled_for(p_owner uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT public.feature_flag_is_on(f.enabled, f.rollout_pct, o.state, p_owner, f.key)
      FROM feature_flags f
      LEFT JOIN feature_flag_overrides o ON o.flag_id = f.id AND o.tenant_id = p_owner
     WHERE f.key = 'sidecar_mode'
  ), false)
  AND NOT COALESCE((SELECT k.enabled FROM feature_flags k WHERE k.key = 'sidecar_kill_switch'), false);
$$;
REVOKE ALL ON FUNCTION public.sidecar_enabled_for(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sidecar_enabled_for(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.sidecar_enabled()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$ SELECT public.sidecar_enabled_for(public.get_account_owner_id()); $$;
REVOKE ALL ON FUNCTION public.sidecar_enabled() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sidecar_enabled() TO authenticated;

-- 2. Tables ------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS external_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  source_system text NOT NULL CHECK (source_system IN ('quickbooks','servicetitan','jobber','housecall_pro','other')),
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
  connection_mode text NOT NULL CHECK (connection_mode IN ('csv','xlsx','oauth_read','api_read')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','error','disconnected')),
  qbo_connection_id uuid,                                  -- validated by the edge function (no FK: qbo_connections is not guaranteed)
  config jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size(config) <= 8192),   -- NON-secret settings only
  cursor jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size(cursor) <= 8192),
  retention_days integer CHECK (retention_days IS NULL OR retention_days BETWEEN 1 AND 3650),
  last_sync_at timestamptz,
  last_error_code text CHECK (last_error_code IS NULL OR char_length(last_error_code) <= 60),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  disconnected_at timestamptz,
  UNIQUE (user_id, source_system)                          -- one source per incumbent system per account
);

CREATE TABLE IF NOT EXISTS external_customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  external_source_id uuid NOT NULL REFERENCES external_sources(id) ON DELETE CASCADE,
  source_system text NOT NULL,
  source_id text NOT NULL CHECK (length(btrim(source_id)) > 0),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  email text CHECK (email IS NULL OR char_length(email) <= 320),
  phone text CHECK (phone IS NULL OR char_length(phone) <= 60),
  fingerprint text NOT NULL,
  raw_payload jsonb CHECK (raw_payload IS NULL OR pg_column_size(raw_payload) <= 65536),
  import_run_id uuid,
  imported_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, source_system, source_id)
);
CREATE INDEX IF NOT EXISTS idx_ext_customers_source ON external_customers(external_source_id);

CREATE TABLE IF NOT EXISTS external_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  external_source_id uuid NOT NULL REFERENCES external_sources(id) ON DELETE CASCADE,
  source_system text NOT NULL,
  source_id text NOT NULL CHECK (length(btrim(source_id)) > 0),
  customer_source_id text,
  title text CHECK (title IS NULL OR char_length(title) <= 300),
  status text NOT NULL DEFAULT 'unknown' CHECK (status IN ('draft','sent','paid','partial','void','unknown')),
  scheduled_on date,
  completed_on date,
  po_number text CHECK (po_number IS NULL OR char_length(po_number) <= 100),
  total_cents bigint,
  fingerprint text NOT NULL,
  raw_payload jsonb CHECK (raw_payload IS NULL OR pg_column_size(raw_payload) <= 65536),
  import_run_id uuid,
  imported_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, source_system, source_id)
);
CREATE INDEX IF NOT EXISTS idx_ext_jobs_source ON external_jobs(external_source_id);

-- extend the existing ledger tables (additive only; existing columns and constraints untouched)
ALTER TABLE external_invoices
  ADD COLUMN IF NOT EXISTS external_source_id uuid REFERENCES external_sources(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS po_number text,
  ADD COLUMN IF NOT EXISTS customer_name text,
  ADD COLUMN IF NOT EXISTS fingerprint text,
  ADD COLUMN IF NOT EXISTS raw_payload jsonb,
  ADD COLUMN IF NOT EXISTS import_run_id uuid,
  ADD COLUMN IF NOT EXISTS imported_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS vireek_invoice_id uuid;
ALTER TABLE external_payments
  ADD COLUMN IF NOT EXISTS external_source_id uuid REFERENCES external_sources(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS fingerprint text,
  ADD COLUMN IF NOT EXISTS raw_payload jsonb,
  ADD COLUMN IF NOT EXISTS import_run_id uuid,
  ADD COLUMN IF NOT EXISTS imported_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS applied_at timestamptz;        -- set when reconciliation applied it to Vireek (idempotency)
DO $$ BEGIN
  ALTER TABLE external_invoices ADD CONSTRAINT external_invoices_raw_payload_cap CHECK (raw_payload IS NULL OR pg_column_size(raw_payload) <= 65536);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE external_payments ADD CONSTRAINT external_payments_raw_payload_cap CHECK (raw_payload IS NULL OR pg_column_size(raw_payload) <= 65536);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_ext_invoices_source ON external_invoices(external_source_id);
CREATE INDEX IF NOT EXISTS idx_ext_payments_source ON external_payments(external_source_id);
CREATE INDEX IF NOT EXISTS idx_ext_invoices_number ON external_invoices(user_id, invoice_number);

-- human-confirmed mapping external customer -> Vireek customer (never a silent merge)
CREATE TABLE IF NOT EXISTS external_customer_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  external_customer_id uuid NOT NULL REFERENCES external_customers(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested','confirmed','rejected')),
  score numeric(4,3) CHECK (score IS NULL OR score BETWEEN 0 AND 1),
  reasons text[] NOT NULL DEFAULT '{}'::text[],
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (external_customer_id, customer_id),
  CHECK ((status = 'suggested') OR (decided_by IS NOT NULL AND decided_at IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_ext_customer_one_confirmed ON external_customer_matches(external_customer_id) WHERE status = 'confirmed';

CREATE TABLE IF NOT EXISTS sidecar_import_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  external_source_id uuid NOT NULL REFERENCES external_sources(id) ON DELETE CASCADE,
  entity text NOT NULL CHECK (entity IN ('invoices','payments','customers','jobs')),
  mode text NOT NULL CHECK (mode IN ('dry_run','commit')),
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','completed','failed','cancelled')),
  idempotency_key text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 8 AND 80),
  rows_read integer NOT NULL DEFAULT 0,
  inserted integer NOT NULL DEFAULT 0,
  updated integer NOT NULL DEFAULT 0,
  unchanged integer NOT NULL DEFAULT 0,
  duplicates integer NOT NULL DEFAULT 0,
  rejected integer NOT NULL DEFAULT 0,
  warnings integer NOT NULL DEFAULT 0,
  by_code jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size(by_code) <= 8192),
  error_code text CHECK (error_code IS NULL OR char_length(error_code) <= 60),
  created_by uuid,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_sidecar_runs_source ON sidecar_import_runs(external_source_id, started_at DESC);

-- review queue (reconciliation mismatches); details hold ids/amounts only, never names
CREATE TABLE IF NOT EXISTS sidecar_recon_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  external_source_id uuid NOT NULL REFERENCES external_sources(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('amount_mismatch','ambiguous_invoice','unmatched_invoice','unmatched_payment','duplicate_payment','overpayment','date_mismatch','status_without_payment')),
  key text NOT NULL CHECK (char_length(key) BETWEEN 1 AND 300),
  severity text NOT NULL CHECK (severity IN ('high','medium','low')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','dismissed')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size(details) <= 4096),
  resolution_note text CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 500),
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, external_source_id, key)
);
CREATE INDEX IF NOT EXISTS idx_sidecar_recon_open ON sidecar_recon_items(user_id, status, severity);

CREATE TABLE IF NOT EXISTS sidecar_advisories (
  external_invoice_id uuid PRIMARY KEY REFERENCES external_invoices(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  phase text NOT NULL CHECK (phase IN ('before_send','after_send')),
  likely_rejected boolean NOT NULL,
  findings jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (pg_column_size(findings) <= 8192),
  checklist jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (pg_column_size(checklist) <= 4096),
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  acknowledged_by uuid,
  acknowledged_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_sidecar_adv_user ON sidecar_advisories(user_id, likely_rejected);

CREATE TABLE IF NOT EXISTS sidecar_parallel_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  external_source_id uuid NOT NULL REFERENCES external_sources(id) ON DELETE CASCADE,
  week_start date NOT NULL,
  verdict text NOT NULL CHECK (verdict IN ('in_sync','minor_drift','investigate')),
  report jsonb NOT NULL CHECK (pg_column_size(report) <= 8192),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, external_source_id, week_start)
);

CREATE TABLE IF NOT EXISTS sidecar_audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  actor_id uuid,
  event text NOT NULL CHECK (char_length(event) BETWEEN 1 AND 60),
  subject text CHECK (subject IS NULL OR char_length(subject) <= 200),
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size(details) <= 4096),   -- ids/counts only, never PII
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sidecar_audit_user ON sidecar_audit_events(user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.sidecar_audit_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'sidecar_audit_events is append-only' USING ERRCODE = '42501';
END $$;
DROP TRIGGER IF EXISTS trg_sidecar_audit_immutable ON sidecar_audit_events;
CREATE TRIGGER trg_sidecar_audit_immutable BEFORE UPDATE OR DELETE ON sidecar_audit_events
  FOR EACH ROW EXECUTE FUNCTION public.sidecar_audit_immutable();

-- 3. RLS: read-only for permitted members, writes only through service-role edge functions -------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['external_sources','external_customers','external_jobs','external_customer_matches','sidecar_import_runs',
                           'sidecar_recon_items','sidecar_advisories','sidecar_parallel_reports','sidecar_audit_events'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'select_' || t, t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id() AND public.can_run_data_imports())', 'select_' || t, t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM authenticated, anon', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
  END LOOP;
END $$;
-- the new columns on external_invoices / external_payments inherit their existing read-only policies.

-- 4. Write RPC: idempotent upsert of one validated batch (service_role only) -------------------------------------
CREATE OR REPLACE FUNCTION public.sidecar_apply_batch(p_owner uuid, p_source uuid, p_run uuid, p_entity text, p_rows jsonb, p_commit boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sys text; v_ins int := 0; v_upd int := 0; v_same int := 0;
BEGIN
  IF p_entity NOT IN ('invoices','payments','customers','jobs') THEN
    RAISE EXCEPTION 'sidecar_bad_entity' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows) = 0 OR jsonb_array_length(p_rows) > 500 THEN
    RAISE EXCEPTION 'sidecar_bad_batch' USING ERRCODE = '22023';
  END IF;
  SELECT s.source_system INTO v_sys FROM external_sources s
   WHERE s.id = p_source AND s.user_id = p_owner AND s.status = 'active';
  IF v_sys IS NULL THEN
    RAISE EXCEPTION 'sidecar_source_not_found' USING ERRCODE = '42501';
  END IF;
  IF NOT public.sidecar_enabled_for(p_owner) THEN
    RAISE EXCEPTION 'sidecar_disabled' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('vireek.external_import', 'on', true);

  IF p_entity = 'invoices' THEN
    SELECT count(*) FILTER (WHERE e.id IS NULL),
           count(*) FILTER (WHERE e.id IS NOT NULL AND e.fingerprint IS DISTINCT FROM r.fingerprint),
           count(*) FILTER (WHERE e.id IS NOT NULL AND e.fingerprint = r.fingerprint)
      INTO v_ins, v_upd, v_same
      FROM jsonb_to_recordset(p_rows) AS r(source_id text, fingerprint text)
      LEFT JOIN external_invoices e ON e.user_id = p_owner AND e.source_system = v_sys AND e.source_id = r.source_id;
    IF p_commit THEN
      INSERT INTO external_invoices (user_id, source_system, source_id, external_source_id, invoice_number, customer_source_id, customer_name,
                                     job_source_id, po_number, status, issued_on, due_on, paid_on, subtotal_cents, tax_cents, total_cents,
                                     balance_cents, fingerprint, raw_payload, import_run_id)
      SELECT p_owner, v_sys, r.source_id, p_source, r.invoice_number, r.customer_source_id, r.customer_name, r.job_source_id, r.po_number,
             r.status, r.issued_on, r.due_on, r.paid_on, r.subtotal_cents, r.tax_cents, r.total_cents, r.balance_cents, r.fingerprint, r.raw_payload, p_run
        FROM jsonb_to_recordset(p_rows) AS r(source_id text, invoice_number text, customer_source_id text, customer_name text, job_source_id text,
             po_number text, status text, issued_on date, due_on date, paid_on date, subtotal_cents bigint, tax_cents bigint, total_cents bigint,
             balance_cents bigint, fingerprint text, raw_payload jsonb)
      ON CONFLICT (user_id, source_system, source_id) DO UPDATE SET
             external_source_id = EXCLUDED.external_source_id, invoice_number = EXCLUDED.invoice_number, customer_source_id = EXCLUDED.customer_source_id,
             customer_name = EXCLUDED.customer_name, job_source_id = EXCLUDED.job_source_id, po_number = EXCLUDED.po_number, status = EXCLUDED.status,
             issued_on = EXCLUDED.issued_on, due_on = EXCLUDED.due_on, paid_on = EXCLUDED.paid_on, subtotal_cents = EXCLUDED.subtotal_cents,
             tax_cents = EXCLUDED.tax_cents, total_cents = EXCLUDED.total_cents, balance_cents = EXCLUDED.balance_cents,
             fingerprint = EXCLUDED.fingerprint, raw_payload = EXCLUDED.raw_payload, import_run_id = EXCLUDED.import_run_id,
             last_seen_at = now(), updated_at = now()
       WHERE external_invoices.fingerprint IS DISTINCT FROM EXCLUDED.fingerprint;
      UPDATE external_invoices e SET last_seen_at = now()
        FROM jsonb_to_recordset(p_rows) AS r(source_id text, fingerprint text)
       WHERE e.user_id = p_owner AND e.source_system = v_sys AND e.source_id = r.source_id AND e.fingerprint = r.fingerprint;
      -- payments that arrived before their invoice get linked now
      UPDATE external_payments p SET invoice_id = i.id
        FROM external_invoices i
       WHERE p.user_id = p_owner AND p.source_system = v_sys AND p.invoice_id IS NULL AND p.invoice_source_id IS NOT NULL
         AND i.user_id = p_owner AND i.source_system = v_sys AND i.source_id = p.invoice_source_id;
    END IF;

  ELSIF p_entity = 'payments' THEN
    SELECT count(*) FILTER (WHERE e.id IS NULL),
           count(*) FILTER (WHERE e.id IS NOT NULL AND e.fingerprint IS DISTINCT FROM r.fingerprint),
           count(*) FILTER (WHERE e.id IS NOT NULL AND e.fingerprint = r.fingerprint)
      INTO v_ins, v_upd, v_same
      FROM jsonb_to_recordset(p_rows) AS r(source_id text, fingerprint text)
      LEFT JOIN external_payments e ON e.user_id = p_owner AND e.source_system = v_sys AND e.source_id = r.source_id;
    IF p_commit THEN
      INSERT INTO external_payments (user_id, source_system, source_id, external_source_id, invoice_id, invoice_source_id, amount_cents, method,
                                     paid_on, reference, fingerprint, raw_payload, import_run_id)
      SELECT p_owner, v_sys, r.source_id, p_source,
             (SELECT i.id FROM external_invoices i WHERE i.user_id = p_owner AND i.source_system = v_sys AND i.source_id = r.invoice_source_id),
             r.invoice_source_id, r.amount_cents, r.method, r.paid_on, r.reference, r.fingerprint, r.raw_payload, p_run
        FROM jsonb_to_recordset(p_rows) AS r(source_id text, invoice_source_id text, amount_cents bigint, method text, paid_on date, reference text,
             fingerprint text, raw_payload jsonb)
      ON CONFLICT (user_id, source_system, source_id) DO UPDATE SET
             external_source_id = EXCLUDED.external_source_id, invoice_id = EXCLUDED.invoice_id, invoice_source_id = EXCLUDED.invoice_source_id,
             amount_cents = EXCLUDED.amount_cents, method = EXCLUDED.method, paid_on = EXCLUDED.paid_on, reference = EXCLUDED.reference,
             fingerprint = EXCLUDED.fingerprint, raw_payload = EXCLUDED.raw_payload, import_run_id = EXCLUDED.import_run_id, last_seen_at = now()
       WHERE external_payments.fingerprint IS DISTINCT FROM EXCLUDED.fingerprint;
      UPDATE external_payments e SET last_seen_at = now()
        FROM jsonb_to_recordset(p_rows) AS r(source_id text, fingerprint text)
       WHERE e.user_id = p_owner AND e.source_system = v_sys AND e.source_id = r.source_id AND e.fingerprint = r.fingerprint;
    END IF;

  ELSIF p_entity = 'customers' THEN
    SELECT count(*) FILTER (WHERE e.id IS NULL),
           count(*) FILTER (WHERE e.id IS NOT NULL AND e.fingerprint IS DISTINCT FROM r.fingerprint),
           count(*) FILTER (WHERE e.id IS NOT NULL AND e.fingerprint = r.fingerprint)
      INTO v_ins, v_upd, v_same
      FROM jsonb_to_recordset(p_rows) AS r(source_id text, fingerprint text)
      LEFT JOIN external_customers e ON e.user_id = p_owner AND e.source_system = v_sys AND e.source_id = r.source_id;
    IF p_commit THEN
      INSERT INTO external_customers (user_id, external_source_id, source_system, source_id, name, email, phone, fingerprint, raw_payload, import_run_id)
      SELECT p_owner, p_source, v_sys, r.source_id, r.name, r.email, r.phone, r.fingerprint, r.raw_payload, p_run
        FROM jsonb_to_recordset(p_rows) AS r(source_id text, name text, email text, phone text, fingerprint text, raw_payload jsonb)
      ON CONFLICT (user_id, source_system, source_id) DO UPDATE SET
             external_source_id = EXCLUDED.external_source_id, name = EXCLUDED.name, email = EXCLUDED.email, phone = EXCLUDED.phone,
             fingerprint = EXCLUDED.fingerprint, raw_payload = EXCLUDED.raw_payload, import_run_id = EXCLUDED.import_run_id,
             last_seen_at = now(), updated_at = now()
       WHERE external_customers.fingerprint IS DISTINCT FROM EXCLUDED.fingerprint;
      UPDATE external_customers e SET last_seen_at = now()
        FROM jsonb_to_recordset(p_rows) AS r(source_id text, fingerprint text)
       WHERE e.user_id = p_owner AND e.source_system = v_sys AND e.source_id = r.source_id AND e.fingerprint = r.fingerprint;
    END IF;

  ELSE -- jobs
    SELECT count(*) FILTER (WHERE e.id IS NULL),
           count(*) FILTER (WHERE e.id IS NOT NULL AND e.fingerprint IS DISTINCT FROM r.fingerprint),
           count(*) FILTER (WHERE e.id IS NOT NULL AND e.fingerprint = r.fingerprint)
      INTO v_ins, v_upd, v_same
      FROM jsonb_to_recordset(p_rows) AS r(source_id text, fingerprint text)
      LEFT JOIN external_jobs e ON e.user_id = p_owner AND e.source_system = v_sys AND e.source_id = r.source_id;
    IF p_commit THEN
      INSERT INTO external_jobs (user_id, external_source_id, source_system, source_id, customer_source_id, title, status, scheduled_on,
                                 completed_on, po_number, total_cents, fingerprint, raw_payload, import_run_id)
      SELECT p_owner, p_source, v_sys, r.source_id, r.customer_source_id, r.title, r.status, r.scheduled_on, r.completed_on, r.po_number,
             r.total_cents, r.fingerprint, r.raw_payload, p_run
        FROM jsonb_to_recordset(p_rows) AS r(source_id text, customer_source_id text, title text, status text, scheduled_on date, completed_on date,
             po_number text, total_cents bigint, fingerprint text, raw_payload jsonb)
      ON CONFLICT (user_id, source_system, source_id) DO UPDATE SET
             external_source_id = EXCLUDED.external_source_id, customer_source_id = EXCLUDED.customer_source_id, title = EXCLUDED.title,
             status = EXCLUDED.status, scheduled_on = EXCLUDED.scheduled_on, completed_on = EXCLUDED.completed_on, po_number = EXCLUDED.po_number,
             total_cents = EXCLUDED.total_cents, fingerprint = EXCLUDED.fingerprint, raw_payload = EXCLUDED.raw_payload,
             import_run_id = EXCLUDED.import_run_id, last_seen_at = now(), updated_at = now()
       WHERE external_jobs.fingerprint IS DISTINCT FROM EXCLUDED.fingerprint;
      UPDATE external_jobs e SET last_seen_at = now()
        FROM jsonb_to_recordset(p_rows) AS r(source_id text, fingerprint text)
       WHERE e.user_id = p_owner AND e.source_system = v_sys AND e.source_id = r.source_id AND e.fingerprint = r.fingerprint;
    END IF;
  END IF;

  UPDATE sidecar_import_runs
     SET inserted = inserted + v_ins, updated = updated + v_upd, unchanged = unchanged + v_same
   WHERE id = p_run AND user_id = p_owner;
  UPDATE external_sources SET last_sync_at = now(), updated_at = now() WHERE id = p_source AND user_id = p_owner AND p_commit;

  RETURN jsonb_build_object('inserted', v_ins, 'updated', v_upd, 'unchanged', v_same, 'committed', p_commit);
END $$;
REVOKE ALL ON FUNCTION public.sidecar_apply_batch(uuid, uuid, uuid, text, jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sidecar_apply_batch(uuid, uuid, uuid, text, jsonb, boolean) TO service_role;

-- 5. Disconnect / purge (service_role only) -----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sidecar_disconnect_source(p_owner uuid, p_source uuid, p_purge boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_pay int := 0; v_inv int := 0; v_cus int := 0; v_job int := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM external_sources WHERE id = p_source AND user_id = p_owner) THEN
    RAISE EXCEPTION 'sidecar_source_not_found' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('vireek.external_import', 'on', true);
  IF p_purge THEN
    DELETE FROM sidecar_recon_items WHERE external_source_id = p_source AND user_id = p_owner;
    DELETE FROM sidecar_parallel_reports WHERE external_source_id = p_source AND user_id = p_owner;
    DELETE FROM external_payments WHERE external_source_id = p_source AND user_id = p_owner;
    GET DIAGNOSTICS v_pay = ROW_COUNT;
    DELETE FROM external_invoice_lines WHERE user_id = p_owner
      AND invoice_id IN (SELECT i.id FROM external_invoices i WHERE i.external_source_id = p_source AND i.user_id = p_owner);
    DELETE FROM external_invoices WHERE external_source_id = p_source AND user_id = p_owner;  -- advisories cascade
    GET DIAGNOSTICS v_inv = ROW_COUNT;
    DELETE FROM external_jobs WHERE external_source_id = p_source AND user_id = p_owner;
    GET DIAGNOSTICS v_job = ROW_COUNT;
    DELETE FROM external_customers WHERE external_source_id = p_source AND user_id = p_owner;  -- matches cascade
    GET DIAGNOSTICS v_cus = ROW_COUNT;
  END IF;
  UPDATE external_sources
     SET status = 'disconnected', disconnected_at = now(), updated_at = now(), cursor = '{}'::jsonb, qbo_connection_id = NULL
   WHERE id = p_source AND user_id = p_owner;
  RETURN jsonb_build_object('purged', p_purge, 'payments', v_pay, 'invoices', v_inv, 'jobs', v_job, 'customers', v_cus);
END $$;
REVOKE ALL ON FUNCTION public.sidecar_disconnect_source(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sidecar_disconnect_source(uuid, uuid, boolean) TO service_role;

-- retention: delete external rows not seen for retention_days (service_role; schedule it like your other cleanup jobs)
CREATE OR REPLACE FUNCTION public.sidecar_purge_expired()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_total int := 0; v_n int; s record;
BEGIN
  PERFORM set_config('vireek.external_import', 'on', true);
  FOR s IN SELECT id, user_id, retention_days FROM external_sources WHERE retention_days IS NOT NULL AND status <> 'disconnected' LOOP
    DELETE FROM external_payments  WHERE external_source_id = s.id AND last_seen_at < now() - make_interval(days => s.retention_days);
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    DELETE FROM external_invoices  WHERE external_source_id = s.id AND last_seen_at < now() - make_interval(days => s.retention_days);
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    DELETE FROM external_jobs      WHERE external_source_id = s.id AND last_seen_at < now() - make_interval(days => s.retention_days);
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
    DELETE FROM external_customers WHERE external_source_id = s.id AND last_seen_at < now() - make_interval(days => s.retention_days);
    GET DIAGNOSTICS v_n = ROW_COUNT; v_total := v_total + v_n;
  END LOOP;
  RETURN v_total;
END $$;
REVOKE ALL ON FUNCTION public.sidecar_purge_expired() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sidecar_purge_expired() TO service_role;

-- 6. Full-export support ---------------------------------------------------------------------------------------------
-- 6a. every public base table with its candidate tenant columns (the planner decides; ambiguity => unclassified)
CREATE OR REPLACE FUNCTION public.sidecar_export_inventory()
RETURNS TABLE (table_name text, candidates text[])
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, information_schema
AS $$
  SELECT t.table_name::text,
         COALESCE(ARRAY(SELECT c.column_name::text FROM information_schema.columns c
                         WHERE c.table_schema = 'public' AND c.table_name = t.table_name
                           AND c.column_name IN ('user_id','business_id','account_owner_id','owner_id','tenant_id')
                         ORDER BY c.column_name), ARRAY[]::text[])
    FROM information_schema.tables t
   WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'
   ORDER BY t.table_name;
$$;
REVOKE ALL ON FUNCTION public.sidecar_export_inventory() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sidecar_export_inventory() TO service_role;

-- 6a2. single-column foreign keys: child-table export rules are DERIVED from these (no hand-maintained registry)
CREATE OR REPLACE FUNCTION public.sidecar_export_fks()
RETURNS TABLE (child_table text, child_column text, parent_table text, parent_column text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT cl.relname::text, ca.attname::text, pl.relname::text, pa.attname::text
    FROM pg_constraint c
    JOIN pg_class cl ON cl.oid = c.conrelid
    JOIN pg_namespace cn ON cn.oid = cl.relnamespace AND cn.nspname = 'public'
    JOIN pg_class pl ON pl.oid = c.confrelid
    JOIN pg_namespace pn ON pn.oid = pl.relnamespace AND pn.nspname = 'public'
    JOIN pg_attribute ca ON ca.attrelid = c.conrelid AND ca.attnum = c.conkey[1]
    JOIN pg_attribute pa ON pa.attrelid = c.confrelid AND pa.attnum = c.confkey[1]
   WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1
   ORDER BY 1, 2, 3;
$$;
REVOKE ALL ON FUNCTION public.sidecar_export_fks() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sidecar_export_fks() TO service_role;

-- 6b. attachments manifest (metadata only; files are not copied): objects under the owner's folder in every bucket
CREATE OR REPLACE FUNCTION public.sidecar_export_storage_manifest(p_owner uuid)
RETURNS TABLE (bucket_id text, object_name text, size_bytes bigint, mime_type text, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, storage
AS $$
  SELECT o.bucket_id::text, o.name::text, NULLIF(o.metadata ->> 'size', '')::bigint, o.metadata ->> 'mimetype', o.created_at
    FROM storage.objects o
   WHERE (storage.foldername(o.name))[1] = p_owner::text
   ORDER BY o.bucket_id, o.name
   LIMIT 200000;
$$;
REVOKE ALL ON FUNCTION public.sidecar_export_storage_manifest(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sidecar_export_storage_manifest(uuid) TO service_role;

-- 6c. allow ZIP in export_jobs (drop ANY check on `format` that does not already allow 'zip', then add ours)
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'public.export_jobs'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) ILIKE '%format%' AND pg_get_constraintdef(oid) NOT ILIKE '%zip%' LOOP
    EXECUTE format('ALTER TABLE public.export_jobs DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
DO $$ BEGIN
  ALTER TABLE public.export_jobs ADD CONSTRAINT export_jobs_format_check_v2 CHECK (format IN ('csv','xlsx','pdf','zip'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 6d. private bucket for the archive (no storage.objects policies on purpose: service role + signed URLs only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('tenant-full-exports', 'tenant-full-exports', false, 1073741824, ARRAY['application/zip'])
ON CONFLICT (id) DO NOTHING;

-- 7. Reconciliation write helpers (the ledger guard blocks direct UPDATEs, so these set the import GUC) ----------------
-- claim / release a payment so it is applied to Vireek at most once even under concurrent runs
CREATE OR REPLACE FUNCTION public.sidecar_mark_payment_applied(p_owner uuid, p_payment uuid, p_applied boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_n int;
BEGIN
  PERFORM set_config('vireek.external_import', 'on', true);
  IF p_applied THEN
    UPDATE external_payments SET applied_at = now() WHERE id = p_payment AND user_id = p_owner AND applied_at IS NULL;
  ELSE
    UPDATE external_payments SET applied_at = NULL WHERE id = p_payment AND user_id = p_owner;
  END IF;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n > 0;
END $$;
REVOKE ALL ON FUNCTION public.sidecar_mark_payment_applied(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sidecar_mark_payment_applied(uuid, uuid, boolean) TO service_role;

-- link an external invoice to a Vireek invoice of the SAME owner (or clear the link with NULL)
CREATE OR REPLACE FUNCTION public.sidecar_link_invoice(p_owner uuid, p_ext_invoice uuid, p_vireek_invoice uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_n int;
BEGIN
  PERFORM set_config('vireek.external_import', 'on', true);
  UPDATE external_invoices
     SET vireek_invoice_id = p_vireek_invoice, updated_at = now()
   WHERE id = p_ext_invoice AND user_id = p_owner
     AND (p_vireek_invoice IS NULL OR EXISTS (SELECT 1 FROM ar_invoices a WHERE a.id = p_vireek_invoice AND a.user_id = p_owner));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n > 0;
END $$;
REVOKE ALL ON FUNCTION public.sidecar_link_invoice(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sidecar_link_invoice(uuid, uuid, uuid) TO service_role;

COMMIT;
