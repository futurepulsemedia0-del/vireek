-- Live price guard: per-account mode and an append-only record of wrong figures detected during calls.
-- Rollback: DROP TABLE public.price_guard_events, public.price_guard_settings; DROP FUNCTION public.price_guard_audit();

CREATE TABLE IF NOT EXISTS public.price_guard_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'shadow' CHECK (mode IN ('off', 'shadow', 'enforce')),
  correction_message text CHECK (
    correction_message IS NULL
    OR (char_length(correction_message) BETWEEN 10 AND 300 AND correction_message !~ '[0-9$€£]')
  ),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.price_guard_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  vapi_call_id text NOT NULL,
  stated_cents bigint NOT NULL CHECK (stated_cents > 0),
  mode text NOT NULL CHECK (mode IN ('shadow', 'enforce')),
  outcome text NOT NULL DEFAULT 'detected' CHECK (outcome IN ('detected', 'corrected', 'failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, vapi_call_id, stated_cents)
);
CREATE INDEX IF NOT EXISTS idx_price_guard_events_user_created ON public.price_guard_events (user_id, created_at DESC);

ALTER TABLE public.price_guard_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_guard_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS price_guard_settings_select ON public.price_guard_settings;
CREATE POLICY price_guard_settings_select ON public.price_guard_settings
  FOR SELECT TO authenticated USING (user_id = (SELECT public.get_account_owner_id()));
DROP POLICY IF EXISTS price_guard_settings_insert ON public.price_guard_settings;
CREATE POLICY price_guard_settings_insert ON public.price_guard_settings
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.get_account_owner_id()) = (SELECT auth.uid()));
DROP POLICY IF EXISTS price_guard_settings_update ON public.price_guard_settings;
CREATE POLICY price_guard_settings_update ON public.price_guard_settings
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()) AND (SELECT public.get_account_owner_id()) = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS price_guard_events_select ON public.price_guard_events;
CREATE POLICY price_guard_events_select ON public.price_guard_events
  FOR SELECT TO authenticated USING (user_id = (SELECT public.get_account_owner_id()));

CREATE OR REPLACE FUNCTION public.price_guard_audit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  INSERT INTO public.audit_log (user_id, actor_id, action, target_table, target_id)
  VALUES (NEW.user_id, auth.uid(), 'price_guard_mode_' || NEW.mode, 'price_guard_settings', NEW.user_id::text);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.price_guard_audit() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS price_guard_settings_audit ON public.price_guard_settings;
CREATE TRIGGER price_guard_settings_audit BEFORE INSERT OR UPDATE ON public.price_guard_settings
  FOR EACH ROW EXECUTE FUNCTION public.price_guard_audit();
