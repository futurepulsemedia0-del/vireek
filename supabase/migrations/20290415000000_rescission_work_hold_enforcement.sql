/*
  # Enforce the right-to-cancel work hold at job start

  A job cannot enter 'in_progress' while a linked window has work_hold and is either waiting for the notice
  or still running. Same rule as rescission_work_blocked() / isWorkBlocked(), applied for every writer
  (dashboard, technician RPC, service role). 'en_route' is travel and is not blocked.

  Requires 20290312000000_right_to_cancel.sql. Idempotent. No data change.
  Rollback:
    DROP TRIGGER IF EXISTS trg_jobs_rescission_work_hold ON public.jobs;
    DROP FUNCTION IF EXISTS public.jobs_enforce_rescission_work_hold();
*/
CREATE OR REPLACE FUNCTION public.jobs_enforce_rescission_work_hold()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.job_status IS DISTINCT FROM 'in_progress' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.job_status IS NOT DISTINCT FROM NEW.job_status THEN RETURN NEW; END IF;

  IF EXISTS (
    SELECT 1 FROM public.contract_rescission_windows w
    WHERE w.job_id = NEW.id AND w.user_id = NEW.user_id AND w.work_hold
      AND (w.status = 'pending_notice' OR (w.status = 'open' AND now() < w.closes_at))
  ) THEN
    RAISE EXCEPTION 'RESCISSION_WORK_HOLD' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.jobs_enforce_rescission_work_hold() FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_rescission_windows_job_hold
  ON public.contract_rescission_windows (job_id) WHERE work_hold;

DROP TRIGGER IF EXISTS trg_jobs_rescission_work_hold ON public.jobs;
CREATE TRIGGER trg_jobs_rescission_work_hold
  BEFORE INSERT OR UPDATE OF job_status ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.jobs_enforce_rescission_work_hold();
