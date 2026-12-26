-- Receiver-side idempotency + sweep bookkeeping for emergency escalation.
--   emergency_escalated_at        set atomically by escalate-emergency: at most one escalation per call (force=true bypasses)
--   emergency_dispatch_attempts   optimistic counter used by emergency-escalation-sweep (max 3 attempts)
-- Requires 20290403000002 (emergency_dispatched_at). Idempotent.
ALTER TABLE public.calls ADD COLUMN IF NOT EXISTS emergency_escalated_at timestamptz;
ALTER TABLE public.calls ADD COLUMN IF NOT EXISTS emergency_dispatch_attempts smallint NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.calls.emergency_escalated_at IS 'Set by escalate-emergency when it starts processing an emergency escalation for this call; cleared only if processing throws.';
COMMENT ON COLUMN public.calls.emergency_dispatch_attempts IS 'emergency-escalation-sweep attempts for this call (bounded at 3).';

-- Sweep lookup: flagged, not yet escalated, recent.
CREATE INDEX IF NOT EXISTS idx_calls_emergency_unescalated
  ON public.calls (created_at)
  WHERE is_emergency IS TRUE AND emergency_escalated_at IS NULL;
