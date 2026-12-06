-- =============================================================
-- Speak-up / ethics reporting channel: staff-only case store behind the public /speak-up page
--
-- What already exists (reused, not duplicated):
--   * docs/compliance/ethics-channel.md   the design (scope, routes, process, conflicts). This migration is the
--                                          case store for the "web form" route in its section 3.
--   * profiles.is_staff                    staff flag. Staff alone is NOT enough here: see "handlers" below.
--   * edge_rate_limit_hit()                20280402000000_edge_security_primitives.sql (used by the edge function)
--   * staff_insider_alerts pattern         20290307000000_staff_insider_risk.sql (RLS on, no client privileges,
--                                          RPC access, append-only guards). Same shape on purpose.
--
-- Design
--   * Nobody but service_role touches the tables. Clients have NO table privileges and NO policies (RLS on =
--     default deny). The public intake runs in the edge function `ethics-report` (service role); case handlers
--     use the RPCs below.
--   * HANDLERS ARE AN ALLOWLIST, not "all staff": ethics_report_handlers. A concern about a staff member must
--     not be readable by every staff member. A handler must also still be profiles.is_staff.
--   * Fail closed: ethics_submit_report() refuses when no active handler exists, so a report is never accepted
--     into a queue that nobody reads.
--   * Anonymous option: is_anonymous = true forces reporter_name and reporter_contact to NULL (CHECK). The
--     reporter gets a case reference plus a random access code; only SHA-256(code) is stored, so the reporter
--     can read status and feedback without ever identifying themselves. The edge function never stores the IP.
--   * No retaliation / legal wording lives here. Deadlines come from ethics_channel_policy (NULL until counsel
--     sets them), never from a hard-coded number.
--   * Conflicts: a handler can recuse from a case; recused handlers cannot list, read or act on it.
--   * Audit: ethics_report_events is append-only and records every view by a handler.
--   * Report content columns are frozen after insert; a closed case is terminal (status, outcome, assignee).
--   * Delete is blocked for everyone except ethics_purge_report() (service_role, closed cases only, leaves a
--     content-free tombstone). When to purge is TODO(counsel): nothing here deletes automatically.
--   * Idempotent: IF NOT EXISTS / CREATE OR REPLACE / DROP TRIGGER IF EXISTS. Re-running changes nothing.
--   * Rollback: see the bottom of this file.
-- Depends on: auth.users, public.profiles (is_staff). No other tables.
-- =============================================================

-- 1. POLICY (singleton). NULL = not decided yet. TODO(counsel): legal deadlines, if any, may differ. -------------
CREATE TABLE IF NOT EXISTS public.ethics_channel_policy (
  id            boolean PRIMARY KEY DEFAULT true CHECK (id),
  ack_days      integer CHECK (ack_days IS NULL OR ack_days BETWEEN 1 AND 60),
  feedback_days integer CHECK (feedback_days IS NULL OR feedback_days BETWEEN 1 AND 365),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.ethics_channel_policy (id) VALUES (true) ON CONFLICT DO NOTHING;
ALTER TABLE public.ethics_channel_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ethics_channel_policy FROM PUBLIC, anon, authenticated;

-- 2. HANDLERS (who may read reports). Managed with SQL by the owner; no client write path. -----------------------
CREATE TABLE IF NOT EXISTS public.ethics_report_handlers (
  user_id   uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  added_at  timestamptz NOT NULL DEFAULT now(),
  note      text CHECK (note IS NULL OR char_length(note) <= 200)
);
ALTER TABLE public.ethics_report_handlers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ethics_report_handlers FROM PUBLIC, anon, authenticated;

-- 3. REPORTS ------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ethics_reports (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_ref             text NOT NULL UNIQUE CHECK (case_ref ~ '^SU-[0-9A-F]{8}$'),
  category             text NOT NULL CHECK (category IN (
                         'data_misuse','security_bypass','fraud','harassment','retaliation','safety','legal_breach','other')),
  description          text NOT NULL CHECK (char_length(description) BETWEEN 20 AND 8000),
  people_involved      text CHECK (people_involved IS NULL OR char_length(people_involved) <= 1000),
  occurred_when        text CHECK (occurred_when IS NULL OR char_length(occurred_when) <= 200),
  relationship         text CHECK (relationship IS NULL OR relationship IN
                         ('employee','contractor','partner','customer','other')),
  is_anonymous         boolean NOT NULL,
  reporter_name        text CHECK (reporter_name IS NULL OR char_length(reporter_name) BETWEEN 1 AND 120),
  reporter_contact     text CHECK (reporter_contact IS NULL OR char_length(reporter_contact) BETWEEN 3 AND 254),
  reporter_token_hash  text NOT NULL CHECK (reporter_token_hash ~ '^[0-9a-f]{64}$'),
  status               text NOT NULL DEFAULT 'received' CHECK (status IN ('received','acknowledged','in_review','closed')),
  outcome              text CHECK (outcome IS NULL OR outcome IN
                         ('substantiated','partially_substantiated','unsubstantiated','out_of_scope','referred_external')),
  assigned_handler_id  uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  recused_handler_ids  uuid[] NOT NULL DEFAULT '{}',
  reporter_feedback    text CHECK (reporter_feedback IS NULL OR char_length(reporter_feedback) BETWEEN 10 AND 2000),
  reporter_feedback_at timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  acknowledged_at      timestamptz,
  closed_at            timestamptz,
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ethics_reports_anonymity_ck CHECK (
    (is_anonymous AND reporter_name IS NULL AND reporter_contact IS NULL) OR
    (NOT is_anonymous AND reporter_contact IS NOT NULL)),
  CONSTRAINT ethics_reports_closed_ck CHECK (
    (status = 'closed' AND outcome IS NOT NULL AND closed_at IS NOT NULL) OR
    (status <> 'closed' AND outcome IS NULL AND closed_at IS NULL)),
  CONSTRAINT ethics_reports_ack_ck CHECK (status = 'received' OR acknowledged_at IS NOT NULL),
  CONSTRAINT ethics_reports_feedback_ck CHECK ((reporter_feedback IS NULL) = (reporter_feedback_at IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_ethics_reports_status_created ON public.ethics_reports (status, created_at DESC);

ALTER TABLE public.ethics_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ethics_reports FROM PUBLIC, anon, authenticated;
-- No client policies on purpose: handlers read and act through the RPCs below.

-- 4. EVENTS (append-only audit trail; never holds report text) ---------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ethics_report_events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  report_id  uuid NOT NULL REFERENCES public.ethics_reports (id) ON DELETE CASCADE,
  actor_kind text NOT NULL CHECK (actor_kind IN ('system','handler')),
  actor_id   uuid,
  event      text NOT NULL CHECK (event IN (
               'submitted','viewed','acknowledged','review_started','closed','message_to_reporter','recused')),
  note       text CHECK (note IS NULL OR char_length(note) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ethics_events_actor_ck CHECK ((actor_kind = 'handler') = (actor_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_ethics_events_report ON public.ethics_report_events (report_id, id);
ALTER TABLE public.ethics_report_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ethics_report_events FROM PUBLIC, anon, authenticated;

-- 5. PURGE TOMBSTONES (case reference and time only: no content, no people) ------------------------------------
CREATE TABLE IF NOT EXISTS public.ethics_purge_log (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  case_ref  text NOT NULL,
  purged_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ethics_purge_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ethics_purge_log FROM PUBLIC, anon, authenticated;

-- 6. GUARDS -------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ethics_reports_guard()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_setting('vireek.ethics_purge', true) = 'on' AND OLD.status = 'closed' THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'ethics_reports: rows are not deleted (use ethics_purge_report on a closed case)'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- UPDATE: what the reporter wrote and the identity of the case are frozen.
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.case_ref IS DISTINCT FROM OLD.case_ref
     OR NEW.category IS DISTINCT FROM OLD.category
     OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.people_involved IS DISTINCT FROM OLD.people_involved
     OR NEW.occurred_when IS DISTINCT FROM OLD.occurred_when
     OR NEW.relationship IS DISTINCT FROM OLD.relationship
     OR NEW.is_anonymous IS DISTINCT FROM OLD.is_anonymous
     OR NEW.reporter_name IS DISTINCT FROM OLD.reporter_name
     OR NEW.reporter_contact IS DISTINCT FROM OLD.reporter_contact
     OR NEW.reporter_token_hash IS DISTINCT FROM OLD.reporter_token_hash
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'ethics_reports: report content is immutable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- A closed case is terminal (feedback to the reporter may still be added).
  IF OLD.status = 'closed'
     AND (NEW.status IS DISTINCT FROM OLD.status
          OR NEW.outcome IS DISTINCT FROM OLD.outcome
          OR NEW.closed_at IS DISTINCT FROM OLD.closed_at
          OR NEW.acknowledged_at IS DISTINCT FROM OLD.acknowledged_at
          OR NEW.assigned_handler_id IS DISTINCT FROM OLD.assigned_handler_id) THEN
    RAISE EXCEPTION 'ethics_reports: a closed case cannot be changed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_ethics_reports_guard ON public.ethics_reports;
CREATE TRIGGER trg_ethics_reports_guard BEFORE UPDATE OR DELETE ON public.ethics_reports
  FOR EACH ROW EXECUTE FUNCTION public.ethics_reports_guard();

CREATE OR REPLACE FUNCTION public.ethics_events_guard()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('vireek.ethics_purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'ethics_report_events is append-only' USING ERRCODE = 'insufficient_privilege';
END;
$$;
DROP TRIGGER IF EXISTS trg_ethics_events_guard ON public.ethics_report_events;
CREATE TRIGGER trg_ethics_events_guard BEFORE UPDATE OR DELETE ON public.ethics_report_events
  FOR EACH ROW EXECUTE FUNCTION public.ethics_events_guard();

-- 7. HELPERS (internal: not granted to any client role) -----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ethics_is_handler(p_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p_uid IS NOT NULL AND EXISTS (
    SELECT 1
      FROM public.ethics_report_handlers h
      JOIN public.profiles pr ON pr.id = h.user_id
     WHERE h.user_id = p_uid AND h.is_active AND pr.is_staff IS TRUE);
$$;
REVOKE ALL ON FUNCTION public.ethics_is_handler(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ethics_assert_handler()
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT public.ethics_is_handler(v_uid) THEN
    RAISE EXCEPTION 'ethics: case handler access required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN v_uid;
END;
$$;
REVOKE ALL ON FUNCTION public.ethics_assert_handler() FROM PUBLIC, anon, authenticated;

-- 8. PUBLIC-INTAKE RPCs (service_role only; called by the edge function) ------------------------------------------
-- true when at least one active handler exists. A boolean only: the count is never exposed.
CREATE OR REPLACE FUNCTION public.ethics_channel_open()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.ethics_report_handlers h
      JOIN public.profiles pr ON pr.id = h.user_id
     WHERE h.is_active AND pr.is_staff IS TRUE);
$$;
REVOKE ALL ON FUNCTION public.ethics_channel_open() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ethics_channel_open() TO service_role;

-- Addresses for the generic "a new report is waiting" notice. The notice never carries report content.
CREATE OR REPLACE FUNCTION public.ethics_handler_emails()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT pr.email::text
    FROM public.ethics_report_handlers h
    JOIN public.profiles pr ON pr.id = h.user_id
   WHERE h.is_active AND pr.is_staff IS TRUE AND pr.email IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.ethics_handler_emails() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ethics_handler_emails() TO service_role;

CREATE OR REPLACE FUNCTION public.ethics_submit_report(
  p_category text, p_description text, p_people text, p_when text, p_relationship text,
  p_anonymous boolean, p_name text, p_contact text, p_token_hash text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_ref  text;
  v_id   uuid;
  v_try  integer := 0;
BEGIN
  IF NOT public.ethics_channel_open() THEN
    RAISE EXCEPTION 'ethics_channel_not_open' USING ERRCODE = 'P0001';
  END IF;
  LOOP
    v_try := v_try + 1;
    v_ref := 'SU-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    BEGIN
      INSERT INTO public.ethics_reports (
        case_ref, category, description, people_involved, occurred_when, relationship,
        is_anonymous, reporter_name, reporter_contact, reporter_token_hash)
      VALUES (
        v_ref, p_category, p_description, nullif(btrim(p_people), ''), nullif(btrim(p_when), ''), p_relationship,
        coalesce(p_anonymous, true),
        CASE WHEN coalesce(p_anonymous, true) THEN NULL ELSE nullif(btrim(p_name), '') END,
        CASE WHEN coalesce(p_anonymous, true) THEN NULL ELSE nullif(btrim(p_contact), '') END,
        p_token_hash)
      RETURNING id INTO v_id;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      IF v_try >= 5 THEN RAISE; END IF;
    END;
  END LOOP;
  INSERT INTO public.ethics_report_events (report_id, actor_kind, event) VALUES (v_id, 'system', 'submitted');
  RETURN v_ref;
END;
$$;
REVOKE ALL ON FUNCTION public.ethics_submit_report(text,text,text,text,text,boolean,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ethics_submit_report(text,text,text,text,text,boolean,text,text,text) TO service_role;

-- What a reporter may see with case reference + access code: status, outcome label, feedback. Nothing else.
CREATE OR REPLACE FUNCTION public.ethics_reporter_status(p_case_ref text, p_token_hash text)
RETURNS TABLE (status text, outcome text, created_at timestamptz, acknowledged_at timestamptz, closed_at timestamptz,
               feedback text, feedback_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT r.status, r.outcome, r.created_at, r.acknowledged_at, r.closed_at, r.reporter_feedback, r.reporter_feedback_at
    FROM public.ethics_reports r
   WHERE r.case_ref = p_case_ref AND r.reporter_token_hash = p_token_hash;
$$;
REVOKE ALL ON FUNCTION public.ethics_reporter_status(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ethics_reporter_status(text, text) TO service_role;

-- 9. HANDLER RPCs (authenticated; every one asserts the caller is an active handler) -----------------------------
CREATE OR REPLACE FUNCTION public.ethics_list_reports(p_status text DEFAULT NULL, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS TABLE (id uuid, case_ref text, category text, status text, outcome text, is_anonymous boolean,
               created_at timestamptz, acknowledged_at timestamptz, ack_due_at timestamptz, closed_at timestamptz,
               assigned_handler_id uuid, assigned_to_me boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_uid uuid := public.ethics_assert_handler();
BEGIN
  IF p_status IS NOT NULL AND p_status NOT IN ('received','acknowledged','in_review','closed') THEN
    RAISE EXCEPTION 'ethics: invalid status filter' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT r.id, r.case_ref, r.category, r.status, r.outcome, r.is_anonymous, r.created_at, r.acknowledged_at,
         CASE WHEN r.acknowledged_at IS NULL AND pol.ack_days IS NOT NULL
              THEN r.created_at + make_interval(days => pol.ack_days) END,
         r.closed_at, r.assigned_handler_id, (r.assigned_handler_id = v_uid)
    FROM public.ethics_reports r
    CROSS JOIN public.ethics_channel_policy pol
   WHERE NOT (v_uid = ANY (r.recused_handler_ids))
     AND (p_status IS NULL OR r.status = p_status)
   ORDER BY r.created_at DESC
   LIMIT greatest(1, least(coalesce(p_limit, 50), 100)) OFFSET greatest(0, coalesce(p_offset, 0));
END;
$$;
REVOKE ALL ON FUNCTION public.ethics_list_reports(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ethics_list_reports(text, integer, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.ethics_get_report(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := public.ethics_assert_handler();
  r     public.ethics_reports%ROWTYPE;
  v_ack integer;
  v_out jsonb;
BEGIN
  SELECT * INTO r FROM public.ethics_reports WHERE id = p_id;
  IF NOT FOUND OR v_uid = ANY (r.recused_handler_ids) THEN
    RAISE EXCEPTION 'ethics: report not found' USING ERRCODE = 'no_data_found';
  END IF;
  INSERT INTO public.ethics_report_events (report_id, actor_kind, actor_id, event) VALUES (r.id, 'handler', v_uid, 'viewed');
  SELECT ack_days INTO v_ack FROM public.ethics_channel_policy;
  SELECT jsonb_build_object(
           'id', r.id, 'case_ref', r.case_ref, 'category', r.category, 'description', r.description,
           'people_involved', r.people_involved, 'occurred_when', r.occurred_when, 'relationship', r.relationship,
           'is_anonymous', r.is_anonymous, 'reporter_name', r.reporter_name, 'reporter_contact', r.reporter_contact,
           'status', r.status, 'outcome', r.outcome, 'created_at', r.created_at, 'acknowledged_at', r.acknowledged_at,
           'ack_due_at', CASE WHEN r.acknowledged_at IS NULL AND v_ack IS NOT NULL THEN r.created_at + make_interval(days => v_ack) END,
           'closed_at', r.closed_at, 'assigned_handler_id', r.assigned_handler_id,
           'reporter_feedback', r.reporter_feedback, 'reporter_feedback_at', r.reporter_feedback_at,
           'events', coalesce((
             SELECT jsonb_agg(jsonb_build_object('at', e.created_at, 'actor_kind', e.actor_kind, 'actor_id', e.actor_id,
                                                 'event', e.event, 'note', e.note) ORDER BY e.id)
               FROM public.ethics_report_events e WHERE e.report_id = r.id), '[]'::jsonb))
    INTO v_out;
  RETURN v_out;
END;
$$;
REVOKE ALL ON FUNCTION public.ethics_get_report(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ethics_get_report(uuid) TO authenticated;

-- received -> acknowledged -> in_review -> closed (outcome required). Skipping acknowledgement is not allowed.
CREATE OR REPLACE FUNCTION public.ethics_transition_report(p_id uuid, p_to text, p_note text, p_outcome text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid  uuid := public.ethics_assert_handler();
  r      public.ethics_reports%ROWTYPE;
  v_note text := btrim(coalesce(p_note, ''));
BEGIN
  IF p_to NOT IN ('acknowledged','in_review','closed') THEN
    RAISE EXCEPTION 'ethics: invalid target status' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_note) NOT BETWEEN 10 AND 2000 THEN
    RAISE EXCEPTION 'ethics: a note of 10 to 2000 characters is required' USING ERRCODE = '22023';
  END IF;
  IF p_to = 'closed' AND (p_outcome IS NULL OR p_outcome NOT IN
       ('substantiated','partially_substantiated','unsubstantiated','out_of_scope','referred_external')) THEN
    RAISE EXCEPTION 'ethics: a valid outcome is required to close' USING ERRCODE = '22023';
  END IF;
  IF p_to <> 'closed' AND p_outcome IS NOT NULL THEN
    RAISE EXCEPTION 'ethics: outcome is only set when closing' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO r FROM public.ethics_reports WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_uid = ANY (r.recused_handler_ids) THEN
    RAISE EXCEPTION 'ethics: report not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT ((r.status = 'received'     AND p_to = 'acknowledged')
       OR (r.status = 'acknowledged' AND p_to IN ('in_review','closed'))
       OR (r.status = 'in_review'    AND p_to = 'closed')) THEN
    RAISE EXCEPTION 'ethics: transition % -> % is not allowed', r.status, p_to USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;

  UPDATE public.ethics_reports SET
    status              = p_to,
    outcome             = CASE WHEN p_to = 'closed' THEN p_outcome END,
    acknowledged_at     = CASE WHEN p_to = 'acknowledged' THEN now() ELSE acknowledged_at END,
    closed_at           = CASE WHEN p_to = 'closed' THEN now() END,
    assigned_handler_id = CASE WHEN p_to = 'in_review' THEN coalesce(assigned_handler_id, v_uid) ELSE assigned_handler_id END,
    updated_at          = now()
  WHERE id = r.id;

  INSERT INTO public.ethics_report_events (report_id, actor_kind, actor_id, event, note)
  VALUES (r.id, 'handler', v_uid,
          CASE p_to WHEN 'acknowledged' THEN 'acknowledged' WHEN 'in_review' THEN 'review_started' ELSE 'closed' END,
          v_note);
  RETURN p_to;
END;
$$;
REVOKE ALL ON FUNCTION public.ethics_transition_report(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ethics_transition_report(uuid, text, text, text) TO authenticated;

-- One short message the reporter can read with their access code. Never put names or evidence in it.
CREATE OR REPLACE FUNCTION public.ethics_message_reporter(p_id uuid, p_message text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := public.ethics_assert_handler();
  r     public.ethics_reports%ROWTYPE;
  v_msg text := btrim(coalesce(p_message, ''));
BEGIN
  IF char_length(v_msg) NOT BETWEEN 10 AND 2000 THEN
    RAISE EXCEPTION 'ethics: a message of 10 to 2000 characters is required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO r FROM public.ethics_reports WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_uid = ANY (r.recused_handler_ids) THEN
    RAISE EXCEPTION 'ethics: report not found' USING ERRCODE = 'no_data_found';
  END IF;
  UPDATE public.ethics_reports SET reporter_feedback = v_msg, reporter_feedback_at = now(), updated_at = now() WHERE id = r.id;
  INSERT INTO public.ethics_report_events (report_id, actor_kind, actor_id, event) VALUES (r.id, 'handler', v_uid, 'message_to_reporter');
END;
$$;
REVOKE ALL ON FUNCTION public.ethics_message_reporter(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ethics_message_reporter(uuid, text) TO authenticated;

-- Step aside from a case (subject, reporter or otherwise involved). Returns how many OTHER active handlers can still
-- act on it; 0 means the case needs the external route in docs/compliance/ethics-channel.md section 5.
CREATE OR REPLACE FUNCTION public.ethics_recuse_self(p_id uuid, p_note text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid  uuid := public.ethics_assert_handler();
  r      public.ethics_reports%ROWTYPE;
  v_note text := btrim(coalesce(p_note, ''));
  v_left integer;
BEGIN
  IF char_length(v_note) NOT BETWEEN 10 AND 500 THEN
    RAISE EXCEPTION 'ethics: a note of 10 to 500 characters is required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO r FROM public.ethics_reports WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_uid = ANY (r.recused_handler_ids) THEN
    RAISE EXCEPTION 'ethics: report not found' USING ERRCODE = 'no_data_found';
  END IF;
  UPDATE public.ethics_reports SET
    recused_handler_ids = array_append(recused_handler_ids, v_uid),
    assigned_handler_id = CASE WHEN assigned_handler_id = v_uid AND status <> 'closed' THEN NULL ELSE assigned_handler_id END,
    updated_at = now()
  WHERE id = r.id;
  INSERT INTO public.ethics_report_events (report_id, actor_kind, actor_id, event, note) VALUES (r.id, 'handler', v_uid, 'recused', v_note);
  SELECT count(*)::integer INTO v_left
    FROM public.ethics_report_handlers h
    JOIN public.profiles pr ON pr.id = h.user_id
   WHERE h.is_active AND pr.is_staff IS TRUE
     AND h.user_id <> ALL (array_append(r.recused_handler_ids, v_uid));
  RETURN v_left;
END;
$$;
REVOKE ALL ON FUNCTION public.ethics_recuse_self(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ethics_recuse_self(uuid, text) TO authenticated;

-- 10. PURGE (service_role; closed cases only; leaves a tombstone with the case reference and time only) -----------
-- TODO(counsel): retention period and lawful basis. Nothing calls this automatically.
CREATE OR REPLACE FUNCTION public.ethics_purge_report(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r public.ethics_reports%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.ethics_reports WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF r.status <> 'closed' THEN
    RAISE EXCEPTION 'ethics: only closed cases can be purged' USING ERRCODE = 'object_not_in_prerequisite_state';
  END IF;
  PERFORM set_config('vireek.ethics_purge', 'on', true);
  INSERT INTO public.ethics_purge_log (case_ref) VALUES (r.case_ref);
  DELETE FROM public.ethics_reports WHERE id = r.id;
  PERFORM set_config('vireek.ethics_purge', 'off', true);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.ethics_purge_report(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ethics_purge_report(uuid) TO service_role;

-- =============================================================
-- ROLLBACK (only on an empty or exported table; destroys all reports):
--   DROP FUNCTION IF EXISTS public.ethics_purge_report(uuid), public.ethics_recuse_self(uuid, text),
--     public.ethics_message_reporter(uuid, text), public.ethics_transition_report(uuid, text, text, text),
--     public.ethics_get_report(uuid), public.ethics_list_reports(text, integer, integer),
--     public.ethics_reporter_status(text, text),
--     public.ethics_submit_report(text,text,text,text,text,boolean,text,text,text),
--     public.ethics_channel_open(), public.ethics_handler_emails(), public.ethics_assert_handler(), public.ethics_is_handler(uuid),
--     public.ethics_events_guard(), public.ethics_reports_guard();
--   DROP TABLE IF EXISTS public.ethics_purge_log, public.ethics_report_events, public.ethics_reports,
--     public.ethics_report_handlers, public.ethics_channel_policy;
-- =============================================================
