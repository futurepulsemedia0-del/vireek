BEGIN;

CREATE TABLE IF NOT EXISTS public.project_subcontractors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id() REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.install_projects(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  trade text CHECK (length(trade) <= 80),
  insurance_expires date NOT NULL,
  task text CHECK (length(task) <= 200),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS project_subcontractors_project_idx ON public.project_subcontractors (project_id);

CREATE TABLE IF NOT EXISTS public.project_closeout_items (
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id() REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.install_projects(id) ON DELETE CASCADE,
  item_key text NOT NULL CHECK (item_key IN ('warranty','manual','inspection','signature','invoice','review')),
  done_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, item_key)
);

-- No task for a subcontractor with expired insurance (enforced server-side).
CREATE OR REPLACE FUNCTION public.project_sub_require_insurance()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NULLIF(btrim(NEW.task), '') IS NOT NULL AND NEW.insurance_expires < current_date
     AND (TG_OP = 'INSERT' OR NEW.task IS DISTINCT FROM OLD.task) THEN
    RAISE EXCEPTION 'Insurance has expired. Update the certificate before assigning a task.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS project_sub_insurance ON public.project_subcontractors;
CREATE TRIGGER project_sub_insurance BEFORE INSERT OR UPDATE ON public.project_subcontractors
  FOR EACH ROW EXECUTE FUNCTION public.project_sub_require_insurance();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['project_subcontractors','project_closeout_items'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_owner', t);
    EXECUTE format($p$CREATE POLICY %I ON public.%I FOR ALL TO authenticated
      USING (user_id = public.get_account_owner_id() AND public.can_manage_install_projects())
      WITH CHECK (user_id = public.get_account_owner_id() AND public.can_manage_install_projects()
        AND EXISTS (SELECT 1 FROM public.install_projects p WHERE p.id = project_id AND p.user_id = public.get_account_owner_id()))$p$, t || '_owner', t);
  END LOOP;
END $$;

COMMIT;
