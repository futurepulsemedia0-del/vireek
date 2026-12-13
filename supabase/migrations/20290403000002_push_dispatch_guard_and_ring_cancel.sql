/*
# Push dispatch guard + emergency ring cancel

1. dispatch_push_notification() (20260912000000_push_notifications.sql) had no error handling: if pg_net raised, the INSERT of the
   notification failed, and because notify_on_emergency_call / notify_on_missed_call / notify_on_new_lead insert from inside
   the INSERT on calls/leads, the failure could roll back the call or lead itself. Same body now, wrapped so a dispatch
   failure only raises a WARNING (no PII). The row stays with push_dispatched_at NULL and push-retry-sweep sends it later.
2. Emergency ring cancel: stop the phone when the alert is acknowledged.

Pairs with the Android insistent ring (send-push-notification, env ANDROID_INSISTENT_EMERGENCY=true).
When an emergency_call notification is acknowledged (acknowledge_notification() in the app, or the tap-to-ack link via
acknowledge_escalation()), tell send-push-notification to send a data message `emergency_ring_cancel` to the account's
Android devices so a ringing phone goes quiet.

Safe by construction: the function never raises (an acknowledge must not fail because pg_net or settings are missing),
does nothing unless the same two settings dispatch_push_notification() uses are present, and the edge function ignores
the request entirely while ANDROID_INSISTENT_EMERGENCY is not "true".

Rollback:
  DROP TRIGGER IF EXISTS trigger_emergency_ring_cancel ON public.notifications;
  DROP FUNCTION IF EXISTS public.dispatch_emergency_ring_cancel();
  -- and re-apply dispatch_push_notification() from 20260912000000_push_notifications.sql to restore the unguarded version.
*/

CREATE OR REPLACE FUNCTION public.dispatch_push_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_base_url text;
  v_secret text;
BEGIN
  BEGIN
    v_base_url := current_setting('app.settings.edge_function_base_url', true);
    v_secret := current_setting('app.settings.push_dispatch_secret', true);

    IF v_base_url IS NULL OR v_base_url = '' OR v_secret IS NULL OR v_secret = '' THEN
      RETURN NEW;
    END IF;

    PERFORM net.http_post(
      url := v_base_url || '/send-push-notification',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-push-dispatch-secret', v_secret
      ),
      body := jsonb_build_object('notification_id', NEW.id)
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'push dispatch failed (notification %): %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.dispatch_emergency_ring_cancel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_base_url text;
  v_secret text;
BEGIN
  BEGIN
    v_base_url := current_setting('app.settings.edge_function_base_url', true);
    v_secret := current_setting('app.settings.push_dispatch_secret', true);

    IF v_base_url IS NULL OR v_base_url = '' OR v_secret IS NULL OR v_secret = '' THEN
      RETURN NEW;
    END IF;

    PERFORM net.http_post(
      url := v_base_url || '/send-push-notification',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-push-dispatch-secret', v_secret
      ),
      body := jsonb_build_object('notification_id', NEW.id, 'cancel', true)
    );
  EXCEPTION WHEN OTHERS THEN
    NULL; -- never block an acknowledgement
  END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_emergency_ring_cancel ON public.notifications;
CREATE TRIGGER trigger_emergency_ring_cancel
  AFTER UPDATE OF acknowledged_at ON public.notifications
  FOR EACH ROW
  WHEN (NEW.type = 'emergency_call' AND OLD.acknowledged_at IS NULL AND NEW.acknowledged_at IS NOT NULL)
  EXECUTE FUNCTION public.dispatch_emergency_ring_cancel();
