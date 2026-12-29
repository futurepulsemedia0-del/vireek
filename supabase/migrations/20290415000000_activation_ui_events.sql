CREATE TABLE IF NOT EXISTS public.activation_ui_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  event text NOT NULL CHECK (event IN ('act_step_viewed','act_step_cta_clicked','act_step_skipped','act_test_call_opened','act_help_requested')),
  step text NOT NULL CHECK (char_length(step) BETWEEN 1 AND 40),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- One row per user, event, step and UTC day: retries and re-renders cannot inflate counts.
CREATE UNIQUE INDEX IF NOT EXISTS activation_ui_events_daily
  ON public.activation_ui_events (user_id, event, step, ((created_at AT TIME ZONE 'UTC')::date));
ALTER TABLE public.activation_ui_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.activation_ui_events FROM anon, authenticated;
GRANT SELECT ON public.activation_ui_events TO authenticated;
-- created_at is deliberately not insertable, so clients cannot backdate rows.
GRANT INSERT (account_owner_id, event, step) ON public.activation_ui_events TO authenticated;
DROP POLICY IF EXISTS activation_ui_events_insert ON public.activation_ui_events;
CREATE POLICY activation_ui_events_insert ON public.activation_ui_events FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND account_owner_id = (SELECT public.get_account_owner_id()));
DROP POLICY IF EXISTS activation_ui_events_select ON public.activation_ui_events;
CREATE POLICY activation_ui_events_select ON public.activation_ui_events FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
