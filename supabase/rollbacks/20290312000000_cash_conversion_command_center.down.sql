-- Rollback for 20290312000000_cash_conversion_command_center.sql
-- WARNING: cc_baselines is immutable by design; dropping it destroys the ROI baseline evidence.
-- Export first:  \copy (SELECT * FROM public.cc_baselines) TO 'cc_baselines_backup.csv' CSV HEADER
BEGIN;
DROP FUNCTION IF EXISTS public.cc_create_baseline(text, text);
DROP FUNCTION IF EXISTS public.cc_set_settings(boolean, text);
DROP FUNCTION IF EXISTS public.cc_is_owner();
DROP FUNCTION IF EXISTS public.cc_verify_baseline(uuid);
DROP FUNCTION IF EXISTS public.cc_baseline_hash(integer, date, date, text, jsonb);
DROP FUNCTION IF EXISTS public.cc_data_quality(timestamptz);
DROP FUNCTION IF EXISTS public.cc_stuck_queue(timestamptz, integer);
DROP FUNCTION IF EXISTS public.cc_payer_stats(timestamptz, integer);
DROP FUNCTION IF EXISTS public.cc_breakdown_by_customer(timestamptz, integer);
DROP FUNCTION IF EXISTS public.cc_rejection_reasons(timestamptz);
DROP FUNCTION IF EXISTS public.cc_workflow_metrics(timestamptz);
DROP FUNCTION IF EXISTS public.cc_days_to_cash(timestamptz);
DROP FUNCTION IF EXISTS public.cc_aging(timestamptz);
DROP FUNCTION IF EXISTS public.cc_summary(timestamptz, integer);
DROP FUNCTION IF EXISTS public.cc_invoice_facts(timestamptz);
DROP FUNCTION IF EXISTS public.cc_bucket(integer);
DROP FUNCTION IF EXISTS public.cc_access_ok();
DROP FUNCTION IF EXISTS public.cc_tz();
DROP TABLE IF EXISTS public.cc_baselines;
DROP FUNCTION IF EXISTS public.cc_baselines_immutable();
DROP TABLE IF EXISTS public.cc_settings;
DROP INDEX IF EXISTS public.idx_invoices_cc_user_sent;
COMMIT;
