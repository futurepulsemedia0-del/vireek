-- One-shot claim for the automatic emergency escalation (escalate-emergency) so a call is paged at most once,
-- even when flag_emergency_call fires twice (model + deterministic override) or concurrently.
ALTER TABLE public.calls ADD COLUMN IF NOT EXISTS emergency_dispatched_at timestamptz;
COMMENT ON COLUMN public.calls.emergency_dispatched_at IS
  'Set atomically by vapi-webhook when it hands this emergency to escalate-emergency. NULL = not dispatched (or released after a failed attempt).';
