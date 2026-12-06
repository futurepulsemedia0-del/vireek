/*
  # DSA notice-and-action (Regulation (EU) 2022/2065, Art. 16-17) for user-generated content

  Applicability and open legal questions: docs/compliance/dsa.md (TODO(counsel)).

  ## What this adds
  - dsa_content_reports  : one notice per report. Holds the Art. 16(2) elements: exact location (URL), explanation,
                           notifier name + e-mail (optional ONLY for the child-sexual-abuse category), bona fide statement.
  - dsa_report_log       : append-only audit of every step. No client has grants on it.
  - dsa_submit_report()  : callable by anon and authenticated users (the notice must not require an account).
  - dsa_my_reports(), dsa_my_decisions() : a signed-in notifier / affected author reads their own rows.
  - dsa_staff_list/get/claim/decide() : Vireek staff queue (is_vireek_staff). A staff member cannot decide a report
                           they filed or one about their own content.
  - Statement of reasons (Art. 17) is stored with the decision and shown to the affected author.
  - community_threads / community_replies get moderation_status (visible|removed); the existing SELECT policies are
    replaced so removed content is hidden from everyone except its author. talent_postings are closed on removal.

  ## Surfaces covered today (targets): community_thread, community_reply, talent_posting
  Other public surfaces get a target type when they get a report button (see docs/compliance/dsa.md, section 3).

  ## Security
  - New tables: RLS on, all privileges revoked from anon/authenticated, no policies. Access only through the RPCs.
  - Every function is REVOKEd from PUBLIC then granted explicitly (bottom of file). SECURITY DEFINER functions pin search_path.
  - Abuse limits on the public endpoint: per signed-in user 20 notices/24 h, per e-mail 5/hour, anonymous global 200/hour,
    one open notice per notifier per target (a repeat returns the existing reference). TODO(owner): add CAPTCHA/WAF at the edge.
  - The notice stores a SHA-256 of the reported content as it was, never a copy of the content.
  - Notifier e-mail/name are personal data visible to staff only. TODO(counsel): retention period, privacy notice text.

  ## NOT implemented here (see docs): e-mail acknowledgement/decision messages to the notifier (Art. 16(4)-(5)),
  internal complaint handling (Art. 20), trusted flaggers (Art. 22), transparency reporting (Art. 15/24).

  ## Rollback (destroys report history; only before real use)
  DROP FUNCTION public.dsa_submit_report(text, text, text, text, text, text, text, boolean); DROP FUNCTION public.dsa_my_reports();
  DROP FUNCTION public.dsa_my_decisions(); DROP FUNCTION public.dsa_staff_list(text, integer); DROP FUNCTION public.dsa_staff_get(uuid);
  DROP FUNCTION public.dsa_staff_claim(uuid); DROP FUNCTION public.dsa_staff_decide(uuid, text, text, text, text);
  DROP TABLE public.dsa_report_log, public.dsa_content_reports;
  ALTER TABLE public.community_threads DROP COLUMN moderation_status; ALTER TABLE public.community_replies DROP COLUMN moderation_status;
  (then recreate the two SELECT policies from 20261203000000_customer_community.sql)
*/

-- =============================================================
-- 0. Vocabularies
-- =============================================================
CREATE OR REPLACE FUNCTION public.dsa_report_reasons()
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  -- Internal categories, not legal definitions. TODO(counsel): confirm the list.
  SELECT ARRAY['child_sexual_abuse', 'terrorist_content', 'hate_or_discrimination', 'fraud_or_scam', 'intellectual_property',
               'privacy_violation', 'defamation', 'consumer_protection', 'violates_terms', 'other_illegal']::text[];
$$;

-- =============================================================
-- 1. Moderation columns on reportable content
-- =============================================================
ALTER TABLE public.community_threads ADD COLUMN IF NOT EXISTS moderation_status text NOT NULL DEFAULT 'visible';
ALTER TABLE public.community_replies ADD COLUMN IF NOT EXISTS moderation_status text NOT NULL DEFAULT 'visible';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'community_threads_moderation_check' AND conrelid = 'public.community_threads'::regclass) THEN
    ALTER TABLE public.community_threads ADD CONSTRAINT community_threads_moderation_check CHECK (moderation_status IN ('visible', 'removed'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'community_replies_moderation_check' AND conrelid = 'public.community_replies'::regclass) THEN
    ALTER TABLE public.community_replies ADD CONSTRAINT community_replies_moderation_check CHECK (moderation_status IN ('visible', 'removed'));
  END IF;
END;
$$;

-- Removed content is hidden from everyone except its author (who needs it to understand the statement of reasons).
DROP POLICY IF EXISTS "Authenticated users view community threads" ON public.community_threads;
CREATE POLICY "Authenticated users view community threads" ON public.community_threads
  FOR SELECT TO authenticated USING (moderation_status = 'visible' OR author_id = auth.uid());
DROP POLICY IF EXISTS "Authenticated users view community replies" ON public.community_replies;
CREATE POLICY "Authenticated users view community replies" ON public.community_replies
  FOR SELECT TO authenticated USING (moderation_status = 'visible' OR author_id = auth.uid());

-- =============================================================
-- 2. Tables
-- =============================================================
CREATE TABLE IF NOT EXISTS public.dsa_content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL DEFAULT ('DSA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))),
  target_type text NOT NULL,
  target_ref text NOT NULL,
  content_url text NOT NULL,
  content_sha256 text NOT NULL,
  affected_user_id uuid,
  reason_code text NOT NULL,
  explanation text NOT NULL,
  reporter_user_id uuid,
  reporter_name text,
  reporter_email text,
  bona_fide boolean NOT NULL,
  status text NOT NULL DEFAULT 'open',
  assigned_to uuid,
  claimed_at timestamptz,
  decision text,
  decision_reason_code text,
  decision_note text,
  statement_of_reasons jsonb,
  decided_by uuid,
  decided_at timestamptz,
  received_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dcr_target_type_check CHECK (target_type IN ('community_thread', 'community_reply', 'talent_posting')),
  CONSTRAINT dcr_target_ref_check CHECK (char_length(target_ref) BETWEEN 3 AND 100),
  CONSTRAINT dcr_url_check CHECK (content_url ~ '^(https://[^[:space:]]+|/[^[:space:]]*)$' AND char_length(content_url) <= 2000),
  CONSTRAINT dcr_hash_check CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT dcr_reason_check CHECK (reason_code = ANY (public.dsa_report_reasons())),
  CONSTRAINT dcr_explanation_check CHECK (char_length(btrim(explanation)) BETWEEN 20 AND 3000),
  CONSTRAINT dcr_bona_fide_check CHECK (bona_fide IS TRUE),
  -- Art. 16(2)(c): name + e-mail are required, except for the child-sexual-abuse category.
  CONSTRAINT dcr_identity_check CHECK (
    reason_code = 'child_sexual_abuse'
    OR (reporter_name IS NOT NULL AND char_length(btrim(reporter_name)) BETWEEN 2 AND 120
        AND reporter_email IS NOT NULL AND reporter_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND char_length(reporter_email) <= 200)
  ),
  CONSTRAINT dcr_status_check CHECK (status IN ('open', 'under_review', 'actioned', 'no_action')),
  CONSTRAINT dcr_decision_check CHECK (decision IS NULL OR decision IN ('remove', 'no_action')),
  CONSTRAINT dcr_note_check CHECK (decision_note IS NULL OR char_length(decision_note) BETWEEN 10 AND 2000),
  CONSTRAINT dcr_review_check CHECK (status <> 'under_review' OR (assigned_to IS NOT NULL AND claimed_at IS NOT NULL)),
  CONSTRAINT dcr_decided_check CHECK (
    status NOT IN ('actioned', 'no_action')
    OR (decision IS NOT NULL AND decision_reason_code IS NOT NULL AND decision_note IS NOT NULL
        AND statement_of_reasons IS NOT NULL AND decided_by IS NOT NULL AND decided_at IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_dcr_reference ON public.dsa_content_reports(reference);
CREATE INDEX IF NOT EXISTS idx_dcr_queue ON public.dsa_content_reports(status, received_at) WHERE status IN ('open', 'under_review');
CREATE INDEX IF NOT EXISTS idx_dcr_target ON public.dsa_content_reports(target_type, target_ref);
CREATE INDEX IF NOT EXISTS idx_dcr_reporter ON public.dsa_content_reports(reporter_user_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_dcr_email ON public.dsa_content_reports(lower(reporter_email), received_at DESC) WHERE reporter_email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_dcr_affected ON public.dsa_content_reports(affected_user_id) WHERE affected_user_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_dcr_updated_at ON public.dsa_content_reports;
CREATE TRIGGER trg_dcr_updated_at BEFORE UPDATE ON public.dsa_content_reports
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- The notice itself (what was reported, by whom, when) never changes after receipt.
CREATE OR REPLACE FUNCTION public.dsa_reports_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'dsa:immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.reference IS DISTINCT FROM OLD.reference
     OR NEW.target_type IS DISTINCT FROM OLD.target_type OR NEW.target_ref IS DISTINCT FROM OLD.target_ref
     OR NEW.content_url IS DISTINCT FROM OLD.content_url OR NEW.content_sha256 IS DISTINCT FROM OLD.content_sha256
     OR NEW.reason_code IS DISTINCT FROM OLD.reason_code OR NEW.explanation IS DISTINCT FROM OLD.explanation
     OR NEW.reporter_user_id IS DISTINCT FROM OLD.reporter_user_id OR NEW.received_at IS DISTINCT FROM OLD.received_at THEN
    RAISE EXCEPTION 'dsa:immutable' USING ERRCODE = '42501';
  END IF;
  IF OLD.status IN ('actioned', 'no_action') THEN
    RAISE EXCEPTION 'dsa:already_decided' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_dcr_guard ON public.dsa_content_reports;
CREATE TRIGGER trg_dcr_guard BEFORE UPDATE OR DELETE ON public.dsa_content_reports
  FOR EACH ROW EXECUTE FUNCTION public.dsa_reports_guard();

CREATE TABLE IF NOT EXISTS public.dsa_report_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL,
  actor_user_id uuid,
  actor_kind text NOT NULL CHECK (actor_kind IN ('notifier', 'moderator', 'system')),
  action text NOT NULL CHECK (action IN ('received', 'claimed', 'removed', 'no_action', 'content_hidden', 'content_closed')),
  note text CHECK (note IS NULL OR char_length(note) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dsa_log_report ON public.dsa_report_log(report_id, created_at);

CREATE OR REPLACE FUNCTION public.dsa_log_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION 'The DSA log is append-only.' USING ERRCODE = '42501';
END;
$$;
DROP TRIGGER IF EXISTS trg_dsa_log_no_update ON public.dsa_report_log;
CREATE TRIGGER trg_dsa_log_no_update BEFORE UPDATE OR DELETE ON public.dsa_report_log
  FOR EACH ROW EXECUTE FUNCTION public.dsa_log_immutable();
DROP TRIGGER IF EXISTS trg_dsa_log_no_truncate ON public.dsa_report_log;
CREATE TRIGGER trg_dsa_log_no_truncate BEFORE TRUNCATE ON public.dsa_report_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.dsa_log_immutable();

ALTER TABLE public.dsa_content_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dsa_report_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dsa_content_reports, public.dsa_report_log FROM anon, authenticated;
-- Intentionally no policies and no grants: everything goes through the RPCs below.

-- =============================================================
-- 3. Internal helpers (no client grants)
-- =============================================================

-- Resolves a target to (target_found, owner_id, content_hash). With p_visible_only, hidden/removed/non-open content
-- is "not found" (public intake); staff pass false to see the current state of any reported item.
CREATE OR REPLACE FUNCTION public.dsa_resolve_target(p_type text, p_ref text, p_visible_only boolean DEFAULT true)
RETURNS TABLE (target_found boolean, owner_id uuid, content_hash text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_type = 'community_thread' THEN
    RETURN QUERY SELECT true, t.author_id, encode(sha256(convert_to(t.title || E'\n' || t.body, 'UTF8')), 'hex')
      FROM public.community_threads t WHERE t.id::text = p_ref AND (NOT p_visible_only OR t.moderation_status = 'visible');
  ELSIF p_type = 'community_reply' THEN
    RETURN QUERY SELECT true, r.author_id, encode(sha256(convert_to(r.body, 'UTF8')), 'hex')
      FROM public.community_replies r WHERE r.id::text = p_ref AND (NOT p_visible_only OR r.moderation_status = 'visible');
  ELSIF p_type = 'talent_posting' THEN
    RETURN QUERY SELECT true, p.created_by, encode(sha256(convert_to(p.title || E'\n' || p.description, 'UTF8')), 'hex')
      FROM public.talent_postings p WHERE p.slug = p_ref AND (NOT p_visible_only OR p.status = 'open');
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.dsa_staff_guard()
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT public.is_vireek_staff(v_uid) THEN
    RAISE EXCEPTION 'dsa:not_allowed' USING ERRCODE = '42501';
  END IF;
  RETURN v_uid;
END;
$$;

CREATE OR REPLACE FUNCTION public.dsa_log(p_report uuid, p_actor uuid, p_kind text, p_action text, p_note text DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.dsa_report_log (report_id, actor_user_id, actor_kind, action, note) VALUES (p_report, p_actor, p_kind, p_action, p_note);
$$;

-- =============================================================
-- 4. Public notice intake (anon + authenticated)
-- =============================================================
CREATE OR REPLACE FUNCTION public.dsa_submit_report(
  p_target_type text, p_target_ref text, p_url text, p_reason text, p_explanation text,
  p_name text, p_email text, p_bona_fide boolean
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_type text := btrim(COALESCE(p_target_type, ''));
  v_ref text := btrim(COALESCE(p_target_ref, ''));
  v_url text := btrim(COALESCE(p_url, ''));
  v_expl text := btrim(COALESCE(p_explanation, ''));
  v_name text := NULLIF(btrim(COALESCE(p_name, '')), '');
  v_email text := NULLIF(lower(btrim(COALESCE(p_email, ''))), '');
  v_target record;
  v_existing record;
  v_row public.dsa_content_reports%ROWTYPE;
BEGIN
  IF p_bona_fide IS NOT TRUE THEN RAISE EXCEPTION 'dsa:bona_fide_required' USING ERRCODE = '22023'; END IF;
  IF p_reason IS NULL OR NOT (p_reason = ANY (public.dsa_report_reasons())) THEN RAISE EXCEPTION 'dsa:invalid_reason' USING ERRCODE = '22023'; END IF;
  IF char_length(v_expl) < 20 OR char_length(v_expl) > 3000 THEN RAISE EXCEPTION 'dsa:invalid_explanation' USING ERRCODE = '22023'; END IF;
  IF v_url !~ '^(https://[^[:space:]]+|/[^[:space:]]*)$' OR char_length(v_url) > 2000 THEN RAISE EXCEPTION 'dsa:invalid_url' USING ERRCODE = '22023'; END IF;
  IF p_reason <> 'child_sexual_abuse' THEN
    IF v_name IS NULL OR char_length(v_name) < 2 OR char_length(v_name) > 120 THEN RAISE EXCEPTION 'dsa:name_required' USING ERRCODE = '22023'; END IF;
    IF v_email IS NULL OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' OR char_length(v_email) > 200 THEN RAISE EXCEPTION 'dsa:email_required' USING ERRCODE = '22023'; END IF;
  END IF;

  SELECT * INTO v_target FROM public.dsa_resolve_target(v_type, v_ref, true);
  IF v_target.target_found IS NOT TRUE THEN RAISE EXCEPTION 'dsa:invalid_target' USING ERRCODE = '22023'; END IF;

  -- Abuse limits.
  IF v_uid IS NOT NULL THEN
    IF (SELECT count(*) FROM public.dsa_content_reports WHERE reporter_user_id = v_uid AND received_at > now() - interval '24 hours') >= 20 THEN
      RAISE EXCEPTION 'dsa:rate_limited' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    IF (SELECT count(*) FROM public.dsa_content_reports WHERE reporter_user_id IS NULL AND received_at > now() - interval '1 hour') >= 200 THEN
      RAISE EXCEPTION 'dsa:rate_limited' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  IF v_email IS NOT NULL AND (SELECT count(*) FROM public.dsa_content_reports WHERE lower(reporter_email) = v_email AND received_at > now() - interval '1 hour') >= 5 THEN
    RAISE EXCEPTION 'dsa:rate_limited' USING ERRCODE = 'P0001';
  END IF;

  -- One open notice per notifier per target: a repeat returns the existing reference.
  SELECT r.reference, r.received_at INTO v_existing FROM public.dsa_content_reports r
   WHERE r.target_type = v_type AND r.target_ref = v_ref AND r.status IN ('open', 'under_review')
     AND ((v_uid IS NOT NULL AND r.reporter_user_id = v_uid) OR (v_email IS NOT NULL AND lower(r.reporter_email) = v_email))
   LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('reference', v_existing.reference, 'received_at', v_existing.received_at, 'duplicate', true);
  END IF;

  INSERT INTO public.dsa_content_reports (
    target_type, target_ref, content_url, content_sha256, affected_user_id, reason_code, explanation,
    reporter_user_id, reporter_name, reporter_email, bona_fide
  ) VALUES (
    v_type, v_ref, v_url, v_target.content_hash, v_target.owner_id, p_reason, v_expl,
    v_uid, v_name, v_email, true
  ) RETURNING * INTO v_row;
  PERFORM public.dsa_log(v_row.id, v_uid, 'notifier', 'received');
  RETURN jsonb_build_object('reference', v_row.reference, 'received_at', v_row.received_at, 'duplicate', false);
END;
$$;

-- =============================================================
-- 5. Reads for the notifier / the affected author
-- =============================================================
CREATE OR REPLACE FUNCTION public.dsa_my_reports()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'reference', r.reference, 'target_type', r.target_type, 'reason_code', r.reason_code,
    'status', r.status, 'received_at', r.received_at, 'decided_at', r.decided_at, 'decision', r.decision
  ) ORDER BY r.received_at DESC), '[]'::jsonb)
  FROM public.dsa_content_reports r WHERE auth.uid() IS NOT NULL AND r.reporter_user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.dsa_my_decisions()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'reference', r.reference, 'target_type', r.target_type, 'decision', r.decision,
    'statement_of_reasons', r.statement_of_reasons, 'decided_at', r.decided_at
  ) ORDER BY r.decided_at DESC), '[]'::jsonb)
  FROM public.dsa_content_reports r
  WHERE auth.uid() IS NOT NULL AND r.affected_user_id = auth.uid() AND r.decision = 'remove';
$$;

-- =============================================================
-- 6. Staff queue
-- =============================================================
CREATE OR REPLACE FUNCTION public.dsa_staff_list(p_scope text DEFAULT 'active', p_limit integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.dsa_staff_guard();
  RETURN COALESCE((
    SELECT jsonb_agg(x ORDER BY x->>'received_at') FROM (
      SELECT jsonb_build_object('id', r.id, 'reference', r.reference, 'target_type', r.target_type, 'reason_code', r.reason_code,
             'status', r.status, 'assigned_to', r.assigned_to, 'received_at', r.received_at) AS x
        FROM public.dsa_content_reports r
       WHERE (p_scope = 'all') OR (p_scope = 'active' AND r.status IN ('open', 'under_review')) OR (p_scope = 'closed' AND r.status IN ('actioned', 'no_action'))
       ORDER BY r.received_at LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200)
    ) q
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.dsa_staff_get(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v public.dsa_content_reports%ROWTYPE;
  v_content text;
  v_now_hash text;
BEGIN
  PERFORM public.dsa_staff_guard();
  SELECT * INTO v FROM public.dsa_content_reports WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'dsa:not_found' USING ERRCODE = '42501'; END IF;
  -- Staff see the CURRENT content (not a stored copy). CSAM-category notices: do not open the content, escalate. TODO(counsel).
  IF v.reason_code <> 'child_sexual_abuse' THEN
    IF v.target_type = 'community_thread' THEN SELECT t.title || E'\n\n' || t.body INTO v_content FROM public.community_threads t WHERE t.id::text = v.target_ref;
    ELSIF v.target_type = 'community_reply' THEN SELECT r.body INTO v_content FROM public.community_replies r WHERE r.id::text = v.target_ref;
    ELSIF v.target_type = 'talent_posting' THEN SELECT p.title || E'\n\n' || p.description INTO v_content FROM public.talent_postings p WHERE p.slug = v.target_ref;
    END IF;
  END IF;
  SELECT t.content_hash INTO v_now_hash FROM public.dsa_resolve_target(v.target_type, v.target_ref, false) t;
  RETURN jsonb_build_object(
    'id', v.id, 'reference', v.reference, 'target_type', v.target_type, 'target_ref', v.target_ref, 'content_url', v.content_url,
    'reason_code', v.reason_code, 'explanation', v.explanation, 'status', v.status, 'assigned_to', v.assigned_to,
    'reporter_name', v.reporter_name, 'reporter_email', v.reporter_email, 'received_at', v.received_at,
    'content', v_content, 'content_unchanged', v_now_hash IS NOT NULL AND v_now_hash = v.content_sha256,
    'decision', v.decision, 'decision_reason_code', v.decision_reason_code, 'decision_note', v.decision_note, 'decided_at', v.decided_at,
    'conflict', (v.reporter_user_id = auth.uid() OR v.affected_user_id = auth.uid())
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.dsa_staff_claim(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := public.dsa_staff_guard(); v public.dsa_content_reports%ROWTYPE;
BEGIN
  SELECT * INTO v FROM public.dsa_content_reports WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'dsa:not_found' USING ERRCODE = '42501'; END IF;
  IF v.reporter_user_id = v_uid OR v.affected_user_id = v_uid THEN RAISE EXCEPTION 'dsa:conflict' USING ERRCODE = '42501'; END IF;
  IF v.status NOT IN ('open', 'under_review') THEN RAISE EXCEPTION 'dsa:already_decided' USING ERRCODE = '42501'; END IF;
  IF v.status = 'under_review' AND v.assigned_to IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'dsa:claimed_by_other' USING ERRCODE = '42501'; END IF;
  UPDATE public.dsa_content_reports SET status = 'under_review', assigned_to = v_uid, claimed_at = COALESCE(claimed_at, now()) WHERE id = p_id;
  PERFORM public.dsa_log(p_id, v_uid, 'moderator', 'claimed');
END;
$$;

-- p_decision: 'remove' | 'no_action'. p_ground: 'illegal_content' | 'terms'. The note becomes part of the statement of reasons
-- shown to the affected author: never put personal data about the notifier in it.
CREATE OR REPLACE FUNCTION public.dsa_staff_decide(p_id uuid, p_decision text, p_ground text, p_reason_code text, p_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := public.dsa_staff_guard();
  v public.dsa_content_reports%ROWTYPE;
  v_note text := btrim(COALESCE(p_note, ''));
  v_sor jsonb;
BEGIN
  IF p_decision NOT IN ('remove', 'no_action') THEN RAISE EXCEPTION 'dsa:invalid_decision' USING ERRCODE = '22023'; END IF;
  IF p_ground NOT IN ('illegal_content', 'terms') THEN RAISE EXCEPTION 'dsa:invalid_ground' USING ERRCODE = '22023'; END IF;
  IF p_reason_code IS NULL OR NOT (p_reason_code = ANY (public.dsa_report_reasons())) THEN RAISE EXCEPTION 'dsa:invalid_reason' USING ERRCODE = '22023'; END IF;
  IF char_length(v_note) < 10 OR char_length(v_note) > 2000 THEN RAISE EXCEPTION 'dsa:invalid_note' USING ERRCODE = '22023'; END IF;

  SELECT * INTO v FROM public.dsa_content_reports WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'dsa:not_found' USING ERRCODE = '42501'; END IF;
  IF v.reporter_user_id = v_uid OR v.affected_user_id = v_uid THEN RAISE EXCEPTION 'dsa:conflict' USING ERRCODE = '42501'; END IF;
  IF v.status NOT IN ('open', 'under_review') THEN RAISE EXCEPTION 'dsa:already_decided' USING ERRCODE = '42501'; END IF;
  IF v.status = 'under_review' AND v.assigned_to IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'dsa:claimed_by_other' USING ERRCODE = '42501'; END IF;

  -- Art. 17(3) elements. Redress codes are shown with localized text; TODO(counsel) confirm what Vireek must offer.
  v_sor := jsonb_build_object(
    'action', CASE WHEN p_decision = 'remove' THEN 'removed' ELSE 'none' END,
    'facts', v_note, 'ground_type', p_ground, 'ground', p_reason_code,
    'automated_detection', false, 'automated_decision', false,
    'redress', jsonb_build_array('contact_vireek', 'court'),
    'decided_at', now()
  );

  UPDATE public.dsa_content_reports
     SET status = CASE WHEN p_decision = 'remove' THEN 'actioned' ELSE 'no_action' END,
         decision = p_decision, decision_reason_code = p_reason_code, decision_note = v_note,
         statement_of_reasons = v_sor, decided_by = v_uid, decided_at = now(),
         assigned_to = COALESCE(assigned_to, v_uid), claimed_at = COALESCE(claimed_at, now())
   WHERE id = p_id;

  IF p_decision = 'remove' THEN
    IF v.target_type = 'community_thread' THEN
      UPDATE public.community_threads SET moderation_status = 'removed' WHERE id::text = v.target_ref;
      PERFORM public.dsa_log(p_id, v_uid, 'system', 'content_hidden');
    ELSIF v.target_type = 'community_reply' THEN
      UPDATE public.community_replies SET moderation_status = 'removed' WHERE id::text = v.target_ref;
      PERFORM public.dsa_log(p_id, v_uid, 'system', 'content_hidden');
    ELSIF v.target_type = 'talent_posting' THEN
      UPDATE public.talent_postings SET status = 'closed', closed_at = COALESCE(closed_at, now()) WHERE slug = v.target_ref AND status <> 'closed';
      PERFORM public.dsa_log(p_id, v_uid, 'system', 'content_closed');
    END IF;
  END IF;
  PERFORM public.dsa_log(p_id, v_uid, 'moderator', CASE WHEN p_decision = 'remove' THEN 'removed' ELSE 'no_action' END, v_note);
END;
$$;

-- =============================================================
-- 7. Grants (deny by default)
-- =============================================================
REVOKE ALL ON FUNCTION public.dsa_report_reasons() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.dsa_report_reasons() TO anon, authenticated;
REVOKE ALL ON FUNCTION public.dsa_resolve_target(text, text, boolean), public.dsa_staff_guard(), public.dsa_log(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dsa_submit_report(text, text, text, text, text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.dsa_submit_report(text, text, text, text, text, text, text, boolean) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.dsa_my_reports(), public.dsa_my_decisions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dsa_my_reports(), public.dsa_my_decisions() TO authenticated;
REVOKE ALL ON FUNCTION public.dsa_staff_list(text, integer), public.dsa_staff_get(uuid), public.dsa_staff_claim(uuid), public.dsa_staff_decide(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dsa_staff_list(text, integer), public.dsa_staff_get(uuid), public.dsa_staff_claim(uuid), public.dsa_staff_decide(uuid, text, text, text, text) TO authenticated;
