-- Link jobs to business locations (idempotent).
ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES public.business_locations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS jobs_user_location_idx ON public.jobs (user_id, location_id);

CREATE OR REPLACE FUNCTION public.set_job_location()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.location_id IS NULL THEN
    IF TG_OP = 'INSERT' THEN
      SELECT l.id INTO NEW.location_id
      FROM location_preferences p
      JOIN business_locations l ON l.id = p.active_location_id
      WHERE p.user_id = auth.uid() AND l.user_id = NEW.user_id AND l.status = 'active';
    END IF;
  ELSIF NOT EXISTS (
    SELECT 1 FROM business_locations l WHERE l.id = NEW.location_id AND l.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'location does not belong to this account' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_job_location() FROM PUBLIC;

DROP TRIGGER IF EXISTS jobs_set_location ON public.jobs;
CREATE TRIGGER jobs_set_location
  BEFORE INSERT OR UPDATE OF location_id, user_id ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_job_location();

-- Rollback:
--   DROP TRIGGER jobs_set_location ON public.jobs;
--   DROP FUNCTION public.set_job_location();
--   ALTER TABLE public.jobs DROP COLUMN location_id;
