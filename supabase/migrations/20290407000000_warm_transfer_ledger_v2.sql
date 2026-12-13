/*
# Warm transfer ledger v2

1. source accepts 'profile_escalation' (Settings > Escalation number, profiles.escalation_*).
2. initiated_by: 'ai' (voice webhook) or 'operator' (dashboard live-call control). Existing rows become 'ai'.
3. The guard trigger also freezes initiated_by.

Safe to run twice. Rollback: restore the previous source constraint, drop initiated_by, and re-create the guard
function from 20290404000000_warm_transfer_on_call.sql.
*/

ALTER TABLE public.warm_transfer_attempts
  DROP CONSTRAINT IF EXISTS warm_transfer_attempts_source_check;
ALTER TABLE public.warm_transfer_attempts
  DROP CONSTRAINT IF EXISTS warm_transfer_attempts_source_chk;
ALTER TABLE public.warm_transfer_attempts
  ADD CONSTRAINT warm_transfer_attempts_source_chk CHECK (source IN
    ('on_call_rotation','legacy_schedule','emergency_rule','human_request_rule','profile_escalation','forwarding_number'));

ALTER TABLE public.warm_transfer_attempts
  ADD COLUMN IF NOT EXISTS initiated_by text NOT NULL DEFAULT 'ai';
ALTER TABLE public.warm_transfer_attempts
  DROP CONSTRAINT IF EXISTS warm_transfer_attempts_initiated_by_chk;
ALTER TABLE public.warm_transfer_attempts
  ADD CONSTRAINT warm_transfer_attempts_initiated_by_chk CHECK (initiated_by IN ('ai','operator'));

CREATE OR REPLACE FUNCTION public.warm_transfer_attempts_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_only_member_nulled boolean;
BEGIN
  -- team_member_id may change only through the FK's ON DELETE SET NULL (value -> NULL, nothing else moves)
  v_only_member_nulled := OLD.team_member_id IS NOT NULL AND NEW.team_member_id IS NULL;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.vapi_call_id IS DISTINCT FROM OLD.vapi_call_id
     OR NEW.attempt_no IS DISTINCT FROM OLD.attempt_no
     OR NEW.source IS DISTINCT FROM OLD.source
     OR NEW.destination_last4 IS DISTINCT FROM OLD.destination_last4
     OR NEW.transfer_mode IS DISTINCT FROM OLD.transfer_mode
     OR NEW.briefing_chars IS DISTINCT FROM OLD.briefing_chars
     OR NEW.shadow IS DISTINCT FROM OLD.shadow
     OR NEW.initiated_by IS DISTINCT FROM OLD.initiated_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR (NEW.team_member_id IS DISTINCT FROM OLD.team_member_id AND NOT v_only_member_nulled) THEN
    RAISE EXCEPTION 'warm_transfer_attempts: identity columns are immutable' USING ERRCODE = 'check_violation';
  END IF;

  IF OLD.status IN ('connected','no_answer','busy','failed') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'warm_transfer_attempts: terminal status % is final', OLD.status USING ERRCODE = 'check_violation';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
