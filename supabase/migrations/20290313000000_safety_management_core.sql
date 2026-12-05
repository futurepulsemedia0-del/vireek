/*
  # Safety management core: toolbox/safety meetings, job hazard analyses (JHA), OSHA 300 recordkeeping

  ## Why / what already existed (and is NOT duplicated)
  20281201000000_site_safety_intelligence.sql already has the incident ledger `safety_incidents` (+ events, wellbeing
  follow-up, attachments, retention) and the RPC `safety_report_incident`. A second "incident_reports" table would split
  one case across two records, so this migration does NOT create one. The OSHA-specific facts are added as a 1:1
  side table keyed by safety_incidents.id (safety_incident_osha_records).

  ## Objects
    safety_meetings                       toolbox talks / safety meetings / trainings (optional job link)
    safety_meeting_attendees              sign-in rows (idempotent: first signature time is kept)
    job_hazard_analyses                   one JHA per job revision: task, PPE, emergency plan, status draft|signed|superseded
    job_hazard_analysis_items             hazards + controls (hierarchy of controls) + risk before/after
    job_hazard_analysis_signoffs          append-only sign-offs: author | crew | reviewer
    safety_incident_osha_records          OSHA 300 fields for an existing safety_incidents row
    safety_export_log                     append-only log of every OSHA export (the export contains employee names)
    RPCs (all SECURITY DEFINER, tenant = get_account_owner_id()):
      safety_meeting_create / safety_meeting_close / safety_meeting_add_attendee / safety_meeting_sign_in
      jha_save / jha_sign / jha_review / jha_revise
      safety_osha_set_record / safety_osha300_rows / safety_staff_report

  ## Security model
  - RLS on every table. Clients can only SELECT; every write goes through an RPC that re-checks the caller and the tenant
    (same pattern as site_safety_intelligence). No INSERT/UPDATE/DELETE policy exists for anyone.
  - Managers = public.safety_can_manage() (owner or can_manage_team). Technicians see: meetings of their account, their own
    attendance row, and JHAs of jobs they are on (safety_is_on_job). Technicians never see OSHA records or the export log.
  - Signed JHAs and closed meetings are immutable (guard triggers). Corrections go through jha_revise (new revision).
  - Sign-offs and export logs are append-only (re-uses public.safety_append_only from the site safety migration).
  - jobs / team_members rows may be removed later: evidence tables keep a name snapshot and use ON DELETE SET NULL.

  ## Product rules encoded here (mirrored in src/lib/safetyManagement/core.ts and tested on both sides)
  - A JHA can be signed only with >= 1 item and every item has a hazard, a control, a control type and risk before/after.
  - Residual risk 'extreme' cannot be signed (change the controls or stop work). Residual 'high' can be signed but is flagged
    needs_review until a manager records a review. [Open decision for the owner: see docs/safety/safety-management.md]
  - Residual risk may not be higher than the risk before controls.

  ## Legal / compliance (NOT legal advice)
  - OSHA applicability (US employers, industry/size exemptions, state plans) is [COUNSEL]. Nothing here says a customer is
    required to keep these records. The OSHA column set, the 180-day cap and the retention rule are marked [VERIFY] in the docs.
  - Retention: when a case is marked recordable, safety_incidents.retain_until is only ever EXTENDED to the end of the
    calendar year of the injury + 5 years (conservative; never shortened). [VERIFY / COUNSEL]

  Idempotent: safe to run twice. ROLLBACK block at the end of this file (manual, destructive, never run automatically).
*/

-- =============================================================
-- 0) Small helpers
-- =============================================================

-- Short free-text arrays (PPE lists): max N items, each 1..M chars. IMMUTABLE so it can be used in a CHECK.
CREATE OR REPLACE FUNCTION public.safety_text_array_ok(p text[], p_max_items integer, p_max_len integer)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT p IS NOT NULL
     AND coalesce(cardinality(p), 0) <= p_max_items
     AND NOT EXISTS (SELECT 1 FROM unnest(p) AS x WHERE x IS NULL OR char_length(btrim(x)) NOT BETWEEN 1 AND p_max_len);
$$;

-- Risk rank used by the "residual may not exceed initial" rule (mirror: RISK_RANK in core.ts).
CREATE OR REPLACE FUNCTION public.safety_risk_rank(p text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p WHEN 'low' THEN 1 WHEN 'medium' THEN 2 WHEN 'high' THEN 3 WHEN 'extreme' THEN 4 ELSE NULL END;
$$;

-- =============================================================
-- 1) Meetings
-- =============================================================

CREATE TABLE IF NOT EXISTS public.safety_meetings (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL,   -- account owner = tenant key (same convention as safety_incidents)
  meeting_type      text NOT NULL DEFAULT 'toolbox_talk' CHECK (meeting_type IN ('toolbox_talk', 'safety_meeting', 'training', 'stand_down')),
  title             text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 140),
  notes             text CHECK (notes IS NULL OR char_length(notes) <= 4000),
  held_at           timestamptz NOT NULL,
  job_id            uuid REFERENCES public.jobs(id) ON DELETE SET NULL,
  led_by_member_id  uuid REFERENCES public.team_members(id) ON DELETE SET NULL,
  led_by_name       text CHECK (led_by_name IS NULL OR char_length(led_by_name) <= 120),
  status            text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  closed_at         timestamptz,
  created_by        uuid NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT safety_meetings_closed_stamp CHECK ((status = 'closed') = (closed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_safety_meetings_user_held ON public.safety_meetings (user_id, held_at DESC);
CREATE INDEX IF NOT EXISTS idx_safety_meetings_open ON public.safety_meetings (user_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_safety_meetings_job ON public.safety_meetings (job_id) WHERE job_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.safety_meeting_attendees (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL,
  meeting_id     uuid NOT NULL REFERENCES public.safety_meetings(id) ON DELETE CASCADE,
  team_member_id uuid REFERENCES public.team_members(id) ON DELETE SET NULL,
  member_name    text NOT NULL CHECK (char_length(btrim(member_name)) BETWEEN 1 AND 120),  -- snapshot: survives member removal
  signed_at      timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_safety_meeting_attendee ON public.safety_meeting_attendees (meeting_id, team_member_id) WHERE team_member_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_safety_meeting_attendees_member ON public.safety_meeting_attendees (team_member_id, signed_at DESC) WHERE team_member_id IS NOT NULL;

-- Closed meetings are final; identity columns never change.
CREATE OR REPLACE FUNCTION public.safety_meetings_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF pg_trigger_depth() > 1 THEN RETURN OLD; END IF;   -- cascade from account removal
    RAISE EXCEPTION 'safety meetings are never deleted directly' USING ERRCODE = '55000';
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'safety meeting identity columns are immutable' USING ERRCODE = '55000';
  END IF;
  IF OLD.status = 'closed' AND (to_jsonb(NEW) - 'updated_at' - 'job_id' - 'led_by_member_id') IS DISTINCT FROM (to_jsonb(OLD) - 'updated_at' - 'job_id' - 'led_by_member_id') THEN
    RAISE EXCEPTION 'a closed safety meeting cannot be changed' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_safety_meetings_guard ON public.safety_meetings;
CREATE TRIGGER trg_safety_meetings_guard BEFORE UPDATE OR DELETE ON public.safety_meetings
  FOR EACH ROW EXECUTE FUNCTION public.safety_meetings_guard();

CREATE OR REPLACE FUNCTION public.safety_meeting_attendees_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_status text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'attendance rows are never deleted directly' USING ERRCODE = '55000';
  END IF;
  -- A signature, once given, is never changed or removed; only detaching a removed member (SET NULL cascade) is allowed.
  IF OLD.signed_at IS NOT NULL AND NEW.signed_at IS DISTINCT FROM OLD.signed_at THEN
    RAISE EXCEPTION 'a recorded signature cannot be changed' USING ERRCODE = '55000';
  END IF;
  IF NEW.meeting_id IS DISTINCT FROM OLD.meeting_id OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.member_name IS DISTINCT FROM OLD.member_name THEN
    RAISE EXCEPTION 'attendance identity columns are immutable' USING ERRCODE = '55000';
  END IF;
  IF NEW.team_member_id IS NOT DISTINCT FROM OLD.team_member_id AND NEW.signed_at IS DISTINCT FROM OLD.signed_at THEN
    SELECT status INTO v_status FROM public.safety_meetings WHERE id = OLD.meeting_id;
    IF v_status = 'closed' THEN RAISE EXCEPTION 'this meeting is closed' USING ERRCODE = '55000'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_safety_meeting_attendees_guard ON public.safety_meeting_attendees;
CREATE TRIGGER trg_safety_meeting_attendees_guard BEFORE UPDATE OR DELETE ON public.safety_meeting_attendees
  FOR EACH ROW EXECUTE FUNCTION public.safety_meeting_attendees_guard();

ALTER TABLE public.safety_meetings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "safety_meetings_select" ON public.safety_meetings;
CREATE POLICY "safety_meetings_select" ON public.safety_meetings FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id());

ALTER TABLE public.safety_meeting_attendees ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "safety_meeting_attendees_select" ON public.safety_meeting_attendees;
CREATE POLICY "safety_meeting_attendees_select" ON public.safety_meeting_attendees FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id()
         AND (public.safety_can_manage() OR team_member_id = public.get_my_team_member_id()));

REVOKE ALL ON public.safety_meetings, public.safety_meeting_attendees FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.safety_meetings, public.safety_meeting_attendees FROM authenticated;

-- =============================================================
-- 2) Job hazard analyses
-- =============================================================

CREATE TABLE IF NOT EXISTS public.job_hazard_analyses (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid NOT NULL,
  job_id              uuid REFERENCES public.jobs(id) ON DELETE SET NULL,
  site_address        text CHECK (site_address IS NULL OR char_length(site_address) <= 300),  -- snapshot of jobs.address at creation
  revision            integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  status              text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'signed', 'superseded')),
  task_description    text NOT NULL CHECK (char_length(btrim(task_description)) BETWEEN 5 AND 1000),
  ppe_required        text[] NOT NULL DEFAULT '{}' CHECK (public.safety_text_array_ok(ppe_required, 20, 60)),
  emergency_plan      text CHECK (emergency_plan IS NULL OR char_length(emergency_plan) <= 1000),
  needs_review        boolean NOT NULL DEFAULT false,
  reviewed_by         uuid,
  reviewed_at         timestamptz,
  review_note         text CHECK (review_note IS NULL OR char_length(review_note) <= 1000),
  created_by          uuid NOT NULL,
  created_by_member_id uuid REFERENCES public.team_members(id) ON DELETE SET NULL,
  supersedes_id       uuid REFERENCES public.job_hazard_analyses(id) ON DELETE SET NULL,
  signed_at           timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jha_signed_stamp CHECK ((status IN ('signed', 'superseded')) = (signed_at IS NOT NULL)),
  CONSTRAINT jha_review_pair CHECK ((reviewed_by IS NULL) = (reviewed_at IS NULL))
);
-- One revision number per job; at most ONE draft per job at a time (jha_save re-uses it).
CREATE UNIQUE INDEX IF NOT EXISTS uq_jha_job_revision ON public.job_hazard_analyses (job_id, revision) WHERE job_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_jha_one_draft_per_job ON public.job_hazard_analyses (job_id) WHERE job_id IS NOT NULL AND status = 'draft';
CREATE INDEX IF NOT EXISTS idx_jha_user_created ON public.job_hazard_analyses (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_jha_review_queue ON public.job_hazard_analyses (user_id) WHERE needs_review AND reviewed_at IS NULL;

CREATE TABLE IF NOT EXISTS public.job_hazard_analysis_items (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL,
  jha_id       uuid NOT NULL REFERENCES public.job_hazard_analyses(id) ON DELETE CASCADE,
  position     integer NOT NULL CHECK (position BETWEEN 1 AND 50),
  step         text CHECK (step IS NULL OR char_length(step) <= 300),
  hazard       text NOT NULL CHECK (char_length(btrim(hazard)) BETWEEN 3 AND 500),
  risk_before  text NOT NULL CHECK (risk_before IN ('low', 'medium', 'high', 'extreme')),
  control      text NOT NULL CHECK (char_length(btrim(control)) BETWEEN 3 AND 500),
  control_type text NOT NULL CHECK (control_type IN ('elimination', 'substitution', 'engineering', 'administrative', 'ppe')),
  risk_after   text NOT NULL CHECK (risk_after IN ('low', 'medium', 'high', 'extreme')),
  CONSTRAINT jha_item_residual_not_higher CHECK (public.safety_risk_rank(risk_after) <= public.safety_risk_rank(risk_before)),
  CONSTRAINT uq_jha_item_position UNIQUE (jha_id, position)
);

CREATE TABLE IF NOT EXISTS public.job_hazard_analysis_signoffs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL,
  jha_id         uuid NOT NULL REFERENCES public.job_hazard_analyses(id) ON DELETE CASCADE,
  team_member_id uuid REFERENCES public.team_members(id) ON DELETE SET NULL,
  signer_user_id uuid NOT NULL,
  signer_name    text NOT NULL CHECK (char_length(btrim(signer_name)) BETWEEN 1 AND 120),
  signer_role    text NOT NULL CHECK (signer_role IN ('author', 'crew', 'reviewer')),
  signed_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_jha_signoff_once ON public.job_hazard_analysis_signoffs (jha_id, signer_user_id, signer_role);
CREATE INDEX IF NOT EXISTS idx_jha_signoffs_jha ON public.job_hazard_analysis_signoffs (jha_id);

DROP TRIGGER IF EXISTS trg_jha_signoffs_append_only ON public.job_hazard_analysis_signoffs;
CREATE TRIGGER trg_jha_signoffs_append_only BEFORE UPDATE OR DELETE ON public.job_hazard_analysis_signoffs
  FOR EACH ROW EXECUTE FUNCTION public.safety_append_only();

-- A signed/superseded JHA and its items are frozen. Only the review fields, needs_review (never turned back on),
-- the draft->signed transition and the signed->superseded transition may change.
CREATE OR REPLACE FUNCTION public.job_hazard_analyses_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' AND pg_trigger_depth() <= 1 THEN
      RAISE EXCEPTION 'a signed job hazard analysis cannot be deleted' USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.revision IS DISTINCT FROM OLD.revision THEN
    RAISE EXCEPTION 'job hazard analysis identity columns are immutable' USING ERRCODE = '55000';
  END IF;
  IF OLD.status = 'superseded' THEN
    IF (to_jsonb(NEW) - 'updated_at' - 'job_id' - 'created_by_member_id' - 'supersedes_id') IS DISTINCT FROM (to_jsonb(OLD) - 'updated_at' - 'job_id' - 'created_by_member_id' - 'supersedes_id') THEN
      RAISE EXCEPTION 'a superseded job hazard analysis cannot be changed' USING ERRCODE = '55000';
    END IF;
  ELSIF OLD.status = 'signed' THEN
    IF NEW.status NOT IN ('signed', 'superseded') THEN
      RAISE EXCEPTION 'a signed job hazard analysis cannot return to draft' USING ERRCODE = '55000';
    END IF;
    IF (to_jsonb(NEW) - 'updated_at' - 'status' - 'reviewed_by' - 'reviewed_at' - 'review_note' - 'job_id' - 'created_by_member_id' - 'supersedes_id')
       IS DISTINCT FROM
       (to_jsonb(OLD) - 'updated_at' - 'status' - 'reviewed_by' - 'reviewed_at' - 'review_note' - 'job_id' - 'created_by_member_id' - 'supersedes_id') THEN
      RAISE EXCEPTION 'a signed job hazard analysis cannot be edited: create a new revision' USING ERRCODE = '55000';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_job_hazard_analyses_guard ON public.job_hazard_analyses;
CREATE TRIGGER trg_job_hazard_analyses_guard BEFORE UPDATE OR DELETE ON public.job_hazard_analyses
  FOR EACH ROW EXECUTE FUNCTION public.job_hazard_analyses_guard();

CREATE OR REPLACE FUNCTION public.job_hazard_analysis_items_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_status text;
BEGIN
  IF pg_trigger_depth() > 1 AND TG_OP = 'DELETE' THEN RETURN OLD; END IF;   -- cascade from a deleted draft/account
  SELECT status INTO v_status FROM public.job_hazard_analyses WHERE id = (CASE WHEN TG_OP = 'DELETE' THEN OLD.jha_id ELSE NEW.jha_id END);
  IF v_status IS NOT NULL AND v_status <> 'draft' THEN
    RAISE EXCEPTION 'items of a signed job hazard analysis cannot be changed' USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
DROP TRIGGER IF EXISTS trg_job_hazard_analysis_items_guard ON public.job_hazard_analysis_items;
CREATE TRIGGER trg_job_hazard_analysis_items_guard BEFORE INSERT OR UPDATE OR DELETE ON public.job_hazard_analysis_items
  FOR EACH ROW EXECUTE FUNCTION public.job_hazard_analysis_items_guard();

-- Who may read a JHA: managers of the account, its author, or a technician on that job (lead or crew).
CREATE OR REPLACE FUNCTION public.safety_can_read_jha(p_jha uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.job_hazard_analyses a
     WHERE a.id = p_jha
       AND a.user_id = public.get_account_owner_id()
       AND (public.safety_can_manage()
            OR a.created_by = auth.uid()
            OR (a.job_id IS NOT NULL AND public.safety_is_on_job(a.job_id, public.get_my_team_member_id())))
  );
$$;
REVOKE ALL ON FUNCTION public.safety_can_read_jha(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.safety_can_read_jha(uuid) TO authenticated;

ALTER TABLE public.job_hazard_analyses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "jha_select" ON public.job_hazard_analyses;
CREATE POLICY "jha_select" ON public.job_hazard_analyses FOR SELECT TO authenticated
  USING (public.safety_can_read_jha(id));

ALTER TABLE public.job_hazard_analysis_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "jha_items_select" ON public.job_hazard_analysis_items;
CREATE POLICY "jha_items_select" ON public.job_hazard_analysis_items FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.safety_can_read_jha(jha_id));

ALTER TABLE public.job_hazard_analysis_signoffs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "jha_signoffs_select" ON public.job_hazard_analysis_signoffs;
CREATE POLICY "jha_signoffs_select" ON public.job_hazard_analysis_signoffs FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.safety_can_read_jha(jha_id));

REVOKE ALL ON public.job_hazard_analyses, public.job_hazard_analysis_items, public.job_hazard_analysis_signoffs FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.job_hazard_analyses, public.job_hazard_analysis_items, public.job_hazard_analysis_signoffs FROM authenticated;

-- =============================================================
-- 3) OSHA 300 side table + export log
-- =============================================================

CREATE TABLE IF NOT EXISTS public.safety_incident_osha_records (
  incident_id        uuid PRIMARY KEY REFERENCES public.safety_incidents(id) ON DELETE CASCADE,
  user_id            uuid NOT NULL,
  employee_member_id uuid REFERENCES public.team_members(id) ON DELETE SET NULL,
  employee_name      text CHECK (employee_name IS NULL OR char_length(btrim(employee_name)) BETWEEN 1 AND 120),
  job_title          text CHECK (job_title IS NULL OR char_length(job_title) <= 120),
  event_location     text CHECK (event_location IS NULL OR char_length(event_location) <= 200),
  injury_description text CHECK (injury_description IS NULL OR char_length(injury_description) <= 1000),
  determination      text NOT NULL DEFAULT 'pending' CHECK (determination IN ('pending', 'recordable', 'not_recordable')),
  outcome            text CHECK (outcome IS NULL OR outcome IN ('death', 'days_away', 'job_transfer_restriction', 'other_recordable')),
  injury_type        text CHECK (injury_type IS NULL OR injury_type IN ('injury', 'skin_disorder', 'respiratory', 'poisoning', 'hearing_loss', 'other_illness')),
  days_away          integer NOT NULL DEFAULT 0 CHECK (days_away BETWEEN 0 AND 3650),
  days_restricted    integer NOT NULL DEFAULT 0 CHECK (days_restricted BETWEEN 0 AND 3650),
  privacy_case       boolean NOT NULL DEFAULT false,
  determined_by      uuid,
  determined_at      timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT osha_recordable_complete CHECK (
    determination <> 'recordable'
    OR (outcome IS NOT NULL AND injury_type IS NOT NULL AND employee_name IS NOT NULL AND determined_by IS NOT NULL AND determined_at IS NOT NULL)),
  CONSTRAINT osha_not_recordable_clean CHECK (determination = 'recordable' OR (outcome IS NULL AND days_away = 0 AND days_restricted = 0)),
  CONSTRAINT osha_days_match_outcome CHECK (
    outcome IS NULL
    OR (outcome = 'days_away' AND days_away >= 1)
    OR (outcome = 'job_transfer_restriction' AND days_restricted >= 1)
    OR outcome IN ('death', 'other_recordable'))
);
CREATE INDEX IF NOT EXISTS idx_osha_records_user ON public.safety_incident_osha_records (user_id, determination);

CREATE TABLE IF NOT EXISTS public.safety_export_log (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('osha_300')),
  period     text NOT NULL CHECK (char_length(period) <= 40),
  row_count  integer NOT NULL CHECK (row_count >= 0),
  actor_id   uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_safety_export_log_user ON public.safety_export_log (user_id, created_at DESC);
DROP TRIGGER IF EXISTS trg_safety_export_log_append_only ON public.safety_export_log;
CREATE TRIGGER trg_safety_export_log_append_only BEFORE UPDATE OR DELETE ON public.safety_export_log
  FOR EACH ROW EXECUTE FUNCTION public.safety_append_only();

ALTER TABLE public.safety_incident_osha_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "osha_records_select" ON public.safety_incident_osha_records;
CREATE POLICY "osha_records_select" ON public.safety_incident_osha_records FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.safety_can_manage());

ALTER TABLE public.safety_export_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "safety_export_log_select" ON public.safety_export_log;
CREATE POLICY "safety_export_log_select" ON public.safety_export_log FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.safety_can_manage());

REVOKE ALL ON public.safety_incident_osha_records, public.safety_export_log FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.safety_incident_osha_records, public.safety_export_log FROM authenticated;

-- =============================================================
-- 4) Meeting RPCs
-- =============================================================

CREATE OR REPLACE FUNCTION public.safety_meeting_create(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_me uuid := public.get_my_team_member_id();
  v_job uuid := nullif(p ->> 'job_id', '')::uuid;
  v_type text := coalesce(nullif(p ->> 'meeting_type', ''), 'toolbox_talk');
  v_title text := btrim(coalesce(p ->> 'title', ''));
  v_held timestamptz := coalesce(nullif(p ->> 'held_at', '')::timestamptz, now());
  v_leader text;
  v_row public.safety_meetings%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000'; END IF;
  IF NOT public.safety_can_manage() THEN RAISE EXCEPTION 'You do not have permission to run safety meetings' USING ERRCODE = '42501'; END IF;
  IF v_type NOT IN ('toolbox_talk', 'safety_meeting', 'training', 'stand_down') THEN RAISE EXCEPTION 'Invalid meeting type' USING ERRCODE = '22023'; END IF;
  IF char_length(v_title) NOT BETWEEN 3 AND 140 THEN RAISE EXCEPTION 'The title must be 3 to 140 characters' USING ERRCODE = '22023'; END IF;
  IF v_held > now() + interval '1 day' THEN RAISE EXCEPTION 'The meeting date cannot be more than a day ahead' USING ERRCODE = '22023'; END IF;
  IF v_job IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.jobs WHERE id = v_job AND user_id = v_owner) THEN
    RAISE EXCEPTION 'Job not found' USING ERRCODE = 'P0002';
  END IF;
  SELECT tm.member_name INTO v_leader FROM public.team_members tm WHERE tm.id = v_me;
  INSERT INTO public.safety_meetings (user_id, meeting_type, title, notes, held_at, job_id, led_by_member_id, led_by_name, created_by)
  VALUES (v_owner, v_type, v_title, nullif(btrim(p ->> 'notes'), ''), v_held, v_job, v_me, left(v_leader, 120), auth.uid())
  RETURNING * INTO v_row;
  RETURN jsonb_build_object('success', true, 'id', v_row.id);
END;
$$;
REVOKE ALL ON FUNCTION public.safety_meeting_create(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.safety_meeting_create(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.safety_meeting_add_attendee(p_meeting uuid, p_member uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_m public.safety_meetings%ROWTYPE;
  v_name text;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000'; END IF;
  IF NOT public.safety_can_manage() THEN RAISE EXCEPTION 'You do not have permission to run safety meetings' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_m FROM public.safety_meetings WHERE id = p_meeting AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Meeting not found' USING ERRCODE = 'P0002'; END IF;
  IF v_m.status = 'closed' THEN RAISE EXCEPTION 'This meeting is closed' USING ERRCODE = '55000'; END IF;
  SELECT coalesce(nullif(btrim(member_name), ''), member_email) INTO v_name
    FROM public.team_members WHERE id = p_member AND account_owner_id = v_owner;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team member not found' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO public.safety_meeting_attendees (user_id, meeting_id, team_member_id, member_name)
  VALUES (v_owner, p_meeting, p_member, left(v_name, 120))
  ON CONFLICT (meeting_id, team_member_id) WHERE team_member_id IS NOT NULL DO NOTHING;
  RETURN jsonb_build_object('success', true);
END;
$$;
REVOKE ALL ON FUNCTION public.safety_meeting_add_attendee(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.safety_meeting_add_attendee(uuid, uuid) TO authenticated;

-- Technician signs in to an OPEN meeting of their own account. Idempotent: the first signature time is kept.
CREATE OR REPLACE FUNCTION public.safety_meeting_sign_in(p_meeting uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_me uuid := public.get_my_team_member_id();
  v_m public.safety_meetings%ROWTYPE;
  v_name text;
  v_signed timestamptz;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000'; END IF;
  IF v_me IS NULL THEN RAISE EXCEPTION 'Only team members can sign in to a meeting' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_m FROM public.safety_meetings WHERE id = p_meeting AND user_id = v_owner FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Meeting not found' USING ERRCODE = 'P0002'; END IF;
  IF v_m.status = 'closed' THEN RAISE EXCEPTION 'This meeting is closed' USING ERRCODE = '55000'; END IF;
  SELECT coalesce(nullif(btrim(member_name), ''), member_email) INTO v_name FROM public.team_members WHERE id = v_me;
  INSERT INTO public.safety_meeting_attendees (user_id, meeting_id, team_member_id, member_name, signed_at)
  VALUES (v_owner, p_meeting, v_me, left(v_name, 120), now())
  ON CONFLICT (meeting_id, team_member_id) WHERE team_member_id IS NOT NULL DO UPDATE
    SET signed_at = coalesce(public.safety_meeting_attendees.signed_at, EXCLUDED.signed_at)
  RETURNING signed_at INTO v_signed;
  RETURN jsonb_build_object('success', true, 'signed_at', v_signed);
END;
$$;
REVOKE ALL ON FUNCTION public.safety_meeting_sign_in(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.safety_meeting_sign_in(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.safety_meeting_close(p_meeting uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_m public.safety_meetings%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000'; END IF;
  IF NOT public.safety_can_manage() THEN RAISE EXCEPTION 'You do not have permission to run safety meetings' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_m FROM public.safety_meetings WHERE id = p_meeting AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Meeting not found' USING ERRCODE = 'P0002'; END IF;
  IF v_m.status = 'closed' THEN RETURN jsonb_build_object('success', true, 'already_closed', true); END IF;
  UPDATE public.safety_meetings SET status = 'closed', closed_at = now(), updated_at = now() WHERE id = p_meeting;
  RETURN jsonb_build_object('success', true, 'already_closed', false);
END;
$$;
REVOKE ALL ON FUNCTION public.safety_meeting_close(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.safety_meeting_close(uuid) TO authenticated;

-- =============================================================
-- 5) JHA RPCs
-- =============================================================

-- Validates the items payload and returns the first problem as text (NULL = valid). Mirror: validateJha() in core.ts.
CREATE OR REPLACE FUNCTION public._jha_items_problem(p_items jsonb)
RETURNS text
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_i jsonb;
  v_n integer := 0;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN RETURN 'items must be a list'; END IF;
  IF jsonb_array_length(p_items) > 50 THEN RETURN 'at most 50 items'; END IF;
  FOR v_i IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_n := v_n + 1;
    IF jsonb_typeof(v_i) <> 'object' THEN RETURN format('item %s is not an object', v_n); END IF;
    IF char_length(btrim(coalesce(v_i ->> 'hazard', ''))) NOT BETWEEN 3 AND 500 THEN RETURN format('item %s needs a hazard (3 to 500 characters)', v_n); END IF;
    IF char_length(btrim(coalesce(v_i ->> 'control', ''))) NOT BETWEEN 3 AND 500 THEN RETURN format('item %s needs a control (3 to 500 characters)', v_n); END IF;
    IF coalesce(v_i ->> 'control_type', '') NOT IN ('elimination', 'substitution', 'engineering', 'administrative', 'ppe') THEN RETURN format('item %s has an invalid control type', v_n); END IF;
    IF coalesce(v_i ->> 'risk_before', '') NOT IN ('low', 'medium', 'high', 'extreme') THEN RETURN format('item %s has an invalid risk before controls', v_n); END IF;
    IF coalesce(v_i ->> 'risk_after', '') NOT IN ('low', 'medium', 'high', 'extreme') THEN RETURN format('item %s has an invalid residual risk', v_n); END IF;
    IF public.safety_risk_rank(v_i ->> 'risk_after') > public.safety_risk_rank(v_i ->> 'risk_before') THEN
      RETURN format('item %s: residual risk cannot be higher than the risk before controls', v_n);
    END IF;
    IF char_length(coalesce(v_i ->> 'step', '')) > 300 THEN RETURN format('item %s: step is too long', v_n); END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

-- Create or update the single DRAFT of a job. p = { job_id, task_description, ppe_required: [], emergency_plan, items: [...] }
CREATE OR REPLACE FUNCTION public.jha_save(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_me uuid := public.get_my_team_member_id();
  v_job uuid := nullif(p ->> 'job_id', '')::uuid;
  v_task text := btrim(coalesce(p ->> 'task_description', ''));
  v_ppe text[];
  v_items jsonb := coalesce(p -> 'items', '[]'::jsonb);
  v_problem text;
  v_draft public.job_hazard_analyses%ROWTYPE;
  v_addr text;
  v_rev integer;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000'; END IF;
  IF v_job IS NULL THEN RAISE EXCEPTION 'A job is required' USING ERRCODE = '22023'; END IF;
  SELECT address INTO v_addr FROM public.jobs WHERE id = v_job AND user_id = v_owner;
  IF NOT FOUND THEN RAISE EXCEPTION 'Job not found' USING ERRCODE = 'P0002'; END IF;
  IF NOT public.safety_can_manage() AND NOT public.safety_is_on_job(v_job, v_me) THEN
    RAISE EXCEPTION 'You can only write a hazard analysis for your own jobs' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_task) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION 'Describe the task (5 to 1000 characters)' USING ERRCODE = '22023'; END IF;
  v_problem := public._jha_items_problem(v_items);
  IF v_problem IS NOT NULL THEN RAISE EXCEPTION '%', v_problem USING ERRCODE = '22023'; END IF;
  SELECT coalesce(array_agg(btrim(x)), '{}') INTO v_ppe FROM jsonb_array_elements_text(coalesce(p -> 'ppe_required', '[]'::jsonb)) AS x;
  IF NOT public.safety_text_array_ok(v_ppe, 20, 60) THEN RAISE EXCEPTION 'PPE list is invalid (max 20 items of up to 60 characters)' USING ERRCODE = '22023'; END IF;

  -- Serialise concurrent saves for the same job (double tap, two devices).
  PERFORM pg_advisory_xact_lock(hashtextextended('jha:' || v_job::text, 0));

  SELECT * INTO v_draft FROM public.job_hazard_analyses WHERE job_id = v_job AND status = 'draft';
  IF FOUND THEN
    IF v_draft.user_id <> v_owner THEN RAISE EXCEPTION 'Job not found' USING ERRCODE = 'P0002'; END IF;
    UPDATE public.job_hazard_analyses
       SET task_description = v_task, ppe_required = v_ppe, emergency_plan = nullif(btrim(p ->> 'emergency_plan'), ''), updated_at = now()
     WHERE id = v_draft.id;
    DELETE FROM public.job_hazard_analysis_items WHERE jha_id = v_draft.id;
    v_id := v_draft.id;
    v_rev := v_draft.revision;
  ELSE
    SELECT coalesce(max(revision), 0) + 1 INTO v_rev FROM public.job_hazard_analyses WHERE job_id = v_job;
    INSERT INTO public.job_hazard_analyses (user_id, job_id, site_address, revision, task_description, ppe_required, emergency_plan, created_by, created_by_member_id)
    VALUES (v_owner, v_job, left(v_addr, 300), v_rev, v_task, v_ppe, nullif(btrim(p ->> 'emergency_plan'), ''), auth.uid(), v_me)
    RETURNING id INTO v_id;
  END IF;

  INSERT INTO public.job_hazard_analysis_items (user_id, jha_id, position, step, hazard, risk_before, control, control_type, risk_after)
  SELECT v_owner, v_id, t.ord::int, nullif(btrim(t.item ->> 'step'), ''), btrim(t.item ->> 'hazard'), t.item ->> 'risk_before',
         btrim(t.item ->> 'control'), t.item ->> 'control_type', t.item ->> 'risk_after'
    FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(item, ord);

  RETURN jsonb_build_object('success', true, 'id', v_id, 'revision', v_rev);
END;
$$;
REVOKE ALL ON FUNCTION public.jha_save(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jha_save(jsonb) TO authenticated;

-- Author signs the draft. Locks it. Idempotent for the same signer on an already-signed row.
CREATE OR REPLACE FUNCTION public.jha_sign(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_me uuid := public.get_my_team_member_id();
  v_a public.job_hazard_analyses%ROWTYPE;
  v_name text;
  v_count integer;
  v_worst integer;
  v_problem text;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000'; END IF;
  SELECT * INTO v_a FROM public.job_hazard_analyses WHERE id = p_id AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Hazard analysis not found' USING ERRCODE = 'P0002'; END IF;
  IF NOT (public.safety_can_manage() OR v_a.created_by = auth.uid() OR (v_a.job_id IS NOT NULL AND public.safety_is_on_job(v_a.job_id, v_me))) THEN
    RAISE EXCEPTION 'You cannot sign this hazard analysis' USING ERRCODE = '42501';
  END IF;
  IF v_a.status <> 'draft' THEN
    IF EXISTS (SELECT 1 FROM public.job_hazard_analysis_signoffs WHERE jha_id = p_id AND signer_user_id = auth.uid() AND signer_role = 'author') THEN
      RETURN jsonb_build_object('success', true, 'already_signed', true, 'needs_review', v_a.needs_review);
    END IF;
    RAISE EXCEPTION 'This hazard analysis is already signed: use jha_revise to change it' USING ERRCODE = '55000';
  END IF;
  SELECT count(*), max(public.safety_risk_rank(risk_after)) INTO v_count, v_worst FROM public.job_hazard_analysis_items WHERE jha_id = p_id;
  IF v_count = 0 THEN RAISE EXCEPTION 'Add at least one hazard with a control before signing' USING ERRCODE = '22023'; END IF;
  SELECT public._jha_items_problem(coalesce(jsonb_agg(jsonb_build_object(
      'hazard', hazard, 'control', control, 'control_type', control_type, 'risk_before', risk_before, 'risk_after', risk_after, 'step', step)), '[]'::jsonb))
    INTO v_problem FROM public.job_hazard_analysis_items WHERE jha_id = p_id;
  IF v_problem IS NOT NULL THEN RAISE EXCEPTION '%', v_problem USING ERRCODE = '22023'; END IF;
  IF v_worst >= 4 THEN
    RAISE EXCEPTION 'A hazard is still rated extreme after controls: change the controls or stop work before signing' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(nullif(btrim(member_name), ''), member_email) INTO v_name FROM public.team_members WHERE id = v_me;
  v_name := coalesce(v_name, (SELECT email FROM auth.users WHERE id = auth.uid()), 'Account owner');

  UPDATE public.job_hazard_analyses
     SET status = 'signed', signed_at = now(), needs_review = (v_worst >= 3), updated_at = now()
   WHERE id = p_id;
  INSERT INTO public.job_hazard_analysis_signoffs (user_id, jha_id, team_member_id, signer_user_id, signer_name, signer_role)
  VALUES (v_owner, p_id, v_me, auth.uid(), left(v_name, 120), 'author');
  -- The previous signed revision of the same job is now superseded.
  IF v_a.job_id IS NOT NULL THEN
    UPDATE public.job_hazard_analyses SET status = 'superseded', updated_at = now()
     WHERE job_id = v_a.job_id AND user_id = v_owner AND status = 'signed' AND id <> p_id;
  END IF;
  RETURN jsonb_build_object('success', true, 'already_signed', false, 'needs_review', v_worst >= 3);
END;
$$;
REVOKE ALL ON FUNCTION public.jha_sign(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jha_sign(uuid) TO authenticated;

-- Crew acknowledgement ("I have read this JHA"). Only on a signed JHA, only for jobs the caller is on. Idempotent.
CREATE OR REPLACE FUNCTION public.jha_acknowledge(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_me uuid := public.get_my_team_member_id();
  v_a public.job_hazard_analyses%ROWTYPE;
  v_name text;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000'; END IF;
  SELECT * INTO v_a FROM public.job_hazard_analyses WHERE id = p_id AND user_id = v_owner;
  IF NOT FOUND THEN RAISE EXCEPTION 'Hazard analysis not found' USING ERRCODE = 'P0002'; END IF;
  IF v_a.status <> 'signed' THEN RAISE EXCEPTION 'Only the current signed hazard analysis can be acknowledged' USING ERRCODE = '55000'; END IF;
  IF v_me IS NULL OR v_a.job_id IS NULL OR NOT public.safety_is_on_job(v_a.job_id, v_me) THEN
    RAISE EXCEPTION 'You can only acknowledge a hazard analysis for your own jobs' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(nullif(btrim(member_name), ''), member_email) INTO v_name FROM public.team_members WHERE id = v_me;
  INSERT INTO public.job_hazard_analysis_signoffs (user_id, jha_id, team_member_id, signer_user_id, signer_name, signer_role)
  VALUES (v_owner, p_id, v_me, auth.uid(), left(coalesce(v_name, 'Team member'), 120), 'crew')
  ON CONFLICT (jha_id, signer_user_id, signer_role) DO NOTHING;
  RETURN jsonb_build_object('success', true);
END;
$$;
REVOKE ALL ON FUNCTION public.jha_acknowledge(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jha_acknowledge(uuid) TO authenticated;

-- Manager review of a signed JHA (clears the needs_review flag from the queue).
CREATE OR REPLACE FUNCTION public.jha_review(p_id uuid, p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_me uuid := public.get_my_team_member_id();
  v_a public.job_hazard_analyses%ROWTYPE;
  v_name text;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000'; END IF;
  IF NOT public.safety_can_manage() THEN RAISE EXCEPTION 'You do not have permission to review hazard analyses' USING ERRCODE = '42501'; END IF;
  IF char_length(coalesce(p_note, '')) > 1000 THEN RAISE EXCEPTION 'The note is too long' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_a FROM public.job_hazard_analyses WHERE id = p_id AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Hazard analysis not found' USING ERRCODE = 'P0002'; END IF;
  IF v_a.status <> 'signed' THEN RAISE EXCEPTION 'Only a signed hazard analysis can be reviewed' USING ERRCODE = '55000'; END IF;
  IF v_a.reviewed_at IS NOT NULL THEN RETURN jsonb_build_object('success', true, 'already_reviewed', true); END IF;
  SELECT coalesce(nullif(btrim(member_name), ''), member_email) INTO v_name FROM public.team_members WHERE id = v_me;
  v_name := coalesce(v_name, (SELECT email FROM auth.users WHERE id = auth.uid()), 'Account owner');
  UPDATE public.job_hazard_analyses SET reviewed_by = auth.uid(), reviewed_at = now(), review_note = nullif(btrim(p_note), ''), updated_at = now() WHERE id = p_id;
  INSERT INTO public.job_hazard_analysis_signoffs (user_id, jha_id, team_member_id, signer_user_id, signer_name, signer_role)
  VALUES (v_owner, p_id, v_me, auth.uid(), left(v_name, 120), 'reviewer')
  ON CONFLICT (jha_id, signer_user_id, signer_role) DO NOTHING;
  RETURN jsonb_build_object('success', true, 'already_reviewed', false);
END;
$$;
REVOKE ALL ON FUNCTION public.jha_review(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jha_review(uuid, text) TO authenticated;

-- Start a new draft revision from a signed one (copies task, PPE, plan and items). Idempotent: returns the open draft.
CREATE OR REPLACE FUNCTION public.jha_revise(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_me uuid := public.get_my_team_member_id();
  v_a public.job_hazard_analyses%ROWTYPE;
  v_draft uuid;
  v_new uuid;
  v_rev integer;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000'; END IF;
  SELECT * INTO v_a FROM public.job_hazard_analyses WHERE id = p_id AND user_id = v_owner;
  IF NOT FOUND THEN RAISE EXCEPTION 'Hazard analysis not found' USING ERRCODE = 'P0002'; END IF;
  IF v_a.job_id IS NULL THEN RAISE EXCEPTION 'The job of this hazard analysis was removed' USING ERRCODE = '55000'; END IF;
  IF NOT (public.safety_can_manage() OR public.safety_is_on_job(v_a.job_id, v_me)) THEN
    RAISE EXCEPTION 'You can only revise a hazard analysis for your own jobs' USING ERRCODE = '42501';
  END IF;
  IF v_a.status <> 'signed' THEN RAISE EXCEPTION 'Only the current signed hazard analysis can be revised' USING ERRCODE = '55000'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('jha:' || v_a.job_id::text, 0));
  SELECT id INTO v_draft FROM public.job_hazard_analyses WHERE job_id = v_a.job_id AND status = 'draft';
  IF FOUND THEN RETURN jsonb_build_object('success', true, 'id', v_draft, 'existing', true); END IF;
  SELECT coalesce(max(revision), 0) + 1 INTO v_rev FROM public.job_hazard_analyses WHERE job_id = v_a.job_id;
  INSERT INTO public.job_hazard_analyses (user_id, job_id, site_address, revision, task_description, ppe_required, emergency_plan, created_by, created_by_member_id, supersedes_id)
  VALUES (v_owner, v_a.job_id, v_a.site_address, v_rev, v_a.task_description, v_a.ppe_required, v_a.emergency_plan, auth.uid(), v_me, v_a.id)
  RETURNING id INTO v_new;
  INSERT INTO public.job_hazard_analysis_items (user_id, jha_id, position, step, hazard, risk_before, control, control_type, risk_after)
  SELECT user_id, v_new, position, step, hazard, risk_before, control, control_type, risk_after FROM public.job_hazard_analysis_items WHERE jha_id = v_a.id;
  RETURN jsonb_build_object('success', true, 'id', v_new, 'existing', false, 'revision', v_rev);
END;
$$;
REVOKE ALL ON FUNCTION public.jha_revise(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.jha_revise(uuid) TO authenticated;

-- =============================================================
-- 6) OSHA RPCs
-- =============================================================

-- Save the OSHA 300 facts for one incident (managers only). Setting 'recordable' extends retention (never shortens it).
CREATE OR REPLACE FUNCTION public.safety_osha_set_record(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_inc public.safety_incidents%ROWTYPE;
  v_id uuid := nullif(p ->> 'incident_id', '')::uuid;
  v_det text := coalesce(p ->> 'determination', 'pending');
  v_outcome text := nullif(p ->> 'outcome', '');
  v_type text := nullif(p ->> 'injury_type', '');
  v_away integer := coalesce(nullif(p ->> 'days_away', '')::int, 0);
  v_restr integer := coalesce(nullif(p ->> 'days_restricted', '')::int, 0);
  v_member uuid := nullif(p ->> 'employee_member_id', '')::uuid;
  v_name text := nullif(btrim(p ->> 'employee_name'), '');
  v_privacy boolean := coalesce((p ->> 'privacy_case')::boolean, false);
  v_tz text;
  v_year_end date;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000'; END IF;
  IF NOT public.safety_can_manage() THEN RAISE EXCEPTION 'You do not have permission to manage OSHA records' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_inc FROM public.safety_incidents WHERE id = v_id AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Incident not found' USING ERRCODE = 'P0002'; END IF;
  IF v_det NOT IN ('pending', 'recordable', 'not_recordable') THEN RAISE EXCEPTION 'Invalid determination' USING ERRCODE = '22023'; END IF;
  IF v_away < 0 OR v_restr < 0 OR v_away > 3650 OR v_restr > 3650 THEN RAISE EXCEPTION 'Invalid day counts' USING ERRCODE = '22023'; END IF;
  IF v_member IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.team_members WHERE id = v_member AND account_owner_id = v_owner) THEN RAISE EXCEPTION 'Team member not found' USING ERRCODE = 'P0002'; END IF;
    IF v_name IS NULL THEN SELECT coalesce(nullif(btrim(member_name), ''), member_email) INTO v_name FROM public.team_members WHERE id = v_member; END IF;
  END IF;
  IF v_det = 'recordable' THEN
    IF v_inc.category NOT IN ('injury', 'threat') THEN
      RAISE EXCEPTION 'Only an injury or threat incident can be recordable. A near miss or hazard report is not an injury or illness case' USING ERRCODE = '22023';
    END IF;
    IF v_outcome IS NULL OR v_type IS NULL OR v_name IS NULL THEN RAISE EXCEPTION 'A recordable case needs an employee name, an outcome and an injury type' USING ERRCODE = '22023'; END IF;
    IF v_outcome = 'days_away' AND v_away < 1 THEN RAISE EXCEPTION 'Days away needs at least 1 day' USING ERRCODE = '22023'; END IF;
    IF v_outcome = 'job_transfer_restriction' AND v_restr < 1 THEN RAISE EXCEPTION 'Job transfer or restriction needs at least 1 day' USING ERRCODE = '22023'; END IF;
  ELSE
    v_outcome := NULL; v_away := 0; v_restr := 0;
  END IF;

  INSERT INTO public.safety_incident_osha_records AS r
    (incident_id, user_id, employee_member_id, employee_name, job_title, event_location, injury_description, determination, outcome, injury_type,
     days_away, days_restricted, privacy_case, determined_by, determined_at)
  VALUES (v_id, v_owner, v_member, left(v_name, 120), left(nullif(btrim(p ->> 'job_title'), ''), 120), left(nullif(btrim(p ->> 'event_location'), ''), 200),
          left(nullif(btrim(p ->> 'injury_description'), ''), 1000), v_det, v_outcome, v_type, v_away, v_restr, v_privacy,
          CASE WHEN v_det = 'pending' THEN NULL ELSE auth.uid() END, CASE WHEN v_det = 'pending' THEN NULL ELSE now() END)
  ON CONFLICT (incident_id) DO UPDATE SET
    employee_member_id = EXCLUDED.employee_member_id, employee_name = EXCLUDED.employee_name, job_title = EXCLUDED.job_title,
    event_location = EXCLUDED.event_location, injury_description = EXCLUDED.injury_description, determination = EXCLUDED.determination,
    outcome = EXCLUDED.outcome, injury_type = EXCLUDED.injury_type, days_away = EXCLUDED.days_away, days_restricted = EXCLUDED.days_restricted,
    privacy_case = EXCLUDED.privacy_case, determined_by = EXCLUDED.determined_by, determined_at = EXCLUDED.determined_at, updated_at = now();

  IF v_det = 'recordable' THEN
    SELECT coalesce(timezone, 'UTC') INTO v_tz FROM public.safety_settings WHERE user_id = v_owner;
    v_year_end := ((date_trunc('year', v_inc.occurred_at AT TIME ZONE coalesce(v_tz, 'UTC')) + interval '6 years')::date);
    UPDATE public.safety_incidents SET retain_until = greatest(coalesce(retain_until, v_year_end), v_year_end), updated_at = now() WHERE id = v_id;
  END IF;
  RETURN jsonb_build_object('success', true);
END;
$$;
REVOKE ALL ON FUNCTION public.safety_osha_set_record(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.safety_osha_set_record(jsonb) TO authenticated;

-- OSHA 300 log rows for one calendar year (account timezone), managers only. Names of privacy cases are masked HERE so
-- the client never receives them in an export. Every call is logged. item 109 can call this RPC unchanged.
CREATE OR REPLACE FUNCTION public.safety_osha300_rows(p_year integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_tz text;
  v_rows jsonb;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000'; END IF;
  IF NOT public.safety_can_manage() THEN RAISE EXCEPTION 'You do not have permission to export OSHA records' USING ERRCODE = '42501'; END IF;
  IF p_year IS NULL OR p_year NOT BETWEEN 2000 AND 2100 THEN RAISE EXCEPTION 'Invalid year' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(timezone, 'UTC') INTO v_tz FROM public.safety_settings WHERE user_id = v_owner;
  v_tz := coalesce(v_tz, 'UTC');

  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'case_number', i.case_number,
      'employee_name', CASE WHEN r.privacy_case THEN 'Privacy Case' ELSE r.employee_name END,
      'job_title', CASE WHEN r.privacy_case THEN NULL ELSE r.job_title END,
      'occurred_on', ((i.occurred_at AT TIME ZONE v_tz)::date)::text,
      'event_location', r.event_location,
      'injury_description', CASE WHEN r.privacy_case THEN NULL ELSE r.injury_description END,
      'outcome', r.outcome,
      'days_away', r.days_away,
      'days_restricted', r.days_restricted,
      'injury_type', r.injury_type,
      'privacy_case', r.privacy_case
    ) ORDER BY i.case_number), '[]'::jsonb)
    INTO v_rows
    FROM public.safety_incident_osha_records r
    JOIN public.safety_incidents i ON i.id = r.incident_id
   WHERE r.user_id = v_owner AND r.determination = 'recordable'
     AND extract(year FROM (i.occurred_at AT TIME ZONE v_tz)) = p_year;

  INSERT INTO public.safety_export_log (user_id, kind, period, row_count, actor_id)
  VALUES (v_owner, 'osha_300', p_year::text, jsonb_array_length(v_rows), auth.uid());
  RETURN jsonb_build_object('year', p_year, 'timezone', v_tz, 'rows', v_rows);
END;
$$;
REVOKE ALL ON FUNCTION public.safety_osha300_rows(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.safety_osha300_rows(integer) TO authenticated;

-- =============================================================
-- 7) Staff report
-- =============================================================

-- Counts only (no names). Rates are computed in the client from these counts: src/lib/safetyManagement/core.ts.
CREATE OR REPLACE FUNCTION public.safety_staff_report(p_from date, p_to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_from timestamptz;
  v_to timestamptz;
  v_out jsonb;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000'; END IF;
  IF NOT public.safety_can_manage() THEN RAISE EXCEPTION 'You do not have permission to view the safety report' USING ERRCODE = '42501'; END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from OR p_to - p_from > 800 THEN RAISE EXCEPTION 'Invalid date range (max 800 days)' USING ERRCODE = '22023'; END IF;
  v_from := p_from::timestamptz;
  v_to := (p_to + 1)::timestamptz;

  SELECT jsonb_build_object(
    'from', p_from, 'to', p_to,
    'meetings', (SELECT jsonb_build_object(
        'total', count(*),
        'closed', count(*) FILTER (WHERE m.status = 'closed'),
        'attendee_rows', coalesce(sum(a.n), 0),
        'signed_rows', coalesce(sum(a.s), 0))
      FROM public.safety_meetings m
      LEFT JOIN LATERAL (SELECT count(*) AS n, count(*) FILTER (WHERE signed_at IS NOT NULL) AS s FROM public.safety_meeting_attendees WHERE meeting_id = m.id) a ON true
      WHERE m.user_id = v_owner AND m.held_at >= v_from AND m.held_at < v_to),
    'jobs', (SELECT jsonb_build_object(
        'completed', count(*),
        'completed_with_signed_jha', count(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM public.job_hazard_analyses h WHERE h.job_id = j.id AND h.status IN ('signed', 'superseded'))))
      FROM public.jobs j
      WHERE j.user_id = v_owner AND j.job_status = 'completed' AND j.scheduled_datetime >= v_from AND j.scheduled_datetime < v_to),
    'jha', (SELECT jsonb_build_object(
        'signed', count(*) FILTER (WHERE status IN ('signed', 'superseded')),
        'drafts', count(*) FILTER (WHERE status = 'draft'),
        'needs_review', count(*) FILTER (WHERE status = 'signed' AND needs_review AND reviewed_at IS NULL))
      FROM public.job_hazard_analyses WHERE user_id = v_owner AND created_at >= v_from AND created_at < v_to),
    'incidents', (SELECT jsonb_build_object(
        'total', count(*),
        'open', count(*) FILTER (WHERE s.status <> 'closed'),
        'by_category', (SELECT coalesce(jsonb_object_agg(c.category, c.n), '{}'::jsonb)
                          FROM (SELECT category, count(*) AS n FROM public.safety_incidents
                                 WHERE user_id = v_owner AND occurred_at >= v_from AND occurred_at < v_to GROUP BY category) c))
      FROM public.safety_incidents s WHERE s.user_id = v_owner AND s.occurred_at >= v_from AND s.occurred_at < v_to),
    'osha', (SELECT jsonb_build_object(
        'recordable', count(*) FILTER (WHERE r.determination = 'recordable'),
        'pending', count(*) FILTER (WHERE r.determination = 'pending'),
        'days_away', coalesce(sum(r.days_away) FILTER (WHERE r.determination = 'recordable'), 0),
        'days_restricted', coalesce(sum(r.days_restricted) FILTER (WHERE r.determination = 'recordable'), 0))
      FROM public.safety_incident_osha_records r JOIN public.safety_incidents i ON i.id = r.incident_id
      WHERE r.user_id = v_owner AND i.occurred_at >= v_from AND i.occurred_at < v_to),
    'injury_incidents_without_osha_decision', (SELECT count(*) FROM public.safety_incidents i
        WHERE i.user_id = v_owner AND i.category = 'injury' AND i.occurred_at >= v_from AND i.occurred_at < v_to
          AND NOT EXISTS (SELECT 1 FROM public.safety_incident_osha_records r WHERE r.incident_id = i.id AND r.determination <> 'pending'))
  ) INTO v_out;
  RETURN v_out;
END;
$$;
REVOKE ALL ON FUNCTION public.safety_staff_report(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.safety_staff_report(date, date) TO authenticated;

/* ROLLBACK (manual; destroys safety records, run only on a database where this migration was never used in production):
  DROP FUNCTION IF EXISTS public.safety_staff_report(date, date), public.safety_osha300_rows(integer), public.safety_osha_set_record(jsonb),
    public.jha_revise(uuid), public.jha_review(uuid, text), public.jha_acknowledge(uuid), public.jha_sign(uuid), public.jha_save(jsonb),
    public._jha_items_problem(jsonb), public.safety_meeting_close(uuid), public.safety_meeting_sign_in(uuid),
    public.safety_meeting_add_attendee(uuid, uuid), public.safety_meeting_create(jsonb);
  DROP TABLE IF EXISTS public.safety_export_log, public.safety_incident_osha_records, public.job_hazard_analysis_signoffs,
    public.job_hazard_analysis_items, public.job_hazard_analyses, public.safety_meeting_attendees, public.safety_meetings CASCADE;
  DROP FUNCTION IF EXISTS public.safety_can_read_jha(uuid), public.job_hazard_analysis_items_guard(), public.job_hazard_analyses_guard(),
    public.safety_meeting_attendees_guard(), public.safety_meetings_guard(), public.safety_risk_rank(text), public.safety_text_array_ok(text[], integer, integer);
*/
