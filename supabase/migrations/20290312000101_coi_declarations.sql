/*
  # Conflict-of-interest declarations (staff)

  READINESS tooling. Nothing here is a legal opinion and none of it makes Vireek compliant with any
  law, standard or customer contract. Policy text lives in docs/governance/conflict-of-interest.md.

  ## What this adds
  - coi_declarations        one row per declared interest OR per annual attestation (kind)
  - coi_declaration_events  APPEND-ONLY history of every status change
  - coi_* RPCs              the ONLY write path (staff-gated, server sets the date and the actor)
  - coi_my_status()         due / overdue state of the caller's annual re-declaration
  - coi_send_due_reminders() service_role only; creates in-app notifications; scheduled daily

  ## Security model
  - RLS on both tables. SELECT: the declarant sees their own rows; reviewers see all.
    Reviewer = Vireek staff whose profiles.role is 'owner' or 'admin'.
  - No INSERT/UPDATE/DELETE grants for anon/authenticated. A guard trigger also freezes the substance
    of a declaration (person, interest, counterparty, description, date) and forbids deletes, even for
    service_role. History is corrected by a new declaration plus a status change, never by editing.
  - declared_on is set by the server (current_date). A client cannot back-date or future-date it.
  - A reviewer may review their own declaration; it is stored as self_reviewed = true and must be
    surfaced everywhere. It never counts as independent review.
  - Column is named declarant_id (not user_id) on purpose: these are governance records that must
    outlive an account, so they must not be picked up by the account-erasure ratchet.
    [COUNSEL] confirm retention period and lawful basis per jurisdiction (declarations can hold
    family and financial details).
  - Notifications are written for the declarant's own profile id. [VERIFY] a staff member who is a
    team member of another account will not see it in that account's bell.

  ## Rollback (reviewed migration only, history deletion is itself a decision)
  DROP FUNCTION public.coi_send_due_reminders(), public.coi_my_status(), public.coi_review_declaration(uuid,text,text),
    public.coi_withdraw_declaration(uuid,text), public.coi_submit_declaration(text,text,text),
    public.coi_submit_attestation(), public.coi_is_reviewer(uuid), public.coi_assert_staff();
  then DROP TABLE public.coi_declaration_events, public.coi_declarations;
  and SELECT cron.unschedule('vireek-coi-reminders') if pg_cron is enabled.
*/

-- rollback: see the Rollback section above; drop functions, then coi_declaration_events, then coi_declarations, then unschedule vireek-coi-reminders

-- =============================================================
-- 0) HELPERS
-- =============================================================
CREATE OR REPLACE FUNCTION public.coi_assert_staff()
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_catalog
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'staff only' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.coi_assert_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.coi_assert_staff() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.coi_is_reviewer(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT COALESCE(
    (SELECT p.is_staff AND p.role IN ('owner', 'admin') FROM public.profiles p WHERE p.id = uid),
    false);
$$;
REVOKE ALL ON FUNCTION public.coi_is_reviewer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.coi_is_reviewer(uuid) TO authenticated, service_role;

-- =============================================================
-- 1) TABLES
-- =============================================================
CREATE TABLE IF NOT EXISTS public.coi_declarations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  declarant_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'interest' CHECK (kind IN ('interest', 'annual_attestation')),
  interest_type text CHECK (interest_type IN (
    'financial_stake', 'outside_employment', 'board_or_advisory_role',
    'family_or_close_relationship', 'vendor_or_customer_tie', 'gift_or_hospitality', 'other')),
  counterparty text CHECK (counterparty IS NULL OR char_length(btrim(counterparty)) BETWEEN 2 AND 200),
  description text CHECK (description IS NULL OR char_length(btrim(description)) BETWEEN 10 AND 2000),
  declared_on date NOT NULL DEFAULT current_date,
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN (
    'pending_review', 'cleared', 'mitigation_required', 'mitigated', 'withdrawn')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text CHECK (review_note IS NULL OR char_length(btrim(review_note)) BETWEEN 3 AND 1000),
  self_reviewed boolean NOT NULL DEFAULT false,
  withdrawn_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT coi_kind_shape CHECK (
    (kind = 'interest' AND interest_type IS NOT NULL AND counterparty IS NOT NULL AND description IS NOT NULL)
    OR (kind = 'annual_attestation' AND interest_type IS NULL AND counterparty IS NULL AND description IS NULL)),
  CONSTRAINT coi_attestation_cleared CHECK (kind <> 'annual_attestation' OR status IN ('cleared', 'withdrawn')),
  CONSTRAINT coi_withdrawn_shape CHECK ((status = 'withdrawn') = (withdrawn_at IS NOT NULL)),
  CONSTRAINT coi_review_shape CHECK (reviewed_by IS NULL OR reviewed_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS coi_declarations_declarant_idx
  ON public.coi_declarations (declarant_id, declared_on DESC);
CREATE INDEX IF NOT EXISTS coi_declarations_open_idx
  ON public.coi_declarations (status) WHERE status IN ('pending_review', 'mitigation_required');
ALTER TABLE public.coi_declarations ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.coi_declaration_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  declaration_id uuid NOT NULL REFERENCES public.coi_declarations (id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL,
  event text NOT NULL CHECK (event IN ('submitted', 'reviewed', 'withdrawn', 'attested')),
  from_status text,
  to_status text NOT NULL,
  note text CHECK (note IS NULL OR char_length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS coi_declaration_events_decl_idx
  ON public.coi_declaration_events (declaration_id, created_at);
ALTER TABLE public.coi_declaration_events ENABLE ROW LEVEL SECURITY;

-- =============================================================
-- 2) GUARDS (apply to every role, including service_role)
-- =============================================================
CREATE OR REPLACE FUNCTION public.coi_declarations_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'coi_declarations rows are never deleted; withdraw them' USING ERRCODE = '42501';
  END IF;
  IF NEW.declarant_id IS DISTINCT FROM OLD.declarant_id
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.interest_type IS DISTINCT FROM OLD.interest_type
     OR NEW.counterparty IS DISTINCT FROM OLD.counterparty
     OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.declared_on IS DISTINCT FROM OLD.declared_on
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'the substance of a declaration is immutable; submit a new one' USING ERRCODE = '42501';
  END IF;
  IF OLD.status = 'withdrawn' THEN
    RAISE EXCEPTION 'a withdrawn declaration is final' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_coi_declarations_guard ON public.coi_declarations;
CREATE TRIGGER trg_coi_declarations_guard
  BEFORE UPDATE OR DELETE ON public.coi_declarations
  FOR EACH ROW EXECUTE FUNCTION public.coi_declarations_guard();

CREATE OR REPLACE FUNCTION public.coi_declaration_events_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'coi_declaration_events is append-only' USING ERRCODE = '42501';
END;
$$;
DROP TRIGGER IF EXISTS trg_coi_declaration_events_guard ON public.coi_declaration_events;
CREATE TRIGGER trg_coi_declaration_events_guard
  BEFORE UPDATE OR DELETE ON public.coi_declaration_events
  FOR EACH ROW EXECUTE FUNCTION public.coi_declaration_events_guard();

-- =============================================================
-- 3) RLS + GRANTS (read only; all writes go through RPCs)
-- =============================================================
REVOKE ALL ON public.coi_declarations, public.coi_declaration_events FROM anon, authenticated;
GRANT SELECT ON public.coi_declarations, public.coi_declaration_events TO authenticated;

DROP POLICY IF EXISTS "coi_select_own_or_reviewer" ON public.coi_declarations;
CREATE POLICY "coi_select_own_or_reviewer" ON public.coi_declarations
  FOR SELECT TO authenticated
  USING (
    public.is_vireek_staff((SELECT auth.uid()))
    AND (declarant_id = (SELECT auth.uid()) OR public.coi_is_reviewer((SELECT auth.uid())))
  );

DROP POLICY IF EXISTS "coi_events_select_own_or_reviewer" ON public.coi_declaration_events;
CREATE POLICY "coi_events_select_own_or_reviewer" ON public.coi_declaration_events
  FOR SELECT TO authenticated
  USING (
    public.is_vireek_staff((SELECT auth.uid()))
    AND (
      public.coi_is_reviewer((SELECT auth.uid()))
      OR EXISTS (
        SELECT 1 FROM public.coi_declarations d
        WHERE d.id = declaration_id AND d.declarant_id = (SELECT auth.uid()))
    )
  );

-- =============================================================
-- 4) RPCs (the only write path)
-- =============================================================
CREATE OR REPLACE FUNCTION public.coi_submit_declaration(
  p_interest_type text, p_counterparty text, p_description text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_id uuid;
  v_uid uuid := auth.uid();
BEGIN
  PERFORM public.coi_assert_staff();
  p_counterparty := btrim(COALESCE(p_counterparty, ''));
  p_description := btrim(COALESCE(p_description, ''));
  -- Same-day identical resubmission (double click / retry) returns the existing row.
  SELECT id INTO v_id FROM public.coi_declarations
   WHERE declarant_id = v_uid AND kind = 'interest' AND declared_on = current_date
     AND interest_type = p_interest_type AND counterparty = p_counterparty
     AND description = p_description AND status <> 'withdrawn'
   LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  INSERT INTO public.coi_declarations (declarant_id, kind, interest_type, counterparty, description)
  VALUES (v_uid, 'interest', p_interest_type, p_counterparty, p_description)
  RETURNING id INTO v_id;
  INSERT INTO public.coi_declaration_events (declaration_id, actor_id, event, to_status)
  VALUES (v_id, v_uid, 'submitted', 'pending_review');
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.coi_submit_attestation()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_id uuid;
  v_uid uuid := auth.uid();
BEGIN
  PERFORM public.coi_assert_staff();
  SELECT id INTO v_id FROM public.coi_declarations
   WHERE declarant_id = v_uid AND kind = 'annual_attestation' AND declared_on = current_date
     AND status = 'cleared' LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  INSERT INTO public.coi_declarations (declarant_id, kind, status)
  VALUES (v_uid, 'annual_attestation', 'cleared')
  RETURNING id INTO v_id;
  INSERT INTO public.coi_declaration_events (declaration_id, actor_id, event, to_status)
  VALUES (v_id, v_uid, 'attested', 'cleared');
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.coi_withdraw_declaration(p_id uuid, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_row public.coi_declarations;
  v_uid uuid := auth.uid();
BEGIN
  PERFORM public.coi_assert_staff();
  SELECT * INTO v_row FROM public.coi_declarations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_row.declarant_id <> v_uid THEN
    RAISE EXCEPTION 'declaration not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_row.kind <> 'interest' THEN
    RAISE EXCEPTION 'only declared interests can be withdrawn' USING ERRCODE = '22023';
  END IF;
  IF v_row.status = 'withdrawn' THEN RETURN; END IF;
  UPDATE public.coi_declarations
     SET status = 'withdrawn', withdrawn_at = now()
   WHERE id = p_id;
  INSERT INTO public.coi_declaration_events (declaration_id, actor_id, event, from_status, to_status, note)
  VALUES (p_id, v_uid, 'withdrawn', v_row.status, 'withdrawn', left(NULLIF(btrim(COALESCE(p_note, '')), ''), 1000));
END;
$$;

CREATE OR REPLACE FUNCTION public.coi_review_declaration(p_id uuid, p_status text, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_row public.coi_declarations;
  v_uid uuid := auth.uid();
  v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
BEGIN
  PERFORM public.coi_assert_staff();
  IF NOT public.coi_is_reviewer(v_uid) THEN
    RAISE EXCEPTION 'reviewer only' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('cleared', 'mitigation_required', 'mitigated') THEN
    RAISE EXCEPTION 'invalid review status' USING ERRCODE = '22023';
  END IF;
  IF p_status <> 'cleared' AND v_note IS NULL THEN
    RAISE EXCEPTION 'a note is required for this status' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_row FROM public.coi_declarations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_row.kind <> 'interest' THEN
    RAISE EXCEPTION 'declaration not found' USING ERRCODE = 'P0002';
  END IF;
  -- Allowed moves: pending_review -> any review status; mitigation_required -> mitigated | cleared.
  IF NOT (
    (v_row.status = 'pending_review')
    OR (v_row.status = 'mitigation_required' AND p_status IN ('mitigated', 'cleared'))
  ) THEN
    RAISE EXCEPTION 'cannot move from % to %', v_row.status, p_status USING ERRCODE = '22023';
  END IF;
  UPDATE public.coi_declarations
     SET status = p_status, reviewed_by = v_uid, reviewed_at = now(),
         review_note = left(v_note, 1000), self_reviewed = (declarant_id = v_uid)
   WHERE id = p_id;
  INSERT INTO public.coi_declaration_events (declaration_id, actor_id, event, from_status, to_status, note)
  VALUES (p_id, v_uid, 'reviewed', v_row.status, p_status, left(v_note, 1000));
END;
$$;

CREATE OR REPLACE FUNCTION public.coi_my_status()
RETURNS TABLE (last_attested_on date, due_on date, state text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_last date;
BEGIN
  PERFORM public.coi_assert_staff();
  SELECT max(d.declared_on) INTO v_last FROM public.coi_declarations d
   WHERE d.declarant_id = auth.uid() AND d.kind = 'annual_attestation' AND d.status = 'cleared';
  RETURN QUERY SELECT
    v_last,
    (v_last + 365),
    CASE
      WHEN v_last IS NULL THEN 'never'
      WHEN current_date > v_last + 365 THEN 'overdue'
      WHEN current_date >= v_last + 335 THEN 'due_soon'
      ELSE 'current'
    END;
END;
$$;

REVOKE ALL ON FUNCTION
  public.coi_submit_declaration(text, text, text), public.coi_submit_attestation(),
  public.coi_withdraw_declaration(uuid, text), public.coi_review_declaration(uuid, text, text),
  public.coi_my_status()
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  public.coi_submit_declaration(text, text, text), public.coi_submit_attestation(),
  public.coi_withdraw_declaration(uuid, text), public.coi_review_declaration(uuid, text, text),
  public.coi_my_status()
TO authenticated, service_role;

-- =============================================================
-- 5) ANNUAL RE-DECLARATION REMINDER
-- Staff with no attestation, or one 335+ days old, get an in-app notification at most once per
-- 14 days. Idempotent: running it twice in a row sends nothing new.
-- =============================================================
CREATE OR REPLACE FUNCTION public.coi_send_due_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_count integer;
BEGIN
  WITH due AS (
    SELECT p.id,
           (SELECT max(d.declared_on) FROM public.coi_declarations d
             WHERE d.declarant_id = p.id AND d.kind = 'annual_attestation' AND d.status = 'cleared') AS last_on
      FROM public.profiles p
     WHERE p.is_staff = true
  ), todo AS (
    SELECT id, last_on FROM due
     WHERE last_on IS NULL OR current_date >= last_on + 335
  ), ins AS (
    INSERT INTO public.notifications (user_id, type, title, message, action_url)
    SELECT t.id, 'coi_redeclaration',
           'Conflict-of-interest declaration due',
           CASE WHEN t.last_on IS NULL
                THEN 'Please complete your conflict-of-interest declaration.'
                WHEN current_date > t.last_on + 365
                THEN 'Your annual conflict-of-interest declaration is overdue.'
                ELSE 'Your annual conflict-of-interest declaration is due within 30 days.' END,
           '/staff/coi'
      FROM todo t
     WHERE NOT EXISTS (
       SELECT 1 FROM public.notifications n
        WHERE n.user_id = t.id AND n.type = 'coi_redeclaration'
          AND n.created_at > now() - interval '14 days')
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM ins;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.coi_send_due_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.coi_send_due_reminders() TO service_role;

-- Daily at 06:15 UTC. No-op (not an error) when pg_cron is not enabled, same guard as other migrations.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    BEGIN
      PERFORM cron.unschedule('vireek-coi-reminders');
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
    PERFORM cron.schedule('vireek-coi-reminders', '15 6 * * *', 'select public.coi_send_due_reminders()');
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_cron scheduling skipped: %', SQLERRM;
END $$;
