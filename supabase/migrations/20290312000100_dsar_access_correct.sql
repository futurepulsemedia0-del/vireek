/*
  # DSAR: automated ACCESS (export) and CORRECT (field-level, audited) for verified account owners

  ## Why
  /data-request only automated delete. A verified account owner asking for a copy of their data, or for a
  correction, was queued for manual handling (gap E10). dsar-non-customer explicitly refuses account owners.

  ## What
  * data_subject_requests: identity_assurance + fulfilment_state/attempts/lease/error (status tracking).
  * dsar_events           append-only timeline (state names, counts, ids only; never personal data values).
  * dsar_exports          one row per delivered export bundle (path, sha256, size, expiry); file lives in the
                          tenant's own region bucket `dsar-exports-<region>` (see 20290312000000).
  * dsar_correctable_fields  allow-list of (table, column) a correction may touch.
  * dsar_corrections      who changed what, old and new value, idempotency key.
  * dsar_sla_state() + dsar_sla_overview  30-day due date tracking (on_track / due_soon / overdue / closed).
  * Service-role-only functions: dsar_claim_access_export, dsar_export_inventory, dsar_export_page,
    dsar_finish_access_export, dsar_fail_access_export, dsar_requeue_access_export,
    dsar_apply_correction, dsar_close_request.

  ## Safety rules enforced IN THE DATABASE (the edge functions cannot skip them)
  * Release of data or a correction requires: verified_at, matched_user_id and
    identity_assurance = 'email_code+account_email_match' (one-time code proved control of the inbox AND that
    address is the account owner's profile email).
  * Corrections only to allow-listed columns, only on rows the matched owner owns, values validated.
  * Export reads are catalog-driven (same coverage idea as erase_user_rows) and strip secret-looking columns
    and secret-looking JSON keys; what was redacted is reported, nothing is silently dropped.

  Idempotent. Not executed against production by the author: run on a staging copy first.
  Requires: 20270402000000_data_subject_requests.sql, 20271021000000_enterprise_trust_pack.sql,
            public.log_audit_event(), public.is_vireek_staff(), auth.role().
*/

-- =====================================================================
-- 1. data_subject_requests: identity + fulfilment tracking
-- =====================================================================

ALTER TABLE public.data_subject_requests
  ADD COLUMN IF NOT EXISTS identity_assurance text,
  ADD COLUMN IF NOT EXISTS fulfilment_state text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS fulfilment_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fulfilment_lease_until timestamptz,
  ADD COLUMN IF NOT EXISTS fulfilment_error text;

ALTER TABLE public.data_subject_requests DROP CONSTRAINT IF EXISTS dsar_identity_assurance_check;
ALTER TABLE public.data_subject_requests ADD CONSTRAINT dsar_identity_assurance_check
  CHECK (identity_assurance IS NULL OR identity_assurance IN ('email_code', 'email_code+account_email_match'));

ALTER TABLE public.data_subject_requests DROP CONSTRAINT IF EXISTS dsar_fulfilment_state_check;
ALTER TABLE public.data_subject_requests ADD CONSTRAINT dsar_fulfilment_state_check
  CHECK (fulfilment_state IN ('none', 'queued', 'processing', 'delivered', 'manual_required', 'failed'));

ALTER TABLE public.data_subject_requests DROP CONSTRAINT IF EXISTS dsar_fulfilment_error_check;
ALTER TABLE public.data_subject_requests ADD CONSTRAINT dsar_fulfilment_error_check
  CHECK (fulfilment_error IS NULL OR fulfilment_error ~ '^[a-z0-9_:.-]{1,60}$');

CREATE INDEX IF NOT EXISTS dsar_fulfilment_idx ON public.data_subject_requests (fulfilment_state)
  WHERE fulfilment_state IN ('queued', 'processing', 'failed', 'manual_required');

-- =====================================================================
-- 2. Timeline (append-only, no personal data values)
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.dsar_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  dsar_id uuid NOT NULL REFERENCES public.data_subject_requests (id) ON DELETE CASCADE,
  event text NOT NULL CHECK (event ~ '^[a-z0-9_]{3,48}$'),
  actor text NOT NULL DEFAULT 'system' CHECK (actor = 'system' OR actor ~ '^staff:[0-9a-f-]{36}$'),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dsar_events_dsar_idx ON public.dsar_events (dsar_id, id);

ALTER TABLE public.dsar_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff_select_dsar_events" ON public.dsar_events;
CREATE POLICY "staff_select_dsar_events" ON public.dsar_events FOR SELECT TO authenticated
  USING (public.is_vireek_staff(auth.uid()));
-- No write policies: rows come from triggers and the service-role functions below.

CREATE OR REPLACE FUNCTION public.dsar_events_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'dsar_events is append-only' USING ERRCODE = '42501';
END;
$$;
DROP TRIGGER IF EXISTS trg_dsar_events_immutable ON public.dsar_events;
CREATE TRIGGER trg_dsar_events_immutable BEFORE UPDATE ON public.dsar_events
  FOR EACH ROW EXECUTE FUNCTION public.dsar_events_immutable();

CREATE OR REPLACE FUNCTION public.dsar_log_event(p_dsar uuid, p_event text, p_detail jsonb DEFAULT '{}'::jsonb, p_actor text DEFAULT 'system')
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  INSERT INTO public.dsar_events (dsar_id, event, actor, detail) VALUES (p_dsar, p_event, p_actor, COALESCE(p_detail, '{}'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.dsar_log_event(uuid, text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dsar_log_event(uuid, text, jsonb, text) TO service_role;

-- Status tracking that cannot be skipped: every state change lands on the timeline.
CREATE OR REPLACE FUNCTION public.dsar_track_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.dsar_events (dsar_id, event, detail)
    VALUES (NEW.id, 'request_created', jsonb_build_object('kind', NEW.request_kind));
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.dsar_events (dsar_id, event, detail)
    VALUES (NEW.id, 'status_' || NEW.status, jsonb_build_object('from', OLD.status, 'to', NEW.status, 'due_at', NEW.due_at));
  END IF;
  IF NEW.fulfilment_state IS DISTINCT FROM OLD.fulfilment_state THEN
    INSERT INTO public.dsar_events (dsar_id, event, detail)
    VALUES (NEW.id, 'fulfilment_' || NEW.fulfilment_state,
            jsonb_build_object('from', OLD.fulfilment_state, 'attempt', NEW.fulfilment_attempts, 'error', NEW.fulfilment_error));
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_dsar_track_changes ON public.data_subject_requests;
CREATE TRIGGER trg_dsar_track_changes AFTER INSERT OR UPDATE OF status, fulfilment_state ON public.data_subject_requests
  FOR EACH ROW EXECUTE FUNCTION public.dsar_track_changes();

-- =====================================================================
-- 3. SLA (30 days from verification, set by dsar_verify_code)
-- =====================================================================

CREATE OR REPLACE FUNCTION public.dsar_sla_state(p_status text, p_due timestamptz, p_now timestamptz DEFAULT now(), p_soon_days integer DEFAULT 5)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_status <> 'in_progress' THEN 'closed'
    WHEN p_due IS NULL THEN 'unknown'
    WHEN p_due < p_now THEN 'overdue'
    WHEN p_due < p_now + make_interval(days => p_soon_days) THEN 'due_soon'
    ELSE 'on_track'
  END;
$$;

-- No requester email or name here on purpose. security_invoker: the staff-only RLS of the base table applies.
CREATE OR REPLACE VIEW public.dsar_sla_overview WITH (security_invoker = true) AS
SELECT d.id, d.reference, d.request_kind, d.status, d.fulfilment_state, d.fulfilment_attempts, d.region, d.relationship,
       d.verified_at, d.due_at,
       CASE WHEN d.status = 'in_progress' AND d.due_at IS NOT NULL
            THEN ceil(extract(epoch FROM (d.due_at - now())) / 86400)::integer END AS days_remaining,
       public.dsar_sla_state(d.status, d.due_at) AS sla_state
  FROM public.data_subject_requests d
 WHERE d.status <> 'pending_verification';

GRANT SELECT ON public.dsar_sla_overview TO authenticated;

-- =====================================================================
-- 4. Export bundles
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.dsar_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dsar_id uuid NOT NULL REFERENCES public.data_subject_requests (id) ON DELETE CASCADE,
  region text NOT NULL REFERENCES public.data_regions (code),
  bucket text NOT NULL CHECK (bucket ~ '^dsar-exports-[a-z]{2}$'),
  object_path text NOT NULL CHECK (char_length(object_path) BETWEEN 5 AND 200),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  bytes bigint NOT NULL CHECK (bytes > 0),
  table_count integer NOT NULL CHECK (table_count >= 0),
  row_count bigint NOT NULL CHECK (row_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  purged_at timestamptz,
  UNIQUE (dsar_id)
);
CREATE INDEX IF NOT EXISTS dsar_exports_expiry_idx ON public.dsar_exports (expires_at) WHERE purged_at IS NULL;

ALTER TABLE public.dsar_exports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff_select_dsar_exports" ON public.dsar_exports;
CREATE POLICY "staff_select_dsar_exports" ON public.dsar_exports FOR SELECT TO authenticated
  USING (public.is_vireek_staff(auth.uid()));

-- =====================================================================
-- 5. Access flow functions (service role only)
-- =====================================================================

CREATE OR REPLACE FUNCTION public.dsar_require_service_role()
RETURNS void LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.dsar_require_service_role() FROM PUBLIC, anon, authenticated;

-- Atomic claim with a 15-minute lease: two concurrent callers can never both build the export.
CREATE OR REPLACE FUNCTION public.dsar_claim_access_export(p_dsar uuid)
RETURNS TABLE (o_outcome text, o_reference text, o_user uuid, o_email text, o_name text, o_due_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r public.data_subject_requests%ROWTYPE;
  c_max constant integer := 5;
BEGIN
  PERFORM public.dsar_require_service_role();
  SELECT * INTO r FROM public.data_subject_requests WHERE id = p_dsar FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::text, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz; RETURN;
  END IF;
  IF r.request_kind <> 'access' OR r.status <> 'in_progress' OR r.verified_at IS NULL OR r.matched_user_id IS NULL
     OR r.identity_assurance IS DISTINCT FROM 'email_code+account_email_match' THEN
    RETURN QUERY SELECT 'not_eligible'::text, r.reference, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz; RETURN;
  END IF;
  IF r.fulfilment_state = 'delivered' THEN
    RETURN QUERY SELECT 'done'::text, r.reference, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz; RETURN;
  END IF;
  IF r.fulfilment_state = 'manual_required' THEN
    RETURN QUERY SELECT 'manual'::text, r.reference, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz; RETURN;
  END IF;
  IF r.fulfilment_state = 'processing' AND r.fulfilment_lease_until > now() THEN
    RETURN QUERY SELECT 'busy'::text, r.reference, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz; RETURN;
  END IF;
  IF r.fulfilment_attempts >= c_max THEN
    UPDATE public.data_subject_requests
       SET fulfilment_state = 'manual_required', fulfilment_error = 'attempts_exhausted', fulfilment_lease_until = NULL
     WHERE id = r.id;
    RETURN QUERY SELECT 'manual'::text, r.reference, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz; RETURN;
  END IF;

  UPDATE public.data_subject_requests
     SET fulfilment_state = 'processing', fulfilment_attempts = fulfilment_attempts + 1,
         fulfilment_lease_until = now() + interval '15 minutes', fulfilment_error = NULL
   WHERE id = r.id;
  RETURN QUERY SELECT 'claimed'::text, r.reference, r.matched_user_id, r.requester_email, r.requester_name, r.due_at;
END;
$$;

-- Redacts JSON keys that look like secrets, at any depth.
CREATE OR REPLACE FUNCTION public.dsar_redact_jsonb(p_json jsonb, p_pattern text)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_out jsonb;
  v_key text;
  v_val jsonb;
BEGIN
  IF p_json IS NULL THEN RETURN NULL; END IF;
  IF jsonb_typeof(p_json) = 'object' THEN
    v_out := '{}'::jsonb;
    FOR v_key, v_val IN SELECT * FROM jsonb_each(p_json) LOOP
      v_out := v_out || jsonb_build_object(v_key,
        CASE WHEN v_key ~* p_pattern THEN to_jsonb('[redacted]'::text) ELSE public.dsar_redact_jsonb(v_val, p_pattern) END);
    END LOOP;
    RETURN v_out;
  ELSIF jsonb_typeof(p_json) = 'array' THEN
    SELECT COALESCE(jsonb_agg(public.dsar_redact_jsonb(e, p_pattern)), '[]'::jsonb) INTO v_out FROM jsonb_array_elements(p_json) e;
    RETURN v_out;
  END IF;
  RETURN p_json;
END;
$$;

-- One call: every table that holds this owner's rows, with row counts. Catalog-driven so a new table is covered
-- automatically (same approach as erase_user_rows). Tables matching an exclusion pattern are listed as excluded.
CREATE OR REPLACE FUNCTION public.dsar_export_inventory(p_user uuid, p_exclude_patterns text[] DEFAULT '{}')
RETURNS TABLE (o_table text, o_owner_column text, o_key_column text, o_rows bigint, o_excluded boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r record;
  v_n bigint;
  v_pat text;
  v_excl boolean;
BEGIN
  PERFORM public.dsar_require_service_role();
  IF p_user IS NULL THEN RAISE EXCEPTION 'p_user is required' USING ERRCODE = '22023'; END IF;

  FOR r IN
    SELECT c.table_name::text AS t, c.column_name::text AS owner_col
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
     WHERE c.table_schema = 'public' AND c.column_name = 'user_id' AND c.data_type = 'uuid'
       AND c.table_name NOT IN ('dsar_exports', 'dsar_events', 'dsar_corrections', 'data_subject_requests',
                                'profiles', 'team_members')   -- these two are keyed explicitly below (team_members.user_id is the MEMBER, not the owner)
    UNION ALL SELECT 'profiles', 'id'
    UNION ALL SELECT 'team_members', 'account_owner_id'
     WHERE to_regclass('public.team_members') IS NOT NULL
    ORDER BY 1
  LOOP
    v_excl := false;
    IF p_exclude_patterns IS NOT NULL THEN
      FOREACH v_pat IN ARRAY p_exclude_patterns LOOP
        IF r.t ~* v_pat THEN v_excl := true; EXIT; END IF;
      END LOOP;
    END IF;

    o_table := r.t; o_owner_column := r.owner_col; o_excluded := v_excl; o_rows := 0;
    SELECT CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns k
                              WHERE k.table_schema = 'public' AND k.table_name = r.t AND k.column_name = 'id' AND k.data_type = 'uuid')
                THEN 'id' END INTO o_key_column;
    IF NOT v_excl THEN
      EXECUTE format('SELECT count(*) FROM public.%I WHERE %I = $1', r.t, r.owner_col) INTO v_n USING p_user;
      o_rows := v_n;
    END IF;
    RETURN NEXT;
  END LOOP;
END;
$$;

-- One page of one table. The table must come from the inventory; secret-looking columns are dropped and
-- secret-looking JSON keys are redacted. Returns {rows:[...], redacted_columns:[...]}.
CREATE OR REPLACE FUNCTION public.dsar_export_page(
  p_user uuid, p_table text, p_offset integer, p_limit integer, p_secret_pattern text, p_exclude_patterns text[] DEFAULT '{}'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner text;
  v_key text;
  v_keep text[];
  v_drop text[];
  v_select text;
  v_rows jsonb;
BEGIN
  PERFORM public.dsar_require_service_role();
  IF p_offset < 0 OR p_limit < 1 OR p_limit > 2000 THEN
    RAISE EXCEPTION 'bad paging' USING ERRCODE = '22023';
  END IF;
  IF p_secret_pattern IS NULL OR length(p_secret_pattern) = 0 THEN
    RAISE EXCEPTION 'secret pattern is required' USING ERRCODE = '22023';
  END IF;

  SELECT i.o_owner_column, i.o_key_column INTO v_owner, v_key
    FROM public.dsar_export_inventory(p_user, p_exclude_patterns) i
   WHERE i.o_table = p_table AND NOT i.o_excluded;
  IF NOT FOUND THEN RAISE EXCEPTION 'DSAR_TABLE_NOT_EXPORTABLE' USING ERRCODE = 'P0001'; END IF;

  SELECT array_agg(c.column_name::text ORDER BY c.ordinal_position) FILTER (WHERE c.column_name !~* p_secret_pattern),
         array_agg(c.column_name::text ORDER BY c.ordinal_position) FILTER (WHERE c.column_name ~* p_secret_pattern)
    INTO v_keep, v_drop
    FROM information_schema.columns c
   WHERE c.table_schema = 'public' AND c.table_name = p_table;
  IF v_keep IS NULL THEN RAISE EXCEPTION 'DSAR_TABLE_NOT_EXPORTABLE' USING ERRCODE = 'P0001'; END IF;

  SELECT string_agg(quote_ident(k), ', ') INTO v_select FROM unnest(v_keep) AS k;

  EXECUTE format(
    'SELECT COALESCE(jsonb_agg(public.dsar_redact_jsonb(to_jsonb(s), $4)), ''[]''::jsonb) '
    'FROM (SELECT %s FROM public.%I WHERE %I = $1 ORDER BY %s OFFSET $2 LIMIT $3) s',
    v_select, p_table, v_owner, CASE WHEN v_key IS NOT NULL THEN quote_ident(v_key) ELSE 'ctid' END)
    INTO v_rows USING p_user, p_offset, p_limit, p_secret_pattern;

  RETURN jsonb_build_object('rows', v_rows, 'redacted_columns', to_jsonb(COALESCE(v_drop, '{}'::text[])));
END;
$$;

CREATE OR REPLACE FUNCTION public.dsar_finish_access_export(
  p_dsar uuid, p_region text, p_bucket text, p_path text, p_sha256 text, p_bytes bigint,
  p_tables integer, p_rows bigint, p_expires timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r public.data_subject_requests%ROWTYPE;
BEGIN
  PERFORM public.dsar_require_service_role();
  SELECT * INTO r FROM public.data_subject_requests WHERE id = p_dsar FOR UPDATE;
  IF NOT FOUND OR r.request_kind <> 'access' OR r.status <> 'in_progress' OR r.fulfilment_state <> 'processing' THEN
    RAISE EXCEPTION 'DSAR_NOT_ELIGIBLE' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.dsar_exports (dsar_id, region, bucket, object_path, sha256, bytes, table_count, row_count, expires_at)
  VALUES (p_dsar, p_region, p_bucket, p_path, p_sha256, p_bytes, p_tables, p_rows, p_expires)
  ON CONFLICT (dsar_id) DO UPDATE
    SET region = EXCLUDED.region, bucket = EXCLUDED.bucket, object_path = EXCLUDED.object_path, sha256 = EXCLUDED.sha256,
        bytes = EXCLUDED.bytes, table_count = EXCLUDED.table_count, row_count = EXCLUDED.row_count,
        expires_at = EXCLUDED.expires_at, purged_at = NULL;

  UPDATE public.data_subject_requests
     SET fulfilment_state = 'delivered', fulfilment_lease_until = NULL, fulfilment_error = NULL,
         status = 'completed', completed_at = now(),
         resolution_note = 'Data copy delivered by secure link to the verified email address.'
   WHERE id = p_dsar;

  PERFORM public.dsar_log_event(p_dsar, 'export_delivered', jsonb_build_object('tables', p_tables, 'rows', p_rows, 'bytes', p_bytes, 'region', p_region));
  PERFORM public.log_audit_event(r.matched_user_id, 'dsar_access_export_delivered', 'data_subject_requests', p_dsar::text,
                                 jsonb_build_object('reference', r.reference, 'tables', p_tables, 'rows', p_rows));
END;
$$;

CREATE OR REPLACE FUNCTION public.dsar_fail_access_export(p_dsar uuid, p_state text, p_error text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.dsar_require_service_role();
  IF p_state NOT IN ('failed', 'manual_required') THEN
    RAISE EXCEPTION 'bad state' USING ERRCODE = '22023';
  END IF;
  UPDATE public.data_subject_requests
     SET fulfilment_state = p_state, fulfilment_lease_until = NULL, fulfilment_error = left(p_error, 60)
   WHERE id = p_dsar AND request_kind = 'access' AND status = 'in_progress' AND fulfilment_state = 'processing';
END;
$$;

-- Staff: put a failed / manual request back in the queue.
CREATE OR REPLACE FUNCTION public.dsar_requeue_access_export(p_dsar uuid, p_actor uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_n integer;
BEGIN
  PERFORM public.dsar_require_service_role();
  UPDATE public.data_subject_requests
     SET fulfilment_state = 'queued', fulfilment_attempts = 0, fulfilment_lease_until = NULL, fulfilment_error = NULL
   WHERE id = p_dsar AND request_kind = 'access' AND status = 'in_progress'
     AND fulfilment_state IN ('none', 'failed', 'manual_required');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n > 0 THEN
    PERFORM public.dsar_log_event(p_dsar, 'export_requeued', '{}'::jsonb, COALESCE('staff:' || p_actor::text, 'system'));
  END IF;
  RETURN v_n > 0;
END;
$$;

-- =====================================================================
-- 6. Corrections
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.dsar_correctable_fields (
  table_name text NOT NULL,
  column_name text NOT NULL,
  owner_column text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('text', 'email', 'phone')),
  max_length integer NOT NULL CHECK (max_length BETWEEN 1 AND 1000),
  PRIMARY KEY (table_name, column_name)
);
ALTER TABLE public.dsar_correctable_fields ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff_select_dsar_correctable_fields" ON public.dsar_correctable_fields;
CREATE POLICY "staff_select_dsar_correctable_fields" ON public.dsar_correctable_fields FOR SELECT TO authenticated
  USING (public.is_vireek_staff(auth.uid()));

-- Mirror of CORRECTABLE_FIELDS in supabase/functions/_shared/compliance/dsarCorrection.ts (a unit test compares them).
-- Identity / billing / auth columns (profiles.email, plan, stripe ids, ...) are deliberately NOT correctable here.
INSERT INTO public.dsar_correctable_fields (table_name, column_name, owner_column, kind, max_length) VALUES
  ('profiles',         'full_name',           'id',      'text',  120),
  ('profiles',         'company_name',        'id',      'text',  200),
  ('profiles',         'legal_business_name', 'id',      'text',  200),
  ('profiles',         'phone',               'id',      'phone',  40),
  ('customers',        'name',                'user_id', 'text',  200),
  ('customers',        'email',               'user_id', 'email', 254),
  ('customers',        'phone',               'user_id', 'phone',  40),
  ('customers',        'address',             'user_id', 'text',  500),
  ('customer_contacts','full_name',           'user_id', 'text',  200),
  ('customer_contacts','email',               'user_id', 'email', 254),
  ('customer_contacts','phone',               'user_id', 'phone',  40),
  ('leads',            'name',                'user_id', 'text',  200),
  ('leads',            'email',               'user_id', 'email', 254),
  ('leads',            'phone',               'user_id', 'phone',  40)
ON CONFLICT (table_name, column_name) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.dsar_corrections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dsar_id uuid NOT NULL REFERENCES public.data_subject_requests (id) ON DELETE CASCADE,
  tenant_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  table_name text NOT NULL,
  row_id uuid NOT NULL,
  column_name text NOT NULL,
  old_value text,
  new_value text NOT NULL,
  actor_user_id uuid,
  idempotency_key uuid NOT NULL UNIQUE,
  applied_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (table_name, column_name) REFERENCES public.dsar_correctable_fields (table_name, column_name)
);
CREATE INDEX IF NOT EXISTS dsar_corrections_dsar_idx ON public.dsar_corrections (dsar_id);

ALTER TABLE public.dsar_corrections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff_select_dsar_corrections" ON public.dsar_corrections;
CREATE POLICY "staff_select_dsar_corrections" ON public.dsar_corrections FOR SELECT TO authenticated
  USING (public.is_vireek_staff(auth.uid()));

COMMENT ON TABLE public.dsar_corrections IS
  'Evidence of corrections made for a DSAR: old and new value are personal data. TODO(owner): decide retention (the rows disappear with the DSAR row or the account); no purge job exists yet.';

CREATE OR REPLACE FUNCTION public.dsar_apply_correction(
  p_dsar uuid, p_table text, p_row uuid, p_column text, p_value text, p_actor uuid, p_idempotency uuid
)
RETURNS TABLE (o_outcome text, o_correction_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r public.data_subject_requests%ROWTYPE;
  f public.dsar_correctable_fields%ROWTYPE;
  v_new text;
  v_old text;
  v_n integer;
  v_id uuid;
  v_dup public.dsar_corrections%ROWTYPE;
BEGIN
  PERFORM public.dsar_require_service_role();

  SELECT * INTO r FROM public.data_subject_requests WHERE id = p_dsar FOR UPDATE;
  IF NOT FOUND OR r.request_kind <> 'correct' OR r.status <> 'in_progress' OR r.verified_at IS NULL
     OR r.matched_user_id IS NULL OR r.identity_assurance IS DISTINCT FROM 'email_code+account_email_match' THEN
    RAISE EXCEPTION 'DSAR_NOT_ELIGIBLE' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_dup FROM public.dsar_corrections WHERE idempotency_key = p_idempotency;
  IF FOUND THEN
    IF v_dup.dsar_id <> p_dsar THEN RAISE EXCEPTION 'DSAR_NOT_ELIGIBLE' USING ERRCODE = 'P0001'; END IF;
    RETURN QUERY SELECT 'duplicate'::text, v_dup.id; RETURN;
  END IF;

  SELECT * INTO f FROM public.dsar_correctable_fields WHERE table_name = p_table AND column_name = p_column;
  IF NOT FOUND THEN RAISE EXCEPTION 'DSAR_FIELD_NOT_CORRECTABLE' USING ERRCODE = 'P0001'; END IF;

  -- value rules (the edge function validates first for friendly errors; this is the enforcement)
  IF p_value IS NULL OR p_value ~ '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\r\n\t]' THEN
    RAISE EXCEPTION 'DSAR_VALUE_INVALID' USING ERRCODE = 'P0001';
  END IF;
  v_new := btrim(p_value);
  IF char_length(v_new) < 1 OR char_length(v_new) > f.max_length THEN
    RAISE EXCEPTION 'DSAR_VALUE_INVALID' USING ERRCODE = 'P0001';
  END IF;
  IF f.kind = 'email' THEN
    v_new := lower(v_new);
    IF v_new !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' THEN RAISE EXCEPTION 'DSAR_VALUE_INVALID' USING ERRCODE = 'P0001'; END IF;
  ELSIF f.kind = 'phone' THEN
    IF v_new !~ '^\+?[0-9()\-. ]{5,40}$' OR char_length(regexp_replace(v_new, '\D', '', 'g')) NOT BETWEEN 5 AND 15 THEN
      RAISE EXCEPTION 'DSAR_VALUE_INVALID' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- identifiers below come from the allow-list row, never from the caller
  EXECUTE format('SELECT %I::text FROM public.%I WHERE id = $1 AND %I = $2 FOR UPDATE', f.column_name, f.table_name, f.owner_column)
    INTO v_old USING p_row, r.matched_user_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN RAISE EXCEPTION 'DSAR_ROW_NOT_FOUND' USING ERRCODE = 'P0001'; END IF;

  IF v_old IS NOT DISTINCT FROM v_new THEN
    RETURN QUERY SELECT 'unchanged'::text, NULL::uuid; RETURN;
  END IF;

  EXECUTE format('UPDATE public.%I SET %I = $1 WHERE id = $2 AND %I = $3', f.table_name, f.column_name, f.owner_column)
    USING v_new, p_row, r.matched_user_id;

  INSERT INTO public.dsar_corrections (dsar_id, tenant_user_id, table_name, row_id, column_name, old_value, new_value, actor_user_id, idempotency_key)
  VALUES (p_dsar, r.matched_user_id, p_table, p_row, p_column, v_old, v_new, p_actor, p_idempotency)
  RETURNING id INTO v_id;

  PERFORM public.dsar_log_event(p_dsar, 'correction_applied',
    jsonb_build_object('table', p_table, 'column', p_column, 'correction_id', v_id), COALESCE('staff:' || p_actor::text, 'system'));
  -- audit metadata carries NO values: they live in dsar_corrections
  PERFORM public.log_audit_event(r.matched_user_id, 'dsar_correction', p_table, p_row::text,
    jsonb_build_object('reference', r.reference, 'column', p_column, 'staff', p_actor));

  RETURN QUERY SELECT 'applied'::text, v_id;
END;
$$;

-- Staff closes a request that is not closed automatically (corrections, manual access, refusals).
CREATE OR REPLACE FUNCTION public.dsar_close_request(p_dsar uuid, p_outcome text, p_note text, p_actor uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r public.data_subject_requests%ROWTYPE;
  v_note text := left(btrim(COALESCE(p_note, '')), 1000);
BEGIN
  PERFORM public.dsar_require_service_role();
  IF p_outcome NOT IN ('completed', 'rejected') THEN RAISE EXCEPTION 'bad outcome' USING ERRCODE = '22023'; END IF;
  SELECT * INTO r FROM public.data_subject_requests WHERE id = p_dsar FOR UPDATE;
  IF NOT FOUND OR r.status <> 'in_progress' OR r.request_kind NOT IN ('access', 'correct') THEN
    RAISE EXCEPTION 'DSAR_NOT_ELIGIBLE' USING ERRCODE = 'P0001';
  END IF;
  IF p_outcome = 'rejected' AND char_length(v_note) < 10 THEN
    RAISE EXCEPTION 'DSAR_NOTE_REQUIRED' USING ERRCODE = 'P0001';
  END IF;
  IF p_outcome = 'completed' THEN
    IF r.request_kind = 'correct' AND NOT EXISTS (SELECT 1 FROM public.dsar_corrections WHERE dsar_id = p_dsar) THEN
      RAISE EXCEPTION 'DSAR_NOTHING_DONE' USING ERRCODE = 'P0001';
    END IF;
    IF r.request_kind = 'access' AND r.fulfilment_state <> 'manual_required' THEN
      RAISE EXCEPTION 'DSAR_NOTHING_DONE' USING ERRCODE = 'P0001';
    END IF;
    IF r.request_kind = 'access' AND char_length(v_note) < 10 THEN
      RAISE EXCEPTION 'DSAR_NOTE_REQUIRED' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  UPDATE public.data_subject_requests
     SET status = p_outcome, completed_at = now(),
         resolution_note = COALESCE(NULLIF(v_note, ''), 'Corrections applied and confirmed to the requester.')
   WHERE id = p_dsar;
  PERFORM public.dsar_log_event(p_dsar, 'closed_' || p_outcome, '{}'::jsonb, COALESCE('staff:' || p_actor::text, 'system'));
END;
$$;

DO $$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'dsar_claim_access_export(uuid)',
    'dsar_redact_jsonb(jsonb, text)',
    'dsar_export_inventory(uuid, text[])',
    'dsar_export_page(uuid, text, integer, integer, text, text[])',
    'dsar_finish_access_export(uuid, text, text, text, text, bigint, integer, bigint, timestamptz)',
    'dsar_fail_access_export(uuid, text, text)',
    'dsar_requeue_access_export(uuid, uuid)',
    'dsar_apply_correction(uuid, text, uuid, text, text, uuid, uuid)',
    'dsar_close_request(uuid, text, text, uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

/*
  ROLLBACK (manual): DROP the functions above, the view dsar_sla_overview, dsar_sla_state(), the trigger
  trg_dsar_track_changes + function dsar_track_changes(), the tables dsar_corrections, dsar_correctable_fields,
  dsar_exports, dsar_events, then ALTER TABLE data_subject_requests DROP COLUMN identity_assurance,
  fulfilment_state, fulfilment_attempts, fulfilment_lease_until, fulfilment_error. Storage objects in the
  dsar-exports-<region> buckets must be removed separately.
*/
