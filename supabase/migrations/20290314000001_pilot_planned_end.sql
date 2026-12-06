/*
  # Pilot planned end date (staff only)

  Why
  - `pilot_customers.ended_on` is set by a trigger only when a pilot is CLOSED
    (open pilots always have ended_on = NULL), so nothing records when an open
    pilot is MEANT to end. Without that date no reminder is possible and pilots
    drift on as free accounts.

  What this does
  - Adds `pilot_customers.planned_end_on` (nullable date, optional for every
    existing row) and a CHECK that it is not before `started_on`.
  - Recreates `staff_list_pilots()` with ONE extra trailing column,
    `planned_end_on`. Postgres cannot change a function's result type with
    CREATE OR REPLACE, so the function is dropped and recreated in this
    transaction; the body is otherwise identical to 20270610000000 and the
    grants are re-applied below.

  What it does NOT do
  - No pilot flag column on `profiles`: an OPEN row in `pilot_customers`
    (status onboarding/active, at most one per tenant) already is the flag.
  - No background job, e-mail or push. The reminder is computed in the staff UI
    (src/lib/pilotEndReminder.ts) from this date, so it can never be stale.

  Security (unchanged)
  - RLS on pilot_customers stays "staff only". `planned_end_on` is audited
    automatically by trg_pilot_customers_audit (it diffs every column).
  - staff_list_pilots() still re-checks is_vireek_staff(auth.uid()).

  Rollback (manual, only if nothing has written the column yet or the data may be lost)
    -- re-run the staff_list_pilots() definition from 20270610000000, then:
    ALTER TABLE public.pilot_customers DROP CONSTRAINT IF EXISTS pilot_planned_end_after_start;
    ALTER TABLE public.pilot_customers DROP COLUMN IF EXISTS planned_end_on;

  Depends on
  - 20270610000000_pilot_management.sql
*/

ALTER TABLE public.pilot_customers ADD COLUMN IF NOT EXISTS planned_end_on date;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'pilot_planned_end_after_start'
       AND conrelid = 'public.pilot_customers'::regclass
  ) THEN
    ALTER TABLE public.pilot_customers
      ADD CONSTRAINT pilot_planned_end_after_start
      CHECK (planned_end_on IS NULL OR planned_end_on >= started_on);
  END IF;
END $$;

COMMENT ON COLUMN public.pilot_customers.planned_end_on IS
  'Date the pilot is planned to end (UTC calendar date). Informational for open pilots; ended_on is the real close date.';

-- Reminder lookups only ever touch open pilots that have a planned end.
CREATE INDEX IF NOT EXISTS idx_pilot_customers_open_planned_end
  ON public.pilot_customers (planned_end_on)
  WHERE status IN ('onboarding', 'active') AND planned_end_on IS NOT NULL;

DROP FUNCTION IF EXISTS public.staff_list_pilots();

CREATE OR REPLACE FUNCTION public.staff_list_pilots()
RETURNS TABLE (
  id uuid, tenant_id uuid, status text, started_on date, ended_on date,
  tenant_email text, company_name text, plan text,
  baseline_weekly_calls integer, baseline_missed_call_pct numeric, baseline_booking_rate_pct numeric,
  baseline_avg_job_value_cents integer, baseline_weekly_revenue_cents bigint,
  baseline_source text, baseline_notes text,
  consent_status text, consent_scope text[], consent_evidence text, consent_granted_at timestamptz, notes text,
  live_days integer, weeks_elapsed integer,
  live_weekly_calls numeric, live_missed_call_pct numeric, live_booking_rate_pct numeric,
  live_avg_job_value_cents numeric, live_weekly_revenue_cents numeric, live_avg_call_score numeric,
  total_calls integer, flagged_calls integer, recovered_cents bigint, recovered_count integer,
  updated_at timestamptz,
  planned_end_on date
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Staff only' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT pc.id, pc.tenant_id, pc.status, pc.started_on, pc.ended_on,
         p.email, p.company_name, p.plan,
         pc.baseline_weekly_calls, pc.baseline_missed_call_pct, pc.baseline_booking_rate_pct,
         pc.baseline_avg_job_value_cents, pc.baseline_weekly_revenue_cents,
         pc.baseline_source, pc.baseline_notes,
         pc.consent_status, pc.consent_scope, pc.consent_evidence, pc.consent_granted_at, pc.notes,
         m.live_days, m.weeks_elapsed,
         m.live_weekly_calls, m.live_missed_call_pct, m.live_booking_rate_pct,
         m.live_avg_job_value_cents, m.live_weekly_revenue_cents, m.live_avg_call_score,
         m.total_calls, m.flagged_calls, m.recovered_cents, m.recovered_count,
         pc.updated_at,
         pc.planned_end_on
    FROM pilot_customers pc
    JOIN profiles p ON p.id = pc.tenant_id
   CROSS JOIN LATERAL public.pilot_live_metrics(pc.id) m
   ORDER BY CASE pc.status WHEN 'active' THEN 0 WHEN 'onboarding' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END,
            pc.started_on DESC, pc.created_at DESC
   LIMIT 500;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_list_pilots() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_list_pilots() TO authenticated;
