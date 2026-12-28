CREATE TABLE IF NOT EXISTS public.price_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  service_type text NOT NULL CHECK (char_length(btrim(service_type)) BETWEEN 1 AND 80),
  test_price numeric(12,2) NOT NULL CHECK (test_price > 0),
  days int NOT NULL CHECK (days BETWEEN 7 AND 90),
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','confirmed','rolled_back')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS price_tests_one_running
  ON public.price_tests (user_id, lower(btrim(service_type))) WHERE status = 'running';

ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS price_test_id uuid REFERENCES public.price_tests(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS price_test_arm text CHECK (price_test_arm IN ('test','control'));

ALTER TABLE public.price_tests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS price_tests_read ON public.price_tests;
CREATE POLICY price_tests_read ON public.price_tests FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id());
DROP POLICY IF EXISTS price_tests_add ON public.price_tests;
CREATE POLICY price_tests_add ON public.price_tests FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'running');
DROP POLICY IF EXISTS price_tests_edit ON public.price_tests;
CREATE POLICY price_tests_edit ON public.price_tests FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
REVOKE ALL ON public.price_tests FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE (status) ON public.price_tests TO authenticated;

CREATE OR REPLACE FUNCTION public.assign_price_test()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Assignment is fixed; only the foreign key may clear it.
    IF NEW.price_test_id IS NOT NULL THEN
      NEW.price_test_id := OLD.price_test_id;
      NEW.price_test_arm := OLD.price_test_arm;
    END IF;
    RETURN NEW;
  END IF;
  NEW.price_test_id := NULL;
  NEW.price_test_arm := NULL;
  SELECT t.id INTO NEW.price_test_id FROM price_tests t
   WHERE t.user_id = NEW.user_id AND t.status = 'running'
     AND lower(btrim(t.service_type)) = lower(btrim(NEW.service_type))
     AND now() < t.created_at + make_interval(days => t.days);
  IF NEW.price_test_id IS NOT NULL THEN
    NEW.price_test_arm := CASE WHEN random() < 0.5 THEN 'test' ELSE 'control' END;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS jobs_price_test ON public.jobs;
CREATE TRIGGER jobs_price_test BEFORE INSERT OR UPDATE OF price_test_id, price_test_arm ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.assign_price_test();

CREATE OR REPLACE FUNCTION public.guard_price_test()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status <> 'running' THEN RAISE EXCEPTION 'test is closed'; END IF;
  IF NEW.status = 'confirmed' AND (
    SELECT least(count(*) FILTER (WHERE price_test_arm = 'test'), count(*) FILTER (WHERE price_test_arm = 'control'))
    FROM jobs WHERE price_test_id = OLD.id AND invoice_status = 'paid') < 30
  THEN RAISE EXCEPTION 'sample too small'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS price_tests_guard ON public.price_tests;
CREATE TRIGGER price_tests_guard BEFORE UPDATE ON public.price_tests
  FOR EACH ROW EXECUTE FUNCTION public.guard_price_test();
