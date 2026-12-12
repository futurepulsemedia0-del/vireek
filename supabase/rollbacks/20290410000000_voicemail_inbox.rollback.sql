-- Rollback for 20290410000000_voicemail_inbox.sql (purged voicemails are NOT restorable).
DROP FUNCTION IF EXISTS public.pbx_purge_voicemails(uuid[]);
DROP FUNCTION IF EXISTS public.pbx_expired_voicemails(integer);
DROP FUNCTION IF EXISTS public.pbx_read_voicemail_transcript(uuid);
DROP FUNCTION IF EXISTS public.pbx_set_voicemail_listened(uuid, boolean);
DROP FUNCTION IF EXISTS public.voicemail_unheard_count();
DROP FUNCTION IF EXISTS public.list_voicemail_inbox(integer, timestamptz, uuid, boolean);
DROP INDEX IF EXISTS public.idx_calls_voicemail_inbox;
DROP INDEX IF EXISTS public.idx_pbx_voicemails_expiry;
DROP INDEX IF EXISTS public.idx_pbx_voicemails_inbox;
ALTER TABLE public.pbx_settings DROP COLUMN IF EXISTS voicemail_retention_days;
