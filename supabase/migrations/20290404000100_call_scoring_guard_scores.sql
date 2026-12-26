/*
  # Call scoring - make the score values themselves system-managed (follow-up to 20290404000000)

  Audit (grep over src/, supabase/functions, supabase/migrations): the only writers of calls.call_score / lead_score
  are the vapi-webhook and call-score-backfill edge functions, both service role. No browser code and no SQL function
  writes them, yet the calls UPDATE/INSERT policies let any team member set them. This extends the guard from the
  previous migration to call_score and lead_score and to INSERT. booking_outcome stays client-writable (screen-pop flow).

  ROLLBACK:
    DROP TRIGGER IF EXISTS trg_calls_00_guard_score_ins ON public.calls;
    -- then re-run the trigger definition of trg_calls_00_guard_score_cols from 20290404000000_call_scoring_pipeline.sql

  NOT EXECUTED: written without a Postgres instance available. Apply to a branch database first.
*/

CREATE OR REPLACE FUNCTION public.calls_guard_score_cols()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF auth.role() IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'call scoring columns are system-managed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_calls_00_guard_score_cols ON public.calls;
CREATE TRIGGER trg_calls_00_guard_score_cols
  BEFORE UPDATE ON public.calls
  FOR EACH ROW
  WHEN (
    OLD.call_score IS DISTINCT FROM NEW.call_score
    OR OLD.lead_score IS DISTINCT FROM NEW.lead_score
    OR OLD.score_status IS DISTINCT FROM NEW.score_status
    OR OLD.score_attempts IS DISTINCT FROM NEW.score_attempts
    OR OLD.score_next_attempt_at IS DISTINCT FROM NEW.score_next_attempt_at
    OR OLD.score_locked_at IS DISTINCT FROM NEW.score_locked_at
    OR OLD.score_error IS DISTINCT FROM NEW.score_error
    OR OLD.scored_at IS DISTINCT FROM NEW.scored_at
    OR OLD.score_rubric_version IS DISTINCT FROM NEW.score_rubric_version
  )
  EXECUTE FUNCTION public.calls_guard_score_cols();

DROP TRIGGER IF EXISTS trg_calls_00_guard_score_ins ON public.calls;
CREATE TRIGGER trg_calls_00_guard_score_ins
  BEFORE INSERT ON public.calls
  FOR EACH ROW
  WHEN (
    NEW.call_score IS NOT NULL OR NEW.lead_score IS NOT NULL OR NEW.score_status IS NOT NULL
    OR NEW.scored_at IS NOT NULL OR NEW.score_error IS NOT NULL OR NEW.score_rubric_version IS NOT NULL
    OR NEW.score_next_attempt_at IS NOT NULL OR NEW.score_locked_at IS NOT NULL OR NEW.score_attempts <> 0
  )
  EXECUTE FUNCTION public.calls_guard_score_cols();
