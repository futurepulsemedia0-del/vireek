-- Rollback for 20290404000000_call_routing_after_hours.sql (audit_log rows already written are kept: it is append-only).
DROP TRIGGER IF EXISTS trg_call_routing_audit ON public.call_routing_configs;
DROP TRIGGER IF EXISTS trg_call_routing_guard_publish ON public.call_routing_configs;
DROP FUNCTION IF EXISTS public.call_routing_audit();
DROP FUNCTION IF EXISTS public.call_routing_guard_publish();
DROP FUNCTION IF EXISTS public.call_routing_validate_config(jsonb);
DROP FUNCTION IF EXISTS public.call_routing_validate_target(jsonb);
ALTER TABLE public.call_routing_configs DROP CONSTRAINT IF EXISTS call_routing_live_needs_published;
ALTER TABLE public.call_routing_configs DROP CONSTRAINT IF EXISTS call_routing_live_mode_values;
ALTER TABLE public.call_routing_configs DROP COLUMN IF EXISTS live_mode;
