/*
# Call routing: after-hours live mode, server-side validation, audit

## Why
call_routing_configs.published was never read by any live code, and nothing
checked its shape server-side (only a size cap). This adds the safety layer the
live engine needs before it may act on a published flow.

## What this does
- call_routing_configs.live_mode ('off' | 'shadow' | 'live', default 'off'):
  per-account rollout switch. 'shadow' = engine decides and logs, call unchanged.
  'live' = engine may choose the transfer number. Existing rows stay 'off'.
- CHECK: live_mode <> 'off' requires a published config.
- call_routing_validate_config(jsonb): returns NULL when valid, else a message.
  Same limits as src/lib/callRouting.ts (30 rules, E.164 phones, ring 5-60 s)
  plus the optional per-rule `window` {days[], from, to} on kind='hours' rules.
- Trigger: a changed `published` must validate; published_version never goes down.
- Trigger: audit rows via public.log_audit_event() on publish and on live_mode change.

## Safety
Additive. No policy, grant or existing column is changed. Drafts are not validated
(autosave may hold incomplete work). Existing published rows are only validated if
they are changed.

## Requires
public.call_routing_touch_updated_at() trigger (20270501000000_call_routing.sql),
public.log_audit_event(uuid,text,text,text) (20260831090000_notifications_and_audit_log.sql).

## Rollback
supabase/rollback/20290404000000_call_routing_after_hours.rollback.sql
*/

ALTER TABLE public.call_routing_configs
  ADD COLUMN IF NOT EXISTS live_mode text NOT NULL DEFAULT 'off';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'call_routing_live_mode_values' AND conrelid = 'public.call_routing_configs'::regclass) THEN
    ALTER TABLE public.call_routing_configs
      ADD CONSTRAINT call_routing_live_mode_values CHECK (live_mode IN ('off', 'shadow', 'live'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'call_routing_live_needs_published' AND conrelid = 'public.call_routing_configs'::regclass) THEN
    ALTER TABLE public.call_routing_configs
      ADD CONSTRAINT call_routing_live_needs_published CHECK (live_mode = 'off' OR published IS NOT NULL);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.call_routing_validate_target(p_t jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  IF p_t IS NULL OR jsonb_typeof(p_t) <> 'object' THEN
    RETURN 'target must be an object';
  END IF;
  IF (p_t ->> 'kind') IS NULL OR NOT ((p_t ->> 'kind') = ANY (ARRAY['ai', 'member', 'department', 'phone', 'voicemail'])) THEN
    RETURN 'unknown target kind';
  END IF;
  IF (p_t ->> 'kind') = 'phone' AND coalesce(p_t ->> 'phone', '') !~ '^\+[1-9][0-9]{7,14}$' THEN
    RETURN 'phone target must be E.164';
  END IF;
  IF p_t ? 'ringSeconds' THEN
    IF jsonb_typeof(p_t -> 'ringSeconds') <> 'number' OR (p_t ->> 'ringSeconds')::numeric < 5 OR (p_t ->> 'ringSeconds')::numeric > 60 THEN
      RETURN 'ringSeconds must be 5-60';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.call_routing_validate_config(p_cfg jsonb)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_rule jsonb;
  v_err text;
  v_day jsonb;
  v_time_re constant text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
BEGIN
  IF p_cfg IS NULL OR jsonb_typeof(p_cfg) <> 'object' THEN
    RETURN 'config must be an object';
  END IF;
  IF (p_cfg ->> 'schemaVersion') IS DISTINCT FROM '1' THEN
    RETURN 'unsupported schemaVersion';
  END IF;
  IF coalesce(p_cfg ->> 'timezone', '') = '' OR NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = p_cfg ->> 'timezone') THEN
    RETURN 'unknown timezone';
  END IF;
  IF jsonb_typeof(coalesce(p_cfg -> 'rules', '[]'::jsonb)) <> 'array' THEN
    RETURN 'rules must be an array';
  END IF;
  IF jsonb_array_length(coalesce(p_cfg -> 'rules', '[]'::jsonb)) > 30 THEN
    RETURN 'at most 30 rules';
  END IF;

  v_err := public.call_routing_validate_target(p_cfg -> 'fallback');
  IF v_err IS NOT NULL THEN RETURN 'fallback: ' || v_err; END IF;

  FOR v_rule IN SELECT * FROM jsonb_array_elements(coalesce(p_cfg -> 'rules', '[]'::jsonb)) LOOP
    IF jsonb_typeof(v_rule) <> 'object' THEN RETURN 'rule must be an object'; END IF;
    IF (v_rule ->> 'kind') IS NULL OR NOT ((v_rule ->> 'kind') = ANY (ARRAY['emergency', 'holiday', 'hours', 'language', 'department'])) THEN
      RETURN 'unknown rule kind';
    END IF;
    v_err := public.call_routing_validate_target(v_rule -> 'target');
    IF v_err IS NOT NULL THEN RETURN 'rule target: ' || v_err; END IF;
    IF v_rule ? 'overflow' AND jsonb_typeof(v_rule -> 'overflow') <> 'null' THEN
      v_err := public.call_routing_validate_target(v_rule -> 'overflow');
      IF v_err IS NOT NULL THEN RETURN 'rule overflow: ' || v_err; END IF;
    END IF;
    IF v_rule ? 'window' AND jsonb_typeof(v_rule -> 'window') <> 'null' THEN
      IF (v_rule ->> 'kind') <> 'hours' THEN RETURN 'window is only allowed on hours rules'; END IF;
      IF jsonb_typeof(v_rule -> 'window') <> 'object' THEN RETURN 'window must be an object'; END IF;
      IF jsonb_typeof(v_rule -> 'window' -> 'days') <> 'array' OR jsonb_array_length(v_rule -> 'window' -> 'days') = 0 THEN
        RETURN 'window.days must be a non-empty array';
      END IF;
      FOR v_day IN SELECT * FROM jsonb_array_elements(v_rule -> 'window' -> 'days') LOOP
        IF jsonb_typeof(v_day) <> 'string' OR NOT ((v_day #>> '{}') = ANY (ARRAY['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])) THEN
          RETURN 'window.days has an unknown day';
        END IF;
      END LOOP;
      IF coalesce(v_rule -> 'window' ->> 'from', '') !~ v_time_re
         OR (coalesce(v_rule -> 'window' ->> 'to', '') !~ v_time_re AND (v_rule -> 'window' ->> 'to') IS DISTINCT FROM '24:00') THEN
        RETURN 'window times must be HH:mm';
      END IF;
      IF (v_rule -> 'window' ->> 'from') = (v_rule -> 'window' ->> 'to') THEN
        RETURN 'window.from and window.to must differ';
      END IF;
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.call_routing_validate_target(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.call_routing_validate_config(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.call_routing_validate_target(jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.call_routing_validate_config(jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.call_routing_guard_publish()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_err text;
BEGIN
  IF NEW.published IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.published IS DISTINCT FROM OLD.published) THEN
    v_err := public.call_routing_validate_config(NEW.published);
    IF v_err IS NOT NULL THEN
      RAISE EXCEPTION 'Invalid routing configuration: %', v_err USING ERRCODE = '22023';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.published_version < OLD.published_version THEN
    RAISE EXCEPTION 'published_version cannot decrease' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_call_routing_guard_publish ON public.call_routing_configs;
CREATE TRIGGER trg_call_routing_guard_publish
  BEFORE INSERT OR UPDATE ON public.call_routing_configs
  FOR EACH ROW EXECUTE FUNCTION public.call_routing_guard_publish();

CREATE OR REPLACE FUNCTION public.call_routing_audit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.published_version > 0)
     OR (TG_OP = 'UPDATE' AND NEW.published_version IS DISTINCT FROM OLD.published_version) THEN
    PERFORM public.log_audit_event(NEW.account_owner_id, 'published_call_routing', 'call_routing_configs',
      NEW.account_owner_id::text || ':v' || NEW.published_version::text);
  END IF;
  IF (TG_OP = 'INSERT' AND NEW.live_mode <> 'off')
     OR (TG_OP = 'UPDATE' AND NEW.live_mode IS DISTINCT FROM OLD.live_mode) THEN
    PERFORM public.log_audit_event(NEW.account_owner_id, 'changed_call_routing_live_mode', 'call_routing_configs',
      NEW.account_owner_id::text || ':' || NEW.live_mode);
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_call_routing_audit ON public.call_routing_configs;
CREATE TRIGGER trg_call_routing_audit
  AFTER INSERT OR UPDATE ON public.call_routing_configs
  FOR EACH ROW EXECUTE FUNCTION public.call_routing_audit();
