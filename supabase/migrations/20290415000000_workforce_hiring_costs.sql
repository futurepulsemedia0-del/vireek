-- Hiring costs for /dashboard/workforce (cost per hire). Owner-only. Safe to run more than once.
CREATE TABLE IF NOT EXISTS public.workforce_hiring_costs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  spent_on date NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0 AND amount_cents <= 100000000),
  note text CHECK (note IS NULL OR char_length(note) <= 200),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS workforce_hiring_costs_user_date ON public.workforce_hiring_costs (user_id, spent_on DESC);
ALTER TABLE public.workforce_hiring_costs ENABLE ROW LEVEL SECURITY;

-- A team member's get_account_owner_id() is their employer, so the second test keeps them out.
DROP POLICY IF EXISTS whc_owner_all ON public.workforce_hiring_costs;
CREATE POLICY whc_owner_all ON public.workforce_hiring_costs FOR ALL TO authenticated
  USING (user_id = auth.uid() AND public.get_account_owner_id() = auth.uid())
  WITH CHECK (user_id = auth.uid() AND public.get_account_owner_id() = auth.uid());

REVOKE ALL ON public.workforce_hiring_costs FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.workforce_hiring_costs TO authenticated;
