-- Two-phase escalation state. emergency_escalated_at (000003) = "escalate-emergency started"; this column = "finished".
-- A call that started but never finished (process died after the claim) is picked up by emergency-escalation-sweep.
-- Requires 20290403000003. Idempotent.
ALTER TABLE public.calls ADD COLUMN IF NOT EXISTS emergency_escalation_completed_at timestamptz;
COMMENT ON COLUMN public.calls.emergency_escalation_completed_at IS 'Set by escalate-emergency when it finished processing an emergency escalation for this call.';

-- Replaces the sweep index from 20290403000003 (its predicate no longer matches the sweep query).
DROP INDEX IF EXISTS public.idx_calls_emergency_unescalated;
CREATE INDEX IF NOT EXISTS idx_calls_emergency_incomplete
  ON public.calls (created_at)
  WHERE is_emergency IS TRUE AND emergency_escalation_completed_at IS NULL;
