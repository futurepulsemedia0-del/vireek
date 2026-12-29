/*
  # Franchise Network Console: compare, standards/drift, publish + undo, audit, branch view.
  Builds on 20260923000000 and 20261122000000. Idempotent.
  Every cross-account read/write goes through a SECURITY DEFINER function that re-checks access.
  Rollback: drop the franchise_network_* / franchise_standard_overrides tables and the functions below.
*/
CREATE TABLE IF NOT EXISTS franchise_standard_overrides (
  policy_id uuid NOT NULL REFERENCES franchise_price_policies(id) ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES franchise_locations(id) ON DELETE CASCADE,
  franchise_group_id uuid NOT NULL REFERENCES franchise_groups(id) ON DELETE CASCADE,
  reason_code text NOT NULL CHECK (reason_code IN ('licensing', 'labor_rate', 'emergency_window', 'permit')),
  local_price_cents integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (policy_id, location_id)
);
CREATE TABLE IF NOT EXISTS franchise_network_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  franchise_group_id uuid NOT NULL REFERENCES franchise_groups(id) ON DELETE CASCADE,
  location_id uuid REFERENCES franchise_locations(id) ON DELETE SET NULL,
  actor_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('published', 'undone', 'reverted', 'override_kept', 'royalty_disputed')),
  subject text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fna_group ON franchise_network_audit(franchise_group_id, created_at DESC);
CREATE TABLE IF NOT EXISTS franchise_network_publishes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  franchise_group_id uuid NOT NULL REFERENCES franchise_groups(id) ON DELETE CASCADE,
  policy_id uuid NOT NULL REFERENCES franchise_price_policies(id) ON DELETE CASCADE,
  snapshot jsonb NOT NULL,
  published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  undone_at timestamptz
);

ALTER TABLE franchise_standard_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE franchise_network_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE franchise_network_publishes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "hq_read_overrides" ON franchise_standard_overrides;
CREATE POLICY "hq_read_overrides" ON franchise_standard_overrides FOR SELECT TO authenticated
  USING (franchise_group_id IN (SELECT id FROM franchise_groups WHERE owner_id = auth.uid()));
DROP POLICY IF EXISTS "hq_read_network_audit" ON franchise_network_audit;
CREATE POLICY "hq_read_network_audit" ON franchise_network_audit FOR SELECT TO authenticated
  USING (franchise_group_id IN (SELECT id FROM franchise_groups WHERE owner_id = auth.uid()));
-- franchise_network_publishes: no policy on purpose (functions only).
REVOKE ALL ON franchise_standard_overrides, franchise_network_audit, franchise_network_publishes FROM anon, authenticated;
GRANT SELECT ON franchise_standard_overrides, franchise_network_audit TO authenticated;

CREATE OR REPLACE FUNCTION public.franchise_assert_hq(p_group_id uuid) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM franchise_groups WHERE id = p_group_id AND owner_id = auth.uid()) THEN
    RAISE EXCEPTION 'Not authorized for this franchise group' USING ERRCODE = '42501';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.get_franchise_network_compare(p_group_id uuid)
RETURNS TABLE (location_id uuid, label text, joined_at timestamptz, calls bigint, answered bigint, booked bigint, decided bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM franchise_assert_hq(p_group_id);
  RETURN QUERY
  SELECT fl.id, fl.label, fl.joined_at,
    count(c.id),
    count(c.id) FILTER (WHERE NOT c.is_voicemail),
    count(c.id) FILTER (WHERE c.booking_outcome = 'booked'),
    count(c.id) FILTER (WHERE c.booking_outcome IN ('booked', 'not_booked'))
  FROM franchise_locations fl
  LEFT JOIN calls c ON c.user_id = fl.location_profile_id AND c.call_datetime > now() - interval '30 days'
  WHERE fl.franchise_group_id = p_group_id AND fl.status = 'active'
  GROUP BY fl.id;
END $$;

CREATE OR REPLACE FUNCTION public.get_franchise_standards_matrix(p_group_id uuid)
RETURNS TABLE (policy_id uuid, location_id uuid, local_price_cents integer, state text, reason_code text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM franchise_assert_hq(p_group_id);
  RETURN QUERY
  SELECT p.id, fl.id, i.price_cents,
    CASE
      WHEN o.policy_id IS NOT NULL AND o.local_price_cents = i.price_cents THEN 'override'
      WHEN p.enforcement = 'mandatory' AND i.price_cents = p.price_cents
        AND i.price_max_cents IS NOT DISTINCT FROM p.price_max_cents AND i.pricing_model = p.pricing_model THEN 'match'
      WHEN p.enforcement = 'recommended_floor' AND i.price_cents >= p.price_cents THEN 'match'
      WHEN p.enforcement = 'recommended' AND i.price_cents = p.price_cents THEN 'match'
      WHEN p.enforcement = 'recommended' THEN 'advisory'
      ELSE 'drift'
    END,
    CASE WHEN o.local_price_cents = i.price_cents THEN o.reason_code END
  FROM franchise_price_policies p
  JOIN franchise_locations fl ON fl.franchise_group_id = p.franchise_group_id
    AND fl.status = 'active' AND fl.location_profile_id IS NOT NULL
  LEFT JOIN LATERAL (
    SELECT b.price_cents, b.price_max_cents, b.pricing_model FROM price_book_items b
    WHERE b.user_id = fl.location_profile_id AND lower(b.service_name) = lower(p.service_name)
    ORDER BY b.active DESC, b.created_at, b.id LIMIT 1
  ) i ON true
  LEFT JOIN franchise_standard_overrides o ON o.policy_id = p.id AND o.location_id = fl.id
  WHERE p.franchise_group_id = p_group_id;
END $$;

-- Writes one branch price item to the policy values; returns the snapshot entry used by undo.
CREATE OR REPLACE FUNCTION public.franchise_apply_policy(p_policy franchise_price_policies, p_location uuid, p_profile uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old price_book_items; v_new price_book_items;
BEGIN
  SELECT * INTO v_old FROM price_book_items
  WHERE user_id = p_profile AND lower(service_name) = lower(p_policy.service_name)
  ORDER BY active DESC, created_at, id LIMIT 1 FOR UPDATE;
  IF v_old.id IS NULL THEN
    INSERT INTO price_book_items (user_id, service_name, category, pricing_model, price_cents, price_max_cents, unit_label)
    VALUES (p_profile, p_policy.service_name, p_policy.category, p_policy.pricing_model, p_policy.price_cents, p_policy.price_max_cents, p_policy.unit_label)
    RETURNING * INTO v_new;
  ELSIF p_policy.enforcement = 'mandatory' AND (v_old.price_cents, v_old.price_max_cents, v_old.pricing_model)
      IS DISTINCT FROM (p_policy.price_cents, p_policy.price_max_cents, p_policy.pricing_model) THEN
    UPDATE price_book_items SET price_cents = p_policy.price_cents, price_max_cents = p_policy.price_max_cents,
      pricing_model = p_policy.pricing_model, updated_at = now() WHERE id = v_old.id RETURNING * INTO v_new;
  ELSIF p_policy.enforcement = 'recommended_floor' AND v_old.price_cents < p_policy.price_cents THEN
    UPDATE price_book_items SET price_cents = p_policy.price_cents,
      price_max_cents = CASE WHEN price_max_cents < p_policy.price_cents THEN p_policy.price_cents ELSE price_max_cents END,
      updated_at = now() WHERE id = v_old.id RETURNING * INTO v_new;
  ELSE
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object('item_id', v_new.id, 'location_id', p_location, 'existed', v_old.id IS NOT NULL,
    'old_price', v_old.price_cents, 'old_max', v_old.price_max_cents, 'old_model', v_old.pricing_model,
    'new_price', v_new.price_cents, 'new_max', v_new.price_max_cents, 'new_model', v_new.pricing_model);
END $$;

CREATE OR REPLACE FUNCTION public.franchise_resolve_drift(p_policy_id uuid, p_location_id uuid, p_action text, p_reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_policy franchise_price_policies; v_profile uuid; v_price integer;
BEGIN
  SELECT * INTO v_policy FROM franchise_price_policies WHERE id = p_policy_id FOR UPDATE;
  PERFORM franchise_assert_hq(v_policy.franchise_group_id);
  SELECT location_profile_id INTO v_profile FROM franchise_locations
  WHERE id = p_location_id AND franchise_group_id = v_policy.franchise_group_id AND status = 'active';
  IF v_profile IS NULL THEN RAISE EXCEPTION 'Location is not active in this group'; END IF;

  IF p_action = 'revert' THEN
    IF v_policy.enforcement = 'recommended' THEN RAISE EXCEPTION 'A recommended price is never forced on a location'; END IF;
    DELETE FROM franchise_standard_overrides WHERE policy_id = p_policy_id AND location_id = p_location_id;
    PERFORM franchise_apply_policy(v_policy, p_location_id, v_profile);
  ELSIF p_action = 'keep' THEN
    SELECT price_cents INTO v_price FROM price_book_items
    WHERE user_id = v_profile AND lower(service_name) = lower(v_policy.service_name)
    ORDER BY active DESC, created_at, id LIMIT 1;
    IF v_price IS NULL THEN RAISE EXCEPTION 'This location has no local price to keep'; END IF;
    INSERT INTO franchise_standard_overrides (policy_id, location_id, franchise_group_id, reason_code, local_price_cents)
    VALUES (p_policy_id, p_location_id, v_policy.franchise_group_id, p_reason, v_price)
    ON CONFLICT (policy_id, location_id) DO UPDATE SET reason_code = EXCLUDED.reason_code,
      local_price_cents = EXCLUDED.local_price_cents, created_at = now();
  ELSE
    RAISE EXCEPTION 'Invalid action';
  END IF;
  INSERT INTO franchise_network_audit (franchise_group_id, location_id, actor_id, action, subject)
  VALUES (v_policy.franchise_group_id, p_location_id, auth.uid(),
    CASE WHEN p_action = 'revert' THEN 'reverted' ELSE 'override_kept' END, v_policy.service_name);
END $$;

CREATE OR REPLACE FUNCTION public.franchise_publish_policy(p_policy_id uuid, p_expected_price_cents integer)
RETURNS TABLE (publish_id uuid, changed integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_policy franchise_price_policies; v_loc record; v_entry jsonb; v_snap jsonb := '[]'; v_id uuid;
BEGIN
  SELECT * INTO v_policy FROM franchise_price_policies WHERE id = p_policy_id FOR UPDATE;
  PERFORM franchise_assert_hq(v_policy.franchise_group_id);
  IF v_policy.price_cents <> p_expected_price_cents THEN
    RAISE EXCEPTION 'This standard changed since you reviewed it' USING ERRCODE = '40001';
  END IF;
  IF v_policy.enforcement = 'recommended' THEN RAISE EXCEPTION 'A recommended price is never pushed'; END IF;
  FOR v_loc IN
    SELECT fl.id, fl.location_profile_id FROM franchise_locations fl
    WHERE fl.franchise_group_id = v_policy.franchise_group_id AND fl.status = 'active' AND fl.location_profile_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM franchise_standard_overrides o
        WHERE o.policy_id = p_policy_id AND o.location_id = fl.id AND o.local_price_cents = (
          SELECT b.price_cents FROM price_book_items b
          WHERE b.user_id = fl.location_profile_id AND lower(b.service_name) = lower(v_policy.service_name)
          ORDER BY b.active DESC, b.created_at, b.id LIMIT 1))
  LOOP
    v_entry := franchise_apply_policy(v_policy, v_loc.id, v_loc.location_profile_id);
    IF v_entry IS NOT NULL THEN v_snap := v_snap || v_entry; END IF;
  END LOOP;
  IF jsonb_array_length(v_snap) > 0 THEN
    INSERT INTO franchise_network_publishes (franchise_group_id, policy_id, snapshot)
    VALUES (v_policy.franchise_group_id, p_policy_id, v_snap) RETURNING id INTO v_id;
    INSERT INTO franchise_network_audit (franchise_group_id, actor_id, action, subject)
    VALUES (v_policy.franchise_group_id, auth.uid(), 'published', v_policy.service_name);
  END IF;
  publish_id := v_id; changed := jsonb_array_length(v_snap); RETURN NEXT;
END $$;

-- Restores only items nobody edited after the publish. Returns how many were restored.
CREATE OR REPLACE FUNCTION public.franchise_undo_publish(p_publish_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_pub franchise_network_publishes; e jsonb; v_count integer := 0; v_rows integer;
BEGIN
  SELECT * INTO v_pub FROM franchise_network_publishes WHERE id = p_publish_id FOR UPDATE;
  PERFORM franchise_assert_hq(v_pub.franchise_group_id);
  IF v_pub.undone_at IS NOT NULL THEN RETURN 0; END IF;
  IF EXISTS (SELECT 1 FROM franchise_network_publishes WHERE policy_id = v_pub.policy_id
             AND published_at > v_pub.published_at AND undone_at IS NULL) THEN
    RAISE EXCEPTION 'A newer publish exists for this standard';
  END IF;
  FOR e IN SELECT * FROM jsonb_array_elements(v_pub.snapshot) LOOP
    IF (e->>'existed')::boolean THEN
      UPDATE price_book_items SET price_cents = (e->>'old_price')::int, price_max_cents = (e->>'old_max')::int,
        pricing_model = e->>'old_model', updated_at = now()
      WHERE id = (e->>'item_id')::uuid AND price_cents = (e->>'new_price')::int
        AND price_max_cents IS NOT DISTINCT FROM (e->>'new_max')::int AND pricing_model = e->>'new_model';
    ELSE
      DELETE FROM price_book_items WHERE id = (e->>'item_id')::uuid AND price_cents = (e->>'new_price')::int
        AND price_max_cents IS NOT DISTINCT FROM (e->>'new_max')::int AND pricing_model = e->>'new_model';
    END IF;
    GET DIAGNOSTICS v_rows = ROW_COUNT; v_count := v_count + v_rows;
  END LOOP;
  UPDATE franchise_network_publishes SET undone_at = now() WHERE id = p_publish_id;
  INSERT INTO franchise_network_audit (franchise_group_id, actor_id, action, subject)
  SELECT v_pub.franchise_group_id, auth.uid(), 'undone', service_name FROM franchise_price_policies WHERE id = v_pub.policy_id;
  RETURN v_count;
END $$;

-- Branch side. network_rate is returned only with 5+ active locations, so no single branch can be inferred easily.
CREATE OR REPLACE FUNCTION public.get_my_franchise_branch()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_loc franchise_locations; v_n integer; v_rate numeric;
BEGIN
  SELECT * INTO v_loc FROM franchise_locations WHERE location_profile_id = auth.uid() AND status = 'active'
  ORDER BY joined_at LIMIT 1;
  IF v_loc.id IS NULL THEN RETURN NULL; END IF;
  SELECT count(*) INTO v_n FROM franchise_locations WHERE franchise_group_id = v_loc.franchise_group_id AND status = 'active';
  IF v_n >= 5 THEN
    SELECT count(*) FILTER (WHERE c.booking_outcome = 'booked')::numeric
      / NULLIF(count(*) FILTER (WHERE c.booking_outcome IN ('booked', 'not_booked')), 0) INTO v_rate
    FROM franchise_locations fl JOIN calls c ON c.user_id = fl.location_profile_id
    WHERE fl.franchise_group_id = v_loc.franchise_group_id AND fl.status = 'active' AND c.call_datetime > now() - interval '30 days';
  END IF;
  RETURN jsonb_build_object(
    'location_id', v_loc.id, 'label', v_loc.label,
    'network_name', (SELECT name FROM franchise_groups WHERE id = v_loc.franchise_group_id),
    'network_rate', v_rate,
    'royalty', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'period_start', s.period_start, 'period_end', s.period_end,
        'gross_revenue_cents', s.gross_revenue_cents, 'royalty_amount_cents', s.royalty_amount_cents, 'status', s.status)
        ORDER BY s.period_start DESC) FROM franchise_royalty_statements s WHERE s.location_id = v_loc.id), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.franchise_dispute_royalty(p_statement_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v record;
BEGIN
  SELECT s.franchise_group_id, s.location_id, s.period_start::text || ' / ' || s.period_end::text AS subject INTO v
  FROM franchise_royalty_statements s JOIN franchise_locations fl ON fl.id = s.location_id
  WHERE s.id = p_statement_id AND fl.location_profile_id = auth.uid() AND fl.status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Statement not found' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM franchise_network_audit WHERE location_id = v.location_id AND action = 'royalty_disputed' AND subject = v.subject) THEN
    INSERT INTO franchise_network_audit (franchise_group_id, location_id, actor_id, action, subject)
    VALUES (v.franchise_group_id, v.location_id, auth.uid(), 'royalty_disputed', v.subject);
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.franchise_assert_hq(uuid), public.franchise_apply_policy(franchise_price_policies, uuid, uuid) FROM PUBLIC, anon, authenticated;
DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['get_franchise_network_compare(uuid)', 'get_franchise_standards_matrix(uuid)',
    'franchise_resolve_drift(uuid,uuid,text,text)', 'franchise_publish_policy(uuid,integer)', 'franchise_undo_publish(uuid)',
    'get_my_franchise_branch()', 'franchise_dispute_royalty(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

-- Fix: the old policy read auth.users, which "authenticated" cannot select, so every direct read of
-- franchise_locations failed with "permission denied for table users". Use the verified JWT email instead.
DROP POLICY IF EXISTS "select_own_franchise_invite" ON franchise_locations;
CREATE POLICY "select_own_franchise_invite" ON franchise_locations FOR SELECT TO authenticated
  USING (location_profile_id = auth.uid() OR lower(invited_email) = lower(auth.jwt() ->> 'email'));
