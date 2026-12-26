/*
  # Call scoring pipeline - durable "score every call" state (additive, reversible)

  Adds scoring bookkeeping to public.calls and a claim RPC used by the call-score-backfill edge function.
  call_score itself (0-100) already exists (20260917000000_call_intelligence.sql) and is untouched.

  - score_status: NULL = never attempted (the webhook scores inline; the sweep picks up anything still NULL
    call_score after 10 minutes), scoring | pending_retry | scored | failed | skipped.
  - score_attempts / score_next_attempt_at / score_locked_at: bounded retries with backoff and stuck-job recovery.
  - score_error: a short reason CODE only. Never transcript text.
  - scored_at / score_rubric_version: stamped by trigger whenever call_score is written (webhook or sweep).
  - Browser roles cannot write the new columns (guard trigger); calls RLS policies are unchanged.

  ROLLBACK (manual, in this order; pause the cron and set CALL_SCORING_BACKFILL=off first):
    DROP TRIGGER IF EXISTS trg_calls_10_stamp_scored ON public.calls;
    DROP TRIGGER IF EXISTS trg_calls_00_guard_score_cols ON public.calls;
    DROP FUNCTION IF EXISTS public.calls_stamp_scored();
    DROP FUNCTION IF EXISTS public.calls_guard_score_cols();
    DROP FUNCTION IF EXISTS public.claim_calls_for_scoring(integer, integer);
    DROP INDEX IF EXISTS public.idx_calls_scoring_sweep;
    ALTER TABLE public.calls DROP COLUMN IF EXISTS score_status, DROP COLUMN IF EXISTS score_attempts,
      DROP COLUMN IF EXISTS score_next_attempt_at, DROP COLUMN IF EXISTS score_locked_at,
      DROP COLUMN IF EXISTS score_error, DROP COLUMN IF EXISTS scored_at, DROP COLUMN IF EXISTS score_rubric_version;

  NOT EXECUTED: written without a Postgres instance available. Apply to a branch database first.
*/

ALTER TABLE public.calls
  ADD COLUMN IF NOT EXISTS score_status text
    CHECK (score_status IN ('scoring', 'pending_retry', 'scored', 'failed', 'skipped')),
  ADD COLUMN IF NOT EXISTS score_attempts smallint NOT NULL DEFAULT 0 CHECK (score_attempts BETWEEN 0 AND 20),
  ADD COLUMN IF NOT EXISTS score_next_attempt_at timestamptz,
  ADD COLUMN IF NOT EXISTS score_locked_at timestamptz,
  ADD COLUMN IF NOT EXISTS score_error text CHECK (score_error IS NULL OR char_length(score_error) <= 120),
  ADD COLUMN IF NOT EXISTS scored_at timestamptz,
  ADD COLUMN IF NOT EXISTS score_rubric_version smallint CHECK (score_rubric_version IS NULL OR score_rubric_version > 0);

-- Sweep candidates only: unscored calls that have a transcript.
CREATE INDEX IF NOT EXISTS idx_calls_scoring_sweep
  ON public.calls (call_datetime DESC)
  WHERE call_score IS NULL AND transcript IS NOT NULL;

-- 1. Browser roles must not forge or reset scoring state.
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
    OLD.score_status IS DISTINCT FROM NEW.score_status
    OR OLD.score_attempts IS DISTINCT FROM NEW.score_attempts
    OR OLD.score_next_attempt_at IS DISTINCT FROM NEW.score_next_attempt_at
    OR OLD.score_locked_at IS DISTINCT FROM NEW.score_locked_at
    OR OLD.score_error IS DISTINCT FROM NEW.score_error
    OR OLD.scored_at IS DISTINCT FROM NEW.scored_at
    OR OLD.score_rubric_version IS DISTINCT FROM NEW.score_rubric_version
  )
  EXECUTE FUNCTION public.calls_guard_score_cols();

-- 2. Whoever writes call_score (webhook or sweep), the bookkeeping stays consistent. Fires after the guard (name order).
CREATE OR REPLACE FUNCTION public.calls_stamp_scored()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' OR OLD.call_score IS DISTINCT FROM NEW.call_score THEN
    NEW.scored_at := now();
    NEW.score_status := 'scored';
    NEW.score_locked_at := NULL;
    NEW.score_error := NULL;
    NEW.score_rubric_version := COALESCE(NEW.score_rubric_version, 1);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_calls_10_stamp_scored ON public.calls;
CREATE TRIGGER trg_calls_10_stamp_scored
  BEFORE INSERT OR UPDATE OF call_score ON public.calls
  FOR EACH ROW
  WHEN (NEW.call_score IS NOT NULL)
  EXECUTE FUNCTION public.calls_stamp_scored();

-- 3. Atomic claim for the sweep. Service role only. Reclaims jobs stuck in 'scoring' for > 15 minutes.
CREATE OR REPLACE FUNCTION public.claim_calls_for_scoring(p_limit integer DEFAULT 10, p_lookback_days integer DEFAULT 7)
RETURNS TABLE (id uuid, user_id uuid, transcript text, summary text, attempts integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  RETURN QUERY
  WITH picked AS (
    SELECT c.id
    FROM public.calls c
    WHERE c.call_score IS NULL
      AND c.transcript IS NOT NULL
      AND char_length(c.transcript) >= 20
      AND c.is_voicemail IS NOT TRUE
      AND c.call_datetime >= now() - make_interval(days => LEAST(GREATEST(p_lookback_days, 1), 30))
      AND c.call_datetime <= now() - interval '10 minutes'
      AND (
        c.score_status IS NULL
        OR (c.score_status = 'pending_retry' AND (c.score_next_attempt_at IS NULL OR c.score_next_attempt_at <= now()))
        OR (c.score_status = 'scoring' AND c.score_locked_at < now() - interval '15 minutes')
      )
    ORDER BY c.call_datetime DESC
    LIMIT LEAST(GREATEST(p_limit, 1), 20)
    FOR UPDATE SKIP LOCKED
  ), upd AS (
    UPDATE public.calls u
       SET score_status = 'scoring', score_locked_at = now()
      FROM picked
     WHERE u.id = picked.id
    RETURNING u.id AS cid, u.user_id AS uid, u.transcript AS tr, u.summary AS sm, u.score_attempts AS att
  )
  SELECT upd.cid, upd.uid, upd.tr, upd.sm, upd.att::integer FROM upd;
END $$;

REVOKE ALL ON FUNCTION public.claim_calls_for_scoring(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_calls_for_scoring(integer, integer) TO service_role;
