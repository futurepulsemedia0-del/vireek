/*
  # Right to cancel (rescission): window tracking, notice delivery, cancellation flow

  ## What already existed (verified, NOT duplicated)
  The regulation-as-code engine (supabase/functions/_shared/compliance-rules/engine.ts, kind 'rescission') already
  decides WHETHER a window applies and WHEN it ends (state/federal rules, business days, legal holidays). This
  migration adds what the engine cannot hold, because it is stateless:

    rescission_notice_texts          Counsel-approved notice wording, as DATA. No rows are seeded: the wording must come
                                     from counsel (TODO(counsel)). Approval needs reviewer name + date; approved rows are immutable.
    contract_rescission_windows      One row per contract/sale: engine verdict snapshot, closes_at, status, notice and cancellation facts.
    rescission_notice_deliveries     Append-only proof of each delivery of the notice (method, copies, time, rendered text hash).
    rescission_cancel_tokens         Hash-only, single-purpose customer links (service role only).
    rescission_events                Append-only audit trail.

  ## Security model
  - Tenant isolation: every row carries user_id = account owner; SELECT policies use get_account_owner_id().
  - Clients have NO insert/update/delete on windows, deliveries, tokens or events: all writes go through the
    SECURITY DEFINER functions below, which re-check ownership and office role.
  - The two functions that open a window and handle the customer link are service_role only (edge function 'rescission').
  - Raw tokens are never stored, only their SHA-256.

  ## Conservative defaults (TODO(counsel) to confirm per jurisdiction)
  - A cancellation is TIMELY if sent before closes_at, OR if the required notice had not been delivered before closes_at.
  - A window only becomes 'open' once the required number of notice copies is recorded. Until then it stays 'pending_notice'.
  - A late request is still RECORDED (never discarded) and flagged; status does not change.

  ## Not done here
  Job-start enforcement: rescission_work_blocked(job) is provided, but it is NOT wired into the job-start workflow.
  Notification of the owner on customer cancellation is created by the edge function.

  Idempotent. Run after 20271110000000_compliance_rule_packs.sql, 20280502000000_doc_generated_and_sharing.sql
  and 20270402000000_tech_job_messages.sql (is_office_member). No backfill.

  ## Rollback (destroys evidence; only before real use)
  DROP FUNCTION IF EXISTS public.rescission_open_window(uuid,uuid,uuid,uuid,text,uuid,text,timestamptz,text,integer,date,boolean,boolean,text);
  DROP FUNCTION IF EXISTS public.rescission_record_notice(uuid,text,integer,timestamptz,boolean,text,text,uuid,text,text,text);
  DROP FUNCTION IF EXISTS public.rescission_record_cancellation(uuid,timestamptz,text,text);
  DROP FUNCTION IF EXISTS public.rescission_issue_token(uuid,uuid,text,timestamptz);
  DROP FUNCTION IF EXISTS public.rescission_public_view(text);
  DROP FUNCTION IF EXISTS public.rescission_cancel_by_token(text);
  DROP FUNCTION IF EXISTS public.rescission_close_expired();
  DROP FUNCTION IF EXISTS public.rescission_work_blocked(uuid);
  DROP FUNCTION IF EXISTS public.rescission_notice_for(text,text,date);
  DROP TABLE IF EXISTS public.rescission_events, public.rescission_cancel_tokens, public.rescission_notice_deliveries,
    public.contract_rescission_windows, public.rescission_notice_texts;
  DROP FUNCTION IF EXISTS public.rescission_can_manage(); DROP FUNCTION IF EXISTS public.rescission_is_timely(timestamptz,timestamptz,timestamptz);
*/

-- =============================================================
-- 0. HELPERS
-- =============================================================

CREATE OR REPLACE FUNCTION public.rescission_can_manage()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
     AND public.get_account_owner_id() IS NOT NULL
     AND public.is_office_member();
$$;
REVOKE ALL ON FUNCTION public.rescission_can_manage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rescission_can_manage() TO authenticated, service_role;

-- Mirrors isCancellationTimely() in supabase/functions/_shared/rescission/windowLogic.ts.
CREATE OR REPLACE FUNCTION public.rescission_is_timely(p_sent_at timestamptz, p_closes_at timestamptz, p_notice_at timestamptz)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_sent_at IS NULL OR p_closes_at IS NULL THEN false
    WHEN p_sent_at < p_closes_at THEN true
    WHEN p_notice_at IS NULL THEN true            -- notice never recorded: the right is treated as still open
    WHEN p_notice_at >= p_closes_at THEN true     -- notice itself arrived after the window closed
    ELSE false
  END;
$$;

CREATE OR REPLACE FUNCTION public.rescission_staff_can_author()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.compliance_staff s WHERE s.user_id = auth.uid());
$$;
REVOKE ALL ON FUNCTION public.rescission_staff_can_author() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rescission_staff_can_author() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.rescission_staff_can_approve()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.compliance_staff s WHERE s.user_id = auth.uid() AND s.role IN ('reviewer', 'admin'));
$$;
REVOKE ALL ON FUNCTION public.rescission_staff_can_approve() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rescission_staff_can_approve() TO authenticated, service_role;

-- =============================================================
-- 1. NOTICE TEXT CATALOG (data, counsel-approved; nothing seeded)
-- =============================================================

CREATE TABLE IF NOT EXISTS public.rescission_notice_texts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  jurisdiction text NOT NULL CHECK (jurisdiction ~ '^US(-[A-Z]{2})?$'),
  locale text NOT NULL DEFAULT 'en' CHECK (locale ~ '^[a-z]{2}(-[A-Za-z0-9]{2,8})?$'),
  version integer NOT NULL CHECK (version >= 1),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 160),
  body_template text NOT NULL CHECK (char_length(btrim(body_template)) BETWEEN 1 AND 20000),
  copies_required integer NOT NULL DEFAULT 1 CHECK (copies_required BETWEEN 1 AND 5),
  source_refs jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(source_refs) = 'array'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'in_review', 'approved', 'retired')),
  legal_reviewer text,
  legal_reviewed_at timestamptz,
  effective_from date NOT NULL DEFAULT current_date,
  effective_to date,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (jurisdiction, locale, version),
  CHECK (effective_to IS NULL OR effective_to > effective_from),
  CHECK (status <> 'approved' OR (legal_reviewer IS NOT NULL AND btrim(legal_reviewer) <> '' AND legal_reviewed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_rescission_notice_texts_lookup
  ON public.rescission_notice_texts (jurisdiction, locale, effective_from DESC) WHERE status = 'approved';

CREATE OR REPLACE FUNCTION public.rescission_notice_texts_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('approved', 'retired') THEN
      RAISE EXCEPTION 'RESCISSION_NOTICE_IMMUTABLE' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('draft', 'in_review') THEN
      RAISE EXCEPTION 'RESCISSION_NOTICE_INITIAL_STATUS' USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE
  IF OLD.status IN ('approved', 'retired') THEN
    -- Approved wording never changes. Only retirement (and closing the effective range) is allowed.
    IF NEW.jurisdiction IS DISTINCT FROM OLD.jurisdiction OR NEW.locale IS DISTINCT FROM OLD.locale
       OR NEW.version IS DISTINCT FROM OLD.version OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.body_template IS DISTINCT FROM OLD.body_template OR NEW.copies_required IS DISTINCT FROM OLD.copies_required
       OR NEW.source_refs IS DISTINCT FROM OLD.source_refs OR NEW.legal_reviewer IS DISTINCT FROM OLD.legal_reviewer
       OR NEW.legal_reviewed_at IS DISTINCT FROM OLD.legal_reviewed_at OR NEW.effective_from IS DISTINCT FROM OLD.effective_from THEN
      RAISE EXCEPTION 'RESCISSION_NOTICE_IMMUTABLE' USING ERRCODE = '42501';
    END IF;
    IF NEW.status NOT IN (OLD.status, 'retired') OR (OLD.status = 'retired' AND NEW.status <> 'retired') THEN
      RAISE EXCEPTION 'RESCISSION_NOTICE_BAD_TRANSITION' USING ERRCODE = '22023';
    END IF;
  ELSIF NEW.status = 'approved' THEN
    IF NOT public.rescission_staff_can_approve() THEN
      RAISE EXCEPTION 'RESCISSION_NOTICE_APPROVAL_FORBIDDEN' USING ERRCODE = '42501';
    END IF;
    IF NEW.created_by IS NOT NULL AND NEW.created_by = auth.uid() THEN
      RAISE EXCEPTION 'RESCISSION_NOTICE_SELF_APPROVAL' USING ERRCODE = '42501';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_rescission_notice_texts_guard ON public.rescission_notice_texts;
CREATE TRIGGER trg_rescission_notice_texts_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.rescission_notice_texts
  FOR EACH ROW EXECUTE FUNCTION public.rescission_notice_texts_guard();

ALTER TABLE public.rescission_notice_texts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "rescission_notice_texts_select" ON public.rescission_notice_texts;
CREATE POLICY "rescission_notice_texts_select" ON public.rescission_notice_texts FOR SELECT TO authenticated
  USING (status = 'approved' OR public.rescission_staff_can_author());
DROP POLICY IF EXISTS "rescission_notice_texts_staff_insert" ON public.rescission_notice_texts;
CREATE POLICY "rescission_notice_texts_staff_insert" ON public.rescission_notice_texts FOR INSERT TO authenticated
  WITH CHECK (public.rescission_staff_can_author());
DROP POLICY IF EXISTS "rescission_notice_texts_staff_update" ON public.rescission_notice_texts;
CREATE POLICY "rescission_notice_texts_staff_update" ON public.rescission_notice_texts FOR UPDATE TO authenticated
  USING (public.rescission_staff_can_author()) WITH CHECK (public.rescission_staff_can_author());
DROP POLICY IF EXISTS "rescission_notice_texts_staff_delete" ON public.rescission_notice_texts;
CREATE POLICY "rescission_notice_texts_staff_delete" ON public.rescission_notice_texts FOR DELETE TO authenticated
  USING (public.rescission_staff_can_author());
REVOKE ALL ON public.rescission_notice_texts FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rescission_notice_texts TO authenticated;
GRANT ALL ON public.rescission_notice_texts TO service_role;

-- The approved, currently effective text for a jurisdiction (state first, then federal). NULL when counsel has not supplied one.
CREATE OR REPLACE FUNCTION public.rescission_notice_for(p_jurisdiction text, p_locale text DEFAULT 'en', p_on date DEFAULT current_date)
RETURNS public.rescission_notice_texts
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.*
  FROM public.rescission_notice_texts t
  WHERE t.status = 'approved'
    AND t.jurisdiction IN (p_jurisdiction, 'US')
    AND t.locale = COALESCE(p_locale, 'en')
    AND t.effective_from <= p_on AND (t.effective_to IS NULL OR t.effective_to > p_on)
  ORDER BY (t.jurisdiction = p_jurisdiction) DESC, t.version DESC
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.rescission_notice_for(text, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rescission_notice_for(text, text, date) TO authenticated, service_role;

-- =============================================================
-- 2. WINDOWS
-- =============================================================

CREATE TABLE IF NOT EXISTS public.contract_rescission_windows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  job_id uuid REFERENCES public.jobs(id) ON DELETE SET NULL,
  generated_document_id uuid REFERENCES public.generated_documents(id) ON DELETE SET NULL,
  idempotency_key text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 1 AND 120),

  jurisdiction text NOT NULL CHECK (jurisdiction ~ '^US(-[A-Z]{2})?$'),
  rule_version_id uuid REFERENCES public.compliance_rule_versions(id),
  sale_location text NOT NULL CHECK (sale_location IN ('customer_home', 'business_premises', 'phone', 'online', 'other')),
  signed_at timestamptz NOT NULL,
  timezone text NOT NULL,
  window_days integer NOT NULL CHECK (window_days BETWEEN 1 AND 30),
  deadline_date date NOT NULL,
  closes_at timestamptz NOT NULL,
  work_hold boolean NOT NULL DEFAULT false,

  status text NOT NULL DEFAULT 'pending_notice'
    CHECK (status IN ('pending_notice', 'open', 'cancelled', 'closed', 'waived')),
  emergency_waiver_signed boolean NOT NULL DEFAULT false,

  notice_source text CHECK (notice_source IN ('platform_text', 'owner_supplied')),
  notice_text_id uuid REFERENCES public.rescission_notice_texts(id),
  notice_form_label text,
  notice_delivered_at timestamptz,
  notice_late boolean NOT NULL DEFAULT false,

  cancelled_at timestamptz,
  cancellation_sent_at timestamptz,
  cancellation_method text CHECK (cancellation_method IN ('mail', 'email', 'customer_link', 'in_person', 'other')),
  cancellation_note text CHECK (cancellation_note IS NULL OR char_length(cancellation_note) <= 1000),
  late_request_at timestamptz,
  late_request_sent_at timestamptz,

  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  UNIQUE (user_id, idempotency_key),
  CHECK (deadline_date >= (signed_at AT TIME ZONE 'UTC')::date - 1),
  CHECK (status <> 'cancelled' OR (cancelled_at IS NOT NULL AND cancellation_sent_at IS NOT NULL)),
  CHECK (status NOT IN ('open') OR notice_delivered_at IS NOT NULL),
  CHECK (customer_id IS NOT NULL OR job_id IS NOT NULL OR generated_document_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_rescission_window_document
  ON public.contract_rescission_windows (user_id, generated_document_id) WHERE generated_document_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_rescission_windows_account_status
  ON public.contract_rescission_windows (user_id, status, closes_at);
CREATE INDEX IF NOT EXISTS idx_rescission_windows_job
  ON public.contract_rescission_windows (job_id) WHERE job_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_rescission_windows_customer
  ON public.contract_rescission_windows (customer_id) WHERE customer_id IS NOT NULL;
-- Used by rescission_close_expired(): only live windows are scanned.
CREATE INDEX IF NOT EXISTS idx_rescission_windows_open_closes
  ON public.contract_rescission_windows (closes_at) WHERE status = 'open';

-- Guard: immutable evidence columns, legal transitions only. One extra transition (closed -> cancelled) is allowed when a
-- timely request is recorded after the sweep already closed the window (flag set transaction-locally by the function).
CREATE OR REPLACE FUNCTION public.rescission_windows_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.jurisdiction IS DISTINCT FROM OLD.jurisdiction
     OR NEW.rule_version_id IS DISTINCT FROM OLD.rule_version_id OR NEW.sale_location IS DISTINCT FROM OLD.sale_location
     OR NEW.signed_at IS DISTINCT FROM OLD.signed_at OR NEW.timezone IS DISTINCT FROM OLD.timezone
     OR NEW.window_days IS DISTINCT FROM OLD.window_days OR NEW.deadline_date IS DISTINCT FROM OLD.deadline_date
     OR NEW.closes_at IS DISTINCT FROM OLD.closes_at OR NEW.work_hold IS DISTINCT FROM OLD.work_hold
     OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key OR NEW.emergency_waiver_signed IS DISTINCT FROM OLD.emergency_waiver_signed THEN
    RAISE EXCEPTION 'RESCISSION_WINDOW_IMMUTABLE' USING ERRCODE = '42501';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'pending_notice' AND NEW.status IN ('open', 'cancelled'))
    OR (OLD.status = 'open' AND NEW.status IN ('cancelled', 'closed'))
    OR (OLD.status = 'closed' AND NEW.status = 'cancelled' AND current_setting('vireek.rescission_reopen', true) = OLD.id::text)
  ) THEN
    RAISE EXCEPTION 'RESCISSION_INVALID_TRANSITION' USING ERRCODE = '22023';
  END IF;
  IF OLD.status IN ('cancelled', 'waived') AND (
       NEW.notice_delivered_at IS DISTINCT FROM OLD.notice_delivered_at OR NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at
       OR NEW.cancellation_sent_at IS DISTINCT FROM OLD.cancellation_sent_at) THEN
    RAISE EXCEPTION 'RESCISSION_WINDOW_FINAL' USING ERRCODE = '22023';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_rescission_windows_guard ON public.contract_rescission_windows;
CREATE TRIGGER trg_rescission_windows_guard
  BEFORE UPDATE ON public.contract_rescission_windows
  FOR EACH ROW EXECUTE FUNCTION public.rescission_windows_guard();

CREATE OR REPLACE FUNCTION public.rescission_windows_no_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Windows are evidence: no manual deletes. They go away only when the whole account is erased
  -- (profiles ON DELETE CASCADE): by then the parent profile row is already gone, so erasure is never blocked.
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = OLD.user_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'RESCISSION_WINDOW_NO_DELETE' USING ERRCODE = '42501';
END;
$$;
DROP TRIGGER IF EXISTS trg_rescission_windows_no_delete ON public.contract_rescission_windows;
CREATE TRIGGER trg_rescission_windows_no_delete
  BEFORE DELETE ON public.contract_rescission_windows
  FOR EACH ROW EXECUTE FUNCTION public.rescission_windows_no_delete();

ALTER TABLE public.contract_rescission_windows ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "rescission_windows_select" ON public.contract_rescission_windows;
CREATE POLICY "rescission_windows_select" ON public.contract_rescission_windows FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id());
REVOKE ALL ON public.contract_rescission_windows FROM anon, authenticated;
GRANT SELECT ON public.contract_rescission_windows TO authenticated;
GRANT ALL ON public.contract_rescission_windows TO service_role;

-- =============================================================
-- 3. NOTICE DELIVERIES (append-only)
-- =============================================================

CREATE TABLE IF NOT EXISTS public.rescission_notice_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  window_id uuid NOT NULL REFERENCES public.contract_rescission_windows(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  method text NOT NULL CHECK (method IN ('in_person_paper', 'mail', 'email', 'customer_link', 'other')),
  copies_given integer NOT NULL CHECK (copies_given BETWEEN 0 AND 10),
  copies_required integer NOT NULL CHECK (copies_required BETWEEN 1 AND 5),
  complete boolean NOT NULL,
  delivered_at timestamptz NOT NULL,
  recipient_acknowledged boolean NOT NULL DEFAULT false,
  acknowledgement_ref text CHECK (acknowledgement_ref IS NULL OR char_length(acknowledgement_ref) <= 200),
  notice_source text NOT NULL CHECK (notice_source IN ('platform_text', 'owner_supplied')),
  notice_text_id uuid REFERENCES public.rescission_notice_texts(id),
  notice_form_label text CHECK (notice_form_label IS NULL OR char_length(notice_form_label) BETWEEN 3 AND 120),
  rendered_text text CHECK (rendered_text IS NULL OR char_length(rendered_text) BETWEEN 1 AND 20000),
  rendered_text_sha256 text CHECK (rendered_text_sha256 IS NULL OR rendered_text_sha256 ~ '^[0-9a-f]{64}$'),
  note text CHECK (note IS NULL OR char_length(note) <= 1000),
  recorded_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (notice_source <> 'platform_text' OR (notice_text_id IS NOT NULL AND rendered_text IS NOT NULL AND rendered_text_sha256 IS NOT NULL)),
  CHECK (notice_source <> 'owner_supplied' OR notice_form_label IS NOT NULL)
);
-- Double-click / retry safety: the same delivery can only be recorded once.
CREATE UNIQUE INDEX IF NOT EXISTS uq_rescission_delivery_dedupe
  ON public.rescission_notice_deliveries (window_id, method, delivered_at);
CREATE INDEX IF NOT EXISTS idx_rescission_deliveries_window ON public.rescission_notice_deliveries (window_id, delivered_at);

CREATE OR REPLACE FUNCTION public.rescission_append_only()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Updates never. Deletes only as part of the cascade from an already-deleted window (account erasure).
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM public.contract_rescission_windows WHERE id = OLD.window_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'RESCISSION_APPEND_ONLY' USING ERRCODE = '42501';
END;
$$;
DROP TRIGGER IF EXISTS trg_rescission_deliveries_append_only ON public.rescission_notice_deliveries;
CREATE TRIGGER trg_rescission_deliveries_append_only
  BEFORE UPDATE OR DELETE ON public.rescission_notice_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.rescission_append_only();

ALTER TABLE public.rescission_notice_deliveries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "rescission_deliveries_select" ON public.rescission_notice_deliveries;
CREATE POLICY "rescission_deliveries_select" ON public.rescission_notice_deliveries FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id());
REVOKE ALL ON public.rescission_notice_deliveries FROM anon, authenticated;
GRANT SELECT ON public.rescission_notice_deliveries TO authenticated;
GRANT ALL ON public.rescission_notice_deliveries TO service_role;

-- =============================================================
-- 4. EVENTS (append-only audit)
-- =============================================================

CREATE TABLE IF NOT EXISTS public.rescission_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  window_id uuid NOT NULL REFERENCES public.contract_rescission_windows(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('opened', 'waived', 'notice_delivered', 'notice_incomplete', 'link_issued', 'cancelled', 'cancellation_late', 'closed')),
  actor text NOT NULL CHECK (actor IN ('staff', 'customer', 'system')),
  actor_user_id uuid,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(detail) = 'object' AND octet_length(detail::text) <= 4096),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rescission_events_window ON public.rescission_events (window_id, id);
DROP TRIGGER IF EXISTS trg_rescission_events_append_only ON public.rescission_events;
CREATE TRIGGER trg_rescission_events_append_only
  BEFORE UPDATE OR DELETE ON public.rescission_events
  FOR EACH ROW EXECUTE FUNCTION public.rescission_append_only();

ALTER TABLE public.rescission_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "rescission_events_select" ON public.rescission_events;
CREATE POLICY "rescission_events_select" ON public.rescission_events FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id());
REVOKE ALL ON public.rescission_events FROM anon, authenticated;
GRANT SELECT ON public.rescission_events TO authenticated;
GRANT ALL ON public.rescission_events TO service_role;

-- =============================================================
-- 5. CUSTOMER LINK TOKENS (service role only; hash only)
-- =============================================================

CREATE TABLE IF NOT EXISTS public.rescission_cancel_tokens (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  window_id uuid NOT NULL REFERENCES public.contract_rescission_windows(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rescission_tokens_window ON public.rescission_cancel_tokens (window_id);
ALTER TABLE public.rescission_cancel_tokens ENABLE ROW LEVEL SECURITY;  -- no policies: clients can never read or write tokens
REVOKE ALL ON public.rescission_cancel_tokens FROM anon, authenticated;
GRANT ALL ON public.rescission_cancel_tokens TO service_role;

-- =============================================================
-- 6. FUNCTIONS
-- =============================================================

-- 6a. Open a window. Called ONLY by the edge function after the rules engine decided one applies.
CREATE OR REPLACE FUNCTION public.rescission_open_window(
  p_user uuid, p_customer uuid, p_job uuid, p_document uuid,
  p_jurisdiction text, p_rule_version uuid, p_sale_location text,
  p_signed_at timestamptz, p_timezone text, p_days integer, p_deadline date,
  p_work_hold boolean, p_waiver boolean, p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.contract_rescission_windows;
  v_closes timestamptz;
BEGIN
  IF p_user IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user) THEN
    RAISE EXCEPTION 'RESCISSION_ACCOUNT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF p_idempotency_key IS NULL OR char_length(p_idempotency_key) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'RESCISSION_BAD_KEY' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row FROM public.contract_rescission_windows WHERE user_id = p_user AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN jsonb_build_object('window_id', v_row.id, 'created', false, 'status', v_row.status);
  END IF;

  IF p_customer IS NULL AND p_job IS NULL AND p_document IS NULL THEN
    RAISE EXCEPTION 'RESCISSION_SUBJECT_REQUIRED' USING ERRCODE = '22023';
  END IF;
  IF p_customer IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.customers WHERE id = p_customer AND user_id = p_user) THEN
    RAISE EXCEPTION 'RESCISSION_SUBJECT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF p_job IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.jobs WHERE id = p_job AND user_id = p_user) THEN
    RAISE EXCEPTION 'RESCISSION_SUBJECT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF p_document IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.generated_documents WHERE id = p_document AND user_id = p_user) THEN
    RAISE EXCEPTION 'RESCISSION_SUBJECT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF p_timezone IS NULL OR NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = p_timezone) THEN
    RAISE EXCEPTION 'RESCISSION_BAD_TIMEZONE' USING ERRCODE = '22023';
  END IF;
  IF p_days IS NULL OR p_days NOT BETWEEN 1 AND 30 OR p_deadline IS NULL
     OR p_deadline < ((p_signed_at AT TIME ZONE p_timezone)::date + 1) THEN
    RAISE EXCEPTION 'RESCISSION_BAD_DEADLINE' USING ERRCODE = '22023';
  END IF;
  IF p_rule_version IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.compliance_rule_versions WHERE id = p_rule_version AND status = 'approved') THEN
    RAISE EXCEPTION 'RESCISSION_RULE_NOT_APPROVED' USING ERRCODE = '22023';
  END IF;

  -- Closes at the START of the day after the deadline date, in the sale's timezone.
  v_closes := ((p_deadline + 1)::timestamp AT TIME ZONE p_timezone);

  INSERT INTO public.contract_rescission_windows (
    user_id, customer_id, job_id, generated_document_id, idempotency_key, jurisdiction, rule_version_id, sale_location,
    signed_at, timezone, window_days, deadline_date, closes_at, work_hold, status, emergency_waiver_signed, created_by)
  VALUES (
    p_user, p_customer, p_job, p_document, p_idempotency_key, p_jurisdiction, p_rule_version, p_sale_location,
    p_signed_at, p_timezone, p_days, p_deadline, v_closes, COALESCE(p_work_hold, false),
    CASE WHEN COALESCE(p_waiver, false) THEN 'waived' ELSE 'pending_notice' END, COALESCE(p_waiver, false), auth.uid())
  ON CONFLICT (user_id, idempotency_key) DO NOTHING
  RETURNING * INTO v_row;

  IF NOT FOUND THEN  -- lost a race with a concurrent identical call
    SELECT * INTO v_row FROM public.contract_rescission_windows WHERE user_id = p_user AND idempotency_key = p_idempotency_key;
    RETURN jsonb_build_object('window_id', v_row.id, 'created', false, 'status', v_row.status);
  END IF;

  INSERT INTO public.rescission_events (window_id, user_id, kind, actor, actor_user_id, detail)
  VALUES (v_row.id, p_user, CASE WHEN v_row.status = 'waived' THEN 'waived' ELSE 'opened' END, 'staff', auth.uid(),
          jsonb_build_object('jurisdiction', p_jurisdiction, 'deadline_date', p_deadline, 'window_days', p_days));
  RETURN jsonb_build_object('window_id', v_row.id, 'created', true, 'status', v_row.status);
END;
$$;
REVOKE ALL ON FUNCTION public.rescission_open_window(uuid, uuid, uuid, uuid, text, uuid, text, timestamptz, text, integer, date, boolean, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rescission_open_window(uuid, uuid, uuid, uuid, text, uuid, text, timestamptz, text, integer, date, boolean, boolean, text) TO service_role;

-- 6b. Record that the notice was delivered (office members).
CREATE OR REPLACE FUNCTION public.rescission_record_notice(
  p_window uuid, p_method text, p_copies integer, p_delivered_at timestamptz,
  p_acknowledged boolean, p_ack_ref text, p_notice_source text,
  p_notice_text_id uuid, p_rendered_text text, p_form_label text, p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  w public.contract_rescission_windows;
  t public.rescission_notice_texts;
  v_required integer := 1;
  v_when timestamptz := COALESCE(p_delivered_at, now());
  v_hash text;
  v_text text;
  v_complete boolean;
  v_delivery uuid;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL OR NOT public.rescission_can_manage() THEN
    RAISE EXCEPTION 'RESCISSION_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO w FROM public.contract_rescission_windows WHERE id = p_window AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'RESCISSION_WINDOW_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF w.status NOT IN ('pending_notice', 'open') THEN RAISE EXCEPTION 'RESCISSION_WINDOW_FINAL' USING ERRCODE = '22023'; END IF;

  IF p_method IS NULL OR p_method NOT IN ('in_person_paper', 'mail', 'email', 'customer_link', 'other') THEN
    RAISE EXCEPTION 'RESCISSION_BAD_METHOD' USING ERRCODE = '22023';
  END IF;
  IF p_copies IS NULL OR p_copies NOT BETWEEN 0 AND 10 THEN RAISE EXCEPTION 'RESCISSION_BAD_COPIES' USING ERRCODE = '22023'; END IF;
  IF v_when > now() + interval '5 minutes' THEN RAISE EXCEPTION 'RESCISSION_DATE_IN_FUTURE' USING ERRCODE = '22023'; END IF;
  IF p_note IS NOT NULL AND char_length(p_note) > 1000 THEN RAISE EXCEPTION 'RESCISSION_NOTE_TOO_LONG' USING ERRCODE = '22023'; END IF;
  IF p_ack_ref IS NOT NULL AND char_length(p_ack_ref) > 200 THEN RAISE EXCEPTION 'RESCISSION_BAD_REF' USING ERRCODE = '22023'; END IF;

  IF p_notice_source = 'platform_text' THEN
    SELECT * INTO t FROM public.rescission_notice_texts WHERE id = p_notice_text_id AND status IN ('approved');
    IF NOT FOUND OR t.jurisdiction NOT IN (w.jurisdiction, 'US') THEN
      RAISE EXCEPTION 'RESCISSION_NOTICE_TEXT_INVALID' USING ERRCODE = '22023';
    END IF;
    v_text := btrim(COALESCE(p_rendered_text, ''));
    IF v_text = '' OR char_length(v_text) > 20000 OR v_text ~ '\{\{' THEN
      RAISE EXCEPTION 'RESCISSION_RENDERED_TEXT_INVALID' USING ERRCODE = '22023';
    END IF;
    v_hash := encode(sha256(convert_to(v_text, 'UTF8')), 'hex');
    v_required := t.copies_required;
  ELSIF p_notice_source = 'owner_supplied' THEN
    IF p_form_label IS NULL OR char_length(btrim(p_form_label)) NOT BETWEEN 3 AND 120 THEN
      RAISE EXCEPTION 'RESCISSION_FORM_LABEL_REQUIRED' USING ERRCODE = '22023';
    END IF;
    v_text := NULL; v_hash := NULL;
  ELSE
    RAISE EXCEPTION 'RESCISSION_BAD_SOURCE' USING ERRCODE = '22023';
  END IF;

  v_complete := p_copies >= v_required;

  INSERT INTO public.rescission_notice_deliveries (
    window_id, user_id, method, copies_given, copies_required, complete, delivered_at, recipient_acknowledged, acknowledgement_ref,
    notice_source, notice_text_id, notice_form_label, rendered_text, rendered_text_sha256, note)
  VALUES (
    w.id, v_owner, p_method, p_copies, v_required, v_complete, v_when, COALESCE(p_acknowledged, false), NULLIF(btrim(p_ack_ref), ''),
    p_notice_source, CASE WHEN p_notice_source = 'platform_text' THEN p_notice_text_id END,
    CASE WHEN p_notice_source = 'owner_supplied' THEN btrim(p_form_label) END, v_text, v_hash, NULLIF(btrim(p_note), ''))
  ON CONFLICT (window_id, method, delivered_at) DO NOTHING
  RETURNING id INTO v_delivery;

  IF v_delivery IS NULL THEN  -- identical delivery already recorded: idempotent no-op
    RETURN jsonb_build_object('window_id', w.id, 'recorded', false, 'status', w.status, 'complete', v_complete);
  END IF;

  IF v_complete AND w.status = 'pending_notice' THEN
    UPDATE public.contract_rescission_windows SET
      status = 'open', notice_delivered_at = v_when, notice_late = (v_when >= w.closes_at),
      notice_source = p_notice_source, notice_text_id = CASE WHEN p_notice_source = 'platform_text' THEN p_notice_text_id END,
      notice_form_label = CASE WHEN p_notice_source = 'owner_supplied' THEN btrim(p_form_label) END
    WHERE id = w.id RETURNING * INTO w;
  END IF;

  INSERT INTO public.rescission_events (window_id, user_id, kind, actor, actor_user_id, detail)
  VALUES (w.id, v_owner, CASE WHEN v_complete THEN 'notice_delivered' ELSE 'notice_incomplete' END, 'staff', auth.uid(),
          jsonb_build_object('method', p_method, 'copies_given', p_copies, 'copies_required', v_required, 'source', p_notice_source,
                             'late', v_when >= w.closes_at));
  RETURN jsonb_build_object('window_id', w.id, 'recorded', true, 'status', w.status, 'complete', v_complete, 'notice_late', w.notice_late);
END;
$$;
REVOKE ALL ON FUNCTION public.rescission_record_notice(uuid, text, integer, timestamptz, boolean, text, text, uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rescission_record_notice(uuid, text, integer, timestamptz, boolean, text, text, uuid, text, text, text) TO authenticated;

-- Shared by the staff path and the customer-link path. Caller must already hold the row lock.
CREATE OR REPLACE FUNCTION public._rescission_apply_cancellation(
  w public.contract_rescission_windows, p_sent_at timestamptz, p_method text, p_note text, p_actor text, p_actor_user uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_timely boolean;
BEGIN
  IF w.status = 'cancelled' THEN
    RETURN jsonb_build_object('window_id', w.id, 'result', 'already_cancelled', 'timely', true, 'cancelled_at', w.cancelled_at);
  END IF;
  IF w.status = 'waived' THEN
    RETURN jsonb_build_object('window_id', w.id, 'result', 'not_applicable', 'timely', false);
  END IF;
  v_timely := public.rescission_is_timely(p_sent_at, w.closes_at, w.notice_delivered_at);

  IF v_timely THEN
    -- 'closed' is terminal in the state machine; a timely request on a window that was closed by the sweep can only
    -- happen when the request was sent before closes_at but recorded afterwards. Re-open it just for the cancellation.
    IF w.status = 'closed' THEN
      PERFORM set_config('vireek.rescission_reopen', w.id::text, true);
    END IF;
    UPDATE public.contract_rescission_windows SET
      status = 'cancelled', cancelled_at = now(), cancellation_sent_at = p_sent_at,
      cancellation_method = p_method, cancellation_note = p_note
    WHERE id = w.id;
    INSERT INTO public.rescission_events (window_id, user_id, kind, actor, actor_user_id, detail)
    VALUES (w.id, w.user_id, 'cancelled', p_actor, p_actor_user,
            jsonb_build_object('method', p_method, 'sent_at', p_sent_at, 'recorded_at', now()));
    RETURN jsonb_build_object('window_id', w.id, 'result', 'cancelled', 'timely', true, 'cancelled_at', now());
  END IF;

  UPDATE public.contract_rescission_windows SET
    late_request_at = COALESCE(late_request_at, now()), late_request_sent_at = COALESCE(late_request_sent_at, p_sent_at)
  WHERE id = w.id;
  INSERT INTO public.rescission_events (window_id, user_id, kind, actor, actor_user_id, detail)
  VALUES (w.id, w.user_id, 'cancellation_late', p_actor, p_actor_user,
          jsonb_build_object('method', p_method, 'sent_at', p_sent_at, 'recorded_at', now(), 'closes_at', w.closes_at));
  RETURN jsonb_build_object('window_id', w.id, 'result', 'late_recorded', 'timely', false);
END;
$$;
REVOKE ALL ON FUNCTION public._rescission_apply_cancellation(public.contract_rescission_windows, timestamptz, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._rescission_apply_cancellation(public.contract_rescission_windows, timestamptz, text, text, text, uuid) TO service_role;

-- 6c. Staff records a cancellation received by mail / email / in person.
CREATE OR REPLACE FUNCTION public.rescission_record_cancellation(p_window uuid, p_sent_at timestamptz, p_method text, p_note text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  w public.contract_rescission_windows;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL OR NOT public.rescission_can_manage() THEN
    RAISE EXCEPTION 'RESCISSION_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_method IS NULL OR p_method NOT IN ('mail', 'email', 'in_person', 'other') THEN
    RAISE EXCEPTION 'RESCISSION_BAD_METHOD' USING ERRCODE = '22023';
  END IF;
  IF p_sent_at IS NULL OR p_sent_at > now() + interval '5 minutes' THEN
    RAISE EXCEPTION 'RESCISSION_DATE_IN_FUTURE' USING ERRCODE = '22023';
  END IF;
  IF p_note IS NOT NULL AND char_length(p_note) > 1000 THEN RAISE EXCEPTION 'RESCISSION_NOTE_TOO_LONG' USING ERRCODE = '22023'; END IF;
  SELECT * INTO w FROM public.contract_rescission_windows WHERE id = p_window AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'RESCISSION_WINDOW_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  RETURN public._rescission_apply_cancellation(w, p_sent_at, p_method, NULLIF(btrim(p_note), ''), 'staff', auth.uid());
END;
$$;
REVOKE ALL ON FUNCTION public.rescission_record_cancellation(uuid, timestamptz, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rescission_record_cancellation(uuid, timestamptz, text, text) TO authenticated;

-- 6d. Customer link: issue (edge function, after it authenticated the office user), view, cancel.
CREATE OR REPLACE FUNCTION public.rescission_issue_token(p_user uuid, p_window uuid, p_token_hash text, p_expires_at timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  w public.contract_rescission_windows;
BEGIN
  SELECT * INTO w FROM public.contract_rescission_windows WHERE id = p_window AND user_id = p_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'RESCISSION_WINDOW_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF w.status IN ('cancelled', 'waived') THEN RAISE EXCEPTION 'RESCISSION_WINDOW_FINAL' USING ERRCODE = '22023'; END IF;
  IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'RESCISSION_BAD_TOKEN' USING ERRCODE = '22023'; END IF;
  IF p_expires_at IS NULL OR p_expires_at <= now() THEN RAISE EXCEPTION 'RESCISSION_BAD_EXPIRY' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.rescission_cancel_tokens (token_hash, window_id, user_id, expires_at) VALUES (p_token_hash, w.id, p_user, p_expires_at);
  INSERT INTO public.rescission_events (window_id, user_id, kind, actor, detail)
  VALUES (w.id, p_user, 'link_issued', 'staff', jsonb_build_object('expires_at', p_expires_at));
  RETURN jsonb_build_object('window_id', w.id, 'expires_at', p_expires_at);
END;
$$;
REVOKE ALL ON FUNCTION public.rescission_issue_token(uuid, uuid, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rescission_issue_token(uuid, uuid, text, timestamptz) TO service_role;

-- Minimal, PII-free view for the public page.
CREATE OR REPLACE FUNCTION public.rescission_public_view(p_token_hash text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  k public.rescission_cancel_tokens;
  w public.contract_rescission_windows;
  v_name text;
BEGIN
  SELECT * INTO k FROM public.rescission_cancel_tokens WHERE token_hash = p_token_hash;
  IF NOT FOUND THEN RETURN jsonb_build_object('valid', false, 'reason', 'unknown'); END IF;
  IF k.expires_at <= now() THEN RETURN jsonb_build_object('valid', false, 'reason', 'expired'); END IF;
  SELECT * INTO w FROM public.contract_rescission_windows WHERE id = k.window_id;
  SELECT NULLIF(btrim(company_name), '') INTO v_name FROM public.profiles WHERE id = w.user_id;
  RETURN jsonb_build_object(
    'valid', true, 'business_name', v_name, 'status', w.status, 'deadline_date', w.deadline_date, 'closes_at', w.closes_at,
    'timezone', w.timezone, 'already_cancelled', w.status = 'cancelled', 'used', k.used_at IS NOT NULL);
END;
$$;
REVOKE ALL ON FUNCTION public.rescission_public_view(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rescission_public_view(text) TO service_role;

CREATE OR REPLACE FUNCTION public.rescission_cancel_by_token(p_token_hash text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  k public.rescission_cancel_tokens;
  w public.contract_rescission_windows;
  v_res jsonb;
BEGIN
  SELECT * INTO k FROM public.rescission_cancel_tokens WHERE token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('result', 'invalid'); END IF;
  SELECT * INTO w FROM public.contract_rescission_windows WHERE id = k.window_id FOR UPDATE;
  -- Server time is the authoritative "sent" instant for the customer link: the customer cannot back-date it.
  IF k.expires_at <= now() AND k.used_at IS NULL THEN RETURN jsonb_build_object('result', 'expired'); END IF;
  IF k.used_at IS NOT NULL AND w.status <> 'cancelled' THEN
    -- Link already used for a request that was recorded as late: report it again, do not log a duplicate event.
    RETURN jsonb_build_object('result', 'late_recorded', 'user_id', w.user_id, 'job_id', w.job_id, 'customer_id', w.customer_id, 'repeat', true);
  END IF;
  v_res := public._rescission_apply_cancellation(w, now(), 'customer_link', NULL, 'customer', NULL);
  UPDATE public.rescission_cancel_tokens SET used_at = COALESCE(used_at, now()) WHERE token_hash = p_token_hash;
  RETURN v_res || jsonb_build_object('user_id', w.user_id, 'job_id', w.job_id, 'customer_id', w.customer_id);
END;
$$;
REVOKE ALL ON FUNCTION public.rescission_cancel_by_token(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rescission_cancel_by_token(text) TO service_role;

-- 6e. Sweep: close open windows whose notice was delivered before they ended. Idempotent. Schedule daily (service role).
CREATE OR REPLACE FUNCTION public.rescission_close_expired()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer := 0;
  r record;
BEGIN
  FOR r IN
    SELECT id, user_id FROM public.contract_rescission_windows
    WHERE status = 'open' AND closes_at <= now() AND notice_delivered_at < closes_at
    ORDER BY closes_at LIMIT 1000 FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.contract_rescission_windows SET status = 'closed' WHERE id = r.id AND status = 'open';
    INSERT INTO public.rescission_events (window_id, user_id, kind, actor) VALUES (r.id, r.user_id, 'closed', 'system');
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.rescission_close_expired() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rescission_close_expired() TO service_role;

-- 6f. Work-hold query (read-only helper; NOT wired into the job-start workflow).
CREATE OR REPLACE FUNCTION public.rescission_work_blocked(p_job uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.contract_rescission_windows w
    WHERE w.job_id = p_job AND w.user_id = public.get_account_owner_id() AND w.work_hold
      AND (w.status = 'pending_notice' OR (w.status = 'open' AND now() < w.closes_at))
  );
$$;
REVOKE ALL ON FUNCTION public.rescission_work_blocked(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rescission_work_blocked(uuid) TO authenticated, service_role;
