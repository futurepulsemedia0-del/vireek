/*
  # Partner deal registration (first-claim)

  Extends the partner portal (20261203000000_partner_portal.sql). Changes none of its tables, policies or functions.

  ## What it is
  A partner owner registers a prospect they are working. While the registration is ACTIVE (pending or approved), no other
  partner can register the same prospect. First claim wins; the unique indexes below enforce it even for two simultaneous
  inserts. Vireek staff review each registration (approve / reject / expire). Rules in prose: docs/partners/channel-conflict.md.

  ## Prospect identity (what counts as "the same prospect")
  Two registrations conflict when ANY of these match among active rows:
    - normalized website domain (lower-case, no scheme, no "www.", no path/port), or
    - normalized business phone (digits only, at least 7).
  At least one of the two is required. Company name alone is never a key (names collide and are easy to vary).
  Near-duplicates (different domain, same business) are NOT detected automatically: staff catch them during review.

  ## Not decided here (TODO(owner) / TODO(counsel), see docs/partners/channel-conflict.md)
  Protection period length, review time target, commission consequences, and the legal text. The approval RPC takes the
  expiry as an explicit argument: this migration contains no default term. Nothing here changes commission calculation.

  ## Security
  - All writes go through SECURITY DEFINER functions; no INSERT/UPDATE/DELETE policy exists for any client role.
  - Only an APPROVED partner OWNER can register or withdraw. Members (read-only scope) cannot.
  - A partner sees only its own registrations. Another partner's claim is never revealed: a conflict returns one generic code.
  - Staff functions require public.is_vireek_staff(auth.uid()).
  - Events table is append-only (UPDATE / DELETE blocked by trigger).
  - Prospect data is minimal: company, domain, business phone, optional trade and postal code, short note. No contact person.
  [COUNSEL] confirm the legal basis for storing prospect business data and the retention period.

  Requires: public.partners (20261203000000), public.is_vireek_staff(uuid).
  Idempotent: safe to run twice.

  -- rollback: DROP TABLE public.partner_deal_registration_events, public.partner_deal_registrations;  -- events are an audit record: export first
  --   DROP FUNCTION public.partner_register_deal(text, text, text, text, text, text), public.partner_withdraw_deal(uuid),
  --     public.partner_list_deals(), public.staff_review_partner_deal(uuid, text, text, timestamptz),
  --     public.staff_list_partner_deals(text, integer, integer), public.partner_deals_expire_due(),
  --     public.partner_norm_domain(text), public.partner_norm_phone(text),
  --     public.partner_deal_events_append_only(), public.partner_deal_touch();
*/

-- 1) normalizers (pure) -------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.partner_norm_domain(p text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT NULLIF(
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(btrim(coalesce(p, ''))), '^[a-z][a-z0-9+.-]*://', ''),   -- scheme
        '^www\.', ''),                                                                  -- www
      '[/:?#].*$', ''),                                                                 -- path, port, query, fragment
    '');
$$;

CREATE OR REPLACE FUNCTION public.partner_norm_phone(p text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN length(d) >= 7 THEN d END
    FROM (SELECT regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') AS d) s;
$$;

-- 2) table ---------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.partner_deal_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  registered_by uuid NOT NULL,
  prospect_company text NOT NULL CHECK (char_length(prospect_company) BETWEEN 1 AND 200),
  prospect_domain text,
  prospect_phone text,
  trade text CHECK (trade IS NULL OR char_length(trade) <= 60),
  postal_code text CHECK (postal_code IS NULL OR char_length(postal_code) <= 12),
  note text CHECK (note IS NULL OR char_length(note) <= 1000),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn', 'expired')),
  review_reason text CHECK (review_reason IS NULL OR char_length(review_reason) <= 1000),
  reviewed_by uuid,
  reviewed_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_deal_has_key CHECK (prospect_domain IS NOT NULL OR prospect_phone IS NOT NULL),
  CONSTRAINT partner_deal_domain_normalized CHECK (prospect_domain IS NULL OR prospect_domain = public.partner_norm_domain(prospect_domain)),
  CONSTRAINT partner_deal_phone_normalized CHECK (prospect_phone IS NULL OR prospect_phone = public.partner_norm_phone(prospect_phone)),
  CONSTRAINT partner_deal_approved_has_expiry CHECK (status <> 'approved' OR expires_at IS NOT NULL)
);

-- First-claim: at most one ACTIVE registration per normalized key, across all partners.
CREATE UNIQUE INDEX IF NOT EXISTS uq_partner_deal_active_domain
  ON public.partner_deal_registrations (prospect_domain)
  WHERE prospect_domain IS NOT NULL AND status IN ('pending', 'approved');
CREATE UNIQUE INDEX IF NOT EXISTS uq_partner_deal_active_phone
  ON public.partner_deal_registrations (prospect_phone)
  WHERE prospect_phone IS NOT NULL AND status IN ('pending', 'approved');

CREATE INDEX IF NOT EXISTS idx_partner_deal_partner ON public.partner_deal_registrations (partner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_partner_deal_status ON public.partner_deal_registrations (status, created_at);
CREATE INDEX IF NOT EXISTS idx_partner_deal_expiry ON public.partner_deal_registrations (expires_at) WHERE status = 'approved';

ALTER TABLE public.partner_deal_registrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_deal_registrations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.partner_deal_registrations TO authenticated;

DROP POLICY IF EXISTS "select_own_partner_or_staff_deal_registrations" ON public.partner_deal_registrations;
CREATE POLICY "select_own_partner_or_staff_deal_registrations" ON public.partner_deal_registrations
  FOR SELECT TO authenticated
  USING (
    partner_id IN (SELECT id FROM public.partners WHERE user_id = (select auth.uid()))
    OR public.is_vireek_staff((select auth.uid()))
  );
-- No INSERT/UPDATE/DELETE policy on purpose: every write goes through the functions below.

CREATE OR REPLACE FUNCTION public.partner_deal_touch()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_partner_deal_touch ON public.partner_deal_registrations;
CREATE TRIGGER trg_partner_deal_touch
  BEFORE UPDATE ON public.partner_deal_registrations
  FOR EACH ROW EXECUTE FUNCTION public.partner_deal_touch();

-- 3) append-only events --------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.partner_deal_registration_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  registration_id uuid NOT NULL,
  partner_id uuid NOT NULL,
  actor_id uuid,
  event text NOT NULL CHECK (event IN ('registered', 'conflict_refused', 'approved', 'rejected', 'withdrawn', 'expired')),
  detail text CHECK (detail IS NULL OR char_length(detail) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_partner_deal_events_reg ON public.partner_deal_registration_events (registration_id, created_at);

ALTER TABLE public.partner_deal_registration_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_deal_registration_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.partner_deal_registration_events TO authenticated;

DROP POLICY IF EXISTS "select_own_partner_or_staff_deal_events" ON public.partner_deal_registration_events;
CREATE POLICY "select_own_partner_or_staff_deal_events" ON public.partner_deal_registration_events
  FOR SELECT TO authenticated
  USING (
    partner_id IN (SELECT id FROM public.partners WHERE user_id = (select auth.uid()))
    OR public.is_vireek_staff((select auth.uid()))
  );

CREATE OR REPLACE FUNCTION public.partner_deal_events_append_only()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'partner_deal_registration_events is append-only.';
END;
$$;

DROP TRIGGER IF EXISTS trg_partner_deal_events_append_only ON public.partner_deal_registration_events;
CREATE TRIGGER trg_partner_deal_events_append_only
  BEFORE UPDATE OR DELETE ON public.partner_deal_registration_events
  FOR EACH ROW EXECUTE FUNCTION public.partner_deal_events_append_only();

-- 4) partner RPCs (approved partner OWNER only) --------------------------------------------------------------------
-- Returns jsonb {ok, code, id?}. Codes: registered | conflict | invalid | not_allowed.
-- A conflict never says which partner holds the claim.
CREATE OR REPLACE FUNCTION public.partner_register_deal(
  p_company text,
  p_domain text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_trade text DEFAULT NULL,
  p_postal_code text DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_partner public.partners;
  v_company text := NULLIF(btrim(coalesce(p_company, '')), '');
  v_domain text := public.partner_norm_domain(p_domain);
  v_phone text := public.partner_norm_phone(p_phone);
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  SELECT * INTO v_partner FROM public.partners WHERE user_id = v_uid AND status = 'approved';
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'not_allowed'); END IF;

  IF v_company IS NULL OR char_length(v_company) > 200
     OR (v_domain IS NULL AND v_phone IS NULL)
     OR char_length(coalesce(p_trade, '')) > 60
     OR char_length(coalesce(p_postal_code, '')) > 12
     OR char_length(coalesce(p_note, '')) > 1000 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid');
  END IF;

  BEGIN
    INSERT INTO public.partner_deal_registrations
      (partner_id, registered_by, prospect_company, prospect_domain, prospect_phone, trade, postal_code, note)
    VALUES
      (v_partner.id, v_uid, v_company, v_domain, v_phone,
       NULLIF(btrim(coalesce(p_trade, '')), ''), NULLIF(btrim(coalesce(p_postal_code, '')), ''), NULLIF(btrim(coalesce(p_note, '')), ''))
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    -- The row that blocked us is not exposed. We log the refusal against the caller's own partner only.
    INSERT INTO public.partner_deal_registration_events (registration_id, partner_id, actor_id, event, detail)
    VALUES ('00000000-0000-0000-0000-000000000000', v_partner.id, v_uid, 'conflict_refused', left(coalesce(v_domain, v_phone), 200));
    RETURN jsonb_build_object('ok', false, 'code', 'conflict');
  END;

  INSERT INTO public.partner_deal_registration_events (registration_id, partner_id, actor_id, event)
  VALUES (v_id, v_partner.id, v_uid, 'registered');
  RETURN jsonb_build_object('ok', true, 'code', 'registered', 'id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.partner_withdraw_deal(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_partner public.partners;
  v_n integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  SELECT * INTO v_partner FROM public.partners WHERE user_id = v_uid AND status = 'approved';
  IF NOT FOUND THEN RETURN false; END IF;

  UPDATE public.partner_deal_registrations
     SET status = 'withdrawn'
   WHERE id = p_id AND partner_id = v_partner.id AND status IN ('pending', 'approved');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN RETURN false; END IF;

  INSERT INTO public.partner_deal_registration_events (registration_id, partner_id, actor_id, event)
  VALUES (p_id, v_partner.id, v_uid, 'withdrawn');
  RETURN true;
END;
$$;

-- Own registrations, fixed column set (reviewer identity and internal ids stay hidden).
CREATE OR REPLACE FUNCTION public.partner_list_deals()
RETURNS TABLE (
  id uuid, prospect_company text, prospect_domain text, prospect_phone text, trade text, postal_code text,
  status text, review_reason text, expires_at timestamptz, created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_partner uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  SELECT p.id INTO v_partner FROM public.partners p WHERE p.user_id = v_uid AND p.status = 'approved';
  IF v_partner IS NULL THEN RAISE EXCEPTION 'No partner access.'; END IF;
  RETURN QUERY
    SELECT d.id, d.prospect_company, d.prospect_domain, d.prospect_phone, d.trade, d.postal_code,
           d.status, d.review_reason, d.expires_at, d.created_at
      FROM public.partner_deal_registrations d
     WHERE d.partner_id = v_partner
     ORDER BY d.created_at DESC, d.id
     LIMIT 200;
END;
$$;

-- 5) staff RPCs ------------------------------------------------------------------------------------------------------
-- p_decision: approve | reject. Approve needs an explicit future expiry (no default term exists: TODO(owner)).
-- Reject needs a reason of at least 10 characters. Only a PENDING registration can be reviewed.
CREATE OR REPLACE FUNCTION public.staff_review_partner_deal(
  p_id uuid, p_decision text, p_reason text DEFAULT NULL, p_expires_at timestamptz DEFAULT NULL
)
RETURNS public.partner_deal_registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.partner_deal_registrations;
  v_reason text := NULLIF(btrim(coalesce(p_reason, '')), '');
BEGIN
  IF v_uid IS NULL OR NOT public.is_vireek_staff(v_uid) THEN RAISE EXCEPTION 'Staff only.'; END IF;
  IF p_decision NOT IN ('approve', 'reject') THEN RAISE EXCEPTION 'Invalid decision.'; END IF;
  IF p_decision = 'approve' AND (p_expires_at IS NULL OR p_expires_at <= now()) THEN
    RAISE EXCEPTION 'Approval needs an expiry in the future.';
  END IF;
  IF p_decision = 'reject' AND (v_reason IS NULL OR char_length(v_reason) < 10) THEN
    RAISE EXCEPTION 'A rejection needs a reason of at least 10 characters.';
  END IF;

  UPDATE public.partner_deal_registrations
     SET status = CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END,
         review_reason = v_reason,
         reviewed_by = v_uid,
         reviewed_at = now(),
         expires_at = CASE WHEN p_decision = 'approve' THEN p_expires_at ELSE NULL END
   WHERE id = p_id AND status = 'pending'
  RETURNING * INTO v_row;
  IF NOT FOUND THEN RAISE EXCEPTION 'Registration not found or not pending.'; END IF;

  INSERT INTO public.partner_deal_registration_events (registration_id, partner_id, actor_id, event, detail)
  VALUES (v_row.id, v_row.partner_id, v_uid, CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END, v_reason);
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_list_partner_deals(p_status text DEFAULT NULL, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS SETOF public.partner_deal_registrations
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN RAISE EXCEPTION 'Staff only.'; END IF;
  RETURN QUERY
    SELECT * FROM public.partner_deal_registrations d
     WHERE p_status IS NULL OR d.status = p_status
     ORDER BY d.created_at, d.id
     LIMIT greatest(1, least(coalesce(p_limit, 50), 200))
     OFFSET greatest(0, coalesce(p_offset, 0));
END;
$$;

-- Releases approved claims whose term ended. Idempotent; callable by staff or the service role (scheduler).
CREATE OR REPLACE FUNCTION public.partner_deals_expire_due()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_n integer := 0;
  r record;
BEGIN
  IF NOT (coalesce(auth.role(), '') = 'service_role' OR (auth.uid() IS NOT NULL AND public.is_vireek_staff(auth.uid()))) THEN
    RAISE EXCEPTION 'Staff or service role only.';
  END IF;
  FOR r IN
    UPDATE public.partner_deal_registrations
       SET status = 'expired'
     WHERE status = 'approved' AND expires_at <= now()
    RETURNING id, partner_id
  LOOP
    INSERT INTO public.partner_deal_registration_events (registration_id, partner_id, actor_id, event)
    VALUES (r.id, r.partner_id, auth.uid(), 'expired');
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;

-- 6) privileges (Supabase grants EXECUTE to anon by default: revoke explicitly) --------------------------------------
REVOKE ALL ON FUNCTION public.partner_deal_touch() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_deal_events_append_only() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.partner_register_deal(text, text, text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.partner_withdraw_deal(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.partner_list_deals() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_review_partner_deal(uuid, text, text, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.staff_list_partner_deals(text, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.partner_deals_expire_due() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.partner_register_deal(text, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_withdraw_deal(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_list_deals() TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_review_partner_deal(uuid, text, text, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.staff_list_partner_deals(text, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_deals_expire_due() TO authenticated, service_role;
