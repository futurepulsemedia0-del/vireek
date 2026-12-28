-- Directed peer handoffs with recorded customer consent. Idempotent.
ALTER TABLE network_handoffs
  ADD COLUMN IF NOT EXISTS target_user_id uuid REFERENCES profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS customer_consent_at timestamptz,
  ADD COLUMN IF NOT EXISTS request_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS network_handoffs_request_uq ON network_handoffs (user_id, request_id);

-- A targeted open card is visible to its poster and target only.
DROP POLICY IF EXISTS "select_network_handoffs" ON network_handoffs;
CREATE POLICY "select_network_handoffs" ON network_handoffs FOR SELECT TO authenticated
USING (
  user_id = (SELECT public.get_account_owner_id())
  OR claimed_by = (SELECT public.get_account_owner_id())
  OR (status = 'open' AND expires_at > now() AND (SELECT public.is_network_member())
      AND (target_user_id IS NULL OR target_user_id = (SELECT public.get_account_owner_id())))
);

CREATE OR REPLACE FUNCTION public.enforce_handoff_target() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.claimed_by IS NOT NULL AND OLD.target_user_id IS NOT NULL
     AND NEW.claimed_by <> OLD.target_user_id THEN
    RAISE EXCEPTION 'NOT_TARGET_PEER';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_enforce_handoff_target ON network_handoffs;
CREATE TRIGGER trg_enforce_handoff_target BEFORE UPDATE OF claimed_by ON network_handoffs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_handoff_target();

CREATE OR REPLACE FUNCTION public.list_network_peers()
RETURNS TABLE (peer_id uuid, name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public.get_account_owner_id();
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_network_member() THEN RAISE EXCEPTION 'NOT_A_MEMBER'; END IF;
  RETURN QUERY
    SELECT bp.user_id, COALESCE(NULLIF(btrim(p.company_name), ''), 'Vireek member')
    FROM business_profile bp JOIN profiles p ON p.id = bp.user_id
    WHERE bp.network_enabled AND bp.user_id <> v_owner
      AND lower(btrim(bp.service_area)) =
          (SELECT lower(btrim(me.service_area)) FROM business_profile me WHERE me.user_id = v_owner)
    ORDER BY 2 LIMIT 50;
END $$;

CREATE OR REPLACE FUNCTION public.send_peer_handoff(
  p_request_id uuid, p_peer uuid, p_consent boolean, p_trade text, p_title text,
  p_location_label text, p_value_cents integer, p_fee numeric,
  p_customer_name text, p_customer_phone text, p_customer_address text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public.get_account_owner_id(); v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED'; END IF;
  IF p_consent IS NOT TRUE THEN RAISE EXCEPTION 'CONSENT_REQUIRED'; END IF;
  IF p_request_id IS NULL THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
  IF p_fee IS NULL OR p_fee NOT BETWEEN 5 AND 15 THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(v_owner::text));
  SELECT id INTO v_id FROM network_handoffs WHERE user_id = v_owner AND request_id = p_request_id;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.list_network_peers() l WHERE l.peer_id = p_peer) THEN
    RAISE EXCEPTION 'PEER_UNAVAILABLE';
  END IF;
  v_id := public.post_network_handoff(
    p_kind => 'capacity_overflow', p_trade => p_trade, p_title => p_title, p_summary => '',
    p_location_label => p_location_label, p_needed_by => NULL,
    p_estimated_value_cents => p_value_cents, p_referral_fee_pct => p_fee,
    p_customer_name => p_customer_name, p_customer_phone => p_customer_phone,
    p_customer_address => p_customer_address, p_notes => '');
  UPDATE network_handoffs SET target_user_id = p_peer, customer_consent_at = now(),
    request_id = p_request_id WHERE id = v_id;
  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.list_network_peers() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.send_peer_handoff(uuid,uuid,boolean,text,text,text,integer,numeric,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_network_peers() TO authenticated;
GRANT EXECUTE ON FUNCTION public.send_peer_handoff(uuid,uuid,boolean,text,text,text,integer,numeric,text,text,text) TO authenticated;
