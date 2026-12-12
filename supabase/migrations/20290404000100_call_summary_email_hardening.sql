/*
  # Call summary email: hardening (rate-limit lookup index + retention)

  Needs 20290404000000_call_summary_email.sql. Re-runnable.
  - idx_call_summary_emails_sent_recent  serves the "emails sent to this account in the last hour" count.
  - purge_call_summary_emails(days)      deletes finished rows (sent / skipped / dead) older than `days`, at most
                                         1000 per call; service_role only. Called by the edge function every 15 min.
  Rollback:
    DROP FUNCTION IF EXISTS public.purge_call_summary_emails(integer);
    DROP INDEX IF EXISTS public.idx_call_summary_emails_sent_recent;
    DROP INDEX IF EXISTS public.idx_call_summary_emails_finished;
*/

CREATE INDEX IF NOT EXISTS idx_call_summary_emails_sent_recent
  ON public.call_summary_emails (user_id, sent_at DESC) WHERE status = 'sent';

CREATE INDEX IF NOT EXISTS idx_call_summary_emails_finished
  ON public.call_summary_emails (created_at) WHERE status IN ('sent','skipped','dead');

CREATE OR REPLACE FUNCTION public.purge_call_summary_emails(p_days integer DEFAULT 90)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_days integer := LEAST(GREATEST(COALESCE(p_days, 90), 7), 3650);
  v_deleted integer;
BEGIN
  WITH old_rows AS (
    SELECT id FROM public.call_summary_emails
     WHERE status IN ('sent','skipped','dead')
       AND created_at < now() - make_interval(days => v_days)
     ORDER BY created_at
     LIMIT 1000
     FOR UPDATE SKIP LOCKED
  )
  DELETE FROM public.call_summary_emails e USING old_rows o WHERE e.id = o.id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;
REVOKE ALL ON FUNCTION public.purge_call_summary_emails(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_call_summary_emails(integer) TO service_role;
