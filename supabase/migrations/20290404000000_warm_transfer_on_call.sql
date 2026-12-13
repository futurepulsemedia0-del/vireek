/*
# Warm transfer to the on-call person: attempt ledger

One row per transfer attempt made by the voice webhook (vapi-webhook,
transfer-destination-request). It records WHO was chosen (team member id and the
last 4 digits only, never the full number), HOW (cold / warm_message), and the
outcome. Tenant-scoped, read-only for account members; all writes come from the
service role (edge functions).

Idempotency: UNIQUE (user_id, vapi_call_id, attempt_no). A webhook retry for the
same call and attempt hits the unique index instead of creating a second row.

Terminal statuses (connected, no_answer, busy, failed) are final: the guard
trigger rejects any later change of them, and of the identity columns.

No DELETE trigger on purpose, so ON DELETE CASCADE from profiles (account
erasure) keeps working. Authenticated users have no DELETE/INSERT/UPDATE grant.

Rollback:
  DROP TABLE IF EXISTS public.warm_transfer_attempts;
  DROP FUNCTION IF EXISTS public.warm_transfer_attempts_guard();
*/

CREATE TABLE IF NOT EXISTS public.warm_transfer_attempts (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  call_id          uuid REFERENCES public.calls(id) ON DELETE SET NULL,
  vapi_call_id     text NOT NULL CHECK (length(vapi_call_id) BETWEEN 1 AND 128),
  attempt_no       smallint NOT NULL DEFAULT 1 CHECK (attempt_no BETWEEN 1 AND 10),
  source           text NOT NULL CHECK (source IN
                     ('on_call_rotation','legacy_schedule','emergency_rule','human_request_rule','forwarding_number')),
  team_member_id   uuid REFERENCES public.team_members(id) ON DELETE SET NULL,
  destination_last4 text CHECK (destination_last4 IS NULL OR destination_last4 ~ '^[0-9]{1,4}$'),
  transfer_mode    text NOT NULL CHECK (transfer_mode IN ('cold','warm_message')),
  briefing_chars   integer NOT NULL DEFAULT 0 CHECK (briefing_chars BETWEEN 0 AND 1000),
  shadow           boolean NOT NULL DEFAULT false,
  status           text NOT NULL DEFAULT 'planned' CHECK (status IN
                     ('planned','connected','no_answer','busy','failed','unconfirmed')),
  detail           text CHECK (detail IS NULL OR length(detail) <= 300),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT warm_transfer_attempts_call_attempt_uniq UNIQUE (user_id, vapi_call_id, attempt_no)
);

CREATE INDEX IF NOT EXISTS idx_warm_transfer_attempts_user_created
  ON public.warm_transfer_attempts (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.warm_transfer_attempts_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.vapi_call_id IS DISTINCT FROM OLD.vapi_call_id
     OR NEW.attempt_no IS DISTINCT FROM OLD.attempt_no
     OR NEW.source IS DISTINCT FROM OLD.source
     OR NEW.team_member_id IS DISTINCT FROM OLD.team_member_id
     OR NEW.destination_last4 IS DISTINCT FROM OLD.destination_last4
     OR NEW.transfer_mode IS DISTINCT FROM OLD.transfer_mode
     OR NEW.briefing_chars IS DISTINCT FROM OLD.briefing_chars
     OR NEW.shadow IS DISTINCT FROM OLD.shadow
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    -- team_member_id may only change through the FK's ON DELETE SET NULL
    IF NOT (OLD.team_member_id IS NOT NULL AND NEW.team_member_id IS NULL
            AND NEW.id = OLD.id AND NEW.user_id = OLD.user_id AND NEW.vapi_call_id = OLD.vapi_call_id
            AND NEW.attempt_no = OLD.attempt_no AND NEW.source = OLD.source
            AND NEW.destination_last4 IS NOT DISTINCT FROM OLD.destination_last4
            AND NEW.transfer_mode = OLD.transfer_mode AND NEW.briefing_chars = OLD.briefing_chars
            AND NEW.shadow = OLD.shadow AND NEW.created_at = OLD.created_at) THEN
      RAISE EXCEPTION 'warm_transfer_attempts: identity columns are immutable' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF OLD.status IN ('connected','no_answer','busy','failed') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'warm_transfer_attempts: terminal status % is final', OLD.status USING ERRCODE = 'check_violation';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_warm_transfer_attempts_guard ON public.warm_transfer_attempts;
CREATE TRIGGER trg_warm_transfer_attempts_guard
  BEFORE UPDATE ON public.warm_transfer_attempts
  FOR EACH ROW EXECUTE FUNCTION public.warm_transfer_attempts_guard();

ALTER TABLE public.warm_transfer_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_warm_transfer_attempts" ON public.warm_transfer_attempts;
CREATE POLICY "select_own_warm_transfer_attempts" ON public.warm_transfer_attempts
  FOR SELECT TO authenticated
  USING (public.get_account_owner_id() = user_id);

REVOKE ALL ON public.warm_transfer_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.warm_transfer_attempts TO authenticated;
GRANT ALL ON public.warm_transfer_attempts TO service_role;

COMMENT ON TABLE public.warm_transfer_attempts IS
  'Ledger of live-call transfer attempts to the on-call person. Tenant-scoped, service-role writes only. No full phone numbers.';
