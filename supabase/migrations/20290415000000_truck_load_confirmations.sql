CREATE TABLE IF NOT EXISTS public.truck_load_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  location_id uuid NOT NULL REFERENCES public.inventory_locations(id) ON DELETE CASCADE,
  service_date date NOT NULL,
  confirmed_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, location_id, service_date)
);
ALTER TABLE public.truck_load_confirmations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.truck_load_confirmations FROM anon, authenticated;
GRANT SELECT, INSERT ON public.truck_load_confirmations TO authenticated;

DROP POLICY IF EXISTS truck_load_select ON public.truck_load_confirmations;
CREATE POLICY truck_load_select ON public.truck_load_confirmations FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id());

DROP POLICY IF EXISTS truck_load_insert ON public.truck_load_confirmations;
CREATE POLICY truck_load_insert ON public.truck_load_confirmations FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.get_account_owner_id()
    AND confirmed_by = auth.uid()
    AND EXISTS (SELECT 1 FROM public.inventory_locations l
                WHERE l.id = location_id AND l.user_id = public.get_account_owner_id() AND l.location_type = 'truck')
  );
