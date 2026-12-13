/*
# Instant alerts: emergency call / new lead / missed call

What this migration does (all additive, re-runnable):
1. notifications.source_key (+ partial unique index): one notification per source event, so a retried
   trigger, a missed -> x -> missed status flip or a re-run never produces a second alert for the same call/lead.
2. notifications.push_dispatched_at: set by send-push-notification when a dispatch pass finished. Lets the retry
   sweep find alerts whose pg_net call was lost (function cold-start failure, timeout) and send them again.
3. The three producer triggers keep their exact text and gating (profiles.notify_*), plus:
   - emergency: also fires when an existing call BECOMES an emergency (UPDATE OF is_emergency). Until now only a call
     inserted as an emergency notified; a call classified as an emergency later (during the call) was silent.
   - all three write source_key and use ON CONFLICT DO NOTHING.
4. push_delivery_attempts: per (notification, target) delivery ledger -> idempotent push + bounded retry with backoff.
   RLS on, owner may read its own rows, only the service role writes (edge functions).
5. claim_push_delivery() / push_delivery_due() / push_delivery_finalize_exhausted(): service-role only RPCs.
6. feature flag `instant_alert_ring` (off): gates the NEW in-app ringer/banner in the dashboard. Server-side
   improvements (dedupe, retry, TTL, tags) are not behind it.

Manual setup: none beyond what push_notifications already needs. Schedule the new edge function push-retry-sweep every
minute with X-Cron-Secret (same cron that calls callback-promise-sweep). See docs/notifications/instant-alerts.md.

Locking note: CREATE UNIQUE INDEX (non-concurrent, inside the migration transaction) holds a SHARE lock on
notifications while it builds. The index is partial and every existing row has source_key NULL, so it builds in one
sequential scan. On a very large notifications table run it in a quiet window.

Rollback (reverse order):
  DELETE FROM public.feature_flags WHERE key = 'instant_alert_ring';
  DROP TRIGGER IF EXISTS trigger_notify_emergency_call_update ON public.calls;
  DROP FUNCTION IF EXISTS public.push_delivery_purge(integer, integer);
  DROP FUNCTION IF EXISTS public.push_delivery_finalize_exhausted(integer);
  DROP FUNCTION IF EXISTS public.push_delivery_due(integer, integer, integer, integer);
  DROP FUNCTION IF EXISTS public.claim_push_delivery(uuid, uuid, text, uuid, integer, integer);
  DROP TABLE IF EXISTS public.push_delivery_attempts;
  DROP INDEX IF EXISTS public.uq_notifications_source_key;
  ALTER TABLE public.notifications DROP COLUMN IF EXISTS push_dispatched_at, DROP COLUMN IF EXISTS source_key;
  -- then re-apply notify_on_emergency_call / notify_on_new_lead / notify_on_missed_call from
  -- 20260831090000_notifications_and_audit_log.sql and 20260912000000_push_notifications.sql.
*/

-- =============================================================
-- 1 + 2. notifications columns
-- =============================================================
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS source_key text CHECK (source_key IS NULL OR char_length(source_key) BETWEEN 1 AND 200),
  ADD COLUMN IF NOT EXISTS push_dispatched_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_source_key
  ON public.notifications (user_id, source_key)
  WHERE source_key IS NOT NULL;

-- Orphan sweep reads only recent, undispatched alert rows.
CREATE INDEX IF NOT EXISTS idx_notifications_undispatched
  ON public.notifications (created_at)
  WHERE push_dispatched_at IS NULL AND type IN ('emergency_call', 'missed_call', 'new_lead');

-- =============================================================
-- 3. Producer triggers (text and profile gating unchanged)
-- =============================================================
CREATE OR REPLACE FUNCTION public.notify_on_emergency_call()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_notify boolean;
BEGIN
  IF NEW.is_emergency IS TRUE AND (TG_OP = 'INSERT' OR OLD.is_emergency IS DISTINCT FROM TRUE) THEN
    SELECT notify_emergency_call INTO v_notify FROM profiles WHERE id = NEW.user_id;
    IF COALESCE(v_notify, true) THEN
      INSERT INTO public.notifications (user_id, type, title, message, action_url, source_key)
      VALUES (
        NEW.user_id,
        'emergency_call',
        'New emergency call',
        COALESCE(NEW.caller_name, 'A caller') || ' just called in with an emergency' ||
          CASE WHEN NEW.caller_phone IS NOT NULL THEN ' (' || NEW.caller_phone || ')' ELSE '' END || '.',
        '/dashboard/calls',
        'call:' || NEW.id::text || ':emergency'
      )
      ON CONFLICT (user_id, source_key) WHERE source_key IS NOT NULL DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_notify_emergency_call ON public.calls;
CREATE TRIGGER trigger_notify_emergency_call
  AFTER INSERT ON public.calls
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_emergency_call();

DROP TRIGGER IF EXISTS trigger_notify_emergency_call_update ON public.calls;
CREATE TRIGGER trigger_notify_emergency_call_update
  AFTER UPDATE OF is_emergency ON public.calls
  FOR EACH ROW
  WHEN (NEW.is_emergency IS TRUE AND OLD.is_emergency IS DISTINCT FROM TRUE)
  EXECUTE FUNCTION public.notify_on_emergency_call();

CREATE OR REPLACE FUNCTION public.notify_on_new_lead()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_notify boolean;
BEGIN
  SELECT notify_new_lead INTO v_notify FROM profiles WHERE id = NEW.user_id;
  IF COALESCE(v_notify, true) THEN
    INSERT INTO public.notifications (user_id, type, title, message, action_url, source_key)
    VALUES (
      NEW.user_id,
      'new_lead',
      'New lead: ' || NEW.name,
      COALESCE(NEW.service_interested, 'A new lead') || ' just came in from ' || NEW.name || '.',
      '/dashboard/leads',
      'lead:' || NEW.id::text || ':new'
    )
    ON CONFLICT (user_id, source_key) WHERE source_key IS NOT NULL DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_on_missed_call()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_notify boolean;
  v_should_notify boolean := false;
BEGIN
  IF NEW.status = 'missed' THEN
    IF TG_OP = 'INSERT' THEN
      v_should_notify := true;
    ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM 'missed' THEN
      v_should_notify := true;
    END IF;
  END IF;

  IF v_should_notify THEN
    SELECT notify_missed_call INTO v_notify FROM profiles WHERE id = NEW.user_id;
    IF COALESCE(v_notify, true) THEN
      INSERT INTO public.notifications (user_id, type, title, message, action_url, source_key)
      VALUES (
        NEW.user_id,
        'missed_call',
        'Missed call',
        COALESCE(NEW.caller_name, 'A caller') ||
          CASE WHEN NEW.caller_phone IS NOT NULL THEN ' (' || NEW.caller_phone || ')' ELSE '' END ||
          ' was not answered.',
        '/dashboard/calls',
        'call:' || NEW.id::text || ':missed'
      )
      ON CONFLICT (user_id, source_key) WHERE source_key IS NOT NULL DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- =============================================================
-- 4. push_delivery_attempts: delivery ledger (no PII: ids, status, short error code)
-- =============================================================
CREATE TABLE IF NOT EXISTS public.push_delivery_attempts (
  notification_id uuid NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('web', 'native')),
  -- push_subscriptions.id (web) or device_push_tokens.id (native). No FK: a pruned target keeps its history row.
  target_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('sending', 'sent', 'retry', 'failed', 'pruned')),
  attempts integer NOT NULL DEFAULT 1 CHECK (attempts BETWEEN 1 AND 20),
  last_http_status integer,
  last_error text CHECK (last_error IS NULL OR char_length(last_error) <= 64),
  next_retry_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (notification_id, channel, target_id)
);

CREATE INDEX IF NOT EXISTS idx_push_delivery_due
  ON public.push_delivery_attempts (next_retry_at)
  WHERE status IN ('retry', 'sending');
CREATE INDEX IF NOT EXISTS idx_push_delivery_user ON public.push_delivery_attempts (user_id);

ALTER TABLE public.push_delivery_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_push_delivery_attempts" ON public.push_delivery_attempts;
CREATE POLICY "select_own_push_delivery_attempts"
  ON public.push_delivery_attempts FOR SELECT
  TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()));
-- No INSERT/UPDATE/DELETE policy on purpose: clients can never write the ledger; edge functions use the service role.

REVOKE ALL ON public.push_delivery_attempts FROM PUBLIC, anon;
GRANT SELECT ON public.push_delivery_attempts TO authenticated;

-- =============================================================
-- 5. RPCs (service role only)
-- =============================================================

-- Returns the attempt number when this caller now owns the (re)send, NULL when it must not send
-- (already sent/failed/pruned, not due yet, lease held by another run, or out of attempts).
CREATE OR REPLACE FUNCTION public.claim_push_delivery(
  p_notification_id uuid,
  p_user_id uuid,
  p_channel text,
  p_target_id uuid,
  p_max_attempts integer DEFAULT 5,
  p_lease_seconds integer DEFAULT 120
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempt integer;
BEGIN
  IF p_channel IS NULL OR p_channel NOT IN ('web', 'native') THEN
    RAISE EXCEPTION 'invalid channel' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.push_delivery_attempts AS d
    (notification_id, channel, target_id, user_id, status, attempts, next_retry_at)
  VALUES
    (p_notification_id, p_channel, p_target_id, p_user_id, 'sending', 1,
     now() + make_interval(secs => GREATEST(10, LEAST(p_lease_seconds, 900))))
  ON CONFLICT (notification_id, channel, target_id) DO UPDATE
    SET status = 'sending',
        attempts = d.attempts + 1,
        next_retry_at = now() + make_interval(secs => GREATEST(10, LEAST(p_lease_seconds, 900))),
        updated_at = now()
    WHERE d.attempts < p_max_attempts
      AND d.status IN ('retry', 'sending')
      AND d.next_retry_at IS NOT NULL
      AND d.next_retry_at <= now()
  RETURNING d.attempts INTO v_attempt;

  RETURN v_attempt;
END;
$$;

-- Notifications that still need a push pass: ledger rows due for retry, plus alert rows whose first dispatch never
-- finished (no push_dispatched_at after p_orphan_after_seconds, still inside p_window_minutes).
CREATE OR REPLACE FUNCTION public.push_delivery_due(
  p_limit integer DEFAULT 25,
  p_max_attempts integer DEFAULT 5,
  p_orphan_after_seconds integer DEFAULT 90,
  p_window_minutes integer DEFAULT 30
)
RETURNS TABLE (notification_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT x.nid
  FROM (
    SELECT d.notification_id AS nid, min(d.next_retry_at) AS due_at
    FROM public.push_delivery_attempts d
    WHERE d.status IN ('retry', 'sending')
      AND d.attempts < p_max_attempts
      AND d.next_retry_at <= now()
      AND d.created_at > now() - interval '6 hours'
    GROUP BY d.notification_id
    UNION ALL
    SELECT n.id AS nid, n.created_at AS due_at
    FROM public.notifications n
    WHERE n.push_dispatched_at IS NULL
      AND n.type IN ('emergency_call', 'missed_call', 'new_lead')
      AND n.created_at <= now() - make_interval(secs => GREATEST(p_orphan_after_seconds, 30))
      AND n.created_at > now() - make_interval(mins => LEAST(GREATEST(p_window_minutes, 1), 240))
  ) x
  GROUP BY x.nid
  ORDER BY min(x.due_at)
  LIMIT LEAST(GREATEST(p_limit, 1), 100);
$$;

-- Closes rows that ran out of attempts (e.g. the last claimed attempt crashed). Returns how many were closed.
CREATE OR REPLACE FUNCTION public.push_delivery_finalize_exhausted(p_max_attempts integer DEFAULT 5)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_n integer;
BEGIN
  UPDATE public.push_delivery_attempts
  SET status = 'failed', last_error = COALESCE(last_error, 'exhausted'), next_retry_at = NULL, updated_at = now()
  WHERE status IN ('retry', 'sending')
    AND attempts >= p_max_attempts
    AND next_retry_at IS NOT NULL
    AND next_retry_at <= now();
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

-- Retention: ledger rows are operational history, kept 30 days. Deletes at most p_limit rows per call.
CREATE OR REPLACE FUNCTION public.push_delivery_purge(p_days integer DEFAULT 30, p_limit integer DEFAULT 5000)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_n integer;
BEGIN
  WITH old AS (
    SELECT notification_id, channel, target_id
    FROM public.push_delivery_attempts
    WHERE created_at < now() - make_interval(days => GREATEST(p_days, 7))
      AND status IN ('sent', 'failed', 'pruned')
    LIMIT LEAST(GREATEST(p_limit, 1), 20000)
  )
  DELETE FROM public.push_delivery_attempts d
  USING old
  WHERE d.notification_id = old.notification_id AND d.channel = old.channel AND d.target_id = old.target_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_push_delivery(uuid, uuid, text, uuid, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.push_delivery_purge(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.push_delivery_purge(integer, integer) TO service_role;
REVOKE ALL ON FUNCTION public.push_delivery_due(integer, integer, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.push_delivery_finalize_exhausted(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_push_delivery(uuid, uuid, text, uuid, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.push_delivery_due(integer, integer, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.push_delivery_finalize_exhausted(integer) TO service_role;

-- =============================================================
-- 6. Release flag (off for everyone until staff turn it on)
-- =============================================================
INSERT INTO public.feature_flags (key, name, description, enabled, rollout_pct)
SELECT 'instant_alert_ring', 'Instant alert ringer',
       'In-app ring + acknowledge banner for emergency calls, missed calls and new leads. Off = previous chime/toast behaviour.',
       false, 0
WHERE NOT EXISTS (SELECT 1 FROM public.feature_flags WHERE key = 'instant_alert_ring');
