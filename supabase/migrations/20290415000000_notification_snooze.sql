ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS snoozed_until timestamptz;

COMMENT ON COLUMN public.notifications.snoozed_until IS
  'Hidden from the bell and inbox until this time. NULL means not snoozed.';
