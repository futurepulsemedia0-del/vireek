-- Rollback for 20290410000002_voice_forward_arrival_append.sql (the front door must be redeployed with the previous read-modify-write code first).
DROP FUNCTION IF EXISTS public.voice_forward_check_append_arrival(uuid, jsonb);
