/*
  # Manufacturer warranty claim exports: per-manufacturer profiles, export log, follow-up tracking

  ## What already existed (verified, NOT duplicated)
  - warranty_claims (job, equipment, failure, parts cost, labor cost, status, claim/RMA numbers) and the claim workflow
    with its audited status transitions: 20261121000000_warranty_claim_recovery_os.sql, 20280210000000_warranty_claim_recovery_workflow.sql.
  - warranty_claim_packet(claim) RPC: the claim object compiled live from equipment, warranty_registrations, jobs,
    inventory usage and approved timesheets. Exports read THIS, they do not rebuild it.
  - Warranty Intelligence: equipment.warranty_expires_at (+ alerts), which the packet already uses.

  ## What this adds
    warranty_export_profiles   An account's column layouts per manufacturer (CSV/PDF). Data, not code. Each profile must
                               state where its columns come from (spec_reference). Nothing manufacturer-specific is seeded:
                               no manufacturer format is documented in this repository, and none is invented.
    warranty_claim_exports     Append-only log: which profile/format was exported for which claim, when, by whom, with the SHA-256
                               of the file (client-computed, so sender-asserted).
    warranty_claim_followups   Append-only manufacturer-side status notes and follow-up dates (info requested, manufacturer
                               status as they state it, reminders). The claim's own status machine is NOT touched.

  ## Security
  - user_id = account owner on every row; SELECT for all account members, writes only through office-role checks.
  - Export log and follow-ups have no client INSERT/UPDATE/DELETE: SECURITY DEFINER functions only.
  - Profile columns are validated in the database against the same allow-list as src/lib/warrantyManufacturerExport.ts.

  ## Not done
  - No manufacturer API integration: none is documented in this repository.
  - No scheduled reminder for follow-up dates (the dashboard lists overdue follow-ups; a daily notification is an open decision).

  Idempotent. Run after 20280210000000_warranty_claim_recovery_workflow.sql. No backfill.

  ## Rollback
  DROP FUNCTION IF EXISTS public.warranty_claim_log_export(uuid,text,uuid,text,text,text,text,text,integer,text[]);
  DROP FUNCTION IF EXISTS public.warranty_claim_add_followup(uuid,text,text,text,date,date);
  DROP FUNCTION IF EXISTS public.warranty_claim_resolve_followup(uuid);
  DROP TABLE IF EXISTS public.warranty_claim_followups, public.warranty_claim_exports, public.warranty_export_profiles;
  DROP FUNCTION IF EXISTS public.warranty_export_columns_valid(jsonb,text);
*/

-- =============================================================
-- 1. COLUMN ALLOW-LIST (mirror of EXPORT_SOURCES in src/lib/warrantyManufacturerExport.ts)
-- =============================================================

CREATE OR REPLACE FUNCTION public.warranty_export_columns_valid(p_cols jsonb, p_layout text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT p_cols IS NOT NULL
    AND jsonb_typeof(p_cols) = 'array'
    AND jsonb_array_length(p_cols) BETWEEN 1 AND 60
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_cols) e
      WHERE jsonb_typeof(e) <> 'object'
         OR jsonb_typeof(e -> 'header') IS DISTINCT FROM 'string'
         OR char_length(btrim(e ->> 'header')) NOT BETWEEN 1 AND 80
         OR (e ->> 'source') IS NULL
         OR (e ->> 'source') <> ALL (ARRAY[
              'claim_number','rma_number','claim_status','submitted_date','claim_deadline',
              'manufacturer','distributor','model_number','serial_number','install_date','warranty_expires_at',
              'unit_registered','warranty_status_at_failure',
              'customer_name','customer_phone','property_address',
              'job_completed_date','service_type',
              'failure_date','failure_description','failed_part',
              'part_number','part_name','part_quantity','part_unit_cost','part_line_total',
              'parts_total','labor_hours','labor_cost','claimed_amount','photo_count'])
         OR (p_layout = 'claim' AND (e ->> 'source') = ANY (ARRAY['part_number','part_name','part_quantity','part_unit_cost','part_line_total']))
         OR ((e -> 'required') IS NOT NULL AND jsonb_typeof(e -> 'required') <> 'boolean')
    )
    AND (SELECT count(DISTINCT lower(btrim(e ->> 'header'))) FROM jsonb_array_elements(p_cols) e) = jsonb_array_length(p_cols);
$$;

-- =============================================================
-- 2. PROFILES
-- =============================================================

CREATE TABLE IF NOT EXISTS public.warranty_export_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id() REFERENCES public.profiles(id) ON DELETE CASCADE,
  key text NOT NULL CHECK (key ~ '^[a-z0-9_]{2,40}$'),
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 2 AND 120),
  format text NOT NULL CHECK (format IN ('csv', 'pdf')),
  layout text NOT NULL CHECK (layout IN ('claim', 'part_lines')),
  columns jsonb NOT NULL,
  delimiter text NOT NULL DEFAULT ',' CHECK (delimiter IN (',', ';', E'\t')),
  include_bom boolean NOT NULL DEFAULT true,
  manufacturer_match text[] NOT NULL DEFAULT '{}' CHECK (cardinality(manufacturer_match) <= 20),
  spec_reference text NOT NULL CHECK (char_length(btrim(spec_reference)) BETWEEN 5 AND 300),
  active boolean NOT NULL DEFAULT true,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, key),
  CONSTRAINT warranty_export_profiles_columns_ok CHECK (public.warranty_export_columns_valid(columns, layout))
);
CREATE INDEX IF NOT EXISTS idx_warranty_export_profiles_account ON public.warranty_export_profiles (user_id) WHERE active;

DROP TRIGGER IF EXISTS trg_warranty_export_profiles_updated_at ON public.warranty_export_profiles;
CREATE TRIGGER trg_warranty_export_profiles_updated_at
  BEFORE UPDATE ON public.warranty_export_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.warranty_export_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "wep_select" ON public.warranty_export_profiles;
CREATE POLICY "wep_select" ON public.warranty_export_profiles FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id());
DROP POLICY IF EXISTS "wep_insert" ON public.warranty_export_profiles;
CREATE POLICY "wep_insert" ON public.warranty_export_profiles FOR INSERT TO authenticated
  WITH CHECK (user_id = public.get_account_owner_id() AND public.warranty_recovery_can_manage());
DROP POLICY IF EXISTS "wep_update" ON public.warranty_export_profiles;
CREATE POLICY "wep_update" ON public.warranty_export_profiles FOR UPDATE TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.warranty_recovery_can_manage())
  WITH CHECK (user_id = public.get_account_owner_id() AND public.warranty_recovery_can_manage());
DROP POLICY IF EXISTS "wep_delete" ON public.warranty_export_profiles;
CREATE POLICY "wep_delete" ON public.warranty_export_profiles FOR DELETE TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.warranty_recovery_can_manage());
REVOKE ALL ON public.warranty_export_profiles FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.warranty_export_profiles TO authenticated;
GRANT ALL ON public.warranty_export_profiles TO service_role;

-- =============================================================
-- 3. EXPORT LOG (append-only)
-- =============================================================

CREATE TABLE IF NOT EXISTS public.warranty_claim_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  claim_id uuid NOT NULL REFERENCES public.warranty_claims(id) ON DELETE CASCADE,
  profile_key text NOT NULL CHECK (profile_key ~ '^[a-z0-9_]{2,40}$'),
  profile_id uuid REFERENCES public.warranty_export_profiles(id) ON DELETE SET NULL,
  profile_label text NOT NULL CHECK (char_length(profile_label) BETWEEN 2 AND 120),
  format text NOT NULL CHECK (format IN ('csv', 'pdf')),
  layout text NOT NULL CHECK (layout IN ('claim', 'part_lines')),
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 200),
  content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  row_count integer NOT NULL CHECK (row_count BETWEEN 0 AND 500),
  missing_required text[] NOT NULL DEFAULT '{}' CHECK (cardinality(missing_required) <= 60),
  claim_status text NOT NULL,
  exported_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_warranty_claim_exports_claim ON public.warranty_claim_exports (claim_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_warranty_claim_exports_account ON public.warranty_claim_exports (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.warranty_append_only()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Deletes are allowed only as the cascade from an already-deleted claim (claim or account erasure).
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM public.warranty_claims WHERE id = OLD.claim_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'WARRANTY_APPEND_ONLY' USING ERRCODE = '42501';
END;
$$;
DROP TRIGGER IF EXISTS trg_warranty_claim_exports_append_only ON public.warranty_claim_exports;
CREATE TRIGGER trg_warranty_claim_exports_append_only
  BEFORE UPDATE OR DELETE ON public.warranty_claim_exports
  FOR EACH ROW EXECUTE FUNCTION public.warranty_append_only();

ALTER TABLE public.warranty_claim_exports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "wce_exports_select" ON public.warranty_claim_exports;
CREATE POLICY "wce_exports_select" ON public.warranty_claim_exports FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id());
REVOKE ALL ON public.warranty_claim_exports FROM anon, authenticated;
GRANT SELECT ON public.warranty_claim_exports TO authenticated;
GRANT ALL ON public.warranty_claim_exports TO service_role;

CREATE OR REPLACE FUNCTION public.warranty_claim_log_export(
  p_claim uuid, p_profile_key text, p_profile_id uuid, p_profile_label text, p_format text, p_layout text,
  p_file_name text, p_sha256 text, p_row_count integer, p_missing text[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  c public.warranty_claims;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL OR NOT public.warranty_recovery_can_manage() THEN
    RAISE EXCEPTION 'WARRANTY_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO c FROM public.warranty_claims WHERE id = p_claim AND user_id = v_owner AND claim_type = 'manufacturer';
  IF NOT FOUND THEN RAISE EXCEPTION 'WARRANTY_CLAIM_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF p_profile_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.warranty_export_profiles WHERE id = p_profile_id AND user_id = v_owner) THEN
    RAISE EXCEPTION 'WARRANTY_PROFILE_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.warranty_claim_exports (user_id, claim_id, profile_key, profile_id, profile_label, format, layout, file_name,
                                             content_sha256, row_count, missing_required, claim_status)
  VALUES (v_owner, c.id, p_profile_key, p_profile_id, p_profile_label, p_format, p_layout, p_file_name, p_sha256, p_row_count,
          COALESCE(p_missing, '{}'), c.status)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.warranty_claim_log_export(uuid, text, uuid, text, text, text, text, text, integer, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.warranty_claim_log_export(uuid, text, uuid, text, text, text, text, text, integer, text[]) TO authenticated;

-- =============================================================
-- 4. FOLLOW-UPS (manufacturer-side status tracking; append-only except resolving)
-- =============================================================

CREATE TABLE IF NOT EXISTS public.warranty_claim_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  claim_id uuid NOT NULL REFERENCES public.warranty_claims(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('manufacturer_update', 'info_requested', 'info_sent', 'reminder', 'note')),
  manufacturer_status text CHECK (manufacturer_status IS NULL OR char_length(manufacturer_status) BETWEEN 1 AND 120),
  note text CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 1000),
  occurred_on date NOT NULL DEFAULT current_date,
  follow_up_on date,
  resolved_at timestamptz,
  resolved_by uuid,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (follow_up_on IS NULL OR follow_up_on >= occurred_on),
  CHECK (kind <> 'reminder' OR follow_up_on IS NOT NULL),
  CHECK (manufacturer_status IS NOT NULL OR note IS NOT NULL OR follow_up_on IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_warranty_followups_claim ON public.warranty_claim_followups (claim_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_warranty_followups_due ON public.warranty_claim_followups (user_id, follow_up_on)
  WHERE resolved_at IS NULL AND follow_up_on IS NOT NULL;

CREATE OR REPLACE FUNCTION public.warranty_followups_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM public.warranty_claims WHERE id = OLD.claim_id) THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'WARRANTY_APPEND_ONLY' USING ERRCODE = '42501';
  END IF;
  -- UPDATE: only "resolve" (once) is allowed.
  IF OLD.resolved_at IS NOT NULL
     OR NEW.id IS DISTINCT FROM OLD.id OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.claim_id IS DISTINCT FROM OLD.claim_id
     OR NEW.kind IS DISTINCT FROM OLD.kind OR NEW.manufacturer_status IS DISTINCT FROM OLD.manufacturer_status
     OR NEW.note IS DISTINCT FROM OLD.note OR NEW.occurred_on IS DISTINCT FROM OLD.occurred_on
     OR NEW.follow_up_on IS DISTINCT FROM OLD.follow_up_on OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'WARRANTY_APPEND_ONLY' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_warranty_followups_guard ON public.warranty_claim_followups;
CREATE TRIGGER trg_warranty_followups_guard
  BEFORE UPDATE OR DELETE ON public.warranty_claim_followups
  FOR EACH ROW EXECUTE FUNCTION public.warranty_followups_guard();

ALTER TABLE public.warranty_claim_followups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "wcf_select" ON public.warranty_claim_followups;
CREATE POLICY "wcf_select" ON public.warranty_claim_followups FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id());
REVOKE ALL ON public.warranty_claim_followups FROM anon, authenticated;
GRANT SELECT ON public.warranty_claim_followups TO authenticated;
GRANT ALL ON public.warranty_claim_followups TO service_role;

CREATE OR REPLACE FUNCTION public.warranty_claim_add_followup(
  p_claim uuid, p_kind text, p_status text, p_note text, p_occurred_on date, p_follow_up_on date
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_on date := COALESCE(p_occurred_on, current_date);
  v_status text := NULLIF(btrim(p_status), '');
  v_note text := NULLIF(btrim(p_note), '');
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL OR NOT public.warranty_recovery_can_manage() THEN
    RAISE EXCEPTION 'WARRANTY_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warranty_claims WHERE id = p_claim AND user_id = v_owner AND claim_type = 'manufacturer') THEN
    RAISE EXCEPTION 'WARRANTY_CLAIM_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('manufacturer_update', 'info_requested', 'info_sent', 'reminder', 'note') THEN
    RAISE EXCEPTION 'WARRANTY_FOLLOWUP_KIND_INVALID' USING ERRCODE = '22023';
  END IF;
  IF v_on > current_date THEN RAISE EXCEPTION 'WARRANTY_DATE_IN_FUTURE' USING ERRCODE = '22023'; END IF;
  IF p_follow_up_on IS NOT NULL AND (p_follow_up_on < v_on OR p_follow_up_on > current_date + 730) THEN
    RAISE EXCEPTION 'WARRANTY_FOLLOWUP_DATE_INVALID' USING ERRCODE = '22023';
  END IF;
  IF v_status IS NOT NULL AND char_length(v_status) > 120 THEN RAISE EXCEPTION 'WARRANTY_NOTE_TOO_LONG' USING ERRCODE = '22023'; END IF;
  IF v_note IS NOT NULL AND char_length(v_note) > 1000 THEN RAISE EXCEPTION 'WARRANTY_NOTE_TOO_LONG' USING ERRCODE = '22023'; END IF;
  IF v_status IS NULL AND v_note IS NULL AND p_follow_up_on IS NULL THEN
    RAISE EXCEPTION 'WARRANTY_FOLLOWUP_EMPTY' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.warranty_claim_followups (user_id, claim_id, kind, manufacturer_status, note, occurred_on, follow_up_on)
  VALUES (v_owner, p_claim, p_kind, v_status, v_note, v_on, p_follow_up_on)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.warranty_claim_add_followup(uuid, text, text, text, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.warranty_claim_add_followup(uuid, text, text, text, date, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.warranty_claim_resolve_followup(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_rows integer;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL OR NOT public.warranty_recovery_can_manage() THEN
    RAISE EXCEPTION 'WARRANTY_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warranty_claim_followups WHERE id = p_id AND user_id = v_owner) THEN
    RAISE EXCEPTION 'WARRANTY_FOLLOWUP_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.warranty_claim_followups SET resolved_at = now(), resolved_by = auth.uid()
  WHERE id = p_id AND user_id = v_owner AND resolved_at IS NULL;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;  -- false when it was already resolved (idempotent)
END;
$$;
REVOKE ALL ON FUNCTION public.warranty_claim_resolve_followup(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.warranty_claim_resolve_followup(uuid) TO authenticated;
