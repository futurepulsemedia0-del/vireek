-- One data-health snapshot per account per day, for the weekly report.
-- Requires 20290415000000 (can_view_data_quality).
CREATE TABLE IF NOT EXISTS public.data_quality_snapshots (
  account_owner_id uuid NOT NULL DEFAULT public.get_account_owner_id() REFERENCES public.profiles(id) ON DELETE CASCADE,
  day date NOT NULL,
  score smallint NOT NULL CHECK (score BETWEEN 0 AND 100),
  counts jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(counts) = 'object' AND pg_column_size(counts) < 2000),
  PRIMARY KEY (account_owner_id, day)
);
ALTER TABLE public.data_quality_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.data_quality_snapshots FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.data_quality_snapshots TO authenticated;

DROP POLICY IF EXISTS dq_snapshots_access ON public.data_quality_snapshots;
CREATE POLICY dq_snapshots_access ON public.data_quality_snapshots FOR ALL TO authenticated
  USING (account_owner_id = public.get_account_owner_id() AND public.can_view_data_quality())
  WITH CHECK (account_owner_id = public.get_account_owner_id() AND public.can_view_data_quality());
