/*
  # Chat widget answer modes (human / rules / LLM / RAG / human-reviewed AI)

  Adds an OPTIONAL AI layer on top of the existing website chat widget. Touches no existing table:
  chat_widget_settings / chat_widget_messages keep their exact behaviour; accounts without a row in
  chat_widget_ai_settings behave exactly as before (human inbox only).

  Requires: chat_widget_settings, chat_widget_can_manage(), get_account_owner_id(), profiles.
  Idempotent: safe to run twice.

  ## Objects
  - chat_widget_ai_settings   : one row per account - answer_mode, owner brief, keyword rules, daily cap.
  - chat_widget_ai_turns      : one row per visitor question + the answer (or pending draft). Written ONLY by
                                the chat-widget-answer edge function (service role) and review_chat_widget_turn().
  - get_public_chat_widget_ai(p_key, p_host)      : anon - { ai: bool, mode } so the embed knows which UI to show.
  - get_chat_widget_reply(p_key, p_host, p_session, p_turn_id) : anon - the visitor's own reviewed reply (HITL polling).
  - review_chat_widget_turn(p_turn_id, p_action, p_text)       : authenticated manager - approve / edit / reject a draft.

  ## Security notes
  - Same trust model as the existing widget: the public key is NOT a secret. Abuse is bounded by allowed_domains
    (best effort), per-session / per-IP / per-account-daily limits enforced in the edge function, strict input
    validation, and a one-switch kill: set answer_mode back to 'human_support'.
  - session_id is an unguessable client-generated uuid; it is only ever a lookup key together with the public key.
  - Visitor text is stored PII-redacted (question_redacted). Answers are stored as sent.
  - Anonymous users get NO table access; only the two SECURITY DEFINER RPCs above.

  ## Rollback
    DROP FUNCTION IF EXISTS public.review_chat_widget_turn(uuid, text, text);
    DROP FUNCTION IF EXISTS public.get_chat_widget_reply(text, text, text, uuid);
    DROP FUNCTION IF EXISTS public.get_public_chat_widget_ai(text, text);
    DROP TABLE IF EXISTS chat_widget_ai_turns;
    DROP TABLE IF EXISTS chat_widget_ai_settings;
  (Dropping loses stored AI turns. The widget falls back to the human inbox automatically.)
*/

-- 1) Settings -------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS chat_widget_ai_settings (
  account_owner_id uuid PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  answer_mode text NOT NULL DEFAULT 'human_support',
  brief text NOT NULL DEFAULT '',
  rules jsonb NOT NULL DEFAULT '[]'::jsonb,
  daily_cap integer NOT NULL DEFAULT 200,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE chat_widget_ai_settings DROP CONSTRAINT IF EXISTS cwai_mode_check;
ALTER TABLE chat_widget_ai_settings ADD CONSTRAINT cwai_mode_check
  CHECK (answer_mode IN ('human_support', 'rule_based', 'llm_direct', 'rag', 'hitl'));
ALTER TABLE chat_widget_ai_settings DROP CONSTRAINT IF EXISTS cwai_brief_check;
ALTER TABLE chat_widget_ai_settings ADD CONSTRAINT cwai_brief_check CHECK (char_length(brief) <= 1500);
ALTER TABLE chat_widget_ai_settings DROP CONSTRAINT IF EXISTS cwai_rules_check;
ALTER TABLE chat_widget_ai_settings ADD CONSTRAINT cwai_rules_check
  CHECK (jsonb_typeof(rules) = 'array' AND jsonb_array_length(rules) <= 30 AND pg_column_size(rules) <= 40000);
ALTER TABLE chat_widget_ai_settings DROP CONSTRAINT IF EXISTS cwai_cap_check;
ALTER TABLE chat_widget_ai_settings ADD CONSTRAINT cwai_cap_check CHECK (daily_cap BETWEEN 0 AND 5000);
-- rule_based needs at least one rule, llm_direct needs a brief: refuse a config that can never answer.
ALTER TABLE chat_widget_ai_settings DROP CONSTRAINT IF EXISTS cwai_mode_prereq_check;
ALTER TABLE chat_widget_ai_settings ADD CONSTRAINT cwai_mode_prereq_check CHECK (
  (answer_mode <> 'rule_based' OR jsonb_array_length(rules) >= 1)
  AND (answer_mode <> 'llm_direct' OR char_length(btrim(brief)) >= 1)
);

ALTER TABLE chat_widget_ai_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cwai_select" ON chat_widget_ai_settings;
CREATE POLICY "cwai_select" ON chat_widget_ai_settings FOR SELECT TO authenticated
  USING (account_owner_id = public.get_account_owner_id());

DROP POLICY IF EXISTS "cwai_insert" ON chat_widget_ai_settings;
CREATE POLICY "cwai_insert" ON chat_widget_ai_settings FOR INSERT TO authenticated
  WITH CHECK (account_owner_id = public.get_account_owner_id() AND public.chat_widget_can_manage());

DROP POLICY IF EXISTS "cwai_update" ON chat_widget_ai_settings;
CREATE POLICY "cwai_update" ON chat_widget_ai_settings FOR UPDATE TO authenticated
  USING (account_owner_id = public.get_account_owner_id() AND public.chat_widget_can_manage())
  WITH CHECK (account_owner_id = public.get_account_owner_id() AND public.chat_widget_can_manage());

CREATE OR REPLACE FUNCTION public.chat_widget_ai_settings_touch()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_chat_widget_ai_settings_touch ON chat_widget_ai_settings;
CREATE TRIGGER trg_chat_widget_ai_settings_touch BEFORE UPDATE ON chat_widget_ai_settings
  FOR EACH ROW EXECUTE FUNCTION public.chat_widget_ai_settings_touch();

-- 2) Turns ----------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS chat_widget_ai_turns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_owner_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  session_id text NOT NULL,
  ip_hash text,
  mode text NOT NULL,
  question_redacted text NOT NULL,
  answer text,
  source text NOT NULL,
  status text NOT NULL,
  grounded boolean NOT NULL DEFAULT false,
  needs_attention boolean NOT NULL DEFAULT false,
  provider text,
  model text,
  latency_ms integer,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cwat_session_check CHECK (session_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  CONSTRAINT cwat_mode_check CHECK (mode IN ('human_support', 'rule_based', 'llm_direct', 'rag', 'hitl')),
  CONSTRAINT cwat_source_check CHECK (source IN ('emergency', 'rule', 'kb', 'llm', 'handoff')),
  CONSTRAINT cwat_status_check CHECK (status IN ('sent', 'pending_review', 'approved', 'edited', 'rejected', 'handoff')),
  CONSTRAINT cwat_q_check CHECK (char_length(question_redacted) BETWEEN 1 AND 500),
  CONSTRAINT cwat_a_check CHECK (answer IS NULL OR char_length(answer) <= 1200)
);
CREATE INDEX IF NOT EXISTS idx_cwat_account_created ON chat_widget_ai_turns(account_owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cwat_session ON chat_widget_ai_turns(account_owner_id, session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_cwat_ip ON chat_widget_ai_turns(account_owner_id, ip_hash, created_at) WHERE ip_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_cwat_pending ON chat_widget_ai_turns(account_owner_id, created_at DESC) WHERE status = 'pending_review';

ALTER TABLE chat_widget_ai_turns ENABLE ROW LEVEL SECURITY;

-- Staff can read their account's turns. No INSERT/UPDATE/DELETE policy: writes go through the
-- service-role edge function and review_chat_widget_turn() only.
DROP POLICY IF EXISTS "cwat_select" ON chat_widget_ai_turns;
CREATE POLICY "cwat_select" ON chat_widget_ai_turns FOR SELECT TO authenticated
  USING (account_owner_id = public.get_account_owner_id());

REVOKE ALL ON chat_widget_ai_turns FROM anon;
REVOKE INSERT, UPDATE, DELETE ON chat_widget_ai_turns FROM authenticated;

-- 3) Public: which UI should the embed show? ------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_chat_widget_ai(p_key text, p_host text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s chat_widget_settings;
  a chat_widget_ai_settings;
  v_host text := left(lower(nullif(trim(coalesce(p_host, '')), '')), 253);
BEGIN
  IF p_key IS NULL OR p_key !~ '^cw_[0-9a-f]{32}$' THEN RETURN NULL; END IF;
  SELECT * INTO s FROM chat_widget_settings WHERE public_key = p_key AND enabled;
  IF NOT FOUND OR NOT public.chat_widget_host_allowed(s.allowed_domains, v_host) THEN RETURN NULL; END IF;

  SELECT * INTO a FROM chat_widget_ai_settings WHERE account_owner_id = s.account_owner_id;
  IF NOT FOUND OR a.answer_mode = 'human_support' THEN
    RETURN jsonb_build_object('ai', false, 'mode', 'human_support');
  END IF;
  RETURN jsonb_build_object('ai', true, 'mode', a.answer_mode);
END;
$$;
REVOKE ALL ON FUNCTION public.get_public_chat_widget_ai(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_chat_widget_ai(text, text) TO anon, authenticated;

-- 4) Public: poll for a reviewed reply (HITL) ----------------------------------------------
CREATE OR REPLACE FUNCTION public.get_chat_widget_reply(p_key text, p_host text, p_session text, p_turn_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s chat_widget_settings;
  t chat_widget_ai_turns;
BEGIN
  IF p_key IS NULL OR p_key !~ '^cw_[0-9a-f]{32}$' THEN RETURN NULL; END IF;
  IF p_session IS NULL OR p_session !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN NULL; END IF;
  SELECT * INTO s FROM chat_widget_settings WHERE public_key = p_key AND enabled;
  IF NOT FOUND OR NOT public.chat_widget_host_allowed(s.allowed_domains, left(lower(coalesce(p_host, '')), 253)) THEN RETURN NULL; END IF;

  SELECT * INTO t FROM chat_widget_ai_turns
   WHERE id = p_turn_id AND account_owner_id = s.account_owner_id AND session_id = p_session;
  IF NOT FOUND THEN RETURN NULL; END IF;

  -- Never expose a draft: only approved / edited text, or the terminal states.
  IF t.status IN ('approved', 'edited') THEN
    RETURN jsonb_build_object('status', t.status, 'reply', t.answer);
  END IF;
  IF t.status = 'rejected' THEN
    RETURN jsonb_build_object('status', 'rejected');
  END IF;
  RETURN jsonb_build_object('status', 'pending_review');
END;
$$;
REVOKE ALL ON FUNCTION public.get_chat_widget_reply(text, text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_chat_widget_reply(text, text, text, uuid) TO anon, authenticated;

-- 5) Staff: approve / edit / reject a draft -------------------------------------------------
CREATE OR REPLACE FUNCTION public.review_chat_widget_turn(p_turn_id uuid, p_action text, p_text text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_text text := nullif(btrim(coalesce(p_text, '')), '');
  n integer;
BEGIN
  IF v_owner IS NULL OR NOT public.chat_widget_can_manage() THEN RAISE EXCEPTION 'CHAT_WIDGET_FORBIDDEN'; END IF;
  IF p_action NOT IN ('approve', 'edit', 'reject') THEN RAISE EXCEPTION 'CHAT_WIDGET_BAD_ACTION'; END IF;
  IF p_action = 'edit' AND (v_text IS NULL OR char_length(v_text) > 1200) THEN RAISE EXCEPTION 'CHAT_WIDGET_BAD_TEXT'; END IF;

  UPDATE chat_widget_ai_turns SET
    status = CASE p_action WHEN 'approve' THEN 'approved' WHEN 'edit' THEN 'edited' ELSE 'rejected' END,
    answer = CASE p_action WHEN 'edit' THEN v_text ELSE answer END,
    reviewed_by = auth.uid(),
    reviewed_at = now()
  WHERE id = p_turn_id
    AND account_owner_id = v_owner
    AND status = 'pending_review'; -- a decision is final: the visitor may already have seen it
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RAISE EXCEPTION 'CHAT_WIDGET_TURN_NOT_PENDING'; END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.review_chat_widget_turn(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_chat_widget_turn(uuid, text, text) TO authenticated;
