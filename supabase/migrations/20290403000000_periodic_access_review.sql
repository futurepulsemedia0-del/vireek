-- Periodic access review (SOC 2 readiness, control ACC-03). Not an attestation.
--
-- Reuses the existing RBAC tables: profiles (is_staff), trusted_devices, api_keys, team_members + custom_roles.
-- Adds only: a policy singleton, an append-only decision log, an append-only quarterly sign-off record.
--
-- Scope of one review (what is listed, and what Revoke is allowed to do):
--   staff          profiles.is_staff                          Confirm / Revoke (clears is_staff, narrow trigger exception below)
--   staff_device   active trusted_devices of staff users      Confirm / Revoke (sets revoked_at)
--   staff_api_key  active api_keys of staff users             Confirm / Revoke (sets revoked_at)
--   team_admin     active team_members with role 'admin' or a custom role (customer tenants)
--                                                             Confirm ONLY: Vireek does not revoke a customer's own users.
-- Tenant "owners" are intentionally NOT listed: every customer account is an owner, so they are not privileged access to Vireek.
--
-- Rules enforced in SQL (the UI is only a convenience):
--   * staff only, step-up required for anything that reads or writes the list; writes need a real user (auth.uid() not null)
--   * nobody decides their own access (staff row, own device, own key)
--   * one decision per item per quarter; decisions and sign-offs are append-only (no UPDATE/DELETE/TRUNCATE, any role)
--   * a sign-off is only possible when every item in scope has a decision; one sign-off per quarter
--   * revoking the last active staff user is refused
--
-- TODO(owner): policy.grace_days (default 14) is an engineering default, not company policy. Confirm it in docs/compliance/policies/access-control.md.

-- ---------------------------------------------------------------------------------------------------------------- tables
CREATE TABLE IF NOT EXISTS public.access_review_policy (
  id                   boolean PRIMARY KEY DEFAULT true CHECK (id),
  grace_days           integer NOT NULL DEFAULT 14 CHECK (grace_days BETWEEN 0 AND 90),
  reminder_repeat_days integer NOT NULL DEFAULT 7  CHECK (reminder_repeat_days BETWEEN 1 AND 30),
  last_reminded_at     timestamptz
);
INSERT INTO public.access_review_policy (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.access_review_decisions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_year      integer NOT NULL CHECK (period_year BETWEEN 2020 AND 2100),
  period_quarter   integer NOT NULL CHECK (period_quarter BETWEEN 1 AND 4),
  subject_kind     text    NOT NULL CHECK (subject_kind IN ('staff','staff_device','staff_api_key','team_admin')),
  subject_id       text    NOT NULL CHECK (length(subject_id) BETWEEN 1 AND 100),
  subject_label    text    NOT NULL CHECK (length(subject_label) <= 300),
  decision         text    NOT NULL CHECK (decision IN ('confirmed','revoked')),
  note             text    CHECK (note IS NULL OR length(note) <= 500),
  decided_by       uuid    NOT NULL,   -- deliberately no FK: the record must outlive the user
  decided_by_email text    NOT NULL,
  decided_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT access_review_decisions_revoke_note CHECK (decision <> 'revoked' OR (note IS NOT NULL AND length(note) >= 10)),
  CONSTRAINT access_review_decisions_one_per_item UNIQUE (period_year, period_quarter, subject_kind, subject_id)
);
CREATE INDEX IF NOT EXISTS access_review_decisions_period_idx ON public.access_review_decisions (period_year, period_quarter);

CREATE TABLE IF NOT EXISTS public.access_review_records (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_year      integer NOT NULL CHECK (period_year BETWEEN 2020 AND 2100),
  period_quarter   integer NOT NULL CHECK (period_quarter BETWEEN 1 AND 4),
  reviewer_id      uuid    NOT NULL,   -- no FK, same reason
  reviewer_email   text    NOT NULL,
  reviewed_at      timestamptz NOT NULL DEFAULT now(),
  outcome          text    NOT NULL CHECK (outcome IN ('completed','completed_with_exceptions')),
  items_confirmed  integer NOT NULL CHECK (items_confirmed >= 0),
  items_revoked    integer NOT NULL CHECK (items_revoked >= 0),
  note             text    CHECK (note IS NULL OR length(note) <= 500),
  CONSTRAINT access_review_records_exceptions_note CHECK (outcome = 'completed' OR (note IS NOT NULL AND length(note) >= 10)),
  CONSTRAINT access_review_records_one_per_period UNIQUE (period_year, period_quarter)
);

-- ---------------------------------------------------------------------------------------------------------------- append-only
CREATE OR REPLACE FUNCTION public.access_review_append_only()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_access_review_decisions_append_only ON public.access_review_decisions;
CREATE TRIGGER trg_access_review_decisions_append_only BEFORE UPDATE OR DELETE ON public.access_review_decisions
  FOR EACH ROW EXECUTE FUNCTION public.access_review_append_only();
DROP TRIGGER IF EXISTS trg_access_review_decisions_no_truncate ON public.access_review_decisions;
CREATE TRIGGER trg_access_review_decisions_no_truncate BEFORE TRUNCATE ON public.access_review_decisions
  FOR EACH STATEMENT EXECUTE FUNCTION public.access_review_append_only();

DROP TRIGGER IF EXISTS trg_access_review_records_append_only ON public.access_review_records;
CREATE TRIGGER trg_access_review_records_append_only BEFORE UPDATE OR DELETE ON public.access_review_records
  FOR EACH ROW EXECUTE FUNCTION public.access_review_append_only();
DROP TRIGGER IF EXISTS trg_access_review_records_no_truncate ON public.access_review_records;
CREATE TRIGGER trg_access_review_records_no_truncate BEFORE TRUNCATE ON public.access_review_records
  FOR EACH STATEMENT EXECUTE FUNCTION public.access_review_append_only();

-- ---------------------------------------------------------------------------------------------------------------- RLS
ALTER TABLE public.access_review_policy    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.access_review_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.access_review_records   ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.access_review_policy, public.access_review_decisions, public.access_review_records FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.access_review_decisions, public.access_review_records TO authenticated;   -- rows still limited by the policies below

DROP POLICY IF EXISTS access_review_decisions_staff_read ON public.access_review_decisions;
CREATE POLICY access_review_decisions_staff_read ON public.access_review_decisions
  FOR SELECT TO authenticated USING (public.is_vireek_staff(auth.uid()));
DROP POLICY IF EXISTS access_review_records_staff_read ON public.access_review_records;
CREATE POLICY access_review_records_staff_read ON public.access_review_records
  FOR SELECT TO authenticated USING (public.is_vireek_staff(auth.uid()));
-- No INSERT/UPDATE/DELETE policy and no write grant: every write goes through the SECURITY DEFINER functions below.
-- access_review_policy has no policy at all: only service_role / the functions below can touch it.

-- ---------------------------------------------------------------------------------------------------------------- narrow is_staff exception
-- Same function as 20270411000000_protect_profiles_is_staff.sql plus ONE branch: clearing is_staff (true -> false) is allowed
-- while the transaction-local flag set by staff_access_review_decide() is on. Granting is_staff from a client stays impossible.
CREATE OR REPLACE FUNCTION public.protect_profile_staff_flag()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      NEW.is_staff := false;
    ELSIF NEW.is_staff IS DISTINCT FROM OLD.is_staff THEN
      IF NOT (OLD.is_staff AND NOT NEW.is_staff AND coalesce(current_setting('vireek.access_review_revoke', true), '') = 'on') THEN
        RAISE EXCEPTION 'is_staff cannot be changed from the client' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------------------------------------------- internal helpers
CREATE OR REPLACE FUNCTION public.access_review_period_ok(p_year integer, p_quarter integer, p_now timestamptz DEFAULT now())
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  -- only the current quarter or the one that just ended can be reviewed (no back-filling older history)
  SELECT CASE WHEN p_quarter BETWEEN 1 AND 4 AND p_year BETWEEN 2020 AND 2100   -- CASE: make_date must not run on bad input
              THEN make_date(p_year, (p_quarter - 1) * 3 + 1, 1) IN (
                     date_trunc('quarter', p_now AT TIME ZONE 'UTC')::date,
                     (date_trunc('quarter', p_now AT TIME ZONE 'UTC') - interval '3 months')::date)
              ELSE false END;
$$;

CREATE OR REPLACE FUNCTION public.access_review_scope()
RETURNS TABLE (kind text, subject_id text, owner_id uuid, label text, role text, status text, last_login timestamptz, can_revoke boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT 'staff'::text, p.id::text, p.id, p.email::text, p.role::text, p.status::text, u.last_sign_in_at, true
    FROM public.profiles p LEFT JOIN auth.users u ON u.id = p.id
   WHERE p.is_staff
  UNION ALL
  SELECT 'staff_device'::text, d.id::text, d.user_id, (coalesce(nullif(d.device_name, ''), 'device') || ' — ' || p.email)::text,
         'trusted_device'::text, 'active'::text, d.last_used_at, true
    FROM public.trusted_devices d JOIN public.profiles p ON p.id = d.user_id
   WHERE p.is_staff AND d.revoked_at IS NULL AND d.expires_at > now()
  UNION ALL
  SELECT 'staff_api_key'::text, k.id::text, k.user_id, (k.name || ' (' || k.key_prefix || ') — ' || p.email)::text,
         coalesce(array_to_string(k.scopes, ','), '')::text, 'active'::text, k.last_used_at, true
    FROM public.api_keys k JOIN public.profiles p ON p.id = k.user_id
   WHERE p.is_staff AND k.revoked_at IS NULL
  UNION ALL
  SELECT 'team_admin'::text, m.id::text, NULL::uuid, m.member_email::text, coalesce(cr.name, m.role)::text, m.invite_status::text,
         NULL::timestamptz, false   -- last_login for these rows is looked up for the visible page only (staff_access_review_items)
    FROM public.team_members m LEFT JOIN public.custom_roles cr ON cr.id = m.custom_role_id
   WHERE m.invite_status = 'active' AND (m.role = 'admin' OR m.custom_role_id IS NOT NULL);
$$;

CREATE OR REPLACE FUNCTION public.access_review_due_state(p_now timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cur   date := date_trunc('quarter', p_now AT TIME ZONE 'UTC')::date;
  v_prev  date := (date_trunc('quarter', p_now AT TIME ZONE 'UTC') - interval '3 months')::date;
  v_grace integer;
  v_due   timestamptz;
  v_year  integer := extract(year FROM v_prev)::integer;
  v_q     integer := extract(quarter FROM v_prev)::integer;
  v_rec   public.access_review_records%ROWTYPE;
  v_state text;
BEGIN
  SELECT grace_days INTO v_grace FROM public.access_review_policy WHERE id;
  v_grace := coalesce(v_grace, 14);
  v_due := ((v_cur::timestamp) + make_interval(days => v_grace)) AT TIME ZONE 'UTC';   -- obligation: review of the quarter that just ended
  SELECT * INTO v_rec FROM public.access_review_records WHERE period_year = v_year AND period_quarter = v_q;
  v_state := CASE WHEN FOUND THEN 'completed' WHEN p_now > v_due THEN 'overdue' ELSE 'due' END;
  RETURN jsonb_build_object(
    'period_year', v_year, 'period_quarter', v_q, 'due_at', v_due, 'state', v_state, 'grace_days', v_grace,
    'days_overdue', CASE WHEN v_state = 'overdue' THEN greatest(0, floor(extract(epoch FROM (p_now - v_due)) / 86400))::integer ELSE 0 END,
    'reviewed_at', CASE WHEN v_state = 'completed' THEN v_rec.reviewed_at ELSE NULL END
  );
END;
$$;

-- ---------------------------------------------------------------------------------------------------------------- staff RPCs
CREATE OR REPLACE FUNCTION public.staff_access_review_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_counts jsonb; v_records jsonb; v_grace integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT grace_days INTO v_grace FROM public.access_review_policy WHERE id;
  RETURN jsonb_build_object(
    'due', public.access_review_due_state(),
    'current_period', jsonb_build_object('year', extract(year FROM now() AT TIME ZONE 'UTC')::integer, 'quarter', extract(quarter FROM now() AT TIME ZONE 'UTC')::integer),
    'records', (SELECT coalesce(jsonb_agg(to_jsonb(r) - 'id' ORDER BY r.period_year DESC, r.period_quarter DESC), '[]'::jsonb)
                  FROM (SELECT * FROM public.access_review_records ORDER BY period_year DESC, period_quarter DESC LIMIT 12) r)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_access_review_items(p_year integer, p_quarter integer, p_kind text DEFAULT NULL, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_limit integer; v_offset integer; v_total integer; v_items jsonb; v_counts jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF NOT public.sensitive_read_stepup_ok() THEN RAISE EXCEPTION 'step_up_required' USING ERRCODE = 'SR401'; END IF;
  IF NOT public.access_review_period_ok(p_year, p_quarter) THEN RAISE EXCEPTION 'bad period' USING ERRCODE = '22023'; END IF;
  IF p_kind IS NOT NULL AND p_kind NOT IN ('staff','staff_device','staff_api_key','team_admin') THEN RAISE EXCEPTION 'bad kind' USING ERRCODE = '22023'; END IF;
  v_limit  := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset := greatest(coalesce(p_offset, 0), 0);

  SELECT count(*) INTO v_total FROM public.access_review_scope() s WHERE p_kind IS NULL OR s.kind = p_kind;

  SELECT coalesce(jsonb_object_agg(c.kind, jsonb_build_object('total', c.total, 'decided', c.decided)), '{}'::jsonb) INTO v_counts FROM (
    SELECT s.kind, count(*) AS total, count(d.id) AS decided
      FROM public.access_review_scope() s
      LEFT JOIN public.access_review_decisions d
        ON d.period_year = p_year AND d.period_quarter = p_quarter AND d.subject_kind = s.kind AND d.subject_id = s.subject_id
     GROUP BY s.kind) c;

  SELECT coalesce(jsonb_agg(q.j ORDER BY q.rn), '[]'::jsonb) INTO v_items FROM (
    SELECT r.rn, jsonb_build_object(
      'kind', r.kind, 'subject_id', r.subject_id, 'label', r.label, 'role', r.role, 'status', r.status,
      'last_login', CASE WHEN r.kind = 'team_admin'
                         THEN (SELECT u.last_sign_in_at FROM auth.users u WHERE u.email = lower(r.label) LIMIT 1)
                         ELSE r.last_login END,
      'can_revoke', r.can_revoke,
      'is_self', r.owner_id IS NOT DISTINCT FROM auth.uid() AND r.owner_id IS NOT NULL,
      'decision', r.decision, 'decided_at', r.decided_at, 'decided_by_email', r.decided_by_email, 'note', r.note
    ) AS j
    FROM (
      SELECT row_number() OVER (ORDER BY (d.id IS NOT NULL), s.kind, s.label, s.subject_id) AS rn,
             s.kind, s.subject_id, s.owner_id, s.label, s.role, s.status, s.last_login, s.can_revoke,
             d.decision, d.decided_at, d.decided_by_email, d.note
        FROM public.access_review_scope() s
        LEFT JOIN public.access_review_decisions d
          ON d.period_year = p_year AND d.period_quarter = p_quarter AND d.subject_kind = s.kind AND d.subject_id = s.subject_id
       WHERE p_kind IS NULL OR s.kind = p_kind
    ) r
    WHERE r.rn > v_offset AND r.rn <= v_offset + v_limit
  ) q;

  RETURN jsonb_build_object('total', v_total, 'limit', v_limit, 'offset', v_offset, 'counts', v_counts, 'items', v_items);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_access_review_decide(p_year integer, p_quarter integer, p_kind text, p_subject text, p_decision text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_email  text;
  v_item   record;
  v_note   text := nullif(btrim(coalesce(p_note, '')), '');
  v_rows   integer;
  v_others integer;
BEGIN
  IF v_uid IS NULL OR NOT public.is_vireek_staff(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF NOT public.sensitive_read_stepup_ok() THEN RAISE EXCEPTION 'step_up_required' USING ERRCODE = 'SR401'; END IF;
  IF NOT public.access_review_period_ok(p_year, p_quarter) THEN RAISE EXCEPTION 'bad period' USING ERRCODE = '22023'; END IF;
  IF p_kind NOT IN ('staff','staff_device','staff_api_key','team_admin') THEN RAISE EXCEPTION 'bad kind' USING ERRCODE = '22023'; END IF;
  IF p_decision NOT IN ('confirmed','revoked') THEN RAISE EXCEPTION 'bad decision' USING ERRCODE = '22023'; END IF;
  IF p_subject IS NULL OR length(p_subject) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'bad subject' USING ERRCODE = '22023'; END IF;
  IF v_note IS NOT NULL AND length(v_note) > 500 THEN RAISE EXCEPTION 'note too long' USING ERRCODE = '22023'; END IF;
  IF p_decision = 'revoked' AND (v_note IS NULL OR length(v_note) < 10) THEN RAISE EXCEPTION 'revocation_note_required' USING ERRCODE = '22023'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('access_review:' || p_year || ':' || p_quarter || ':' || p_kind || ':' || p_subject, 0));

  SELECT * INTO v_item FROM public.access_review_scope() s WHERE s.kind = p_kind AND s.subject_id = p_subject;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = '02000'; END IF;
  IF v_item.owner_id IS NOT NULL AND v_item.owner_id = v_uid THEN RAISE EXCEPTION 'cannot_review_own_access' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.access_review_decisions d WHERE d.period_year = p_year AND d.period_quarter = p_quarter AND d.subject_kind = p_kind AND d.subject_id = p_subject) THEN
    RAISE EXCEPTION 'already_decided' USING ERRCODE = '23505';
  END IF;

  IF p_decision = 'revoked' THEN
    IF NOT v_item.can_revoke THEN RAISE EXCEPTION 'not_revocable' USING ERRCODE = '42501'; END IF;
    IF p_kind = 'staff' THEN
      SELECT count(*) INTO v_others FROM public.profiles p WHERE p.is_staff AND p.status = 'active' AND p.id <> v_item.owner_id;
      IF v_others < 1 THEN RAISE EXCEPTION 'last_staff_user' USING ERRCODE = '42501'; END IF;
      PERFORM set_config('vireek.access_review_revoke', 'on', true);
      UPDATE public.profiles SET is_staff = false WHERE id = v_item.owner_id AND is_staff;
      GET DIAGNOSTICS v_rows = ROW_COUNT;
      PERFORM set_config('vireek.access_review_revoke', 'off', true);
    ELSIF p_kind = 'staff_device' THEN
      UPDATE public.trusted_devices SET revoked_at = now() WHERE id = p_subject::uuid AND revoked_at IS NULL;
      GET DIAGNOSTICS v_rows = ROW_COUNT;
    ELSIF p_kind = 'staff_api_key' THEN
      UPDATE public.api_keys SET revoked_at = now() WHERE id = p_subject::uuid AND revoked_at IS NULL;
      GET DIAGNOSTICS v_rows = ROW_COUNT;
    ELSE
      RAISE EXCEPTION 'not_revocable' USING ERRCODE = '42501';
    END IF;
    IF v_rows <> 1 THEN RAISE EXCEPTION 'not_found' USING ERRCODE = '02000'; END IF;
  END IF;

  SELECT p.email INTO v_email FROM public.profiles p WHERE p.id = v_uid;
  INSERT INTO public.access_review_decisions (period_year, period_quarter, subject_kind, subject_id, subject_label, decision, note, decided_by, decided_by_email)
  VALUES (p_year, p_quarter, p_kind, p_subject, left(v_item.label, 300), p_decision, v_note, v_uid, coalesce(v_email, ''));

  RETURN jsonb_build_object('ok', true, 'decision', p_decision);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_access_review_sign_off(p_year integer, p_quarter integer, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid(); v_email text; v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_total integer; v_decided integer; v_confirmed integer; v_revoked integer; v_outcome text;
BEGIN
  IF v_uid IS NULL OR NOT public.is_vireek_staff(v_uid) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF NOT public.sensitive_read_stepup_ok() THEN RAISE EXCEPTION 'step_up_required' USING ERRCODE = 'SR401'; END IF;
  IF NOT public.access_review_period_ok(p_year, p_quarter) THEN RAISE EXCEPTION 'bad period' USING ERRCODE = '22023'; END IF;
  IF v_note IS NOT NULL AND length(v_note) > 500 THEN RAISE EXCEPTION 'note too long' USING ERRCODE = '22023'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('access_review_signoff:' || p_year || ':' || p_quarter, 0));
  IF EXISTS (SELECT 1 FROM public.access_review_records r WHERE r.period_year = p_year AND r.period_quarter = p_quarter) THEN
    RAISE EXCEPTION 'already_signed_off' USING ERRCODE = '23505';
  END IF;

  SELECT count(*), count(d.id) INTO v_total, v_decided
    FROM public.access_review_scope() s
    LEFT JOIN public.access_review_decisions d
      ON d.period_year = p_year AND d.period_quarter = p_quarter AND d.subject_kind = s.kind AND d.subject_id = s.subject_id;
  IF v_total = 0 THEN RAISE EXCEPTION 'nothing_to_review' USING ERRCODE = 'P0001'; END IF;
  IF v_decided < v_total THEN
    RAISE EXCEPTION 'items_pending' USING ERRCODE = 'P0001', DETAIL = (v_total - v_decided)::text;
  END IF;

  SELECT count(*) FILTER (WHERE decision = 'confirmed'), count(*) FILTER (WHERE decision = 'revoked')
    INTO v_confirmed, v_revoked
    FROM public.access_review_decisions WHERE period_year = p_year AND period_quarter = p_quarter;
  v_outcome := CASE WHEN v_revoked > 0 THEN 'completed_with_exceptions' ELSE 'completed' END;
  IF v_outcome = 'completed_with_exceptions' AND (v_note IS NULL OR length(v_note) < 10) THEN
    RAISE EXCEPTION 'exceptions_note_required' USING ERRCODE = '22023';
  END IF;

  SELECT p.email INTO v_email FROM public.profiles p WHERE p.id = v_uid;
  INSERT INTO public.access_review_records (period_year, period_quarter, reviewer_id, reviewer_email, outcome, items_confirmed, items_revoked, note)
  VALUES (p_year, p_quarter, v_uid, coalesce(v_email, ''), v_outcome, v_confirmed, v_revoked, v_note);

  RETURN jsonb_build_object('ok', true, 'outcome', v_outcome, 'items_confirmed', v_confirmed, 'items_revoked', v_revoked);
END;
$$;

-- ---------------------------------------------------------------------------------------------------------------- reminder (service_role only)
-- Atomic claim so two cron runs cannot both send. Returns NULL when nothing is due or a reminder went out recently.
CREATE OR REPLACE FUNCTION public.access_review_claim_reminder(p_now timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_state jsonb; v_pol public.access_review_policy%ROWTYPE;
BEGIN
  v_state := public.access_review_due_state(p_now);
  IF v_state->>'state' <> 'overdue' THEN RETURN NULL; END IF;
  SELECT * INTO v_pol FROM public.access_review_policy WHERE id FOR UPDATE;
  IF v_pol.last_reminded_at IS NOT NULL AND v_pol.last_reminded_at > p_now - make_interval(days => v_pol.reminder_repeat_days) THEN RETURN NULL; END IF;
  UPDATE public.access_review_policy SET last_reminded_at = p_now WHERE id;
  RETURN v_state || jsonb_build_object('claimed_at', p_now, 'previous_reminded_at', v_pol.last_reminded_at);
END;
$$;

CREATE OR REPLACE FUNCTION public.access_review_release_reminder(p_claimed_at timestamptz, p_previous timestamptz)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.access_review_policy SET last_reminded_at = p_previous WHERE id AND last_reminded_at = p_claimed_at;
$$;

-- ---------------------------------------------------------------------------------------------------------------- privileges
REVOKE ALL ON FUNCTION public.access_review_period_ok(integer, integer, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.access_review_scope() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.access_review_due_state(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.access_review_claim_reminder(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.access_review_release_reminder(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.access_review_period_ok(integer, integer, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.access_review_scope() TO service_role;
GRANT EXECUTE ON FUNCTION public.access_review_due_state(timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.access_review_claim_reminder(timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.access_review_release_reminder(timestamptz, timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.staff_access_review_overview() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_access_review_items(integer, integer, text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_access_review_decide(integer, integer, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_access_review_sign_off(integer, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_access_review_overview() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_access_review_items(integer, integer, text, integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_access_review_decide(integer, integer, text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_access_review_sign_off(integer, integer, text) TO authenticated, service_role;

COMMENT ON TABLE public.access_review_decisions IS 'Append-only per-item access review decisions (SOC 2 readiness, ACC-03). Not an attestation.';
COMMENT ON TABLE public.access_review_records   IS 'Append-only quarterly access review sign-offs (reviewer, date, outcome). Not an attestation.';

-- Scheduler (run once in the SQL editor; not created here so a migration never silently schedules work). The reminder is sent by
-- the access-review-reminder edge function; schedule it daily, e.g. with pg_cron + pg_net, or an external cron calling it with CRON_SECRET.
--
-- Rollback (destroys the review history; export it first). The trigger function protect_profile_staff_flag must be restored to the
-- version in 20270411000000_protect_profiles_is_staff.sql, otherwise the extra branch stays (it is inert without the flag):
--   drop function if exists public.staff_access_review_overview(), public.staff_access_review_items(integer,integer,text,integer,integer),
--     public.staff_access_review_decide(integer,integer,text,text,text,text), public.staff_access_review_sign_off(integer,integer,text),
--     public.access_review_claim_reminder(timestamptz), public.access_review_release_reminder(timestamptz,timestamptz),
--     public.access_review_due_state(timestamptz), public.access_review_scope(), public.access_review_period_ok(integer,integer,timestamptz),
--     public.access_review_append_only() cascade;
--   drop table if exists public.access_review_records, public.access_review_decisions, public.access_review_policy cascade;
