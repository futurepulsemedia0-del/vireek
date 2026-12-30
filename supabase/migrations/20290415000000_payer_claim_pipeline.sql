/*
  # Claims & payers pipeline (extends 20290312000102_job_payer_claims.sql)

  Additive only. claim_status and the existing RPCs are unchanged, so the CSV import and the
  job-details panel keep working. The richer pipeline status is DERIVED, never stored.

  Adds
  - payers: category, required_docs, filing_window_days
  - job_payer_claims: requested/paid amounts, due date, submitted/paid stamps, denial reason,
    appeal draft + human-confirmed submission time, disputed flag
  - payer_benchmark_optins + RPCs for an opt-in, k-anonymous (>= 5 accounts) amount median
  Rollback: drop the functions, trigger, table and columns created below.
*/

ALTER TABLE public.payers
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'home_warranty'
    CHECK (category IN ('home_warranty', 'insurance', 'property_manager', 'other')),
  ADD COLUMN IF NOT EXISTS required_docs text[] NOT NULL DEFAULT ARRAY['photos','report','invoice','coverage']
    CHECK (required_docs <@ ARRAY['photos','report','invoice','coverage']),
  ADD COLUMN IF NOT EXISTS filing_window_days integer CHECK (filing_window_days BETWEEN 1 AND 730);

ALTER TABLE public.job_payer_claims
  ADD COLUMN IF NOT EXISTS requested_amount_cents bigint CHECK (requested_amount_cents BETWEEN 0 AND 100000000000),
  ADD COLUMN IF NOT EXISTS paid_amount_cents bigint CHECK (paid_amount_cents BETWEEN 0 AND 100000000000),
  ADD COLUMN IF NOT EXISTS due_date date,
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS denial_reason text CHECK (denial_reason IN ('photo', 'unapproved', 'preexisting', 'late', 'other')),
  ADD COLUMN IF NOT EXISTS appeal_draft text CHECK (char_length(appeal_draft) <= 6000),
  ADD COLUMN IF NOT EXISTS appeal_submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS disputed boolean NOT NULL DEFAULT false;

-- Existing rows: submission date = creation date. paid_at stays NULL because it is unknown.
UPDATE public.job_payer_claims SET submitted_at = created_at WHERE submitted_at IS NULL;

CREATE OR REPLACE FUNCTION public.stamp_payer_claim()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_days integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.submitted_at := COALESCE(NEW.submitted_at, now());
    IF NEW.due_date IS NULL THEN
      SELECT filing_window_days INTO v_days FROM public.payers WHERE id = NEW.payer_id;
      IF v_days IS NOT NULL THEN NEW.due_date := (NEW.submitted_at)::date + v_days; END IF;
    END IF;
    IF NEW.claim_status = 'paid' THEN NEW.paid_at := COALESCE(NEW.paid_at, now()); END IF;
  ELSIF NEW.claim_status IS DISTINCT FROM OLD.claim_status THEN
    IF NEW.claim_status = 'paid' THEN
      NEW.paid_at := now();
    ELSIF OLD.claim_status = 'paid' AND NEW.claim_status <> 'closed' THEN
      NEW.paid_at := NULL;
      NEW.paid_amount_cents := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_stamp_payer_claim ON public.job_payer_claims;
CREATE TRIGGER trg_stamp_payer_claim BEFORE INSERT OR UPDATE ON public.job_payer_claims
  FOR EACH ROW EXECUTE FUNCTION public.stamp_payer_claim();

CREATE INDEX IF NOT EXISTS idx_job_payer_claims_due ON public.job_payer_claims (user_id, due_date) WHERE due_date IS NOT NULL;

-- Shared guard: returns the account id or raises.
CREATE OR REPLACE FUNCTION public.require_payer_claim_access()
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public.get_account_owner_id();
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  IF NOT public.can_manage_payer_claims() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN v_owner;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_payer_claim_pipeline()
RETURNS TABLE (
  id uuid, job_id uuid, payer_id uuid, payer_name text, payer_category text, required_docs text[],
  customer_name text, service_type text, job_status text, authorization_number text,
  claim_status text, approved_amount_cents bigint, requested_amount_cents bigint, paid_amount_cents bigint,
  due_date date, submitted_at timestamptz, paid_at timestamptz, denial_reason text,
  appeal_draft text, appeal_submitted_at timestamptz, disputed boolean,
  has_photos boolean, has_report boolean, has_invoice boolean
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE v_owner uuid := public.require_payer_claim_access();
BEGIN
  RETURN QUERY
  SELECT c.id, c.job_id, c.payer_id, p.name, p.category, p.required_docs,
         j.customer_name, j.service_type, j.job_status, c.authorization_number,
         c.claim_status, c.approved_amount_cents, c.requested_amount_cents, c.paid_amount_cents,
         c.due_date, c.submitted_at, c.paid_at, c.denial_reason,
         c.appeal_draft, c.appeal_submitted_at, c.disputed,
         EXISTS (SELECT 1 FROM public.job_photos f WHERE f.job_id = c.job_id AND f.user_id = v_owner),
         EXISTS (SELECT 1 FROM public.inspection_reports r WHERE r.job_id = c.job_id AND r.user_id = v_owner AND r.status IN ('published', 'signed')),
         EXISTS (SELECT 1 FROM public.invoices i WHERE i.job_id = c.job_id AND i.status IN ('sent', 'viewed', 'paid'))
    FROM public.job_payer_claims c
    JOIN public.payers p ON p.id = c.payer_id AND p.user_id = v_owner
    JOIN public.jobs j ON j.id = c.job_id AND j.user_id = v_owner
   WHERE c.user_id = v_owner
   ORDER BY c.due_date ASC NULLS LAST, c.updated_at DESC
   LIMIT 2000;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_payer_terms(p_payer_id uuid, p_category text, p_required_docs text[], p_filing_window_days integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public.require_payer_claim_access();
BEGIN
  UPDATE public.payers
     SET category = p_category, required_docs = COALESCE(p_required_docs, '{}'), filing_window_days = p_filing_window_days, updated_at = now()
   WHERE id = p_payer_id AND user_id = v_owner;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_claim_followup(
  p_claim_id uuid, p_requested_cents bigint, p_paid_cents bigint, p_due_date date, p_denial_reason text, p_disputed boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public.require_payer_claim_access();
BEGIN
  UPDATE public.job_payer_claims
     SET requested_amount_cents = p_requested_cents,
         paid_amount_cents = CASE WHEN claim_status = 'paid' THEN p_paid_cents END,
         due_date = p_due_date,
         denial_reason = CASE WHEN claim_status = 'denied' THEN p_denial_reason END,
         disputed = COALESCE(p_disputed, false),
         updated_at = now()
   WHERE id = p_claim_id AND user_id = v_owner;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_appeal_draft(p_claim_id uuid, p_draft text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public.require_payer_claim_access();
BEGIN
  UPDATE public.job_payer_claims SET appeal_draft = NULLIF(btrim(p_draft), ''), updated_at = now()
   WHERE id = p_claim_id AND user_id = v_owner AND claim_status = 'denied' AND appeal_submitted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'invalid: only an open denial can be edited' USING ERRCODE = '22023'; END IF;
END;
$$;

-- Records that a PERSON sent the appeal. Vireek does not send anything to the payer. Idempotent.
CREATE OR REPLACE FUNCTION public.mark_appeal_submitted(p_claim_id uuid)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_owner uuid := public.require_payer_claim_access();
  v_row public.job_payer_claims;
BEGIN
  SELECT * INTO v_row FROM public.job_payer_claims WHERE id = p_claim_id AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_row.appeal_submitted_at IS NOT NULL THEN RETURN v_row.appeal_submitted_at; END IF;
  IF v_row.claim_status <> 'denied' OR v_row.appeal_draft IS NULL THEN
    RAISE EXCEPTION 'invalid: save an appeal draft on a denied claim first' USING ERRCODE = '22023';
  END IF;
  UPDATE public.job_payer_claims SET appeal_submitted_at = now(), updated_at = now() WHERE id = p_claim_id;
  RETURN now();
END;
$$;

-- ---------------- opt-in, anonymous amount benchmark ----------------
CREATE TABLE IF NOT EXISTS public.payer_benchmark_optins (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  opted_in_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.payer_benchmark_optins ENABLE ROW LEVEL SECURITY; -- no policies: RPC only

CREATE OR REPLACE FUNCTION public.set_payer_benchmark_optin(p_on boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public.require_payer_claim_access();
BEGIN
  IF auth.uid() <> v_owner THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF p_on THEN
    INSERT INTO public.payer_benchmark_optins (user_id) VALUES (v_owner) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.payer_benchmark_optins WHERE user_id = v_owner;
  END IF;
  RETURN p_on;
END;
$$;

-- Network figure = median of each business's own median, so one large account cannot dominate.
-- Only job types the caller already has are returned; a cohort under 5 businesses returns NULL.
CREATE OR REPLACE FUNCTION public.get_payer_amount_benchmark()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_owner uuid := public.require_payer_claim_access();
  v_in boolean;
  v_rows jsonb;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.payer_benchmark_optins WHERE user_id = v_owner) INTO v_in;
  IF NOT v_in THEN RETURN jsonb_build_object('opted_in', false, 'rows', '[]'::jsonb); END IF;

  WITH per_account AS (
    SELECT c.user_id, lower(btrim(j.service_type)) AS kind,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY COALESCE(c.requested_amount_cents, c.approved_amount_cents)) AS med
      FROM public.job_payer_claims c
      JOIN public.jobs j ON j.id = c.job_id AND j.user_id = c.user_id
     WHERE c.created_at > now() - interval '365 days'
       AND COALESCE(c.requested_amount_cents, c.approved_amount_cents) IS NOT NULL
       AND btrim(COALESCE(j.service_type, '')) <> ''
       AND (c.user_id = v_owner OR c.user_id IN (SELECT o.user_id FROM public.payer_benchmark_optins o))
     GROUP BY 1, 2
  ), mine AS (
    SELECT kind, med FROM per_account WHERE user_id = v_owner
  ), network AS (
    SELECT kind, count(*) AS n, percentile_cont(0.5) WITHIN GROUP (ORDER BY med) AS med
      FROM per_account WHERE kind IN (SELECT kind FROM mine) GROUP BY kind
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'job_type', m.kind,
           'mine_cents', round(m.med),
           'network_cents', CASE WHEN n.n >= 5 THEN round(n.med) END
         ) ORDER BY m.kind), '[]'::jsonb)
    INTO v_rows FROM mine m JOIN network n USING (kind);
  RETURN jsonb_build_object('opted_in', true, 'rows', v_rows);
END;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'require_payer_claim_access()', 'get_payer_claim_pipeline()', 'set_payer_terms(uuid, text, text[], integer)',
    'set_claim_followup(uuid, bigint, bigint, date, text, boolean)', 'save_appeal_draft(uuid, text)',
    'mark_appeal_submitted(uuid)', 'set_payer_benchmark_optin(boolean)', 'get_payer_amount_benchmark()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;
