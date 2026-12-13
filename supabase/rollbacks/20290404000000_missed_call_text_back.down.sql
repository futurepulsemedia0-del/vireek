-- Rollback for 20290404000000_missed_call_text_back.sql
-- Data note: text_back_settings and text_back_dispatches are dropped with their rows.
-- The template-library seed edit (section 7) is NOT reverted: it only aligns the seed with workflowPlaybooks.ts.
DROP TRIGGER IF EXISTS trigger_log_call_missed_unanswered ON calls;
DROP FUNCTION IF EXISTS public.calls_emit_text_back_event();
DROP FUNCTION IF EXISTS public.text_back_stats(integer);
DROP FUNCTION IF EXISTS public.workflow_recover_stuck_steps(integer, integer);
DROP FUNCTION IF EXISTS public.text_back_finish(uuid, text, text, text);
DROP FUNCTION IF EXISTS public.text_back_claim(uuid, uuid, uuid, text, integer);
DROP TABLE IF EXISTS text_back_dispatches;
DROP FUNCTION IF EXISTS public.save_text_back_settings(jsonb);
DROP TRIGGER IF EXISTS trigger_text_back_settings_touch ON text_back_settings;
DROP TABLE IF EXISTS text_back_settings;
DROP FUNCTION IF EXISTS public.text_back_settings_touch();
