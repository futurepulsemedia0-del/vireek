-- Voicemail transcript integrity (PBX path).
--
-- Problem: pbx-voice mirrors a voicemail into public.calls only AFTER the recording download finishes
-- (saveVoicemail -> mirrorToCalls), and the transcript callback only writes calls.transcript when
-- pbx_calls.calls_id is already set. If Twilio's transcript callback wins the race, the transcript never reaches
-- public.calls; and two concurrent callbacks can each insert a calls row (no unique index on calls.external_id).
--
-- Fix: one idempotent, row-locked function that both callbacks use. Service-role only (edge functions).
-- Idempotent and additive: no existing column, policy or data is touched.

CREATE OR REPLACE FUNCTION public.pbx_ensure_calls_row(
  p_call_id uuid,
  p_is_voicemail boolean DEFAULT false,
  p_duration integer DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v pbx_calls%ROWTYPE;
  v_id uuid;
BEGIN
  -- The row lock serialises concurrent callbacks for the same call: exactly one of them inserts.
  SELECT * INTO v FROM pbx_calls WHERE id = p_call_id FOR UPDATE;
  IF NOT FOUND OR v.direction = 'internal' THEN
    RETURN NULL;
  END IF;

  IF v.calls_id IS NOT NULL THEN
    UPDATE calls
       SET is_voicemail = is_voicemail OR COALESCE(p_is_voicemail, false),
           duration_seconds = COALESCE(p_duration, duration_seconds)
     WHERE id = v.calls_id AND user_id = v.account_owner_id;
    RETURN v.calls_id;
  END IF;

  INSERT INTO calls (user_id, external_id, caller_phone, call_datetime, duration_seconds, summary, is_voicemail)
  VALUES (
    v.account_owner_id,
    'pbx:' || v.id::text,
    CASE WHEN v.direction = 'inbound' THEN v.from_number ELSE v.to_number END,
    v.started_at,
    COALESCE(p_duration, 0),
    'Phone system ' || v.direction || ' call',
    COALESCE(p_is_voicemail, false)
  )
  RETURNING id INTO v_id;

  UPDATE pbx_calls SET calls_id = v_id WHERE id = v.id;
  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.pbx_ensure_calls_row(uuid, boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pbx_ensure_calls_row(uuid, boolean, integer) TO service_role;

-- Rollback: DROP FUNCTION IF EXISTS public.pbx_ensure_calls_row(uuid, boolean, integer);
