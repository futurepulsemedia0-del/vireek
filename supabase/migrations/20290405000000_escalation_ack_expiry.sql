/*
# Escalation acknowledge links expire

The link /ack/<token> is public (anon can execute acknowledge_escalation) and the token never expired.
This adds escalation_events.ack_expires_at (default: 24 hours after the event is created; rows that already
exist get 24 hours from the moment this migration runs) and makes acknowledge_escalation refuse expired tokens.

Safety: the function is only replaced when its current body is exactly the version shipped in
20270402000000_notification_routing.sql (compared by md5 after removing carriage returns). If your database has a
different body, nothing is replaced, a NOTICE explains why, and the column stays in place: merge the one extra
condition by hand:  AND ack_expires_at > now()  in the WHERE clause that looks up the token.
Running it twice is a no-op.

Rollback:
  -- restore the previous function body from 20270402000000_notification_routing.sql, then
  ALTER TABLE public.escalation_events DROP COLUMN IF EXISTS ack_expires_at;
*/

ALTER TABLE public.escalation_events
  ADD COLUMN IF NOT EXISTS ack_expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours');

DO $mig$
DECLARE
  v_oid oid;
  v_src text;
BEGIN
  SELECT p.oid, p.prosrc INTO v_oid, v_src
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'acknowledge_escalation'
    AND pg_get_function_identity_arguments(p.oid) = 'p_token text';

  IF v_oid IS NULL THEN
    RAISE NOTICE 'acknowledge_escalation(text) not found: function left untouched';
    RETURN;
  END IF;

  IF position('ack_expires_at' IN v_src) > 0 THEN
    RAISE NOTICE 'acknowledge_escalation already checks ack_expires_at: nothing to do';
    RETURN;
  END IF;

  IF md5(replace(v_src, E'\r', '')) <> '9912e072f49a19aa7f38e0a994a969bf' THEN
    RAISE NOTICE 'acknowledge_escalation differs from the expected version: NOT replaced; add "AND ack_expires_at > now()" by hand';
    RETURN;
  END IF;

  EXECUTE $fn$
    CREATE OR REPLACE FUNCTION public.acknowledge_escalation(p_token text)
    RETURNS boolean
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $body$
    DECLARE
      v_id uuid;
      v_tier int;
      v_schedule uuid;
      v_notification uuid;
      v_member uuid;
    BEGIN
      SELECT id, current_tier, schedule_id, notification_id
      INTO v_id, v_tier, v_schedule, v_notification
      FROM escalation_events
      WHERE ack_token = p_token AND status = 'active' AND ack_expires_at > now();

      IF NOT FOUND THEN RETURN false; END IF;

      SELECT COALESCE(team_member_id, public.get_current_on_call(v_schedule)) INTO v_member
      FROM escalation_tiers WHERE schedule_id = v_schedule AND tier_order = v_tier;

      UPDATE escalation_events
      SET status = 'acknowledged', acknowledged_at = now(), acknowledged_by = v_member
      WHERE id = v_id;

      IF v_notification IS NOT NULL THEN
        UPDATE notifications
        SET acknowledged_at = COALESCE(acknowledged_at, now()), is_read = true
        WHERE id = v_notification;
      END IF;

      RETURN true;
    END;
    $body$
  $fn$;

  EXECUTE 'GRANT EXECUTE ON FUNCTION public.acknowledge_escalation(text) TO anon, authenticated';
END
$mig$;
