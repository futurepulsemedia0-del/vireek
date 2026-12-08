/*
  # Chat widget AI: atomic cost caps, retention purge, owner statistics

  Builds on 20261206000000_chat_widget_answer_modes.sql (run that first).

  ## Objects
  - chat_widget_ai_usage                 : daily model-call counters (per account + one 'global' row). No client access.
  - chat_widget_ai_reserve(owner, cap, global_cap) : ATOMIC reservation of one model call. 'ok' | 'owner_cap' | 'global_cap'.
                                           (INSERT .. ON CONFLICT DO UPDATE .. WHERE calls < cap is a single row-locked statement,
                                            so concurrent requests cannot overshoot a cap, unlike count-then-act.)
  - chat_widget_ai_refund(owner)         : returns a reserved slot when the provider call failed.
  - purge_chat_widget_ai_turns(days)     : deletes stored turns older than N days (default 90, clamped 7..3650) + old counters.
                                           Scheduled daily via pg_cron when the extension exists; otherwise run it from your own cron.
  - get_chat_widget_ai_stats(days)       : owner-scoped counters for the dashboard.

  Retention default (90 days) is an engineering default: confirm it against your privacy policy and change the cron call if needed.

  ## Rollback
    SELECT cron.unschedule('vireek-chat-widget-ai-purge');   -- only if pg_cron was used
    DROP FUNCTION IF EXISTS public.get_chat_widget_ai_stats(integer);
    DROP FUNCTION IF EXISTS public.purge_chat_widget_ai_turns(integer);
    DROP FUNCTION IF EXISTS public.chat_widget_ai_refund(uuid);
    DROP FUNCTION IF EXISTS public.chat_widget_ai_reserve(uuid, integer, integer);
    DROP TABLE IF EXISTS chat_widget_ai_usage;
*/

CREATE TABLE IF NOT EXISTS chat_widget_ai_usage (
  scope text NOT NULL,
  day date NOT NULL,
  calls integer NOT NULL DEFAULT 0,
  PRIMARY KEY (scope, day),
  CONSTRAINT cwau_calls_check CHECK (calls >= 0)
);
ALTER TABLE chat_widget_ai_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON chat_widget_ai_usage FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.chat_widget_ai_reserve(p_owner uuid, p_owner_cap integer, p_global_cap integer DEFAULT 0)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_day date := (now() AT TIME ZONE 'utc')::date;
  v_scope text := 'owner:' || p_owner::text;
  v_calls integer;
BEGIN
  IF p_owner IS NULL OR p_owner_cap IS NULL OR p_owner_cap <= 0 THEN RETURN 'owner_cap'; END IF;

  INSERT INTO chat_widget_ai_usage AS u (scope, day, calls) VALUES (v_scope, v_day, 1)
  ON CONFLICT (scope, day) DO UPDATE SET calls = u.calls + 1 WHERE u.calls < p_owner_cap
  RETURNING u.calls INTO v_calls;
  IF v_calls IS NULL THEN RETURN 'owner_cap'; END IF;

  IF COALESCE(p_global_cap, 0) > 0 THEN
    v_calls := NULL;
    INSERT INTO chat_widget_ai_usage AS u (scope, day, calls) VALUES ('global', v_day, 1)
    ON CONFLICT (scope, day) DO UPDATE SET calls = u.calls + 1 WHERE u.calls < p_global_cap
    RETURNING u.calls INTO v_calls;
    IF v_calls IS NULL THEN
      UPDATE chat_widget_ai_usage SET calls = GREATEST(calls - 1, 0) WHERE scope = v_scope AND day = v_day;
      RETURN 'global_cap';
    END IF;
  END IF;
  RETURN 'ok';
END;
$$;
REVOKE ALL ON FUNCTION public.chat_widget_ai_reserve(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.chat_widget_ai_reserve(uuid, integer, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.chat_widget_ai_refund(p_owner uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  -- Near UTC midnight a refund may hit the new day's row instead of the reserving day's: bounded at 0, negligible.
  UPDATE chat_widget_ai_usage
     SET calls = GREATEST(calls - 1, 0)
   WHERE day = (now() AT TIME ZONE 'utc')::date
     AND scope IN ('owner:' || p_owner::text, 'global');
$$;
REVOKE ALL ON FUNCTION public.chat_widget_ai_refund(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.chat_widget_ai_refund(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.purge_chat_widget_ai_turns(p_days integer DEFAULT 90)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days integer := LEAST(GREATEST(COALESCE(p_days, 90), 7), 3650);
  n integer;
BEGIN
  DELETE FROM chat_widget_ai_turns WHERE created_at < now() - make_interval(days => v_days);
  GET DIAGNOSTICS n = ROW_COUNT;
  DELETE FROM chat_widget_ai_usage WHERE day < (now() AT TIME ZONE 'utc')::date - 35;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.purge_chat_widget_ai_turns(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_chat_widget_ai_turns(integer) TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('vireek-chat-widget-ai-purge', '40 3 * * *', $c$select public.purge_chat_widget_ai_turns(90)$c$);
  ELSE
    RAISE NOTICE 'pg_cron not installed: call public.purge_chat_widget_ai_turns(90) daily from your external cron.';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.get_chat_widget_ai_stats(p_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_days integer := LEAST(GREATEST(COALESCE(p_days, 30), 1), 90);
  r jsonb;
BEGIN
  IF v_owner IS NULL THEN RAISE EXCEPTION 'CHAT_WIDGET_FORBIDDEN'; END IF;
  SELECT jsonb_build_object(
    'days', v_days,
    'total', count(*),
    'rule', count(*) FILTER (WHERE source = 'rule'),
    'kb', count(*) FILTER (WHERE source = 'kb'),
    'llm', count(*) FILTER (WHERE source = 'llm'),
    'emergency', count(*) FILTER (WHERE source = 'emergency'),
    'handoff', count(*) FILTER (WHERE source = 'handoff' OR status = 'handoff'),
    'pending', count(*) FILTER (WHERE status = 'pending_review'),
    'approved', count(*) FILTER (WHERE status = 'approved'),
    'edited', count(*) FILTER (WHERE status = 'edited'),
    'rejected', count(*) FILTER (WHERE status = 'rejected'),
    'ungrounded_model', count(*) FILTER (WHERE source IN ('kb', 'llm') AND NOT grounded)
  ) INTO r
  FROM chat_widget_ai_turns
  WHERE account_owner_id = v_owner AND created_at >= now() - make_interval(days => v_days);
  RETURN r;
END;
$$;
REVOKE ALL ON FUNCTION public.get_chat_widget_ai_stats(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_chat_widget_ai_stats(integer) TO authenticated;
