/*
  # Partner referral attribution: harden attribute_partner_referral()

  Gap found while auditing 20261203000000_partner_portal.sql: attribute_partner_referral(code, user_id, email) is
  callable by ANYONE (anon) with ANY user id. A partner could therefore credit an EXISTING, already-paying account
  to their own code and collect the commission on it. This migration closes that and records how/when attribution happened.

  Rules (server-side, not trusted from the browser)
    1. First touch wins: one attribution per referred user, ever (the existing unique index; unchanged).
    2. The referred auth user must have been created within partner_attribution_signup_grace_minutes() (signup-time only).
    3. If the caller is signed in, the caller must BE the referred user.
    4. An account that already has an active subscription cannot be attributed.
    5. The click timestamp the browser remembers (optional) must lie inside partner_attribution_window_days();
       an older click is refused. The 30-day value mirrors the existing PARTNER_REF_MAX_AGE_MS in src/lib/partnerPortal.ts
       and the "30-day tracking window" copy; a vitest drift test checks both.
    6. Self-dealing (owner / member of the partner) is still rejected by trg_partner_referrals_no_self_dealing.
    The response never says WHY an attempt failed except 'expired' (a stale click), so it cannot be used to probe accounts.

  Idempotent: safe to run twice.
*/

-- rollback (manual): re-create the 3-argument function from 20261203000000_partner_portal.sql (section 8) after
--   DROP FUNCTION IF EXISTS public.attribute_partner_referral(text, uuid, text, timestamptz);
--   The added columns are harmless to leave in place.

CREATE OR REPLACE FUNCTION public.partner_attribution_window_days()
RETURNS integer LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT 30 $$;

CREATE OR REPLACE FUNCTION public.partner_attribution_signup_grace_minutes()
RETURNS integer LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT 120 $$;

ALTER TABLE public.partner_referrals
  ADD COLUMN IF NOT EXISTS attributed_at timestamptz,
  ADD COLUMN IF NOT EXISTS clicked_at timestamptz,
  ADD COLUMN IF NOT EXISTS attribution_source text NOT NULL DEFAULT 'link';

UPDATE public.partner_referrals SET attributed_at = created_at WHERE attributed_at IS NULL;
ALTER TABLE public.partner_referrals ALTER COLUMN attributed_at SET DEFAULT now();
ALTER TABLE public.partner_referrals ALTER COLUMN attributed_at SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'partner_referrals_attribution_source_check' AND conrelid = 'public.partner_referrals'::regclass) THEN
    ALTER TABLE public.partner_referrals
      ADD CONSTRAINT partner_referrals_attribution_source_check CHECK (attribution_source IN ('link', 'staff'));
  END IF;
END $$;

-- the old 3-argument version is the vulnerable one: remove it, do not leave it as an overload
DROP FUNCTION IF EXISTS public.attribute_partner_referral(text, uuid, text);

CREATE OR REPLACE FUNCTION public.attribute_partner_referral(
  p_code text,
  p_user_id uuid,
  p_email text DEFAULT NULL,
  p_clicked_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_partner_id uuid;
  v_user_created timestamptz;
  v_inserted integer;
BEGIN
  IF p_user_id IS NULL OR p_code IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_attributed');
  END IF;

  -- rule 3
  IF v_caller IS NOT NULL AND v_caller <> p_user_id THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_attributed');
  END IF;

  -- rule 5
  IF p_clicked_at IS NOT NULL THEN
    IF p_clicked_at < now() - make_interval(days => public.partner_attribution_window_days()) THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'expired');
    END IF;
    IF p_clicked_at > now() + interval '5 minutes' THEN
      p_clicked_at := now(); -- clock skew: clamp, never trust a future value
    END IF;
  END IF;

  SELECT id INTO v_partner_id FROM public.partners WHERE referral_code = upper(btrim(p_code)) AND status = 'approved';
  SELECT created_at INTO v_user_created FROM auth.users WHERE id = p_user_id;

  -- rules 2 and 4
  IF v_partner_id IS NULL
     OR v_user_created IS NULL
     OR v_user_created < now() - make_interval(mins => public.partner_attribution_signup_grace_minutes())
     OR EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.id = p_user_id AND pr.subscription_status = 'active')
  THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_attributed');
  END IF;

  -- rules 1 and 6 (self-dealing trigger returns NULL => 0 rows inserted)
  INSERT INTO public.partner_referrals (partner_id, referred_user_id, referred_email, attributed_at, clicked_at, attribution_source)
  VALUES (v_partner_id, p_user_id, left(NULLIF(btrim(coalesce(p_email, '')), ''), 320), now(), p_clicked_at, 'link')
  ON CONFLICT (referred_user_id) WHERE referred_user_id IS NOT NULL DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN jsonb_build_object('ok', v_inserted = 1, 'reason', CASE WHEN v_inserted = 1 THEN NULL ELSE 'not_attributed' END);
END;
$$;

REVOKE ALL ON FUNCTION public.partner_attribution_window_days() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_attribution_signup_grace_minutes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.attribute_partner_referral(text, uuid, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.attribute_partner_referral(text, uuid, text, timestamptz) TO anon, authenticated;

/*
  Verification queries:
    SELECT attribution_source, count(*), min(attributed_at), max(attributed_at) FROM public.partner_referrals GROUP BY 1;
    SELECT count(*) FROM public.partner_referrals WHERE attributed_at IS NULL;   -- must be 0
    SELECT proname, pg_get_function_identity_arguments(oid) FROM pg_proc WHERE proname = 'attribute_partner_referral'; -- exactly one row (4 args)
*/
