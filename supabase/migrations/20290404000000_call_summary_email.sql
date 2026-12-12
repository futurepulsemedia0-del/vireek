/*
  # Call summary email — one email per finished call

  Tables (RLS on):
    call_summary_email_prefs  per-account settings (owner only). No row = defaults.
    call_summary_emails       outbox + idempotency ledger, ONE row per call (UNIQUE call_id). Written only by the
                              trigger below and by the service role (edge function call-summary-email-sweep).
  Trigger:
    calls -> enqueue_call_summary_email()  fires once, when duration_seconds first becomes non-null. It never raises
    (a failure there must not break the call upsert) and does nothing unless flag `call_summary_email` is ON for
    the account, so shipping this migration changes no behaviour.
  RPC:
    claim_call_summary_emails(limit)  service_role only; FOR UPDATE SKIP LOCKED lease, so overlapping cron runs
    never claim the same row; expired leases are re-claimed; rows with 5 attempts become 'dead'.

  Erasure: both tables carry a uuid user_id, so erase_user_rows() (20280410000000) covers them automatically.
  Order: after 20290403000000_periodic_access_review.sql. Re-runnable.
  Rollback: see the commented block at the bottom.
*/

-- ---------------------------------------------------------------- preferences
CREATE TABLE IF NOT EXISTS public.call_summary_email_prefs (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,   -- the account owner
  enabled boolean NOT NULL DEFAULT true,
  include_team boolean NOT NULL DEFAULT false,
  min_duration_seconds integer NOT NULL DEFAULT 10 CHECK (min_duration_seconds BETWEEN 0 AND 3600),
  skip_spam boolean NOT NULL DEFAULT true,
  include_caller_phone boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- --------------------------------------------------------------------- outbox
CREATE TABLE IF NOT EXISTS public.call_summary_emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  call_id uuid NOT NULL REFERENCES public.calls(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','skipped','failed','dead')),
  skip_reason text CHECK (skip_reason IS NULL OR char_length(skip_reason) <= 60),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT (now() + interval '2 minutes'),   -- settle time: late enrichment lands first
  lease_until timestamptz,
  recipients_count smallint NOT NULL DEFAULT 0 CHECK (recipients_count >= 0),
  last_error text CHECK (last_error IS NULL OR char_length(last_error) <= 500),
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT call_summary_emails_call_unique UNIQUE (call_id)
);
CREATE INDEX IF NOT EXISTS idx_call_summary_emails_due
  ON public.call_summary_emails (next_attempt_at) WHERE status IN ('pending','failed');
CREATE INDEX IF NOT EXISTS idx_call_summary_emails_lease
  ON public.call_summary_emails (lease_until) WHERE status = 'sending';
CREATE INDEX IF NOT EXISTS idx_call_summary_emails_user
  ON public.call_summary_emails (user_id, created_at DESC);

-- ------------------------------------------------------------------------ RLS
ALTER TABLE public.call_summary_email_prefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.call_summary_emails ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.call_summary_email_prefs FROM anon, authenticated;
REVOKE ALL ON public.call_summary_emails FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.call_summary_email_prefs TO authenticated;
GRANT SELECT ON public.call_summary_emails TO authenticated;
GRANT ALL ON public.call_summary_email_prefs TO service_role;
GRANT ALL ON public.call_summary_emails TO service_role;

DROP POLICY IF EXISTS call_summary_prefs_select ON public.call_summary_email_prefs;
CREATE POLICY call_summary_prefs_select ON public.call_summary_email_prefs
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND user_id = public.get_account_owner_id());

DROP POLICY IF EXISTS call_summary_prefs_insert ON public.call_summary_email_prefs;
CREATE POLICY call_summary_prefs_insert ON public.call_summary_email_prefs
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND user_id = public.get_account_owner_id());

DROP POLICY IF EXISTS call_summary_prefs_update ON public.call_summary_email_prefs;
CREATE POLICY call_summary_prefs_update ON public.call_summary_email_prefs
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND user_id = public.get_account_owner_id())
  WITH CHECK (user_id = auth.uid() AND user_id = public.get_account_owner_id());

DROP POLICY IF EXISTS call_summary_emails_select ON public.call_summary_emails;
CREATE POLICY call_summary_emails_select ON public.call_summary_emails
  FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id());

-- ------------------------------------------------------------ enqueue trigger
CREATE OR REPLACE FUNCTION public.enqueue_call_summary_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  BEGIN
    IF NEW.duration_seconds IS NULL THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' AND OLD.duration_seconds IS NOT NULL THEN RETURN NEW; END IF;
    IF NOT public.flag_evaluate('call_summary_email', NEW.user_id) THEN RETURN NEW; END IF;
    IF EXISTS (SELECT 1 FROM public.call_summary_email_prefs p WHERE p.user_id = NEW.user_id AND p.enabled = false) THEN
      RETURN NEW;
    END IF;
    INSERT INTO public.call_summary_emails (user_id, call_id)
    VALUES (NEW.user_id, NEW.id)
    ON CONFLICT (call_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'enqueue_call_summary_email failed for call %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enqueue_call_summary_email() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_calls_enqueue_summary_email ON public.calls;
CREATE TRIGGER trg_calls_enqueue_summary_email
  AFTER INSERT OR UPDATE OF duration_seconds ON public.calls
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_call_summary_email();

-- ------------------------------------------------------------------ claim RPC
CREATE OR REPLACE FUNCTION public.claim_call_summary_emails(p_limit integer DEFAULT 25)
RETURNS SETOF public.call_summary_emails
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 25), 1), 100);
BEGIN
  UPDATE public.call_summary_emails
     SET status = 'dead', last_error = COALESCE(last_error, 'max attempts reached'), lease_until = NULL, updated_at = now()
   WHERE attempts >= 5
     AND ((status IN ('pending','failed') AND next_attempt_at <= now())
          OR (status = 'sending' AND lease_until < now()));

  RETURN QUERY
  WITH due AS (
    SELECT id
      FROM public.call_summary_emails
     WHERE (status IN ('pending','failed') AND next_attempt_at <= now())
        OR (status = 'sending' AND lease_until < now())
     ORDER BY next_attempt_at
     LIMIT v_limit
     FOR UPDATE SKIP LOCKED
  )
  UPDATE public.call_summary_emails e
     SET status = 'sending', attempts = e.attempts + 1, lease_until = now() + interval '5 minutes', updated_at = now()
    FROM due
   WHERE e.id = due.id
  RETURNING e.*;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_call_summary_emails(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_call_summary_emails(integer) TO service_role;

-- ----------------------------------------------------------------------- flag
INSERT INTO public.feature_flags (key, name, description, enabled, rollout_pct)
VALUES ('call_summary_email', 'Call summary email',
        'Emails the account owner (and optionally team members) a summary after every finished call. Off = no outbox rows are created.',
        false, 0)
ON CONFLICT (key) DO NOTHING;

/* ROLLBACK (run manually, in this order):
  DROP TRIGGER IF EXISTS trg_calls_enqueue_summary_email ON public.calls;
  DROP FUNCTION IF EXISTS public.enqueue_call_summary_email();
  DROP FUNCTION IF EXISTS public.claim_call_summary_emails(integer);
  DROP TABLE IF EXISTS public.call_summary_emails;
  DROP TABLE IF EXISTS public.call_summary_email_prefs;
  DELETE FROM public.feature_flags WHERE key = 'call_summary_email';
*/
