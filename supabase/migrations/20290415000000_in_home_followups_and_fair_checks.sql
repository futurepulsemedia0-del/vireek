-- In-home sales: day 3 / day 7 follow-up tasks and a server record of the fair-sale checks.
-- Additive and safe to re-run. Rollback:
--   DROP FUNCTION public.schedule_sales_followups(uuid);
--   DROP FUNCTION public.record_fair_sale_checks(uuid, text[]);
--   ALTER TABLE public.sales_presentations DROP COLUMN fair_sale_checks, DROP COLUMN fair_sale_checked_at;

ALTER TABLE public.sales_presentations
  ADD COLUMN IF NOT EXISTS fair_sale_checks text[],
  ADD COLUMN IF NOT EXISTS fair_sale_checked_at timestamptz;

CREATE OR REPLACE FUNCTION public.record_fair_sale_checks(p_id uuid, p_checks text[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  IF cardinality(p_checks) IS DISTINCT FROM 5
     OR EXISTS (SELECT 1 FROM unnest(p_checks) c WHERE c IS NULL OR char_length(c) > 200) THEN
    RAISE EXCEPTION 'invalid_checks' USING ERRCODE = '22023';
  END IF;
  UPDATE sales_presentations
  SET fair_sale_checks = p_checks, fair_sale_checked_at = now()
  WHERE id = p_id AND user_id = public.get_account_owner_id()
    AND (advisor_user_id = auth.uid() OR public._is_account_manager())
    AND status IN ('draft', 'presented');
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.schedule_sales_followups(p_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_sp sales_presentations%ROWTYPE;
  v_step integer;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  SELECT * INTO v_sp FROM sales_presentations WHERE id = p_id AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND OR NOT (v_sp.advisor_user_id = auth.uid() OR public._is_account_manager()) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_sp.status IN ('sold', 'lost') THEN RAISE EXCEPTION 'closed' USING ERRCODE = 'P0001'; END IF;
  -- Lock the quote so a concurrent scheduler cannot take the same step numbers.
  PERFORM 1 FROM quotes WHERE id = v_sp.quote_id AND user_id = v_owner FOR UPDATE;
  IF EXISTS (SELECT 1 FROM quote_followups WHERE quote_id = v_sp.quote_id AND status = 'pending'
             AND suggested_message LIKE 'In-home follow-up%') THEN
    RETURN 0;
  END IF;
  SELECT COALESCE(max(step_number), 0) INTO v_step FROM quote_followups WHERE quote_id = v_sp.quote_id;
  INSERT INTO quote_followups (quote_id, user_id, step_number, channel, due_at, suggested_message) VALUES
    (v_sp.quote_id, v_owner, v_step + 1, 'sms', now() + interval '3 days', 'In-home follow-up (day 3)'),
    (v_sp.quote_id, v_owner, v_step + 2, 'call', now() + interval '7 days', 'In-home follow-up (day 7)');
  RETURN 2;
END;
$$;

REVOKE ALL ON FUNCTION public.record_fair_sale_checks(uuid, text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.schedule_sales_followups(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_fair_sale_checks(uuid, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.schedule_sales_followups(uuid) TO authenticated;
