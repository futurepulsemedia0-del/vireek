/*
  # Partner MDF / co-op marketing funds: requests, quarter budgets, staff approval

  Policy + fill-in template: docs/partners/mdf-coop.md.  TS twin of the rules: src/lib/mdf.ts.  Staff console: /staff/mdf.

  ## Tables (RLS on; clients can only SELECT; every write goes through the RPCs below)
  mdf_budget_periods  one row per UTC calendar quarter: budget + optional per-request cap. NO default amount exists:
                      approvals are refused until staff set a budget (TODO(owner) in the policy file). Staff-only.
  mdf_requests        one row per partner request, never deleted. Partner owner reads own rows, staff read all.
  mdf_events          append-only transition log (who, from, to, note).

  ## Rules enforced by the database
  - Only the OWNER of an `approved` partner can submit, withdraw or add proof (partner members cannot).
  - requested <= estimated cost; approved <= requested; verified <= approved AND <= actual cost.
  - Approver / proof reviewer can never be the submitter (two-person rule).
  - Approval is serialised per quarter (row lock on the budget) and refused when committed + approved > budget or > per-request cap.
  - Status machine: submitted -> approved | rejected | withdrawn; approved -> proof_submitted | withdrawn | cancelled;
    proof_submitted -> verified | proof_rejected | cancelled; proof_rejected -> proof_submitted | cancelled;
    verified -> reimbursed | cancelled. rejected / withdrawn / reimbursed / cancelled are frozen.
  - Descriptive fields never change after creation. Rows cannot be deleted or truncated.
  - Duplicate submissions (same partner, type, title, start date while still live) are refused.
  Vireek moves no money: `reimbursed` only records that finance paid outside Vireek (payment_reference required).

  ## Not changed
  partners, partner_commission_ledger, partner_payouts. No FK to partners on purpose: the record must outlive the partner row
  (company name is snapshotted). Retention period TODO(counsel).

  Idempotent: safe to run twice. ROLLBACK block at the end.
*/

-- ---------------------------------------------------------------------------
-- Constants / pure helpers
-- ---------------------------------------------------------------------------
-- PROPOSED DEFAULT, UNVALIDATED: unresolved requests allowed per partner at once. TODO(owner) confirm.
CREATE OR REPLACE FUNCTION public.mdf_max_open_requests()
RETURNS integer LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT 10 $$;

CREATE OR REPLACE FUNCTION public._mdf_quarter_start(p_date date)
RETURNS date LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT make_date(extract(year FROM p_date)::int, ((extract(month FROM p_date)::int - 1) / 3) * 3 + 1, 1)
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mdf_budget_periods (
  period_start          date PRIMARY KEY
                          CHECK (extract(day FROM period_start) = 1 AND extract(month FROM period_start) IN (1, 4, 7, 10)),
  budget_cents          bigint NOT NULL CHECK (budget_cents > 0 AND budget_cents <= 100000000000),
  per_request_cap_cents bigint CHECK (per_request_cap_cents IS NULL OR (per_request_cap_cents > 0 AND per_request_cap_cents <= 100000000000)),
  note                  text CHECK (note IS NULL OR char_length(note) <= 500),
  set_by                uuid,
  set_at                timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.mdf_requests (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_ref           text NOT NULL UNIQUE CHECK (request_ref ~ '^MDF-[0-9]{4}-[0-9]{4}$'),
  partner_id            uuid NOT NULL,
  partner_company_name  text NOT NULL,
  submitted_by          uuid NOT NULL,
  activity_type         text NOT NULL CHECK (activity_type IN ('webinar', 'event', 'content', 'paid_media', 'co_marketing', 'other')),
  title                 text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 140),
  description           text NOT NULL CHECK (char_length(description) BETWEEN 20 AND 2000),
  planned_start         date NOT NULL,
  planned_end           date NOT NULL,
  period_start          date NOT NULL,
  estimated_cost_cents  bigint NOT NULL CHECK (estimated_cost_cents > 0 AND estimated_cost_cents <= 100000000000),
  requested_cents       bigint NOT NULL CHECK (requested_cents > 0),
  status                text NOT NULL DEFAULT 'submitted'
                          CHECK (status IN ('submitted', 'approved', 'rejected', 'withdrawn', 'proof_submitted', 'proof_rejected', 'verified', 'reimbursed', 'cancelled')),
  approved_cents        bigint CHECK (approved_cents IS NULL OR approved_cents > 0),
  approved_by           uuid,
  approved_at           timestamptz,
  decision_note         text CHECK (decision_note IS NULL OR char_length(decision_note) <= 1000),
  proof_summary         text CHECK (proof_summary IS NULL OR char_length(proof_summary) BETWEEN 20 AND 2000),
  proof_urls            jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(proof_urls) = 'array' AND jsonb_array_length(proof_urls) <= 10),
  proof_results         jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(proof_results) = 'object' AND pg_column_size(proof_results) <= 4096),
  actual_cost_cents     bigint CHECK (actual_cost_cents IS NULL OR (actual_cost_cents >= 0 AND actual_cost_cents <= 100000000000)),
  proof_submitted_at    timestamptz,
  verified_cents        bigint CHECK (verified_cents IS NULL OR verified_cents > 0),
  verified_by           uuid,
  verified_at           timestamptz,
  proof_note            text CHECK (proof_note IS NULL OR char_length(proof_note) <= 1000),
  payment_reference     text CHECK (payment_reference IS NULL OR char_length(payment_reference) BETWEEN 3 AND 120),
  reimbursed_by         uuid,
  reimbursed_at         timestamptz,
  cancel_reason         text CHECK (cancel_reason IS NULL OR char_length(cancel_reason) BETWEEN 10 AND 1000),
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mdf_dates_ordered CHECK (planned_end >= planned_start),
  CONSTRAINT mdf_period_matches_start CHECK (period_start = public._mdf_quarter_start(planned_start)),
  CONSTRAINT mdf_requested_le_estimated CHECK (requested_cents <= estimated_cost_cents),
  CONSTRAINT mdf_approved_le_requested CHECK (approved_cents IS NULL OR approved_cents <= requested_cents),
  CONSTRAINT mdf_approval_triplet CHECK ((approved_cents IS NULL) = (approved_by IS NULL) AND (approved_by IS NULL) = (approved_at IS NULL)),
  CONSTRAINT mdf_two_person_approve CHECK (approved_by IS NULL OR approved_by <> submitted_by),
  CONSTRAINT mdf_two_person_verify CHECK (verified_by IS NULL OR verified_by <> submitted_by),
  CONSTRAINT mdf_live_has_approval CHECK (status NOT IN ('approved', 'proof_submitted', 'proof_rejected', 'verified', 'reimbursed') OR approved_cents IS NOT NULL),
  CONSTRAINT mdf_proof_present CHECK (
    status NOT IN ('proof_submitted', 'verified', 'reimbursed')
    OR (proof_submitted_at IS NOT NULL AND actual_cost_cents IS NOT NULL AND proof_summary IS NOT NULL AND jsonb_array_length(proof_urls) >= 1)
  ),
  CONSTRAINT mdf_verified_amounts CHECK (
    status NOT IN ('verified', 'reimbursed')
    OR (verified_cents IS NOT NULL AND verified_by IS NOT NULL AND verified_at IS NOT NULL
        AND verified_cents <= approved_cents AND verified_cents <= actual_cost_cents)
  ),
  CONSTRAINT mdf_reimbursed_fields CHECK (
    status <> 'reimbursed' OR (payment_reference IS NOT NULL AND reimbursed_by IS NOT NULL AND reimbursed_at IS NOT NULL)
  ),
  CONSTRAINT mdf_cancel_reason_needed CHECK (status <> 'cancelled' OR cancel_reason IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_mdf_requests_period_status ON public.mdf_requests (period_start, status);
CREATE INDEX IF NOT EXISTS idx_mdf_requests_partner ON public.mdf_requests (partner_id, created_at DESC);
-- Double-click / retry guard: the same live request cannot be created twice.
CREATE UNIQUE INDEX IF NOT EXISTS uq_mdf_requests_live_duplicate
  ON public.mdf_requests (partner_id, activity_type, lower(title), planned_start)
  WHERE status NOT IN ('withdrawn', 'rejected', 'cancelled');

CREATE TABLE IF NOT EXISTS public.mdf_events (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id  uuid NOT NULL REFERENCES public.mdf_requests (id) ON DELETE RESTRICT,
  action      text NOT NULL CHECK (char_length(action) BETWEEN 3 AND 40),
  from_status text,
  to_status   text,
  actor_id    uuid,
  note        text CHECK (note IS NULL OR char_length(note) <= 1000),
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mdf_events_request ON public.mdf_events (request_id, at DESC);

ALTER TABLE public.mdf_budget_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mdf_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mdf_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mdf_budget_periods, public.mdf_requests, public.mdf_events FROM anon, authenticated;
GRANT SELECT ON public.mdf_budget_periods, public.mdf_requests, public.mdf_events TO authenticated;

DROP POLICY IF EXISTS mdf_budget_periods_staff_select ON public.mdf_budget_periods;
CREATE POLICY mdf_budget_periods_staff_select ON public.mdf_budget_periods FOR SELECT TO authenticated
  USING (public.is_vireek_staff((SELECT auth.uid())));

DROP POLICY IF EXISTS mdf_requests_owner_or_staff_select ON public.mdf_requests;
CREATE POLICY mdf_requests_owner_or_staff_select ON public.mdf_requests FOR SELECT TO authenticated
  USING (
    public.is_vireek_staff((SELECT auth.uid()))
    OR EXISTS (SELECT 1 FROM public.partners p WHERE p.id = mdf_requests.partner_id AND p.user_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS mdf_events_owner_or_staff_select ON public.mdf_events;
CREATE POLICY mdf_events_owner_or_staff_select ON public.mdf_events FOR SELECT TO authenticated
  USING (
    public.is_vireek_staff((SELECT auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.mdf_requests r JOIN public.partners p ON p.id = r.partner_id
       WHERE r.id = mdf_events.request_id AND p.user_id = (SELECT auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- Guards: append-only events; immutable fields + legal transitions on requests
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._mdf_events_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'mdf_events_append_only' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_mdf_events_guard_row ON public.mdf_events;
CREATE TRIGGER trg_mdf_events_guard_row BEFORE UPDATE OR DELETE ON public.mdf_events
  FOR EACH ROW EXECUTE FUNCTION public._mdf_events_guard();
DROP TRIGGER IF EXISTS trg_mdf_events_guard_stmt ON public.mdf_events;
-- lint:allow-destructive this trigger BLOCKS truncation, it does not perform it
CREATE TRIGGER trg_mdf_events_guard_stmt BEFORE TRUNCATE ON public.mdf_events
  FOR EACH STATEMENT EXECUTE FUNCTION public._mdf_events_guard();

CREATE OR REPLACE FUNCTION public._mdf_requests_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION 'mdf_requests_no_delete' USING ERRCODE = '42501';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.request_ref IS DISTINCT FROM OLD.request_ref
     OR NEW.partner_id IS DISTINCT FROM OLD.partner_id OR NEW.partner_company_name IS DISTINCT FROM OLD.partner_company_name
     OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by OR NEW.activity_type IS DISTINCT FROM OLD.activity_type
     OR NEW.title IS DISTINCT FROM OLD.title OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.planned_start IS DISTINCT FROM OLD.planned_start OR NEW.planned_end IS DISTINCT FROM OLD.planned_end
     OR NEW.period_start IS DISTINCT FROM OLD.period_start OR NEW.estimated_cost_cents IS DISTINCT FROM OLD.estimated_cost_cents
     OR NEW.requested_cents IS DISTINCT FROM OLD.requested_cents OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'mdf_requests_immutable_field' USING ERRCODE = '42501';
  END IF;

  IF OLD.status IN ('rejected', 'withdrawn', 'reimbursed', 'cancelled') THEN
    RAISE EXCEPTION 'mdf_requests_terminal_state' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'submitted'       AND NEW.status IN ('approved', 'rejected', 'withdrawn'))
    OR (OLD.status = 'approved'        AND NEW.status IN ('proof_submitted', 'withdrawn', 'cancelled'))
    OR (OLD.status = 'proof_submitted' AND NEW.status IN ('verified', 'proof_rejected', 'cancelled'))
    OR (OLD.status = 'proof_rejected'  AND NEW.status IN ('proof_submitted', 'cancelled'))
    OR (OLD.status = 'verified'        AND NEW.status IN ('reimbursed', 'cancelled'))
  ) THEN
    RAISE EXCEPTION 'mdf_requests_invalid_transition' USING ERRCODE = '42501';
  END IF;

  IF (NEW.approved_cents IS DISTINCT FROM OLD.approved_cents OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
      OR NEW.approved_at IS DISTINCT FROM OLD.approved_at)
     AND NOT (OLD.status = 'submitted' AND NEW.status = 'approved') THEN
    RAISE EXCEPTION 'mdf_requests_approval_frozen' USING ERRCODE = '42501';
  END IF;

  IF (NEW.verified_cents IS DISTINCT FROM OLD.verified_cents OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
      OR NEW.verified_at IS DISTINCT FROM OLD.verified_at)
     AND NOT (OLD.status = 'proof_submitted' AND NEW.status = 'verified') THEN
    RAISE EXCEPTION 'mdf_requests_verification_frozen' USING ERRCODE = '42501';
  END IF;

  IF (NEW.proof_summary IS DISTINCT FROM OLD.proof_summary OR NEW.proof_urls IS DISTINCT FROM OLD.proof_urls
      OR NEW.proof_results IS DISTINCT FROM OLD.proof_results OR NEW.actual_cost_cents IS DISTINCT FROM OLD.actual_cost_cents
      OR NEW.proof_submitted_at IS DISTINCT FROM OLD.proof_submitted_at)
     AND NEW.status IS DISTINCT FROM 'proof_submitted' THEN
    RAISE EXCEPTION 'mdf_requests_proof_frozen' USING ERRCODE = '42501';
  END IF;

  IF (NEW.payment_reference IS DISTINCT FROM OLD.payment_reference OR NEW.reimbursed_by IS DISTINCT FROM OLD.reimbursed_by
      OR NEW.reimbursed_at IS DISTINCT FROM OLD.reimbursed_at)
     AND NOT (OLD.status = 'verified' AND NEW.status = 'reimbursed') THEN
    RAISE EXCEPTION 'mdf_requests_payment_frozen' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_mdf_requests_guard_row ON public.mdf_requests;
CREATE TRIGGER trg_mdf_requests_guard_row BEFORE UPDATE OR DELETE ON public.mdf_requests
  FOR EACH ROW EXECUTE FUNCTION public._mdf_requests_guard();
DROP TRIGGER IF EXISTS trg_mdf_requests_guard_stmt ON public.mdf_requests;
-- lint:allow-destructive this trigger BLOCKS truncation, it does not perform it
CREATE TRIGGER trg_mdf_requests_guard_stmt BEFORE TRUNCATE ON public.mdf_requests
  FOR EACH STATEMENT EXECUTE FUNCTION public._mdf_requests_guard();

-- ---------------------------------------------------------------------------
-- Internal helpers (not callable by clients)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._mdf_assert_staff()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
END;
$$;

-- Budget already spoken for in a quarter: verified/reimbursed use the verified amount, other live states the approved one.
CREATE OR REPLACE FUNCTION public._mdf_committed_cents(p_period date)
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(sum(CASE WHEN r.status IN ('verified', 'reimbursed') THEN r.verified_cents ELSE r.approved_cents END), 0)::bigint
    FROM public.mdf_requests r
   WHERE r.period_start = p_period
     AND r.status IN ('approved', 'proof_submitted', 'proof_rejected', 'verified', 'reimbursed')
$$;

CREATE OR REPLACE FUNCTION public._mdf_log(p_req public.mdf_requests, p_action text, p_from text, p_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_partner_user uuid;
BEGIN
  INSERT INTO public.mdf_events (request_id, action, from_status, to_status, actor_id, note)
  VALUES (p_req.id, p_action, p_from, p_req.status, auth.uid(), left(p_note, 1000));

  SELECT p.user_id INTO v_partner_user FROM public.partners p WHERE p.id = p_req.partner_id;
  IF v_partner_user IS NOT NULL THEN
    PERFORM public.log_audit_event(
      v_partner_user, 'mdf_' || p_action, 'mdf_requests', p_req.id::text,
      jsonb_build_object('request_ref', p_req.request_ref, 'from', p_from, 'to', p_req.status,
                         'approved_cents', p_req.approved_cents, 'verified_cents', p_req.verified_cents));
  END IF;
END;
$$;

-- The caller's approved partner row, or an exception. Owner only (members cannot file money requests).
CREATE OR REPLACE FUNCTION public._mdf_owner_partner()
RETURNS public.partners LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_partner public.partners;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_partner FROM public.partners p WHERE p.user_id = auth.uid();
  IF v_partner.id IS NULL OR v_partner.status <> 'approved' THEN
    RAISE EXCEPTION 'partner_not_approved' USING ERRCODE = '42501';
  END IF;
  RETURN v_partner;
END;
$$;

-- ---------------------------------------------------------------------------
-- Partner RPCs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.partner_submit_mdf_request(
  p_activity_type text, p_title text, p_description text, p_planned_start date, p_planned_end date,
  p_estimated_cost_cents bigint, p_requested_cents bigint
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_partner public.partners := public._mdf_owner_partner();
  v_title text := btrim(coalesce(p_title, ''));
  v_desc text := btrim(coalesce(p_description, ''));
  v_open integer;
  v_year text := to_char(now() AT TIME ZONE 'UTC', 'YYYY');
  v_seq integer;
  v_ref text;
  v_row public.mdf_requests;
BEGIN
  IF p_activity_type IS NULL OR p_activity_type NOT IN ('webinar', 'event', 'content', 'paid_media', 'co_marketing', 'other') THEN
    RAISE EXCEPTION 'invalid_activity_type' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_title) NOT BETWEEN 3 AND 140 THEN RAISE EXCEPTION 'invalid_title' USING ERRCODE = '22023'; END IF;
  IF char_length(v_desc) NOT BETWEEN 20 AND 2000 THEN RAISE EXCEPTION 'invalid_description' USING ERRCODE = '22023'; END IF;
  IF p_planned_start IS NULL OR p_planned_end IS NULL OR p_planned_end < p_planned_start THEN
    RAISE EXCEPTION 'invalid_dates' USING ERRCODE = '22023';
  END IF;
  IF p_planned_start < (now() AT TIME ZONE 'UTC')::date THEN
    RAISE EXCEPTION 'start_in_past' USING ERRCODE = '22023';  -- no retroactive funding (policy: docs/partners/mdf-coop.md)
  END IF;
  IF p_estimated_cost_cents IS NULL OR p_estimated_cost_cents <= 0 OR p_estimated_cost_cents > 100000000000 THEN
    RAISE EXCEPTION 'invalid_cost' USING ERRCODE = '22023';
  END IF;
  IF p_requested_cents IS NULL OR p_requested_cents <= 0 OR p_requested_cents > p_estimated_cost_cents THEN
    RAISE EXCEPTION 'invalid_requested' USING ERRCODE = '22023';
  END IF;

  -- Serialise this partner's submissions (open-count check + reference allocation).
  PERFORM 1 FROM public.partners p WHERE p.id = v_partner.id FOR UPDATE;
  SELECT count(*) INTO v_open FROM public.mdf_requests r
   WHERE r.partner_id = v_partner.id AND r.status IN ('submitted', 'approved', 'proof_submitted', 'proof_rejected', 'verified');
  IF v_open >= public.mdf_max_open_requests() THEN RAISE EXCEPTION 'too_many_open_requests' USING ERRCODE = '54000'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('mdf_requests_ref'));
  SELECT coalesce(max(substr(r.request_ref, 10)::integer), 0) + 1 INTO v_seq
    FROM public.mdf_requests r WHERE r.request_ref LIKE 'MDF-' || v_year || '-%';
  IF v_seq > 9999 THEN RAISE EXCEPTION 'reference_space_exhausted' USING ERRCODE = '54000'; END IF;
  v_ref := 'MDF-' || v_year || '-' || lpad(v_seq::text, 4, '0');

  BEGIN
    INSERT INTO public.mdf_requests (
      request_ref, partner_id, partner_company_name, submitted_by, activity_type, title, description,
      planned_start, planned_end, period_start, estimated_cost_cents, requested_cents
    ) VALUES (
      v_ref, v_partner.id, v_partner.company_name, auth.uid(), p_activity_type, v_title, v_desc,
      p_planned_start, p_planned_end, public._mdf_quarter_start(p_planned_start), p_estimated_cost_cents, p_requested_cents
    ) RETURNING * INTO v_row;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'duplicate_request' USING ERRCODE = '23505';
  END;

  PERFORM public._mdf_log(v_row, 'submitted', NULL, NULL);
  RETURN jsonb_build_object('ok', true, 'id', v_row.id, 'request_ref', v_row.request_ref);
END;
$$;

CREATE OR REPLACE FUNCTION public.partner_withdraw_mdf_request(p_id uuid, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_partner public.partners := public._mdf_owner_partner();
  v_row public.mdf_requests;
  v_from text;
BEGIN
  SELECT * INTO v_row FROM public.mdf_requests WHERE id = p_id AND partner_id = v_partner.id FOR UPDATE;
  IF v_row.id IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_row.status NOT IN ('submitted', 'approved') THEN RAISE EXCEPTION 'invalid_state' USING ERRCODE = '22023'; END IF;
  v_from := v_row.status;
  UPDATE public.mdf_requests SET status = 'withdrawn', updated_at = now() WHERE id = p_id RETURNING * INTO v_row;
  PERFORM public._mdf_log(v_row, 'withdrawn', v_from, p_note);
  RETURN jsonb_build_object('ok', true, 'status', v_row.status);
END;
$$;

CREATE OR REPLACE FUNCTION public.partner_submit_mdf_proof(
  p_id uuid, p_summary text, p_urls jsonb, p_actual_cost_cents bigint, p_results jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_partner public.partners := public._mdf_owner_partner();
  v_row public.mdf_requests;
  v_from text;
  v_summary text := btrim(coalesce(p_summary, ''));
  v_results jsonb := coalesce(p_results, '{}'::jsonb);
BEGIN
  IF char_length(v_summary) NOT BETWEEN 20 AND 2000 THEN RAISE EXCEPTION 'invalid_summary' USING ERRCODE = '22023'; END IF;
  IF p_urls IS NULL OR jsonb_typeof(p_urls) <> 'array' OR jsonb_array_length(p_urls) NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'invalid_urls' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_urls) u
     WHERE jsonb_typeof(u.value) <> 'string' OR (u.value #>> '{}') !~ '^https://[^[:space:]]{4,490}$'
  ) THEN
    RAISE EXCEPTION 'invalid_urls' USING ERRCODE = '22023';
  END IF;
  IF p_actual_cost_cents IS NULL OR p_actual_cost_cents < 0 OR p_actual_cost_cents > 100000000000 THEN
    RAISE EXCEPTION 'invalid_cost' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(v_results) <> 'object' OR pg_column_size(v_results) > 4096 THEN RAISE EXCEPTION 'invalid_results' USING ERRCODE = '22023'; END IF;

  SELECT * INTO v_row FROM public.mdf_requests WHERE id = p_id AND partner_id = v_partner.id FOR UPDATE;
  IF v_row.id IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_row.status NOT IN ('approved', 'proof_rejected') THEN RAISE EXCEPTION 'invalid_state' USING ERRCODE = '22023'; END IF;
  v_from := v_row.status;

  UPDATE public.mdf_requests
     SET status = 'proof_submitted', proof_summary = v_summary, proof_urls = p_urls, proof_results = v_results,
         actual_cost_cents = p_actual_cost_cents, proof_submitted_at = now(), proof_note = NULL, updated_at = now()
   WHERE id = p_id RETURNING * INTO v_row;
  PERFORM public._mdf_log(v_row, 'proof_submitted', v_from, NULL);
  RETURN jsonb_build_object('ok', true, 'status', v_row.status);
END;
$$;

-- ---------------------------------------------------------------------------
-- Staff RPCs (each re-checks staff status inside)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_mdf_set_budget(
  p_period_start date, p_budget_cents bigint, p_per_request_cap_cents bigint DEFAULT NULL, p_note text DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_committed bigint;
BEGIN
  PERFORM public._mdf_assert_staff();
  IF p_period_start IS NULL OR p_period_start <> public._mdf_quarter_start(p_period_start) THEN
    RAISE EXCEPTION 'invalid_period' USING ERRCODE = '22023';
  END IF;
  IF p_budget_cents IS NULL OR p_budget_cents <= 0 OR p_budget_cents > 100000000000 THEN RAISE EXCEPTION 'invalid_budget' USING ERRCODE = '22023'; END IF;
  IF p_per_request_cap_cents IS NOT NULL AND (p_per_request_cap_cents <= 0 OR p_per_request_cap_cents > p_budget_cents) THEN
    RAISE EXCEPTION 'invalid_cap' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.mdf_budget_periods b WHERE b.period_start = p_period_start FOR UPDATE;
  v_committed := public._mdf_committed_cents(p_period_start);
  IF p_budget_cents < v_committed THEN RAISE EXCEPTION 'budget_below_committed' USING ERRCODE = '22023'; END IF;

  INSERT INTO public.mdf_budget_periods (period_start, budget_cents, per_request_cap_cents, note, set_by, set_at)
  VALUES (p_period_start, p_budget_cents, p_per_request_cap_cents, left(btrim(p_note), 500), auth.uid(), now())
  ON CONFLICT (period_start) DO UPDATE
     SET budget_cents = EXCLUDED.budget_cents, per_request_cap_cents = EXCLUDED.per_request_cap_cents,
         note = EXCLUDED.note, set_by = EXCLUDED.set_by, set_at = EXCLUDED.set_at;

  PERFORM public.log_audit_event(auth.uid(), 'mdf_budget_set', 'mdf_budget_periods', p_period_start::text,
    jsonb_build_object('budget_cents', p_budget_cents, 'per_request_cap_cents', p_per_request_cap_cents));
  RETURN jsonb_build_object('ok', true, 'committed_cents', v_committed);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_mdf_decide(p_id uuid, p_decision text, p_approved_cents bigint DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.mdf_requests;
  v_budget public.mdf_budget_periods;
  v_partner_status text;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
  v_committed bigint;
BEGIN
  PERFORM public._mdf_assert_staff();
  IF p_decision NOT IN ('approve', 'reject') THEN RAISE EXCEPTION 'invalid_decision' USING ERRCODE = '22023'; END IF;

  SELECT * INTO v_row FROM public.mdf_requests WHERE id = p_id FOR UPDATE;
  IF v_row.id IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_row.status <> 'submitted' THEN RAISE EXCEPTION 'invalid_state' USING ERRCODE = '22023'; END IF;
  IF v_row.submitted_by = v_uid THEN RAISE EXCEPTION 'two_person_rule' USING ERRCODE = '42501'; END IF;

  IF p_decision = 'reject' THEN
    IF v_note IS NULL THEN RAISE EXCEPTION 'note_required' USING ERRCODE = '22023'; END IF;
    UPDATE public.mdf_requests SET status = 'rejected', decision_note = v_note, updated_at = now() WHERE id = p_id RETURNING * INTO v_row;
    PERFORM public._mdf_log(v_row, 'rejected', 'submitted', v_note);
    RETURN jsonb_build_object('ok', true, 'status', 'rejected');
  END IF;

  IF p_approved_cents IS NULL OR p_approved_cents <= 0 OR p_approved_cents > v_row.requested_cents THEN
    RAISE EXCEPTION 'invalid_approved_amount' USING ERRCODE = '22023';
  END IF;
  SELECT p.status INTO v_partner_status FROM public.partners p WHERE p.id = v_row.partner_id;
  IF v_partner_status IS DISTINCT FROM 'approved' THEN RAISE EXCEPTION 'partner_not_approved' USING ERRCODE = '22023'; END IF;

  -- Row lock on the quarter budget serialises every approval in that quarter.
  SELECT * INTO v_budget FROM public.mdf_budget_periods WHERE period_start = v_row.period_start FOR UPDATE;
  IF v_budget.period_start IS NULL THEN RAISE EXCEPTION 'budget_not_set' USING ERRCODE = '22023'; END IF;
  IF v_budget.per_request_cap_cents IS NOT NULL AND p_approved_cents > v_budget.per_request_cap_cents THEN
    RAISE EXCEPTION 'over_request_cap' USING ERRCODE = '22023';
  END IF;
  v_committed := public._mdf_committed_cents(v_row.period_start);
  IF v_committed + p_approved_cents > v_budget.budget_cents THEN RAISE EXCEPTION 'over_budget' USING ERRCODE = '22023'; END IF;

  UPDATE public.mdf_requests
     SET status = 'approved', approved_cents = p_approved_cents, approved_by = v_uid, approved_at = now(),
         decision_note = v_note, updated_at = now()
   WHERE id = p_id RETURNING * INTO v_row;
  PERFORM public._mdf_log(v_row, 'approved', 'submitted', v_note);
  RETURN jsonb_build_object('ok', true, 'status', 'approved', 'approved_cents', p_approved_cents);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_mdf_review_proof(p_id uuid, p_decision text, p_verified_cents bigint DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.mdf_requests;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
BEGIN
  PERFORM public._mdf_assert_staff();
  IF p_decision NOT IN ('verify', 'reject') THEN RAISE EXCEPTION 'invalid_decision' USING ERRCODE = '22023'; END IF;

  SELECT * INTO v_row FROM public.mdf_requests WHERE id = p_id FOR UPDATE;
  IF v_row.id IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_row.status <> 'proof_submitted' THEN RAISE EXCEPTION 'invalid_state' USING ERRCODE = '22023'; END IF;
  IF v_row.submitted_by = v_uid THEN RAISE EXCEPTION 'two_person_rule' USING ERRCODE = '42501'; END IF;

  IF p_decision = 'reject' THEN
    IF v_note IS NULL THEN RAISE EXCEPTION 'note_required' USING ERRCODE = '22023'; END IF;
    UPDATE public.mdf_requests SET status = 'proof_rejected', proof_note = v_note, updated_at = now() WHERE id = p_id RETURNING * INTO v_row;
    PERFORM public._mdf_log(v_row, 'proof_rejected', 'proof_submitted', v_note);
    RETURN jsonb_build_object('ok', true, 'status', 'proof_rejected');
  END IF;

  IF v_row.actual_cost_cents = 0 THEN RAISE EXCEPTION 'no_cost_to_reimburse' USING ERRCODE = '22023'; END IF;
  IF p_verified_cents IS NULL OR p_verified_cents <= 0 OR p_verified_cents > v_row.approved_cents OR p_verified_cents > v_row.actual_cost_cents THEN
    RAISE EXCEPTION 'invalid_verified_amount' USING ERRCODE = '22023';
  END IF;
  UPDATE public.mdf_requests
     SET status = 'verified', verified_cents = p_verified_cents, verified_by = v_uid, verified_at = now(),
         proof_note = v_note, updated_at = now()
   WHERE id = p_id RETURNING * INTO v_row;
  PERFORM public._mdf_log(v_row, 'verified', 'proof_submitted', v_note);
  RETURN jsonb_build_object('ok', true, 'status', 'verified', 'verified_cents', p_verified_cents);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_mdf_mark_reimbursed(p_id uuid, p_payment_reference text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_row public.mdf_requests;
  v_ref text := btrim(coalesce(p_payment_reference, ''));
BEGIN
  PERFORM public._mdf_assert_staff();
  IF char_length(v_ref) NOT BETWEEN 3 AND 120 THEN RAISE EXCEPTION 'payment_reference_required' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_row FROM public.mdf_requests WHERE id = p_id FOR UPDATE;
  IF v_row.id IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_row.status <> 'verified' THEN RAISE EXCEPTION 'invalid_state' USING ERRCODE = '22023'; END IF;
  UPDATE public.mdf_requests
     SET status = 'reimbursed', payment_reference = v_ref, reimbursed_by = auth.uid(), reimbursed_at = now(), updated_at = now()
   WHERE id = p_id RETURNING * INTO v_row;
  PERFORM public._mdf_log(v_row, 'reimbursed', 'verified', p_note);
  RETURN jsonb_build_object('ok', true, 'status', 'reimbursed');
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_mdf_cancel(p_id uuid, p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_row public.mdf_requests;
  v_from text;
  v_reason text := btrim(coalesce(p_reason, ''));
BEGIN
  PERFORM public._mdf_assert_staff();
  IF char_length(v_reason) NOT BETWEEN 10 AND 1000 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_row FROM public.mdf_requests WHERE id = p_id FOR UPDATE;
  IF v_row.id IS NULL THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_row.status NOT IN ('approved', 'proof_submitted', 'proof_rejected', 'verified') THEN RAISE EXCEPTION 'invalid_state' USING ERRCODE = '22023'; END IF;
  v_from := v_row.status;
  UPDATE public.mdf_requests SET status = 'cancelled', cancel_reason = v_reason, updated_at = now() WHERE id = p_id RETURNING * INTO v_row;
  PERFORM public._mdf_log(v_row, 'cancelled', v_from, v_reason);
  RETURN jsonb_build_object('ok', true, 'status', 'cancelled');
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_mdf_report(p_period_start date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_period date;
  v_budget public.mdf_budget_periods;
BEGIN
  PERFORM public._mdf_assert_staff();
  IF p_period_start IS NULL THEN RAISE EXCEPTION 'invalid_period' USING ERRCODE = '22023'; END IF;
  v_period := public._mdf_quarter_start(p_period_start);
  SELECT * INTO v_budget FROM public.mdf_budget_periods WHERE period_start = v_period;
  RETURN jsonb_build_object(
    'period_start', v_period,
    'budget_cents', v_budget.budget_cents,
    'per_request_cap_cents', v_budget.per_request_cap_cents,
    'committed_cents', public._mdf_committed_cents(v_period),
    'by_status', coalesce((
      SELECT jsonb_agg(jsonb_build_object('status', s.status, 'count', s.n, 'requested_cents', s.req, 'approved_cents', s.app, 'verified_cents', s.ver) ORDER BY s.status)
        FROM (SELECT r.status, count(*)::int AS n, sum(r.requested_cents)::bigint AS req,
                     coalesce(sum(r.approved_cents), 0)::bigint AS app, coalesce(sum(r.verified_cents), 0)::bigint AS ver
                FROM public.mdf_requests r WHERE r.period_start = v_period GROUP BY r.status) s
    ), '[]'::jsonb),
    'by_partner', coalesce((
      SELECT jsonb_agg(jsonb_build_object('partner_id', t.partner_id, 'company', t.company, 'requests', t.n,
                                          'committed_cents', t.committed, 'reimbursed_cents', t.paid) ORDER BY t.committed DESC, t.company)
        FROM (SELECT r.partner_id, max(r.partner_company_name) AS company, count(*)::int AS n,
                     coalesce(sum(CASE WHEN r.status IN ('verified', 'reimbursed') THEN r.verified_cents
                                       WHEN r.status IN ('approved', 'proof_submitted', 'proof_rejected') THEN r.approved_cents END), 0)::bigint AS committed,
                     coalesce(sum(CASE WHEN r.status = 'reimbursed' THEN r.verified_cents END), 0)::bigint AS paid
                FROM public.mdf_requests r WHERE r.period_start = v_period GROUP BY r.partner_id) t
    ), '[]'::jsonb)
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION
  public._mdf_events_guard(), public._mdf_requests_guard(), public._mdf_assert_staff(), public._mdf_committed_cents(date),
  public._mdf_log(public.mdf_requests, text, text, text), public._mdf_owner_partner()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
  public.partner_submit_mdf_request(text, text, text, date, date, bigint, bigint),
  public.partner_withdraw_mdf_request(uuid, text),
  public.partner_submit_mdf_proof(uuid, text, jsonb, bigint, jsonb),
  public.staff_mdf_set_budget(date, bigint, bigint, text),
  public.staff_mdf_decide(uuid, text, bigint, text),
  public.staff_mdf_review_proof(uuid, text, bigint, text),
  public.staff_mdf_mark_reimbursed(uuid, text, text),
  public.staff_mdf_cancel(uuid, text),
  public.staff_mdf_report(date)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  public.partner_submit_mdf_request(text, text, text, date, date, bigint, bigint),
  public.partner_withdraw_mdf_request(uuid, text),
  public.partner_submit_mdf_proof(uuid, text, jsonb, bigint, jsonb),
  public.staff_mdf_set_budget(date, bigint, bigint, text),
  public.staff_mdf_decide(uuid, text, bigint, text),
  public.staff_mdf_review_proof(uuid, text, bigint, text),
  public.staff_mdf_mark_reimbursed(uuid, text, text),
  public.staff_mdf_cancel(uuid, text),
  public.staff_mdf_report(date)
TO authenticated;

/*
  ## ROLLBACK (mdf_requests / mdf_events are financial audit records: export them first)
    DROP FUNCTION IF EXISTS public.staff_mdf_report(date);
    DROP FUNCTION IF EXISTS public.staff_mdf_cancel(uuid, text);
    DROP FUNCTION IF EXISTS public.staff_mdf_mark_reimbursed(uuid, text, text);
    DROP FUNCTION IF EXISTS public.staff_mdf_review_proof(uuid, text, bigint, text);
    DROP FUNCTION IF EXISTS public.staff_mdf_decide(uuid, text, bigint, text);
    DROP FUNCTION IF EXISTS public.staff_mdf_set_budget(date, bigint, bigint, text);
    DROP FUNCTION IF EXISTS public.partner_submit_mdf_proof(uuid, text, jsonb, bigint, jsonb);
    DROP FUNCTION IF EXISTS public.partner_withdraw_mdf_request(uuid, text);
    DROP FUNCTION IF EXISTS public.partner_submit_mdf_request(text, text, text, date, date, bigint, bigint);
    DROP TABLE IF EXISTS public.mdf_events;
    DROP TABLE IF EXISTS public.mdf_requests;      -- also drops its triggers
    DROP TABLE IF EXISTS public.mdf_budget_periods;
    DROP FUNCTION IF EXISTS public._mdf_owner_partner();
    DROP FUNCTION IF EXISTS public._mdf_log(public.mdf_requests, text, text, text);
    DROP FUNCTION IF EXISTS public._mdf_committed_cents(date);
    DROP FUNCTION IF EXISTS public._mdf_assert_staff();
    DROP FUNCTION IF EXISTS public._mdf_requests_guard();
    DROP FUNCTION IF EXISTS public._mdf_events_guard();
    DROP FUNCTION IF EXISTS public._mdf_quarter_start(date);
    DROP FUNCTION IF EXISTS public.mdf_max_open_requests();
*/
