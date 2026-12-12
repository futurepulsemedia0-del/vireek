-- Voicemail AI triage + audited voicemail detail read.
--
-- 1. voicemail_insights: one row per voicemail transcript (queue + result in one table). Written only by the
--    service role (cron worker voicemail-triage-run). Coarse classification (urgency / intent / callback) is
--    readable through list_voicemails; the free-text summary is derived from the transcript, so it is NOT
--    column-granted to authenticated and is returned only by read_voicemail_detail (audited, same gate as transcripts).
-- 2. read_voicemail_detail: the audited reader for voicemail audio/transcript/summary. Same checks, rate limit and
--    sensitive-read log as read_call_sensitive, plus mailbox access for PBX voicemails (a mailbox-only user previously
--    got "not permitted" because read_call_sensitive needs can_view_billing / can_view_all_jobs).
-- 3. list_voicemails v2: adds urgency / intent / callback / insight status. calls.is_emergency is a FLOOR: AI can never
--    lower an urgency the existing emergency pipeline already set.
-- Idempotent and additive (list_voicemails is dropped and recreated because its row type changes).

-- ---- 0. Flag (dark launch: OFF, 0 %, per-tenant override to enable) ---------------------------------------------------
INSERT INTO feature_flags (key, name, description, enabled, rollout_pct)
VALUES ('voicemail_ai_triage', 'Voicemail AI triage',
        'Summarises and classifies voicemail transcripts (urgency, intent, callback requested) through the AI Router. Never sends anything to the caller. Owner: voice. Permanent ops kill-switch.',
        false, 0)
ON CONFLICT (key) DO NOTHING;

-- ---- 1. Table ---------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.voicemail_insights (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  calls_id           uuid NOT NULL UNIQUE REFERENCES public.calls(id) ON DELETE CASCADE,
  user_id            uuid NOT NULL,                       -- tenant owner (same meaning as calls.user_id; erase_user_rows covers it)
  status             text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'failed', 'skipped')),
  attempts           integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 10),
  next_attempt_at    timestamptz NOT NULL DEFAULT now(),
  skip_reason        text CHECK (skip_reason IS NULL OR skip_reason IN ('flag_off', 'too_short', 'sealed', 'budget_paused')),
  last_error         text CHECK (last_error IS NULL OR char_length(last_error) <= 120),   -- error CLASS only, never content
  summary            text CHECK (summary IS NULL OR char_length(summary) <= 400),
  urgency            text CHECK (urgency IS NULL OR urgency IN ('emergency', 'urgent', 'normal', 'low')),
  intent             text CHECK (intent IS NULL OR intent IN ('service_request', 'quote_request', 'scheduling', 'billing', 'complaint', 'follow_up', 'spam_sales', 'other')),
  callback_requested boolean,
  language           text CHECK (language IS NULL OR language ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$'),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT voicemail_insights_done_complete CHECK (
    status <> 'done' OR (summary IS NOT NULL AND urgency IS NOT NULL AND intent IS NOT NULL AND callback_requested IS NOT NULL)
  ),
  CONSTRAINT voicemail_insights_skipped_reason CHECK (status <> 'skipped' OR skip_reason IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_voicemail_insights_due ON public.voicemail_insights (next_attempt_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_voicemail_insights_user ON public.voicemail_insights (user_id);

ALTER TABLE public.voicemail_insights ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS voicemail_insights_select ON public.voicemail_insights;
CREATE POLICY voicemail_insights_select ON public.voicemail_insights FOR SELECT TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()));
REVOKE ALL ON public.voicemail_insights FROM PUBLIC, anon, authenticated;
-- Column grant on purpose: `summary` (derived from the transcript) is excluded.
GRANT SELECT (calls_id, user_id, status, urgency, intent, callback_requested, language, updated_at)
  ON public.voicemail_insights TO authenticated;

-- ---- 2. Enqueue trigger (decoupled from both voicemail paths; never blocks the call write) ------------------------------
CREATE OR REPLACE FUNCTION public.voicemail_insight_enqueue_trg() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Sealed transcripts ('sealed://…') are never enqueued: plaintext must not reach a model provider for those tenants.
  IF NEW.is_voicemail AND NEW.transcript IS NOT NULL AND NEW.transcript NOT LIKE 'sealed://%' THEN
    INSERT INTO voicemail_insights (calls_id, user_id) VALUES (NEW.id, NEW.user_id) ON CONFLICT (calls_id) DO NOTHING;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'voicemail_insight_enqueue failed: %', SQLSTATE;   -- enrichment must never block the underlying write
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.voicemail_insight_enqueue_trg() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_voicemail_insight_enqueue ON public.calls;
CREATE TRIGGER trg_voicemail_insight_enqueue
  AFTER INSERT OR UPDATE OF transcript, is_voicemail ON public.calls
  FOR EACH ROW WHEN (NEW.is_voicemail AND NEW.transcript IS NOT NULL)
  EXECUTE FUNCTION public.voicemail_insight_enqueue_trg();

-- ---- 3. Worker API (service role only) --------------------------------------------------------------------------------
-- Claim a bounded batch under a lease: concurrent workers (cron overlap) never get the same row (SKIP LOCKED), and a
-- crashed worker's rows become claimable again when the lease expires. After 5 attempts a row becomes 'failed'.
CREATE OR REPLACE FUNCTION public.voicemail_insight_claim(p_limit integer DEFAULT 10, p_lease_seconds integer DEFAULT 300)
RETURNS TABLE (calls_id uuid, user_id uuid, attempts integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE voicemail_insights x
     SET status = 'failed', last_error = 'max_attempts', updated_at = now()
   WHERE x.status = 'pending' AND x.attempts >= 5 AND x.next_attempt_at <= now();

  RETURN QUERY
  WITH due AS (
    SELECT i.id FROM voicemail_insights i
     WHERE i.status = 'pending' AND i.attempts < 5 AND i.next_attempt_at <= now()
     ORDER BY i.next_attempt_at
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 10), 1), 50)
     FOR UPDATE SKIP LOCKED
  )
  UPDATE voicemail_insights v
     SET attempts = v.attempts + 1,
         next_attempt_at = now() + make_interval(secs => GREATEST(COALESCE(p_lease_seconds, 300), 30)),
         updated_at = now()
    FROM due
   WHERE v.id = due.id
  RETURNING v.calls_id, v.user_id, v.attempts;
END $$;

CREATE OR REPLACE FUNCTION public.voicemail_insight_complete(
  p_calls_id uuid, p_summary text, p_urgency text, p_intent text, p_callback boolean, p_language text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  UPDATE voicemail_insights
     SET status = 'done', summary = p_summary, urgency = p_urgency, intent = p_intent,
         callback_requested = p_callback, language = p_language,
         last_error = NULL, skip_reason = NULL, updated_at = now()
   WHERE calls_id = p_calls_id AND status = 'pending';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n = 1;
END $$;

CREATE OR REPLACE FUNCTION public.voicemail_insight_fail(p_calls_id uuid, p_error text, p_retry_after_seconds integer DEFAULT 120)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  UPDATE voicemail_insights
     SET last_error = left(COALESCE(p_error, 'error'), 120),
         next_attempt_at = now() + make_interval(secs => LEAST(GREATEST(COALESCE(p_retry_after_seconds, 120), 30), 21600)),
         status = CASE WHEN attempts >= 5 THEN 'failed' ELSE 'pending' END,
         updated_at = now()
   WHERE calls_id = p_calls_id AND status = 'pending';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n = 1;
END $$;

CREATE OR REPLACE FUNCTION public.voicemail_insight_skip(p_calls_id uuid, p_reason text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  UPDATE voicemail_insights SET status = 'skipped', skip_reason = p_reason, updated_at = now()
   WHERE calls_id = p_calls_id AND status = 'pending';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n = 1;
END $$;

REVOKE ALL ON FUNCTION public.voicemail_insight_claim(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.voicemail_insight_complete(uuid, text, text, text, boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.voicemail_insight_fail(uuid, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.voicemail_insight_skip(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.voicemail_insight_claim(integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.voicemail_insight_complete(uuid, text, text, text, boolean, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.voicemail_insight_fail(uuid, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.voicemail_insight_skip(uuid, text) TO service_role;

-- ---- 4. Feed v2 (SECURITY INVOKER: the caller's RLS applies) ----------------------------------------------------------
DROP FUNCTION IF EXISTS public.list_voicemails(boolean, integer, timestamptz, uuid);
CREATE FUNCTION public.list_voicemails(
  p_unheard_only boolean DEFAULT false,
  p_limit integer DEFAULT 25,
  p_before timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL
) RETURNS TABLE (
  id uuid, caller_name text, caller_phone text, call_datetime timestamptz, duration_seconds integer,
  listened_at timestamptz, is_emergency boolean, pbx_voicemail_id uuid,
  urgency text, intent text, callback_requested boolean, insight_status text
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT c.id, c.caller_name, c.caller_phone, c.call_datetime, c.duration_seconds,
         COALESCE(c.voicemail_listened_at, v.listened_at), c.is_emergency, v.id,
         CASE WHEN c.is_emergency THEN 'emergency' ELSE vi.urgency END,   -- existing emergency flag is a floor
         vi.intent, vi.callback_requested, vi.status
  FROM calls c
  LEFT JOIN LATERAL (
    SELECT pv.id, pv.listened_at
    FROM pbx_calls pc
    JOIN pbx_voicemails pv ON pv.call_id = pc.id AND pv.deleted_at IS NULL
    WHERE pc.calls_id = c.id
    ORDER BY pv.created_at DESC
    LIMIT 1
  ) v ON true
  LEFT JOIN voicemail_insights vi ON vi.calls_id = c.id
  WHERE c.is_voicemail
    AND (NOT COALESCE(p_unheard_only, false) OR COALESCE(c.voicemail_listened_at, v.listened_at) IS NULL)
    AND (p_before IS NULL
         OR (c.call_datetime, c.id) < (p_before, COALESCE(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
  ORDER BY c.call_datetime DESC, c.id DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 25), 1), 100);
$$;
REVOKE ALL ON FUNCTION public.list_voicemails(boolean, integer, timestamptz, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_voicemails(boolean, integer, timestamptz, uuid) TO authenticated;

-- ---- 5. Audited detail reader ------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.read_voicemail_detail(p_calls_id uuid)
RETURNS TABLE (recording_url text, transcript text, summary text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_acc uuid;
  v_ok boolean;
  v_found boolean;
  v_rec text;
  v_tr text;
  v_sum text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '28000'; END IF;
  v_acc := public.get_account_owner_id();
  IF v_acc IS NULL THEN RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501'; END IF;

  v_ok := public.sr_caller_can(ARRAY['can_view_billing', 'can_view_all_jobs'])
       OR EXISTS (
            SELECT 1 FROM pbx_calls pc
              JOIN pbx_voicemails pv ON pv.call_id = pc.id
             WHERE pc.calls_id = p_calls_id AND pc.account_owner_id = v_acc AND pv.account_owner_id = v_acc
               AND pv.deleted_at IS NULL AND public.pbx_can_access_voicemail(pv.id));
  IF NOT v_ok THEN RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501'; END IF;

  PERFORM public.sr_enforce_bulk_limit(v_acc, v_uid, 1);

  SELECT true, c.recording_url, c.transcript INTO v_found, v_rec, v_tr
    FROM calls c WHERE c.id = p_calls_id AND c.user_id = v_acc AND c.is_voicemail;
  IF NOT COALESCE(v_found, false) THEN RETURN; END IF;

  SELECT i.summary INTO v_sum
    FROM voicemail_insights i WHERE i.calls_id = p_calls_id AND i.user_id = v_acc AND i.status = 'done';

  IF v_rec IS NOT NULL THEN
    PERFORM public.log_sensitive_read(v_acc, 'user', v_uid, NULL, 'call_recording', 'view', 'rpc', 'calls', p_calls_id::text);
  END IF;
  IF v_tr IS NOT NULL OR v_sum IS NOT NULL THEN   -- the summary is derived from the transcript: same asset class
    PERFORM public.log_sensitive_read(v_acc, 'user', v_uid, NULL, 'transcript', 'view', 'rpc', 'calls', p_calls_id::text);
  END IF;

  recording_url := v_rec; transcript := v_tr; summary := v_sum;
  RETURN NEXT;
END $$;
REVOKE ALL ON FUNCTION public.read_voicemail_detail(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_voicemail_detail(uuid) TO authenticated;

-- Scheduler (external cron, like callback-promise-sweep): POST voicemail-triage-run every minute with  X-Cron-Secret: <CRON_SECRET>
-- Rollback: DROP TRIGGER IF EXISTS trg_voicemail_insight_enqueue ON public.calls;
--           DROP FUNCTION IF EXISTS public.read_voicemail_detail(uuid), public.voicemail_insight_skip(uuid, text),
--             public.voicemail_insight_fail(uuid, text, integer), public.voicemail_insight_complete(uuid, text, text, text, boolean, text),
--             public.voicemail_insight_claim(integer, integer), public.voicemail_insight_enqueue_trg();
--           DROP TABLE IF EXISTS public.voicemail_insights;
--           then restore the v1 feed:  DROP FUNCTION IF EXISTS public.list_voicemails(boolean, integer, timestamptz, uuid);  and re-run 20290404000100
