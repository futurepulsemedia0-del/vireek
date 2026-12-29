ALTER TABLE public.activation_ui_events DROP CONSTRAINT IF EXISTS activation_ui_events_event_check;
ALTER TABLE public.activation_ui_events ADD CONSTRAINT activation_ui_events_event_check CHECK (event IN (
  'act_step_viewed','act_step_cta_clicked','act_step_skipped','act_test_call_opened','act_help_requested',
  'act_path_selected','act_demo_opened'));
