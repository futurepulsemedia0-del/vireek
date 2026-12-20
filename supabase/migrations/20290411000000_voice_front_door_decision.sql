/*
  voice-front-door: per-call decision record.
  Additive and idempotent (safe to run twice). Existing rows keep NULLs; no existing column or policy changes.
  RLS is unchanged: voice_fallback_calls already exposes SELECT scoped by get_account_owner_id() and has no client writes.

  decision_reason  why this call was routed where it was (set by the voice-front-door edge function)
  org_opted_in     voice_org_resilience.front_door_enabled at decision time (NULL = could not be read)
  engine_status    Twilio DialCallStatus of the engine leg (completed, busy, no-answer, failed, ...)

  Rollback: ALTER TABLE public.voice_fallback_calls DROP COLUMN decision_reason, DROP COLUMN org_opted_in, DROP COLUMN engine_status;
  Deploy order: apply this migration BEFORE deploying the edge function that writes these columns.
*/
ALTER TABLE public.voice_fallback_calls
  ADD COLUMN IF NOT EXISTS decision_reason text,
  ADD COLUMN IF NOT EXISTS org_opted_in    boolean,
  ADD COLUMN IF NOT EXISTS engine_status   text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'voice_fallback_calls_decision_reason_check'
                 AND conrelid = 'public.voice_fallback_calls'::regclass) THEN
    ALTER TABLE public.voice_fallback_calls
      ADD CONSTRAINT voice_fallback_calls_decision_reason_check
      CHECK (decision_reason IS NULL OR decision_reason IN
        ('engine','engine_no_answer','engine_sip_unset','engine_chaos','ladder_level','org_forced_level'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'voice_fallback_calls_engine_status_check'
                 AND conrelid = 'public.voice_fallback_calls'::regclass) THEN
    ALTER TABLE public.voice_fallback_calls
      ADD CONSTRAINT voice_fallback_calls_engine_status_check
      CHECK (engine_status IS NULL OR length(engine_status) <= 32);
  END IF;
END $$;
