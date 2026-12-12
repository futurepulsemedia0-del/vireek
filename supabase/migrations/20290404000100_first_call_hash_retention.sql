-- The destination hash only serves the 24 h per-number limit: erase it after 2 days.
-- Rollback: re-run the fcs_expire_stale definition from 20290404000000.
CREATE OR REPLACE FUNCTION public.fcs_expire_stale(p_owner uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Ring never reported back.
  UPDATE first_call_sessions SET status = 'failed', failure_code = 'provider_error', completed_at = now(), updated_at = now()
   WHERE (p_owner IS NULL OR user_id = p_owner) AND channel = 'phone' AND status IN ('created', 'ringing')
     AND requested_at < now() - interval '5 minutes';
  -- Answered, but the end-of-call event was lost (demo calls are capped at 5 minutes).
  UPDATE first_call_sessions SET status = 'completed', completed_at = now(), updated_at = now()
   WHERE (p_owner IS NULL OR user_id = p_owner) AND status = 'in_call'
     AND coalesce(answered_at, requested_at) < now() - interval '15 minutes';
  -- Browser tab closed before connecting.
  UPDATE first_call_sessions SET status = 'canceled', failure_code = 'canceled', completed_at = now(), updated_at = now()
   WHERE (p_owner IS NULL OR user_id = p_owner) AND channel = 'browser' AND status = 'created'
     AND requested_at < now() - interval '10 minutes';
  -- Data minimisation: a parked number is not kept indefinitely.
  UPDATE first_call_sessions SET status = 'canceled', completed_at = now(), updated_at = now(),
         notify_when_ready = false, notify_phone_e164 = NULL
   WHERE (p_owner IS NULL OR user_id = p_owner) AND status = 'waiting_for_number'
     AND requested_at < now() - interval '30 days';
  UPDATE first_call_sessions SET dest_hash = NULL
   WHERE (p_owner IS NULL OR user_id = p_owner) AND dest_hash IS NOT NULL
     AND dialed_at < now() - interval '2 days';
END $$;
