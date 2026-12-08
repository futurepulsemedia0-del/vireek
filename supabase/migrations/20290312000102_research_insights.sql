/*
  # User-research repository (staff only): insights + recruiting consent

  What this is
  - research_insights          the searchable repository of what research has taught us: findings and hypotheses,
                               each with tags and the product areas it affects. Process: docs/research/user-research-program.md.
  - research_recruit_consents  one row per ACCOUNT recording whether its owner agreed to be contacted for research
                               (interviews, usability sessions, surveys). It is the gate for "recruit from accounts with
                               consent". It is NOT participant consent: each person still consents to each session
                               separately, outside this repository (see docs/research/RESEARCH_PROTOCOL.md section 6).
  - research_audit             append-only history of changes to both tables, filled by triggers only.

  Access
  - Staff only (profiles.is_staff via is_vireek_staff()). Tenants have no policy, no grant and no RPC; they cannot see
    that research exists or that their account was ever considered. Anonymous users have no access at all.

  Data rules enforced here
  - No personal identifiers: participants are pseudonyms P01.. (column participant_ref); free text is length-limited and
    a trigger rejects anything that looks like an email address. This is a guard rail, not a guarantee: names and phone
    numbers cannot be detected reliably, so the doc forbids them and reviewers must check.
  - A verbatim quote may be stored only when participant_consent_recorded = true.
  - A row of kind 'finding' must name its source (session / study reference). A 'hypothesis' is never a finding until observed.
  - A 'won't do' decision needs a reason. Recruiting consent 'granted' needs a scope and a pointer to the evidence.
  - Consent timestamps are set by the server; a client cannot backdate or forge them.
  - Audit rows never copy free text (title, summary, evidence, quote, decision reason): they record "changed" only.

  Depends on
  - 20260913020000_live_chat_and_academy.sql        (is_vireek_staff)
  - 20270411000000_protect_profiles_is_staff.sql    (is_staff cannot be forged)

  Independent of 20290312000101_design_partners.sql (it re-creates the same slug_array_ok helper idempotently).

  Rollback (all research data in these tables is lost; export first if you need it):
    -- DROP TABLE research_insights, research_recruit_consents, research_audit CASCADE;
    -- DROP FUNCTION public.staff_list_research_recruitable(text), public.research_insights_before_write(),
    --   public.research_recruit_consents_before_write(), public.research_audit_trigger();
    -- DROP FUNCTION public.slug_array_ok(text[], integer);  -- only if design_partners is not installed
*/

-- =============================================================
-- HELPER (identical to the one in the design_partners migration)
-- =============================================================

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

CREATE TABLE IF NOT EXISTS research_insights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  kind text NOT NULL DEFAULT 'hypothesis' CHECK (kind IN ('finding', 'hypothesis')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  summary text NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 1 AND 2000),
  evidence text CHECK (evidence IS NULL OR char_length(evidence) <= 2000),

  -- Verbatim quote, only with recorded participant consent (see constraint below). Pseudonymised: never a name.
  quote text CHECK (quote IS NULL OR char_length(quote) <= 500),
  participant_ref text CHECK (participant_ref IS NULL OR participant_ref ~ '^P[0-9]{2,4}$'),
  participant_consent_recorded boolean NOT NULL DEFAULT false,

  source_type text NOT NULL
    CHECK (source_type IN ('interview', 'usability_session', 'design_partner_feedback', 'survey', 'support_signal', 'analytics', 'other')),
  source_ref text CHECK (source_ref IS NULL OR char_length(source_ref) <= 200),
  evidence_type text NOT NULL CHECK (evidence_type IN ('observed', 'self_reported', 'video', 'instrumented')),
  observed_in integer CHECK (observed_in IS NULL OR observed_in >= 0),
  of_sessions integer CHECK (of_sessions IS NULL OR of_sessions >= 1),

  -- Same scales as docs/research/FINDINGS_REPOSITORY_TEMPLATE.md.
  severity text CHECK (severity IS NULL OR severity IN ('S0', 'S1', 'S2', 'S3')),
  confidence text NOT NULL DEFAULT 'low' CHECK (confidence IN ('high', 'medium', 'low')),
  hypothesis_outcome text CHECK (hypothesis_outcome IS NULL OR hypothesis_outcome IN ('untested', 'confirmed', 'refuted', 'unclear')),

  -- Lower-case slugs. tags: free vocabulary (see the doc); feature_areas: product areas this insight is about.
  tags text[] NOT NULL DEFAULT '{}' CHECK (public.slug_array_ok(tags, 20)),
  feature_areas text[] NOT NULL DEFAULT '{}' CHECK (public.slug_array_ok(feature_areas, 10)),

  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'triaged', 'planned', 'in_progress', 'shipped', 'verified', 'wont_fix')),
  decision text CHECK (decision IS NULL OR decision IN ('do', 'defer', 'wont_do')),
  decision_reason text CHECK (decision_reason IS NULL OR char_length(decision_reason) <= 500),
  owner_staff_id uuid,

  created_by uuid DEFAULT auth.uid(),
  updated_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT research_finding_needs_source CHECK (kind <> 'finding' OR char_length(btrim(COALESCE(source_ref, ''))) > 0),
  -- Rubric in FINDINGS_REPOSITORY_TEMPLATE.md: High confidence means seen in >= 3 sessions or on video, never only reported.
  CONSTRAINT research_self_reported_not_high CHECK (evidence_type <> 'self_reported' OR confidence <> 'high'),
  CONSTRAINT research_quote_needs_consent CHECK (quote IS NULL OR participant_consent_recorded),
  CONSTRAINT research_outcome_only_hypothesis CHECK (kind = 'hypothesis' OR hypothesis_outcome IS NULL),
  CONSTRAINT research_observed_le_sessions CHECK (observed_in IS NULL OR of_sessions IS NULL OR observed_in <= of_sessions),
  CONSTRAINT research_wont_do_needs_reason CHECK (decision IS DISTINCT FROM 'wont_do' OR char_length(btrim(COALESCE(decision_reason, ''))) > 0),
  CONSTRAINT research_wont_fix_matches_decision CHECK (status <> 'wont_fix' OR decision = 'wont_do')
);

CREATE INDEX IF NOT EXISTS idx_research_insights_tags ON research_insights USING gin (tags);
CREATE INDEX IF NOT EXISTS idx_research_insights_areas ON research_insights USING gin (feature_areas);
CREATE INDEX IF NOT EXISTS idx_research_insights_status ON research_insights(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_research_insights_source ON research_insights(source_type, source_ref);

CREATE TABLE IF NOT EXISTS research_recruit_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE, -- one current record per account; history is in research_audit

  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'granted', 'declined', 'revoked')),
  scope text[] NOT NULL DEFAULT '{}' CHECK (scope <@ ARRAY['interview', 'usability_session', 'survey']::text[]),
  evidence text CHECK (evidence IS NULL OR char_length(evidence) <= 500), -- where the agreement lives; never its content
  granted_at timestamptz,
  status_changed_at timestamptz NOT NULL DEFAULT now(),
  recorded_by uuid,
  last_contacted_on date,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 1000),

  created_by uuid DEFAULT auth.uid(),
  updated_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT research_consent_granted_needs_scope_and_evidence CHECK (
    status <> 'granted'
    OR (cardinality(scope) > 0 AND char_length(btrim(COALESCE(evidence, ''))) > 0)
  )
);

CREATE INDEX IF NOT EXISTS idx_research_recruit_consents_status ON research_recruit_consents(status, last_contacted_on);

CREATE TABLE IF NOT EXISTS research_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity text NOT NULL CHECK (entity IN ('insight', 'recruit_consent')),
  entity_id uuid NOT NULL, -- deliberately no FK: history outlives a deleted row (e.g. a withdrawn participant's insight)
  action text NOT NULL CHECK (action IN ('create', 'update', 'delete')),
  changes jsonb,
  actor uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_research_audit_entity ON research_audit(entity, entity_id, id DESC);

-- =============================================================
-- TRIGGERS: validation, server-controlled fields, audit
-- =============================================================

CREATE OR REPLACE FUNCTION public.research_insights_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_email constant text := '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}';
BEGIN
  IF NEW.title ~ v_email OR NEW.summary ~ v_email OR COALESCE(NEW.evidence, '') ~ v_email
     OR COALESCE(NEW.quote, '') ~ v_email OR COALESCE(NEW.decision_reason, '') ~ v_email
     OR COALESCE(NEW.source_ref, '') ~ v_email THEN
    RAISE EXCEPTION 'Research insights must not contain email addresses. Use a pseudonym (P01) and keep contact details out of this repository.'
      USING ERRCODE = '22023';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
  ELSE
    NEW.created_at := now();
    NEW.created_by := auth.uid();
  END IF;
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_research_insights_before_write ON research_insights;
CREATE TRIGGER trg_research_insights_before_write
  BEFORE INSERT OR UPDATE ON research_insights
  FOR EACH ROW EXECUTE FUNCTION public.research_insights_before_write();

-- SECURITY DEFINER on purpose: staff cannot read other tenants' profiles through RLS, so the existence check runs with
-- the owner's rights. auth.uid() still reads the caller's JWT.
CREATE OR REPLACE FUNCTION public.research_recruit_consents_before_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = NEW.tenant_id AND role = 'owner') THEN
      RAISE EXCEPTION 'Tenant not found' USING ERRCODE = 'P0002';
    END IF;
    NEW.created_at := now();
    NEW.created_by := auth.uid();
    NEW.status_changed_at := now();
    NEW.granted_at := CASE WHEN NEW.status = 'granted' THEN now() END;
    NEW.recorded_by := auth.uid();
  ELSE
    IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
      RAISE EXCEPTION 'A consent record cannot be moved to another tenant' USING ERRCODE = '22023';
    END IF;
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      NEW.status_changed_at := now();
      NEW.recorded_by := auth.uid();
      NEW.granted_at := CASE WHEN NEW.status = 'granted' THEN now() ELSE OLD.granted_at END;
    ELSE
      NEW.status_changed_at := OLD.status_changed_at;
      NEW.granted_at := OLD.granted_at;
      NEW.recorded_by := OLD.recorded_by;
    END IF;
  END IF;
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_research_recruit_consents_before_write ON research_recruit_consents;
CREATE TRIGGER trg_research_recruit_consents_before_write
  BEFORE INSERT OR UPDATE ON research_recruit_consents
  FOR EACH ROW EXECUTE FUNCTION public.research_recruit_consents_before_write();

-- One audit function for both tables. Free text is never copied: it is recorded as {"changed": true}.
CREATE OR REPLACE FUNCTION public.research_audit_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_entity text := CASE TG_TABLE_NAME WHEN 'research_insights' THEN 'insight' ELSE 'recruit_consent' END;
  v_redact text[] := ARRAY['title', 'summary', 'evidence', 'quote', 'decision_reason', 'notes', 'source_ref'];
  v_changes jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO research_audit (entity, entity_id, action, changes)
    VALUES (v_entity, NEW.id, 'create', to_jsonb(NEW) #- '{title}' #- '{summary}' #- '{evidence}' #- '{quote}' #- '{decision_reason}' #- '{notes}' #- '{source_ref}'
                                           #- '{created_by}' #- '{updated_by}' #- '{created_at}' #- '{updated_at}');
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    -- Separate statements on purpose: PL/pgSQL plans OLD.kind even in an untaken CASE branch, and that column
    -- does not exist on research_recruit_consents.
    IF v_entity = 'insight' THEN
      INSERT INTO research_audit (entity, entity_id, action, changes)
      VALUES (v_entity, OLD.id, 'delete', jsonb_build_object('kind', OLD.kind, 'status', OLD.status));
    ELSE
      INSERT INTO research_audit (entity, entity_id, action, changes)
      VALUES (v_entity, OLD.id, 'delete', jsonb_build_object('status', OLD.status, 'tenant_id', OLD.tenant_id));
    END IF;
    RETURN OLD;
  END IF;

  SELECT jsonb_object_agg(
           n.key,
           CASE WHEN n.key = ANY (v_redact) THEN jsonb_build_object('changed', true)
                ELSE jsonb_build_object('from', to_jsonb(OLD) -> n.key, 'to', n.value) END)
    INTO v_changes
    FROM jsonb_each(to_jsonb(NEW)) AS n
   WHERE (to_jsonb(OLD) -> n.key) IS DISTINCT FROM n.value
     AND n.key NOT IN ('updated_at', 'updated_by', 'status_changed_at');

  IF v_changes IS NOT NULL THEN
    INSERT INTO research_audit (entity, entity_id, action, changes) VALUES (v_entity, NEW.id, 'update', v_changes);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_research_insights_audit ON research_insights;
CREATE TRIGGER trg_research_insights_audit
  AFTER INSERT OR UPDATE OR DELETE ON research_insights
  FOR EACH ROW EXECUTE FUNCTION public.research_audit_trigger();

DROP TRIGGER IF EXISTS trg_research_recruit_consents_audit ON research_recruit_consents;
CREATE TRIGGER trg_research_recruit_consents_audit
  AFTER INSERT OR UPDATE OR DELETE ON research_recruit_consents
  FOR EACH ROW EXECUTE FUNCTION public.research_audit_trigger();

-- =============================================================
-- RLS: staff only. The audit table is read-only for everyone.
-- =============================================================

ALTER TABLE research_insights ENABLE ROW LEVEL SECURITY;
ALTER TABLE research_recruit_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE research_audit ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON research_insights, research_recruit_consents, research_audit FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON research_insights, research_recruit_consents, research_audit FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON research_audit FROM authenticated;

DROP POLICY IF EXISTS "staff_manage_research_insights" ON research_insights;
CREATE POLICY "staff_manage_research_insights" ON research_insights FOR ALL TO authenticated
  USING (is_vireek_staff((SELECT auth.uid()))) WITH CHECK (is_vireek_staff((SELECT auth.uid())));

DROP POLICY IF EXISTS "staff_manage_research_recruit_consents" ON research_recruit_consents;
CREATE POLICY "staff_manage_research_recruit_consents" ON research_recruit_consents FOR ALL TO authenticated
  USING (is_vireek_staff((SELECT auth.uid()))) WITH CHECK (is_vireek_staff((SELECT auth.uid())));

DROP POLICY IF EXISTS "staff_read_research_audit" ON research_audit;
CREATE POLICY "staff_read_research_audit" ON research_audit FOR SELECT TO authenticated
  USING (is_vireek_staff((SELECT auth.uid())));

-- =============================================================
-- STAFF RPC: who may be invited right now
-- =============================================================

-- Accounts whose owner granted contact for p_scope, least recently contacted first. Includes the account email
-- (staff can already see it in the tenant tools) so the invitation can be sent; nothing else about the tenant's data.
CREATE OR REPLACE FUNCTION public.staff_list_research_recruitable(p_scope text)
RETURNS TABLE (
  tenant_id uuid, company_name text, email text, plan text, scope text[],
  granted_at timestamptz, last_contacted_on date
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
  IF p_scope IS NULL OR p_scope NOT IN ('interview', 'usability_session', 'survey') THEN
    RAISE EXCEPTION 'Scope must be interview, usability_session or survey' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT c.tenant_id, p.company_name, p.email, p.plan, c.scope, c.granted_at, c.last_contacted_on
    FROM research_recruit_consents c
    JOIN profiles p ON p.id = c.tenant_id AND p.role = 'owner'
   WHERE c.status = 'granted'
     AND p_scope = ANY (c.scope)
   ORDER BY c.last_contacted_on NULLS FIRST, c.granted_at
   LIMIT 200;
END;
$$;

-- =============================================================
-- GRANTS
-- =============================================================

REVOKE ALL ON FUNCTION public.research_recruit_consents_before_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.research_audit_trigger() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.staff_list_research_recruitable(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_list_research_recruitable(text) TO authenticated;
