-- Customer Experience centre: staff-recorded fields on survey recovery cases.
-- Additive and idempotent. Existing RLS (identity_is_manager + account scope) still applies.
ALTER TABLE public.survey_recovery_cases
  ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cause text CHECK (cause IN ('wait','price','part','comms','install','diagnosis')),
  ADD COLUMN IF NOT EXISTS review_threat boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS remedy_cents integer CHECK (remedy_cents BETWEEN 0 AND 1000000),
  ADD COLUMN IF NOT EXISTS remedy_requested_cents integer CHECK (remedy_requested_cents BETWEEN 0 AND 1000000);

CREATE OR REPLACE FUNCTION public.survey_cases_guard_cx()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  is_owner boolean := auth.uid() IS NOT NULL AND auth.uid() = public.get_account_owner_id();
BEGIN
  IF auth.uid() IS NULL OR is_owner THEN
    RETURN NEW;
  END IF;
  -- A manager may take a case for themselves or release their own, nothing else.
  -- (ON DELETE SET NULL runs without auth.uid() for account deletion jobs.)
  IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
     AND NOT (NEW.assigned_to IS NOT DISTINCT FROM auth.uid()
              OR (NEW.assigned_to IS NULL AND OLD.assigned_to IS NOT DISTINCT FROM auth.uid())) THEN
    RAISE EXCEPTION 'You can only assign a case to yourself' USING ERRCODE = '42501';
  END IF;
  -- Above $150 needs the account owner.
  IF NEW.remedy_cents IS DISTINCT FROM OLD.remedy_cents AND coalesce(NEW.remedy_cents, 0) > 15000 THEN
    RAISE EXCEPTION 'A remedy above $150 needs the account owner' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_survey_cases_guard_cx ON public.survey_recovery_cases;
CREATE TRIGGER trg_survey_cases_guard_cx
  BEFORE UPDATE ON public.survey_recovery_cases
  FOR EACH ROW EXECUTE FUNCTION public.survey_cases_guard_cx();

GRANT UPDATE (assigned_to, cause, review_threat, remedy_cents, remedy_requested_cents)
  ON public.survey_recovery_cases TO authenticated;

-- Rollback:
--   DROP TRIGGER IF EXISTS trg_survey_cases_guard_cx ON public.survey_recovery_cases;
--   DROP FUNCTION IF EXISTS public.survey_cases_guard_cx();
--   ALTER TABLE public.survey_recovery_cases DROP COLUMN assigned_to, DROP COLUMN cause,
--     DROP COLUMN review_threat, DROP COLUMN remedy_cents, DROP COLUMN remedy_requested_cents;
