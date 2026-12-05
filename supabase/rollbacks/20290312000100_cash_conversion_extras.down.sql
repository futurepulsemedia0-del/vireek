-- Rollback for 20290312000100_cash_conversion_extras.sql (run BEFORE the .000000 rollback)
BEGIN;
DROP FUNCTION IF EXISTS public.cc_digest_payload(uuid, timestamptz);
DROP FUNCTION IF EXISTS public.cc_digest_unsubscribe(uuid);
DROP FUNCTION IF EXISTS public.cc_digest_targets();
DROP FUNCTION IF EXISTS public.cc_set_digest(boolean, text[], text);
DROP FUNCTION IF EXISTS public.cc_delete_view(uuid);
DROP FUNCTION IF EXISTS public.cc_save_view(text, jsonb);
DROP FUNCTION IF EXISTS public.cc_invoice_list(timestamptz, text, text, boolean, boolean, integer, integer);
DROP TABLE IF EXISTS public.cc_digest_log;
DROP TABLE IF EXISTS public.cc_digest_recipients;
DROP TABLE IF EXISTS public.cc_saved_views;
ALTER TABLE public.cc_settings DROP CONSTRAINT IF EXISTS cc_settings_digest_lang_chk;
ALTER TABLE public.cc_settings DROP COLUMN IF EXISTS digest_lang;
ALTER TABLE public.cc_settings DROP COLUMN IF EXISTS digest_enabled;
COMMIT;
