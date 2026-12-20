/*
# Call Routing — runtime, version history, server-side validation

Why: `call_routing_configs.published` was never read by any live call path and
could be overwritten with arbitrary JSON straight through PostgREST (client-side
`validateConfig` was the only check). There was also no history and no audit.

What this migration adds (additive; no column removed or renamed):
- `call_routing_versions`  append-only history of every publish / rollback.
- generated `user_id` columns (= account_owner_id) on the three tables so erase_user_rows() covers them.
- `call_routing_decisions` what the runtime engine decided per call (shadow + live).
- `call_routing_validate()` server-side validation (structure, enums, limits, E.164,
  references). `call_routing_publish()` / `call_routing_rollback()` are now the ONLY
  way to change `published` (guard trigger blocks direct client writes). Both write
  `audit_log` through `log_audit_event()` and a version row, under a row lock.
- `call_routing_can_manage()` additionally requires `invite_status = 'active'`
  (a pending/revoked member could previously manage routing).
- `territories` write policies now require `can_manage_service_areas()` (Advanced
  Routing: any team member, including technicians, could create/edit/delete).
- Flags `call_routing_runtime` (shadow), `call_routing_live` (act on human transfers) and `call_routing_preai` (also route before the AI answers), all OFF.
- PBX destination type `routing` accepted by pbx_valid_destination().
- `call_routing_purge_decisions()` retention helper (must be scheduled; see runbook).

Requires (already in the project): profiles, team_members(user_id, invite_status,
permissions, custom_role_id, member_phone), custom_roles, audit_log + log_audit_event(),
feature_flags, territories, can_manage_service_areas(), call_routing_configs
(20270501000000_call_routing.sql).

Deploy order: this migration -> edge functions (vapi-webhook) -> web app (publish now
uses the RPC). Between migration and web deploy an OLD web bundle cannot publish
(42501 from the guard) — draft saving keeps working; nothing is lost.

Rollback (manual, in this order):
  DROP TRIGGER IF EXISTS call_routing_guard_published ON call_routing_configs;
  DROP FUNCTION IF EXISTS call_routing_publish(jsonb, integer, timestamptz), call_routing_rollback(integer, integer),
    call_routing_validate(jsonb, uuid), call_routing_validate_target(text, jsonb, text[], uuid),
    call_routing_guard_published(), call_routing_purge_decisions(integer), call_routing_versions_append_only();
  DROP TABLE IF EXISTS call_routing_decisions, call_routing_versions;
  DELETE FROM feature_flags WHERE key IN ('call_routing_runtime','call_routing_live','call_routing_preai');
  (restore the previous call_routing_can_manage() and territories policies from their original migrations)
*/

-- ============================================================
-- 0. Hardened permission gate (adds the active-member check)
-- ============================================================
CREATE OR REPLACE FUNCTION public.call_routing_can_manage()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN ('owner', 'admin'))
    OR EXISTS (
      SELECT 1
      FROM team_members m
      LEFT JOIN custom_roles cr ON cr.id = m.custom_role_id
      WHERE m.user_id = auth.uid()
        AND m.invite_status = 'active'
        AND coalesce(
          (cr.permissions ->> 'can_manage_numbers')::boolean,
          (m.permissions ->> 'can_manage_numbers')::boolean,
          false
        )
    );
$$;

REVOKE ALL ON FUNCTION public.call_routing_can_manage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.call_routing_can_manage() TO authenticated;

-- ============================================================
-- 1. Version history (append-only)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.call_routing_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  config jsonb NOT NULL,
  action text NOT NULL CHECK (action IN ('publish', 'rollback')),
  rolled_back_from integer,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT call_routing_versions_unique UNIQUE (account_owner_id, version),
  CONSTRAINT call_routing_versions_object CHECK (jsonb_typeof(config) = 'object'),
  CONSTRAINT call_routing_versions_size CHECK (pg_column_size(config) < 262144)
);

ALTER TABLE public.call_routing_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "crv_select" ON public.call_routing_versions;
CREATE POLICY "crv_select" ON public.call_routing_versions FOR SELECT TO authenticated
  USING (account_owner_id = public.get_account_owner_id() AND public.call_routing_can_manage());

REVOKE ALL ON public.call_routing_versions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.call_routing_versions TO authenticated;

CREATE OR REPLACE FUNCTION public.call_routing_versions_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Deletion is allowed only for account erasure: the FK cascade from profiles (trigger depth >= 2) or a server-side
  -- caller without an end-user session (erase_user_rows(), retention). An end-user session can never delete or update.
  IF TG_OP = 'DELETE' AND (pg_trigger_depth() >= 2 OR auth.uid() IS NULL) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'call_routing_versions is append-only' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS call_routing_versions_append_only ON public.call_routing_versions;
CREATE TRIGGER call_routing_versions_append_only
  BEFORE UPDATE OR DELETE ON public.call_routing_versions
  FOR EACH ROW EXECUTE FUNCTION public.call_routing_versions_append_only();

-- Backfill: every already-published config becomes its current version (idempotent).
INSERT INTO public.call_routing_versions (account_owner_id, version, config, action, created_by, created_at)
SELECT c.account_owner_id, c.published_version, c.published, 'publish', c.published_by, coalesce(c.published_at, c.updated_at)
FROM public.call_routing_configs c
WHERE c.published IS NOT NULL AND c.published_version > 0
ON CONFLICT (account_owner_id, version) DO NOTHING;

-- Erasure coverage: erase_user_rows() deletes from every public table with a uuid `user_id` column; these tables are keyed
-- by `account_owner_id`, so expose the same value as `user_id` (generated, read-only) to be picked up automatically.
ALTER TABLE public.call_routing_versions ADD COLUMN IF NOT EXISTS user_id uuid GENERATED ALWAYS AS (account_owner_id) STORED;
ALTER TABLE public.call_routing_configs ADD COLUMN IF NOT EXISTS user_id uuid GENERATED ALWAYS AS (account_owner_id) STORED;

-- ============================================================
-- 2. Decision log (written by the edge runtime with the service role only)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.call_routing_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  vapi_call_id text,
  mode text NOT NULL CHECK (mode IN ('shadow', 'live')),
  -- where in the call the flow was consulted: a human-transfer request, before the AI answers, or a PBX line destination
  stage text NOT NULL DEFAULT 'transfer' CHECK (stage IN ('transfer', 'pre_ai', 'pbx')),
  config_version integer NOT NULL DEFAULT 0,
  matched_rule_id text,
  decision_kind text NOT NULL CHECK (decision_kind IN ('ai', 'member', 'department', 'phone', 'voicemail', 'none')),
  legacy_source text NOT NULL CHECK (legacy_source IN ('emergency', 'human_request', 'forwarding', 'none')),
  applied boolean NOT NULL DEFAULT false,
  agrees boolean NOT NULL DEFAULT false,
  destination_last4 text CHECK (destination_last4 IS NULL OR destination_last4 ~ '^[0-9]{1,4}$'),
  latency_ms integer CHECK (latency_ms IS NULL OR latency_ms >= 0),
  error_code text CHECK (error_code IS NULL OR char_length(error_code) <= 40),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.call_routing_decisions ADD COLUMN IF NOT EXISTS user_id uuid GENERATED ALWAYS AS (account_owner_id) STORED;

CREATE INDEX IF NOT EXISTS idx_call_routing_decisions_owner_created
  ON public.call_routing_decisions (account_owner_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_call_routing_decisions_call_mode
  ON public.call_routing_decisions (account_owner_id, vapi_call_id, mode, stage);  -- NULL call ids stay distinct; no WHERE so PostgREST on_conflict can infer it

ALTER TABLE public.call_routing_decisions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "crd_select" ON public.call_routing_decisions;
CREATE POLICY "crd_select" ON public.call_routing_decisions FOR SELECT TO authenticated
  USING (account_owner_id = public.get_account_owner_id() AND public.call_routing_can_manage());

REVOKE ALL ON public.call_routing_decisions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.call_routing_decisions TO authenticated;

CREATE OR REPLACE FUNCTION public.call_routing_purge_decisions(p_days integer DEFAULT 90)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted integer;
BEGIN
  IF p_days IS NULL OR p_days < 7 THEN
    RAISE EXCEPTION 'retention must be at least 7 days' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.call_routing_decisions WHERE created_at < now() - make_interval(days => p_days);
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.call_routing_purge_decisions(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.call_routing_purge_decisions(integer) TO service_role;

-- ============================================================
-- 3. Server-side validation (mirrors src/lib/callRouting.ts validateConfig errors)
-- ============================================================
CREATE OR REPLACE FUNCTION public.call_routing_validate_target(p_label text, p_t jsonb, p_dept_ids text[], p_owner uuid)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_kind text;
  v_ring numeric;
  v_member text;
BEGIN
  IF p_t IS NULL OR coalesce(jsonb_typeof(p_t), 'null') <> 'object' THEN
    RETURN ARRAY[p_label || ': target is missing'];
  END IF;
  v_kind := p_t ->> 'kind';
  IF v_kind IS NULL OR v_kind NOT IN ('ai', 'member', 'department', 'phone', 'voicemail') THEN
    RETURN ARRAY[p_label || ': unknown target kind'];
  END IF;

  IF v_kind IN ('member', 'department', 'phone') THEN
    IF coalesce(jsonb_typeof(p_t -> 'ringSeconds'), 'null') <> 'number' THEN
      RETURN ARRAY[p_label || ': ring time must be 5-60 seconds'];
    END IF;
    v_ring := (p_t ->> 'ringSeconds')::numeric;
    IF v_ring < 5 OR v_ring > 60 THEN
      RETURN ARRAY[p_label || ': ring time must be 5-60 seconds'];
    END IF;
  END IF;

  IF v_kind = 'phone' THEN
    IF coalesce(p_t ->> 'phone', '') !~ '^\+[1-9][0-9]{7,14}$' THEN
      RETURN ARRAY[p_label || ': phone number must be E.164'];
    END IF;
  ELSIF v_kind = 'member' THEN
    v_member := p_t ->> 'memberId';
    IF v_member IS NULL OR v_member !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR NOT EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.id = v_member::uuid AND tm.account_owner_id = p_owner) THEN
      RETURN ARRAY[p_label || ': team member does not exist in this account'];
    END IF;
  ELSIF v_kind = 'department' THEN
    IF (p_t ->> 'departmentId') IS NULL OR NOT ((p_t ->> 'departmentId') = ANY (p_dept_ids)) THEN
      RETURN ARRAY[p_label || ': department does not exist'];
    END IF;
  END IF;
  RETURN '{}';
END;
$$;

REVOKE ALL ON FUNCTION public.call_routing_validate_target(text, jsonb, text[], uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.call_routing_validate(p_config jsonb, p_owner uuid)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_errs text[] := '{}';
  v_tz text;
  v_dept jsonb;
  v_rule jsonb;
  v_ids text[] := '{}';
  v_names text[] := '{}';
  v_rule_ids text[] := '{}';
  v_name text;
  v_idx integer;
  v_label text;
  v_kind text;
  v_enabled boolean;
  v_vm jsonb;
BEGIN
  IF p_config IS NULL OR coalesce(jsonb_typeof(p_config), 'null') <> 'object' THEN
    RETURN ARRAY['configuration must be an object'];
  END IF;
  IF (p_config ->> 'schemaVersion') IS DISTINCT FROM '1' THEN
    v_errs := array_append(v_errs, 'schemaVersion must be 1');
  END IF;

  -- time zone
  v_tz := p_config ->> 'timezone';
  IF v_tz IS NULL OR char_length(v_tz) > 64 OR v_tz !~ '^([A-Za-z_]+(/[A-Za-z0-9_+-]+){0,2}|UTC)$' THEN
    v_errs := array_append(v_errs, 'time zone is not valid');
  ELSE
    BEGIN
      PERFORM now() AT TIME ZONE v_tz;
    EXCEPTION WHEN OTHERS THEN
      v_errs := array_append(v_errs, 'time zone is not valid');
    END;
  END IF;

  -- departments
  IF coalesce(jsonb_typeof(p_config -> 'departments'), 'null') <> 'array' THEN
    v_errs := array_append(v_errs, 'departments must be an array');
  ELSIF jsonb_array_length(p_config -> 'departments') > 15 THEN
    v_errs := array_append(v_errs, 'at most 15 departments');
  ELSE
    FOR v_dept IN SELECT value FROM jsonb_array_elements(p_config -> 'departments') LOOP
      IF coalesce(jsonb_typeof(v_dept), 'null') <> 'object' THEN
        v_errs := array_append(v_errs, 'department entry must be an object');
        CONTINUE;
      END IF;
      v_name := lower(btrim(coalesce(v_dept ->> 'name', '')));
      IF v_name = '' OR char_length(v_dept ->> 'name') > 60 THEN
        v_errs := array_append(v_errs, 'every department needs a name (max 60 characters)');
      ELSIF v_name = ANY (v_names) THEN
        v_errs := array_append(v_errs, 'department names must be unique');
      END IF;
      v_names := v_names || v_name;
      IF coalesce(v_dept ->> 'id', '') = '' OR char_length(v_dept ->> 'id') > 64 THEN
        v_errs := array_append(v_errs, 'every department needs an id (max 64 characters)');
      ELSIF (v_dept ->> 'id') = ANY (v_ids) THEN
        v_errs := array_append(v_errs, 'department ids must be unique');
      ELSE
        v_ids := v_ids || (v_dept ->> 'id');
      END IF;
      IF coalesce(v_dept ->> 'ringStrategy', '') NOT IN ('simultaneous', 'sequential') THEN
        v_errs := array_append(v_errs, 'department ring strategy is invalid');
      END IF;
      IF coalesce(jsonb_typeof(v_dept -> 'memberIds'), 'null') <> 'array' OR jsonb_array_length(v_dept -> 'memberIds') > 50 THEN
        v_errs := array_append(v_errs, 'department members must be a list of at most 50');
      END IF;
    END LOOP;
  END IF;

  -- rules
  IF coalesce(jsonb_typeof(p_config -> 'rules'), 'null') <> 'array' THEN
    v_errs := array_append(v_errs, 'rules must be an array');
  ELSIF jsonb_array_length(p_config -> 'rules') > 30 THEN
    v_errs := array_append(v_errs, 'a flow can have at most 30 rules');
  ELSE
    v_idx := 0;
    FOR v_rule IN SELECT value FROM jsonb_array_elements(p_config -> 'rules') LOOP
      v_idx := v_idx + 1;
      IF coalesce(jsonb_typeof(v_rule), 'null') <> 'object' THEN
        v_errs := v_errs || format('rule %s must be an object', v_idx);
        CONTINUE;
      END IF;
      v_label := coalesce(nullif(btrim(v_rule ->> 'name'), ''), format('Rule %s', v_idx));
      v_kind := v_rule ->> 'kind';
      IF v_kind IS NULL OR v_kind NOT IN ('emergency', 'holiday', 'hours', 'language', 'department') THEN
        v_errs := v_errs || format('%s: unknown rule kind', v_label);
        CONTINUE;
      END IF;
      IF nullif(btrim(coalesce(v_rule ->> 'name', '')), '') IS NULL OR char_length(v_rule ->> 'name') > 80 THEN
        v_errs := v_errs || format('rule %s needs a name (max 80 characters)', v_idx);
      END IF;
      IF coalesce(v_rule ->> 'id', '') = '' OR char_length(v_rule ->> 'id') > 64 THEN
        v_errs := v_errs || format('%s: rule id is missing', v_label);
      ELSIF (v_rule ->> 'id') = ANY (v_rule_ids) THEN
        v_errs := v_errs || format('%s: rule id is duplicated', v_label);
      ELSE
        v_rule_ids := v_rule_ids || (v_rule ->> 'id');
      END IF;
      IF v_rule ? 'enabled' AND coalesce(jsonb_typeof(v_rule -> 'enabled'), 'null') <> 'boolean' THEN
        v_errs := v_errs || format('%s: enabled must be true or false', v_label);
      END IF;
      v_enabled := coalesce((v_rule ->> 'enabled')::boolean, true);
      IF NOT v_enabled THEN
        CONTINUE;
      END IF;
      IF v_kind = 'language' AND (coalesce(jsonb_typeof(v_rule -> 'languages'), 'null') <> 'array'
         OR jsonb_array_length(v_rule -> 'languages') = 0 OR jsonb_array_length(v_rule -> 'languages') > 20) THEN
        v_errs := v_errs || format('%s: pick 1-20 languages', v_label);
      END IF;
      IF v_kind = 'department' AND ((v_rule ->> 'departmentId') IS NULL OR NOT ((v_rule ->> 'departmentId') = ANY (v_ids))) THEN
        v_errs := v_errs || format('%s: choose a department', v_label);
      END IF;
      IF v_kind = 'hours' AND coalesce(v_rule ->> 'hoursState', '') NOT IN ('open', 'closed') THEN
        v_errs := v_errs || format('%s: hours state must be open or closed', v_label);
      END IF;
      v_errs := v_errs || public.call_routing_validate_target(v_label, v_rule -> 'target', v_ids, p_owner);
      IF v_rule ? 'overflow' AND coalesce(jsonb_typeof(v_rule -> 'overflow'), 'null') <> 'null' THEN
        v_errs := v_errs || public.call_routing_validate_target(v_label || ' (overflow)', v_rule -> 'overflow', v_ids, p_owner);
      END IF;
    END LOOP;
  END IF;

  v_errs := v_errs || public.call_routing_validate_target('Fallback', p_config -> 'fallback', v_ids, p_owner);

  -- voicemail
  v_vm := p_config -> 'voicemail';
  IF coalesce(jsonb_typeof(v_vm), 'null') <> 'object' THEN
    v_errs := array_append(v_errs, 'voicemail settings are missing');
  ELSE
    IF coalesce(jsonb_typeof(v_vm -> 'greeting'), 'null') <> 'string' OR char_length(v_vm ->> 'greeting') > 500 THEN
      v_errs := array_append(v_errs, 'voicemail greeting must be text of at most 500 characters');
    END IF;
    IF v_vm ? 'transcribe' AND coalesce(jsonb_typeof(v_vm -> 'transcribe'), 'null') <> 'boolean' THEN
      v_errs := array_append(v_errs, 'voicemail transcribe must be true or false');
    END IF;
  END IF;

  RETURN v_errs[1:20];
END;
$$;

REVOKE ALL ON FUNCTION public.call_routing_validate(jsonb, uuid) FROM PUBLIC, anon, authenticated;

-- ============================================================
-- 4. Guard: `published*` can only change inside the RPCs below
-- ============================================================
CREATE OR REPLACE FUNCTION public.call_routing_guard_published()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- service role / migrations have no end-user id; the RPCs set a transaction-local marker.
  IF auth.uid() IS NULL OR current_setting('vireek.call_routing_rpc', true) = '1' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.published IS NOT NULL OR NEW.published_version <> 0 OR NEW.published_at IS NOT NULL OR NEW.published_by IS NOT NULL THEN
      RAISE EXCEPTION 'published routing can only be changed with call_routing_publish()' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.published IS DISTINCT FROM OLD.published
     OR NEW.published_version IS DISTINCT FROM OLD.published_version
     OR NEW.published_at IS DISTINCT FROM OLD.published_at
     OR NEW.published_by IS DISTINCT FROM OLD.published_by THEN
    RAISE EXCEPTION 'published routing can only be changed with call_routing_publish()' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS call_routing_guard_published ON public.call_routing_configs;
CREATE TRIGGER call_routing_guard_published
  BEFORE INSERT OR UPDATE ON public.call_routing_configs
  FOR EACH ROW EXECUTE FUNCTION public.call_routing_guard_published();

-- ============================================================
-- 5. Publish / rollback RPCs
-- ============================================================
CREATE OR REPLACE FUNCTION public.call_routing_publish(
  p_config jsonb,
  p_expected_version integer,
  p_expected_updated_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
  v_row public.call_routing_configs%ROWTYPE;
  v_errs text[];
  v_new integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '28000';
  END IF;
  v_owner := public.get_account_owner_id();
  IF v_owner IS NULL OR NOT public.call_routing_can_manage() THEN
    RAISE EXCEPTION 'not allowed to manage call routing' USING ERRCODE = '42501';
  END IF;
  IF p_expected_version IS NULL OR p_expected_version < 0 THEN
    RAISE EXCEPTION 'expected version is required' USING ERRCODE = '22023';
  END IF;

  v_errs := public.call_routing_validate(p_config, v_owner);
  IF array_length(v_errs, 1) > 0 THEN
    RAISE EXCEPTION 'call_routing_invalid: %', array_to_string(v_errs, '; ') USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('vireek.call_routing_rpc', '1', true);

  SELECT * INTO v_row FROM public.call_routing_configs WHERE account_owner_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN
    IF p_expected_version <> 0 THEN
      RAISE EXCEPTION 'call_routing_conflict' USING ERRCODE = '40001';
    END IF;
    INSERT INTO public.call_routing_configs (account_owner_id, draft, published, published_version, published_at, published_by, updated_by)
    VALUES (v_owner, p_config, p_config, 1, now(), auth.uid(), auth.uid())
    RETURNING * INTO v_row;
    v_new := 1;
  ELSE
    IF v_row.published_version <> p_expected_version
       OR (p_expected_updated_at IS NOT NULL AND v_row.updated_at <> p_expected_updated_at) THEN
      RAISE EXCEPTION 'call_routing_conflict' USING ERRCODE = '40001';
    END IF;
    v_new := v_row.published_version + 1;
    UPDATE public.call_routing_configs
       SET draft = p_config, published = p_config, published_version = v_new,
           published_at = now(), published_by = auth.uid(), updated_by = auth.uid()
     WHERE account_owner_id = v_owner
     RETURNING * INTO v_row;
  END IF;
  -- the marker only authorises the writes above; never let it leak to later statements of the same transaction
  PERFORM set_config('vireek.call_routing_rpc', '', true);

  INSERT INTO public.call_routing_versions (account_owner_id, version, config, action, created_by)
  VALUES (v_owner, v_new, p_config, 'publish', auth.uid());

  PERFORM public.log_audit_event(v_owner, 'call_routing.publish', 'call_routing_configs', v_new::text);

  RETURN jsonb_build_object(
    'published_version', v_row.published_version,
    'published_at', v_row.published_at,
    'updated_at', v_row.updated_at,
    'draft', v_row.draft,
    'published', v_row.published
  );
END;
$$;

REVOKE ALL ON FUNCTION public.call_routing_publish(jsonb, integer, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.call_routing_publish(jsonb, integer, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.call_routing_rollback(p_target_version integer, p_expected_version integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
  v_row public.call_routing_configs%ROWTYPE;
  v_cfg jsonb;
  v_errs text[];
  v_new integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '28000';
  END IF;
  v_owner := public.get_account_owner_id();
  IF v_owner IS NULL OR NOT public.call_routing_can_manage() THEN
    RAISE EXCEPTION 'not allowed to manage call routing' USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('vireek.call_routing_rpc', '1', true);

  SELECT * INTO v_row FROM public.call_routing_configs WHERE account_owner_id = v_owner FOR UPDATE;
  IF NOT FOUND OR v_row.published_version <> p_expected_version THEN
    RAISE EXCEPTION 'call_routing_conflict' USING ERRCODE = '40001';
  END IF;
  IF p_target_version IS NULL OR p_target_version = v_row.published_version THEN
    RAISE EXCEPTION 'choose an earlier version' USING ERRCODE = '22023';
  END IF;

  SELECT config INTO v_cfg FROM public.call_routing_versions
   WHERE account_owner_id = v_owner AND version = p_target_version;
  IF v_cfg IS NULL THEN
    RAISE EXCEPTION 'version not found' USING ERRCODE = 'P0002';
  END IF;

  -- The team may have changed since that version was live: re-validate against today's data.
  v_errs := public.call_routing_validate(v_cfg, v_owner);
  IF array_length(v_errs, 1) > 0 THEN
    RAISE EXCEPTION 'call_routing_invalid: %', array_to_string(v_errs, '; ') USING ERRCODE = '22023';
  END IF;

  v_new := v_row.published_version + 1;
  UPDATE public.call_routing_configs
     SET draft = v_cfg, published = v_cfg, published_version = v_new,
         published_at = now(), published_by = auth.uid(), updated_by = auth.uid()
   WHERE account_owner_id = v_owner
   RETURNING * INTO v_row;
  PERFORM set_config('vireek.call_routing_rpc', '', true);

  INSERT INTO public.call_routing_versions (account_owner_id, version, config, action, rolled_back_from, created_by)
  VALUES (v_owner, v_new, v_cfg, 'rollback', p_target_version, auth.uid());

  PERFORM public.log_audit_event(v_owner, 'call_routing.rollback', 'call_routing_configs', v_new::text);

  RETURN jsonb_build_object(
    'published_version', v_row.published_version,
    'published_at', v_row.published_at,
    'updated_at', v_row.updated_at,
    'draft', v_row.draft,
    'published', v_row.published
  );
END;
$$;

REVOKE ALL ON FUNCTION public.call_routing_rollback(integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.call_routing_rollback(integer, integer) TO authenticated;

-- ============================================================
-- 6. Feature flags (both OFF; shadow first, then live)
-- ============================================================
INSERT INTO public.feature_flags (key, name, description, enabled, rollout_pct)
SELECT 'call_routing_runtime', 'Call routing: shadow evaluation',
       'Evaluates the published call-routing flow on human-transfer requests and logs the decision. No effect on calls.', false, 0
WHERE NOT EXISTS (SELECT 1 FROM public.feature_flags WHERE key = 'call_routing_runtime');

INSERT INTO public.feature_flags (key, name, description, enabled, rollout_pct)
SELECT 'call_routing_live', 'Call routing: live',
       'Lets the published call-routing flow choose the human transfer destination. Requires call_routing_runtime. Kill switch: turn off.', false, 0
WHERE NOT EXISTS (SELECT 1 FROM public.feature_flags WHERE key = 'call_routing_live');

INSERT INTO public.feature_flags (key, name, description, enabled, rollout_pct)
SELECT 'call_routing_preai', 'Call routing: before the AI answers',
       'With call_routing_runtime + call_routing_live also on, the published flow may forward an inbound call to a person before the AI receptionist answers (Vapi assistant-request destination).', false, 0
WHERE NOT EXISTS (SELECT 1 FROM public.feature_flags WHERE key = 'call_routing_preai');

-- ============================================================
-- 6b. PBX lines: new destination type 'routing' = "follow the account's published call-routing flow"
--     (latest definition from 20280301000000_pbx_ivr_auto_attendant.sql plus 'routing'; same signature, so the
--     existing CHECK constraints pick it up without being re-created).
-- ============================================================
CREATE OR REPLACE FUNCTION public.pbx_valid_destination(d jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT d IS NULL OR (
    jsonb_typeof(d) = 'object'
    AND d ->> 'type' IN ('extension', 'ring_group', 'queue', 'voicemail', 'ai', 'external', 'hangup', 'ivr', 'routing')
    AND (d ->> 'type' NOT IN ('extension', 'ring_group', 'queue') OR (d ->> 'id') ~* '^[0-9a-f-]{36}$')
    AND (d ->> 'type' <> 'external' OR (d ->> 'number') ~ '^\+[1-9][0-9]{7,14}$')
    AND (d ->> 'type' <> 'ivr' OR COALESCE((d ->> 'id') ~* '^[0-9a-f-]{36}$', false))
  );
$$;

-- ============================================================
-- 7. Advanced Routing: territories writes need the service-area permission
-- ============================================================
DROP POLICY IF EXISTS "insert_own_territories" ON public.territories;
CREATE POLICY "insert_own_territories" ON public.territories
  FOR INSERT TO authenticated
  WITH CHECK (user_id = public.get_account_owner_id() AND public.can_manage_service_areas());

DROP POLICY IF EXISTS "update_own_territories" ON public.territories;
CREATE POLICY "update_own_territories" ON public.territories
  FOR UPDATE TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.can_manage_service_areas())
  WITH CHECK (user_id = public.get_account_owner_id() AND public.can_manage_service_areas());

DROP POLICY IF EXISTS "delete_own_territories" ON public.territories;
CREATE POLICY "delete_own_territories" ON public.territories
  FOR DELETE TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.can_manage_service_areas());
