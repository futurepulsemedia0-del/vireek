-- Rollback for 20290410000001_carrier_forwarding_hardening.sql (rows closed as 'expired' by the backfill/sweep and audit_log rows are kept).
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN PERFORM cron.unschedule('vireek-voice-forward-sweep'); END IF; EXCEPTION WHEN OTHERS THEN NULL; END $$;
DROP FUNCTION IF EXISTS public.voice_forward_check_start(uuid, text, text, text, text, integer, integer);
DROP FUNCTION IF EXISTS public.voice_forward_checks_sweep(integer);
DROP FUNCTION IF EXISTS public.voice_audit_event(uuid, uuid, text, text, text);
DROP INDEX IF EXISTS public.uq_vfchk_one_pending;
DROP INDEX IF EXISTS public.idx_vfchk_pending_expiry;
DELETE FROM public.feature_flags WHERE key = 'voice_carrier_test_calls';
