/*
  # Partner programme tiers: definitions, requirements, staff-approved tier changes, partner-facing statements

  Depends on 20261203000000_partner_portal.sql, 20290303000000_affiliate_commission_guardrails.sql,
  20290303000100_affiliate_commission_ledger.sql, 20290306000100_partner_revenue_share.sql and
  20290307000100_partner_portal_scope.sql. It EXTENDS that programme; it does not add a second one.

  What already existed (reused unchanged)
    - partners (tier text 'affiliate' | 'agency'), partner_referrals, partner_commission_ledger, partner_agreements,
      partner_payouts + immutable statement snapshots, partner_members (+ can_view_commissions), partner_scope_for().

  What this migration adds (the gaps)
    1. partner_tier_definitions   configurable tiers + requirements. EVERY number is NULL / false and every tier is
                                  config_status = 'todo_owner'. Nothing here is a commercial term until the owner confirms it.
                                  A tier that is not 'confirmed' + active cannot be requested or proposed.
    2. partners.tier is now a FOREIGN KEY to the definitions instead of a hard-coded CHECK (affiliate | agency).
    3. partner_tier_change_requests   the ONLY way to change partners.tier. A trigger rejects any other tier change
                                  (SQL editor, service role, other RPCs). Staff approval is mandatory; the decider can never
                                  be the requester (four eyes); decisions are immutable.
    4. partner-facing reads: partner_my_tier(), partner_my_payouts(), partner_my_statement(). Statements are the stored
                                  snapshots of APPROVED / PAID / CARRIED-FORWARD payouts, minus internal identifiers
                                  (Stripe invoice ids, contract document reference). Visible to owners and to members
                                  with can_view_commissions only.
    5. staff: staff_partner_tier_requests, staff_propose_partner_tier_change, staff_decide_partner_tier_change,
                                  staff_partner_tier_definitions, staff_upsert_partner_tier_definition (+ append-only audit).

  Money rules
    - A tier change NEVER touches commission terms. Commission % / months stay governed by partner_agreements and
      set_partner_commission_terms() (guardrails + audit). When a tier carries a default revenue share that differs from the
      partner's active agreement, the decision result says agreement_review_needed = true; staff then create a new
      agreement version through the existing flow.

  NOT covered / needs the owner:  TODO(owner) every requirement value, every default revenue share, tier names/labels beyond
  the two existing slugs, and the contract wording [COUNSEL].

  Idempotent: safe to run twice.
*/

-- rollback (manual; keep the tables, they are an audit trail):
--   DROP TRIGGER IF EXISTS trg_partners_tier_change_guard ON public.partners;
--   ALTER TABLE public.partners DROP CONSTRAINT IF EXISTS partners_tier_fkey;
--   ALTER TABLE public.partners ADD CONSTRAINT partners_tier_check CHECK (tier IN ('affiliate', 'agency'));
--   DROP FUNCTION IF EXISTS public.partner_request_tier_change(text, text), public.partner_cancel_tier_change_request(uuid),
--     public.staff_propose_partner_tier_change(uuid, text, text), public.staff_decide_partner_tier_change(uuid, boolean, text),
--     public.staff_partner_tier_requests(text, integer), public.staff_partner_tier_definitions(),
--     public.staff_upsert_partner_tier_definition(text, text, integer, boolean, text, integer, bigint, integer, boolean, boolean, numeric, text),
--     public.partner_my_tier(), public.partner_my_payouts(integer), public.partner_my_statement(uuid),
--     public.partner_tier_metrics(uuid), public.partner_tier_evaluate(jsonb, text);

-- 1) definitions ---------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.partner_tier_definitions (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z][a-z0-9_]{1,31}$'),
  label text NOT NULL CHECK (char_length(label) BETWEEN 2 AND 60),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  config_status text NOT NULL DEFAULT 'todo_owner' CHECK (config_status IN ('todo_owner', 'confirmed')),
  min_active_referrals integer CHECK (min_active_referrals IS NULL OR min_active_referrals >= 0),
  min_active_mrr_cents bigint CHECK (min_active_mrr_cents IS NULL OR min_active_mrr_cents >= 0),
  min_tenure_days integer CHECK (min_tenure_days IS NULL OR min_tenure_days >= 0),
  requires_certification boolean NOT NULL DEFAULT false,
  requires_active_agreement boolean NOT NULL DEFAULT false,
  default_revenue_share_pct numeric(5, 2) CHECK (default_revenue_share_pct IS NULL OR (default_revenue_share_pct >= 0 AND default_revenue_share_pct <= 100)),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- TODO(owner): the two slugs below are the tiers that already exist in production data. All requirement values are left
-- empty on purpose; fill them in through staff_upsert_partner_tier_definition() and set config_status = 'confirmed'.
INSERT INTO public.partner_tier_definitions (slug, label, sort_order, notes) VALUES
  ('affiliate', 'Affiliate', 10, 'TODO(owner): requirements and default revenue share not yet defined.'),
  ('agency',    'Agency',    20, 'TODO(owner): requirements and default revenue share not yet defined.')
ON CONFLICT (slug) DO NOTHING;

ALTER TABLE public.partner_tier_definitions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read_confirmed_or_staff_partner_tier_definitions" ON public.partner_tier_definitions;
CREATE POLICY "read_confirmed_or_staff_partner_tier_definitions" ON public.partner_tier_definitions
  FOR SELECT TO authenticated
  USING (public.is_vireek_staff(auth.uid()) OR (active AND config_status = 'confirmed'));

REVOKE ALL ON public.partner_tier_definitions FROM anon, authenticated;
GRANT SELECT ON public.partner_tier_definitions TO authenticated;

-- append-only audit of definition edits
CREATE TABLE IF NOT EXISTS public.partner_tier_definition_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL,
  actor_id uuid NOT NULL,
  before jsonb,
  after jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_partner_tier_def_audit_slug ON public.partner_tier_definition_audit (slug, created_at DESC);

ALTER TABLE public.partner_tier_definition_audit ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "staff_select_partner_tier_definition_audit" ON public.partner_tier_definition_audit;
CREATE POLICY "staff_select_partner_tier_definition_audit" ON public.partner_tier_definition_audit
  FOR SELECT TO authenticated USING (public.is_vireek_staff(auth.uid()));
REVOKE ALL ON public.partner_tier_definition_audit FROM anon, authenticated;
GRANT SELECT ON public.partner_tier_definition_audit TO authenticated;

CREATE OR REPLACE FUNCTION public.partner_tier_audit_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'partner tier audit rows are append-only' USING ERRCODE = 'insufficient_privilege';
END;
$$;

DROP TRIGGER IF EXISTS trg_partner_tier_def_audit_immutable ON public.partner_tier_definition_audit;
CREATE TRIGGER trg_partner_tier_def_audit_immutable
  BEFORE UPDATE OR DELETE ON public.partner_tier_definition_audit
  FOR EACH ROW EXECUTE FUNCTION public.partner_tier_audit_immutable();

-- 2) partners.tier -> FK ---------------------------------------------------------------------------------------------
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.partners'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%tier%' AND pg_get_constraintdef(oid) ILIKE '%affiliate%'
  LOOP
    EXECUTE format('ALTER TABLE public.partners DROP CONSTRAINT %I', c.conname);
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'partners_tier_fkey' AND conrelid = 'public.partners'::regclass) THEN
    ALTER TABLE public.partners
      ADD CONSTRAINT partners_tier_fkey FOREIGN KEY (tier) REFERENCES public.partner_tier_definitions (slug);
  END IF;
END $$;

-- 3) tier change requests --------------------------------------------------------------------------------------------
-- No FK to partners on purpose (same convention as the commission tables): the decision history must survive a partner delete.
CREATE TABLE IF NOT EXISTS public.partner_tier_change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL,
  from_tier text NOT NULL,
  to_tier text NOT NULL REFERENCES public.partner_tier_definitions (slug),
  initiated_by text NOT NULL CHECK (initiated_by IN ('partner', 'staff')),
  requested_by uuid NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 1000),
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  requirements_met boolean,
  override_requirements boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by uuid,
  decided_at timestamptz,
  decision_reason text CHECK (decision_reason IS NULL OR char_length(decision_reason) BETWEEN 10 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_tier_change_different CHECK (from_tier <> to_tier),
  CONSTRAINT partner_tier_change_decided_shape CHECK (
    (status = 'pending' AND decided_at IS NULL AND decided_by IS NULL AND decision_reason IS NULL)
    OR (status IN ('approved', 'rejected') AND decided_at IS NOT NULL AND decided_by IS NOT NULL AND decision_reason IS NOT NULL)
    OR (status = 'cancelled' AND decided_at IS NOT NULL AND decided_by IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_partner_tier_change_one_pending
  ON public.partner_tier_change_requests (partner_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_partner_tier_change_partner ON public.partner_tier_change_requests (partner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_partner_tier_change_status ON public.partner_tier_change_requests (status, created_at DESC);

ALTER TABLE public.partner_tier_change_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner_or_staff_select_partner_tier_change_requests" ON public.partner_tier_change_requests;
CREATE POLICY "owner_or_staff_select_partner_tier_change_requests" ON public.partner_tier_change_requests
  FOR SELECT TO authenticated
  USING (
    public.is_vireek_staff(auth.uid())
    OR EXISTS (SELECT 1 FROM public.partners p WHERE p.id = partner_tier_change_requests.partner_id AND p.user_id = auth.uid())
  );

REVOKE ALL ON public.partner_tier_change_requests FROM anon, authenticated;
GRANT SELECT ON public.partner_tier_change_requests TO authenticated;

CREATE OR REPLACE FUNCTION public.partner_tier_change_requests_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'a tier change request cannot be deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'a decided tier change request is immutable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (to_jsonb(NEW) - 'status' - 'decided_by' - 'decided_at' - 'decision_reason' - 'evidence')
     IS DISTINCT FROM
     (to_jsonb(OLD) - 'status' - 'decided_by' - 'decided_at' - 'decision_reason' - 'evidence') THEN
    RAISE EXCEPTION 'only the decision fields of a pending tier change request may change' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_partner_tier_change_requests_guard ON public.partner_tier_change_requests;
CREATE TRIGGER trg_partner_tier_change_requests_guard
  BEFORE UPDATE OR DELETE ON public.partner_tier_change_requests
  FOR EACH ROW EXECUTE FUNCTION public.partner_tier_change_requests_guard();

-- 3b) partners.tier can only move through an APPROVED request ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.partners_tier_change_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req_id uuid;
BEGIN
  IF NEW.tier IS NOT DISTINCT FROM OLD.tier THEN
    RETURN NEW;
  END IF;

  BEGIN
    v_req_id := nullif(current_setting('app.partner_tier_change_request_id', true), '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    v_req_id := NULL;
  END;

  IF v_req_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.partner_tier_change_requests r
    WHERE r.id = v_req_id AND r.status = 'approved' AND r.partner_id = NEW.id
      AND r.from_tier = OLD.tier AND r.to_tier = NEW.tier
  ) THEN
    RAISE EXCEPTION 'tier_guardrail: a partner tier can only change through an approved tier change request.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_partners_tier_change_guard ON public.partners;
CREATE TRIGGER trg_partners_tier_change_guard
  BEFORE UPDATE OF tier ON public.partners
  FOR EACH ROW EXECUTE FUNCTION public.partners_tier_change_guard();

-- 4) metrics + requirement evaluation (internal) ----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.partner_tier_metrics(p_partner_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'active_referrals', (SELECT count(*) FROM public.partner_referrals r WHERE r.partner_id = p.id AND r.status = 'converted'),
    'active_mrr_cents', (SELECT COALESCE(sum(r.mrr_cents), 0)::bigint FROM public.partner_referrals r WHERE r.partner_id = p.id AND r.status = 'converted'),
    'tenure_days', CASE WHEN p.approved_at IS NULL THEN 0 ELSE GREATEST(0, (now()::date - p.approved_at::date)) END,
    'certified', EXISTS (SELECT 1 FROM public.partner_certifications c WHERE c.user_id = p.user_id),
    'has_active_agreement', EXISTS (SELECT 1 FROM public.partner_agreements a WHERE a.partner_id = p.id AND a.status = 'active')
  )
  FROM public.partners p
  WHERE p.id = p_partner_id;
$$;

CREATE OR REPLACE FUNCTION public.partner_tier_evaluate(p_metrics jsonb, p_tier text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  d public.partner_tier_definitions;
  v_checks jsonb := '[]'::jsonb;
  v_all boolean;
BEGIN
  SELECT * INTO d FROM public.partner_tier_definitions WHERE slug = p_tier;
  IF d.slug IS NULL OR p_metrics IS NULL THEN
    RETURN NULL;
  END IF;

  IF d.min_active_referrals IS NOT NULL THEN
    v_checks := v_checks || jsonb_build_array(jsonb_build_object(
      'key', 'min_active_referrals', 'required', d.min_active_referrals,
      'actual', (p_metrics ->> 'active_referrals')::bigint,
      'met', (p_metrics ->> 'active_referrals')::bigint >= d.min_active_referrals));
  END IF;
  IF d.min_active_mrr_cents IS NOT NULL THEN
    v_checks := v_checks || jsonb_build_array(jsonb_build_object(
      'key', 'min_active_mrr_cents', 'required', d.min_active_mrr_cents,
      'actual', (p_metrics ->> 'active_mrr_cents')::bigint,
      'met', (p_metrics ->> 'active_mrr_cents')::bigint >= d.min_active_mrr_cents));
  END IF;
  IF d.min_tenure_days IS NOT NULL THEN
    v_checks := v_checks || jsonb_build_array(jsonb_build_object(
      'key', 'min_tenure_days', 'required', d.min_tenure_days,
      'actual', (p_metrics ->> 'tenure_days')::bigint,
      'met', (p_metrics ->> 'tenure_days')::bigint >= d.min_tenure_days));
  END IF;
  IF d.requires_certification THEN
    v_checks := v_checks || jsonb_build_array(jsonb_build_object(
      'key', 'requires_certification', 'required', true,
      'actual', (p_metrics ->> 'certified')::boolean, 'met', (p_metrics ->> 'certified')::boolean));
  END IF;
  IF d.requires_active_agreement THEN
    v_checks := v_checks || jsonb_build_array(jsonb_build_object(
      'key', 'requires_active_agreement', 'required', true,
      'actual', (p_metrics ->> 'has_active_agreement')::boolean, 'met', (p_metrics ->> 'has_active_agreement')::boolean));
  END IF;

  SELECT bool_and((c ->> 'met')::boolean) INTO v_all FROM jsonb_array_elements(v_checks) AS c;

  RETURN jsonb_build_object(
    'tier', d.slug,
    'label', d.label,
    'active', d.active,
    'configured', d.config_status = 'confirmed',
    -- unconfirmed (TODO(owner)) tiers are never "met": the answer is unknown, not yes
    'met', CASE WHEN d.config_status <> 'confirmed' THEN NULL ELSE COALESCE(v_all, true) END,
    'default_revenue_share_pct', d.default_revenue_share_pct,
    'checks', v_checks
  );
END;
$$;

REVOKE ALL ON FUNCTION public.partner_tier_metrics(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_tier_evaluate(jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_tier_change_requests_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partners_tier_change_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_tier_audit_immutable() FROM PUBLIC, anon, authenticated;

-- 5) partner: request / cancel ---------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.partner_request_tier_change(p_to_tier text, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_partner public.partners;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_to text := lower(btrim(coalesce(p_to_tier, '')));
  v_def public.partner_tier_definitions;
  v_metrics jsonb;
  v_eval jsonb;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_partner FROM public.partners WHERE user_id = v_uid AND status = 'approved' FOR UPDATE;
  IF v_partner.id IS NULL THEN
    RAISE EXCEPTION 'Only an approved partner owner can request a tier change.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_reason) < 10 OR char_length(v_reason) > 1000 THEN
    RAISE EXCEPTION 'tier_guardrail: please explain the request in 10 to 1000 characters.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_def FROM public.partner_tier_definitions WHERE slug = v_to AND active AND config_status = 'confirmed';
  IF v_def.slug IS NULL OR v_def.slug = v_partner.tier THEN
    RAISE EXCEPTION 'tier_guardrail: that tier is not available.' USING ERRCODE = 'check_violation';
  END IF;

  v_metrics := public.partner_tier_metrics(v_partner.id);
  v_eval := public.partner_tier_evaluate(v_metrics, v_def.slug);
  IF (v_eval ->> 'met') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'tier_guardrail: the requirements for that tier are not met yet.' USING ERRCODE = 'check_violation';
  END IF;

  BEGIN
    INSERT INTO public.partner_tier_change_requests
      (partner_id, from_tier, to_tier, initiated_by, requested_by, reason, evidence, requirements_met)
    VALUES
      (v_partner.id, v_partner.tier, v_def.slug, 'partner', v_uid, v_reason,
       jsonb_build_object('metrics', v_metrics, 'evaluation', v_eval, 'evaluated_at', now()), true)
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'tier_guardrail: a tier change request is already pending.' USING ERRCODE = 'check_violation';
  END;

  RETURN jsonb_build_object('id', v_id, 'status', 'pending', 'from_tier', v_partner.tier, 'to_tier', v_def.slug);
END;
$$;

CREATE OR REPLACE FUNCTION public.partner_cancel_tier_change_request(p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_req public.partner_tier_change_requests;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT r.* INTO v_req
  FROM public.partner_tier_change_requests r
  JOIN public.partners p ON p.id = r.partner_id AND p.user_id = v_uid
  WHERE r.id = p_request_id AND r.initiated_by = 'partner'
  FOR UPDATE OF r;

  IF v_req.id IS NULL THEN
    RAISE EXCEPTION 'Request not found.' USING ERRCODE = 'P0002';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'stale_tier_request: this request has already been decided.' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.partner_tier_change_requests
  SET status = 'cancelled', decided_by = v_uid, decided_at = now(), decision_reason = 'Cancelled by the partner.'
  WHERE id = v_req.id;

  RETURN jsonb_build_object('id', v_req.id, 'status', 'cancelled');
END;
$$;

-- 6) staff: propose / decide / list / configure ----------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_propose_partner_tier_change(p_partner_id uuid, p_to_tier text, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_partner public.partners;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_to text := lower(btrim(coalesce(p_to_tier, '')));
  v_def public.partner_tier_definitions;
  v_metrics jsonb;
  v_eval jsonb;
  v_met boolean;
  v_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_vireek_staff(v_uid) THEN
    RAISE EXCEPTION 'Staff only.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_reason) < 10 OR char_length(v_reason) > 1000 THEN
    RAISE EXCEPTION 'tier_guardrail: a reason of 10 to 1000 characters is required.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_partner FROM public.partners WHERE id = p_partner_id AND status = 'approved' FOR UPDATE;
  IF v_partner.id IS NULL THEN
    RAISE EXCEPTION 'Partner not found or not approved.' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_def FROM public.partner_tier_definitions WHERE slug = v_to AND active AND config_status = 'confirmed';
  IF v_def.slug IS NULL OR v_def.slug = v_partner.tier THEN
    RAISE EXCEPTION 'tier_guardrail: that tier is not available (inactive, unconfirmed, or the partner is already on it).' USING ERRCODE = 'check_violation';
  END IF;

  v_metrics := public.partner_tier_metrics(v_partner.id);
  v_eval := public.partner_tier_evaluate(v_metrics, v_def.slug);
  v_met := (v_eval ->> 'met')::boolean;

  BEGIN
    INSERT INTO public.partner_tier_change_requests
      (partner_id, from_tier, to_tier, initiated_by, requested_by, reason, evidence, requirements_met, override_requirements)
    VALUES
      (v_partner.id, v_partner.tier, v_def.slug, 'staff', v_uid, v_reason,
       jsonb_build_object('metrics', v_metrics, 'evaluation', v_eval, 'evaluated_at', now()),
       v_met, v_met IS DISTINCT FROM true)
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'tier_guardrail: a tier change request is already pending for this partner.' USING ERRCODE = 'check_violation';
  END;

  RETURN jsonb_build_object('id', v_id, 'status', 'pending', 'override_requirements', v_met IS DISTINCT FROM true);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_decide_partner_tier_change(p_request_id uuid, p_approve boolean, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_req public.partner_tier_change_requests;
  v_partner public.partners;
  v_def public.partner_tier_definitions;
  v_metrics jsonb;
  v_eval jsonb;
  v_agr_rate numeric;
  v_review boolean := false;
BEGIN
  IF v_uid IS NULL OR NOT public.is_vireek_staff(v_uid) THEN
    RAISE EXCEPTION 'Staff only.' USING ERRCODE = '42501';
  END IF;
  IF p_approve IS NULL THEN
    RAISE EXCEPTION 'tier_guardrail: approve or reject must be explicit.' USING ERRCODE = 'check_violation';
  END IF;
  IF char_length(v_reason) < 10 OR char_length(v_reason) > 1000 THEN
    RAISE EXCEPTION 'tier_guardrail: a decision reason of 10 to 1000 characters is required.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_req FROM public.partner_tier_change_requests WHERE id = p_request_id FOR UPDATE;
  IF v_req.id IS NULL THEN
    RAISE EXCEPTION 'Request not found.' USING ERRCODE = 'P0002';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'stale_tier_request: this request has already been decided.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_req.requested_by = v_uid THEN
    RAISE EXCEPTION 'tier_guardrail: a different staff member must decide a request you made.' USING ERRCODE = 'check_violation';
  END IF;

  IF NOT p_approve THEN
    UPDATE public.partner_tier_change_requests
    SET status = 'rejected', decided_by = v_uid, decided_at = now(), decision_reason = v_reason
    WHERE id = v_req.id;
    RETURN jsonb_build_object('id', v_req.id, 'status', 'rejected');
  END IF;

  SELECT * INTO v_partner FROM public.partners WHERE id = v_req.partner_id FOR UPDATE;
  IF v_partner.id IS NULL OR v_partner.status <> 'approved' THEN
    RAISE EXCEPTION 'tier_guardrail: the partner is no longer approved; reject this request.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_partner.tier <> v_req.from_tier THEN
    RAISE EXCEPTION 'stale_tier_request: the partner tier changed since this request was made; reject it.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_def FROM public.partner_tier_definitions WHERE slug = v_req.to_tier AND active AND config_status = 'confirmed';
  IF v_def.slug IS NULL THEN
    RAISE EXCEPTION 'tier_guardrail: the target tier is no longer active and confirmed; reject this request.' USING ERRCODE = 'check_violation';
  END IF;

  v_metrics := public.partner_tier_metrics(v_partner.id);
  v_eval := public.partner_tier_evaluate(v_metrics, v_def.slug);
  IF v_req.initiated_by = 'partner' AND (v_eval ->> 'met') IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'tier_guardrail: the partner no longer meets the requirements; reject this request.' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.partner_tier_change_requests
  SET status = 'approved', decided_by = v_uid, decided_at = now(), decision_reason = v_reason,
      evidence = evidence || jsonb_build_object('decision_metrics', v_metrics, 'decision_evaluation', v_eval, 'decided_evaluated_at', now())
  WHERE id = v_req.id;

  PERFORM set_config('app.partner_tier_change_request_id', v_req.id::text, true);
  UPDATE public.partners SET tier = v_req.to_tier WHERE id = v_partner.id;
  PERFORM set_config('app.partner_tier_change_request_id', '', true);

  SELECT a.revenue_share_pct INTO v_agr_rate
  FROM public.partner_agreements a WHERE a.partner_id = v_partner.id AND a.status = 'active';
  v_review := v_def.default_revenue_share_pct IS NOT NULL AND v_agr_rate IS DISTINCT FROM v_def.default_revenue_share_pct;

  RETURN jsonb_build_object(
    'id', v_req.id, 'status', 'approved', 'from_tier', v_req.from_tier, 'to_tier', v_req.to_tier,
    'active_agreement_revenue_share_pct', v_agr_rate,
    'tier_default_revenue_share_pct', v_def.default_revenue_share_pct,
    -- commission terms are NOT changed by a tier change; staff adjust them through a new agreement version
    'agreement_review_needed', v_review
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_partner_tier_requests(p_status text DEFAULT 'pending', p_limit integer DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer := LEAST(GREATEST(coalesce(p_limit, 100), 1), 500);
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Staff only.' USING ERRCODE = '42501';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('pending', 'approved', 'rejected', 'cancelled') THEN
    RAISE EXCEPTION 'Unknown status.' USING ERRCODE = 'check_violation';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC)
    FROM (
      SELECT r.id, r.partner_id, p.company_name, r.from_tier, r.to_tier, r.initiated_by, r.requested_by,
             (r.requested_by = auth.uid()) AS requested_by_me,
             r.reason, r.evidence, r.requirements_met, r.override_requirements, r.status,
             r.decided_by, r.decided_at, r.decision_reason, r.created_at
      FROM public.partner_tier_change_requests r
      LEFT JOIN public.partners p ON p.id = r.partner_id
      WHERE (p_status IS NULL OR r.status = p_status)
      ORDER BY r.created_at DESC
      LIMIT v_limit
    ) t
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_partner_tier_definitions()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Staff only.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(to_jsonb(d) ORDER BY d.sort_order, d.slug)
    FROM public.partner_tier_definitions d
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_upsert_partner_tier_definition(
  p_slug text,
  p_label text,
  p_sort_order integer,
  p_active boolean,
  p_config_status text,
  p_min_active_referrals integer,
  p_min_active_mrr_cents bigint,
  p_min_tenure_days integer,
  p_requires_certification boolean,
  p_requires_active_agreement boolean,
  p_default_revenue_share_pct numeric,
  p_notes text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_before jsonb;
  v_after jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.is_vireek_staff(v_uid) THEN
    RAISE EXCEPTION 'Staff only.' USING ERRCODE = '42501';
  END IF;
  IF p_config_status IS NULL OR p_config_status NOT IN ('todo_owner', 'confirmed') THEN
    RAISE EXCEPTION 'tier_guardrail: config_status must be todo_owner or confirmed.' USING ERRCODE = 'check_violation';
  END IF;
  -- Deactivating a tier that partners are on would strand them; require a move first.
  IF p_active IS NOT TRUE AND EXISTS (SELECT 1 FROM public.partners WHERE tier = v_slug) THEN
    RAISE EXCEPTION 'tier_guardrail: partners are still on this tier; move them before deactivating it.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT to_jsonb(d) INTO v_before FROM public.partner_tier_definitions d WHERE d.slug = v_slug;

  INSERT INTO public.partner_tier_definitions AS d
    (slug, label, sort_order, active, config_status, min_active_referrals, min_active_mrr_cents, min_tenure_days,
     requires_certification, requires_active_agreement, default_revenue_share_pct, notes, updated_by, updated_at)
  VALUES
    (v_slug, btrim(coalesce(p_label, '')), coalesce(p_sort_order, 0), coalesce(p_active, true), p_config_status,
     p_min_active_referrals, p_min_active_mrr_cents, p_min_tenure_days,
     coalesce(p_requires_certification, false), coalesce(p_requires_active_agreement, false),
     p_default_revenue_share_pct, nullif(btrim(coalesce(p_notes, '')), ''), v_uid, now())
  ON CONFLICT (slug) DO UPDATE SET
    label = EXCLUDED.label, sort_order = EXCLUDED.sort_order, active = EXCLUDED.active,
    config_status = EXCLUDED.config_status, min_active_referrals = EXCLUDED.min_active_referrals,
    min_active_mrr_cents = EXCLUDED.min_active_mrr_cents, min_tenure_days = EXCLUDED.min_tenure_days,
    requires_certification = EXCLUDED.requires_certification, requires_active_agreement = EXCLUDED.requires_active_agreement,
    default_revenue_share_pct = EXCLUDED.default_revenue_share_pct, notes = EXCLUDED.notes,
    updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at
  RETURNING to_jsonb(d) INTO v_after;

  INSERT INTO public.partner_tier_definition_audit (slug, actor_id, before, after) VALUES (v_slug, v_uid, v_before, v_after);
  RETURN v_after;
END;
$$;

-- 7) partner reads (owner or member; money only with can_view_commissions) --------------------------------------------
CREATE OR REPLACE FUNCTION public.partner_my_tier()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_scope record;
  v_partner public.partners;
  v_metrics jsonb;
  v_money boolean;
  v_available jsonb;
  v_pending jsonb;
  v_history jsonb;
  v_current jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_scope FROM public.partner_scope_for(v_uid);
  IF NOT FOUND THEN
    RETURN jsonb_build_object('has_scope', false);
  END IF;
  v_money := v_scope.can_view_commissions;

  SELECT * INTO v_partner FROM public.partners WHERE id = v_scope.partner_id;
  v_metrics := public.partner_tier_metrics(v_partner.id);
  IF NOT v_money THEN
    v_metrics := v_metrics - 'active_mrr_cents';
  END IF;

  -- current tier: label always; requirements only when confirmed
  SELECT jsonb_build_object('slug', d.slug, 'label', d.label, 'configured', d.config_status = 'confirmed')
  INTO v_current FROM public.partner_tier_definitions d WHERE d.slug = v_partner.tier;

  SELECT COALESCE(jsonb_agg(e ORDER BY (e ->> 'sort_order')::int, e ->> 'tier'), '[]'::jsonb) INTO v_available
  FROM (
    SELECT public.partner_tier_evaluate(public.partner_tier_metrics(v_partner.id), d.slug)
           || jsonb_build_object('sort_order', d.sort_order) AS e
    FROM public.partner_tier_definitions d
    WHERE d.active AND d.config_status = 'confirmed' AND d.slug <> v_partner.tier
  ) x;

  IF NOT v_money THEN
    -- hide money-denominated requirements from members without commission rights
    SELECT COALESCE(jsonb_agg(
      jsonb_set(e, '{checks}', COALESCE((SELECT jsonb_agg(c) FROM jsonb_array_elements(e -> 'checks') c WHERE c ->> 'key' <> 'min_active_mrr_cents'), '[]'::jsonb))
      - 'default_revenue_share_pct'
    ), '[]'::jsonb) INTO v_available FROM jsonb_array_elements(v_available) e;
  END IF;

  SELECT to_jsonb(t) INTO v_pending FROM (
    SELECT r.id, r.from_tier, r.to_tier, r.initiated_by, r.reason, r.status, r.created_at
    FROM public.partner_tier_change_requests r WHERE r.partner_id = v_partner.id AND r.status = 'pending'
  ) t;

  SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC), '[]'::jsonb) INTO v_history FROM (
    SELECT r.id, r.from_tier, r.to_tier, r.initiated_by, r.status, r.decision_reason, r.created_at, r.decided_at
    FROM public.partner_tier_change_requests r WHERE r.partner_id = v_partner.id
    ORDER BY r.created_at DESC LIMIT 10
  ) t;

  RETURN jsonb_build_object(
    'has_scope', true, 'partner_id', v_partner.id, 'is_owner', v_scope.is_owner,
    'can_view_commissions', v_money, 'current', v_current, 'metrics', v_metrics,
    'available', v_available, 'pending', v_pending, 'history', v_history
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.partner_my_payouts(p_limit integer DEFAULT 36)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_scope record;
  v_limit integer := LEAST(GREATEST(coalesce(p_limit, 36), 1), 120);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_scope FROM public.partner_scope_for(v_uid);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No partner access.' USING ERRCODE = '42501';
  END IF;
  IF NOT v_scope.can_view_commissions THEN
    RAISE EXCEPTION 'Statements are not available for your role.' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(to_jsonb(t) ORDER BY t.period_start DESC NULLS LAST, t.created_at DESC)
    FROM (
      SELECT o.id, o.partner_id, p.company_name, NULL::text AS channel, o.source, o.period_start, o.period_end,
             o.status, o.carry_reason, o.gross_cents, o.clawback_cents, o.net_cents, o.min_payout_cents,
             o.entry_count, o.agreement_version, o.calculated_at, o.approved_at, o.paid_at,
             o.payment_method, o.payment_reference, o.created_at
      FROM public.partner_payouts o
      JOIN public.partners p ON p.id = o.partner_id
      WHERE o.partner_id = v_scope.partner_id AND o.status IN ('approved', 'paid', 'carried_forward')
      ORDER BY o.period_start DESC NULLS LAST, o.created_at DESC
      LIMIT v_limit
    ) t
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.partner_my_statement(p_payout_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_scope record;
  v_row public.partner_payouts;
  v_stmt jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_scope FROM public.partner_scope_for(v_uid);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No partner access.' USING ERRCODE = '42501';
  END IF;
  IF NOT v_scope.can_view_commissions THEN
    RAISE EXCEPTION 'Statements are not available for your role.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row FROM public.partner_payouts
  WHERE id = p_payout_id AND partner_id = v_scope.partner_id AND status IN ('approved', 'paid', 'carried_forward');
  IF v_row.id IS NULL THEN
    -- same message for "does not exist", "not yours" and "not released yet"
    RAISE EXCEPTION 'Statement not found.' USING ERRCODE = 'P0002';
  END IF;

  v_stmt := v_row.statement;
  v_stmt := jsonb_set(v_stmt, '{lines}', COALESCE((
    SELECT jsonb_agg(l - 'stripe_invoice_id' ORDER BY ord)
    FROM jsonb_array_elements(COALESCE(v_stmt -> 'lines', '[]'::jsonb)) WITH ORDINALITY AS t(l, ord)
  ), '[]'::jsonb));
  IF jsonb_typeof(v_stmt -> 'agreement') = 'object' THEN
    v_stmt := jsonb_set(v_stmt, '{agreement}', (v_stmt -> 'agreement') - 'document_ref' - 'id');
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id, 'partner_id', v_row.partner_id, 'source', v_row.source,
    'period_start', v_row.period_start, 'period_end', v_row.period_end, 'status', v_row.status,
    'carry_reason', v_row.carry_reason, 'gross_cents', v_row.gross_cents, 'clawback_cents', v_row.clawback_cents,
    'net_cents', v_row.net_cents, 'min_payout_cents', v_row.min_payout_cents, 'entry_count', v_row.entry_count,
    'agreement_version', v_row.agreement_version, 'calculated_at', v_row.calculated_at,
    'approved_at', v_row.approved_at, 'paid_at', v_row.paid_at,
    'payment_method', v_row.payment_method, 'payment_reference', v_row.payment_reference,
    'statement', v_stmt
  );
END;
$$;

-- 8) privileges (Supabase grants EXECUTE to anon/authenticated by default, so revoke explicitly) ------------------------
REVOKE ALL ON FUNCTION public.partner_request_tier_change(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.partner_cancel_tier_change_request(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_propose_partner_tier_change(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_decide_partner_tier_change(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_partner_tier_requests(text, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_partner_tier_definitions() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_upsert_partner_tier_definition(text, text, integer, boolean, text, integer, bigint, integer, boolean, boolean, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.partner_my_tier() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.partner_my_payouts(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.partner_my_statement(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.partner_request_tier_change(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_cancel_tier_change_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_propose_partner_tier_change(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_decide_partner_tier_change(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_partner_tier_requests(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_partner_tier_definitions() TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_upsert_partner_tier_definition(text, text, integer, boolean, text, integer, bigint, integer, boolean, boolean, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_my_tier() TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_my_payouts(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_my_statement(uuid) TO authenticated;

/*
  Verification queries:
    SELECT slug, config_status, active FROM public.partner_tier_definitions ORDER BY sort_order;      -- both 'todo_owner' until confirmed
    SELECT tier, count(*) FROM public.partners GROUP BY 1;                                              -- every tier has a definition (FK)
    SELECT partner_id, count(*) FROM public.partner_tier_change_requests WHERE status = 'pending' GROUP BY 1 HAVING count(*) > 1; -- must be empty
*/
