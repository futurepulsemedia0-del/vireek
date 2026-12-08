/*
  # Staff privacy-request console: data-subject (DSAR) + legal requests in one queue

  Builds on 20270402000000_data_subject_requests.sql and 20290305000100_legal_requests.sql.
  Purely additive except ONE deliberate tightening (see "Direct writes" below).

  ## What this adds
  - privacy_response_rules     response period, max extension, clock start and alert threshold PER JURISDICTION.
                               Parameters, not legal claims: every seeded row is confirmed = false and carries a
                               TODO(owner) note. Counsel confirms them (staff_privacy_rule_set).
  - privacy_compute_due_at()   the single due-date function (UTC calendar-day arithmetic, extension capped by the rule).
  - data_subject_requests      + assignee_id, outcome, identity_check(+by/at), extension_days, extension_reason.
  - legal_requests             + assignee_id, verification_status/method/by/at.
  - privacy_request_events     append-only timeline: notes, assignment, verification, extension, close.
  - staff_privacy_queue()      one staff-only queue over both tables, with links to the erasure
                               (deletion_requests.dsar_id) and export (export_jobs) executions.
  - staff_privacy_* RPCs       assign / note / verify / extend / close / create_legal / rule_set.
  - dsar_verify_code()         now takes the due date from the rule table (was a hard-coded 30 days).

  ## Security
  - Every RPC is SECURITY DEFINER, pins search_path, and starts with an is_vireek_staff(auth.uid()) check.
  - privacy_request_events and privacy_response_rules: staff SELECT only, no client writes.
  - Direct writes: the old client-facing policy staff_update_data_subject_requests is DROPPED. Nothing in the app used
    it (the public form goes through the dsar-request edge function with the service role), and it let any staff
    session edit any column, including verification fields, with no audit trail. Changes now go through the RPCs.
    legal_requests keeps its existing staff policies (they are covered by its own audit trigger).
  - Notes may contain personal data: keep them factual and short. Retention of events follows the request record.
    [COUNSEL] confirm.

  ## ROLLBACK (manual; request records and events are evidence, drop only on purpose)
    DROP FUNCTION IF EXISTS public.staff_privacy_rule_set(text, text, integer, integer, text, integer, boolean, text, text);
    DROP FUNCTION IF EXISTS public.staff_privacy_create_legal(text, text, text, text, date, date, text, text, boolean);
    DROP FUNCTION IF EXISTS public.staff_privacy_close(text, uuid, text, text, text, date);
    DROP FUNCTION IF EXISTS public.staff_privacy_extend(uuid, integer, text);
    DROP FUNCTION IF EXISTS public.staff_privacy_verify(text, uuid, text, text);
    DROP FUNCTION IF EXISTS public.staff_privacy_add_note(text, uuid, text);
    DROP FUNCTION IF EXISTS public.staff_privacy_assign(text, uuid, uuid);
    DROP FUNCTION IF EXISTS public.staff_privacy_queue(boolean, integer);
    DROP TABLE IF EXISTS public.privacy_request_events;
    -- restore dsar_verify_code() from 20270402000000_data_subject_requests.sql, then:
    DROP FUNCTION IF EXISTS public.privacy_compute_due_at(text, text, timestamptz, timestamptz, integer);
    DROP FUNCTION IF EXISTS public.privacy_rule_for(text, text);
    DROP TABLE IF EXISTS public.privacy_response_rules;
    -- optional: recreate the dropped policy from 20270402000000_data_subject_requests.sql
*/

DO $$
BEGIN
  IF to_regclass('public.data_subject_requests') IS NULL
     OR to_regclass('public.legal_requests') IS NULL
     OR to_regclass('public.deletion_requests') IS NULL
     OR to_regclass('public.export_jobs') IS NULL
     OR to_regclass('public.staff_audit_log') IS NULL
     OR to_regprocedure('public.is_vireek_staff(uuid)') IS NULL THEN
    RAISE EXCEPTION 'privacy_request_console: prerequisites missing (data_subject_requests, legal_requests, deletion_requests, export_jobs, staff_audit_log, is_vireek_staff)';
  END IF;
END $$;

-- 1. Jurisdiction rules ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.privacy_response_rules (
  scope text NOT NULL CHECK (scope IN ('dsar', 'legal')),
  jurisdiction text NOT NULL CHECK (char_length(jurisdiction) BETWEEN 1 AND 40 AND jurisdiction = btrim(jurisdiction)),
  response_days integer CHECK (response_days IS NULL OR response_days BETWEEN 1 AND 365),
  max_extension_days integer NOT NULL DEFAULT 0 CHECK (max_extension_days BETWEEN 0 AND 365),
  clock_starts_on text NOT NULL DEFAULT 'verified' CHECK (clock_starts_on IN ('received', 'verified')),
  due_soon_days integer NOT NULL DEFAULT 7 CHECK (due_soon_days BETWEEN 1 AND 60),
  confirmed boolean NOT NULL DEFAULT false,
  source_note text CHECK (source_note IS NULL OR char_length(source_note) <= 500),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, jurisdiction)
);

COMMENT ON TABLE public.privacy_response_rules IS
  'Per-jurisdiction response parameters for privacy requests. Parameters, not legal advice: confirmed=false until counsel signs off.';

-- Seeds: 30 is the platform default that /data-request already promised before this migration (DSAR_RESPONSE_DAYS).
-- Nothing here is a legal claim. TODO(owner): counsel confirms the period, extension and clock start per jurisdiction.
INSERT INTO public.privacy_response_rules (scope, jurisdiction, response_days, max_extension_days, clock_starts_on, due_soon_days, confirmed, source_note) VALUES
  ('dsar', 'eu_uk', 30, 0, 'verified', 7, false, 'TODO(owner): counsel to confirm response period, permitted extension and clock start for EEA/UK. 30 = platform default.'),
  ('dsar', 'california', 30, 0, 'verified', 7, false, 'TODO(owner): counsel to confirm response period, permitted extension and clock start for California. 30 = platform default.'),
  ('dsar', 'other', 30, 0, 'verified', 7, false, 'TODO(owner): counsel to confirm the fallback period. 30 = platform default.'),
  ('legal', 'default', NULL, 0, 'received', 7, false, 'TODO(owner): legal requests carry their own deadline; enter it per request. Set a default here only if counsel wants one.')
ON CONFLICT (scope, jurisdiction) DO NOTHING;

ALTER TABLE public.privacy_response_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.privacy_response_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.privacy_response_rules TO authenticated;
DROP POLICY IF EXISTS privacy_response_rules_staff_select ON public.privacy_response_rules;
CREATE POLICY privacy_response_rules_staff_select ON public.privacy_response_rules
  FOR SELECT TO authenticated USING (public.is_vireek_staff((SELECT auth.uid())));

-- Rule lookup with a documented fallback: dsar -> 'other', legal -> 'default'.
CREATE OR REPLACE FUNCTION public.privacy_rule_for(p_scope text, p_jurisdiction text)
RETURNS SETOF public.privacy_response_rules
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT r.* FROM public.privacy_response_rules r
   WHERE r.scope = p_scope
     AND r.jurisdiction IN (p_jurisdiction, CASE p_scope WHEN 'dsar' THEN 'other' ELSE 'default' END)
   ORDER BY (r.jurisdiction = p_jurisdiction) DESC
   LIMIT 1;
$$;

-- The one due-date function. UTC calendar-day arithmetic. NULL = no deadline can be derived (no days configured,
-- or the clock has not started yet). Extension is capped by the rule.
CREATE OR REPLACE FUNCTION public.privacy_compute_due_at(
  p_scope text, p_jurisdiction text, p_received timestamptz, p_verified timestamptz, p_extension_days integer DEFAULT 0
)
RETURNS timestamptz
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  r public.privacy_response_rules%ROWTYPE;
  v_start timestamptz;
  v_ext integer;
BEGIN
  SELECT * INTO r FROM public.privacy_rule_for(p_scope, p_jurisdiction);
  IF NOT FOUND OR r.response_days IS NULL THEN
    RETURN NULL;
  END IF;
  v_start := CASE r.clock_starts_on WHEN 'received' THEN p_received ELSE p_verified END;
  IF v_start IS NULL THEN
    RETURN NULL;
  END IF;
  v_ext := LEAST(GREATEST(COALESCE(p_extension_days, 0), 0), r.max_extension_days);
  RETURN ((v_start AT TIME ZONE 'UTC') + make_interval(days => r.response_days + v_ext)) AT TIME ZONE 'UTC';
END;
$$;

REVOKE ALL ON FUNCTION public.privacy_rule_for(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.privacy_compute_due_at(text, text, timestamptz, timestamptz, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.privacy_rule_for(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.privacy_compute_due_at(text, text, timestamptz, timestamptz, integer) TO service_role;

-- 2. Columns on the two request tables ----------------------------------------------------------------
ALTER TABLE public.data_subject_requests
  ADD COLUMN IF NOT EXISTS assignee_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS outcome text CHECK (outcome IS NULL OR outcome IN
    ('fulfilled', 'partially_fulfilled', 'no_data_found', 'denied', 'not_applicable', 'withdrawn')),
  ADD COLUMN IF NOT EXISTS identity_check text NOT NULL DEFAULT 'not_checked' CHECK (identity_check IN ('not_checked', 'confirmed', 'failed')),
  ADD COLUMN IF NOT EXISTS identity_checked_by uuid,
  ADD COLUMN IF NOT EXISTS identity_checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS extension_days integer NOT NULL DEFAULT 0 CHECK (extension_days BETWEEN 0 AND 365),
  ADD COLUMN IF NOT EXISTS extension_reason text CHECK (extension_reason IS NULL OR char_length(extension_reason) <= 500);

ALTER TABLE public.legal_requests
  ADD COLUMN IF NOT EXISTS assignee_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verification_status text NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'verified', 'rejected')),
  ADD COLUMN IF NOT EXISTS verification_method text CHECK (verification_method IS NULL OR char_length(verification_method) <= 200),
  ADD COLUMN IF NOT EXISTS verified_by uuid,
  ADD COLUMN IF NOT EXISTS verified_at timestamptz;

CREATE INDEX IF NOT EXISTS dsar_assignee_open_idx ON public.data_subject_requests (assignee_id) WHERE status = 'in_progress';
CREATE INDEX IF NOT EXISTS legal_requests_assignee_open_idx ON public.legal_requests (assignee_id) WHERE outcome = 'pending';

-- Direct writes: tighten (see header).
DROP POLICY IF EXISTS "staff_update_data_subject_requests" ON public.data_subject_requests;

-- 3. DSAR verification now uses the rule table ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.dsar_verify_code(
  p_request_id uuid, p_email text, p_code_hash text
)
RETURNS TABLE (
  o_outcome text, o_reference text, o_kind text, o_due_at timestamptz, o_attempts_left integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.data_subject_requests%ROWTYPE;
  c_max constant integer := 5;
  v_due timestamptz;
BEGIN
  SELECT * INTO r FROM public.data_subject_requests WHERE id = p_request_id FOR UPDATE;

  IF NOT FOUND OR r.requester_email <> lower(btrim(p_email)) THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::text, NULL::text, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  IF r.status = 'expired' THEN
    RETURN QUERY SELECT 'expired'::text, NULL::text, NULL::text, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;
  IF r.status <> 'pending_verification' THEN
    RETURN QUERY SELECT 'already_verified'::text, r.reference, r.request_kind, r.due_at, NULL::integer;
    RETURN;
  END IF;
  IF r.verification_attempts >= c_max THEN
    RETURN QUERY SELECT 'locked'::text, NULL::text, NULL::text, NULL::timestamptz, 0;
    RETURN;
  END IF;
  IF r.verification_expires_at IS NULL OR r.verification_expires_at < now() THEN
    RETURN QUERY SELECT 'code_expired'::text, NULL::text, NULL::text, NULL::timestamptz, NULL::integer;
    RETURN;
  END IF;

  IF r.verification_code_hash IS NOT NULL AND r.verification_code_hash = p_code_hash THEN
    -- Due date from the jurisdiction rule. Last-resort fallback = the platform default this function always used.
    v_due := COALESCE(public.privacy_compute_due_at('dsar', r.region, r.created_at, now(), 0), now() + interval '30 days');
    UPDATE public.data_subject_requests
       SET status = 'in_progress',
           verified_at = now(),
           due_at = v_due,
           verification_code_hash = NULL,
           verification_expires_at = NULL
     WHERE id = r.id
     RETURNING due_at INTO r.due_at;
    RETURN QUERY SELECT 'verified'::text, r.reference, r.request_kind, r.due_at, NULL::integer;
    RETURN;
  END IF;

  UPDATE public.data_subject_requests
     SET verification_attempts = verification_attempts + 1
   WHERE id = r.id;
  RETURN QUERY SELECT 'invalid'::text, NULL::text, NULL::text, NULL::timestamptz,
                      GREATEST(c_max - (r.verification_attempts + 1), 0);
END;
$$;

REVOKE ALL ON FUNCTION public.dsar_verify_code(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dsar_verify_code(uuid, text, text) TO service_role;

-- 4. Timeline / notes (append-only) ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.privacy_request_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_kind text NOT NULL CHECK (request_kind IN ('dsar', 'legal')),
  request_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('created', 'note', 'assigned', 'verified', 'extended', 'closed')),
  actor_id uuid,
  actor_email text,
  body text CHECK (body IS NULL OR char_length(body) <= 2000),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_privacy_events_request ON public.privacy_request_events (request_kind, request_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.privacy_request_events_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'privacy_request_events is append-only' USING ERRCODE = 'insufficient_privilege';
END;
$$;

DROP TRIGGER IF EXISTS trg_privacy_events_immutable ON public.privacy_request_events;
CREATE TRIGGER trg_privacy_events_immutable
  BEFORE UPDATE OR DELETE ON public.privacy_request_events
  FOR EACH ROW EXECUTE FUNCTION public.privacy_request_events_immutable();
DROP TRIGGER IF EXISTS trg_privacy_events_no_truncate ON public.privacy_request_events;
CREATE TRIGGER trg_privacy_events_no_truncate
  BEFORE TRUNCATE ON public.privacy_request_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.privacy_request_events_immutable();

ALTER TABLE public.privacy_request_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.privacy_request_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.privacy_request_events TO authenticated;
REVOKE ALL ON FUNCTION public.privacy_request_events_immutable() FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS privacy_request_events_staff_select ON public.privacy_request_events;
CREATE POLICY privacy_request_events_staff_select ON public.privacy_request_events
  FOR SELECT TO authenticated USING (public.is_vireek_staff((SELECT auth.uid())));

COMMENT ON TABLE public.privacy_request_events IS 'Append-only timeline for staff handling of privacy requests. Staff read-only; written by SECURITY DEFINER functions.';

-- 5. The unified queue ---------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_privacy_queue(p_include_closed boolean DEFAULT false, p_limit integer DEFAULT 300)
RETURNS TABLE (
  o_kind text, o_id uuid, o_reference text, o_request_type text, o_requester text, o_requester_detail text,
  o_jurisdiction text, o_verification text, o_received_at timestamptz, o_due_at timestamptz, o_status text,
  o_assignee_id uuid, o_assignee_email text, o_outcome text, o_closed_at timestamptz, o_extension_days integer,
  o_due_soon_days integer, o_rule_confirmed boolean, o_exec jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_lim integer := LEAST(GREATEST(COALESCE(p_limit, 300), 1), 1000);
  v_email text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  -- At most one audit row per minute, so refreshing does not flood the log.
  IF NOT EXISTS (SELECT 1 FROM public.staff_audit_log l
                  WHERE l.staff_id = auth.uid() AND l.action = 'explorer_list'
                    AND l.metadata ->> 'view' = 'privacy_queue' AND l.created_at > now() - interval '1 minute') THEN
    SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
    INSERT INTO public.staff_audit_log (staff_id, staff_email, action, metadata)
    VALUES (auth.uid(), v_email, 'explorer_list', jsonb_build_object('view', 'privacy_queue', 'include_closed', COALESCE(p_include_closed, false)));
  END IF;

  RETURN QUERY
  SELECT q.* FROM (
    SELECT
      'dsar'::text,
      s.id,
      s.reference,
      s.request_kind,
      s.requester_email,
      s.requester_name,
      s.region,
      CASE
        WHEN s.status = 'pending_verification' THEN 'email_pending'
        WHEN s.identity_check = 'confirmed' THEN 'identity_confirmed'
        WHEN s.identity_check = 'failed' THEN 'identity_failed'
        ELSE 'email_verified'
      END,
      s.created_at,
      s.due_at,
      s.status,
      s.assignee_id,
      au.email::text,
      s.outcome,
      s.completed_at,
      s.extension_days,
      COALESCE(ru.due_soon_days, 7),
      COALESCE(ru.confirmed, false),
      jsonb_strip_nulls(jsonb_build_object(
        'erasure', (SELECT jsonb_build_object('id', d.id, 'status', d.status, 'scheduled_for', d.scheduled_for, 'completed_at', d.completed_at)
                      FROM public.deletion_requests d WHERE d.dsar_id = s.id ORDER BY d.created_at DESC LIMIT 1),
        'export', (SELECT jsonb_build_object('id', e.id, 'status', e.status, 'created_at', e.created_at, 'completed_at', e.completed_at, 'row_count', e.row_count)
                     FROM public.export_jobs e WHERE s.matched_user_id IS NOT NULL AND e.user_id = s.matched_user_id
                    ORDER BY e.created_at DESC LIMIT 1)
      ))
    FROM public.data_subject_requests s
    LEFT JOIN auth.users au ON au.id = s.assignee_id
    LEFT JOIN LATERAL public.privacy_rule_for('dsar', s.region) ru ON true
    WHERE s.status <> 'expired'
      AND (COALESCE(p_include_closed, false) OR s.status IN ('pending_verification', 'in_progress'))

    UNION ALL

    SELECT
      'legal'::text,
      l.id,
      COALESCE(l.reference, 'LEGAL-' || upper(substr(replace(l.id::text, '-', ''), 1, 8))),
      l.request_type,
      l.requesting_authority,
      l.jurisdiction_country || COALESCE(' / ' || l.jurisdiction_region, ''),
      l.jurisdiction_country,
      l.verification_status,
      (l.received_on::timestamp AT TIME ZONE 'UTC'),
      -- "due on D" means the end of D (UTC): the deadline is the start of D+1.
      CASE WHEN l.due_on IS NULL THEN NULL ELSE ((l.due_on + 1)::timestamp AT TIME ZONE 'UTC') END,
      CASE WHEN l.outcome = 'pending' THEN 'open' ELSE 'closed' END,
      l.assignee_id,
      au.email::text,
      CASE WHEN l.outcome = 'pending' THEN NULL ELSE l.outcome END,
      CASE WHEN l.closed_on IS NULL THEN NULL ELSE (l.closed_on::timestamp AT TIME ZONE 'UTC') END,
      0,
      COALESCE(ru.due_soon_days, 7),
      COALESCE(ru.confirmed, false),
      '{}'::jsonb
    FROM public.legal_requests l
    LEFT JOIN auth.users au ON au.id = l.assignee_id
    LEFT JOIN LATERAL public.privacy_rule_for('legal', l.jurisdiction_country) ru ON true
    WHERE COALESCE(p_include_closed, false) OR l.outcome = 'pending'
  ) AS q (c_kind, c_id, c_reference, c_request_type, c_requester, c_requester_detail, c_jurisdiction, c_verification,
          c_received_at, c_due_at, c_status, c_assignee_id, c_assignee_email, c_outcome, c_closed_at, c_extension_days,
          c_due_soon_days, c_rule_confirmed, c_exec)
  ORDER BY q.c_due_at ASC NULLS LAST, q.c_received_at ASC
  LIMIT v_lim;
END;
$$;

-- 6. Internal helpers (not callable by clients) ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.privacy_require_staff()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN auth.uid();
END;
$$;

CREATE OR REPLACE FUNCTION public.privacy_event_insert(p_kind text, p_id uuid, p_type text, p_body text, p_meta jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_email text;
BEGIN
  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = auth.uid();
  INSERT INTO public.privacy_request_events (request_kind, request_id, event_type, actor_id, actor_email, body, metadata)
  VALUES (p_kind, p_id, p_type, auth.uid(), v_email, p_body, COALESCE(p_meta, '{}'::jsonb));
END;
$$;

REVOKE ALL ON FUNCTION public.privacy_require_staff() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.privacy_event_insert(text, uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- 7. Staff actions ------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_privacy_assign(p_kind text, p_id uuid, p_assignee uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_n integer;
  v_email text;
BEGIN
  PERFORM public.privacy_require_staff();
  IF p_kind NOT IN ('dsar', 'legal') THEN RAISE EXCEPTION 'invalid_kind' USING ERRCODE = '22023'; END IF;
  IF p_assignee IS NOT NULL AND NOT public.is_vireek_staff(p_assignee) THEN
    RAISE EXCEPTION 'assignee_not_staff' USING ERRCODE = '22023';
  END IF;

  IF p_kind = 'dsar' THEN
    UPDATE public.data_subject_requests SET assignee_id = p_assignee
     WHERE id = p_id AND status IN ('pending_verification', 'in_progress');
  ELSE
    UPDATE public.legal_requests SET assignee_id = p_assignee WHERE id = p_id AND outcome = 'pending';
  END IF;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN RAISE EXCEPTION 'not_found_or_closed' USING ERRCODE = '22023'; END IF;

  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = p_assignee;
  PERFORM public.privacy_event_insert(p_kind, p_id, 'assigned', NULL, jsonb_build_object('assignee_id', p_assignee, 'assignee_email', v_email));
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_privacy_add_note(p_kind text, p_id uuid, p_body text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_body text := btrim(COALESCE(p_body, ''));
  v_exists boolean;
BEGIN
  PERFORM public.privacy_require_staff();
  IF p_kind NOT IN ('dsar', 'legal') THEN RAISE EXCEPTION 'invalid_kind' USING ERRCODE = '22023'; END IF;
  IF char_length(v_body) < 1 OR char_length(v_body) > 2000 THEN RAISE EXCEPTION 'note_required' USING ERRCODE = '22023'; END IF;
  IF p_kind = 'dsar' THEN
    SELECT EXISTS (SELECT 1 FROM public.data_subject_requests WHERE id = p_id AND status <> 'expired') INTO v_exists;
  ELSE
    SELECT EXISTS (SELECT 1 FROM public.legal_requests WHERE id = p_id) INTO v_exists;
  END IF;
  IF NOT v_exists THEN RAISE EXCEPTION 'not_found_or_closed' USING ERRCODE = '22023'; END IF;
  PERFORM public.privacy_event_insert(p_kind, p_id, 'note', v_body, '{}'::jsonb);
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_privacy_verify(p_kind text, p_id uuid, p_result text, p_method text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_method text := btrim(COALESCE(p_method, ''));
  v_n integer;
BEGIN
  v_actor := public.privacy_require_staff();
  IF p_kind NOT IN ('dsar', 'legal') THEN RAISE EXCEPTION 'invalid_kind' USING ERRCODE = '22023'; END IF;
  IF p_result NOT IN ('confirmed', 'failed') THEN RAISE EXCEPTION 'invalid_result' USING ERRCODE = '22023'; END IF;
  IF char_length(v_method) < 5 OR char_length(v_method) > 200 THEN RAISE EXCEPTION 'method_required' USING ERRCODE = '22023'; END IF;

  IF p_kind = 'dsar' THEN
    UPDATE public.data_subject_requests
       SET identity_check = p_result, identity_checked_by = v_actor, identity_checked_at = now()
     WHERE id = p_id AND status = 'in_progress';
  ELSE
    UPDATE public.legal_requests
       SET verification_status = CASE p_result WHEN 'confirmed' THEN 'verified' ELSE 'rejected' END,
           verification_method = v_method, verified_by = v_actor, verified_at = now()
     WHERE id = p_id AND outcome = 'pending';
  END IF;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN RAISE EXCEPTION 'not_found_or_closed' USING ERRCODE = '22023'; END IF;

  PERFORM public.privacy_event_insert(p_kind, p_id, 'verified', v_method, jsonb_build_object('result', p_result));
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_privacy_extend(p_id uuid, p_days integer, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_reason text := btrim(COALESCE(p_reason, ''));
  s public.data_subject_requests%ROWTYPE;
  r public.privacy_response_rules%ROWTYPE;
  v_new timestamptz;
BEGIN
  PERFORM public.privacy_require_staff();
  IF char_length(v_reason) < 15 OR char_length(v_reason) > 500 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023'; END IF;
  IF p_days IS NULL OR p_days < 1 OR p_days > 365 THEN RAISE EXCEPTION 'invalid_days' USING ERRCODE = '22023'; END IF;

  SELECT * INTO s FROM public.data_subject_requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR s.status <> 'in_progress' THEN RAISE EXCEPTION 'not_found_or_closed' USING ERRCODE = '22023'; END IF;
  IF s.due_at IS NULL THEN RAISE EXCEPTION 'no_due_date' USING ERRCODE = '22023'; END IF;

  SELECT * INTO r FROM public.privacy_rule_for('dsar', s.region);
  IF NOT FOUND OR s.extension_days + p_days > r.max_extension_days THEN
    RAISE EXCEPTION 'extension_not_allowed' USING ERRCODE = '22023';
  END IF;

  v_new := ((s.due_at AT TIME ZONE 'UTC') + make_interval(days => p_days)) AT TIME ZONE 'UTC';
  UPDATE public.data_subject_requests
     SET extension_days = extension_days + p_days, extension_reason = v_reason, due_at = v_new
   WHERE id = s.id;
  PERFORM public.privacy_event_insert('dsar', s.id, 'extended', v_reason, jsonb_build_object('days', p_days, 'old_due_at', s.due_at, 'new_due_at', v_new));
  RETURN jsonb_build_object('due_at', v_new);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_privacy_close(
  p_kind text, p_id uuid, p_status text, p_outcome text, p_note text, p_counsel_reviewed_on date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_note text := btrim(COALESCE(p_note, ''));
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  s public.data_subject_requests%ROWTYPE;
  l public.legal_requests%ROWTYPE;
  v_cons text;
BEGIN
  PERFORM public.privacy_require_staff();
  IF p_kind NOT IN ('dsar', 'legal') THEN RAISE EXCEPTION 'invalid_kind' USING ERRCODE = '22023'; END IF;
  IF char_length(v_note) < 10 OR char_length(v_note) > 1000 THEN RAISE EXCEPTION 'note_required' USING ERRCODE = '22023'; END IF;

  IF p_kind = 'dsar' THEN
    IF p_status NOT IN ('completed', 'rejected', 'cancelled') THEN RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023'; END IF;
    IF NOT (
      (p_status = 'completed' AND p_outcome IN ('fulfilled', 'partially_fulfilled', 'no_data_found'))
      OR (p_status = 'rejected' AND p_outcome IN ('denied', 'not_applicable'))
      OR (p_status = 'cancelled' AND p_outcome = 'withdrawn')
    ) THEN RAISE EXCEPTION 'invalid_outcome' USING ERRCODE = '22023'; END IF;

    SELECT * INTO s FROM public.data_subject_requests WHERE id = p_id FOR UPDATE;
    IF NOT FOUND OR s.status NOT IN ('pending_verification', 'in_progress') THEN
      RAISE EXCEPTION 'not_found_or_closed' USING ERRCODE = '22023';
    END IF;
    IF p_status = 'completed' AND s.status = 'pending_verification' THEN
      RAISE EXCEPTION 'verification_incomplete' USING ERRCODE = '22023';
    END IF;
    IF p_status = 'completed' AND s.request_kind = 'delete' AND EXISTS (
      SELECT 1 FROM public.deletion_requests d
       WHERE d.dsar_id = s.id AND d.status IN ('grace_period', 'processing', 'blocked_legal_hold')
    ) THEN
      RAISE EXCEPTION 'erasure_not_finished' USING ERRCODE = '22023';
    END IF;

    UPDATE public.data_subject_requests
       SET status = p_status, outcome = p_outcome, resolution_note = v_note, completed_at = now()
     WHERE id = s.id;
  ELSE
    IF p_outcome NOT IN ('complied_in_full', 'complied_in_part', 'objected', 'challenged', 'rejected_invalid', 'no_data_found', 'withdrawn_by_requester') THEN
      RAISE EXCEPTION 'invalid_outcome' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO l FROM public.legal_requests WHERE id = p_id FOR UPDATE;
    IF NOT FOUND OR l.outcome <> 'pending' THEN RAISE EXCEPTION 'not_found_or_closed' USING ERRCODE = '22023'; END IF;
    BEGIN
      UPDATE public.legal_requests
         SET outcome = p_outcome,
             closed_on = GREATEST(v_today, l.received_on),
             responded_on = CASE WHEN p_outcome IN ('complied_in_full', 'complied_in_part', 'objected', 'challenged')
                                 THEN GREATEST(v_today, l.received_on) ELSE l.responded_on END,
             counsel_reviewed_on = COALESCE(p_counsel_reviewed_on, l.counsel_reviewed_on)
       WHERE id = l.id;
    EXCEPTION WHEN check_violation THEN
      GET STACKED DIAGNOSTICS v_cons = CONSTRAINT_NAME;
      IF v_cons = 'legal_requests_disclosure_needs_review' THEN
        RAISE EXCEPTION 'counsel_review_required' USING ERRCODE = '22023';
      END IF;
      RAISE EXCEPTION 'invalid_value' USING ERRCODE = '22023';
    END;
  END IF;

  PERFORM public.privacy_event_insert(p_kind, p_id, 'closed', v_note, jsonb_build_object('status', p_status, 'outcome', p_outcome));
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_privacy_create_legal(
  p_request_type text, p_country text, p_region text, p_authority text, p_received_on date,
  p_due_on date, p_scope_summary text, p_reference text, p_nondisclosure boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_country text := upper(btrim(COALESCE(p_country, '')));
  v_due date := p_due_on;
  v_start timestamptz;
  v_calc timestamptz;
  v_id uuid;
BEGIN
  v_actor := public.privacy_require_staff();
  IF p_received_on IS NULL THEN RAISE EXCEPTION 'invalid_value' USING ERRCODE = '22023'; END IF;

  IF v_due IS NULL THEN
    v_start := (p_received_on::timestamp AT TIME ZONE 'UTC');
    v_calc := public.privacy_compute_due_at('legal', v_country, v_start, v_start, 0);
    IF v_calc IS NOT NULL THEN v_due := (v_calc AT TIME ZONE 'UTC')::date; END IF;
  END IF;

  BEGIN
    INSERT INTO public.legal_requests (reference, request_type, jurisdiction_country, jurisdiction_region, requesting_authority,
                                       received_on, due_on, scope_summary, nondisclosure_order, created_by)
    VALUES (p_reference, p_request_type, v_country, p_region, p_authority, p_received_on, v_due, p_scope_summary,
            COALESCE(p_nondisclosure, false), v_actor)
    RETURNING id INTO v_id;
  EXCEPTION
    WHEN unique_violation THEN RAISE EXCEPTION 'duplicate_reference' USING ERRCODE = '22023';
    WHEN check_violation OR invalid_parameter_value OR not_null_violation THEN RAISE EXCEPTION 'invalid_value' USING ERRCODE = '22023';
  END;

  PERFORM public.privacy_event_insert('legal', v_id, 'created', NULL, jsonb_build_object('request_type', p_request_type, 'due_on', v_due));
  RETURN jsonb_build_object('id', v_id, 'due_on', v_due);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_privacy_rule_set(
  p_scope text, p_jurisdiction text, p_response_days integer, p_max_extension_days integer, p_clock_starts_on text,
  p_due_soon_days integer, p_confirmed boolean, p_source_note text, p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor uuid;
  v_actor_email text;
  v_reason text := btrim(COALESCE(p_reason, ''));
  v_jur text := btrim(COALESCE(p_jurisdiction, ''));
BEGIN
  v_actor := public.privacy_require_staff();
  IF COALESCE(auth.jwt() ->> 'aal', '') <> 'aal2' THEN RAISE EXCEPTION 'aal2_required' USING ERRCODE = '42501'; END IF;
  IF char_length(v_reason) < 15 OR char_length(v_reason) > 500 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023'; END IF;

  BEGIN
    INSERT INTO public.privacy_response_rules AS r (scope, jurisdiction, response_days, max_extension_days, clock_starts_on, due_soon_days, confirmed, source_note, updated_by, updated_at)
    VALUES (p_scope, v_jur, p_response_days, COALESCE(p_max_extension_days, 0), COALESCE(p_clock_starts_on, 'verified'),
            COALESCE(p_due_soon_days, 7), COALESCE(p_confirmed, false), NULLIF(btrim(COALESCE(p_source_note, '')), ''), v_actor, now())
    ON CONFLICT (scope, jurisdiction) DO UPDATE SET
      response_days = EXCLUDED.response_days, max_extension_days = EXCLUDED.max_extension_days,
      clock_starts_on = EXCLUDED.clock_starts_on, due_soon_days = EXCLUDED.due_soon_days, confirmed = EXCLUDED.confirmed,
      source_note = EXCLUDED.source_note, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at;
  EXCEPTION WHEN check_violation OR not_null_violation THEN
    RAISE EXCEPTION 'invalid_value' USING ERRCODE = '22023';
  END;

  SELECT u.email INTO v_actor_email FROM auth.users u WHERE u.id = v_actor;
  INSERT INTO public.staff_audit_log (staff_id, staff_email, action, reason, metadata)
  VALUES (v_actor, v_actor_email, 'explorer_list', v_reason,
          jsonb_build_object('view', 'privacy_rule_changed', 'scope', p_scope, 'jurisdiction', v_jur,
                             'response_days', p_response_days, 'confirmed', COALESCE(p_confirmed, false)));
  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.staff_privacy_queue(boolean, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_privacy_assign(text, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_privacy_add_note(text, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_privacy_verify(text, uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_privacy_extend(uuid, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_privacy_close(text, uuid, text, text, text, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_privacy_create_legal(text, text, text, text, date, date, text, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_privacy_rule_set(text, text, integer, integer, text, integer, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_privacy_queue(boolean, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_privacy_assign(text, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_privacy_add_note(text, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_privacy_verify(text, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_privacy_extend(uuid, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_privacy_close(text, uuid, text, text, text, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_privacy_create_legal(text, text, text, text, date, date, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_privacy_rule_set(text, text, integer, integer, text, integer, boolean, text, text) TO authenticated;
