-- Human transfer hardening (request_human_transfer / transfer-destination-request).
--
-- Adds, on public.calls:
--   human_transfer_requested_at       first time the caller asked for a person (stamped by trigger, not client-forgeable)
--   human_transfer_reason             model-supplied reason, <= 300 chars (previously written over calls.summary)
--   transfer_destination_kind         which target the transfer webhook resolved: emergency | human_rule | forwarding_number | unavailable
--   transfer_destination_resolved_at  when it was resolved
-- Adds a one-shot owner notification when human_transfer_requested flips to true (the 20260911120000 migration
-- described mirroring the emergency pattern but never created a notification trigger).
-- Idempotent; existing columns, policies and triggers are untouched.

ALTER TABLE public.calls
  ADD COLUMN IF NOT EXISTS human_transfer_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS human_transfer_reason text,
  ADD COLUMN IF NOT EXISTS transfer_destination_kind text,
  ADD COLUMN IF NOT EXISTS transfer_destination_resolved_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'calls_human_transfer_reason_len' AND conrelid = 'public.calls'::regclass
  ) THEN
    ALTER TABLE public.calls
      ADD CONSTRAINT calls_human_transfer_reason_len
      CHECK (human_transfer_reason IS NULL OR char_length(human_transfer_reason) <= 300) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'calls_transfer_destination_kind_chk' AND conrelid = 'public.calls'::regclass
  ) THEN
    ALTER TABLE public.calls
      ADD CONSTRAINT calls_transfer_destination_kind_chk
      CHECK (transfer_destination_kind IS NULL
             OR transfer_destination_kind IN ('emergency', 'human_rule', 'forwarding_number', 'unavailable')) NOT VALID;
  END IF;
END
$$;

ALTER TABLE public.calls VALIDATE CONSTRAINT calls_human_transfer_reason_len;
ALTER TABLE public.calls VALIDATE CONSTRAINT calls_transfer_destination_kind_chk;

-- BEFORE trigger: the request time is always server time and the first one wins; a later write cannot reset it.
CREATE OR REPLACE FUNCTION public.calls_stamp_human_transfer()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.human_transfer_requested_at := COALESCE(OLD.human_transfer_requested_at, now());
    NEW.human_transfer_reason := COALESCE(NEW.human_transfer_reason, OLD.human_transfer_reason);
  ELSE
    NEW.human_transfer_requested_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_calls_stamp_human_transfer ON public.calls;
CREATE TRIGGER trg_calls_stamp_human_transfer
  BEFORE INSERT OR UPDATE ON public.calls
  FOR EACH ROW
  WHEN (NEW.human_transfer_requested)
  EXECUTE FUNCTION public.calls_stamp_human_transfer();

-- AFTER trigger: one notification per call, on the false -> true flip (and on insert with the flag set).
-- Retried tool calls re-send true -> true and do not notify again.
CREATE OR REPLACE FUNCTION public.notify_on_human_transfer_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.human_transfer_requested IS NOT TRUE THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.human_transfer_requested IS TRUE THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.notifications (user_id, type, title, message, action_url)
  VALUES (
    NEW.user_id,
    'human_transfer_request',
    'Caller asked for a person',
    COALESCE(NULLIF(btrim(NEW.caller_name), ''), 'A caller') || ' asked to speak to a team member' ||
      CASE WHEN NEW.caller_phone IS NOT NULL THEN ' (' || NEW.caller_phone || ')' ELSE '' END || '.',
    '/dashboard/calls'
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_on_human_transfer_request() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notify_human_transfer_request ON public.calls;
CREATE TRIGGER trg_notify_human_transfer_request
  AFTER INSERT OR UPDATE ON public.calls
  FOR EACH ROW
  WHEN (NEW.human_transfer_requested)
  EXECUTE FUNCTION public.notify_on_human_transfer_request();

COMMENT ON COLUMN public.calls.human_transfer_requested_at IS 'Server time of the first request_human_transfer on this call.';
COMMENT ON COLUMN public.calls.human_transfer_reason IS 'Sanitized reason supplied by the voice agent (<= 300 chars).';
COMMENT ON COLUMN public.calls.transfer_destination_kind IS 'Target kind chosen by the transfer-destination-request webhook; unavailable = no valid number was found.';
