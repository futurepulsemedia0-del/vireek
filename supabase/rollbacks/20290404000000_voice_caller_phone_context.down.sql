-- Rollback for 20290404000000_voice_caller_phone_context.sql
-- Non-destructive: drops one function and one index; no table data is touched.
-- Deploy order matters: redeploy the previous vapi-webhook BEFORE running this. The current vapi-webhook calls the function,
-- and without it the customer-type and customer-memory parts of the pre-call briefing fail (the call itself still proceeds).
BEGIN;
DROP FUNCTION IF EXISTS public.voice_caller_phone_context(uuid, text);
DROP INDEX IF EXISTS public.idx_customer_memory_phone_key;
COMMIT;
