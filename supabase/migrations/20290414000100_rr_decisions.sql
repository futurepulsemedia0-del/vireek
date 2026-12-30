-- Human dispatch decisions for Remote Resolution (append-only audit).
-- Account scoping is inherited from the RLS on remote_resolution_cases.
CREATE TABLE IF NOT EXISTS public.rr_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES public.remote_resolution_cases(id) ON DELETE CASCADE,
  choice text NOT NULL CHECK (choice IN ('remote', 'truck')),
  suggested text CHECK (suggested IN ('remote', 'truck')),
  reason text NOT NULL CHECK (reason IN ('customer_prefers_visit', 'part_likely', 'safety_unclear', 'evidence_supports_remote')),
  decided_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rr_decisions_case_idx ON public.rr_decisions (case_id, created_at DESC);
ALTER TABLE public.rr_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rr_decisions FROM anon, authenticated;
GRANT SELECT, INSERT ON public.rr_decisions TO authenticated;

DROP POLICY IF EXISTS rr_decisions_select ON public.rr_decisions;
CREATE POLICY rr_decisions_select ON public.rr_decisions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.remote_resolution_cases c WHERE c.id = case_id));

DROP POLICY IF EXISTS rr_decisions_insert ON public.rr_decisions;
CREATE POLICY rr_decisions_insert ON public.rr_decisions FOR INSERT TO authenticated
  WITH CHECK (
    decided_by = auth.uid()
    AND EXISTS (SELECT 1 FROM public.remote_resolution_cases c
                WHERE c.id = case_id AND (choice = 'truck' OR (NOT c.safety_hold AND c.turns > 0)))
  );
