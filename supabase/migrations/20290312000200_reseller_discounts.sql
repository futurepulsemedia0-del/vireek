/*
  # Reseller discounts (config table + price-floor-enforcing quote function)

  ## Why
  docs/partners/program.md says reseller / white-label is "by agreement, not by the portal", and no table holds the
  margin Vireek gives a reseller. This migration adds that configuration and ONE place that turns a list price into a
  partner price, with a hard price floor. Design doc: docs/partners/reseller-pricing.md

  ## What this adds
  1. reseller_discounts          one row per partner tier: margin %, price floor %. Seeded INACTIVE with NO numbers
                                 (TODO(owner)): a NULL margin or floor means "no quote can be produced" (fail closed).
  2. reseller_discount_audit     append-only history of every change (before/after, actor, reason).
  3. reseller_compute_quote()    list price (cents) [+ requested price] -> partner price. Refuses instead of guessing.
                                 Mirrored by src/lib/resellerPricing.ts (same integer maths, same refusal reasons).
  4. staff_reseller_set_discount()  staff-only upsert with a mandatory reason.

  ## Rules enforced in the database, not only in the UI
  * An ACTIVE tier must have both margin and floor set, and floor <= 100 - margin (the standard margin price can never
    sit below the floor, so the floor only ever bites on a negotiated/requested price or on cent rounding).
  * The partner price is never below the floor: ceil(list x floor%). A requested price below it is refused.
  * A requested price above the list price is refused. Margin of 100% or more is impossible (CHECK).
  * Money is integer cents; percentages are converted to basis points; no floating point anywhere.

  ## What this does NOT do
  No Stripe price, coupon or invoice is created, no currency is converted (caller passes cents in one currency),
  and nothing here touches affiliate commissions (those live in the partner commission ledger). TODO(owner): decide
  how a margin and a referral commission interact for the same partner (see the doc, section 7).

  ## Safety
  Idempotent (IF NOT EXISTS / OR REPLACE / DO NOTHING). No DROP, no DELETE, no existing policy or table touched.
  Clients get SELECT for staff only; writes go through the staff RPC. Partner users (non-staff) cannot read margins.

  ## Rollback
    DROP FUNCTION IF EXISTS public.staff_reseller_set_discount(text, jsonb, text);
    DROP FUNCTION IF EXISTS public.reseller_compute_quote(text, bigint, bigint);
    DROP TABLE IF EXISTS public.reseller_discount_audit;
    DROP TABLE IF EXISTS public.reseller_discounts;
*/

-- =============================================================
-- 1. Configuration (numbers deliberately empty: the owner decides)
-- =============================================================
CREATE TABLE IF NOT EXISTS public.reseller_discounts (
  tier text PRIMARY KEY CHECK (tier ~ '^[a-z][a-z0-9_]{1,31}$'),
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
  active boolean NOT NULL DEFAULT false,
  -- TODO(owner): both numbers stay NULL until you decide them. NULL = no quote is produced for this tier.
  margin_pct numeric(5, 2) CHECK (margin_pct IS NULL OR (margin_pct >= 0 AND margin_pct < 100)),
  floor_pct_of_list numeric(5, 2) CHECK (floor_pct_of_list IS NULL OR (floor_pct_of_list > 0 AND floor_pct_of_list <= 100)),
  updated_by uuid,  -- no FK on purpose: the record must survive staff offboarding
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reseller_active_needs_numbers CHECK (
    NOT active OR (margin_pct IS NOT NULL AND floor_pct_of_list IS NOT NULL)
  ),
  CONSTRAINT reseller_floor_below_margin_price CHECK (
    margin_pct IS NULL OR floor_pct_of_list IS NULL OR floor_pct_of_list <= 100 - margin_pct
  )
);

-- Tier names come from docs/partners/program.md (agency, reseller/white-label). Add more through the staff RPC.
INSERT INTO public.reseller_discounts (tier, label) VALUES
  ('agency', 'Agency'),
  ('reseller', 'Reseller / white-label')
ON CONFLICT (tier) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.reseller_discount_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tier text NOT NULL,
  op text NOT NULL CHECK (op IN ('INSERT', 'UPDATE')),
  old_row jsonb,
  new_row jsonb NOT NULL,
  actor_id uuid,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reseller_discount_audit_tier_time
  ON public.reseller_discount_audit (tier, created_at DESC);

ALTER TABLE public.reseller_discounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reseller_discount_audit ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.reseller_discounts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.reseller_discount_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.reseller_discounts TO authenticated;
GRANT SELECT ON public.reseller_discount_audit TO authenticated;
GRANT ALL ON public.reseller_discounts TO service_role;
GRANT ALL ON public.reseller_discount_audit TO service_role;

DROP POLICY IF EXISTS "staff_select_reseller_discounts" ON public.reseller_discounts;
CREATE POLICY "staff_select_reseller_discounts" ON public.reseller_discounts
  FOR SELECT TO authenticated
  USING ((SELECT public.is_vireek_staff((SELECT auth.uid()))));

DROP POLICY IF EXISTS "staff_select_reseller_discount_audit" ON public.reseller_discount_audit;
CREATE POLICY "staff_select_reseller_discount_audit" ON public.reseller_discount_audit
  FOR SELECT TO authenticated
  USING ((SELECT public.is_vireek_staff((SELECT auth.uid()))));

-- Every insert/update is recorded, whatever the caller (staff RPC, service_role, SQL editor).
CREATE OR REPLACE FUNCTION public.reseller_discount_audit_trg()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_old jsonb := NULL;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
  END IF;
  INSERT INTO public.reseller_discount_audit (tier, op, old_row, new_row, actor_id, reason)
  VALUES (NEW.tier, TG_OP, v_old, to_jsonb(NEW), auth.uid(), nullif(current_setting('vireek.reseller_reason', true), ''));
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_reseller_discount_audit ON public.reseller_discounts;
CREATE TRIGGER trg_reseller_discount_audit AFTER INSERT OR UPDATE ON public.reseller_discounts
  FOR EACH ROW EXECUTE FUNCTION public.reseller_discount_audit_trg();

-- The audit history can be neither edited nor deleted.
CREATE OR REPLACE FUNCTION public.reseller_discount_audit_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'reseller_discount_audit is append-only' USING ERRCODE = '42501';
END;
$$;
DROP TRIGGER IF EXISTS trg_reseller_discount_audit_immutable ON public.reseller_discount_audit;
CREATE TRIGGER trg_reseller_discount_audit_immutable BEFORE UPDATE OR DELETE ON public.reseller_discount_audit
  FOR EACH ROW EXECUTE FUNCTION public.reseller_discount_audit_immutable();

-- =============================================================
-- 2. Quote (integer cents; refuses instead of guessing)
-- =============================================================
-- standard price = round_half_up(list x (10000 - margin_bp) / 10000)
-- floor price    = ceil(list x floor_bp / 10000)
-- partner price  = requested price if given (must be within [floor, list]) else GREATEST(standard, floor)
-- Refusal reasons (identical to src/lib/resellerPricing.ts):
--   invalid_input, unknown_tier, inactive, not_configured, above_list, below_floor
-- Callable by Vireek staff (authenticated) and service_role. Partner users cannot read margins.
CREATE OR REPLACE FUNCTION public.reseller_compute_quote(
  p_tier text,
  p_list_price_cents bigint,
  p_requested_price_cents bigint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rule public.reseller_discounts;
  v_margin_bp bigint;
  v_floor_bp bigint;
  v_standard bigint;
  v_floor bigint;
  v_price bigint;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Staff only' USING ERRCODE = '42501';
  END IF;

  IF p_tier IS NULL OR p_list_price_cents IS NULL OR p_list_price_cents <= 0 OR p_list_price_cents > 1000000000
     OR (p_requested_price_cents IS NOT NULL AND p_requested_price_cents <= 0) THEN
    RETURN jsonb_build_object('status', 'refused', 'reason', 'invalid_input');
  END IF;

  SELECT * INTO v_rule FROM public.reseller_discounts WHERE tier = p_tier;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'refused', 'reason', 'unknown_tier');
  END IF;
  IF NOT v_rule.active THEN
    RETURN jsonb_build_object('status', 'refused', 'reason', 'inactive');
  END IF;
  IF v_rule.margin_pct IS NULL OR v_rule.floor_pct_of_list IS NULL
     OR v_rule.floor_pct_of_list > 100 - v_rule.margin_pct THEN
    RETURN jsonb_build_object('status', 'refused', 'reason', 'not_configured');
  END IF;

  v_margin_bp := round(v_rule.margin_pct * 100)::bigint;
  v_floor_bp := round(v_rule.floor_pct_of_list * 100)::bigint;
  v_standard := (p_list_price_cents * (10000 - v_margin_bp) + 5000) / 10000;   -- bigint division: floor, i.e. half-up
  v_floor := (p_list_price_cents * v_floor_bp + 9999) / 10000;                 -- ceil

  IF p_requested_price_cents IS NOT NULL THEN
    IF p_requested_price_cents > p_list_price_cents THEN
      RETURN jsonb_build_object('status', 'refused', 'reason', 'above_list', 'floor_price_cents', v_floor);
    END IF;
    IF p_requested_price_cents < v_floor THEN
      RETURN jsonb_build_object('status', 'refused', 'reason', 'below_floor', 'floor_price_cents', v_floor);
    END IF;
    v_price := p_requested_price_cents;
  ELSE
    v_price := GREATEST(v_standard, v_floor);
  END IF;

  RETURN jsonb_build_object(
    'status', 'ok',
    'tier', v_rule.tier,
    'list_price_cents', p_list_price_cents,
    'standard_price_cents', v_standard,
    'floor_price_cents', v_floor,
    'partner_price_cents', v_price,
    'discount_cents', p_list_price_cents - v_price,
    'floor_applied', (p_requested_price_cents IS NULL AND v_standard < v_floor),
    'requested', (p_requested_price_cents IS NOT NULL)
  );
END;
$$;

-- =============================================================
-- 3. Staff governance
-- =============================================================
CREATE OR REPLACE FUNCTION public.staff_reseller_set_discount(p_tier text, p_patch jsonb, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old public.reseller_discounts;
  v_row public.reseller_discounts;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Staff only' USING ERRCODE = '42501';
  END IF;
  IF p_reason IS NULL OR char_length(btrim(p_reason)) < 10 THEN
    RAISE EXCEPTION 'A reason of at least 10 characters is required' USING ERRCODE = '22023';
  END IF;
  IF p_tier IS NULL OR p_tier !~ '^[a-z][a-z0-9_]{1,31}$' THEN
    RAISE EXCEPTION 'Invalid tier key' USING ERRCODE = '22023';
  END IF;
  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RAISE EXCEPTION 'p_patch must be a JSON object' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(p_patch) k
       WHERE k NOT IN ('label', 'active', 'margin_pct', 'floor_pct_of_list')) > 0 THEN
    RAISE EXCEPTION 'Unknown field in p_patch (allowed: label, active, margin_pct, floor_pct_of_list)' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('vireek.reseller_reason', left(btrim(p_reason), 300), true);

  SELECT * INTO v_old FROM public.reseller_discounts WHERE tier = p_tier FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.reseller_discounts (tier, label, active, margin_pct, floor_pct_of_list, updated_by)
    VALUES (
      p_tier,
      COALESCE(nullif(btrim(p_patch ->> 'label'), ''), p_tier),
      COALESCE((p_patch ->> 'active')::boolean, false),
      (p_patch ->> 'margin_pct')::numeric,
      (p_patch ->> 'floor_pct_of_list')::numeric,
      auth.uid()
    )
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.reseller_discounts r SET
      label = CASE WHEN p_patch ? 'label' THEN COALESCE(nullif(btrim(p_patch ->> 'label'), ''), r.label) ELSE r.label END,
      active = CASE WHEN p_patch ? 'active' THEN COALESCE((p_patch ->> 'active')::boolean, r.active) ELSE r.active END,
      margin_pct = CASE WHEN p_patch ? 'margin_pct' THEN (p_patch ->> 'margin_pct')::numeric ELSE r.margin_pct END,
      floor_pct_of_list = CASE WHEN p_patch ? 'floor_pct_of_list' THEN (p_patch ->> 'floor_pct_of_list')::numeric ELSE r.floor_pct_of_list END,
      updated_by = auth.uid(),
      updated_at = now()
    WHERE r.tier = p_tier
    RETURNING * INTO v_row;
  END IF;
  RETURN to_jsonb(v_row);
END;
$$;

-- =============================================================
-- 4. Grants
-- =============================================================
REVOKE ALL ON FUNCTION public.reseller_compute_quote(text, bigint, bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_reseller_set_discount(text, jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reseller_discount_audit_trg() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reseller_discount_audit_immutable() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reseller_compute_quote(text, bigint, bigint) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_reseller_set_discount(text, jsonb, text) TO authenticated;
