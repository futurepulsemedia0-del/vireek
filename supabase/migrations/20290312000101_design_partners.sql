/*
  # Design-partner programme (staff only) + feature-flag access hooks

  What this is
  - A staff register of design partners: customers (or prospects) who get early access to unreleased
    features in exchange for regular, structured feedback. Policy lives in docs/product/design-partners.md.
  - The "access hook" into the feature-flag system (docs/FEATURE_FLAGS.md) is a per-tenant `on` OVERRIDE.
    This migration adds no second flag-evaluation path: tenants keep reading flags through
    get_my_feature_flags(), and every grant / revoke shows up in feature_flag_audit as an
    override_set / override_clear, next to the programme's own audit trail.

  Tables
  - design_partners               one row per partnership. tenant_id is NULL while the partner is only a
                                  prospect (no account yet); it is set once and can never be changed.
  - design_partner_flag_grants    which flags THIS programme switched on for a partner. It is the only
                                  thing the programme is allowed to undo.
  - design_partner_audit          append-only history (create / update / delete / flag_grant / flag_revoke).

  Rules enforced in the database (not in the UI)
  - Staff only (profiles.is_staff via is_vireek_staff()). Tenants have no policy, grant or RPC.
  - A flag can be granted only to an ACTIVE partner that has a tenant.
  - Flags with risk high/critical are refused: they follow the two-person flow in
    20280501000000_release_safety_core.sql and must not be reachable through a shortcut.
  - If the tenant already has a manual override for that flag, the grant is refused. The programme never
    overwrites a decision a person made, and revoking only removes overrides the programme itself created
    (identified by the note `design-partner:<partner id>`).
  - When a partner stops being active (paused / graduated / ended) or the row is deleted, every
    programme-created override is removed automatically. Access ends with the partnership.
  - The master switch still wins: a flag with enabled = false is off for everyone, partners included.
  - Free text is limited in length. Notes must not hold personal data (see the doc); the register keeps a
    business label, never a person's name or contact details.

  Depends on
  - 20260913020000_live_chat_and_academy.sql        (is_vireek_staff)
  - 20270411000000_protect_profiles_is_staff.sql    (is_staff cannot be forged)
  - 20270411000100_feature_flags.sql                (feature_flags, feature_flag_overrides + audit triggers)
  - 20280501000000_release_safety_core.sql          (feature_flags.risk)

  Rollback (data in these tables is lost; flag overrides created by the programme stay unless removed first):
    -- 1. SELECT public.staff_revoke_design_partner_flag(partner_id, flag_id) for every row in design_partner_flag_grants
    --    (or DELETE FROM feature_flag_overrides WHERE note LIKE 'design-partner:%');
    -- 2. DROP TABLE design_partner_flag_grants, design_partner_audit, design_partners CASCADE;
    -- 3. DROP FUNCTION public.staff_list_design_partners(), public.staff_list_design_partner_flags(uuid),
    --    public.staff_grant_design_partner_flag(uuid, uuid), public.staff_revoke_design_partner_flag(uuid, uuid),
    --    public.staff_list_design_partner_audit(uuid), public.design_partner_revoke_all(uuid, text),
    --    public.design_partners_before_write(), public.design_partners_audit(), public.slug_array_ok(text[], integer) (only if research_insights is not installed),
    --    public.design_partners_after_status(), public.design_partners_before_delete();
*/

-- =============================================================
-- HELPER: slug-array validation (same body is created, idempotently, by the research_insights migration)
-- =============================================================

-- True for an array of at most p_max distinct-looking lower-case slugs (a-z, 0-9, _; 2-64 chars; starts with a
-- letter) with no NULL elements. An empty array is valid.
CREATE OR REPLACE FUNCTION public.slug_array_ok(p_arr text[], p_max integer)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT p_arr IS NOT NULL
     AND cardinality(p_arr) <= p_max
     AND array_position(p_arr, NULL) IS NULL
     AND NOT EXISTS (SELECT 1 FROM unnest(p_arr) AS s(x) WHERE s.x !~ '^[a-z][a-z0-9_]{1,62}$');
$$;

-- =============================================================
-- TABLES
-- =============================================================

CREATE TABLE IF NOT EXISTS design_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES profiles(id) ON DELETE CASCADE,

  -- Internal business label (a company or programme label, never a person's name).
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 120),
  status text NOT NULL DEFAULT 'prospect'
    CHECK (status IN ('prospect', 'invited', 'active', 'paused', 'graduated', 'ended')),
  segment text CHECK (segment IS NULL OR char_length(segment) <= 60),

  -- Product areas the partner is helping with: lower-case slugs, e.g. 'dispatch', 'invoicing'.
  focus_areas text[] NOT NULL DEFAULT '{}' CHECK (public.slug_array_ok(focus_areas, 20)),

  started_on date,
  ended_on date,

  feedback_cadence text NOT NULL DEFAULT 'ad_hoc'
    CHECK (feedback_cadence IN ('weekly', 'biweekly', 'monthly', 'quarterly', 'ad_hoc')),
  last_feedback_on date,
  next_feedback_due_on date,

  -- Where the signed agreement lives (a pointer only; the agreement text is counsel-owned).
  agreement_status text NOT NULL DEFAULT 'none'
    CHECK (agreement_status IN ('none', 'draft', 'sent', 'signed')),
  agreement_ref text CHECK (agreement_ref IS NULL OR char_length(agreement_ref) <= 500),

  owner_staff_id uuid DEFAULT auth.uid(),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),

  created_by uuid DEFAULT auth.uid(),
  updated_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT design_partners_dates_ordered CHECK (ended_on IS NULL OR started_on IS NULL OR ended_on >= started_on),
  CONSTRAINT design_partners_active_needs_tenant CHECK (status <> 'active' OR tenant_id IS NOT NULL),
  CONSTRAINT design_partners_active_needs_agreement CHECK (status <> 'active' OR agreement_status = 'signed')
);

-- One open partnership per tenant (history is kept).
CREATE UNIQUE INDEX IF NOT EXISTS uq_design_partners_one_open
  ON design_partners(tenant_id)
  WHERE tenant_id IS NOT NULL AND status IN ('prospect', 'invited', 'active', 'paused');
CREATE INDEX IF NOT EXISTS idx_design_partners_tenant ON design_partners(tenant_id) WHERE tenant_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_design_partners_status_due ON design_partners(status, next_feedback_due_on);

CREATE TABLE IF NOT EXISTS design_partner_flag_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES design_partners(id) ON DELETE CASCADE,
  flag_id uuid NOT NULL REFERENCES feature_flags(id) ON DELETE CASCADE,
  granted_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (partner_id, flag_id)
);

CREATE INDEX IF NOT EXISTS idx_design_partner_flag_grants_flag ON design_partner_flag_grants(flag_id);

CREATE TABLE IF NOT EXISTS design_partner_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  partner_id uuid NOT NULL, -- deliberately no FK: history outlives a deleted partner
  action text NOT NULL CHECK (action IN ('create', 'update', 'delete', 'flag_grant', 'flag_revoke')),
  changes jsonb,
  actor uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_design_partner_audit_partner ON design_partner_audit(partner_id, id DESC);

-- =============================================================
-- TRIGGERS: validation, bookkeeping, audit, automatic revoke
-- =============================================================

-- SECURITY DEFINER on purpose: staff cannot read other tenants' profiles through RLS, so the existence check
-- must run with the owner's rights. auth.uid() still reads the caller's JWT.
CREATE OR REPLACE FUNCTION public.design_partners_before_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.tenant_id IS NOT NULL THEN
    IF TG_OP = 'INSERT' OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
      IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = NEW.tenant_id AND role = 'owner') THEN
        RAISE EXCEPTION 'Tenant not found' USING ERRCODE = 'P0002';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- A tenant can be linked once (prospect -> account) and never re-pointed: grants are keyed to it.
    IF OLD.tenant_id IS NOT NULL AND NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
      RAISE EXCEPTION 'A design partner cannot be moved to another tenant' USING ERRCODE = '22023';
    END IF;
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
  ELSE
    NEW.created_at := now();
    NEW.created_by := auth.uid();
  END IF;

  -- Dates follow status: the first activation stamps the start; a closed partnership always has an end.
  IF NEW.status = 'active' AND NEW.started_on IS NULL THEN
    NEW.started_on := (now() AT TIME ZONE 'UTC')::date;
  END IF;
  IF NEW.status IN ('graduated', 'ended') THEN
    IF NEW.ended_on IS NULL THEN
      NEW.ended_on := GREATEST(COALESCE(NEW.started_on, (now() AT TIME ZONE 'UTC')::date), (now() AT TIME ZONE 'UTC')::date);
    END IF;
  ELSE
    NEW.ended_on := NULL;
  END IF;

  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_design_partners_before_write ON design_partners;
CREATE TRIGGER trg_design_partners_before_write
  BEFORE INSERT OR UPDATE ON design_partners
  FOR EACH ROW EXECUTE FUNCTION public.design_partners_before_write();

CREATE OR REPLACE FUNCTION public.design_partners_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_changes jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO design_partner_audit (partner_id, action, changes)
    VALUES (NEW.id, 'create', jsonb_build_object('status', NEW.status, 'tenant_id', NEW.tenant_id));
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    INSERT INTO design_partner_audit (partner_id, action, changes)
    VALUES (OLD.id, 'delete', jsonb_build_object('status', OLD.status, 'tenant_id', OLD.tenant_id));
    RETURN OLD;
  END IF;

  -- UPDATE: only the columns that changed. Free-text notes are recorded as "changed", never copied.
  SELECT jsonb_object_agg(
           n.key,
           CASE WHEN n.key IN ('notes', 'agreement_ref')
                THEN jsonb_build_object('changed', true)
                ELSE jsonb_build_object('from', to_jsonb(OLD) -> n.key, 'to', n.value) END)
    INTO v_changes
    FROM jsonb_each(to_jsonb(NEW)) AS n
   WHERE (to_jsonb(OLD) -> n.key) IS DISTINCT FROM n.value
     AND n.key NOT IN ('updated_at', 'updated_by');

  IF v_changes IS NOT NULL THEN
    INSERT INTO design_partner_audit (partner_id, action, changes) VALUES (NEW.id, 'update', v_changes);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_design_partners_audit ON design_partners;
CREATE TRIGGER trg_design_partners_audit
  AFTER INSERT OR UPDATE OR DELETE ON design_partners
  FOR EACH ROW EXECUTE FUNCTION public.design_partners_audit();

-- Removes every override this programme created for a partner, and the grant rows. Overrides that a person
-- set by hand (different note) are never touched. Returns how many overrides were removed.
CREATE OR REPLACE FUNCTION public.design_partner_revoke_all(p_partner_id uuid, p_reason text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid;
  v_marker text := 'design-partner:' || p_partner_id::text;
  v_removed integer := 0;
  v_grants integer := 0;
BEGIN
  SELECT tenant_id INTO v_tenant FROM design_partners WHERE id = p_partner_id;

  IF v_tenant IS NOT NULL THEN
    DELETE FROM feature_flag_overrides o
     USING design_partner_flag_grants g
     WHERE g.partner_id = p_partner_id
       AND o.flag_id = g.flag_id
       AND o.tenant_id = v_tenant
       AND o.note = v_marker;
    GET DIAGNOSTICS v_removed = ROW_COUNT;
  END IF;

  DELETE FROM design_partner_flag_grants WHERE partner_id = p_partner_id;
  GET DIAGNOSTICS v_grants = ROW_COUNT;

  IF v_grants > 0 THEN
    INSERT INTO design_partner_audit (partner_id, action, changes)
    VALUES (p_partner_id, 'flag_revoke', jsonb_build_object('reason', p_reason, 'grants', v_grants, 'overrides_removed', v_removed));
  END IF;
  RETURN v_removed;
END;
$$;

CREATE OR REPLACE FUNCTION public.design_partners_after_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.design_partner_revoke_all(NEW.id, 'status_' || NEW.status);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_design_partners_after_status ON design_partners;
CREATE TRIGGER trg_design_partners_after_status
  AFTER UPDATE OF status ON design_partners
  FOR EACH ROW
  WHEN (OLD.status = 'active' AND NEW.status <> 'active')
  EXECUTE FUNCTION public.design_partners_after_status();

CREATE OR REPLACE FUNCTION public.design_partners_before_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.design_partner_revoke_all(OLD.id, 'deleted');
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_design_partners_before_delete ON design_partners;
CREATE TRIGGER trg_design_partners_before_delete
  BEFORE DELETE ON design_partners
  FOR EACH ROW EXECUTE FUNCTION public.design_partners_before_delete();

-- =============================================================
-- RLS: staff only. Grants and audit are written by RPC / trigger only.
-- =============================================================

ALTER TABLE design_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_partner_flag_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_partner_audit ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON design_partners, design_partner_flag_grants, design_partner_audit FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON design_partners, design_partner_flag_grants, design_partner_audit FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON design_partner_flag_grants, design_partner_audit FROM authenticated;

DROP POLICY IF EXISTS "staff_manage_design_partners" ON design_partners;
CREATE POLICY "staff_manage_design_partners" ON design_partners FOR ALL TO authenticated
  USING (is_vireek_staff((SELECT auth.uid()))) WITH CHECK (is_vireek_staff((SELECT auth.uid())));

DROP POLICY IF EXISTS "staff_read_design_partner_flag_grants" ON design_partner_flag_grants;
CREATE POLICY "staff_read_design_partner_flag_grants" ON design_partner_flag_grants FOR SELECT TO authenticated
  USING (is_vireek_staff((SELECT auth.uid())));

DROP POLICY IF EXISTS "staff_read_design_partner_audit" ON design_partner_audit;
CREATE POLICY "staff_read_design_partner_audit" ON design_partner_audit FOR SELECT TO authenticated
  USING (is_vireek_staff((SELECT auth.uid())));

-- =============================================================
-- STAFF RPCs (each re-checks is_vireek_staff)
-- =============================================================

CREATE OR REPLACE FUNCTION public.staff_list_design_partners()
RETURNS TABLE (
  id uuid, tenant_id uuid, display_name text, status text, segment text, focus_areas text[],
  started_on date, ended_on date, feedback_cadence text, last_feedback_on date, next_feedback_due_on date,
  feedback_overdue boolean, agreement_status text, agreement_ref text, notes text,
  tenant_email text, company_name text, plan text, flag_grants integer, updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Staff only' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT d.id, d.tenant_id, d.display_name, d.status, d.segment, d.focus_areas,
         d.started_on, d.ended_on, d.feedback_cadence, d.last_feedback_on, d.next_feedback_due_on,
         (d.status = 'active' AND d.next_feedback_due_on IS NOT NULL
            AND d.next_feedback_due_on < (now() AT TIME ZONE 'UTC')::date),
         d.agreement_status, d.agreement_ref, d.notes,
         p.email, p.company_name, p.plan,
         (SELECT count(*)::integer FROM design_partner_flag_grants g WHERE g.partner_id = d.id),
         d.updated_at
    FROM design_partners d
    LEFT JOIN profiles p ON p.id = d.tenant_id
   ORDER BY CASE d.status WHEN 'active' THEN 0 WHEN 'invited' THEN 1 WHEN 'prospect' THEN 2 WHEN 'paused' THEN 3 ELSE 4 END,
            d.next_feedback_due_on NULLS LAST, d.created_at DESC
   LIMIT 500;
END;
$$;

-- What the programme granted to one partner, and what the flag looks like right now.
CREATE OR REPLACE FUNCTION public.staff_list_design_partner_flags(p_partner_id uuid)
RETURNS TABLE (
  flag_id uuid, flag_key text, flag_name text, risk text, flag_enabled boolean, rollout_pct integer,
  override_state text, override_is_programme boolean, granted_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Staff only' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT f.id, f.key, f.name, f.risk, f.enabled, f.rollout_pct,
         o.state, (o.note = 'design-partner:' || d.id::text), g.created_at
    FROM design_partners d
    JOIN design_partner_flag_grants g ON g.partner_id = d.id
    JOIN feature_flags f ON f.id = g.flag_id
    LEFT JOIN feature_flag_overrides o ON o.flag_id = f.id AND o.tenant_id = d.tenant_id
   WHERE d.id = p_partner_id
   ORDER BY f.key;
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_grant_design_partner_flag(p_partner_id uuid, p_flag_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_partner design_partners%ROWTYPE;
  v_flag feature_flags%ROWTYPE;
  v_marker text;
  v_inserted integer;
  v_existing_note text;
BEGIN
  IF NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Staff only' USING ERRCODE = '42501';
  END IF;

  -- Lock the partner row so a concurrent status change cannot slip between the check and the write.
  SELECT * INTO v_partner FROM design_partners WHERE id = p_partner_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Design partner not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_partner.status <> 'active' OR v_partner.tenant_id IS NULL THEN
    RAISE EXCEPTION 'Flags can only be granted to an active partner that has a tenant' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO v_flag FROM feature_flags WHERE id = p_flag_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Flag not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_flag.risk IN ('high', 'critical') THEN
    RAISE EXCEPTION 'High and critical flags follow the two-person flow and cannot be granted from the design-partner programme'
      USING ERRCODE = '42501';
  END IF;

  v_marker := 'design-partner:' || v_partner.id::text;

  INSERT INTO feature_flag_overrides (flag_id, tenant_id, state, note)
  VALUES (p_flag_id, v_partner.tenant_id, 'on', v_marker)
  ON CONFLICT (flag_id, tenant_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    SELECT note INTO v_existing_note FROM feature_flag_overrides WHERE flag_id = p_flag_id AND tenant_id = v_partner.tenant_id;
    IF v_existing_note IS DISTINCT FROM v_marker THEN
      RAISE EXCEPTION 'This tenant already has a manual override for the flag. Clear it in /staff/feature-flags first.'
        USING ERRCODE = '55000';
    END IF;
    -- else: our own override already exists; the call is an idempotent no-op for the override.
  END IF;

  INSERT INTO design_partner_flag_grants (partner_id, flag_id)
  VALUES (p_partner_id, p_flag_id)
  ON CONFLICT (partner_id, flag_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted > 0 THEN
    INSERT INTO design_partner_audit (partner_id, action, changes)
    VALUES (p_partner_id, 'flag_grant', jsonb_build_object('flag_key', v_flag.key, 'flag_id', p_flag_id));
  END IF;
END;
$$;

-- Returns true when an override was removed. Leaves an override alone if a person has taken it over
-- (note no longer matches); the grant row is removed either way.
CREATE OR REPLACE FUNCTION public.staff_revoke_design_partner_flag(p_partner_id uuid, p_flag_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_partner design_partners%ROWTYPE;
  v_key text;
  v_removed integer := 0;
  v_grants integer;
BEGIN
  IF NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Staff only' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_partner FROM design_partners WHERE id = p_partner_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Design partner not found' USING ERRCODE = 'P0002';
  END IF;

  DELETE FROM design_partner_flag_grants WHERE partner_id = p_partner_id AND flag_id = p_flag_id;
  GET DIAGNOSTICS v_grants = ROW_COUNT;
  IF v_grants = 0 THEN
    RETURN false;
  END IF;

  IF v_partner.tenant_id IS NOT NULL THEN
    DELETE FROM feature_flag_overrides
     WHERE flag_id = p_flag_id AND tenant_id = v_partner.tenant_id
       AND note = 'design-partner:' || v_partner.id::text;
    GET DIAGNOSTICS v_removed = ROW_COUNT;
  END IF;

  SELECT key INTO v_key FROM feature_flags WHERE id = p_flag_id;
  INSERT INTO design_partner_audit (partner_id, action, changes)
  VALUES (p_partner_id, 'flag_revoke', jsonb_build_object('reason', 'manual', 'flag_key', v_key, 'flag_id', p_flag_id, 'overrides_removed', v_removed));
  RETURN v_removed > 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_list_design_partner_audit(p_partner_id uuid)
RETURNS TABLE (id bigint, action text, changes jsonb, created_at timestamptz, actor_email text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Staff only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT a.id, a.action, a.changes, a.created_at, ap.email
    FROM design_partner_audit a
    LEFT JOIN profiles ap ON ap.id = a.actor
   WHERE a.partner_id = p_partner_id
   ORDER BY a.id DESC
   LIMIT 50;
END;
$$;

-- =============================================================
-- GRANTS
-- =============================================================

REVOKE ALL ON FUNCTION public.design_partner_revoke_all(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.design_partners_before_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.design_partners_audit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.design_partners_after_status() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.design_partners_before_delete() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.staff_list_design_partners() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_list_design_partner_flags(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_grant_design_partner_flag(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_revoke_design_partner_flag(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_list_design_partner_audit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_list_design_partners() TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_list_design_partner_flags(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_grant_design_partner_flag(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_revoke_design_partner_flag(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_list_design_partner_audit(uuid) TO authenticated;
