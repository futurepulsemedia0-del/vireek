/*
  # Shadow Mode — progress-email (day 1 / 3 / 7) hardening

  ## What this adds (additive only; nothing existing is dropped or renamed)
  - shadow_trials.digest_attempts / digest_retry_at   bounded retry with back-off for failed digest sends
  - shadow_digest_claim(trial, day, superseded[])     atomic "claim before send" (replaces the client-side array write)
  - shadow_digest_settle(trial, day, ok)              success resets the counter; failure releases the claim + back-off
  - shadow_events.kind additionally allows 'digest_failed' and 'digest_skipped'
  - partial index so the scheduler only ever scans trials that still owe an email

  ## Safety
  - Both RPCs are SECURITY DEFINER with a pinned search_path and are callable by service_role ONLY
    (users cannot mark digests sent or reset retry state).
  - No new table, no new grant to authenticated, no policy change.

  Rollback (manual, in this order):
    DROP INDEX IF EXISTS public.idx_shadow_trials_digest_pending;
    DROP FUNCTION IF EXISTS public.shadow_digest_claim(uuid, integer, integer[]);
    DROP FUNCTION IF EXISTS public.shadow_digest_settle(uuid, integer, boolean);
    (columns and the widened CHECK are harmless to keep)
*/

-- rollback: DROP INDEX IF EXISTS public.idx_shadow_trials_digest_pending; DROP FUNCTION IF EXISTS public.shadow_digest_claim(uuid, integer, integer[]); DROP FUNCTION IF EXISTS public.shadow_digest_settle(uuid, integer, boolean);
-- lint:allow-blocking shadow_trials has one row per account (unique user_id), a small table; the partial index builds almost instantly.

ALTER TABLE public.shadow_trials
  ADD COLUMN IF NOT EXISTS digest_attempts integer NOT NULL DEFAULT 0 CHECK (digest_attempts >= 0),
  ADD COLUMN IF NOT EXISTS digest_retry_at timestamptz;

-- Widen the kind CHECK without relying on its generated name; skipped when already widened.
DO $$
DECLARE c record;
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.shadow_events'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%digest_failed%'
  ) THEN
    RETURN;
  END IF;
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.shadow_events'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%digest_sent%'
  LOOP
    EXECUTE format('ALTER TABLE public.shadow_events DROP CONSTRAINT %I', c.conname);
  END LOOP;
  ALTER TABLE public.shadow_events ADD CONSTRAINT shadow_events_kind_check CHECK (kind IN (
    'trial_started', 'attestation_changed', 'settings_changed', 'setup_item_changed', 'replay_run',
    'digest_sent', 'report_generated', 'proposal_decided', 'faq_applied', 'data_deleted', 'went_live', 'purge',
    'digest_failed', 'digest_skipped'
  ));
END $$;

CREATE INDEX IF NOT EXISTS idx_shadow_trials_digest_pending
  ON public.shadow_trials (started_at)
  WHERE status IN ('active', 'completed') AND NOT (digests_sent @> ARRAY[1, 3, 7]);

CREATE OR REPLACE FUNCTION public.shadow_digest_claim(p_trial uuid, p_day integer, p_supersede integer[] DEFAULT '{}')
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sup integer[] := COALESCE(p_supersede, '{}');
  v_n integer;
BEGIN
  IF p_day IS NULL OR p_day NOT IN (1, 3, 7) THEN
    RAISE EXCEPTION 'invalid digest day' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_sup) d WHERE d IS NULL OR d NOT IN (1, 3, 7) OR d >= p_day) THEN
    RAISE EXCEPTION 'invalid superseded digest days' USING ERRCODE = '22023';
  END IF;
  UPDATE public.shadow_trials
     SET digests_sent = (SELECT array_agg(DISTINCT x ORDER BY x) FROM unnest(digests_sent || p_day || v_sup) x)
   WHERE id = p_trial
     AND status IN ('active', 'completed')
     AND NOT (digests_sent @> ARRAY[p_day]);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n = 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.shadow_digest_settle(p_trial uuid, p_day integer, p_ok boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_day IS NULL OR p_day NOT IN (1, 3, 7) THEN
    RAISE EXCEPTION 'invalid digest day' USING ERRCODE = '22023';
  END IF;
  IF p_ok IS TRUE THEN
    UPDATE public.shadow_trials SET digest_attempts = 0, digest_retry_at = NULL WHERE id = p_trial;
  ELSE
    UPDATE public.shadow_trials
       SET digests_sent = array_remove(digests_sent, p_day),
           digest_attempts = digest_attempts + 1,
           digest_retry_at = now() + make_interval(mins => LEAST(720, (30 * power(2, LEAST(digest_attempts, 10)))::integer))
     WHERE id = p_trial;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.shadow_digest_claim(uuid, integer, integer[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.shadow_digest_settle(uuid, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.shadow_digest_claim(uuid, integer, integer[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.shadow_digest_settle(uuid, integer, boolean) TO service_role;
