-- Money back-office scorecard: tenant-owned checks, premortem risks and plan steps.
-- Rollback: DROP TABLE public.backoffice_scorecard_entries;
CREATE TABLE IF NOT EXISTS public.backoffice_scorecard_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_owner_id uuid NOT NULL DEFAULT public.get_account_owner_id()
    REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('check','risk','step')),
  area text NOT NULL DEFAULT '' CHECK (length(area) <= 120),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 300),
  status text CHECK (status IN ('PASS','FAIL','NOT RUN','DEFERRED')),
  likelihood text CHECK (likelihood IN ('Low','Medium','High')),
  detail text NOT NULL DEFAULT '' CHECK (length(detail) <= 2000),
  signal text NOT NULL DEFAULT '' CHECK (length(signal) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'check') = (status IS NOT NULL)),
  CHECK ((kind = 'risk') = (likelihood IS NOT NULL)),
  -- PASS is only valid with evidence.
  CHECK (status IS DISTINCT FROM 'PASS' OR length(btrim(detail)) > 0)
);
CREATE INDEX IF NOT EXISTS idx_backoffice_scorecard_owner
  ON public.backoffice_scorecard_entries (account_owner_id, kind, created_at);

ALTER TABLE public.backoffice_scorecard_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS backoffice_scorecard_billing ON public.backoffice_scorecard_entries;
CREATE POLICY backoffice_scorecard_billing ON public.backoffice_scorecard_entries
  FOR ALL TO authenticated
  USING (account_owner_id = (SELECT public.get_account_owner_id())
         AND (SELECT public.has_permission('can_view_billing')))
  WITH CHECK (account_owner_id = (SELECT public.get_account_owner_id())
         AND (SELECT public.has_permission('can_view_billing')));
REVOKE ALL ON public.backoffice_scorecard_entries FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.backoffice_scorecard_entries TO authenticated;
