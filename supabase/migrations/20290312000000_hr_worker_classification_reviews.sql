/*
  # HR — worker-classification review records (employee vs. contractor) + annual reminder

  [COUNSEL] Read before changing anything.

  ## What this is
  A RECORD KEEPER for the account owner. For each technician / staff member the owner can write down:
    - what the business has recorded (employee / contractor / needs advice),
    - the basis for that record (free text),
    - a staff checklist of factual statements about the working relationship (yes / no / unsure),
    - the review date and the next review date (default: 12 months, never more than 366 days).
  It NEVER decides, scores, suggests or verifies a classification. No factor is weighted, nothing is
  summed, and no column or function turns the answers into an outcome. Whether a person is an employee or
  a contractor is a legal question that depends on jurisdiction: TODO(counsel).

  ## What already exists (NOT duplicated, NOT changed)
  - employees.employment_type ('w2' | '1099')                 20261204000000_payroll.sql   (payroll treatment)
  - labor_worker_classifications (pay-rule flag for overtime / prevailing-wage signals)
                                                              20290307000000_labor_compliance_signals.sql
  - talent_compute_compliance(): informational 1099 reminder at hire time (20271201000000_talent_network.sql)
  This table is a separate, dated review history. It does not write to any of them. The UI shows a neutral
  "payroll record differs" notice when employees.employment_type disagrees with the latest HR record.

  ## Security — OWNER ONLY (same gate as /dashboard/hr)
  - Rows: user_id = account owner. Readable only by that owner (profiles.role = 'owner' and user_id = auth.uid()).
    Admins and team members with can_manage_team / can_view_billing get nothing, on purpose.
  - Clients cannot INSERT / UPDATE / DELETE. Writes go through hr_record_classification_review().
  - Reviews are append-only history. A trigger allows exactly one change on an existing row: reminder_sent_at.
  - The reminder notification names the employee and says a review is due. It never states the recorded status.

  ## Rollback (manual; deletes review history — do not run on a live account without owner sign-off) [COUNSEL]
    DROP FUNCTION IF EXISTS public.hr_notify_due_classification_reviews();
    DROP FUNCTION IF EXISTS public.hr_record_classification_review(uuid, text, text, jsonb, date, date, text);
    DROP FUNCTION IF EXISTS public.hr_validate_classification_factors(jsonb);
    DROP VIEW IF EXISTS public.hr_classification_current;
    DROP TABLE IF EXISTS public.hr_classification_reviews;
*/

-- =============================================================
-- TABLE
-- =============================================================

CREATE TABLE IF NOT EXISTS hr_classification_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  -- What THE BUSINESS recorded. Vireek does not decide or verify this.
  recorded_status text NOT NULL CHECK (recorded_status IN ('employee', 'contractor', 'needs_advice')),
  basis_note text NOT NULL CHECK (char_length(btrim(basis_note)) BETWEEN 1 AND 1000),
  -- Checklist answers: { "<factor_key>": "yes" | "no" | "unsure" }. The factor list lives in src/lib/hrClassification.ts.
  factor_set_version text NOT NULL CHECK (factor_set_version ~ '^[a-z0-9._-]{1,40}$'),
  factors jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(factors) = 'object'),
  reviewed_on date NOT NULL,
  next_review_due date NOT NULL,
  recorded_by uuid DEFAULT auth.uid(),
  reminder_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hr_class_due_after_review CHECK (next_review_due > reviewed_on AND next_review_due <= reviewed_on + 366)
);

CREATE INDEX IF NOT EXISTS idx_hr_class_employee ON hr_classification_reviews (employee_id, reviewed_on DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hr_class_owner_due ON hr_classification_reviews (user_id, next_review_due);

-- Latest review per employee. security_invoker: the caller's RLS applies (owner only).
CREATE OR REPLACE VIEW hr_classification_current WITH (security_invoker = true) AS
SELECT DISTINCT ON (r.employee_id)
  r.id, r.user_id, r.employee_id, r.recorded_status, r.basis_note, r.factor_set_version, r.factors,
  r.reviewed_on, r.next_review_due, r.created_at
FROM hr_classification_reviews r
ORDER BY r.employee_id, r.reviewed_on DESC, r.created_at DESC;

-- =============================================================
-- RLS — owner reads, nobody writes directly
-- =============================================================

ALTER TABLE hr_classification_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "hr_class_owner_select" ON hr_classification_reviews;
CREATE POLICY "hr_class_owner_select" ON hr_classification_reviews FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.hr_is_owner());

REVOKE ALL ON hr_classification_reviews FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON hr_classification_reviews FROM authenticated;
GRANT SELECT ON hr_classification_reviews TO authenticated;

REVOKE ALL ON hr_classification_current FROM PUBLIC, anon;
GRANT SELECT ON hr_classification_current TO authenticated;

-- =============================================================
-- TRIGGER — history is append-only; only reminder_sent_at may change
-- =============================================================

CREATE OR REPLACE FUNCTION public.hr_class_review_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.employee_id IS DISTINCT FROM OLD.employee_id
     OR NEW.recorded_status IS DISTINCT FROM OLD.recorded_status
     OR NEW.basis_note IS DISTINCT FROM OLD.basis_note
     OR NEW.factor_set_version IS DISTINCT FROM OLD.factor_set_version
     OR NEW.factors IS DISTINCT FROM OLD.factors
     OR NEW.reviewed_on IS DISTINCT FROM OLD.reviewed_on
     OR NEW.next_review_due IS DISTINCT FROM OLD.next_review_due
     OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'hr_class_review_immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_hr_class_review_guard ON hr_classification_reviews;
CREATE TRIGGER trg_hr_class_review_guard BEFORE UPDATE ON hr_classification_reviews
  FOR EACH ROW EXECUTE FUNCTION public.hr_class_review_guard();

-- =============================================================
-- Checklist validation: shape only. The wording / list of factors is owned by the app (and by counsel).
-- =============================================================

CREATE OR REPLACE FUNCTION public.hr_validate_classification_factors(p_factors jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  e record;
BEGIN
  IF p_factors IS NULL THEN RETURN '{}'::jsonb; END IF;
  IF jsonb_typeof(p_factors) <> 'object' THEN RAISE EXCEPTION 'hr_invalid_factors' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(p_factors)) > 40 THEN RAISE EXCEPTION 'hr_invalid_factors' USING ERRCODE = '22023'; END IF;
  FOR e IN SELECT key, value FROM jsonb_each(p_factors) LOOP
    IF e.key !~ '^[a-z][a-z0-9_]{1,49}$'
       OR jsonb_typeof(e.value) <> 'string'
       OR (e.value #>> '{}') NOT IN ('yes', 'no', 'unsure') THEN
      RAISE EXCEPTION 'hr_invalid_factors' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  RETURN p_factors;
END;
$$;

-- =============================================================
-- RPC: record a review (owner only). Never computes an outcome.
-- =============================================================

CREATE OR REPLACE FUNCTION public.hr_record_classification_review(
  p_employee_id uuid,
  p_status text,
  p_basis text,
  p_factors jsonb,
  p_reviewed_on date,
  p_next_due date DEFAULT NULL,
  p_factor_set_version text DEFAULT 'v1-draft'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_basis text := btrim(COALESCE(p_basis, ''));
  v_due date;
  v_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.hr_is_owner() THEN RAISE EXCEPTION 'hr_forbidden' USING ERRCODE = '42501'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('employee', 'contractor', 'needs_advice') THEN
    RAISE EXCEPTION 'hr_invalid_classification_status' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_basis) < 1 OR char_length(v_basis) > 1000 THEN
    RAISE EXCEPTION 'hr_basis_required' USING ERRCODE = '22023';
  END IF;
  -- +1 day tolerates owners whose local date is ahead of the database (UTC) date.
  IF p_reviewed_on IS NULL OR p_reviewed_on > current_date + 1 OR p_reviewed_on < current_date - 366 THEN
    RAISE EXCEPTION 'hr_invalid_review_date' USING ERRCODE = '22023';
  END IF;
  v_due := COALESCE(p_next_due, (p_reviewed_on + interval '1 year')::date);
  IF v_due <= p_reviewed_on OR v_due > p_reviewed_on + 366 THEN
    RAISE EXCEPTION 'hr_invalid_next_review' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM employees WHERE id = p_employee_id AND user_id = v_uid AND active) THEN
    RAISE EXCEPTION 'hr_employee_not_found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO hr_classification_reviews
    (user_id, employee_id, recorded_status, basis_note, factor_set_version, factors, reviewed_on, next_review_due, recorded_by)
  VALUES
    (v_uid, p_employee_id, p_status, v_basis, COALESCE(NULLIF(btrim(p_factor_set_version), ''), 'v1-draft'),
     public.hr_validate_classification_factors(p_factors), p_reviewed_on, v_due, v_uid)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- =============================================================
-- RPC: annual reminder (in-app). Idempotent: one notification per review row.
-- Only the LATEST review of each active employee can trigger a reminder.
-- =============================================================

CREATE OR REPLACE FUNCTION public.hr_notify_due_classification_reviews()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_count integer := 0;
  r record;
BEGIN
  IF v_uid IS NULL OR NOT public.hr_is_owner() THEN RAISE EXCEPTION 'hr_forbidden' USING ERRCODE = '42501'; END IF;
  FOR r IN
    SELECT c.id, c.next_review_due, e.full_name
      FROM hr_classification_current c
      JOIN hr_classification_reviews v ON v.id = c.id
      JOIN employees e ON e.id = c.employee_id
     WHERE v.user_id = v_uid AND e.user_id = v_uid AND e.active
       AND v.reminder_sent_at IS NULL
       AND c.next_review_due <= current_date + 14
     ORDER BY c.next_review_due
     LIMIT 50
  LOOP
    INSERT INTO notifications (user_id, type, title, message, action_url)
    VALUES (
      v_uid, 'hr_classification_review_due', 'Worker classification review due',
      r.full_name || CASE WHEN r.next_review_due < current_date THEN ' · was due ' ELSE ' · due ' END || to_char(r.next_review_due, 'Mon DD'),
      '/dashboard/hr?tab=classification'
    );
    UPDATE hr_classification_reviews SET reminder_sent_at = now() WHERE id = r.id;
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;

-- =============================================================
-- GRANTS — authenticated only
-- =============================================================

REVOKE ALL ON FUNCTION public.hr_class_review_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hr_validate_classification_factors(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hr_validate_classification_factors(jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.hr_record_classification_review(uuid, text, text, jsonb, date, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hr_record_classification_review(uuid, text, text, jsonb, date, date, text) TO authenticated;
REVOKE ALL ON FUNCTION public.hr_notify_due_classification_reviews() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hr_notify_due_classification_reviews() TO authenticated;

COMMENT ON TABLE hr_classification_reviews IS
  'Owner-only history of what the business recorded about a worker (employee / contractor / needs advice), the basis, and a yes/no/unsure fact checklist. Vireek never determines, scores or verifies classification. [COUNSEL]';
