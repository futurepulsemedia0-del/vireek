-- Quality board: owner-only register (scorecard, events, decisions, premortem, plan).
CREATE TABLE IF NOT EXISTS public.quality_board_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('score','event','metric','ab','adr','premortem','excluded','file','phase','api','test')),
  ref text CHECK (ref IS NULL OR char_length(ref) <= 40),
  data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object' AND octet_length(data::text) <= 8000),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_owner_id, kind, ref)
);
CREATE INDEX IF NOT EXISTS idx_quality_board_owner ON public.quality_board_entries (account_owner_id, created_at);
ALTER TABLE public.quality_board_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS quality_board_owner ON public.quality_board_entries;
CREATE POLICY quality_board_owner ON public.quality_board_entries FOR ALL TO authenticated
  USING (account_owner_id = auth.uid()) WITH CHECK (account_owner_id = auth.uid());
REVOKE ALL ON public.quality_board_entries FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.quality_board_entries TO authenticated;
GRANT UPDATE (data) ON public.quality_board_entries TO authenticated;
