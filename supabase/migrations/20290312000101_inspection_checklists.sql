/*
  # Inspection checklists (template builder -> attach to jobs -> inspection report)

  ## Why
  The existing form builder (field_form_templates) has pass/fail + N/A + photo
  fields, but no sections, no "photo required" per item, no explicit attach-to-job
  step, and no structured per-item result that the inspection report can read.
  This migration adds exactly that, and nothing else:

  - inspection_checklist_templates : office-authored templates (trade, sections,
    items; each item has allow_na and photo = never | on_fail | always).
  - job_inspection_checklists      : a template ATTACHED to one job. The template
    is copied (snapshot) at attach time, so later template edits never change a
    checklist a technician already started. Answers live in `answers`.
  - inspection-reports (edge function) reads job_inspection_checklists when it
    compiles a report, so failed items and their photos appear in the report.

  ## Access model
  - SELECT: any member of the account (user_id = get_account_owner_id()).
  - NO direct INSERT/UPDATE/DELETE policies: every write goes through the
    SECURITY DEFINER functions below, which re-derive the account from
    auth.uid() and validate shape, enums, item ids and photo paths. This is what
    stops a client from forging results or pointing a photo at another tenant's
    storage object (reports later sign those paths with the service role).
  - Template management requires can_manage_field_forms() (owner or
    can_edit_business_profile), same gate as the form builder.

  ## Depends on
  20260821101135_create_data_tables.sql (jobs, profiles)
  20270411000000_form_builder.sql (can_manage_field_forms)
  get_account_owner_id()

  ## Rollback
  DROP FUNCTION IF EXISTS for the 7 functions below, then
  DROP TABLE IF EXISTS job_inspection_checklists, inspection_checklist_templates;
  (No existing table is altered.)
*/

-- =============================================================
-- 1. SCHEMA VALIDATOR  (NULL = valid, otherwise a short message)
--    {"sections":[{"id","title","items":[{"id","label","photo","allow_na"}]}]}
-- =============================================================
CREATE OR REPLACE FUNCTION public.inspection_checklist_schema_error(p_schema jsonb)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_section jsonb;
  v_item jsonb;
  v_sections jsonb;
  v_seen text[] := ARRAY[]::text[];
  v_seen_sections text[] := ARRAY[]::text[];
  v_id text;
  v_total integer := 0;
  v_sidx integer := 0;
BEGIN
  IF p_schema IS NULL OR jsonb_typeof(p_schema) <> 'object' THEN
    RETURN 'schema must be an object';
  END IF;
  v_sections := p_schema -> 'sections';
  IF v_sections IS NULL OR jsonb_typeof(v_sections) <> 'array' THEN
    RETURN 'schema.sections must be an array';
  END IF;
  IF jsonb_array_length(v_sections) NOT BETWEEN 1 AND 20 THEN
    RETURN 'a checklist needs between 1 and 20 sections';
  END IF;

  FOR v_section IN SELECT value FROM jsonb_array_elements(v_sections) LOOP
    v_sidx := v_sidx + 1;
    IF jsonb_typeof(v_section) <> 'object' THEN
      RETURN format('section %s must be an object', v_sidx);
    END IF;
    v_id := v_section ->> 'id';
    IF v_id IS NULL OR v_id !~ '^[a-z0-9_]{1,40}$' THEN
      RETURN format('section %s has an invalid id', v_sidx);
    END IF;
    IF v_id = ANY (v_seen_sections) THEN
      RETURN format('duplicate section id "%s"', v_id);
    END IF;
    v_seen_sections := v_seen_sections || v_id;
    IF jsonb_typeof(v_section -> 'title') IS DISTINCT FROM 'string'
       OR char_length(btrim(v_section ->> 'title')) NOT BETWEEN 1 AND 120 THEN
      RETURN format('section "%s" needs a title (1-120 characters)', v_id);
    END IF;
    IF jsonb_typeof(v_section -> 'items') IS DISTINCT FROM 'array'
       OR jsonb_array_length(v_section -> 'items') NOT BETWEEN 1 AND 60 THEN
      RETURN format('section "%s" needs between 1 and 60 items', v_id);
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(v_section -> 'items') LOOP
      v_total := v_total + 1;
      IF v_total > 150 THEN
        RETURN 'a checklist can have at most 150 items';
      END IF;
      IF jsonb_typeof(v_item) <> 'object' THEN
        RETURN format('an item in section "%s" must be an object', v_section ->> 'id');
      END IF;
      v_id := v_item ->> 'id';
      IF v_id IS NULL OR v_id !~ '^[a-z0-9_]{1,40}$' THEN
        RETURN format('an item in section "%s" has an invalid id', v_section ->> 'id');
      END IF;
      IF v_id = ANY (v_seen) THEN
        RETURN format('duplicate item id "%s"', v_id);
      END IF;
      v_seen := v_seen || v_id;
      IF jsonb_typeof(v_item -> 'label') IS DISTINCT FROM 'string'
         OR char_length(btrim(v_item ->> 'label')) NOT BETWEEN 1 AND 200 THEN
        RETURN format('item "%s" needs a label (1-200 characters)', v_id);
      END IF;
      IF (v_item ->> 'photo') IS NULL OR (v_item ->> 'photo') NOT IN ('never', 'on_fail', 'always') THEN
        RETURN format('item "%s" photo must be never, on_fail or always', v_id);
      END IF;
      IF jsonb_typeof(v_item -> 'allow_na') IS DISTINCT FROM 'boolean' THEN
        RETURN format('item "%s" allow_na must be true or false', v_id);
      END IF;
    END LOOP;
  END LOOP;

  RETURN NULL;
END;
$$;

-- =============================================================
-- 2. TEMPLATES
-- =============================================================
CREATE TABLE IF NOT EXISTS public.inspection_checklist_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  trade text CHECK (trade IS NULL OR trade ~ '^[a-z0-9_-]{1,40}$'),
  description text CHECK (description IS NULL OR char_length(description) <= 500),
  schema jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inspection_checklist_templates_schema_valid
    CHECK (public.inspection_checklist_schema_error(schema) IS NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_inspection_checklist_templates_name
  ON public.inspection_checklist_templates (user_id, lower(btrim(name)));
CREATE INDEX IF NOT EXISTS idx_inspection_checklist_templates_user
  ON public.inspection_checklist_templates (user_id, is_active, trade);

ALTER TABLE public.inspection_checklist_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_account_inspection_checklist_templates" ON public.inspection_checklist_templates;
CREATE POLICY "select_account_inspection_checklist_templates"
  ON public.inspection_checklist_templates FOR SELECT TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()));

-- =============================================================
-- 3. CHECKLISTS ATTACHED TO JOBS (template snapshot + answers)
-- =============================================================
CREATE TABLE IF NOT EXISTS public.job_inspection_checklists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  job_id uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  template_id uuid REFERENCES public.inspection_checklist_templates(id) ON DELETE SET NULL,
  template_name text NOT NULL,
  template_version integer NOT NULL DEFAULT 1,
  trade text,
  schema jsonb NOT NULL,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(answers) = 'object'),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed')),
  completed_at timestamptz,
  completed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT job_inspection_checklists_schema_valid
    CHECK (public.inspection_checklist_schema_error(schema) IS NULL),
  CONSTRAINT job_inspection_checklists_completed_stamp
    CHECK ((status = 'completed') = (completed_at IS NOT NULL))
);

-- Attaching the same template to the same job twice is a no-op (idempotent).
CREATE UNIQUE INDEX IF NOT EXISTS uq_job_inspection_checklists_job_template
  ON public.job_inspection_checklists (job_id, template_id) WHERE template_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_job_inspection_checklists_job
  ON public.job_inspection_checklists (job_id);
CREATE INDEX IF NOT EXISTS idx_job_inspection_checklists_user
  ON public.job_inspection_checklists (user_id, status, created_at DESC);

ALTER TABLE public.job_inspection_checklists ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_account_job_inspection_checklists" ON public.job_inspection_checklists;
CREATE POLICY "select_account_job_inspection_checklists"
  ON public.job_inspection_checklists FOR SELECT TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()));

-- =============================================================
-- 4. SAVE / ARCHIVE / DELETE TEMPLATES  (can_manage_field_forms)
-- =============================================================
CREATE OR REPLACE FUNCTION public.save_inspection_checklist_template(
  p_id uuid,
  p_name text,
  p_trade text,
  p_description text,
  p_schema jsonb,
  p_is_active boolean DEFAULT true
)
RETURNS public.inspection_checklist_templates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_err text;
  v_name text := btrim(COALESCE(p_name, ''));
  v_trade text := NULLIF(lower(btrim(COALESCE(p_trade, ''))), '');
  v_row public.inspection_checklist_templates;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT public.can_manage_field_forms() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_name) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'invalid: name must be 1-120 characters' USING ERRCODE = '22023';
  END IF;
  IF v_trade IS NOT NULL AND v_trade !~ '^[a-z0-9_-]{1,40}$' THEN
    RAISE EXCEPTION 'invalid: trade' USING ERRCODE = '22023';
  END IF;
  IF p_description IS NOT NULL AND char_length(p_description) > 500 THEN
    RAISE EXCEPTION 'invalid: description is too long' USING ERRCODE = '22023';
  END IF;
  v_err := public.inspection_checklist_schema_error(p_schema);
  IF v_err IS NOT NULL THEN
    RAISE EXCEPTION 'invalid: %', v_err USING ERRCODE = '22023';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.inspection_checklist_templates
      (user_id, name, trade, description, schema, is_active, created_by)
    VALUES
      (v_owner, v_name, v_trade, NULLIF(btrim(COALESCE(p_description, '')), ''), p_schema, COALESCE(p_is_active, true), auth.uid())
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.inspection_checklist_templates
       SET name = v_name,
           trade = v_trade,
           description = NULLIF(btrim(COALESCE(p_description, '')), ''),
           version = CASE WHEN schema IS DISTINCT FROM p_schema THEN version + 1 ELSE version END,
           schema = p_schema,
           is_active = COALESCE(p_is_active, is_active),
           updated_at = now()
     WHERE id = p_id AND user_id = v_owner
    RETURNING * INTO v_row;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
    END IF;
  END IF;
  RETURN v_row;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'duplicate_name' USING ERRCODE = '23505';
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_inspection_checklist_template(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT public.can_manage_field_forms() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  -- Jobs keep their own snapshot (template_id becomes NULL), so this is safe.
  DELETE FROM public.inspection_checklist_templates WHERE id = p_id AND user_id = v_owner;
  RETURN FOUND;
END;
$$;

-- =============================================================
-- 5. ATTACH A TEMPLATE TO A JOB  (idempotent)
-- =============================================================
CREATE OR REPLACE FUNCTION public.attach_job_inspection_checklist(p_job_id uuid, p_template_id uuid)
RETURNS public.job_inspection_checklists
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_tpl public.inspection_checklist_templates;
  v_row public.job_inspection_checklists;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.jobs j WHERE j.id = p_job_id AND j.user_id = v_owner) THEN
    RAISE EXCEPTION 'not_found: job' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO v_tpl FROM public.inspection_checklist_templates
   WHERE id = p_template_id AND user_id = v_owner;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found: template' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_row FROM public.job_inspection_checklists
   WHERE job_id = p_job_id AND template_id = p_template_id;
  IF FOUND THEN
    RETURN v_row;
  END IF;
  IF NOT v_tpl.is_active THEN
    RAISE EXCEPTION 'template_archived' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.job_inspection_checklists
    (user_id, job_id, template_id, template_name, template_version, trade, schema, created_by)
  VALUES
    (v_owner, p_job_id, v_tpl.id, v_tpl.name, v_tpl.version, v_tpl.trade, v_tpl.schema, auth.uid())
  ON CONFLICT (job_id, template_id) WHERE template_id IS NOT NULL DO NOTHING
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN  -- lost a race with a concurrent attach
    SELECT * INTO v_row FROM public.job_inspection_checklists
     WHERE job_id = p_job_id AND template_id = p_template_id;
  END IF;
  RETURN v_row;
END;
$$;

-- =============================================================
-- 6. SAVE ANSWERS  (item-level merge; server stamps who/when)
--    p_answers = { "<item_id>": {"result":"pass|fail|na","note":"…","photos":["uid/…"]} | null }
--    A JSON null removes that item's answer.
-- =============================================================
CREATE OR REPLACE FUNCTION public.save_job_inspection_answers(p_id uuid, p_answers jsonb)
RETURNS public.job_inspection_checklists
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_row public.job_inspection_checklists;
  v_key text;
  v_val jsonb;
  v_item jsonb;
  v_old jsonb;
  v_result text;
  v_note text;
  v_photos jsonb;
  v_photo text;
  v_clean_photos jsonb;
  v_next jsonb;
  v_uid text := auth.uid()::text;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'object' THEN
    RAISE EXCEPTION 'invalid: answers must be an object' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(p_answers)) > 150 THEN
    RAISE EXCEPTION 'invalid: too many answers' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row FROM public.job_inspection_checklists
   WHERE id = p_id AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_row.status <> 'open' THEN
    RAISE EXCEPTION 'locked' USING ERRCODE = '55006';
  END IF;

  v_next := v_row.answers;

  FOR v_key, v_val IN SELECT key, value FROM jsonb_each(p_answers) LOOP
    SELECT i INTO v_item
      FROM jsonb_array_elements(v_row.schema -> 'sections') s,
           jsonb_array_elements(s -> 'items') i
     WHERE i ->> 'id' = v_key
     LIMIT 1;
    IF v_item IS NULL THEN
      RAISE EXCEPTION 'invalid: unknown item "%"', v_key USING ERRCODE = '22023';
    END IF;

    IF jsonb_typeof(v_val) = 'null' THEN
      v_next := v_next - v_key;
      CONTINUE;
    END IF;
    IF jsonb_typeof(v_val) <> 'object' THEN
      RAISE EXCEPTION 'invalid: answer for "%" must be an object', v_key USING ERRCODE = '22023';
    END IF;

    v_result := v_val ->> 'result';
    IF v_result IS NULL OR v_result NOT IN ('pass', 'fail', 'na') THEN
      RAISE EXCEPTION 'invalid: result for "%"', v_key USING ERRCODE = '22023';
    END IF;
    IF v_result = 'na' AND (v_item ->> 'allow_na')::boolean IS NOT TRUE THEN
      RAISE EXCEPTION 'invalid: N/A is not allowed for "%"', v_key USING ERRCODE = '22023';
    END IF;

    v_note := NULLIF(btrim(regexp_replace(COALESCE(v_val ->> 'note', ''), '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]', '', 'g')), '');
    IF v_note IS NOT NULL AND char_length(v_note) > 500 THEN
      RAISE EXCEPTION 'invalid: note for "%" is too long', v_key USING ERRCODE = '22023';
    END IF;

    v_photos := COALESCE(v_val -> 'photos', '[]'::jsonb);
    IF jsonb_typeof(v_photos) <> 'array' OR jsonb_array_length(v_photos) > 10 THEN
      RAISE EXCEPTION 'invalid: photos for "%"', v_key USING ERRCODE = '22023';
    END IF;
    v_old := COALESCE(v_row.answers -> v_key -> 'photos', '[]'::jsonb);
    v_clean_photos := '[]'::jsonb;
    FOR v_photo IN SELECT value #>> '{}' FROM jsonb_array_elements(v_photos) LOOP
      IF v_photo IS NULL
         OR char_length(v_photo) > 300
         OR v_photo !~ '^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)+$'
         OR v_photo LIKE '%..%' THEN
        RAISE EXCEPTION 'invalid: photo path for "%"', v_key USING ERRCODE = '22023';
      END IF;
      -- A path is accepted only if it was already on this item, or lives in the
      -- caller's own storage folder (job-evidence-photos is keyed by auth.uid()).
      IF NOT (v_old ? v_photo) AND left(v_photo, char_length(v_uid) + 1) <> v_uid || '/' THEN
        RAISE EXCEPTION 'invalid: photo path for "%" is not in your upload folder', v_key USING ERRCODE = '22023';
      END IF;
      IF NOT (v_clean_photos ? v_photo) THEN
        v_clean_photos := v_clean_photos || to_jsonb(v_photo);
      END IF;
    END LOOP;

    v_next := jsonb_set(
      v_next,
      ARRAY[v_key],
      jsonb_strip_nulls(jsonb_build_object(
        'result', v_result,
        'note', v_note,
        'photos', v_clean_photos,
        'answered_at', to_jsonb(now()),
        'answered_by', to_jsonb(v_uid)
      )),
      true
    );
  END LOOP;

  UPDATE public.job_inspection_checklists
     SET answers = v_next, updated_at = now()
   WHERE id = v_row.id
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

-- =============================================================
-- 7. COMPLETE / REOPEN
--    Complete requires: every item answered; photo = always -> >=1 photo unless
--    N/A; photo = on_fail -> >=1 photo when the result is fail.
-- =============================================================
CREATE OR REPLACE FUNCTION public.complete_job_inspection_checklist(p_id uuid)
RETURNS public.job_inspection_checklists
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_row public.job_inspection_checklists;
  v_item jsonb;
  v_ans jsonb;
  v_unanswered integer := 0;
  v_missing_photo integer := 0;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_row FROM public.job_inspection_checklists
   WHERE id = p_id AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_row.status = 'completed' THEN
    RETURN v_row;
  END IF;

  FOR v_item IN
    SELECT i FROM jsonb_array_elements(v_row.schema -> 'sections') s,
                  jsonb_array_elements(s -> 'items') i
  LOOP
    v_ans := v_row.answers -> (v_item ->> 'id');
    IF v_ans IS NULL THEN
      v_unanswered := v_unanswered + 1;
    ELSIF (
      (v_item ->> 'photo' = 'always' AND v_ans ->> 'result' <> 'na')
      OR (v_item ->> 'photo' = 'on_fail' AND v_ans ->> 'result' = 'fail')
    ) AND jsonb_array_length(COALESCE(v_ans -> 'photos', '[]'::jsonb)) = 0 THEN
      v_missing_photo := v_missing_photo + 1;
    END IF;
  END LOOP;

  IF v_unanswered > 0 OR v_missing_photo > 0 THEN
    RAISE EXCEPTION 'incomplete: % unanswered, % missing a required photo', v_unanswered, v_missing_photo
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.job_inspection_checklists
     SET status = 'completed', completed_at = now(), completed_by = auth.uid(), updated_at = now()
   WHERE id = v_row.id
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.reopen_job_inspection_checklist(p_id uuid)
RETURNS public.job_inspection_checklists
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_row public.job_inspection_checklists;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT public.can_manage_field_forms() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  UPDATE public.job_inspection_checklists
     SET status = 'open', completed_at = NULL, completed_by = NULL, updated_at = now()
   WHERE id = p_id AND user_id = v_owner
  RETURNING * INTO v_row;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  RETURN v_row;
END;
$$;

-- =============================================================
-- 8. GRANTS  (functions are callable only by signed-in users)
-- =============================================================
REVOKE ALL ON FUNCTION public.save_inspection_checklist_template(uuid, text, text, text, jsonb, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_inspection_checklist_template(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.attach_job_inspection_checklist(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_job_inspection_answers(uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.complete_job_inspection_checklist(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reopen_job_inspection_checklist(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_inspection_checklist_template(uuid, text, text, text, jsonb, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_inspection_checklist_template(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.attach_job_inspection_checklist(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_job_inspection_answers(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_job_inspection_checklist(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reopen_job_inspection_checklist(uuid) TO authenticated;
