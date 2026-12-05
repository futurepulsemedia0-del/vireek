/*
  # Talent Network hiring — OPTIONAL drug-screening step (status + consent record only)

  [COUNSEL] Read before changing anything. Drug-screening law differs by country, state and sometimes city
  (when it may be asked, which roles, notice and consent wording, what may be done with a result, retention,
  adverse-action steps). Vireek records NO legal conclusion and gives no advice. TODO(counsel): jurisdiction
  notes live in docs/hr/drug-screening.md and are blank until counsel fills them in.

  ## Where this sits
  The Talent Network hiring flow already exists (20271201000000_talent_network.sql): postings → applications →
  offer → hire, with a background-check step and talent_compute_compliance() as the hire gate.
  This migration adds ONE more optional step beside it. It does not touch talent_compute_compliance(),
  talent_hire_applicant(), talent_get_applicant() or talent_application_events, so:
    - the hire gate is unchanged (a screening status neither allows nor blocks a hire),
    - nothing here appears in applicant views that managers can open,
    - no automatic rejection or "adverse" decision is created.
  (Vireek's own staff hiring, job_applications in 20270411000000_hiring.sql, is a separate platform-level flow
  and is not changed.)

  ## Data kept (minimal on purpose)
  Per application: status ('not_required' | 'pending' | 'passed' | 'failed'), the date consent was given,
  an optional short reference to the consent form version, who recorded it and when.
  NEVER stored: test results or panels, substances, lab or vendor names, specimen ids, reports, documents,
  free-text notes. 'pending' is added to the requested not_required / passed / failed so a screening in
  progress can be recorded honestly.

  ## Rules enforced here (the UI only mirrors them)
  - Consent first: pending / passed / failed cannot be recorded without a consent date.
  - Only after a conditional offer: pending / passed / failed only while the application is 'offer' or 'hired'
    (same stance the background-check step takes). TODO(counsel): confirm timing per jurisdiction.
  - Restricted access: account OWNER only (profiles.role = 'owner'). Admins and team members, including those
    with can_manage_team or can_view_billing, get nothing. The candidate cannot read it through this table.
  - Clients cannot write. Every change goes through talent_set_drug_screening() and is logged in an
    append-only table with the previous and new status (never a result).

  ## Rollback (manual; deletes the screening records and their log — owner sign-off first) [COUNSEL]
    DROP FUNCTION IF EXISTS public.talent_set_drug_screening(uuid, text, date, text);
    DROP FUNCTION IF EXISTS public.talent_get_drug_screening(uuid);
    DROP TABLE IF EXISTS public.talent_drug_screening_events;
    DROP TABLE IF EXISTS public.talent_drug_screenings;
*/

-- =============================================================
-- TABLES
-- =============================================================

CREATE TABLE IF NOT EXISTS talent_drug_screenings (
  application_id uuid PRIMARY KEY REFERENCES talent_applications(id) ON DELETE CASCADE,
  account_owner_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'not_required' CHECK (status IN ('not_required', 'pending', 'passed', 'failed')),
  consent_on date,
  consent_form_ref text CHECK (consent_form_ref IS NULL OR char_length(consent_form_ref) BETWEEN 1 AND 40),
  consent_recorded_by uuid,
  consent_recorded_at timestamptz,
  status_changed_by uuid,
  status_changed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tds_consent_before_screening CHECK (status = 'not_required' OR consent_on IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_tds_owner ON talent_drug_screenings (account_owner_id, status);

-- Append-only: status moves only. No result, no note, no vendor.
CREATE TABLE IF NOT EXISTS talent_drug_screening_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES talent_applications(id) ON DELETE CASCADE,
  account_owner_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  from_status text NOT NULL CHECK (from_status IN ('not_required', 'pending', 'passed', 'failed')),
  to_status text NOT NULL CHECK (to_status IN ('not_required', 'pending', 'passed', 'failed')),
  actor_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tdse_application ON talent_drug_screening_events (application_id, created_at DESC);

-- =============================================================
-- RLS — owner reads, nobody writes directly
-- =============================================================

ALTER TABLE talent_drug_screenings ENABLE ROW LEVEL SECURITY;
ALTER TABLE talent_drug_screening_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tds_owner_select" ON talent_drug_screenings;
CREATE POLICY "tds_owner_select" ON talent_drug_screenings FOR SELECT TO authenticated
  USING (account_owner_id = auth.uid() AND public.hr_is_owner());

DROP POLICY IF EXISTS "tdse_owner_select" ON talent_drug_screening_events;
CREATE POLICY "tdse_owner_select" ON talent_drug_screening_events FOR SELECT TO authenticated
  USING (account_owner_id = auth.uid() AND public.hr_is_owner());

REVOKE ALL ON talent_drug_screenings, talent_drug_screening_events FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON talent_drug_screenings, talent_drug_screening_events FROM authenticated;
GRANT SELECT ON talent_drug_screenings, talent_drug_screening_events TO authenticated;

-- =============================================================
-- TRIGGERS
-- =============================================================

-- Keys never move; updated_at is stamped.
CREATE OR REPLACE FUNCTION public.talent_drug_screening_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.application_id := OLD.application_id;
  NEW.account_owner_id := OLD.account_owner_id;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tds_guard ON talent_drug_screenings;
CREATE TRIGGER trg_tds_guard BEFORE UPDATE ON talent_drug_screenings
  FOR EACH ROW EXECUTE FUNCTION public.talent_drug_screening_guard();

-- The log can be read, never changed.
CREATE OR REPLACE FUNCTION public.talent_drug_screening_events_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'drug_screening_log_immutable' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_tdse_immutable ON talent_drug_screening_events;
CREATE TRIGGER trg_tdse_immutable BEFORE UPDATE ON talent_drug_screening_events
  FOR EACH ROW EXECUTE FUNCTION public.talent_drug_screening_events_immutable();

-- =============================================================
-- RPC: read (owner only). A missing row reads as "not_required".
-- =============================================================

CREATE OR REPLACE FUNCTION public.talent_get_drug_screening(p_application_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_app talent_applications%ROWTYPE;
  v_row talent_drug_screenings%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.hr_is_owner() THEN
    RAISE EXCEPTION 'drug_screening_forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_app FROM talent_applications WHERE id = p_application_id AND account_owner_id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'drug_screening_forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_row FROM talent_drug_screenings WHERE application_id = p_application_id;
  RETURN jsonb_build_object(
    'application_id', p_application_id,
    'application_status', v_app.status,
    'status', COALESCE(v_row.status, 'not_required'),
    'consent_on', v_row.consent_on,
    'consent_form_ref', v_row.consent_form_ref,
    'status_changed_at', v_row.status_changed_at
  );
END;
$$;

-- =============================================================
-- RPC: set status + consent (owner only). Idempotent for an unchanged status.
-- =============================================================

CREATE OR REPLACE FUNCTION public.talent_set_drug_screening(
  p_application_id uuid,
  p_status text,
  p_consent_on date DEFAULT NULL,
  p_consent_form_ref text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_app talent_applications%ROWTYPE;
  v_old talent_drug_screenings%ROWTYPE;
  v_have boolean;
  v_from text;
  v_consent_on date;
  v_ref text := NULLIF(btrim(COALESCE(p_consent_form_ref, '')), '');
BEGIN
  IF v_uid IS NULL OR NOT public.hr_is_owner() THEN
    RAISE EXCEPTION 'drug_screening_forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('not_required', 'pending', 'passed', 'failed') THEN
    RAISE EXCEPTION 'drug_screening_invalid_status' USING ERRCODE = '22023';
  END IF;
  IF v_ref IS NOT NULL AND char_length(v_ref) > 40 THEN
    RAISE EXCEPTION 'drug_screening_invalid_form_ref' USING ERRCODE = '22023';
  END IF;

  -- Lock the application row so two owners/tabs cannot interleave a change.
  SELECT * INTO v_app FROM talent_applications WHERE id = p_application_id AND account_owner_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'drug_screening_forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_old FROM talent_drug_screenings WHERE application_id = p_application_id FOR UPDATE;
  v_have := FOUND;
  v_from := CASE WHEN v_have THEN v_old.status ELSE 'not_required' END;

  -- Nothing recorded and nothing to record: do not create an empty row.
  IF NOT v_have AND p_status = 'not_required' AND p_consent_on IS NULL THEN
    RETURN public.talent_get_drug_screening(p_application_id);
  END IF;

  IF p_status <> 'not_required' AND v_app.status NOT IN ('offer', 'hired') THEN
    RAISE EXCEPTION 'drug_screening_after_offer_only' USING ERRCODE = '22023';
  END IF;

  -- +1 day tolerates owners whose local date is ahead of the database (UTC) date.
  IF p_consent_on IS NOT NULL AND (p_consent_on > current_date + 1 OR p_consent_on < current_date - 366) THEN
    RAISE EXCEPTION 'drug_screening_invalid_consent_date' USING ERRCODE = '22023';
  END IF;
  v_consent_on := COALESCE(p_consent_on, CASE WHEN v_have THEN v_old.consent_on ELSE NULL END);
  IF p_status <> 'not_required' AND v_consent_on IS NULL THEN
    RAISE EXCEPTION 'drug_screening_consent_required' USING ERRCODE = '22023';
  END IF;

  IF NOT v_have THEN
    INSERT INTO talent_drug_screenings
      (application_id, account_owner_id, status, consent_on, consent_form_ref,
       consent_recorded_by, consent_recorded_at, status_changed_by, status_changed_at)
    VALUES
      (p_application_id, v_uid, p_status, v_consent_on, v_ref,
       CASE WHEN v_consent_on IS NOT NULL THEN v_uid END, CASE WHEN v_consent_on IS NOT NULL THEN now() END, v_uid, now());
  ELSE
    UPDATE talent_drug_screenings SET
      status = p_status,
      consent_on = v_consent_on,
      consent_form_ref = CASE WHEN p_consent_on IS NOT NULL THEN v_ref ELSE consent_form_ref END,
      consent_recorded_by = CASE WHEN p_consent_on IS NOT NULL AND p_consent_on IS DISTINCT FROM v_old.consent_on THEN v_uid ELSE consent_recorded_by END,
      consent_recorded_at = CASE WHEN p_consent_on IS NOT NULL AND p_consent_on IS DISTINCT FROM v_old.consent_on THEN now() ELSE consent_recorded_at END,
      status_changed_by = CASE WHEN p_status IS DISTINCT FROM v_old.status THEN v_uid ELSE status_changed_by END,
      status_changed_at = CASE WHEN p_status IS DISTINCT FROM v_old.status THEN now() ELSE status_changed_at END
    WHERE application_id = p_application_id;
  END IF;

  IF p_status IS DISTINCT FROM v_from THEN
    INSERT INTO talent_drug_screening_events (application_id, account_owner_id, from_status, to_status, actor_user_id)
    VALUES (p_application_id, v_uid, v_from, p_status, v_uid);
  END IF;

  RETURN public.talent_get_drug_screening(p_application_id);
END;
$$;

-- =============================================================
-- GRANTS — authenticated only
-- =============================================================

REVOKE ALL ON FUNCTION public.talent_drug_screening_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.talent_drug_screening_events_immutable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.talent_get_drug_screening(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.talent_get_drug_screening(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.talent_set_drug_screening(uuid, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.talent_set_drug_screening(uuid, text, date, text) TO authenticated;

COMMENT ON TABLE talent_drug_screenings IS
  'Optional drug-screening STATUS and consent date per application. No results, substances, vendors or documents. Owner only. Not part of the hire gate. [COUNSEL]';
