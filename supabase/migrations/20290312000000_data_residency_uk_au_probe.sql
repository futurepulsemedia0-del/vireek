/*
  # Data residency: UK + AU regions, region-write guard, enforcement probe (gap E8, ADR-0001 phase 1)

  ## Why
  * data_regions / data_plane_identity / sealed_inventory / sla_incidents only accepted us|eu|ca, so UK and
    AU customers could not even be represented.
  * data_regions.enforced_at was documented as "set by staff after the enforcement probe" but no probe
    existed, so any staff user could flip it by hand.
  * The control-plane inventory (sealed_inventory) had no region guard of its own; only the plane-local
    tables (sealed_values / sealed_objects) did.

  ## What this migration does
  1. Widens the region CHECKs to us | eu | uk | ca | au (constraint names are looked up, not assumed).
  2. Seeds uk and au as NOT available and NOT enforced. Nothing becomes selectable by this migration.
  3. residency_write_decision()  pure rule: may a tenant's regulated data be written to region X?
     assert_region_write_allowed() raises 42501 when it may not.
  4. trg_sealed_inventory_region  applies that rule to the control-plane inventory too.
  5. data_residency_probe()       read-only, reports per region 'enforced' or 'not_enforced' + blocking reasons.
     record_region_probe()        service role only; stores a probe result (remote evidence from the edge
                                  function `region-probe`).
  6. trg_data_regions_enforce_requires_probe  enforced_at can only be set while a passing probe is <= 24h old.
  7. Fixes sealed_plane_guard(): it read NEW.bucket on sealed_values (a column that table does not have), which
     made EVERY legitimate sealed_values write fail with 42703. Same logic, field access nested per table.
  8. init_data_plane() accepts uk / au and also creates the private `dsar-exports-<region>` bucket
     (used by the DSAR access export, migration 20290312000100).

  ## What this migration does NOT do
  * It does not provision any UK or AU data plane and does not serve UK from the EU plane. ADR-0001 makes
    that conditional on counsel. resolveDataPlane() therefore still fails closed for uk / au.
  * It does not make any region "enforced". That needs a real data plane plus a passing probe.

  Idempotent. Not executed against production by the author: run on a staging copy first.
*/

-- =====================================================================
-- 1. WIDEN REGION CHECKS
-- =====================================================================

DO $$
DECLARE
  spec record;
  con record;
  v_has_new boolean;
BEGIN
  FOR spec IN
    SELECT * FROM (VALUES
      ('data_regions',        'code',   'data_regions_code_check',            $q$code IN ('us', 'eu', 'uk', 'ca', 'au')$q$),
      ('data_plane_identity', 'region', 'data_plane_identity_region_check',   $q$region IN ('us', 'eu', 'uk', 'ca', 'au')$q$),
      ('sealed_inventory',    'region', 'sealed_inventory_region_check',      $q$region IN ('us', 'eu', 'uk', 'ca', 'au')$q$),
      ('sla_incidents',       'scope',  'sla_incidents_scope_check',          $q$scope IN ('all', 'us', 'eu', 'uk', 'ca', 'au')$q$)
    ) AS t(tbl, col, new_name, expr)
  LOOP
    IF to_regclass('public.' || spec.tbl) IS NULL THEN
      CONTINUE;
    END IF;

    v_has_new := false;
    FOR con IN
      SELECT c.conname, pg_get_constraintdef(c.oid) AS def
        FROM pg_constraint c
       WHERE c.conrelid = ('public.' || spec.tbl)::regclass
         AND c.contype = 'c'
         AND pg_get_constraintdef(c.oid) ~ ('\m' || spec.col || '\M')
         AND pg_get_constraintdef(c.oid) ~ '''eu'''
    LOOP
      IF con.def ~ '''uk''' AND con.def ~ '''au''' THEN
        v_has_new := true;                     -- already widened (re-run)
      ELSE
        EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', spec.tbl, con.conname);
      END IF;
    END LOOP;

    IF NOT v_has_new THEN
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%s)', spec.tbl, spec.new_name, spec.expr);
    END IF;
  END LOOP;
END $$;

INSERT INTO public.data_regions (code, label, is_available, provisioned_at) VALUES
  ('uk', 'United Kingdom', false, NULL),
  ('au', 'Australia',      false, NULL)
ON CONFLICT (code) DO NOTHING;

-- =====================================================================
-- 2. WRITE RULE (pure) + ASSERTION
-- =====================================================================

-- A tenant that is not pinned has nothing to enforce (same semantics as sealed_plane_guard).
-- A pinned tenant may write only to its own region, or to the target of an APPROVED region change
-- (data is being moved there on purpose).
CREATE OR REPLACE FUNCTION public.residency_write_decision(
  p_tenant_region text,
  p_target_region text,
  p_approved_change_to text DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT p_target_region IS NOT NULL
     AND (
          p_tenant_region IS NULL
       OR p_tenant_region = p_target_region
       OR (p_approved_change_to IS NOT NULL AND p_approved_change_to = p_target_region)
     );
$$;

CREATE OR REPLACE FUNCTION public.assert_region_write_allowed(p_user uuid, p_target_region text)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tenant text;
  v_approved text;
BEGIN
  IF p_user IS NULL THEN
    RAISE EXCEPTION 'assert_region_write_allowed: user is required' USING ERRCODE = '22023';
  END IF;
  IF p_target_region IS NULL OR NOT EXISTS (SELECT 1 FROM public.data_regions WHERE code = p_target_region) THEN
    RAISE EXCEPTION 'Unknown region %', COALESCE(p_target_region, '(null)') USING ERRCODE = '22023';
  END IF;

  SELECT region INTO v_tenant FROM public.tenant_residency WHERE user_id = p_user;
  -- residency_change_one_open_idx guarantees at most one open request per tenant.
  SELECT to_region INTO v_approved
    FROM public.residency_change_requests
   WHERE user_id = p_user AND status = 'approved'
   LIMIT 1;

  IF NOT public.residency_write_decision(v_tenant, p_target_region, v_approved) THEN
    RAISE EXCEPTION 'Residency violation: tenant is pinned to % and may not write regulated data to %', v_tenant, p_target_region
      USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_region_write_allowed(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assert_region_write_allowed(uuid, text) TO service_role;

-- Control-plane inventory: WHAT is sealed WHERE. A row claiming a region the tenant is not pinned to is refused.
CREATE OR REPLACE FUNCTION public.sealed_inventory_region_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.assert_region_write_allowed(NEW.user_id, NEW.region);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sealed_inventory_region ON public.sealed_inventory;
CREATE TRIGGER trg_sealed_inventory_region
  BEFORE INSERT OR UPDATE OF region ON public.sealed_inventory
  FOR EACH ROW EXECUTE FUNCTION public.sealed_inventory_region_guard();

-- =====================================================================
-- 2b. FIX sealed_plane_guard (NEW.bucket does not exist on sealed_values)
-- =====================================================================
-- Verified by executing the original: a legitimate write (tenant not pinned elsewhere) died with
-- 'record "new" has no field "bucket"' because PL/pgSQL does not short-circuit the AND. The residency
-- logic below is unchanged; only the bucket check is nested so it runs for sealed_objects alone.
CREATE OR REPLACE FUNCTION public.sealed_plane_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plane text := public.plane_region();
  v_tenant text;
BEGIN
  SELECT region INTO v_tenant FROM public.tenant_residency WHERE user_id = NEW.user_id;
  IF v_tenant IS NOT NULL AND v_tenant <> v_plane
     AND NOT EXISTS (SELECT 1 FROM public.residency_change_requests
                      WHERE user_id = NEW.user_id AND status = 'approved' AND to_region = v_plane) THEN
    RAISE EXCEPTION 'Residency violation: tenant is pinned to % but this data plane is %', v_tenant, v_plane
      USING ERRCODE = '42501';
  END IF;
  NEW.region := v_plane;
  IF TG_TABLE_NAME = 'sealed_objects' THEN
    IF NEW.bucket <> 'recordings-' || v_plane THEN
      RAISE EXCEPTION 'Residency violation: bucket % is not this plane''s bucket', NEW.bucket USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- =====================================================================
-- 3. ENFORCEMENT PROBE
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.data_region_probes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region text NOT NULL REFERENCES public.data_regions (code),
  verdict text NOT NULL CHECK (verdict IN ('enforced', 'not_enforced')),
  checks jsonb NOT NULL,
  blocking text[] NOT NULL DEFAULT '{}',
  checked_by uuid,
  checked_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT data_region_probes_blocking_consistent CHECK ((verdict = 'enforced') = (cardinality(blocking) = 0))
);
CREATE INDEX IF NOT EXISTS data_region_probes_region_idx ON public.data_region_probes (region, checked_at DESC);

ALTER TABLE public.data_region_probes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff_select_data_region_probes" ON public.data_region_probes;
CREATE POLICY "staff_select_data_region_probes" ON public.data_region_probes FOR SELECT TO authenticated
  USING (public.is_vireek_staff(auth.uid()));
-- No INSERT/UPDATE/DELETE policy: rows are written only by record_region_probe() (service role).

-- Internal evaluator. `p_remote` is evidence gathered by the region-probe edge function from the region's own
-- data plane: {"reachable":bool,"plane_region":text,"recordings_bucket":bool,"exports_bucket":bool}.
-- Never exposed to API roles.
CREATE OR REPLACE FUNCTION public._residency_evaluate(p_region text, p_remote jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.data_regions%ROWTYPE;
  v_checks jsonb := '{}'::jsonb;
  v_blocking text[] := '{}';
  v_missing text[];
  v_local text;
  v_plane_ok boolean := false;
  v_plane_note text;
  v_have_storage boolean := to_regclass('storage.buckets') IS NOT NULL;
  v_rec boolean := false;
  v_exp boolean := false;
BEGIN
  SELECT * INTO v_row FROM public.data_regions WHERE code = p_region;

  -- 1/2: registered and marked available by staff
  v_checks := v_checks || jsonb_build_object('region_registered', FOUND);
  IF NOT FOUND THEN v_blocking := array_append(v_blocking, 'region_registered'); END IF;

  v_checks := v_checks || jsonb_build_object('region_available', COALESCE(v_row.is_available, false));
  IF NOT COALESCE(v_row.is_available, false) THEN v_blocking := array_append(v_blocking, 'region_available'); END IF;

  -- 3: every guard trigger exists and is enabled
  SELECT array_agg(req.t ORDER BY req.t) INTO v_missing
    FROM (VALUES
      ('tenant_residency:trg_tenant_residency_guard'),
      ('tenant_residency:trg_tenant_residency_enforced'),
      ('residency_change_requests:trg_residency_change_before_insert'),
      ('residency_change_requests:trg_residency_change_enforced'),
      ('sealed_values:trg_sealed_values_plane'),
      ('sealed_objects:trg_sealed_objects_plane'),
      ('sealed_inventory:trg_sealed_inventory_region')
    ) AS req(t)
   WHERE NOT EXISTS (
     SELECT 1
       FROM pg_trigger g
       JOIN pg_class c ON c.oid = g.tgrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND NOT g.tgisinternal
        AND g.tgenabled IN ('O', 'A')
        AND c.relname = split_part(req.t, ':', 1)
        AND g.tgname = split_part(req.t, ':', 2)
   );
  v_checks := v_checks || jsonb_build_object('guards_installed', v_missing IS NULL);
  IF v_missing IS NOT NULL THEN
    v_blocking := array_append(v_blocking, 'guards_installed');
    v_checks := v_checks || jsonb_build_object('guards_missing', to_jsonb(v_missing));
  END IF;

  -- 4: the decision rule behaves as specified (cheap truth table, catches a tampered function)
  v_checks := v_checks || jsonb_build_object('write_rule_correct',
        public.residency_write_decision('eu', 'us', NULL) = false
    AND public.residency_write_decision('eu', 'eu', NULL) = true
    AND public.residency_write_decision('eu', 'us', 'us') = true
    AND public.residency_write_decision(NULL, 'us', NULL) = true
    AND public.residency_write_decision('eu', NULL, NULL) = false);
  IF NOT (v_checks ->> 'write_rule_correct')::boolean THEN v_blocking := array_append(v_blocking, 'write_rule_correct'); END IF;

  -- 5: the data plane for this region
  v_local := public.plane_region();
  IF v_local = p_region THEN
    -- This database IS that region's plane: check its buckets directly.
    IF v_have_storage THEN
      SELECT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'recordings-' || p_region AND NOT public) INTO v_rec;
      SELECT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'dsar-exports-' || p_region AND NOT public) INTO v_exp;
    END IF;
    v_plane_ok := v_rec AND v_exp;
    v_plane_note := 'local plane';
    v_checks := v_checks || jsonb_build_object('data_plane', jsonb_build_object(
      'source', 'local', 'plane_region', v_local, 'recordings_bucket_private', v_rec, 'exports_bucket_private', v_exp));
  ELSIF p_remote IS NULL THEN
    v_plane_note := 'not checked: run the region-probe function';
    v_checks := v_checks || jsonb_build_object('data_plane', jsonb_build_object('source', 'none', 'status', 'not_checked'));
  ELSE
    v_plane_ok := COALESCE((p_remote ->> 'reachable')::boolean, false)
              AND (p_remote ->> 'plane_region') IS NOT DISTINCT FROM p_region
              AND COALESCE((p_remote ->> 'recordings_bucket')::boolean, false)
              AND COALESCE((p_remote ->> 'exports_bucket')::boolean, false);
    v_plane_note := 'remote plane';
    v_checks := v_checks || jsonb_build_object('data_plane', jsonb_build_object(
      'source', 'remote',
      'reachable', COALESCE((p_remote ->> 'reachable')::boolean, false),
      'plane_region', p_remote ->> 'plane_region',
      'recordings_bucket', COALESCE((p_remote ->> 'recordings_bucket')::boolean, false),
      'exports_bucket', COALESCE((p_remote ->> 'exports_bucket')::boolean, false)));
  END IF;
  IF NOT v_plane_ok THEN v_blocking := array_append(v_blocking, 'data_plane'); END IF;

  RETURN jsonb_build_object(
    'region', p_region,
    'verdict', CASE WHEN cardinality(v_blocking) = 0 THEN 'enforced' ELSE 'not_enforced' END,
    'blocking', to_jsonb(v_blocking),
    'checks', v_checks,
    'plane_note', v_plane_note,
    'currently_marked_enforced', v_row.enforced_at IS NOT NULL,
    'checked_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public._residency_evaluate(text, jsonb) FROM PUBLIC, anon, authenticated;

-- Read-only report for staff / service role. Never writes. Regions whose plane lives in another project can only
-- reach 'enforced' through record_region_probe() with remote evidence, so they report 'not_enforced' here.
CREATE OR REPLACE FUNCTION public.data_residency_probe(p_region text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_out jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND NOT COALESCE(public.is_vireek_staff(auth.uid()), false) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(public._residency_evaluate(r.code, NULL) ORDER BY r.code), '[]'::jsonb)
    INTO v_out
    FROM public.data_regions r
   WHERE p_region IS NULL OR r.code = p_region;

  RETURN jsonb_build_object('regions', v_out);
END;
$$;

REVOKE ALL ON FUNCTION public.data_residency_probe(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.data_residency_probe(text) TO authenticated, service_role;

-- Stores a probe result. Service role only (the region-probe edge function calls it after verifying staff).
CREATE OR REPLACE FUNCTION public.record_region_probe(p_region text, p_remote jsonb, p_checked_by uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_res jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.data_regions WHERE code = p_region) THEN
    RAISE EXCEPTION 'Unknown region %', COALESCE(p_region, '(null)') USING ERRCODE = '22023';
  END IF;

  v_res := public._residency_evaluate(p_region, p_remote);

  INSERT INTO public.data_region_probes (region, verdict, checks, blocking, checked_by)
  VALUES (
    p_region,
    v_res ->> 'verdict',
    v_res -> 'checks',
    COALESCE(ARRAY(SELECT jsonb_array_elements_text(v_res -> 'blocking')), '{}'),
    p_checked_by
  );
  RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION public.record_region_probe(text, jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_region_probe(text, jsonb, uuid) TO service_role;

-- enforced_at may only be set while a passing probe is fresh. Clearing it is always allowed.
CREATE OR REPLACE FUNCTION public.data_region_enforce_requires_probe()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.enforced_at IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.enforced_at IS NULL) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.data_region_probes
       WHERE region = NEW.code AND verdict = 'enforced' AND checked_at > now() - interval '24 hours'
    ) THEN
      RAISE EXCEPTION 'Region % cannot be marked enforced: no passing probe in the last 24 hours (run the region-probe function).', NEW.code
        USING ERRCODE = '22023';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_data_regions_enforce_requires_probe ON public.data_regions;
CREATE TRIGGER trg_data_regions_enforce_requires_probe
  BEFORE INSERT OR UPDATE OF enforced_at ON public.data_regions
  FOR EACH ROW EXECUTE FUNCTION public.data_region_enforce_requires_probe();

COMMENT ON COLUMN public.data_regions.enforced_at IS
  'Set by staff only after a passing data_region_probes row (verdict = enforced) newer than 24h exists; the trigger trg_data_regions_enforce_requires_probe checks it. NULL = not enforced; UI must not offer the region.';

-- =====================================================================
-- 4. init_data_plane: uk / au + the DSAR export bucket
-- =====================================================================

CREATE OR REPLACE FUNCTION public.init_data_plane(p_region text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_region NOT IN ('us', 'eu', 'uk', 'ca', 'au') THEN
    RAISE EXCEPTION 'Unknown region %', p_region USING ERRCODE = '22023';
  END IF;
  UPDATE public.data_plane_identity SET region = p_region, initialized_at = now();
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('recordings-' || p_region, 'recordings-' || p_region, false, 104857600, ARRAY['application/octet-stream'])
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('dsar-exports-' || p_region, 'dsar-exports-' || p_region, false, 52428800, ARRAY['application/zip'])
  ON CONFLICT (id) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.init_data_plane(text) FROM PUBLIC, anon, authenticated;

-- Existing plane: add its export bucket without touching data_plane_identity.initialized_at.
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    SELECT 'dsar-exports-' || public.plane_region(), 'dsar-exports-' || public.plane_region(), false, 52428800, ARRAY['application/zip']
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

/*
  ROLLBACK (manual, in this order):
    DROP TRIGGER IF EXISTS trg_data_regions_enforce_requires_probe ON public.data_regions;
    DROP TRIGGER IF EXISTS trg_sealed_inventory_region ON public.sealed_inventory;
    DROP FUNCTION IF EXISTS public.record_region_probe(text, jsonb, uuid), public.data_residency_probe(text),
      public._residency_evaluate(text, jsonb), public.sealed_inventory_region_guard(),
      public.assert_region_write_allowed(uuid, text), public.residency_write_decision(text, text, text),
      public.data_region_enforce_requires_probe();
    DROP TABLE IF EXISTS public.data_region_probes;
    -- Narrowing the CHECKs again is only safe while no row uses uk / au:
    --   DELETE FROM public.data_regions WHERE code IN ('uk','au');  then re-add the old CHECKs.
*/
