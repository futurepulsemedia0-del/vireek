-- calls.is_emergency false -> true on an EXISTING row now raises the same dashboard notification as an INSERT.
--
-- Why: trigger_notify_emergency_call (20260831090000_notifications_and_audit_log.sql) is AFTER INSERT only. The voice
-- webhook writes calls with INSERT ... ON CONFLICT (vapi_call_id) DO UPDATE, so when the row already exists (an earlier
-- tool call, the Twilio fallback path) flagging an emergency is an UPDATE and no notification was created.
--
-- Reuses public.notify_on_emergency_call() unchanged. Fires only on the false/NULL -> true transition, so repeated
-- flag_emergency_call upserts and the end-of-call patch cannot create duplicates. Idempotent and reversible
-- (DROP TRIGGER trigger_notify_emergency_call_on_update ON public.calls;).

DROP TRIGGER IF EXISTS trigger_notify_emergency_call_on_update ON public.calls;
CREATE TRIGGER trigger_notify_emergency_call_on_update
  AFTER UPDATE OF is_emergency ON public.calls
  FOR EACH ROW
  WHEN (NEW.is_emergency IS TRUE AND OLD.is_emergency IS DISTINCT FROM TRUE)
  EXECUTE FUNCTION public.notify_on_emergency_call();
