-- Why a quote was lost. Existing RLS policies on leads cover this column.
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS lost_reason text
  CHECK (lost_reason IN ('price', 'competitor', 'timing', 'financing', 'not_needed', 'no_reply'));
